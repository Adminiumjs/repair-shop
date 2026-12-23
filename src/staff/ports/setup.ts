/**
 * What set-up read and write beyond single rows: the kinds, their packages, the hours, the settings. Functions over the one port
 * (`../port.ts`), so each works on a live shop and on the made-up one, and is tested without a screen.
 */
import { byIban } from "../../data/banks.ts";
import { groupBy, idOf, num, str, yes, type Row } from "../../data/rows.ts";
import { LEAST_WARRANTY } from "../../data/warranty.ts";
import { KIND_SEEDS, rowsOf, type KindSeed } from "../../kinds/seeds.ts";
import { refusalOf, type Condition, type CustomerPage, type Money, type ShopText, type StaffPort } from "../port.ts";

export type { StaffPort } from "../port.ts";

const eq = (column: string, value: unknown): Condition => ({ column, op: "eq", value });

// ── words in more than one language ──────────────────────────────────────────
export type Texts = Record<string, string>;
/** What a `{ "en-US": … }` column holds, whatever the database hands it out as; plain text stands for English. */
export function textsOf(v: unknown): Texts {
  if (typeof v === "string") {
    if (!v.trimStart().startsWith("{")) return v.trim() === "" ? {} : { "en-US": v };
    try {
      return textsOf(JSON.parse(v));
    } catch {
      return { "en-US": v };
    }
  }
  return typeof v === "object" && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== "")) : {};
}
/** The same texts with one language written anew; emptied it goes, as long as another stays. */
export function withText(v: unknown, language: string, text: string): Texts {
  const { [language]: _, ...rest } = textsOf(v);
  return text.trim() === "" ? (Object.keys(rest).length === 0 ? textsOf(v) : rest) : { ...rest, [language]: text.trim() };
}
/** Writes one language of some texts, into the row as it stands now: what somebody else wrote in another language stays. */
export async function putTexts(port: StaffPort, table: string, id: string, texts: Record<string, string>, language: string): Promise<Row> {
  const row = await port.row(table, id);
  return port.update(table, id, Object.fromEntries(Object.entries(texts).map(([column, text]) => [column, withText(row?.[column], language, text)])));
}
export interface ChoiceText {
  key: string;
  label: Texts;
}
export function choicesOf(v: unknown): ChoiceText[] {
  const list: unknown = typeof v === "string" && v.trim() !== "" ? JSON.parse(v) : v;
  return Array.isArray(list) ? list.map((c: Row) => ({ key: String(c["key"]), label: textsOf(c["label"]) })) : [];
}

// ── the kinds ────────────────────────────────────────────────────────────────
export interface KindRow {
  row: Row;
  id: string;
  key: string;
  active: boolean;
  fields: Row[];
  questions: Row[];
  /** What is usually wrong: a question of its own, whose choices are the buttons of the drop-off. */
  usual: Row | null;
  lists: { row: Row; items: Row[] }[];
  packages: Row[];
}
export const USUAL = "usual";
const byPlace = { order: "position.asc" } as const;
const placeOf = (r: Row): number => num(r["position"]) ?? 0;
const inPlace = (rows: readonly Row[] = []): Row[] => [...rows].sort((a, b) => placeOf(a) - placeOf(b) || Number(a["id"]) - Number(b["id"]));

