/**
 * What the counter reads and saves beyond single rows, over the staff port: today's lists, who somebody is, a drop-off in
 * one save, what a day still has room for, and an item handed over. Nothing here draws, so all of it is tried without a page.
 *
 * A save of several steps tells `keep` after each one, so a press that broke half way goes on where it stopped.
 */
import { checksByKind } from "../../kinds/checks.ts";
import { addDays, dayIn, instantIn, mondayOf } from "../../i18n/format.ts";
import { byId, groupBy, idOf, num, shortName, str, wordsIn, yes, type Row, namesOf } from "../../data/rows.ts";
import { askedFor } from "../find.ts";
import { fieldsIn, filledIn, saveValues, type Field, type Values } from "./fields.ts";
import { newKey, type ChildRows, type Condition, type StaffPort } from "../port.ts";
import { readCalls, type Call } from "./calls.ts";
import { lastSaid, openQuestion, openWish } from "./estimates.ts";
import { stockAway, takenAtOnce } from "./stock.ts";
import { stopClock } from "./workshop.ts";
import { feeOf, feesBilled, moneyTill } from "./money.ts";

export type { StaffPort } from "../port.ts";

export const RUNNING = ["received", "checking", "waiting_approval", "waiting_parts", "to_do", "in_work"] as const;
const eq = (column: string, value: unknown): Condition => ({ column, op: "eq", value });
const among = (column: string, value: readonly unknown[]): Condition => ({ column, op: "in", value });
const ids = (rows: readonly Row[], column = "id"): string[] => [...new Set(rows.map((r) => idOf(r[column])).filter((v): v is string => v !== null))];
const clean = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
/** A sum in whole cents, so 0.1 and 0.2 stay 0.3. */
export const cents = (v: unknown): number => Math.round((num(v) ?? 0) * 100);
export const sumOf = (rows: readonly Row[], column: string): number => rows.reduce((n, r) => n + cents(r[column]), 0) / 100;
export const today = (port: StaffPort): string => dayIn(new Date(port.now()).toISOString(), port.zone());
export const nowIso = (port: StaffPort): string => new Date(port.now()).toISOString();

// ── opening hours ────────────────────────────────────────────────────────────
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export interface Hours {
  hours: readonly Row[];
  closures: readonly Row[];
}
export async function readHours(port: StaffPort): Promise<Hours> {
  const [hours, closures] = await Promise.all([port.rows("opening_hours"), port.rows("closures", { where: [{ column: "to_on", op: "gte", value: today(port) }] })]);
  return { hours, closures };
}
/** When the shop is open on a day, or null when it is not. */
export function openOn({ hours, closures }: Hours, day: string): { opens: string; closes: string } | null {
  if (closures.some((c) => yes(c["active"] ?? true) && String(c["from_on"]).slice(0, 10) <= day && String(c["to_on"]).slice(0, 10) >= day)) return null;
  const weekday = WEEK[Math.round((Date.parse(day) - Date.parse(mondayOf(day))) / 86_400_000)];
  const row = hours.find((h) => h["weekday"] === weekday);
  const [opens, closes] = [str(row?.["opens"]), str(row?.["closes"])];
  return row === undefined || !yes(row["open"]) || opens === null || closes === null ? null : { opens: opens.slice(0, 5), closes: closes.slice(0, 5) };
}

export type Room = "full" | "nearly" | "some" | "plenty";
export const roomOf = (taken: number, slots: number): Room => (slots <= 0 || taken < slots * 0.4 ? "plenty" : taken >= slots ? "full" : taken >= slots * 0.75 ? "nearly" : "some");
export interface Proposal {
  at: string;
  room: Room;
}
/** The next three days the shop is open, each in the afternoon and an hour before it closes at the latest. */
export function proposals(hours: Hours, from: string, promised: readonly string[], slots: number, zone: string, count = 3): Proposal[] {
  const out: Proposal[] = [];
  for (let i = 1; i <= 60 && out.length < count; i += 1) {
    const day = addDays(from, i);
    const open = openOn(hours, day);
    if (open === null) continue;
    const last = `${String(Math.max(Number(open.closes.slice(0, 2)) - 1, Number(open.opens.slice(0, 2)))).padStart(2, "0")}:00`;
    out.push({ at: instantIn(day, last < "16:00" ? last : "16:00", zone), room: roomOf(promised.filter((p) => dayIn(p, zone) === day).length, slots) });
  }
  return out;
}
export async function readProposals(port: StaffPort, shop: Row): Promise<Proposal[]> {
  const [hours, jobs] = await Promise.all([readHours(port), port.rows("jobs", { where: [among("state", RUNNING), { column: "promised_at", op: "gte", value: nowIso(port) }] })]);
  return proposals(hours, today(port), jobs.map((j) => String(j["promised_at"])), num(shop["slots_a_day"]) ?? 4, port.zone());
}

// ── kinds of item ────────────────────────────────────────────────────────────
export interface Question {
  id: string;
  key: string;
  text: string;
  answer: "yes_no" | "text" | "choice";
  choices: { key: string; label: string }[];
  warnOn: string | null;
  warning: string;
}
export interface Package {
  id: string;
  kindId: string;
  name: string;
  /** The name in every language it is written in, as the shop holds it. */
  names: unknown;
  price: number | null;
  /** The price is where it begins: the sum is typed. */
  from: boolean;
  quick: boolean;
  minutes: number;
  warrantyMonths: number;
  /** What it takes from the shelf; its price is in the package's. */
  parts: { title: string; quantity: number; itemId: string | null }[];
}
export interface Kind {
  id: string;
  key: string;
  name: string;
  word: string;
  icon: string;
  asksReach: boolean;
  codePossible: boolean;
  keepsItems: boolean;
  approval: boolean;
  /** What is usually wrong: a press writes it into the fault. */
  usual: string[];
  questions: Question[];
  /** What the shop writes down about such an item, or about a job on one. */
  fields: Field[];
  packages: Package[];
}
const listIn = (v: unknown): Row[] => {
  const list: unknown = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(list) ? (list as Row[]) : [];
};
export async function readKinds(port: StaffPort, locale: string): Promise<Kind[]> {
  const active = [eq("active", true)];
  const [kinds, questions, fields, packages, parts] = await Promise.all([
    port.rows("kinds", { where: active, order: "position.asc" }), port.rows("kind_questions", { where: active, order: "position.asc" }), port.rows("kind_fields", { where: active, order: "position.asc" }),
    port.rows("packages", { where: active, order: "position.asc" }), port.rows("package_lines", { where: [eq("type", "part")], order: "position.asc" }),
  ]);
  const [fieldsOf, partsOf] = [groupBy(fields, "kind_id"), groupBy(parts, "package_id")];
  const asked = groupBy(questions, "kind_id");
  const offered = groupBy(packages, "kind_id");
  return kinds.map((k) => {
    const all = (asked.get(String(k["id"])) ?? []).map((q): Question => ({
      id: String(q["id"]), key: String(q["key"]), text: wordsIn(q["text"], locale), answer: q["answer"] as Question["answer"],
      choices: listIn(q["choices"]).map((c) => ({ key: String(c["key"]), label: wordsIn(c["label"], locale) })), warnOn: str(q["warn_on"]), warning: wordsIn(q["warning"], locale),
    }));
    return {
      id: String(k["id"]), key: String(k["key"]), name: wordsIn(k["name"], locale), word: wordsIn(k["item_word"], locale), icon: str(k["icon"]) ?? "wrench",
      asksReach: yes(k["asks_reach"]), codePossible: yes(k["code_possible"]), keepsItems: yes(k["keeps_items"] ?? true), approval: yes(k["has_approval_step"] ?? true),
      usual: all.find((q) => q.key === "usual")?.choices.map((c) => c.label) ?? [], questions: all.filter((q) => q.key !== "usual"),
      // Where items are not kept there is none to write it on.
      fields: fieldsIn(fieldsOf.get(String(k["id"])) ?? [], locale).filter((f) => f.on === "job" || yes(k["keeps_items"] ?? true)),
      packages: (offered.get(String(k["id"])) ?? []).map((p) => ({ id: String(p["id"]), kindId: String(k["id"]), name: wordsIn(p["name"], locale), names: p["name"], price: num(p["price"]), from: yes(p["price_from"]), quick: yes(p["quick"]), minutes: num(p["minutes"]) ?? 0, warrantyMonths: num(p["warranty_months"]) ?? 0,
        parts: (partsOf.get(String(p["id"])) ?? []).map((l) => ({ title: wordsIn(l["title"], locale), quantity: num(l["quantity"]) ?? 1, itemId: idOf(l["inventory_item_id"]) })),
      })),
    };
  });
}

