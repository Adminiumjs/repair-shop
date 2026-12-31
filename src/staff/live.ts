/** The staff port on a live install: the person's own Adminium session, so every read and write is held to their rights. */
import { createSessionTransport, type StaffConfig } from "@adminiumjs/app-kit/staff";

import { APP_KEY } from "../surface-nav.ts";
import { refusalOf, type Checked, type ChildRows, type Condition, type Row, type RowsQuery, type StaffMe, type StaffPort, type TableAction } from "./port.ts";
import { payDesk } from "./ports/money.ts";
import { statusDoor } from "./ports/status.ts";
import { rolesOf } from "./roles.ts";

/** Adminium's data route answers at most this many rows at once. */
const PAGE = 200;
/** The longest list of keys asked about in one question. */
const ASK = 100;
/** A press that gets no answer in this time is given up: its key makes the next try the same press. */
const DEADLINE = 20_000;
/** A save Adminium was too busy to take is sent again this often, after the wait it asks for (at most this long). */
const BUSY_TRIES = 2;
const BUSY_WAIT = 30_000;
/** An original is made as its invoice goes out and is there a few seconds later: asked for again so often. */
const MADE_TRIES = 6;
/** The wait Adminium asked for, or null when the save was refused for another reason. Sent again are only two that left nothing behind: "too many requests" ran nothing, and two saves at one moment had one of them taken back whole by the database. */
const busyFor = (error: unknown): number | null => {
  const e = error as { status?: unknown; retryAfterMs?: unknown; code?: unknown; details?: { retry?: unknown } } | null;
  if (e?.status === 409 && e.code === "WRITE_CONFLICT" && e.details?.retry === true) return 300;
  return e?.status === 429 ? Math.min(typeof e.retryAfterMs === "number" ? e.retryAfterMs : 5_000, BUSY_WAIT) : null;
};