export async function readKinds(port: StaffPort): Promise<KindRow[]> {
  const [kinds, fields, questions, lists, items, packages] = await Promise.all([port.rows("kinds", byPlace), port.rows("kind_fields", byPlace), port.rows("kind_questions", byPlace), port.rows("checklists"), port.rows("checklist_items", byPlace), port.rows("packages", byPlace)]);
  const [f, q, l, i, p] = [groupBy(fields, "kind_id"), groupBy(questions, "kind_id"), groupBy(lists, "kind_id"), groupBy(items, "checklist_id"), groupBy(packages, "kind_id")];
  return inPlace(kinds).map((row) => {
    const id = String(row["id"]);
    const asked = inPlace(q.get(id));
    return {
      row, id, key: String(row["key"]), active: yes(row["active"]), fields: inPlace(f.get(id)), questions: asked.filter((one) => one["key"] !== USUAL), usual: asked.find((one) => one["key"] === USUAL) ?? null,
      lists: (l.get(id) ?? []).map((list) => ({ row: list, items: inPlace(i.get(String(list["id"]))) })), packages: inPlace(p.get(id)),
    };
  });
}
const kindBy = async (port: StaffPort, key: string): Promise<Row | null> => (await port.rows("kinds", { where: [eq("key", key)], limit: 1 }))[0] ?? null;

/**
 * Takes a kind into use, with its content. It is put in once: a kind that is there already, whatever the shop made of it,
 * is only switched on again. All its rows come in one save, so a broken line leaves the whole kind or nothing of it, and
 * the kind's own key makes a second press, or a second device, find the first one's.
 */
export async function takeUpKind(port: StaffPort, seed: KindSeed): Promise<string> {
  const on = async (row: Row): Promise<string> => {
    if (!yes(row["active"])) await port.update("kinds", String(row["id"]), { active: true });
    return String(row["id"]);
  };
  const there = await kindBy(port, seed.key);
  if (there !== null) return on(there);
  const { kind, fields, questions, checklists, packages } = rowsOf(seed);
  try {
    const made = await port.save("kinds", kind, {
      children: { kind_fields: fields, kind_questions: questions, checklists: checklists.map(({ row, items }) => ({ ...row, children: { checklist_items: items } })), packages },
    });
    return String(made["id"]);
  } catch (error) {
    const theirs = await kindBy(port, seed.key).catch(() => null);
    if (theirs === null) throw error;
    return on(theirs);
  }
}
/** Not offered at the drop-off any more. Nothing of it is removed: its jobs, items and texts stay as they are. */
export const leaveKind = async (port: StaffPort, id: string): Promise<void> => void (await port.update("kinds", id, { active: false }));
/** The kinds in use are these and no others. */
export async function chooseKinds(port: StaffPort, keys: readonly string[]): Promise<void> {
  const before = await port.rows("kinds");
  for (const seed of KIND_SEEDS) if (keys.includes(seed.key)) await takeUpKind(port, seed);
  for (const row of before) if (yes(row["active"]) && !keys.includes(String(row["key"])) && KIND_SEEDS.some((s) => s.key === row["key"])) await leaveKind(port, String(row["id"]));
}
/** What a kind brings, counted: what is asked and looked at, and what is on its price list. */
export const countOf = (seed: KindSeed): { asked: number; packages: number } => ({ asked: seed.questions.filter((q) => q.key !== USUAL).length + seed.checklists.reduce((n, l) => n + l.items.length, 0), packages: seed.packages.length });