// ── today ────────────────────────────────────────────────────────────────────
export interface Need {
  kind: "question" | "call" | "declined";
  job: Row;
  approval: Row;
  at: string;
}
export interface TodayLists {
  /** Whom no message reached: somebody has to call them. */
  calls: Call[];
  coming: Row[];
  needs: Need[];
  ready: { job: Row; toPay: number }[];
  requests: Row[];
  /** Jobs with an estimate that waits for its prices, and for somebody to send it. */
  drafts: { job: Row; at: string }[];
  /** An answer that came in a moment ago. */
  answered: { job: Row; lines: number; yes: number; at: string } | null;
}
const JUST_NOW = 15 * 60_000;
/** What the counter has to do about a job's answers: a question first, then a wish for a call; else the newest answer counts. */
export function needOf(job: Row, approvals: readonly Row[], notes: readonly Row[] = []): Need | null {
  const last = lastSaid(approvals);
  const at = (a: Row) => String(a["said_at"] ?? a["created_at"]);
  const need = (kind: Need["kind"], of: Row | undefined): Need | null => (of === undefined ? null : { kind, job, approval: of, at: at(of) });
  const question = openQuestion(job, last, notes);
  if (question !== undefined) return need("question", question);
  const wish = openWish(job, last);
  if (wish !== undefined) return need("call", wish);
  const [newest] = last.filter((a) => a["kind"] === "answered");
  return job["state"] === "waiting_approval" && (num(job["open_estimates"]) ?? 0) === 0 && newest !== undefined && (num(newest["lines_yes"]) ?? 0) === 0 ? need("declined", newest) : null;
}
export async function readToday(port: StaffPort): Promise<TodayLists> {
  const day = today(port);
  const zone = port.zone();
  const [calls, written, booked, requests, ready, asked, late] = await Promise.all([
    readCalls(port), port.rows("estimates", { where: [eq("state", "draft")], order: "id.asc", limit: 50 }),
    port.rows("drop_offs", { where: [eq("state", "booked"), { column: "slot_at", op: "gte", value: instantIn(day, "00:00", zone) }, { column: "slot_at", op: "lt", value: instantIn(addDays(day, 1), "00:00", zone) }], order: "slot_at.asc" }),
    port.rows("drop_offs", { where: [eq("state", "requested")], order: "slot_at.asc" }),
    port.rows("jobs", { where: [eq("state", "ready")], order: "ready_at.desc" }),
    port.rows("jobs", { where: [eq("wants_word", 1)] }),
    port.rows("approvals", { where: [eq("kind", "answered"), { column: "said_at", op: "gte", value: new Date(port.now() - JUST_NOW).toISOString() }], order: "said_at.desc,id.desc", limit: 1 }),
  ]);
  const [draftJobs, approvals, spoken, notes, drops, billed] = await Promise.all([port.rows("jobs", { where: [among("id", ids(written, "job_id"))] }), port.rows("approvals", { where: [among("job_id", ids(asked))] }), port.rows("spoken", { where: [among("job_id", ids(asked)), among("kind", ["call", "question"])] }), port.rows("job_notes", { where: [among("job_id", ids(asked)), eq("is_answer", 1)] }), port.rows("drop_offs", { where: [among("id", ids(ready, "drop_off_id"))] }), feesBilled(port, ready)]);
  const said = groupBy([...approvals, ...spoken], "job_id");
  const replies = groupBy(notes, "job_id");
  const of = byId(drops);
  const needs = asked.map((j) => needOf(j, said.get(String(j["id"])) ?? [], replies.get(String(j["id"])) ?? [])).filter((n): n is Need => n !== null);
  const rank = { question: 0, call: 1, declined: 2 };
  const [fresh] = late;
  const freshJob = fresh === undefined ? undefined : (asked.find((j) => String(j["id"]) === String(fresh["job_id"])) ?? (await port.row("jobs", String(fresh["job_id"]))) ?? undefined);
  return {
    calls, coming: booked, requests,
    drafts: draftJobs.filter((j) => !yes(j["ended"]) && j["state"] !== "ready").map((job) => ({ job, at: String(written.find((e) => String(e["job_id"]) === String(job["id"]))!["created_at"]) })),
    needs: needs.sort((a, b) => rank[a.kind] - rank[b.kind] || a.at.localeCompare(b.at)),
    ready: ready.map((job) => ({ job, toPay: owedBy([job], of.get(String(job["drop_off_id"])) ?? null, new Map([[String(job["id"]), feeOf(job, billed) ?? 0]])) })),
    answered: fresh === undefined || freshJob === undefined || (num(fresh["lines_yes"]) ?? 0) === 0 ? null : { job: freshJob, yes: num(fresh["lines_yes"]) ?? 0, lines: (num(fresh["lines_yes"]) ?? 0) + (num(fresh["lines_no"]) ?? 0), at: String(fresh["said_at"]) },
  };
}

