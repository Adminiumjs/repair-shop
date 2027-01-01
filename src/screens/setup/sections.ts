/** The shop's settings as data: which page of them each stands on, how it is typed, and what may be typed. */
import { byIban } from "../../data/banks.ts";
import { num, str, yes, type Row } from "../../data/rows.ts";
import { clockIn, nameOf } from "../../staff/ports/setup.ts";
import { priceIn } from "../../staff/ports/counter.ts";
import { typed } from "../../i18n/format.ts";

export const SECTIONS = ["shop", "prices", "invoices", "left", "slots", "messages", "team", "points"] as const;
export type Section = (typeof SECTIONS)[number];
/** Which section an address names; the first one for any other. */
export const sectionOf = (rest: string | null): Section => SECTIONS.find((s) => s === rest) ?? "shop";

export type As = "text" | "tel" | "email" | "area" | "country" | "price" | "percent" | "whole" | "time" | "priceType" | "pageLook" | "tick" | "iban" | "bic" | "account" | "bankCode" | "url";
export interface Item<C extends string = string> {
  column: C;
  as: As;
  min?: number;
  max?: number;
  /** As a new shop has it, until it saves its own. */
  start?: string | number | boolean;
  required?: true;
}
const item = <const C extends string>(column: C, as: As, more: Omit<Item, "column" | "as"> = {}): Item<C> => ({ column, as, ...more });
/** In groups: a group stands together under its own words (`setup.group.<key>`). */
export const ITEMS = {
  shop: [item("shop_name", "text", { max: 120, required: true }), item("street", "text", { max: 160 }), item("city", "text", { max: 120 }), item("country", "country"), item("phone", "tel", { max: 40 }), item("reply_to", "email", { max: 254 })],
  prices: [
    item("tax_rate", "percent", { max: 100, start: 0, required: true }), item("prices_with_tax", "tick", { start: true }), item("price_type_default", "priceType", { start: "rough", required: true }), item("overrun_pct", "whole", { min: 0, max: 100, start: 10, required: true }),
    item("check_fee", "price"), item("limit_offered", "tick", { start: true }), item("approve_reminder_on", "tick", { start: false }), item("answer_reminder_hours", "whole", { min: 1, max: 720, start: 48, required: true }), item("online_limit", "price"), item("terms_url", "url", { max: 300 }),
  ],
  invoices: [
    item("tax_number", "text", { max: 40 }), item("vat_id", "text", { max: 40 }),
    item("invoice_prefix", "text", { max: 12, start: "RE-" }), item("invoice_first_number", "whole", { min: 1, max: 999_999_999, start: 1, required: true }), item("invoice_due_days", "whole", { min: 0, max: 90, start: 14, required: true }), item("till_receipts_on", "tick", { start: true }),
    item("transfer_holder", "text", { max: 120 }), item("transfer_iban", "iban", { max: 42 }), item("transfer_bic", "bic", { max: 11 }), item("transfer_account", "account", { max: 20 }), item("transfer_bank_code", "bankCode", { max: 12 }),
  ],
  left: [
    item("left_1_on", "tick", { start: false }), item("collect_after_days_1", "whole", { min: 1, max: 365, start: 7, required: true }), item("left_2_on", "tick", { start: false }), item("collect_after_days_2", "whole", { min: 1, max: 365, start: 30, required: true }),
    item("left_3_on", "tick", { start: false }), item("collect_after_days_3", "whole", { min: 1, max: 365, start: 60, required: true }), item("storage_fee_text", "area", { max: 300 }), item("left_steps", "area", { max: 4000 }),
  ],
  slots: [item("slots_online", "tick", { start: false }), item("slots_a_day", "whole", { min: 0, max: 200, start: 4, required: true }), item("weeks_ahead", "whole", { min: 1, max: 6, start: 6, required: true }), item("page_look", "pageLook", { start: "bench", required: true })],
  messages: [
    item("quiet_from", "time"), item("quiet_to", "time"),
    item("received_on", "tick", { start: true }), item("approve_on", "tick", { start: true }), item("waiting_on", "tick", { start: true }), item("day_moved_on", "tick", { start: true }), item("ready_on", "tick", { start: true }), item("collected_on", "tick", { start: false }),
    item("invoice_sent_on", "tick", { start: true }), item("payment_receipt_on", "tick", { start: true }), item("refund_on", "tick", { start: true }), item("shop_writes_on", "tick", { start: true }), item("link_again_on", "tick", { start: true }),
    item("slot_requested_on", "tick", { start: true }), item("slot_booked_on", "tick", { start: true }), item("slot_declined_on", "tick", { start: true }), item("slot_reminder_on", "tick", { start: false }),
  ],
  team: [item("clock_on", "tick", { start: true }), item("split_by_technician", "tick", { start: false })],
  points: [],
} as const satisfies Record<Section, readonly Item[]>;
export type SettingColumn = (typeof ITEMS)[Section][number]["column"];
export const ALL: readonly Item<SettingColumn>[] = SECTIONS.flatMap((s) => ITEMS[s] as readonly Item<SettingColumn>[]);