/** A key for a row somebody adds: kept with what is typed, so a second press finds the first one's row. */
export const ownKey = (): string => `own_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
/** Saves a row that has a key of its own below its parent; a second try after a lost answer finds it there. */
async function once(port: StaffPort, table: string, parent: string, values: Row): Promise<Row> {
  try {
    return await port.save(table, values);
  } catch (error) {
    const there = (await port.rows(table, { where: [eq(parent, values[parent]), eq("key", values["key"])], limit: 1 }).catch(() => []))[0];
    if (there === undefined) throw error;
    return there;
  }
}
export interface Typed {
  key: string;
  text: string;
  type: string;
  choices: ChoiceText[];
  warnOn: string;
  warning: string;
  online: boolean;
  on: "item" | "job";
  safety: boolean;
  needsValue: boolean;
  needsPhoto: boolean;
}
export const typedNew = (over: Partial<Typed> = {}): Typed => ({ key: ownKey(), text: "", type: "yes_no", choices: [], warnOn: "", warning: "", online: false, on: "item", safety: false, needsValue: false, needsPhoto: false, ...over });
export function typedOf(row: Row, language: string, text: "text" | "label"): Typed {
  return {
    key: String(row["key"]), text: textsOf(row[text])[language] ?? "", type: str(row["answer"]) ?? str(row["type"]) ?? "yes_no", choices: choicesOf(row["choices"]), warnOn: str(row["warn_on"]) ?? "", warning: textsOf(row["warning"])[language] ?? "",
    online: yes(row["online"]), on: row["on"] === "job" ? "job" : "item", safety: yes(row["safety"]), needsValue: yes(row["needs_value"]), needsPhoto: yes(row["needs_photo"]),
  };
}
const choicesFor = (typed: Typed): ChoiceText[] | null => (typed.type === "choice" ? typed.choices.filter((c) => Object.keys(c.label).length > 0) : null);
export type Part = "kind_questions" | "kind_fields" | "checklist_items";
const PARENT: Record<Part, string> = { kind_questions: "kind_id", kind_fields: "kind_id", checklist_items: "checklist_id" };
/** A question, a field or a check as it was typed: a new one at the end of its list, or the one that is there. */
export async function savePart(port: StaffPort, part: Part, typed: Typed, language: string, at: { id: string } | { parent: string; position: number }): Promise<Row> {
  const now = "id" in at ? await port.row(part, at.id) : null;
  const column = part === "kind_fields" ? "label" : "text";
  const said: Row = { [column]: withText(now?.[column], language, typed.text) };
  if (part === "kind_questions") {
    const warns = typed.type !== "text" && typed.warnOn !== "";
    Object.assign(said, { answer: typed.type, choices: choicesFor(typed), online: typed.online, warn_on: warns ? typed.warnOn : null, warning: warns ? withText(now?.["warning"], language, typed.warning) : null });
  } else if (part === "kind_fields") Object.assign(said, { type: typed.type, choices: choicesFor(typed), on: typed.on });
  else Object.assign(said, { safety: typed.safety, needs_value: typed.needsValue, needs_photo: typed.needsPhoto });
  return "id" in at ? port.update(part, at.id, said) : once(port, part, PARENT[part], { ...said, key: typed.key, [PARENT[part]]: at.parent, position: at.position });
}
/** Where the jobs and items keep what was answered to each. */
const USED: Record<Part, readonly [table: string, column: string]> = { kind_fields: ["item_values", "field_id"], kind_questions: ["job_answers", "question_id"], checklist_items: ["job_checks", "checklist_item_id"] };
/** Takes one away for good, when nothing was ever written to it. Else it stays, and says how often it is used where this person may know. */
export async function takeOut(port: StaffPort, part: Part, id: string): Promise<{ gone: true } | { gone: false; used: number | null }> {
  const [table, column] = USED[part];
  if (port.me().can(table, "read")) {
    const used = (await port.rows(table, { where: [eq(column, id)] })).length;
    if (used > 0) return { gone: false, used };
  }
  try {
    await port.remove(part, id);
  } catch (error) {
    const r = refusalOf(error);
    // Rows stand on it: Adminium would take them along if it were told to, and is not.
    if (r?.status === 409) return { gone: false, used: null };
    // Gone already: the first try's answer was lost, or somebody else took it out.
    if (r?.status !== 404) throw error;
  }
  return { gone: true };
}
export const setActive = async (port: StaffPort, table: string, id: string, active: boolean): Promise<void> => void (await port.update(table, id, { active }));
/** The rows in a new order: only those that moved are written. */
export async function putInOrder(port: StaffPort, table: string, rows: readonly Row[]): Promise<void> {
  for (const [i, row] of rows.entries()) if (placeOf(row) !== i + 1) await port.update(table, String(row["id"]), { position: i + 1 });
}
export const moved = <T>(list: readonly T[], from: number, to: number): T[] => {
  const out = [...list];
  const [one] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, one!);
  return out;
};
export const lastPlace = (rows: readonly Row[]): number => rows.reduce((top, r) => Math.max(top, placeOf(r)), 0) + 1;

// ── the packages ─────────────────────────────────────────────────────────────
/** The shortest warranty a package may have. */
export const WARRANTY_MONTHS = LEAST_WARRANTY;
export async function readParts(port: StaffPort): Promise<Map<string, Row[]>> {
  return groupBy((await port.rows("package_lines", byPlace)).filter((l) => l["type"] === "part"), "package_id");
}
export interface PackageTyped {
  key: string;
  kindId: string;
  /** What it is called, in each language that was written in. */
  names: Texts;
  price: number | null;
  from: boolean;
  minutes: number;
  months: number;
  quick: boolean;
  /** The part that goes with it: a name, or an item of the stock. */
  part: { title: string; itemId: string | null } | null;
}
export async function savePackage(port: StaffPort, typed: PackageTyped, language: string, at: { id: string; parts: readonly Row[] } | { position: number }): Promise<Row> {
  const said: Row = { price: typed.price, price_from: typed.from, minutes: typed.minutes, warranty_months: typed.months, quick: typed.quick };
  const part: Row | null = typed.part === null ? null : { type: "part", title: { [language]: typed.part.title }, inventory_item_id: typed.part.itemId === null ? null : Number(typed.part.itemId), quantity: 1, position: 1 };
  if ("position" in at) {
    try {
      return await port.save("packages", { ...said, key: typed.key, kind_id: typed.kindId, name: textsOf(typed.names), position: at.position }, part === null ? {} : { children: { package_lines: [part] } });
    } catch (error) {
      const there = (await port.rows("packages", { where: [eq("kind_id", typed.kindId), eq("key", typed.key)], limit: 1 }).catch(() => []))[0];
      if (there === undefined) throw error;
      return there;
    }
  }
  const now = await port.row("packages", at.id);
  const row = await port.update("packages", at.id, { ...said, name: Object.entries(typed.names).reduce((all: unknown, [l, text]) => withText(all, l, text), now?.["name"]) });
  const [first] = at.parts;
  if (part === null) for (const line of at.parts) await port.remove("package_lines", String(line["id"]));
  else if (first === undefined) await port.save("package_lines", { ...part, package_id: at.id });
  else await port.update("package_lines", String(first["id"]), { title: withText(first["title"], language, typed.part!.title), inventory_item_id: part["inventory_item_id"] });
  return row;
}
export interface PriceChange {
  id: string;
  /** What the page showed before: changed by somebody else since, it is refused. */
  was: Row;
  patch: Row;
}
/** Saves what was changed in the list, one package after the other; `done` hears each, so what is left can be tried again. */
export async function savePrices(port: StaffPort, changes: readonly PriceChange[], done: (id: string) => void): Promise<void> {
  for (const c of changes) {
    await port.update("packages", c.id, c.patch, undefined, Object.fromEntries(Object.keys(c.patch).map((k) => [k, c.was[k] ?? null])));
    done(c.id);
  }
}
const OVER = new Set(["collected", "left_behind", "voided"]);
/** How many jobs that are not over have this package already, on an estimate or among their work; null when this person may not know. */
export async function agreedWith(port: StaffPort, pack: Row): Promise<number | null> {
  const { can } = port.me();
  if (!can("jobs", "read") || !can("estimates", "read") || !can("estimate_lines", "read") || !can("job_lines", "read")) return null;
  const names = [...new Set(Object.values(textsOf(pack["name"])))];
  const [offered, work] = await Promise.all([port.rows("estimate_lines", { where: [eq("package_id", pack["id"])] }), names.length === 0 ? [] : port.rows("job_lines", { where: [eq("source", "package"), { column: "title", op: "in", value: names }] })]);
  const estimates = await port.rows("estimates", { where: [{ column: "id", op: "in", value: [...new Set(offered.map((l) => idOf(l["estimate_id"])))] }, { column: "state", op: "in", value: ["sent", "answered"] }] });
  const ids = [...new Set([...estimates, ...work].map((r) => idOf(r["job_id"])).filter((id): id is string => id !== null))];
  return (await port.rows("jobs", { where: [{ column: "id", op: "in", value: ids }] })).filter((j) => !OVER.has(String(j["state"])) && (pack["kind_id"] === undefined || idOf(j["kind_id"]) === idOf(pack["kind_id"]))).length;
}

// ── the hours ────────────────────────────────────────────────────────────────
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];
export interface DayHours {
  day: Day;
  open: boolean;
  opens: string;
  closes: string;
}
/** What a shop that has said nothing yet is offered: common hours, to be changed before they are saved. */
const PROPOSED: Record<Day, [string, string] | null> = { mon: ["09:00", "18:00"], tue: ["09:00", "18:00"], wed: ["09:00", "18:00"], thu: ["09:00", "18:00"], fri: ["09:00", "18:00"], sat: ["10:00", "14:00"], sun: null };
export function hoursOf(rows: readonly Row[]): DayHours[] {
  return DAYS.map((day) => {
    const row = rows.find((r) => r["weekday"] === day);
    const [opens, closes] = PROPOSED[day] ?? ["", ""];
    return row === undefined ? { day, open: rows.length === 0 && PROPOSED[day] !== null, opens, closes } : { day, open: yes(row["open"]), opens: str(row["opens"]) ?? "", closes: str(row["closes"]) ?? "" };
  });
}
/** "9", "9.30", "930" and "18:00" as a clock says them; null when it is no time. */
export function clockIn(text: string): string | null {
  const t = text.trim();
  const m = /^(\d{1,2})(?:[:.h]?(\d{2}))?$/.exec(t);
  if (m === null) return null;
  const [h, min] = [Number(m[1]), Number(m[2] ?? 0)];
  return h > 23 || min > 59 ? null : `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