// ── who is it ────────────────────────────────────────────────────────────────
export interface Hit {
  person: Row;
  item: Row | null;
  items: Row[];
  jobs: number;
  last: string | null;
}
const digits = (text: string): string => text.replace(/[^\d+]/g, "");
export const isPhone = (text: string): boolean => /^[\d\s+()/.-]+$/.test(text.trim()) && digits(text) !== "";
export const isMail = (text: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
/** Fewer digits than a number here has: something was not heard. */
export const tooShort = (text: string): boolean => digits(text).replace(/^\+/, "").length < 7;
const safe = (text: string): string => text.trim().replace(/[%_\\]/g, "");
/** People whose name, phone or mail holds what was typed, each with the item last here. */
export async function findPeople(port: StaffPort, text: string, limit = 12): Promise<Hit[]> {
  const typed = safe(text);
  if (typed.length < 2) return [];
  const like = (column: string, value: string) => port.rows("people", { where: [{ column, op: "ilike", value: `%${value}%` }], order: "name.asc", limit });
  // A number is found however its blanks were typed.
  const lists = await Promise.all(isPhone(typed) ? [like("phone", typed), like("phone", [...digits(typed)].join("%"))] : typed.includes("@") ? [like("email", typed)] : [like("name", typed), like("company", typed), like("email", typed)]);
  const people = [...byId(lists.flat()).values()];
  // Whose own first or last name begins so comes before one that only holds it.
  const begins = (p: Row) => (String(p["name"]).toLowerCase().split(/\s+/).some((w) => w.startsWith(typed.toLowerCase())) ? 0 : 1);
  return withHistory(port, people.sort((a, b) => begins(a) - begins(b)).slice(0, limit));
}
export async function withHistory(port: StaffPort, people: readonly Row[]): Promise<Hit[]> {
  const of = [among("person_id", ids(people))];
  const [items, jobs] = await Promise.all([port.rows("items", { where: of }), port.rows("jobs", { where: of })]);
  const [mine, done] = [groupBy(items, "person_id"), groupBy(jobs, "person_id")];
  return people.map((person) => {
    const id = String(person["id"]);
    const last = [...(done.get(id) ?? [])].sort((a, b) => String(b["received_at"]).localeCompare(String(a["received_at"])));
    const when = (item: Row) => str(last.find((j) => String(j["item_id"]) === String(item["id"]))?.["received_at"]) ?? str(item["created_at"]) ?? "";
    const own = (mine.get(id) ?? []).filter((i) => !yes(i["archived"])).sort((a, b) => when(b).localeCompare(when(a)));
    return { person, items: own, item: own[0] ?? null, jobs: last.length, last: own[0] === undefined ? (str(last[0]?.["received_at"]) ?? null) : when(own[0]) };
  });
}
export const twins = (hits: readonly Hit[]): boolean => hits.length > 1 && new Set(hits.map((h) => String(h.person["name"]).toLowerCase())).size < hits.length;

// ── a drop-off, as it is taken in ────────────────────────────────────────────
export type Channel = "mail" | "text" | "both";
export interface DraftPerson {
  id: string | null;
  name: string;
  email: string;
  phone: string;
  language: string;
  channel: Channel;
  /** They said yes to texts at the counter. */
  textOk: boolean;
  jobs: number;
  /** A save of theirs was on its way once: look for them before a second one. */
  tried?: boolean;
}
export type First = "estimate" | "package" | "fixed";
export interface DraftItem {
  /** The key of its job's save. */
  key: string;
  jobId: string | null;
  jobNo: string | null;
  itemId: string | null;
  tried?: boolean;
  /** A known item's name; a new one's is made of its kind and colour. */
  title: string | null;
  /** What it is called in the customer's language, where a job before this one says it. */
  titleTheirs?: string | null;
  kindId: string | null;
  colour: string | null;
  make: string;
  fault: string;
  /** By the question's id: "yes", "no", a choice's key, or words. */
  answers: Record<string, string>;
  /** The shop's own fields, by their id: only what was typed here. */
  values: Values;
  reach: string;
  first: First;
  packageId: string | null;
  price: string;
  /** What a fixed price is for. */
  priceFor: string;
  comebackOf?: string;
  warranty?: boolean;
  /** Why a comeback is paid for all the same; the customer reads it only where staff write it into the estimate. */
  notCovered?: string;
  technicianId?: string | null;
  /** When it was said to be ready before the rest was asked. */
  readyBy?: string;
  /** What a comeback does again, at no charge. */
  again?: string[];
}
export interface Draft {
  /** The key of the drop-off's save, and its part of the address until it is saved. */
  key: string;
  id: string | null;
  no: string | null;
  /** When it was last kept: on this device, or by Adminium once it has a number. */
  at: string;
  /** The booking it came from. */
  bookingId: string | null;
  person: DraftPerson;
  items: DraftItem[];
  /** The one on show. */
  open: number;
}
export const emptyItem = (over: Partial<DraftItem> = {}): DraftItem => ({ key: newKey(), jobId: null, jobNo: null, itemId: null, title: null, kindId: null, colour: null, make: "", fault: "", answers: {}, values: {}, reach: "", first: "estimate", packageId: null, price: "", priceFor: "", ...over });
export const emptyPerson = (over: Partial<DraftPerson> = {}): DraftPerson => ({ id: null, name: "", email: "", phone: "", language: "", channel: "mail", textOk: false, jobs: 0, ...over });
export const personOf = (row: Row, jobs = 0): DraftPerson => ({ id: String(row["id"]), name: str(row["name"]) ?? "", email: str(row["email"]) ?? "", phone: str(row["phone"]) ?? "", language: str(row["language"]) ?? "", channel: (str(row["channel"]) as Channel | null) ?? "mail", textOk: yes(row["text_ok"]), jobs });
export const newDraft = (port: StaffPort, person: DraftPerson, items: DraftItem[] = [emptyItem()], bookingId: string | null = null): Draft => ({ key: newKey(), id: null, no: null, at: nowIso(port), bookingId, person, items, open: 0 });

export type Missing = "item" | "colour" | "fault" | "package" | "price";
/** What an item still lacks before it is saved; the first is what the page says. */
export function missingOf(item: DraftItem, packages: readonly Package[] = []): Missing[] {
  const out: Missing[] = [];
  if (item.kindId === null) out.push("item");
  else if (item.title === null && (item.colour ?? "").trim() === "") out.push("colour");
  if (item.fault.trim() === "") out.push("fault");
  if (item.first === "package") {
    const chosen = packages.find((p) => p.id === item.packageId);
    if (chosen === undefined) out.push("package");
    else if ((chosen.from || chosen.price === null) && priceIn(item.price) === null) out.push("price");
  }
  if (item.first === "fixed" && priceIn(item.price) === null) out.push("price");
  return out;
}
/** A price as typed, "149", "149,50" or "1.249,00": null when it is none. */
export function priceIn(text: string): number | null {
  const t = text.replace(/[\s€$£]/g, "");
  const normal = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  return /^\d+(\.\d{1,2})?$/.test(normal) ? Number(normal) : null;
}
/** A usual fault pressed: written as its own sentence before what is there, and taken out by a second press. */
export function withUsual(fault: string, usual: string): string {
  const said = `${usual}.`;
  if (fault.includes(said)) return fault.replace(said, "").replace(/\s{2,}/g, " ").trim();
  return fault.trim() === "" ? said : `${said} ${fault.trim()}`;
}

/** The words a save writes that are not somebody's own: in the page's language, so they are the screen's to give. */
export interface SaveWords {
  titleOf: (item: DraftItem, kind: Kind) => string;
  /** The same in the customer's language. */
  theirsOf?: (item: DraftItem, kind: Kind) => string;
  battery: string;
  key: string;
}
export interface Shop {
  kinds: readonly Kind[];
  settings: Row;
  words: SaveWords;
  /** The checks a new job of a kind begins with. */
  checks?: (kindId: unknown) => Row[];
}
/** A package as the customer reads it on their slip and invoice; without a language of theirs, as the page says it. */
const calledIn = (p: Package, language: string): string => (language === "" ? p.name : wordsIn(p.names, language) || p.name);
const isCalled = (p: Package, title: unknown): boolean => p.name === title || namesOf(p.names).includes(String(title));
/** What the job is worked at from the start: a package, a price that stands, or what a comeback does again. */
export function linesOf(item: DraftItem, { kinds, settings }: Pick<Shop, "kinds" | "settings">, language = ""): Row[] {
  const withTax = settings["prices_with_tax"] === undefined ? {} : { with_tax: yes(settings["prices_with_tax"]) };
  if (item.warranty === true) return (item.again ?? []).map((title) => ({ source: "warranty", type: "work", title, price: 0, quantity: 1, ...withTax }));
  if (item.first === "package") {
    const p = kinds.flatMap((k) => k.packages).find((one) => one.id === item.packageId);
    return p === undefined ? [] : [{ source: "package", type: "work", title: calledIn(p, language), price: priceIn(item.price) ?? p.price ?? 0, quantity: 1, minutes: p.minutes, warranty_months: p.warrantyMonths, ...withTax }];
  }
  return item.first === "fixed" ? [{ source: "agreed", type: "work", title: item.priceFor.trim() === "" ? item.fault.trim().slice(0, 200) : item.priceFor.trim(), price: priceIn(item.price) ?? 0, quantity: 1, ...withTax }] : [];
}
/** What a package takes comes along as a part of the job. It is noted only: nothing leaves the stock before somebody takes it. */
const takesOf = (kinds: readonly Kind[], packageId: string | null): Row[] => (kinds.flatMap((k) => k.packages).find((p) => p.id === packageId)?.parts ?? []).map((p) => clean({ title: p.title, qty: p.quantity, inventory_item_id: p.itemId ?? undefined }));
const partsFor = (item: DraftItem, shop: Pick<Shop, "kinds">): Row[] => (item.first === "package" && item.warranty !== true ? takesOf(shop.kinds, item.packageId) : []);
function jobOf(draft: Draft, item: DraftItem, shop: Shop): Row {
  const kind = shop.kinds.find((k) => k.id === item.kindId)!;
  const minutes = item.first === "package" ? kind.packages.find((p) => p.id === item.packageId)?.minutes : undefined;
  return clean({
    kind_id: item.kindId, item_id: item.itemId ?? undefined, customer_short: shortName(draft.person.name), fault: item.fault.trim(), public_title: shop.words.titleOf(item, kind), title_theirs: item.titleTheirs ?? (shop.words.theirsOf ?? shop.words.titleOf)(item, kind),
    price_type: item.first === "fixed" ? "fixed" : (str(shop.settings["price_type_default"]) ?? undefined), planned_minutes: minutes, channel: draft.person.channel, language: draft.person.language === "" ? undefined : draft.person.language,
    comeback_of: item.comebackOf, warranty_case: item.warranty, not_covered_reason: item.notCovered, technician_id: item.technicianId ?? undefined, promised_at: item.readyBy,
  });
}
/** The answers as rows: an answer the shop wants to be warned of says that it was. */
const answersOf = (item: DraftItem, kind: Kind | undefined): Row[] =>
  (kind?.questions ?? []).flatMap((q) => {
    const answer = item.answers[q.id];
    return answer === undefined || answer.trim() === "" ? [] : [{ question_id: q.id, answer, ...(q.warnOn !== null && answer === q.warnOn ? { warned: true } : {}) }];
  });
function belowJob(item: DraftItem, shop: Shop, language: string): ChildRows {
  const kind = shop.kinds.find((k) => k.id === item.kindId);
  const both = kind?.questions.find((q) => q.key === "battery_key");
  const stays = both !== undefined && item.answers[both.id] === "yes" ? [{ what: shop.words.battery }, { what: shop.words.key }] : [];
  const lists: ChildRows = { job_answers: answersOf(item, kind), accessories: stays, job_lines: linesOf(item, shop, language), job_parts: partsFor(item, shop), item_values: filledIn(kind?.fields ?? [], "job", item.values), job_checks: shop.checks?.(item.kindId) ?? [] };
  return Object.fromEntries(Object.entries(lists).filter(([, list]) => list.length > 0));
}
const withValues = (rows: Row[]) => (rows.length === 0 ? {} : { children: { item_values: rows } });
/** Their name with the same mail or phone, written while a first try was on its way. */
async function sameAs(port: StaffPort, p: DraftPerson): Promise<Row | null> {
  const [column, value] = p.email !== "" ? ["email", p.email] : ["phone", p.phone];
  return (await port.rows("people", { where: [eq("name", p.name.trim()), eq(column!, value!.trim())], limit: 1 }))[0] ?? null;
}
export const splitMake = (text: string): Row => {
  const [make = "", ...model] = text.trim().split(/\s+/);
  return clean({ make: make === "" ? undefined : make, model: model.length === 0 ? undefined : model.join(" ") });
};
export async function savePerson(port: StaffPort, p: DraftPerson, clientKey?: string): Promise<Row> {
  return port.save("people", clean({ name: p.name.trim(), email: p.email.trim() || undefined, phone: p.phone.trim() || undefined, language: p.language || undefined, channel: p.channel, text_ok: p.textOk || undefined }), clientKey === undefined ? {} : { clientKey });
}

/**
 * A drop-off as Adminium holds it: the person and the items they are new, then the drop-off with every job, its answers
 * and its first work in one save under the draft's key. Pressed again after a broken line it finds what is there already;
 * a drop-off that is saved is brought up to what the page now says.
 */
export async function saveDropOff(port: StaffPort, draft: Draft, settled: Shop, keep: (draft: Draft) => void = () => undefined): Promise<Draft> {
  let d = draft;
  const shop = d.items.some((item) => item.jobId === null) ? { ...settled, checks: settled.checks ?? (await checksByKind(port)) } : settled;
  const put = (patch: Partial<Draft>) => keep((d = { ...d, ...patch }));
  const putItem = (i: number, patch: Partial<DraftItem>) => put({ items: d.items.map((item, k) => (k === i ? { ...item, ...patch } : item)) });
  if (d.person.id === null) {
    const there = d.person.tried === true ? await sameAs(port, d.person) : null;
    put({ person: { ...d.person, tried: true } });
    put({ person: { ...d.person, id: String((there ?? (await savePerson(port, d.person, `${d.key}-p`)))["id"]) } });
  }
  for (const [i, item] of d.items.entries()) {
    const kind = shop.kinds.find((k) => k.id === item.kindId);
    if (item.itemId !== null) await saveValues(port, { item_id: item.itemId }, kind?.fields ?? [], item.values);
    if (item.itemId !== null || kind?.keepsItems !== true) continue;
    const name = shop.words.titleOf(item, kind);
    const before = item.tried === true ? (await port.rows("items", { where: [eq("person_id", d.person.id), eq("public_name", name)], order: "id.desc", limit: 1 }))[0] : undefined;
    putItem(i, { tried: true });
    const row = before ?? (await port.save("items", clean({ person_id: d.person.id, kind_id: item.kindId, colour: item.colour ?? undefined, ...splitMake(item.make), public_name: name }), { clientKey: `${item.key}-i`, ...withValues(filledIn(kind.fields, "item", item.values)) }));
    putItem(i, { itemId: String(row["id"]) });
  }
  const reach = d.items.find((i) => i.reach.trim() !== "")?.reach.trim();
  const said = clean({ kind_id: d.items[0]?.kindId, language: d.person.language || undefined, channel: d.person.channel, ...(reach === undefined ? {} : isMail(reach) ? { reach_email: reach } : { reach_phone: reach }) });
  if (d.id === null && d.bookingId === null) {
    const row = await port.save("drop_offs", { source: "counter", state: "arrived", person_id: d.person.id, ...said }, { clientKey: d.key, children: { jobs: d.items.map((item) => ({ ...jobOf(d, item, shop), children: belowJob(item, shop, d.person.language) })) } });
    const jobs = await port.rows("jobs", { where: [eq("drop_off_id", String(row["id"]))], order: "id.asc" });
    put({ id: String(row["id"]), no: str(row["number"]), at: nowIso(port), items: d.items.map((item, i) => ({ ...item, jobId: idOf(jobs[i]?.["id"]), jobNo: str(jobs[i]?.["number"]) })) });
    return d;
  }
  if (d.id === null) {
    const booking = await port.row("drop_offs", d.bookingId!);
    // Another device may have let them in a moment ago.
    const row = booking?.["state"] === "arrived" ? booking : await port.update("drop_offs", d.bookingId!, { state: "arrived", person_id: d.person.id, new_name: null, new_email: null, new_phone: null, ...said });
    put({ id: d.bookingId, no: str(row["number"]) });
  } else await port.update("drop_offs", d.id, said);
  for (const [i, item] of d.items.entries()) {
    if (item.jobId === null) {
      const row = await port.save("jobs", { drop_off_id: d.id, ...jobOf(d, item, shop) }, { clientKey: item.key, children: belowJob(item, shop, d.person.language) });
      putItem(i, { jobId: String(row["id"]), jobNo: str(row["number"]) });
    } else await bringUp(port, d, item, shop);
  }
  put({ at: nowIso(port) });
  return d;
}
/** A job that is there already, brought up to the page: what differs, and nothing else. */
async function bringUp(port: StaffPort, draft: Draft, item: DraftItem, shop: Shop): Promise<void> {
  const id = item.jobId!;
  const of = { where: [eq("job_id", id)] };
  const kind = shop.kinds.find((k) => k.id === item.kindId);
  const [job, answers, lines, parts] = await Promise.all([port.row("jobs", id), port.rows("job_answers", of), port.rows("job_lines", of), port.rows("job_parts", of)]);
  const wanted = jobOf(draft, item, shop);
  const patch = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => k !== "warranty_case" && String(job?.[k] ?? "") !== String(v ?? "")));
  if (Object.keys(patch).length > 0) await port.update("jobs", id, patch);
  for (const row of answersOf(item, kind)) {
    const there = answers.find((a) => String(a["question_id"]) === row["question_id"]);
    if (there === undefined) await port.save("job_answers", { job_id: id, ...row });
    else if (there["answer"] !== row["answer"]) await port.update("job_answers", String(there["id"]), { answer: row["answer"], warned: row["warned"] === true });
  }
  const mine = lines.filter((l) => yes(l["live"] ?? 1)).filter((l) => l["source"] === "package" || l["source"] === "agreed" || l["source"] === "warranty");
  const now = linesOf(item, shop, draft.person.language);
  const same = (a: Row, b: Row) => a["title"] === b["title"] && a["source"] === b["source"] && cents(a["price"]) === cents(b["price"]);
  const [added, gone] = [now.filter((line) => !mine.some((l) => same(l, line))), mine.filter((line) => !now.some((l) => same(l, line)))];
  await saveValues(port, { job_id: id }, kind?.fields ?? [], item.values);
  // The parts before the lines: a try that broke in between still sees by the lines that the package changed.
  const noted = parts.filter((p) => idOf(p["job_line_id"]) === null && p["state"] === "typed");
  const wants = partsFor(item, shop);
  const left = gone.filter((l) => l["source"] === "package").flatMap((l) => (kind?.packages ?? []).filter((p) => isCalled(p, l["title"])).flatMap((p) => p.parts.map((one) => one.title)));
  for (const p of noted) if (left.includes(String(p["title"])) && !wants.some((w) => w["title"] === p["title"])) await port.update("job_parts", String(p["id"]), { state: "given_back" });
  if (added.some((l) => l["source"] === "package")) for (const w of wants) if (!noted.some((p) => p["title"] === w["title"])) await port.save("job_parts", { job_id: id, ...w });
  for (const line of added) await port.save("job_lines", { job_id: id, ...line });
  // What was agreed is never deleted: it no longer counts, and the job keeps that it was once said.
  for (const line of gone) await port.update("job_lines", String(line["id"]), { state: "dropped" });
}