export function liveStaff(config: StaffConfig, refreshToken: () => Promise<string | null>, fetchImpl?: typeof fetch): StaffPort {
  // An add-on's tables are read as the app's own, by `<key>/<table>`, under this person's rights.
  const beside = Object.fromEntries(Object.entries(config.addOns ?? {}).flatMap(([key, addOn]) => Object.entries(addOn.tables).map(([short, real]) => [`${key}/${short}`, real] as const)));
  const tables: Record<string, string> = { ...config.tables, ...beside };
  const transport = createSessionTransport({
    tableOfRef: tables,
    connectionId: config.connectionId ?? undefined,
    installId: config.installId,
    staff: { csrfToken: config.csrfToken, timezone: config.timezone, timezoneSource: config.timezoneSource, serverTimezone: config.serverTimezone, currency: config.currency },
    refreshToken,
    ...(fetchImpl === undefined ? {} : { fetchImpl }),
  });
  const offset = config.now === null ? 0 : Date.parse(config.now) - Date.now();
  // A write needs the session's token, which `config()` reads: asked once.
  let ready: Promise<unknown> | null = null;
  const send = async <T,>(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<T> => {
    await (ready ??= transport.port.config());
    for (let tries = 0; ; tries += 1) {
      try {
        return await transport.mutate<T>(path, method, body, { deadlineMs: DEADLINE });
      } catch (error) {
        const wait = busyFor(error);
        if (wait === null || tries === BUSY_TRIES) throw error;
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
  };
  const path = async (table: string) => {
    const real = tables[table];
    if (real === undefined) throw new Error(`the app has no table "${table}" here`);
    return `/api/v1/data/${encodeURIComponent(await transport.connection())}/${encodeURIComponent(real)}`;
  };
  const allowed = config.access?.tables;
  const can = (table: string, action: TableAction) => (allowed === undefined ? tables[table] !== undefined : (allowed[table] ?? allowed[tables[table] ?? ""] ?? []).includes(action));
  const me: StaffMe = {
    id: config.user?.id ?? null, name: config.user?.name ?? "", email: config.user?.email ?? "", secondFactorNeeded: config.secondFactorNeeded, can,
    ...rolesOf((config.access?.roles ?? []).map((r) => r.slug), can("settings", "update")),
  };

  // A key is text everywhere in this app, as it stands in an address; Adminium hands it out as a number.
  const keyed = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "number" && (k === "id" || k.endsWith("_id")) ? String(v) : v]));
  const page = async (table: string, query: RowsQuery): Promise<Row[]> => {
    const out: Row[] = [];
    for (;;) {
      const limit = Math.min(PAGE, (query.limit ?? Number.POSITIVE_INFINITY) - out.length);
      const { data } = await transport.port.list<Row>(table, { limit, offset: out.length, order: query.order ?? "id.asc", ...(query.where === undefined || query.where.length === 0 ? {} : { where: { and: query.where } }) });
      out.push(...data.map(keyed));
      if (data.length < limit || out.length >= (query.limit ?? Number.POSITIVE_INFINITY)) return out;
    }
  };
  const rows = async (table: string, query: RowsQuery = {}): Promise<Row[]> => {
    const lists = (query.where ?? []).filter((w): w is Condition & { value: unknown[] } => w.op === "in");
    if (lists.some((w) => w.value.length === 0)) return [];
    // A long list of keys is asked about in parts.
    const long = lists.find((w) => w.value.length > ASK);
    if (long === undefined) return page(table, query);
    const parts: Row[] = [];
    for (let i = 0; i < long.value.length; i += ASK) parts.push(...(await page(table, { ...query, where: query.where!.map((w) => (w === long ? { ...w, value: long.value.slice(i, i + ASK) } : w)) })));
    return parts;
  };
  interface Tree { [table: string]: { values: Row; children?: Tree }[] }
  const below = (children: ChildRows): Tree =>
    Object.fromEntries(Object.entries(children).map(([ref, list]) => [ref, list.map(({ children: more, ...values }) => ({ values, ...(more === undefined ? {} : { children: below(more) }) }))]));

  const ask = async <T,>(at: string): Promise<{ status: number; body: T | null }> => {
    const reply = await (fetchImpl ?? fetch)(at, { credentials: "same-origin" }).catch(() => null);
    return { status: reply?.status ?? 0, body: reply?.ok === true ? ((await reply.json().catch(() => null)) as T | null) : null };
  };
  // What Adminium has set, as this page last heard it: a currency set here counts at once.
  let currency = config.currency;
  const now = () => Date.now() + offset;
  const zone = () => config.timezone ?? config.serverTimezone ?? "UTC";
  const eq = (column: string, value: unknown): Condition => ({ column, op: "eq", value });
  const status = statusDoor({
    get: ask,
    post: (at, body) => send(at, "POST", body),
    where: async () => ({ connection: await transport.connection(), table: tables["drop_offs"]! }),
    me: me.id,
    before: async (said) => {
      const jobs = (await rows("jobs", { where: [eq("drop_off_id", said.dropOff)], order: "id.asc" })).filter((j) => (j["title_theirs"] ?? null) === said.about);
      if (jobs.length < 2) return 0;
      const open = await rows("estimates", { where: [{ column: "job_id", op: "in", value: jobs.map((j) => j["id"]) }, eq("state", "sent"), eq("version", said.version)] });
      const mine = String(open.find((e) => String(e["id"]) === said.estimate)?.["job_id"]);
      const lines = await rows("estimate_lines", { where: [{ column: "estimate_id", op: "in", value: open.map((e) => e["id"]) }], order: "position.asc" });
      const alike = (e: Row) => {
        const own = lines.filter((l) => String(l["estimate_id"]) === String(e["id"]) && l["type"] !== "note");
        return own.length === said.lines.length && own.every((l, i) => l["title"] === said.lines[i]!.title && Number(l["gross"]) === said.lines[i]!.gross);
      };
      const order = jobs.map((j) => String(j["id"]));
      return open.filter((e) => alike(e) && order.indexOf(String(e["job_id"])) < order.indexOf(mine)).length;
    },
    standing: async (estimate) => {
      const [row] = await rows("approvals", { where: [eq("estimate_id", estimate), eq("kind", "answered")], limit: 1 });
      if (row === undefined) return null;
      const chosen = await rows("approval_lines", { where: [eq("approval_id", row["id"])] });
      return { row, chosen: new Map(chosen.map((l) => [String(l["estimate_line_id"]), l["chosen"] === true || l["chosen"] === 1])) };
    },
  });
  return {
    source: "live",
    status,
    me: () => me,
    now,
    zone,
    currency: () => currency ?? "EUR",
    addOns: () => Object.keys(config.addOns ?? {}),
    rows,
    row: async (table, id) => (await rows(table, { where: [{ column: "id", op: "eq", value: id }], limit: 1 }))[0] ?? null,
    save: async (table, values, { children, clientKey } = {}) =>
      keyed((await send<{ data: Row }>(await path(table), "POST", { values, ...(children === undefined ? {} : { children: below(children) }), ...(clientKey === undefined ? {} : { clientKey }) })).data),
    update: async (table, id, patch, from, seen) => keyed((await send<{ data: Row }>(`${await path(table)}/${encodeURIComponent(id)}`, "PATCH", { values: patch, ...(typeof from?.["state"] === "string" ? { from: from["state"] } : {}), ...(seen === undefined ? {} : { seen }) })).data),
    remove: async (table, id) => {
      await send(`${await path(table)}/${encodeURIComponent(id)}`, "DELETE");
    },
    upload: async (table, column, file, filename, recordId) => {
      await (ready ??= transport.port.config());
      const sent = await transport.upload(file, { filename, table: tables[table] ?? table, column, ...(recordId === undefined ? {} : { recordId }) });
      return sent.ref ?? sent.file.id;
    },
    fileUrl: (ref) => (typeof ref !== "string" || ref === "" ? null : ref.startsWith("/") ? ref : `/api/v1/files/${encodeURIComponent(ref)}/content`),
    terms: async () => (await import("./terms.ts")).termsOf(import.meta.env.BASE_URL, window.location.pathname, fetchImpl),
    published: async () => (await import("./terms.ts")).publishedOf(import.meta.env.BASE_URL, window.location.pathname, fetchImpl),
    texts: async () => (await ask<{ data?: { ready?: unknown } }>("/api/v1/texts/ready")).body?.data?.ready === true,
    // Which ways Adminium can tell somebody something at all: it says so to everybody who is signed in.
    mails: async () => {
      const mail = (await ask<{ data?: { channels?: { id: string; available: boolean }[] } }>("/api/v1/me/notification-prefs")).body?.data?.channels?.find((c) => c.id === "email");
      return mail === undefined ? null : mail.available;
    },
    customerPage: async () => (await import("./terms.ts")).pageOf(import.meta.env.BASE_URL, window.location.pathname, window.location.origin, fetchImpl),
    // Only who may change a connection reads it here; everybody else knows its currency from the page's own config.
    money: async () => {
      const { body } = await ask<{ currency?: string | null }>(`/api/v1/connections/${encodeURIComponent(await transport.connection())}`);
      if (body !== null) currency = body.currency ?? null;
      return { currency, mayChange: body !== null };
    },
    setCurrency: async (code) => {
      const answer = await send<{ currency?: string | null }>(`/api/v1/connections/${encodeURIComponent(await transport.connection())}`, "PATCH", { currency: code });
      currency = answer.currency ?? code;
    },
    addresses: async () => {
      const users = (await ask<{ users?: { id: string; email: string }[] }>("/api/v1/users?limit=100")).body?.users;
      return users === undefined ? null : new Map(users.map((u) => [u.id, u.email]));
    },
    signIns: async () => (await ask<{ people?: { id: string; name: string; sample?: boolean }[] }>("/api/v1/people?limit=200")).body?.people?.filter((p) => p.sample !== true).map(({ id, name }) => ({ id, name })) ?? null,
    check: async (kind, table, values, children) => {
      const { reasons, hints } = await send<Partial<Checked>>(`/api/v1/apps/${APP_KEY}/documents/check`, "POST", { kind, ref: table, values, children: below(children) });
      return { reasons: reasons ?? [], hints: hints ?? [] };
    },
    original: async (kind, table, id) => {
      for (let tries = 0; ; tries += 1) {
        try {
          const { printUrl, document } = await send<{ printUrl: string; document: { original: object | null } }>(`/api/v1/apps/${APP_KEY}/documents/render`, "POST", { kind, ref: table, pk: { id: Number(id) } });
          return document.original === null ? null : printUrl;
        } catch (error) {
          const code = refusalOf(error)?.code;
          if (code === "DOCUMENT_BEING_MADE" && tries < MADE_TRIES) await new Promise((resolve) => setTimeout(resolve, Math.min(tries + 1, 5) * 1_000));
          // The add-on is switched off for the app, or draws nothing for this row: the app's own paper is the paper.
          else if (code === "FEATURE_OFF" || code === "DOCUMENT_NOT_FOR_ROW" || code === "NOT_FOUND" || (code === "DOCUMENT_NOT_DRAWN" && refusalOf(error)!.held.length === 0)) return null;
          else throw error;
        }
      }
    },
    ...(tables["invoices"] === undefined ? {} : { desk: payDesk((where, body) => send(where, "POST", body), async () => ({ connectionId: await transport.connection(), table: tables["invoices"]! }), now, zone) }),
    signOut: async () => {
      await send("/api/v1/auth/logout", "POST").catch(() => undefined);
      // The whole window, when Adminium frames the page: signing out ends that page's sign-in too.
      (window.top ?? window).location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    },
  };
}