type Bank = Extract<SettingColumn, `transfer_${string}`>;
export const isBank = (column: SettingColumn): column is Bank => column.startsWith("transfer_");
/** The fields of the shop's bank account, as its country writes one. An account of another country stays kept, and is neither shown nor used. */
export function bankFields(shop: Row | null): Item<SettingColumn>[] {
  const country = str(shop?.["country"]);
  const own: readonly string[] = byIban(country) ? ["transfer_iban", "transfer_bic"] : ["transfer_account", "transfer_bank_code"];
  return (ITEMS.invoices as readonly Item<SettingColumn>[]).filter((i) => i.column === "transfer_holder" || (isBank(i.column) && own.includes(i.column)));
}
/** An IBAN's own check: moved round and read as one number, it leaves one over 97. */
export function ibanIn(text: string): string | null {
  const iban = text.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return null;
  let left = 0;
  for (const c of iban.slice(4) + iban.slice(0, 4)) for (const d of /\d/.test(c) ? c : String(c.charCodeAt(0) - 55)) left = (left * 10 + Number(d)) % 97;
  return left === 1 ? iban : null;
}

const routing = (n: string): boolean => /^\d{9}$/.test(n) && [...n].reduce((sum, d, i) => sum + Number(d) * [3, 7, 1][i % 3]!, 0) % 10 === 0;
const FORMS: Record<string, Record<"transfer_account" | "transfer_bank_code", (n: string) => boolean>> = {
  US: { transfer_account: (n) => /^\d{4,17}$/.test(n), transfer_bank_code: routing },
  GB: { transfer_account: (n) => /^\d{8}$/.test(n), transfer_bank_code: (n) => /^\d{6}$/.test(n) },
};

/** Whether both begin with the same letters, or both with none. What a role may not read counts as it was from the start. */
export function lettersAlike(shop: Row): boolean {
  const of = (c: string, start: string) => (c in shop ? str(shop[c]) ?? "" : start).toLowerCase();
  return of("invoice_prefix", "RE-") === of("credit_prefix", "CN-");
}