/** A saved drop-off with all that was written about it, for the tablet, the customer's page and the slip. */
export interface Taken {
  drop: Row;
  /** What was signed at the drop-off, for whoever may read it. */
  signed: Row | null;
  person: Row | null;
  jobs: Row[];
  items: Map<string, Row>;
  kinds: Map<string, Row>;
  /** The pictures of each item as it came in, by the job's id, in the order they were taken. */
  photos: Map<string, string[]>;
  marks: Map<string, Row[]>;
  stays: Map<string, Row[]>;
  /** Damage seen after the customer signed. */
  later: Map<string, Row[]>;
  answers: Map<string, Row[]>;
  lines: Map<string, Row[]>;
  /** What was asked, by the question's id. */
  questions: Map<string, Row>;
}
/**
 * The customer reads another language than was noted: from here on it is theirs, for this drop-off and the next, and what
 * stands on their slip is called anew in it. `titled` says what a job's item is called there. Gives back what is held now.
 */
export async function speakTo(port: StaffPort, taken: Taken, language: string, kinds: readonly Kind[], titled: (job: Row, item: Row | undefined) => string | null): Promise<Taken> {
  const packages = kinds.flatMap((k) => k.packages);
  if (taken.person !== null && taken.person["language"] !== language) await port.update("people", String(taken.person["id"]), { language });
  const jobs: Row[] = [];
  const lines = new Map(taken.lines);
  for (const job of taken.jobs) {
    const id = String(job["id"]);
    jobs.push(await port.update("jobs", id, clean({ language, title_theirs: titled(job, taken.items.get(String(job["item_id"]))) ?? undefined })));
    // Read anew: a try before this one may have written some of it. A line stays as it was written, so one in their
    // language takes its place, at the same price.
    const there = await port.rows("job_lines", { where: [eq("job_id", id), eq("live", 1)] });
    const renamed: Row[] = [];
    for (const line of there) {
      const pack = line["source"] === "package" ? packages.find((p) => p.kindId === String(job["kind_id"]) && isCalled(p, line["title"])) : undefined;
      const title = pack === undefined ? line["title"] : calledIn(pack, language);
      if (title === line["title"]) {
        renamed.push(line);
        continue;
      }
      if (!there.some((l) => l !== line && l["source"] === "package" && l["title"] === title)) {
        const same = Object.fromEntries(["source", "type", "price", "quantity", "minutes", "warranty_months", "with_tax"].map((column) => [column, line[column] ?? undefined]));
        renamed.push(await port.save("job_lines", { job_id: id, ...clean(same), title }));
      }
      await port.update("job_lines", String(line["id"]), { state: "dropped" });
    }
    lines.set(id, renamed);
  }
  // Last: while it still says the old language, a try that broke off is made again.
  const drop = await port.update("drop_offs", String(taken.drop["id"]), { language });
  return { ...taken, drop, jobs, lines };
}
/** Written at the drop-off, and not taken off again before the customer signed. */
const LISTED = eq("state", "written");
/** How items looked as they came in: each job's pictures, in the order they were taken. */
export async function asTaken(port: StaffPort, jobs: readonly Row[]): Promise<Map<string, string[]>> {
  const rows = await port.rows("job_photos", { where: [among("job_id", ids(jobs)), LISTED], order: "id.asc" });
  return new Map([...groupBy(rows, "job_id")].map(([id, list]) => [id, list.flatMap((r) => str(r["photo"]) ?? [])]));
}
/** Off the slip again, while it is not signed yet. */
export const takeOffSlip = (port: StaffPort, table: "marks" | "accessories", row: Row): Promise<Row> => port.update(table, String(row["id"]), { state: "removed" });
/** Damage nobody saw at the drop-off: an entry of its own, with the day and who saw it, and never a line of what was signed. */
export async function seenLater(port: StaffPort, jobId: string, body: string, file: Blob | null, press: { key: string; ref?: string }): Promise<Row> {
  if (file !== null) press.ref ??= await port.upload("findings", "photos", file, "later.jpg");
  return port.save("findings", { job_id: jobId, body: body.trim(), seen_later: true, urgency: "notice", ...(press.ref === undefined ? {} : { photos: [press.ref] }) }, { clientKey: press.key });
}
export async function readTaken(port: StaffPort, id: string): Promise<Taken | null> {
  const drop = await port.row("drop_offs", id);
  if (drop === null) return null;
  const jobs = await port.rows("jobs", { where: [eq("drop_off_id", id)], order: "id.asc" });
  const of = { where: [among("job_id", ids(jobs))] };
  const person = idOf(drop["person_id"]);
  const [signed, who, items, kinds, marks, stays, answers, lines, questions] = await Promise.all([
    port.me().can("signatures", "read") ? port.rows("signatures", { where: [eq("drop_off_id", id)], limit: 1 }) : [], person === null ? null : port.row("people", person), port.rows("items", { where: [among("id", ids(jobs, "item_id"))] }), port.rows("kinds"), port.rows("marks", { where: [...of.where, LISTED], order: "id.asc" }), port.rows("accessories", { where: [...of.where, LISTED], order: "id.asc" }), port.rows("job_answers", of), port.rows("job_lines", { where: [...of.where, eq("live", 1)] }), port.rows("kind_questions"),
  ]);
  const [photos, later] = await Promise.all([asTaken(port, jobs), port.rows("findings", { where: [...of.where, eq("seen_later", true)], order: "id.asc" })]);
  return { photos, later: groupBy(later, "job_id"), drop, signed: signed[0] ?? null, person: who, jobs, items: byId(items), kinds: byId(kinds), marks: groupBy(marks, "job_id"), stays: groupBy(stays, "job_id"), answers: groupBy(answers, "job_id"), lines: groupBy(lines, "job_id"), questions: byId(questions) };
}
/** A saved drop-off as a draft again: opened on another device, or gone back to. */
export function draftOf({ drop, person, jobs, answers, lines }: Taken, kinds: readonly Kind[]): Draft {
  return {
    key: String(drop["client_key"] ?? drop["id"]), id: String(drop["id"]), no: str(drop["number"]), at: String(drop["created_at"]), bookingId: null, open: 0,
    person: { ...(person === null ? emptyPerson() : personOf(person)), channel: drop["channel"] as Channel, language: str(drop["language"]) ?? "" },
    items: jobs.map((j) => {
      const [line] = lines.get(String(j["id"])) ?? [];
      const pack = line?.["source"] === "package" ? kinds.flatMap((k) => k.packages).find((p) => isCalled(p, line["title"]) && p.kindId === String(j["kind_id"])) : undefined;
      const asked = (answers.get(String(j["id"])) ?? []).map((a) => [String(a["question_id"]), str(a["answer"]) ?? ""] as const);
      return emptyItem({
        jobId: String(j["id"]), jobNo: str(j["number"]), itemId: idOf(j["item_id"]), title: str(j["public_title"]), kindId: idOf(j["kind_id"]), fault: str(j["fault"]) ?? "", answers: Object.fromEntries(asked), reach: str(drop["reach_phone"]) ?? str(drop["reach_email"]) ?? "",
        first: pack !== undefined ? "package" : line?.["source"] === "agreed" ? "fixed" : "estimate", packageId: pack?.id ?? null, price: line === undefined ? "" : String(num(line["price"]) ?? ""), priceFor: line?.["source"] === "agreed" ? String(line["title"]) : "",
        ...(idOf(j["comeback_of"]) === null ? {} : { comebackOf: idOf(j["comeback_of"])!, warranty: yes(j["warranty_case"]), again: (lines.get(String(j["id"])) ?? []).filter((l) => l["source"] === "warranty").map((l) => String(l["title"])) }), technicianId: idOf(j["technician_id"]),
      });
    }),
  };
}
/** The drop-offs somebody is at just now: arrived, and not finished at the counter. */
export async function readRunning(port: StaffPort): Promise<{ drop: Row; jobs: Row[] }[]> {
  const drops = await port.rows("drop_offs", { where: [eq("state", "arrived"), eq("intake_done", false)], order: "created_at.desc", limit: 30 });
  const jobs = groupBy(await port.rows("jobs", { where: [among("drop_off_id", ids(drops))] }), "drop_off_id");
  return drops.map((drop) => ({ drop, jobs: jobs.get(String(drop["id"])) ?? [] }));
}

