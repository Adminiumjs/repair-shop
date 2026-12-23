/** The customers' page on a live install: Adminium's public API with the shop's browser key. */
import { PublicApiError, type PublicClient, type PublicConfig, type PublicLegalKind, type PublicRefConfig } from "@adminiumjs/public-client";

import { addDays, dayIn } from "../../i18n/format.ts";
import { idOf, num, str, yes, wordsIn, type Row } from "../rows.ts";
import { joinSite } from "./frame.ts";
import { AskError, LEGAL_KINDS, lookOf, type Ask, type Day, type Hours, type Kind, type Legal, type LegalKind, type Offer, type PublicPort, type Question, type Shop, type Trouble } from "./port.ts";
import { momentOf, spanOf, type Closure } from "./week.ts";

type Refs = Readonly<Record<string, PublicRefConfig>>;
/** The entry of the key for a table: by its short name, or as Adminium named it for this app (`<app>_<table>`, `_availability` behind its days, a number behind a second one). */
export function refOf(refs: Refs, table: string, fits: (r: PublicRefConfig) => boolean): string | null {
  const pattern = new RegExp(`(?:^|_)${table}(?:_availability)?(?:_\\d+)?$`);
  const found = Object.entries(refs).filter(([ref, r]) => (ref === table || pattern.test(ref)) && fits(r));
  return found.sort((a, b) => a[0].length - b[0].length || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}
const reads = (r: PublicRefConfig) => r.actions.includes("read") && r.kind !== "availability";

const LEGAL_NAME: Record<LegalKind, PublicLegalKind> = { notice: "legal_notice", privacy: "privacy", terms: "terms", accessibility: "accessibility" };
const VALUE_OF: Record<string, Extract<Trouble, { why: "value" }>["what"]> = { kind_id: "kind", fault_words: "fault", slot_at: "day", new_name: "name", new_email: "contact", new_phone: "contact" };

/** What Adminium's answer means on this page. */
export function troubleOf(error: unknown, photo: string | null = null): Trouble {
  if (error instanceof AskError) return error.trouble;
  if (!(error instanceof PublicApiError)) return { why: "other" };
  const { code, params, retryAfterSeconds } = error;
  if (code === "PUBLIC_NETWORK_UNAVAILABLE") return { why: "offline" };
  // As many as one person or one line may ask for in a day or an hour: Adminium does not say how long that lasts.
  if (code === "PUBLIC_LIMIT_REACHED") return { why: "many", seconds: null };
  if (code === "PUBLIC_RATE_LIMITED") return { why: "many", seconds: retryAfterSeconds };
  if (["PUBLIC_SWITCHED_OFF", "PUBLIC_API_DISABLED", "PUBLIC_KEY_OFF", "PUBLIC_KEY_INVALID", "PUBLIC_REF_NOT_FOUND", "APP_DISABLED", "SURFACE_OFF", "SURFACE_CLOSED", "SURFACE_COMING_SOON"].includes(code)) return { why: "off" };
  if (code === "PUBLIC_UPLOAD_REFUSED") {
    const reason = String(params["reason"] ?? "");
    if (reason === "cap" || reason === "quota") return { why: "many", seconds: null };
    if (photo !== null) return { why: "photo", id: photo, problem: reason === "too-big" ? "big" : reason === "kind" ? "kind" : "other" };
  }
  if (code === "PUBLIC_WRITE_REFUSED" || code === "PUBLIC_WRITE_REJECTED") {
    const column = str(params["column"]) ?? str((params["columns"] as unknown[] | undefined)?.[0]) ?? "";
    return { why: "value", what: VALUE_OF[column] ?? "other" };
  }
  return { why: "other" };
}
const said = (error: unknown, photo: string | null = null): never => {
  throw new AskError(troubleOf(error, photo), error);
};

const parsed = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return null;
  }
};
export function questionOf(row: Row): Question {
  const answer = str(row["answer"]);
  const choices = parsed(row["choices"]);
  return {
    id: idOf(row["id"])!,
    text: row["text"],
    answer: answer === "yes_no" || answer === "choice" ? answer : "text",
    choices: Array.isArray(choices) ? (choices as { key?: unknown; label?: unknown }[]).map((c, i) => ({ key: str(c.key) ?? String(i), label: c.label })) : [],
    usual: row["key"] === "usual",
  };
}
const inOrder = (a: Row, b: Row) => (num(a["position"]) ?? 0) - (num(b["position"]) ?? 0) || (num(a["id"]) ?? 0) - (num(b["id"]) ?? 0);
export function offerOf(kinds: readonly Row[], questions: readonly Row[], hours: readonly Row[]): Offer {
  const asked = [...questions].sort(inOrder);
  return {
    kinds: [...kinds].sort(inOrder).map((k): Kind => ({ id: idOf(k["id"])!, key: str(k["key"]) ?? "", // "What is it?" is answered with the item, not with the trade; a kind without a word goes by its own name.
      name: [k["page_word"], k["item_word"]].find((w) => wordsIn(w, "en-US") !== "") ?? k["name"], icon: str(k["icon"]) ?? "", questions: asked.filter((q) => idOf(q["kind_id"]) === idOf(k["id"])).map(questionOf) })),
    hours: hoursOf(hours),
  };
}
export const hoursOf = (rows: readonly Row[]): Hours[] =>
  rows.flatMap((h) => (yes(h["open"]) && str(h["opens"]) !== null && str(h["closes"]) !== null ? [{ weekday: String(h["weekday"]), opens: String(h["opens"]), closes: String(h["closes"]) }] : []));