export type HoursFault = "time" | "order" | "none";
/** What is wrong with a day's hours, or null. */
export function faultOf(d: DayHours): HoursFault | null {
  if (!d.open) return null;
  const [from, to] = [clockIn(d.opens), clockIn(d.closes)];
  return from === null || to === null ? "time" : from >= to ? "order" : null;
}
export async function saveHours(port: StaffPort, hours: readonly DayHours[]): Promise<void> {
  const rows = await port.rows("opening_hours");
  for (const d of hours) {
    const said: Row = { open: d.open, opens: clockIn(d.opens), closes: clockIn(d.closes) };
    const row = rows.find((r) => r["weekday"] === d.day);
    if (row !== undefined) {
      if (yes(row["open"]) !== d.open || (str(row["opens"]) ?? null) !== said["opens"] || (str(row["closes"]) ?? null) !== said["closes"]) await port.update("opening_hours", String(row["id"]), said);
      continue;
    }
    try {
      await port.save("opening_hours", { weekday: d.day, ...said });
    } catch (error) {
      // Another device was quicker, or the first try's answer was lost.
      const there = (await port.rows("opening_hours", { where: [eq("weekday", d.day)], limit: 1 }).catch(() => []))[0];
      if (there === undefined) throw error;
      await port.update("opening_hours", String(there["id"]), said);
    }
  }
}
/** Days with the same hours stand together: "Mon–Fri 09:00–18:00, Sat 10:00–14:00". */
export function hoursInWords(hours: readonly DayHours[], dayName: (day: Day) => string): string {
  const out: { from: Day; to: Day; time: string }[] = [];
  for (const d of hours) {
    const time = d.open ? `${clockIn(d.opens) ?? d.opens}–${clockIn(d.closes) ?? d.closes}` : "";
    const last = out.at(-1);
    if (last !== undefined && last.time === time && DAYS.indexOf(last.to) === DAYS.indexOf(d.day) - 1) last.to = d.day;
    else out.push({ from: d.day, to: d.day, time });
  }
  return out.filter((o) => o.time !== "").map((o) => `${o.from === o.to ? dayName(o.from) : `${dayName(o.from)}–${dayName(o.to)}`} ${o.time}`).join(", ");
}