/** The most pictures of one item. */
export const PHOTOS = 6;
/** Pictures a row holds, such as those a visitor sent with their request. */
export const photosOf = (row: Row): string[] => {
  const v = row["photos"];
  const list: unknown = typeof v === "string" && v.startsWith("[") ? JSON.parse(v) : v;
  return Array.isArray(list) ? list.map((p) => (typeof p === "string" ? p : String((p as Row)["ref"] ?? ""))) : [];
};
/** A picture of the item as it comes in. The first one also shows the job on lists, and there it is a file of its own. */
export async function addPhoto(port: StaffPort, id: string, file: Blob, name: string, key: string = newKey()): Promise<string[]> {
  const [job] = await port.rows("jobs", { where: [eq("id", id)], limit: 1 });
  await port.save("job_photos", { job_id: id, photo: await port.upload("job_photos", "photo", file, name) }, { clientKey: key });
  if (job !== undefined && str(job["picture"]) === null) await port.update("jobs", id, { picture: await port.upload("jobs", "picture", file, name, id) }).catch(() => undefined);
  return (await asTaken(port, [{ id }])).get(id) ?? [];
}

export interface Promised {
  readyBy: string | null;
  limit: number | null;
  /** The fee they agreed to pay when they decline, or null. */
  fee: number | null;
  codeRefused: boolean;
  signature: Blob | null;
  signedName: string;
  /** The version of the shop's terms they signed for. */
  termsVersion: string | null;
  /** What is noted on each job: taken in without a signature, or how it is unlocked. */
  notes: readonly string[];
}
/**
 * What was agreed, and the intake done. The jobs first: finishing the drop-off sends the customer's mail, which says the
 * day. Work that is agreed already goes on to the bench.
 */