export type Typed = Partial<Record<SettingColumn, string | boolean>>;
/** A setting as the page shows it before anybody typed. */
export function shownOf(i: Item, shop: Row | null, locale: string): string | boolean {
  const v = shop?.[i.column] ?? i.start ?? null;
  if (i.as === "tick") return yes(v);
  if (i.column === "shop_name") return nameOf(shop) ?? "";
  if (i.as === "price") return num(v) === null ? "" : typed(num(v)!, locale);
  if (i.as === "percent") return num(v) === null ? "" : new Intl.NumberFormat(locale.startsWith("ar") ? "ar-u-nu-latn" : locale, { maximumFractionDigits: 2, useGrouping: false }).format(num(v)!);
  if (i.as === "iban") return (str(v) ?? "").replace(/(.{4})(?=.)/g, "$1 ");
  return i.as === "whole" ? String(num(v) ?? "") : (str(v) ?? "");
}
export type Fault = "required" | "price" | "percent" | "whole" | "time" | "email" | "order" | "iban" | "bic" | "account" | "bankCode" | "url" | "same";
export function readOne(i: Item, said: string | boolean): { value: string | number | boolean | null } | { fault: Fault } {
  if (typeof said === "boolean") return { value: said };
  const text = said.trim();
  if (text === "") return i.required === true ? { fault: "required" } : { value: null };
  switch (i.as) {
    case "price":
    case "percent": {
      const n = priceIn(text);
      return n === null || (i.max !== undefined && n > i.max) ? { fault: i.as } : { value: n };
    }
    case "whole": return /^\d{1,9}$/.test(text) && Number(text) >= (i.min ?? 0) && Number(text) <= (i.max ?? Infinity) ? { value: Number(text) } : { fault: "whole" };
    case "time": {
      const at = clockIn(text);
      return at === null ? { fault: "time" } : { value: at };
    }
    case "email": return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? { value: text } : { fault: "email" };
    case "iban": {
      const iban = ibanIn(text);
      return iban === null ? { fault: "iban" } : { value: iban };
    }
    case "bic": return /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/i.test(text.replace(/\s/g, "")) ? { value: text.replace(/\s/g, "").toUpperCase() } : { fault: "bic" };
    case "account": return /^[0-9][0-9 -]{3,19}$/.test(text) ? { value: text } : { fault: "account" };
    case "url": return /^https:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/i.test(text) ? { value: text } : { fault: "url" };
    case "bankCode": return /^[0-9][0-9 -]{2,11}$/.test(text) ? { value: text } : { fault: "bankCode" };
    default: return { value: text };
  }
}
/** What was typed, as it is saved: only what differs from what the page showed, and what is wrong with it. */
export function readAll(typedIn: Typed, shop: Row | null, locale: string): { patch: Row; faults: Partial<Record<SettingColumn, Fault>> } {
  const patch: Row = {};
  const faults: Partial<Record<SettingColumn, Fault>> = {};
  for (const i of ALL) {
    const said = typedIn[i.column];
    if (said === undefined || said === shownOf(i, shop, locale)) continue;
    const got = readOne(i, said);
    if ("fault" in got) faults[i.column] = got.fault;
    else patch[i.column] = got.value;
  }
  const days = (n: 1 | 2 | 3) => num(patch[`collect_after_days_${n}`] ?? shop?.[`collect_after_days_${n}`]) ?? [7, 30, 60][n - 1]!;
  for (const n of [2, 3] as const) {
    const touched = `collect_after_days_${n}` in patch || `collect_after_days_${n - 1}` in patch;
    if (touched && days(n) <= days((n - 1) as 1 | 2)) faults[`collect_after_days_${n}`] = "order";
  }
  // Invoices and credit notes are counted apart: with the same letters two papers would have one number.
  if ("invoice_prefix" in patch && lettersAlike({ ...shop, ...patch })) faults.invoice_prefix = "same";
  // Half an account helps nobody: whoever begins one is asked for the rest.
  if (Object.keys(patch).some((c) => isBank(c as SettingColumn))) {
    const of = (c: Bank) => str(c in patch ? patch[c] : shop?.[c]);
    const lack = (c: Bank) => void (of(c) === null && faults[c] === undefined && (faults[c] = "required"));
    const own = bankFields({ ...shop, ...patch }).map((i) => i.column).filter(isBank);
    if (own.some((c) => of(c) !== null)) for (const c of own) if (c !== "transfer_bic") lack(c);
    // Two countries' own forms are known here; elsewhere numbers are all that is asked.
    const form = FORMS[str("country" in patch ? patch["country"] : shop?.["country"]) ?? ""];
    if (form !== undefined)
      for (const c of ["transfer_account", "transfer_bank_code"] as const) if (typeof patch[c] === "string" && !form[c](patch[c].replace(/[\s-]/g, ""))) faults[c] = c === "transfer_account" ? "account" : "bankCode";
  }
  return { patch, faults };
}
/** Every country by its two letters; its name is the browser's to say. */
export const COUNTRIES = "AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
export function countriesIn(locale: string): { value: string; label: string }[] {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  return COUNTRIES.map((value) => ({ value, label: names.of(value) ?? value })).sort((a, b) => a.label.localeCompare(b.label, locale));
}