// ── the settings ─────────────────────────────────────────────────────────────
/** The shop's one row of settings, or null while nobody has saved any. */
export const readSettings = async (port: StaffPort): Promise<Row | null> => (await port.rows("settings", { limit: 1 }))[0] ?? null;
/** What a shop is called until it says its name: the row of settings cannot be without one. */
export const NO_NAME = "Repair Shop";
export const nameOf = (shop: Row | null): string | null => {
  const name = str(shop?.["shop_name"]);
  return name === null || name === NO_NAME ? null : name;
};
/** An invoice names one of the two; which one is the shop's to know. */
export const hasTaxNumber = (shop: Row | null): boolean => str(shop?.["tax_number"]) !== null || str(shop?.["vat_id"]) !== null;
/** Changes what is named and nothing else; what somebody else changed since the page was read (`shown`) is refused. */
export async function saveSettings(port: StaffPort, patch: Row, shown?: Row | null): Promise<Row> {
  const row = await readSettings(port);
  if (row === null) {
    try {
      return await port.save("settings", { shop_name: NO_NAME, ...patch });
    } catch (error) {
      // Refused because another device made the one row in the same moment: then it is that one.
      const there = refusalOf(error) === null ? null : await readSettings(port);
      if (there === null) throw error;
      return port.update("settings", String(there["id"]), patch);
    }
  }
  const seen = shown === undefined || shown === null ? undefined : Object.fromEntries(Object.keys(patch).map((k) => [k, shown[k] ?? null]));
  return port.update("settings", String(row["id"]), patch, undefined, seen);
}
/** Billed once, the money stays: asked again at the press, for an invoice somebody made in the meantime. */
export class Billed extends Error {}
export async function setCurrency(port: StaffPort, code: string): Promise<void> {
  const { currency } = await port.money();
  if (currency === code) return;
  if (currency !== null && (await port.rows("invoices", { limit: 1 })).length > 0) throw new Billed();
  await port.setCurrency(code);
}
export interface TransferTo {
  holder: string;
  iban: string | null;
  bic: string | null;
  account: string | null;
  bankCode: string | null;
}
/** Where a customer sends money by bank; null until the shop has said it, and then no transfer is asked for. */
export function transferTo(shop: Row | null): TransferTo | null {
  const of = (part: string) => str(shop?.[`transfer_${part}`]);
  const [holder, iban, bic, account, bankCode] = [of("holder"), of("iban"), of("bic"), of("account"), of("bank_code")];
  const country = str(shop?.["country"]);
  // The account of the country the shop is in now; one of a country before stays kept, and nobody is asked to pay there.
  if (country !== null && byIban(country)) return holder === null || iban === null ? null : { holder, iban, bic, account: null, bankCode: null };
  if (country !== null) return holder === null || account === null || bankCode === null ? null : { holder, iban: null, bic: null, account, bankCode };
  return holder === null || (iban === null && (account === null || bankCode === null)) ? null : { holder, iban, bic, account, bankCode };
}
/** The official wording of the EU repair form is not confirmed in this release, so it cannot be switched on. */
export const EU_FORM_CHECKED = false;
/** The add-ons a customer can pay online with. */
const PAY_ONLINE = ["stripe", "paypal", "square"];
export const paysOnline = (port: StaffPort): boolean => port.addOns().some((key) => PAY_ONLINE.includes(key));