export async function finishIntake(port: StaffPort, taken: Taken, said: Promised, sent: { signature?: string; signed?: true; noted?: true } = {}): Promise<void> {
  for (const job of taken.jobs) {
    if (job["state"] !== "received") continue;
    const id = String(job["id"]);
    await port.update("jobs", id, clean({ promised_at: said.readyBy ?? undefined, limit_amount: said.limit, check_fee_agreed: said.fee, code_refused: said.codeRefused }));
  }
  if (sent.noted !== true) {
    for (const body of said.notes) for (const job of taken.jobs) await port.save("job_notes", { job_id: job["id"], body });
    sent.noted = true;
  }
  if (said.signature !== null && sent.signed !== true) {
    // What was signed stands from its first moment: a second try finds it.
    const [there] = await port.rows("signatures", { where: [eq("drop_off_id", String(taken.drop["id"]))], limit: 1 });
    if (there === undefined) sent.signature ??= await port.upload("signatures", "signature", said.signature, "signature.png");
    if (there === undefined) await port.save("signatures", clean({ drop_off_id: taken.drop["id"], signature: sent.signature, signed_name: said.signedName, signed_terms: said.termsVersion ?? undefined }), { clientKey: `signature-of-drop-off-${String(taken.drop["id"])}` });
    sent.signed = true;
  }
  await port.update("drop_offs", String(taken.drop["id"]), { intake_done: true });
  for (const job of taken.jobs) {
    if (job["state"] === "received" && (num(job["live_lines"]) ?? 0) > 0) await port.update("jobs", String(job["id"]), { state: "to_do" }).catch(() => undefined);
  }
}

// ── finding a job ────────────────────────────────────────────────────────────
export interface Found {
  open: Row[];
  older: Row[];
  /** Whose it is in full, by the person's id. */
  names: Map<string, string>;
  /** What was done, by the job's id: its first line. */
  did: Map<string, string>;
}
const ENDED = ["collected", "left_behind", "voided"];
/** Jobs a line of words points at: by the item, by whose it is, or by their phone where the role may read it. */
export async function findJobs(port: StaffPort, text: string): Promise<Found> {
  const typed = safe(text);
  const limit = 200;
  const split = (all: Row[]) => ({ open: all.filter((j) => !ENDED.includes(String(j["state"]))), older: all.filter((j) => ENDED.includes(String(j["state"]))) });
  // A slip's number: everything that came in with it.
  const asked = askedFor(text);
  if (asked.kind === "drop_off") {
    const drops = await port.rows("drop_offs", { where: [eq("number", asked.number)], limit: 1 });
    return { ...split(await port.rows("jobs", { where: [among("drop_off_id", ids(drops))], order: "id.asc" })), names: new Map(), did: new Map() };
  }
  const people = port.me().can("people", "read") && typed.length >= 2 ? await findPeopleOnly(port, typed) : [];
  const like = (column: string): Promise<Row[]> => port.rows("jobs", { where: [{ column, op: "ilike", value: `%${typed}%` }], order: "id.desc", limit });
  const lists = await Promise.all([like("public_title"), like("customer_short"), like("number"), port.rows("jobs", { where: [among("person_id", ids(people))], order: "id.desc", limit })]);
  const all = [...byId(lists.flat()).values()].sort((a, b) => String(b["received_at"]).localeCompare(String(a["received_at"])));
  const lines = await port.rows("job_lines", { where: [among("job_id", ids(all.filter((j) => ENDED.includes(String(j["state"]))).slice(0, 40)))], order: "id.desc" });
  return { ...split(all), did: new Map(lines.map((l) => [String(l["job_id"]), str(l["title"]) ?? ""])), names: new Map(people.map((p) => [String(p["id"]), String(p["name"])])) };
}
/** Nothing is asked yet: the jobs that came in last. */
export const readRecent = (port: StaffPort): Promise<Row[]> => port.rows("jobs", { where: [among("state", [...RUNNING, "ready"])], order: "id.desc", limit: 8 });
async function findPeopleOnly(port: StaffPort, typed: string): Promise<Row[]> {
  const like = (column: string, value: string) => port.rows("people", { where: [{ column, op: "ilike", value: `%${value}%` }], limit: 50 });
  return (await Promise.all(isPhone(typed) ? [like("phone", typed), like("phone", [...digits(typed)].join("%"))] : [like("name", typed), like("email", typed)])).flat();
}

// ── handing over ─────────────────────────────────────────────────────────────
export type Way = "till_receipt" | "card" | "bank_transfer" | "not";
export interface Handing {
  job: Row;
  /** Whether a mail can go out at all; null when it can't be asked. */
  mails: boolean | null;
  drop: Row | null;
  person: Row | null;
  /** The job and those of the same drop-off that are ready too. */
  jobs: Row[];
  lines: Map<string, Row[]>;
  stays: Map<string, Row[]>;
  /** Pictures and damage of the drop-off, and what was seen after it, by the job's id. */
  photos: Map<string, string[]>;
  later: Map<string, Row[]>;
  marks: Map<string, Row[]>;
  items: Map<string, Row>;
  /** Its invoices that stand, newest first. */
  invoices: Row[];
  paid: Row | null;
  handover: Row | null;
  /** Agreed for a declined estimate and not billed yet, by the job's id. */
  fees: Map<string, number>;
  /** The safety checks it goes back with not all right, by the job's id: what is checked, and what the customer was told. */
  unsafe: Map<string, Unsafe[]>;
}
export interface Unsafe {
  /** The check on its job. */
  id: string;
  /** The check's name, in the shop's languages. */
  what: unknown;
  note: string | null;
}
/** What is still owed for these jobs: their work not billed yet, and what is open on the drop-off's invoices. */
export const owedBy = (jobs: readonly Row[], drop: Row | null, fees: ReadonlyMap<string, number> = new Map()): number => (jobs.reduce((n, j) => n + cents(j["to_bill"]) + cents(fees.get(String(j["id"])) ?? 0), 0) + cents(drop?.["balance"])) / 100;
export async function readHanding(port: StaffPort, id: string): Promise<Handing | null> {
  const job = await port.row("jobs", id);
  if (job === null) return null;
  const dropId = idOf(job["drop_off_id"]);
  const personId = idOf(job["person_id"]);
  const [drop, person, sisters, handovers, invoices] = await Promise.all([
    dropId === null ? null : port.row("drop_offs", dropId), personId === null ? null : port.row("people", personId),
    dropId === null ? [] : port.rows("jobs", { where: [eq("drop_off_id", dropId), eq("state", "ready")], order: "id.asc" }), port.rows("handovers", { where: [eq("job_id", id)], limit: 1 }),
    port.rows("invoices", { where: [dropId === null ? eq("job_id", id) : eq("drop_off_id", dropId), eq("state", "sent")], order: "id.desc" }),
  ]);
  const jobs = job["state"] === "ready" && sisters.length > 0 ? sisters : [job];
  const of = { where: [among("job_id", ids(jobs))] };
  const [marks, lines, stays, items, payments, billed, failed, mails] = await Promise.all([
    port.rows("marks", { where: [...of.where, LISTED] }), port.rows("job_lines", of), port.rows("accessories", { where: [...of.where, LISTED] }), port.rows("items", { where: [among("id", ids(jobs, "item_id"))] }), port.rows("payments", { where: [among("invoice_id", ids(invoices))], order: "paid_at.desc" }),
    feesBilled(port, jobs),
    port.rows("job_checks", { where: [among("job_id", ids(jobs)), eq("unsafe", 1)], order: "id.asc" }),
    port.mails().catch(() => null),
  ]);
  const named = byId(failed.length === 0 ? [] : await port.rows("checklist_items", { where: [among("id", ids(failed, "checklist_item_id"))] }));
  const repaired = new Set(jobs.filter((j) => j["outcome"] === "repaired").map((j) => String(j["id"])));
  const left = failed.filter((c) => c["when"] === "after" || !repaired.has(String(c["job_id"])));
  const unsafe = new Map([...groupBy(left, "job_id")].map(([id, list]) => [id, list.map((c) => ({ id: String(c["id"]), what: named.get(String(c["checklist_item_id"]))?.["text"], note: str(c["note"]) }))]));
  const fees = new Map<string, number>();
  for (const j of jobs) {
    const fee = feeOf(j, billed);
    if (fee !== null) fees.set(String(j["id"]), fee);
  }
  const [photos, later] = await Promise.all([asTaken(port, jobs), port.rows("findings", { where: [...of.where, eq("seen_later", true)], order: "id.asc" })]);
  return { photos, later: groupBy(later, "job_id"), job, mails, drop, person, jobs, lines: groupBy(lines, "job_id"), stays: groupBy(stays, "job_id"), marks: groupBy(marks, "job_id"), items: byId(items), invoices, paid: payments[0] ?? null, handover: handovers[0] ?? null, fees, unsafe };
}
/** The work of a job that no invoice has yet. */
export const openLines = (lines: readonly Row[] | undefined): Row[] => (lines ?? []).filter((l) => yes(l["live"] ?? 1) && !yes(l["billed"]) && l["type"] !== "note");

