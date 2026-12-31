/**
 * A SMALL SHOP ON A REAL SERVER, for the tests that stand at its counter and its bench as the people do: a counter, a
 * technician who sees no prices, one who does, a manager, and somebody who only sets the shop up, each signed in with their
 * own role. The owner's own session makes the shop, and proves nothing: what a role may do is tried as that role.
 *
 * On a Tuesday morning of the server's own clock. Each file has a shop of its own.
 */
import { afterAll, beforeAll, expect } from "vitest";

import { KEY } from "../manifest/build.ts";
import { WEEKDAYS } from "../manifest/columns.ts";
import { addOnBundle, appBundle, boot, Caller, missing, missingAddOns, ok, until, type Bundle, type Engine, type Reply, type Server } from "./contract-harness.ts";

/** Why it can't run here, or null. */
export const why = missing();
if (why !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the contract must run here, and cannot: ${why}`);
/** Each file takes its own ports from here, sixteen apart: `src/contract/README.md` says which. */
export const PORT_BASE = Number(process.env["CONTRACT_PORT_BASE"] ?? 5141);
const SUFFIX = process.env["CONTRACT_DB_SUFFIX"] ?? "";
export const ADMIN = { email: process.env["E2E_ADMIN_EMAIL"] ?? "e2e@adminium.local", password: process.env["E2E_ADMIN_PASSWORD"] ?? "adminium-e2e-password" };
const PREFIX = `${KEY}_`;
/** Tuesday 9 March 2027, 10:20 in Leipzig. */
export const NOW = Date.parse("2027-03-09T09:20:00Z");
export const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
export const ZONE = "Europe/Berlin";
export type Row = Record<string, unknown>;
export type StaffKey = "counter" | "bench" | "priced" | "manager" | "setup";
const ROLE: Record<StaffKey, string> = { counter: "Counter", bench: "Technician", priced: "Technician with prices", manager: "Shop manager", setup: "Set-up" };
const TWO_FACTORS: ReadonlySet<StaffKey> = new Set(["counter", "manager"]);

export interface ShopOptions {
  /** Add-ons installed beside the app, from `ADD_ONS_REPO`. */
  addOns?: readonly string[];
  /** As it is right after it was installed: no currency, no hours, no kinds, nobody's name. People can sign in, and that is all. */
  bare?: boolean;
  /** Another version of the app than this checkout's: the released one a shop updates from. */
  app?: () => Promise<Bundle>;
}

/** Opens the shop before the file's tests and closes it after. Call it inside a `describe`. */
export function shopOn(engine: Engine, name: string, port: number, options: ShopOptions = {}) {
  const base = `http://127.0.0.1:${String(port)}`;
  let booted: Server | null = null;
  const up = (): Server => {
    if (booted === null) throw new Error("the server is not up yet");
    return booted;
  };
  const owner = new Caller(base, { origin: base });
  let connectionId = "";
  let installedAs = "";
  let ids: Record<string, string> = {};
  let clock = NOW;
  let setAt = Date.now();
  /** The server's clock. */
  const now = () => clock + (Date.now() - setAt);
  const later = async (at: number) => {
    await up().setClock(at);
    [clock, setAt] = [at, Date.now()];
  };

  const url = (ref: string) => {
    if (ids[ref] === undefined) throw new Error(`the app has no table "${ref}" here`);
    return `/api/v1/data/${connectionId}/${encodeURIComponent(ids[ref])}`;
  };
  const rows = async (ref: string, caller: Caller = owner): Promise<Row[]> => {
    const out: Row[] = [];
    for (;;) {
      const page = ok(await caller.get<{ data: Row[] }>(`${url(ref)}?limit=200&offset=${String(out.length)}`)).data;
      out.push(...page);
      if (page.length < 200) return out;
    }
  };
  const row = async (ref: string, id: unknown, caller: Caller = owner): Promise<Row> => ok(await caller.get<{ data: Row }>(`${url(ref)}/${String(id)}`)).data;
  const named = (children?: Record<string, readonly Child[]>): Record<string, unknown> | undefined =>
    children === undefined ? undefined : Object.fromEntries(Object.entries(children).map(([ref, list]) => [ref, list.map(({ children: below, ...values }) => ({ values, ...(below === undefined ? {} : { children: named(below as Record<string, readonly Child[]>) }) }))]));
  /** One save: a row, with the rows under it when there are any. */
  const save = (caller: Caller, ref: string, values: Row, children?: Record<string, readonly Child[]>, clientKey?: string): Promise<Reply<{ data: Row }>> =>
    caller.post<{ data: Row }>(url(ref), { values, ...(children === undefined ? {} : { children: named(children) }), ...(clientKey === undefined ? {} : { clientKey }) });
  const change = (caller: Caller, ref: string, id: unknown, values: Row, from?: string): Promise<Reply<{ data: Row }>> => caller.patch<{ data: Row }>(`${url(ref)}/${String(id)}`, { values, ...(from === undefined ? {} : { from }) });
  const make = async (ref: string, values: Row, children?: Record<string, readonly Child[]>, caller: Caller = owner): Promise<Row> => ok(await save(caller, ref, values, children), 201).data;
  const set = async (ref: string, id: unknown, values: Row, caller: Caller = owner): Promise<Row> => ok(await change(caller, ref, id, values)).data;

  // ── the shop ──
  const at: Record<"settings" | "bike" | "phone", Row> = {} as never;
  const staff: Record<StaffKey, { caller: Caller; id: string; row: Row }> = {} as never;
  let made = 0;
  const person = (caller: Caller = staff.counter.caller, more: Row = {}): Promise<Row> => {
    made += 1;
    return make("people", { name: `Customer ${String(made)}`, email: `customer.${String(made)}.${engine}@example.com`, phone: `0341 0000 ${String(100 + made)}`, language: "en-US", ...more }, undefined, caller);
  };
  /** A drop-off with its jobs, as the counter takes them in: one save. */
  const dropOff = async (who: Row | null = null, jobs: readonly Child[] = [{}], caller: Caller = staff.counter.caller): Promise<{ dropOff: Row; person: Row; jobs: Row[] }> => {
    const someone = who ?? (await person(caller));
    const taken = await make("drop_offs", { person_id: someone["id"], state: "arrived", source: "counter" }, { jobs: jobs.map((job) => ({ kind_id: at.bike["id"], fault: "The brakes squeak.", public_title: "Grey bike", title_theirs: "Grey bike", customer_short: shortName(String(someone["name"])), ...job })) }, caller);
    return { dropOff: taken, person: someone, jobs: (await rows("jobs")).filter((job) => job["drop_off_id"] === taken["id"]) };
  };
  /** An estimate that is out, waiting for its answer. */
  const estimate = async (job: Row, lines: readonly Child[], more: Row = {}, caller: Caller = staff.counter.caller): Promise<{ estimate: Row; lines: Row[] }> => {
    const draft = await make("estimates", { job_id: job["id"], ...more }, { estimate_lines: lines.map((line, position) => ({ position, type: "work", title: `Line ${String(position + 1)}`, quantity: 1, ...line })) }, caller);
    const sent = await set("estimates", draft["id"], { state: "sent" }, caller);
    return { estimate: sent, lines: (await rows("estimate_lines")).filter((line) => line["estimate_id"] === sent["id"]).sort((a, b) => Number(a["position"]) - Number(b["position"])) };
  };
  /** The customer's answer as the counter notes it: which lines are a yes. */
  const answer = async (out: { estimate: Row; lines: Row[] }, yes: readonly boolean[], caller: Caller = staff.counter.caller, more: { channel?: string; name?: string; key?: string } = {}): Promise<Reply<{ data: Row }>> => {
    const job = await row("jobs", out.estimate["job_id"]);
    const open = (await cards(job, caller)).cards.find((c) => c.state === "open" && c.about?.value === job["title_theirs"] && Number(c.version?.value) === Number(out.estimate["version"]));
    const asked = (open?.lines ?? []).filter((l) => l.adds !== null);
    const gross = asked.reduce((n, l, i) => n + (yes[i] === true ? Math.round(Number(l.adds!.gross) * 1e6) : 0), 0) / 1e6;
    const key = more.key ?? crypto.randomUUID();
    const reply = await caller.post<{ data: Row }>("/api/v1/status-answers", { connection: connectionId, table: ids["drop_offs"], row: String(job["drop_off_id"]), proof: open?.proof ?? "none", choices: out.lines.map((_, i) => yes[i] === true), gross: gross.toFixed(6), key, channel: more.channel ?? "counter", ...(more.name === undefined ? {} : { name: more.name }) });
    if (reply.status !== 200) return reply;
    const kept = (await rows("approvals")).find((a) => String(a["estimate_id"]) === String(out.estimate["id"]))!;
    return { ...reply, status: 201, body: { data: kept } } as Reply<{ data: Row }>;
  };
  interface Card { state: string; proof?: string; about: { value: unknown } | null; version: { value: unknown } | null; lines?: { adds: { gross: string } | null }[] }
  /** What the customer's page asks about a drop-off, as this person reads it. */
  const cards = async (job: Row, caller: Caller = staff.counter.caller): Promise<{ cards: Card[]; unshown: number; mayNote: boolean }> => {
    const reply = await caller.get<{ data: { cards: Card[]; unshown: number; mayNote: boolean } }>(`/api/v1/status-answers?${new URLSearchParams({ connection: connectionId, table: ids["drop_offs"]!, row: String(job["drop_off_id"]) }).toString()}`);
    return reply.status === 200 ? reply.body.data : { cards: [], unshown: 0, mayNote: false };
  };

  /** An add-on switched off, or on again, as the owner does it. */
  const addOn = async (key: string, enabled: boolean): Promise<void> => void ok(await owner.patch(`/api/v1/add-ons/${key}`, { enabled, attachedTo: KEY }));

  const hire = async (who: StaffKey) => {
    const roles = ok(await owner.get<{ roles: { id: string; name: string }[] }>("/api/v1/roles")).roles;
    const role = roles.find((r) => r.name === ROLE[who]);
    if (role === undefined) throw new Error(`no role "${ROLE[who]}" among ${roles.map((r) => r.name).join(", ")}`);
    const email = `${who}.${engine}@example.com`;
    const invited = ok(await owner.post<{ invite: { token: string }; user: { id: string } }>("/api/v1/users", { email, name: `${ROLE[who]} person`, roleIds: [role.id] }), 201);
    const password = `${crypto.randomUUID()}Aa1!`;
    ok(await new Caller(base, { origin: base }).post("/api/v1/auth/password/reset", { token: invited.invite.token, newPassword: password }));
    const caller = new Caller(base, { origin: base });
    await caller.signInToScreens(email, password, KEY);
    if (TWO_FACTORS.has(who)) await caller.setUpSecondFactor(password, now());
    staff[who] = { caller, id: invited.user.id, row: options.bare === true ? {} : await make("staff", { name: `${ROLE[who]} person`, user_id: invited.user.id, active: true }) };
  };

  /** The app's tables, and those of the add-ons beside it, by the names the tests call them. */
  const readTables = async () => {
    const schema = ok(await owner.get<{ model: { tables: { id: string; name: string }[] } }>(`/api/v1/connections/${connectionId}/schema`));
    ids = Object.fromEntries(schema.model.tables.filter((t) => t.name.startsWith(PREFIX) || /^(inventory|invoices)_/.test(t.name)).map((t) => [t.name.startsWith(PREFIX) ? t.name.slice(PREFIX.length) : t.name.replace("_", "/"), t.id]));
  };
  /** A package handed to Adminium, as the owner uploads one. */
  const upload = async (kind: "apps" | "add-ons", b: Bundle) => {
    const reply = await owner.post(`/api/v1/${kind}/upload?expectedSha512=${encodeURIComponent(b.integrity)}`, b.buffer);
    expect([200, 201], `${b.key}: ${JSON.stringify(reply.body).slice(0, 800)}`).toContain(reply.status);
  };
  /** The shop goes to this checkout's version, with add-ons it did not have. */
  const update = async (addOns: readonly string[] = []): Promise<{ from: string; to: string }> => {
    const beside = addOns.map(addOnBundle);
    for (const b of beside) await upload("add-ons", b);
    // Until its number is raised for the release, this checkout carries the number of the version before it.
    const here = appBundle();
    const next = here.version === installedAs ? appBundle({ version: here.version.replace(/\d+$/, (last) => String(Number(last) + 1)) }) : here;
    await upload("apps", next);
    const { plan } = ok(await owner.post<{ plan: { installable: boolean; problems?: unknown[] } }>("/api/v1/apps/plan", { key: next.key, version: next.version, connectionId }));
    expect(plan.installable, JSON.stringify({ ...plan, create: undefined, references: undefined }).slice(0, 3000)).toBe(true);
    const done = ok(await owner.post<{ from: string; to: string }>(`/api/v1/apps/${next.key}/update?connectionId=${encodeURIComponent(connectionId)}`, { publicWider: true, publicAccess: true, roleTables: true, addOns: beside.map(({ key, version }) => ({ key, version })) }));
    await readTables();
    return done;
  };

  beforeAll(async () => {
    booted = await boot(engine, port, `rep_${name}_${engine}${SUFFIX}`, { CONTRACT_NOW: String(NOW) });
    [clock, setAt] = [NOW, Date.now()];
    await owner.signIn(ADMIN.email, ADMIN.password);
    await later(NOW);
    connectionId = ok(await owner.get<{ connections: { id: string; name: string }[] }>("/api/v1/connections")).connections.find((c) => c.name === "northwind")!.id;
    if (options.bare !== true) ok(await owner.patch(`/api/v1/connections/${connectionId}`, { timezone: ZONE, currency: "EUR" }));
    const beside = (options.addOns ?? []).map(addOnBundle);
    for (const b of beside) await upload("add-ons", b);
    const app = (await options.app?.()) ?? appBundle();
    installedAs = app.version;
    await upload("apps", app);
    const body = { key: app.key, version: app.version, connectionId };
    const { plan } = ok(await owner.post<{ plan: { checksum: string; installable: boolean } }>("/api/v1/apps/plan", body));
    expect(plan.installable, JSON.stringify({ ...plan, create: undefined, references: undefined }).slice(0, 3000)).toBe(true);
    const installed = ok(await owner.post<{ rules: { skipped: unknown[] } }>("/api/v1/apps/install", { ...body, planChecksum: plan.checksum, addOns: beside.map(({ key, version }) => ({ key, version })) }));
    expect(JSON.stringify(installed.rules.skipped)).toBe("[]");
    await readTables();
    ok(await owner.put("/api/v1/settings/email", { publicOrigin: base }));
    if (options.bare === true) {
      for (const who of ["counter", "bench", "priced", "manager", "setup"] as const) await hire(who);
      return void (await later(now() + 31_000));
    }
    ok(await owner.put("/api/v1/public-api", { enabled: true }));
    ok(await owner.put("/api/v1/privacy/notice", { businessName: "Speiche & Platine", noticeUrl: "https://shop.example/privacy" }));

    const shop = { shop_name: "Speiche & Platine", street: "Musterstraße 12", city: "04229 Leipzig", country: "DE", phone: "0341 0000 42", reply_to: "shop@example.com", tax_rate: 19, slots_a_day: 6, slots_online: true, invoice_prefix: "SP-", invoice_first_number: 209 };
    const [found] = await rows("settings");
    at.settings = found === undefined ? await make("settings", shop) : await set("settings", found["id"], shop);
    for (const weekday of Object.keys(WEEKDAYS)) {
      const day = (await rows("opening_hours")).find((r) => r["weekday"] === weekday);
      const hours = { open: weekday !== "sun", ...(weekday === "sun" ? {} : { opens: weekday === "sat" ? "10:00" : "09:00", closes: weekday === "sat" ? "14:00" : "18:00" }) };
      if (day === undefined) await make("opening_hours", { weekday, ...hours });
      else await set("opening_hours", day["id"], hours);
    }
    const words = (en: string, de: string) => ({ "en-US": en, "de-DE": de });
    at.bike = await make("kinds", { key: "bike", name: words("Bikes", "Fahrräder"), item_word: words("Bike", "Fahrrad"), plural: words("Bikes", "Fahrräder"), icon: "bike", clock_on: true });
    at.phone = await make("kinds", { key: "phone", name: words("Phones", "Telefone"), item_word: words("Phone", "Telefon"), plural: words("Phones", "Telefone"), icon: "smartphone" });
    for (const who of ["counter", "bench", "priced", "manager", "setup"] as const) await hire(who);
    // Adminium reads which rows an app has made for it at most every 30 seconds: a shop opens later than that.
    await later(now() + 31_000);
  }, 600_000);
  afterAll(async () => {
    const odd = booted?.log().split("\n").filter((line) => /"level":(50|60)|could not be (made|heard|sent)/.test(line)) ?? [];
    if (odd.length > 0) console.warn(engine, "errors in the server's log:", odd.length, odd.slice(0, 4).join("\n").slice(0, 3000));
    await booted?.stop();
  });
  return { base, server: up, owner, at, staff, now, later, url, rows, row, save, change, make, set, person, dropOff, estimate, answer, cards, addOn, update, ids: () => ids, connection: () => connectionId, until };
}
/** "Lena Krause" is "Lena K." at the bench. */
export const shortName = (name: string): string => { const [first = "", ...rest] = name.trim().split(/\s+/); return rest.length === 0 ? first : `${first} ${rest.at(-1)![0]!.toUpperCase()}.`; };
export type Child = Row & { children?: Record<string, readonly (Row & { children?: never })[]> };
export type Shop = ReturnType<typeof shopOn>;
export { missingAddOns };