// ── what is still missing ────────────────────────────────────────────────────
export const MISSING = ["currency", "kinds", "name", "address", "vat", "taxid", "prices", "page", "mails", "hours", "bank", "reply", "team", "terms", "texts"] as const;
export type MissingKey = (typeof MISSING)[number];
export interface Missing {
  key: MissingKey;
  /** The first job goes better with it; the others can wait. */
  first: boolean;
  /** Nothing is open for sure: a rate of nought is right for some shops, and only they know. */
  check?: true;
  n?: number;
  of?: number;
  /** The legal texts that are not published. */
  texts?: ShopText[];
}
export interface ShopNow {
  settings: Row | null;
  kinds: KindRow[];
  hours: Row[];
  team: Row[];
  published: readonly ShopText[];
  texts: boolean;
  /** Null when Adminium did not say: then nothing is claimed about it. */
  mails: boolean | null;
  page: CustomerPage;
  money: Money;
}
export async function readShop(port: StaffPort): Promise<ShopNow> {
  const [settings, kinds, hours, team, published, texts, mails, page, money] = await Promise.all([
    readSettings(port), readKinds(port), port.rows("opening_hours"), port.rows("staff", { order: "name.asc" }), port.published().catch((): ShopText[] => []), port.texts().catch(() => false),
    port.mails().catch(() => null), port.customerPage().catch((): CustomerPage => ({ state: "unknown", url: null })), port.money(),
  ]);
  return { settings, kinds, hours, team, published, texts, mails, page, money };
}
export function missingIn(shop: ShopNow): Missing[] {
  const { settings: s } = shop;
  const inUse = shop.kinds.filter((k) => k.active);
  const packages = inUse.flatMap((k) => k.packages.filter((p) => yes(p["active"])));
  const unpriced = packages.filter((p) => num(p["price"]) === null).length;
  // Customers sign the terms at the counter; the page where they ask for a day also has to say who the shop is and what it keeps.
  const asked: ShopText[] = yes(s?.["slots_online"]) ? ["terms", "privacy", "legal_notice"] : ["terms"];
  const unpublished = asked.filter((kind) => !shop.published.includes(kind));
  const out: (Missing | false)[] = [
    shop.money.currency === null && { key: "currency", first: true },
    inUse.length === 0 && { key: "kinds", first: true },
    nameOf(s) === null && { key: "name", first: true },
    (str(s?.["street"]) === null || str(s?.["city"]) === null || str(s?.["country"]) === null) && { key: "address", first: true },
    (num(s?.["tax_rate"]) ?? 0) === 0 && { key: "vat", first: true, check: true },
    !hasTaxNumber(s) && { key: "taxid", first: false },
    unpriced > 0 && { key: "prices", first: true, n: unpriced, of: packages.length },
    // An estimate is answered there, so it matters before the first one goes out.
    shop.page.state !== "on" && { key: "page", first: true },
    shop.mails === false && { key: "mails", first: true },
    shop.hours.length === 0 && { key: "hours", first: false },
    transferTo(s) === null && { key: "bank", first: false },
    str(s?.["reply_to"]) === null && { key: "reply", first: false },
    !shop.team.some((p) => yes(p["active"])) && { key: "team", first: false },
    unpublished.length > 0 && { key: "terms", first: false, texts: unpublished },
    !shop.texts && { key: "texts", first: false },
  ];
  return out.filter((m): m is Missing => m !== false);
}

// ── the team ─────────────────────────────────────────────────────────────────
export interface MemberTyped {
  name: string;
  note: string;
  atCounter: boolean;
  limit: number | null;
  active: boolean;
  userId: string | null;
}
export async function saveMember(port: StaffPort, typed: MemberTyped, id: string | null, again = false): Promise<Row> {
  const said: Row = { name: typed.name.trim(), role_note: str(typed.note), at_counter: typed.atCounter, phone_answer_limit: typed.limit, active: typed.active, user_id: typed.userId };
  if (id !== null) return port.update("staff", id, said);
  // The team has no key of its own: after a broken line the first try's row is looked for by its name.
  const there = again ? (await port.rows("staff", { where: [eq("name", said["name"])], limit: 1 }))[0] : undefined;
  return there ?? port.save("staff", said);
}