/**
 * Where an invoice is written and a payment is taken. The pages for money bring their own; whoever hands over needs only
 * these two, each under a key of its own, so a second try is never a second invoice or a second payment.
 */
export interface Till {
  bill(port: StaffPort, what: { jobs: readonly Row[]; lines: readonly Row[]; fees: ReadonlyMap<string, number>; feeTitle: string; drop: Row | null; person: Row | null; key: string; notes?: readonly string[] }): Promise<Row>;
  pay(port: StaffPort, what: { invoice: Row; amount: number; way: Exclude<Way, "not">; receipt: string; key: string }): Promise<Row>;
}
/** The invoice a till receipt's number is on already; null when it is free. */
export async function receiptUsed(port: StaffPort, receipt: string): Promise<string | null> {
  const [hit] = await port.rows("payments", { where: [eq("till_receipt_no", receipt.trim())], limit: 1 });
  return hit === undefined ? null : (str((await port.row("invoices", String(hit["invoice_id"])))?.["number"]) ?? "");
}

export interface HandPlan {
  jobs: readonly Row[];
  way: Way | null;
  receipt: string;
  /** Why it goes out unpaid, and who says so. */
  reason: string;
  staffId: string | null;
  isCustomer: boolean;
  collectedBy: string;
  proof: "slip" | "known" | "id_seen" | "message";
  oldParts: "given" | "disposed" | "supplier" | "none";
  signature: Blob | null;
  feeTitle: string;
  /** The things that stayed with an item and go back now, by their ids. */
  back: readonly string[];
  /** What the customer is told is not safe, by the job's id: it stands on the handover and on the invoice. */
  told?: ReadonlyMap<string, readonly string[]>;
}
/** How far a handover got: kept by the page, so "Try again" goes on after the last step that was saved. */
export interface HandProgress {
  keys: { invoice: string; payment: string };
  invoice?: Row;
  paid?: string[];
  signature?: string;
  done?: string[];
  step?: "invoice" | "payment" | "handover";
}
export const newProgress = (): HandProgress => ({ keys: { invoice: newKey(), payment: newKey() } });
/** The invoice, then the payment, then the item: nothing is open any more when the item goes. */
export async function handOver(port: StaffPort, h: Handing, plan: HandPlan, progress: HandProgress, by: Till = moneyTill): Promise<Row[]> {
  const lines = plan.jobs.flatMap((j) => openLines(h.lines.get(String(j["id"]))));
  const fees = new Map([...h.fees].filter(([id]) => plan.jobs.some((j) => String(j["id"]) === id)));
  progress.step = "invoice";
  if (progress.invoice === undefined && (lines.some((l) => cents(l["gross"]) !== 0) || fees.size > 0)) progress.invoice = await by.bill(port, { jobs: plan.jobs, lines, fees, feeTitle: plan.feeTitle, notes: plan.jobs.flatMap((j) => plan.told?.get(String(j["id"])) ?? []), drop: h.drop, person: h.person, key: progress.keys.invoice });
  progress.step = "payment";
  if (plan.way !== null && plan.way !== "not" && plan.way !== "bank_transfer") {
    const made = idOf(progress.invoice?.["id"]);
    // Read again: what a pay link brought in the meantime is not taken twice.
    const all = await port.rows("invoices", { where: [among("id", [...ids(h.invoices), ...(made === null ? [] : [made])])], order: "id.desc" });
    progress.paid ??= [];
    for (const [i, invoice] of all.filter((one) => cents(one["balance"]) > 0).entries()) {
      if (progress.paid.includes(String(invoice["id"]))) continue;
      const n = progress.paid.length;
      await by.pay(port, { invoice, amount: num(invoice["balance"])!, way: plan.way, receipt: n === 0 ? plan.receipt : `${plan.receipt.trim()}/${String(n + 1)}`, key: i === 0 && n === 0 ? progress.keys.payment : `${progress.keys.payment}-${String(invoice["id"])}` });
      progress.paid.push(String(invoice["id"]));
    }
  }
  progress.step = "handover";
  if (plan.signature !== null) progress.signature ??= await port.upload("handovers", "signature", plan.signature, "signature.png");
  progress.done ??= [];
  const made: Row[] = [];
  const there = await port.rows("handovers", { where: [among("job_id", ids(plan.jobs))] });
  for (const job of plan.jobs) {
    const id = String(job["id"]);
    const before = there.find((r) => String(r["job_id"]) === id);
    if (before !== undefined) {
      made.push(before);
      continue;
    }
    for (const a of h.stays.get(id) ?? []) if (str(a["given_back_at"]) === null && plan.back.includes(String(a["id"]))) await port.update("accessories", String(a["id"]), { given_back_at: nowIso(port) });
    const unpaid = plan.way === "not" || plan.way === "bank_transfer";
    made.push(
      await port.save(
        "handovers",
        clean({ job_id: id, is_customer: plan.isCustomer, collected_by: plan.isCustomer ? undefined : plan.collectedBy.trim(), proof: plan.proof, old_parts: plan.oldParts, signature: progress.signature, safety_note: plan.told?.get(id)?.join("\n").slice(0, 1000) || undefined, unpaid_reason: unpaid ? plan.reason.trim() : undefined, noted_by_staff: unpaid ? (plan.staffId ?? undefined) : undefined }),
        { clientKey: `${progress.keys.payment}-h${id}` },
      ),
    );
    progress.done.push(id);
  }
  // It has left the shop: nobody works on it any more, so no clock runs on.
  for (const time of await port.rows("times", { where: [among("job_id", ids(plan.jobs)), { column: "stopped_at", op: "is_null" }] })) await stopClock(port, String(time["id"]));
  return made;
}