export const shopOf = (row: Row | undefined): Shop => ({
  name: str(row?.["shop_name"]) ?? "",
  street: str(row?.["street"]),
  city: str(row?.["city"]),
  phone: str(row?.["phone"]),
  email: str(row?.["reply_to"]),
  hours: str(row?.["hours_text"]),
  open: yes(row?.["slots_online"]),
  weeks: Math.min(6, Math.max(1, num(row?.["weeks_ahead"]) ?? 6)),
  look: lookOf(row?.["page_look"]),
});

export async function livePublic(client: PublicClient, origins: readonly string[] = []): Promise<PublicPort> {
  const served: PublicConfig = await client.config();
  const offset = served.now === undefined ? 0 : Date.parse(served.now) - Date.now();
  const now = () => Date.now() + offset;
  const zone = served.timezone;
  const list = async (table: string): Promise<Row[]> => {
    const ref = refOf(served.refs, table, reads);
    return ref === null ? [] : (await client.list<Row>(ref, { limit: Math.min(200, served.refs[ref]!.limit) }).catch(said)).data;
  };
  let shop: Promise<Shop> | null = null;
  let hours: Promise<Row[]> | null = null;
  const readShop = () => (shop = list("settings").then((rows) => shopOf(rows[0])));
  const readHours = () => (hours ??= list("opening_hours").catch((error: unknown) => {
    hours = null;
    throw error;
  }));
  let legal: Promise<Legal> | null = null;
  const readLegal = async (): Promise<Legal> => {
    const { version, publishedAt, texts } = await client.legal();
    const kept = LEGAL_KINDS.flatMap((kind) => {
      const text = texts[LEGAL_NAME[kind]];
      return text === undefined ? [] : [[kind, { body: text.body, language: text.language ?? null }] as const];
    });
    return { version, publishedAt, texts: Object.fromEntries(kept) };
  };
  /** A photo that went over once is not sent again when the request is. */
  const sent = new Map<string, string>();

  return {
    source: "live",
    frame: joinSite(origins),
    now,
    zone: () => zone,
    currency: () => served.currency ?? "EUR",
    shop: readShop,
    offer: async () => {
      const [kinds, questions, open] = await Promise.all([list("kinds"), list("kind_questions"), readHours()]);
      return offerOf(kinds, questions, open);
    },
    days: async (): Promise<Day[]> => {
      const ref = refOf(served.refs, "drop_offs", (r) => r.kind === "availability");
      if (ref === null) throw new AskError({ why: "off" });
      const today = dayIn(new Date(now()).toISOString(), zone);
      const [{ weeks }, open, closures] = await Promise.all([shop ?? readShop(), readHours().then(hoursOf), list("closures").catch(() => [] as Row[])]);
      const shut = closures.map((c): Closure => ({ from: String(c["from_on"]).slice(0, 10), to: String(c["to_on"]).slice(0, 10), reason: str(c["reason"]) }));
      const asked = await Promise.all(spanOf(weeks * 7).map(({ from, days }) => client.slotDays(ref, { from: addDays(today, from), days }).catch(said)));
      return asked.flat().map((d) => ({ day: d.date, state: d.state === "open" ? "free" : d.state, reason: shut.find((c) => c.from <= d.date && d.date <= c.to)?.reason ?? null, at: momentOf(open, d.date, zone) }));
    },
    legal: () =>
      (legal ??= readLegal().catch((error: unknown) => {
        legal = null;
        return said(error);
      })),
    send: async (ask: Ask) => {
      const ref = refOf(served.refs, "drop_offs", (r) => r.actions.includes("create"));
      if (ref === null) throw new AskError({ why: "off" });
      for (const photo of ask.photos) if (!sent.has(photo.id)) sent.set(photo.id, (await client.upload(ref, "photos", photo.blob, photo.name).catch((error: unknown) => said(error, photo.id))).id);
      const column = served.legal?.legalVersion?.[ref];
      const values = async (): Promise<Row> => {
        const version = column === undefined ? null : ((await (legal ??= readLegal()).catch(() => null))?.version ?? null);
        return {
          kind_id: ask.kind, fault_words: ask.fault, slot_at: ask.at, new_name: ask.name, language: ask.language, client_key: ask.key,
          ...(ask.email === null ? {} : { new_email: ask.email }),
          ...(ask.phone === null ? {} : { new_phone: ask.phone }),
          ...(ask.photos.length === 0 ? {} : { photos: ask.photos.map((p) => sent.get(p.id)!) }),
          ...(column === undefined || version === null ? {} : { [column]: String(version) }),
        };
      };
      try {
        await client.create(ref, await values());
      } catch (error) {
        if (!(error instanceof PublicApiError) || error.code !== "LEGAL_VERSION_MOVED") said(error);
        // The shop published new texts while this page was open: the request names the ones that stand now.
        legal = null;
        await client.create(ref, await values()).catch(said);
      }
    },
  };
}