// ── a quick job ──────────────────────────────────────────────────────────────
export interface QuickPlan {
  pack: Package;
  /** What the shop calls such an item, "Bike": nobody typed another name. */
  item: string;
  price: number;
  way: "till_receipt" | "card";
  receipt: string;
  person: DraftPerson | null;
  settings: Row;
}
export interface QuickProgress {
  keys: { job: string; invoice: string; payment: string };
  job?: Row;
  invoice?: Row;
  personId?: string;
  paid?: true;
}
export const newQuick = (): QuickProgress => ({ keys: { job: newKey(), invoice: newKey(), payment: newKey() } });
/** Two saves and the payment: the work that is done and handed over already, its invoice, then what was paid for it. */
export async function doQuick(port: StaffPort, plan: QuickPlan, progress: QuickProgress, by: Till = moneyTill): Promise<Row> {
  const { pack } = plan;
  const make = (parts: Row[]) => port.save(
    "jobs",
    { quick: true, state: "ready", outcome: "repaired", kind_id: pack.kindId, public_title: plan.item, title_theirs: plan.item },
    { clientKey: progress.keys.job, children: { job_lines: [{ source: "package", type: "work", title: calledIn(pack, plan.person?.language ?? ""), price: plan.price, quantity: 1, minutes: pack.minutes, warranty_months: pack.warrantyMonths, ...(plan.settings["prices_with_tax"] === undefined ? {} : { with_tax: yes(plan.settings["prices_with_tax"]) }) }], handovers: [{ proof: "known" }], ...(parts.length === 0 ? {} : { job_parts: parts }) } },
  );
  const taken = takenAtOnce(port, pack.parts);
  progress.job ??= await make(taken).catch((error: unknown) => {
    // They stand at the counter: when the stock cannot be asked, the job is done without it.
    if (taken.length === 0 || !stockAway(error)) throw error;
    return make([]);
  });
  let person: Row | null = null;
  if (plan.person !== null) {
    progress.personId ??= plan.person.id ?? String((await savePerson(port, plan.person))["id"]);
    person = await port.row("people", progress.personId);
  }
  if (progress.invoice === undefined) {
    const lines = await port.rows("job_lines", { where: [eq("job_id", String(progress.job["id"]))] });
    progress.invoice = await by.bill(port, { jobs: [progress.job], lines, fees: new Map(), feeTitle: "", drop: null, person, key: progress.keys.invoice });
  }
  if (progress.paid !== true) await by.pay(port, { invoice: progress.invoice, amount: plan.price, way: plan.way, receipt: plan.receipt, key: progress.keys.payment });
  progress.paid = true;
  return progress.job;
}

// ── a comeback, and an item's past ───────────────────────────────────────────
export interface Past {
  job: Row;
  person: Row | null;
  item: Row | null;
  lines: Row[];
  handover: Row | null;
  invoice: Row | null;
  technician: Row | null;
}
export async function readPast(port: StaffPort, id: string): Promise<Past | null> {
  const job = await port.row("jobs", id);
  if (job === null) return null;
  const one = (table: string, key: unknown) => (idOf(key) === null || !port.me().can(table, "read") ? null : port.row(table, idOf(key)!));
  const [person, item, technician, lines, handovers, billed] = await Promise.all([
    one("people", job["person_id"]), one("items", job["item_id"]), one("staff", job["technician_id"]), port.rows("job_lines", { where: [eq("job_id", id)] }), port.rows("handovers", { where: [eq("job_id", id)], limit: 1 }),
    port.rows("invoices", { where: [idOf(job["drop_off_id"]) === null ? eq("job_id", id) : eq("drop_off_id", idOf(job["drop_off_id"])!), eq("state", "sent")], order: "id.desc", limit: 1 }),
  ]);
  return { job, person, item, technician, lines: lines.filter((l) => yes(l["live"] ?? 1) && l["type"] !== "note"), handover: handovers[0] ?? null, invoice: billed[0] ?? null };
}
/** A line's last day under warranty: its own months from the day it was collected, or null when it has none. */
export function warrantyEnd(collected: string | null, months: unknown): string | null {
  const n = num(months) ?? 0;
  if (collected === null || n <= 0) return null;
  const [y, m, d] = collected.slice(0, 10).split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
/** How long a line is under warranty from its pickup: a check or a note is nothing that could be put right. */
export const monthsOf = (line: Row): number => (line["type"] === "check" || line["type"] === "note" ? 0 : (num(line["warranty_months"]) ?? 0));
/** The latest work on an item that is still under warranty: with it a new fault may be the shop's to put right. */
export async function covered(port: StaffPort, itemId: string): Promise<{ job: Row; until: string; work: string[] } | null> {
  const jobs = await port.rows("jobs", { where: [eq("item_id", itemId), eq("state", "collected")], order: "collected_at.desc", limit: 20 });
  if (jobs.length === 0) return null;
  const lines = groupBy(await port.rows("job_lines", { where: [among("job_id", ids(jobs))] }), "job_id");
  for (const job of jobs) {
    const day = str(job["collected_at"]) === null ? null : dayIn(String(job["collected_at"]), port.zone());
    const runs = (lines.get(String(job["id"])) ?? []).filter((l) => yes(l["live"] ?? 1)).flatMap((l) => {
      const end = warrantyEnd(day, monthsOf(l));
      return end !== null && end >= today(port) ? [{ end, title: str(l["title"]) ?? "" }] : [];
    });
    if (runs.length > 0) return { job, until: runs.map((r) => r.end).sort().at(-1)!, work: runs.map((r) => r.title) };
  }
  return null;
}
export interface History {
  /** The kind's own fields, and what is filled in for the item and for its jobs. */
  fields: Row[];
  values: Row[];
  item: Row;
  person: Row | null;
  /** Newest first; those of an owner before are counted and not shown. */
  jobs: { job: Row; lines: Row[]; declined: Row[]; collected: string | null }[];
  before: number;
}
export async function readHistory(port: StaffPort, id: string): Promise<History | null> {
  const item = await port.row("items", id);
  if (item === null) return null;
  const all = await port.rows("jobs", { where: [eq("item_id", id)], order: "id.desc" });
  const owner = idOf(item["person_id"]);
  // Whoever may not read whose a job is sees them all: there is no name on any.
  const mine = all.filter((j) => j["person_id"] === undefined || idOf(j["person_id"]) === owner).sort((a, b) => String(b["received_at"]).localeCompare(String(a["received_at"])));
  const of = { where: [among("job_id", ids(mine))] };
  const [fields, ofItem, ofJobs, person, lines, asked, said, handovers] = await Promise.all([
    port.rows("kind_fields", { where: [eq("kind_id", item["kind_id"]), eq("active", true)] }), port.rows("item_values", { where: [eq("item_id", id)] }), port.rows("item_values", of),
    owner === null || !port.me().can("people", "read") ? null : port.row("people", owner), port.rows("job_lines", of), port.rows("estimate_lines", of), port.rows("approvals", of), port.rows("handovers", of),
  ]);
  const picked = await port.rows("approval_lines", { where: [among("approval_id", ids(said))] });
  const no = new Set(picked.filter((p) => !yes(p["chosen"])).map((p) => String(p["estimate_line_id"])));
  const [byJob, askedOf] = [groupBy(lines, "job_id"), groupBy(asked.filter((l) => no.has(String(l["id"]))), "job_id")];
  return {
    item, person, fields, values: [...ofItem, ...ofJobs], before: all.length - mine.length,
    jobs: mine.map((job) => ({ job, lines: (byJob.get(String(job["id"])) ?? []).filter((l) => yes(l["live"] ?? 1) && l["type"] !== "note"), declined: askedOf.get(String(job["id"])) ?? [], collected: str(handovers.find((h) => String(h["job_id"]) === String(job["id"]))?.["collected_on"]) ?? (str(job["collected_at"]) === null ? null : dayIn(String(job["collected_at"]), port.zone())) })),
  };
}
/** Items by their name, their make, their number, or whose they are; the newest when nothing is asked. */
export async function findItems(port: StaffPort, text: string): Promise<{ item: Row; person: Row | null }[]> {
  const typed = safe(text);
  const limit = 50;
  const like = (column: string) => port.rows("items", { where: [{ column, op: "ilike", value: `%${typed}%` }], order: "id.desc", limit });
  const reads = port.me().can("people", "read");
  const owners = typed === "" || !reads ? [] : await findPeopleOnly(port, typed);
  // A frame number or an IMEI may stand in a field of the shop's own.
  const written = typed === "" ? [] : await port.rows("item_values", { where: [{ column: "value", op: "ilike", value: `%${typed}%` }], order: "id.desc", limit });
  const lists = typed === "" ? [await port.rows("items", { order: "id.desc", limit })] : await Promise.all([port.rows("items", { where: [among("id", ids(written, "item_id"))], limit }), like("public_name"), like("make"), like("model"), like("identifier"), port.rows("items", { where: [among("person_id", ids(owners))], limit })]);
  const items = [...byId(lists.flat()).values()].sort((a, b) => Number(b["id"]) - Number(a["id"])).slice(0, limit);
  const people = reads ? byId(await port.rows("people", { where: [among("id", ids(items, "person_id"))] })) : new Map<string, Row>();
  return items.map((item) => ({ item, person: people.get(String(item["person_id"])) ?? null }));
}
/** The latest messages, or only those that did not get to anybody. */
export const readMessages = (port: StaffPort, trouble: boolean): Promise<Row[]> => port.rows("messages", { ...(trouble ? { where: [among("state", ["failed", "skipped"])] } : {}), order: "id.desc", limit: 60 });
