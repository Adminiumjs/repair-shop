/**
 * What money and the shelf read and write beyond single rows: an invoice, a payment, money that goes back, what is ready and
 * what nobody came for. Functions over the one port (`../port.ts`), so each works on a live shop and on the made-up one.
 *
 * No sum is worked out here: a total, a balance and what is to be given back are columns Adminium keeps. Only whole rows of
 * them are added up. Each press that writes money has a key, so a second try after a broken line is the same press.
 */
import { addDays, dayIn, instantIn, mondayOf } from "../../i18n/format.ts";
import { byId, groupBy, idOf, num, str, yes, type Row, namesOf } from "../../data/rows.ts";
import { newKey, refusalOf, type Checked, type Condition, type StaffPort } from "../port.ts";
import { cents, nowIso, openOn, RUNNING, today, type Hours, type Till } from "./counter.ts";

export type { StaffPort } from "../port.ts";

const eq = (column: string, value: unknown): Condition => ({ column, op: "eq", value });
const among = (column: string, value: readonly unknown[]): Condition => ({ column, op: "in", value });
const ids = (rows: readonly Row[], column = "id"): string[] => [...new Set(rows.map((r) => idOf(r[column])).filter((v): v is string => v !== null))];
const clean = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
const reads = (port: StaffPort, table: string): boolean => port.me().can(table, "read");
const one = async (port: StaffPort, table: string, key: unknown): Promise<Row | null> => (idOf(key) === null || !reads(port, table) ? null : port.row(table, idOf(key)!));

// ── who an invoice is for ────────────────────────────────────────────────────
/** The buyer as they are written on one invoice: it keeps them as they stood on that day. */
export interface Buyer {
  business: boolean;
  name: string;
  street: string;
  zip: string;
  city: string;
  /** Two letters; the shop's own where nothing else is known. */
  country: string;
  taxId: string;
  /** What a business wants to read on it: its own reference, and the number of its order. */
  reference: string;
  order: string;
}
export function buyerOf(person: Row | null, business = yes(person?.["business"]), home = ""): Buyer {
  const of = (column: string) => str(person?.[column]) ?? "";
  return { business, name: business ? of("company") || of("name") : of("name"), street: of("street"), zip: of("zip"), city: of("city"), country: of("country") || home, taxId: business ? of("tax_id") : "", reference: "", order: "" };
}
/** "04229 Leipzig". */
export const townOf = (buyer: Pick<Buyer, "zip" | "city">): string => [buyer.zip.trim(), buyer.city.trim()].filter((x) => x !== "").join(" ");
/** Kept for next time, on the customer's own page. */
export async function keepBuyer(port: StaffPort, person: Row, buyer: Buyer): Promise<void> {
  const typed = (value: string) => str(value.trim());
  await port.update("people", String(person["id"]), { business: buyer.business, ...(buyer.business ? { company: typed(buyer.name), tax_id: typed(buyer.taxId) } : { name: typed(buyer.name) ?? person["name"] }), street: typed(buyer.street), zip: typed(buyer.zip), city: typed(buyer.city), country: typed(buyer.country) });
}

// ── what is billed ───────────────────────────────────────────────────────────
export interface BillLine {
  /** The job line's id, or `fee:<job>` for a check that is paid for although nothing was repaired. */
  id: string;
  /** Null for a fee: it stands on no job line. */
  line: Row | null;
  title: string | null;
  gross: number;
  /** The invoice it stands on already. */
  on: { number: string; day: string } | null;
}
export interface BillJob {
  job: Row;
  item: Row | null;
  lines: BillLine[];
}
export interface Billing {
  job: Row;
  drop: Row | null;
  person: Row | null;
  /** The jobs of its drop-off that have something to bill or billed, in their order; the job itself always. */
  jobs: BillJob[];
}
export const feeOf = (job: Row, billed: ReadonlySet<string>): number | null => (job["outcome"] === "declined" && cents(job["check_fee_agreed"]) > 0 && !billed.has(String(job["id"])) ? num(job["check_fee_agreed"]) : null);
/** The jobs whose check fee is on an invoice that stands. */
export async function feesBilled(port: StaffPort, jobs: readonly Row[]): Promise<Set<string>> {
  const declined = jobs.filter((j) => j["outcome"] === "declined" && cents(j["check_fee_agreed"]) > 0);
  if (declined.length === 0) return new Set();
  const lines = await port.rows("invoice_lines", { where: [among("fee_job_id", ids(declined))] });
  const standing = new Set(ids(await port.rows("invoices", { where: [among("id", ids(lines, "invoice_id")), eq("state", "sent")] })));
  return new Set(ids(lines.filter((l) => standing.has(String(l["invoice_id"]))), "fee_job_id"));
}
export async function readBilling(port: StaffPort, jobId: string): Promise<Billing | null> {
  const job = await port.row("jobs", jobId);
  if (job === null) return null;
  const dropId = idOf(job["drop_off_id"]);
  const [drop, person, sisters] = await Promise.all([one(port, "drop_offs", dropId), one(port, "people", job["person_id"]), dropId === null ? [job] : port.rows("jobs", { where: [eq("drop_off_id", dropId)], order: "id.asc" })]);
  const jobs = sisters.filter((j) => j["state"] !== "voided");
  const [lines, items, fees] = await Promise.all([port.rows("job_lines", { where: [among("job_id", ids(jobs))], order: "id.asc" }), port.rows("items", { where: [among("id", ids(jobs, "item_id"))] }), feesBilled(port, jobs)]);
  const billed = lines.filter((l) => (num(l["billed"]) ?? 0) > 0);
  const standing = await port.rows("invoice_lines", { where: [among("job_line_id", ids(billed))] });
  const invoices = byId(await port.rows("invoices", { where: [among("id", ids(standing, "invoice_id"))] }));
  const onOf = (line: Row): BillLine["on"] => {
    const invoice = invoices.get(String(standing.find((s) => String(s["job_line_id"]) === String(line["id"]))?.["invoice_id"]));
    return invoice === undefined ? null : { number: String(invoice["number"]), day: String(invoice["issued_on"]).slice(0, 10) };
  };
  const byJob = groupBy(lines, "job_id");
  const itemOf = byId(items);
  const out = jobs.map((j): BillJob => {
    const mine = (byJob.get(String(j["id"])) ?? []).filter((l) => yes(l["live"] ?? 1) && l["type"] !== "note");
    const fee = feeOf(j, fees);
    return {
      job: j,
      item: itemOf.get(String(j["item_id"])) ?? null,
      lines: [
        ...mine.map((l): BillLine => ({ id: String(l["id"]), line: l, title: str(l["title"]), gross: l["source"] === "warranty" ? 0 : (num(l["gross"]) ?? 0), on: onOf(l) })),
        ...(fee === null ? [] : [{ id: `fee:${String(j["id"])}`, line: null, title: null, gross: fee, on: null }]),
      ],
    };
  });
  return { job, drop, person, jobs: out.filter((b) => b.lines.length > 0 || String(b.job["id"]) === String(job["id"])) };
}
/** What is ticked at first: all of a job that is ready or over, and of one still in work the parts alone, billed ahead. */
export const tickedAtFirst = ({ job, lines }: BillJob): string[] => {
  const done = ["ready", "collected", "left_behind"].includes(String(job["state"]));
  return lines.filter((l) => l.on === null && (done || l.line?.["type"] === "part")).map((l) => l.id);
};
/** The VAT inside an agreed fee: what the customer said yes to is what they pay. */
export const taxIn = (gross: number, rate: number): number => Math.round((cents(gross) * rate) / (100 + rate)) / 100;
/** An invoice names at most so many rates, and says the VAT of each. */
const RATES = 3;
const ratesIn = (lines: readonly Row[]): number[] => [...new Set(lines.map((l) => num(l["tax_rate"]) ?? 0))].sort((a, b) => b - a);
export const tooManyRates = (lines: readonly Row[]): boolean => ratesIn(lines).length > RATES;
const ratesOf = (lines: readonly Row[]): Row => {
  const all = ratesIn(lines).slice(0, RATES);
  return Object.fromEntries(all.map((rate, i) => [`rate_${String(i + 1)}`, rate]));
};

/** The add-on that draws invoices as a PDF, and makes e-invoices. */
export const INVOICES = "invoices";
/** Who bought a quick job and gave no name: the add-on draws no paper with that place empty. */
const NOBODY = "–";
export type Billed = Parameters<Till["bill"]>[1] & { buyer?: Buyer };
/** An invoice as it is saved, with the lines below it. */
async function written(port: StaffPort, { jobs, lines, fees, feeTitle, drop, person, notes = [], buyer: given }: Omit<Billed, "key">): Promise<{ values: Row; children: { invoice_lines: Row[] } }> {
  const [first] = jobs;
  const came = jobs.map((j) => str(j["received_at"])).filter((x): x is string => x !== null).sort();
  const [shop] = fees.size > 0 || given === undefined ? await port.rows("settings", { limit: 1 }) : [];
  const buyer = given ?? buyerOf(person, undefined, str(shop?.["country"]) ?? "");
  const said = (value: string) => str(value.trim()) ?? undefined;
  const address = [buyer.street.trim(), townOf(buyer)].filter((x) => x !== "").join(", ");
  const rate = num(shop?.["tax_rate"]) ?? 0;
  const paidFor = [...fees].map(([job, price]): Row => ({ kind: "check_fee", fee_job_id: job, title: feeTitle, quantity: 1, price, tax_rate: rate, with_tax: true }));
  const billed = [...lines, ...paidFor];
  // A note costs nothing, and on an e-invoice every line names a rate: the first of the others.
  const [any = 0] = ratesIn(billed);
  const below: Row[] = [
    ...lines.map((l) => ({ kind: "line", job_line_id: l["id"] })),
    ...paidFor,
    ...notes.map((title) => ({ kind: "note", title: title.slice(0, 300), quantity: 1, price: 0, tax_rate: any })),
  ];
  return {
    values: clean({
      drop_off_id: idOf(drop?.["id"]) ?? undefined, job_id: jobs.length === 1 ? first!["id"] : undefined, person_id: idOf(person?.["id"]) ?? undefined,
      buyer_name: said(buyer.name) ?? (port.addOns().includes(INVOICES) ? NOBODY : undefined), buyer_address: said(address), business: buyer.business || undefined, buyer_tax_id: said(buyer.taxId),
      buyer_street: said(buyer.street), buyer_postcode: said(buyer.zip), buyer_city: said(buyer.city), buyer_country: said(buyer.country), buyer_reference: said(buyer.reference), order_number: said(buyer.order),
      service_from: came[0] === undefined ? today(port) : dayIn(came[0], port.zone()), service_to: today(port), ...ratesOf(billed),
    }),
    children: { invoice_lines: below.map((l, i) => ({ ...l, position: i + 1 })) },
  };
}
/**
 * What an e-invoice of this would lack, and what is worth a look first: asked of Adminium before anything is saved. Nothing
 * where the shop has no Invoices add-on. A check that is refused stops nobody: the save itself says what is wrong.
 */
export async function checkBill(port: StaffPort, what: Omit<Billed, "key">): Promise<Checked> {
  if (!port.addOns().includes(INVOICES)) return { reasons: [], hints: [] };
  const { values, children } = await written(port, what);
  return port.check("invoice", "invoices", values, children).catch((error: unknown) => {
    if (refusalOf(error) === null) throw error;
    return { reasons: [], hints: [] };
  });
}
/**
 * Where an invoice is written and a payment is taken, for this part's own pages and for whoever hands over. The lines' words,
 * prices and VAT are copied by Adminium from the job's lines; the number is taken in the same save.
 */
export const moneyTill: Till & { bill(port: StaffPort, what: Billed): Promise<Row> } = {
  bill: async (port, { key, ...what }: Billed) => {
    const { values, children } = await written(port, what);
    return port.save("invoices", values, { clientKey: key, children });
  },
  pay: (port, { invoice, amount, way, receipt, key }) => port.save("payments", clean({ invoice_id: invoice["id"], amount, way, till_receipt_no: way === "till_receipt" ? receipt.trim() : undefined, paid_at: nowIso(port) }), { clientKey: key }),
};

// ── an invoice that is out ───────────────────────────────────────────────────
export interface Issued {
  invoice: Row;
  lines: Row[];
  jobs: Row[];
  items: Map<string, Row>;
  person: Row | null;
  /** Newest first. */
  payments: Row[];
  credits: Row[];
  /** What became of money that went back, as Adminium heard it. */
  events: Row[];
  /** Its mail to the customer, where one was written and this role may read it. */
  mail: Row | null;
  /** Icons of the kinds, by their ids. */
  kinds: Map<string, Row>;
}
export async function readIssued(port: StaffPort, id: string): Promise<Issued | null> {
  const invoice = await port.row("invoices", id);
  if (invoice === null) return null;
  const mine = { where: [eq("invoice_id", id)] };
  const [lines, payments, credits, events, person, kinds, mails] = await Promise.all([
    port.rows("invoice_lines", { ...mine, order: "position.asc" }), port.rows("payments", { ...mine, order: "id.desc" }), port.rows("credits", { ...mine, order: "id.desc" }), port.rows("money_events", { ...mine, order: "id.desc" }), one(port, "people", invoice["person_id"]), port.rows("kinds"),
    reads(port, "messages") ? port.rows("messages", { where: [eq("invoice_id", id), eq("kind", "invoice_sent")], order: "id.desc", limit: 1 }) : [],
  ]);
  const work = await port.rows("job_lines", { where: [among("id", ids(lines, "job_line_id"))] });
  const named = ids(work, "job_id");
  const jobId = idOf(invoice["job_id"]);
  const dropId = idOf(invoice["drop_off_id"]);
  const jobs = named.length > 0 || jobId !== null ? await port.rows("jobs", { where: [among("id", [...new Set([...named, ...(jobId === null ? [] : [jobId])])])], order: "id.asc" }) : dropId === null ? [] : await port.rows("jobs", { where: [eq("drop_off_id", dropId)], order: "id.asc" });
  return { invoice, lines, payments, credits, events, person, mail: mails[0] ?? null, jobs, kinds: byId(kinds), items: byId(await port.rows("items", { where: [among("id", ids(jobs, "item_id"))] })) };
}
export const isVoid = (invoice: Row): boolean => invoice["state"] === "void";
/** What is still open; nothing on an invoice that was taken back. */
export const openOf = (invoice: Row): number => (isVoid(invoice) ? 0 : (num(invoice["balance"]) ?? 0));
export const toGiveBack = (invoice: Row): number => (isVoid(invoice) ? 0 : (num(invoice["to_give_back"]) ?? 0));
/** What a line holds of a job, so that no other invoice bills it again. */
const TIES = ["job_line_id", "fee_job_id"] as const;
/** Its work is still tied to an invoice that was taken back: the second half of that did not go through. */
export const stillTied = ({ invoice, lines }: Pick<Issued, "invoice" | "lines">): boolean => isVoid(invoice) && lines.some((l) => TIES.some((c) => idOf(l[c]) !== null));
/** Takes an invoice back on which nothing was paid. It stays, marked void, and its work can be billed again. */
export async function takeBack(port: StaffPort, id: string, reason: string): Promise<void> {
  const now = await port.row("invoices", id);
  if (now !== null && !isVoid(now)) await port.update("invoices", id, { state: "void", void_reason: reason.trim() });
  for (const line of await port.rows("invoice_lines", { where: [eq("invoice_id", id)] })) {
    const held = TIES.filter((c) => idOf(line[c]) !== null);
    if (held.length > 0) await port.update("invoice_lines", String(line["id"]), Object.fromEntries(held.map((c) => [c, null])));
  }
}

// ── a payment ────────────────────────────────────────────────────────────────
export type HandWay = "bank_transfer" | "till_receipt" | "card";
export interface PayPlan {
  way: HandWay;
  amount: number;
  reference: string;
  receipt: string;
  /** The day it arrived. */
  day: string;
}
/** One press of the button: its key, and whether a save of it went out and was never answered. */
export interface Press {
  key: string;
  tried: boolean;
  /** A credit note's shares by VAT rate, as they were first sent. */
  parts?: Row;
}
export const newPress = (): Press => ({ key: newKey(), tried: false });
/** Noon of a day on the shop's clock; for today the moment itself. */
const momentOf = (port: StaffPort, day: string): string => (day === today(port) ? nowIso(port) : instantIn(day, "12:00", port.zone()));
/** A payment is written down, or what is open has changed since the page was read, and nothing is. */
export async function takePayment(port: StaffPort, invoiceId: string, plan: PayPlan, press: Press): Promise<{ payment: Row } | { open: number }> {
  if (!press.tried) {
    // Read again: what a pay link or somebody else brought in the meantime is not taken twice.
    const now = await port.row("invoices", invoiceId);
    const open = now === null ? 0 : openOf(now);
    if (cents(plan.amount) > cents(open)) return { open };
  }
  press.tried = true;
  const payment = await port.save(
    "payments",
    clean({ invoice_id: invoiceId, amount: plan.amount, way: plan.way, till_receipt_no: plan.way === "till_receipt" ? plan.receipt.trim() : undefined, transfer_reference: plan.way === "bank_transfer" ? (str(plan.reference.trim()) ?? undefined) : undefined, paid_at: momentOf(port, plan.day) }),
    { clientKey: press.key },
  );
  return { payment };
}

// ── what only Adminium's payments can do ─────────────────────────────────────
export interface PayLink {
  id: string;
  url: string;
  /** Milliseconds. */
  madeAt: number;
  endsAt: number;
  /** Only staff can open it: online payments are not switched on. */
  test: boolean;
}
export type BackWay = HandWay | "online";
export interface GivenBack {
  invoiceId: string;
  payment: Row;
  amount: number;
  reason: string;
  /** How money that was not paid online went back. */
  way: HandWay;
  receipt: string;
  key: string;
  /** The VAT rate a credit note for it is at; the whole invoice where none is named. */
  at?: number | null;
}
export interface Underway {
  /** The shop takes payments through Adminium; else what goes back is written on the payment itself. */
  on: boolean;
  /** A customer can reach the page to pay on. */
  reachable: boolean;
  /** A payment was begun and has not arrived. */
  paying: boolean;
  /** Money asked back at the provider, by the payment it was paid with, the newest first. */
  back: { payment: string; amount: number; at: number; state: "asked" | "done" | "failed" }[];
}
/** Pay links and money that goes back: Adminium's own, with the shop's payment provider behind it. */
export interface PayDesk {
  /** What the shop's payment provider has to do with this invoice now. */
  look(invoiceId: string): Promise<Underway>;
  /** The link this invoice has now, for whoever may send one. */
  link(invoiceId: string): Promise<PayLink | null>;
  /** Makes a link when there is none that works, and mails it to the customer: the address it goes to. */
  send(invoiceId: string): Promise<{ link: PayLink; to: string }>;
  /** `asked`: the provider has it, and says later that it arrived. `done`: it is written down as given back. */
  back(what: GivenBack): Promise<"asked" | "done">;
}
interface Beside {
  desk?: PayDesk;
}
/** The desk of this port; null where there is none, and then no page offers what needs it. */
export const deskOf = (port: StaffPort): PayDesk | null => (port as Beside).desk ?? null;

interface LinkSaid { id: string; url: string; mode: "test" | "live"; expiresAt: number; createdAt: number }
interface PanelSaid {
  links: { on: boolean };
  waiting: unknown[];
  payments: { id: string; attemptId: string | null; refunds: { amount: string; state: string; createdAt: number }[] }[];
}
const linkOf = (l: LinkSaid): PayLink => ({ id: l.id, url: l.url, madeAt: l.createdAt, endsAt: l.expiresAt, test: l.mode === "test" });
const HAND: Record<HandWay, string> = { bank_transfer: "bank-transfer", till_receipt: "till-receipt", card: "card" };
/** A link that nobody but the shop's own staff could open is not sent. */
export class TestLink extends Error {}
/** The desk over Adminium's own payments: `ask` posts under the person's session, `where` names the invoices' table there. */
export function payDesk(ask: <T>(path: string, body: unknown) => Promise<T>, where: () => Promise<{ connectionId: string; table: string }>, now: () => number, zone: () => string): PayDesk {
  const payable = async (rowKey: string) => {
    const { connectionId, table } = await where();
    return { kind: "profile", connectionId, tableName: table, rowKey };
  };
  const panelOf = async (recordId: string) => (await ask<{ data: PanelSaid | null }>("/api/v1/payments/panel", { ...(await where()), recordId })).data;
  const current = async (id: string) => (await ask<{ data: LinkSaid | null }>("/api/v1/payments/links/current", await payable(id))).data;
  return {
    look: async (id) => {
      const panel = await panelOf(id);
      if (panel === null) return { on: false, reachable: false, paying: false, back: [] };
      const back = panel.payments.flatMap((p) => p.refunds.filter((r) => r.state !== "cancelled").map((r) => ({ payment: p.id.replace(/^row:/, ""), amount: num(r.amount) ?? 0, at: r.createdAt, state: r.state === "succeeded" ? ("done" as const) : r.state === "failed" ? ("failed" as const) : ("asked" as const) })));
      return { on: true, reachable: panel.links.on, paying: panel.waiting.length > 0, back: back.sort((a, b) => b.at - a.at) };
    },
    link: async (id) => {
      const link = await current(id);
      return link === null ? null : linkOf(link);
    },
    send: async (id) => {
      const link = linkOf((await current(id)) ?? (await ask<{ data: { link: LinkSaid } }>("/api/v1/payments/links", await payable(id))).data.link);
      if (link.test) throw new TestLink("a test link opens for staff alone");
      const { data } = await ask<{ data: { to: string } }>(`/api/v1/payments/links/${encodeURIComponent(link.id)}/email`, {});
      return { link, to: data.to };
    },
    back: async ({ invoiceId, payment, amount, reason, way, receipt, key }) => {
      const record = { ...(await where()), recordId: invoiceId };
      const row = `row:${String(payment["id"])}`;
      if (payment["way"] === "online") {
        const attemptId = (await panelOf(invoiceId))?.payments.find((p) => p.id === row)?.attemptId ?? null;
        if (attemptId === null) throw new Error("the payment behind this row is not known");
        const { data } = await ask<{ data: { refund: { state: string } } }>("/api/v1/payments/refunds", { attemptId, amount: amount.toFixed(2), reason: "requested_by_customer", note: reason.slice(0, 500), key });
        return data.refund.state === "succeeded" ? "done" : "asked";
      }
      await ask("/api/v1/payments/record-refund", { ...record, payment: row, amount: amount.toFixed(2), refundedOn: dayIn(new Date(now()).toISOString(), zone()), way: HAND[way], ...(way === "till_receipt" ? { receipt: receipt.trim() } : {}) });
      return "done";
    },
  };
}

// ── money that goes back ─────────────────────────────────────────────────────
/** The invoice a reference is on already; null when it is on none. */
export async function referenceUsed(port: StaffPort, reference: string): Promise<string | null> {
  const [there] = await port.rows("payments", { where: [eq("transfer_reference", reference.trim())], limit: 1 });
  return there === undefined ? null : (str((await port.row("invoices", String(there["invoice_id"])))?.["number"]) ?? "");
}
/** A payment that was written down by mistake counts no more; it stays, with the reason. One that came online never does. */
export const undoPayment = (port: StaffPort, payment: Row, reason: string): Promise<Row> => port.update("payments", String(payment["id"]), { voided: true, void_reason: reason.trim() });
/** What is left of a payment that could go back. */
export const leftOf = (payment: Row): number => (yes(payment["voided"]) ? 0 : (cents(payment["amount"]) - cents(payment["given_back"])) / 100);
/** What may be taken off an invoice yet: nothing more than it is for. */
export const mayTakeOff = (invoice: Row): number => (isVoid(invoice) ? 0 : Math.max(0, cents(invoice["total"]) - cents(invoice["credited"])) / 100);
/** The most that can go back on one payment: what is left of it, and no more than was billed or paid too much. */
export const mostBack = (invoice: Row, payment: Row): number => Math.min(cents(leftOf(payment)), cents(mayTakeOff(invoice)) + cents(toGiveBack(invoice))) / 100;
/** One of an invoice's VAT rates: what was billed at it, and what no credit note has taken off yet. */
export interface RateLeft { no: number; rate: number; left: number }
export function ratesLeft(invoice: Row, credits: readonly Row[]): RateLeft[] {
  return Array.from({ length: RATES }, (_, i) => i + 1).flatMap((no) => {
    const [rate, billed] = [num(invoice[`rate_${String(no)}`]), cents(invoice[`net_${String(no)}`]) + cents(invoice[`tax_${String(no)}`])];
    return rate === null || billed <= 0 ? [] : [{ no, rate, left: Math.max(0, billed - credits.reduce((n, c) => n + cents(c[`part_${String(no)}`]), 0)) / 100 }];
  });
}
/** How an amount is shared out: all at the rate it was billed at, or over the whole invoice by what is left at each. */
export function partsOf(rates: readonly RateLeft[], amount: number, at: number | null): Row {
  if (rates.length < 2) return {};
  const [sum, all] = [cents(amount), rates.reduce((n, r) => n + cents(r.left), 0)];
  const parts = new Map(rates.map((r) => [r.no, at === null ? Math.floor((sum * cents(r.left)) / Math.max(1, all)) : r.no === at ? sum : 0]));
  // The cents that are left over, where there is room for them.
  let rest = sum - [...parts.values()].reduce((n, x) => n + x, 0);
  for (const r of rates) {
    const more = Math.min(rest, Math.max(0, cents(r.left) - parts.get(r.no)!));
    parts.set(r.no, parts.get(r.no)! + more);
    rest -= more;
  }
  return Object.fromEntries([...parts].map(([no, x]) => [`amount_${String(no)}`, x / 100]));
}
/** A credit note in one save; a second try sends what the first one sent. */
async function credit(port: StaffPort, invoiceId: string, amount: number, at: number | null, more: Row, press: Press): Promise<Row> {
  if (press.parts === undefined) {
    const [invoice, before] = await Promise.all([port.row("invoices", invoiceId), port.rows("credits", { where: [eq("invoice_id", invoiceId)] })]);
    press.parts = partsOf(ratesLeft(invoice ?? {}, before), amount, at);
  }
  return port.save("credits", { invoice_id: invoiceId, amount, ...press.parts, ...more }, { clientKey: press.key });
}
/** Something is taken off an invoice, by a document of its own; the invoice itself is never changed. `at`: the rate it was billed at. */
export const takeOff = (port: StaffPort, invoiceId: string, amount: number, reason: string, press: Press, at: number | null = null): Promise<Row> => credit(port, invoiceId, amount, at, { reason: reason.trim() }, press);

/** How far money on its way back got: kept by the page, so a second try goes on after the last step that was saved. */
export interface BackPress {
  credit: Press;
  back: Press;
  /** The credit note, or null when what goes back was paid too much and none is needed. */
  note?: Row | null;
  /** What had gone back on this payment before this press. */
  before?: number;
}
export const newBack = (): BackPress => ({ credit: newPress(), back: newPress() });
/**
 * The credit note first, then the money: whatever breaks in between, the invoice says what is still to be given back. Without
 * a desk, in a shop that takes no payments through Adminium, what went back by hand is written on the payment itself.
 */
export async function giveBack(port: StaffPort, desk: PayDesk | null, what: Omit<GivenBack, "key">, press: BackPress): Promise<"asked" | "done"> {
  const { invoiceId, payment, amount, reason } = what;
  if (desk === null && payment["way"] === "online") throw new Error("what was paid online goes back online");
  press.before ??= cents(payment["given_back"]);
  if (press.note === undefined) {
    const now = await port.row("invoices", invoiceId);
    // Paid too much, or a credit note written by a try that was never answered: that much needs none.
    const missing = cents(amount) - cents(now === null ? 0 : toGiveBack(now));
    press.note = missing <= 0 ? null : await credit(port, invoiceId, missing / 100, what.at ?? null, { reason: reason.trim(), payment_id: payment["id"] }, press.credit);
  }
  if (press.back.tried && payment["way"] !== "online") {
    // Money written down as given back carries no key: look whether the first try got there.
    const now = await port.row("payments", String(payment["id"]));
    if (now !== null && cents(now["given_back"]) >= press.before + cents(amount)) return "done";
  }
  press.back.tried = true;
  if (desk === null) {
    await port.update("payments", String(payment["id"]), { refunded: (press.before + cents(amount)) / 100, back_amount: amount, back_way: what.way }, undefined, { refunded: payment["refunded"] ?? null });
    return "done";
  }
  // The customer's mail says how much and how: written first, for the refund is what sends it.
  if (payment["way"] !== "online") await port.update("payments", String(payment["id"]), { back_amount: amount, back_way: what.way });
  return desk.back({ ...what, key: press.back.key });
}

// ── what is ready, and what is still to be paid ──────────────────────────────
export interface ReadyEntry {
  /** The drop-off, or the job where there is none. */
  key: string;
  jobs: Row[];
  items: Map<string, Row>;
  person: Row | null;
  /** The day the last of them became ready. */
  since: string;
  /** Work that is on no invoice yet, with a check that is paid for. */
  toBill: number;
  /** What is open on the drop-off's invoices. */
  open: number;
  /** An invoice of it with something open, the newest. */
  invoice: Row | null;
  /** Items of the same drop-off that are not ready yet. */
  others: number;
  /** Nobody came for it for so long that it has a page of its own. */
  left: string | null;
}
export interface ReadyLists {
  ready: ReadyEntry[];
  /** Invoices with something open, the longest due first, whether or not the item has gone home. */
  unpaid: Row[];
  /** Invoices on which money is still to go back. */
  back: Row[];
}
export async function readReady(port: StaffPort): Promise<ReadyLists> {
  const [jobs, unpaid, back] = await Promise.all([port.rows("jobs", { where: [eq("state", "ready")], order: "ready_at.asc" }), port.rows("invoices", { where: [eq("pay_open", 1)], order: "due_on.asc" }), port.rows("invoices", { where: [eq("pay_state", 3)], order: "id.desc" })]);
  const [drops, items, people, left, fees] = await Promise.all([
    port.rows("drop_offs", { where: [among("id", ids(jobs, "drop_off_id"))] }), port.rows("items", { where: [among("id", ids(jobs, "item_id"))] }), port.rows("people", { where: [among("id", ids(jobs, "person_id"))] }), port.rows("left_items", { where: [among("job_id", ids(jobs))] }), feesBilled(port, jobs),
  ]);
  const [dropOf, personOf, all] = [byId(drops), byId(people), byId(items)];
  const together = new Map<string, Row[]>();
  for (const j of jobs) {
    const key = idOf(j["drop_off_id"]) ?? `job:${String(j["id"])}`;
    together.set(key, [...(together.get(key) ?? []), j]);
  }
  return {
    back,
    unpaid,
    ready: [...together].map(([key, list]) => {
      const drop = dropOf.get(key) ?? null;
      return {
        key, jobs: list, items: all, person: personOf.get(String(list[0]!["person_id"])) ?? null, since: list.map((j) => String(j["ready_at"])).sort().at(-1)!,
        toBill: list.reduce((n, j) => n + cents(j["to_bill"]) + cents(feeOf(j, fees)), 0) / 100, open: num(drop?.["balance"]) ?? 0,
        invoice: unpaid.filter((i) => drop !== null && idOf(i["drop_off_id"]) === String(drop["id"])).at(-1) ?? null, others: Math.max(0, (num(drop?.["open_jobs"]) ?? list.length) - list.length), left: idOf(left.find((l) => list.some((j) => String(j["id"]) === String(l["job_id"])))?.["id"]),
      };
    }),
  };
}
/** Invoices by their number or their buyer, whatever became of them. */
export async function findInvoices(port: StaffPort, text: string): Promise<Row[]> {
  const typed = text.trim().replace(/[%_\\]/g, "");
  if (typed.length < 2) return [];
  const like = (column: string) => port.rows("invoices", { where: [{ column, op: "ilike", value: `%${typed}%` }], order: "id.desc", limit: 12 });
  return [...byId((await Promise.all([like("number"), like("buyer_name")])).flat()).values()].sort((a, b) => Number(b["id"]) - Number(a["id"])).slice(0, 12);
}

// ── not collected ────────────────────────────────────────────────────────────
/** A deadline by letter: three weeks. */
export const DEADLINE_DAYS = 21;
export interface Notice {
  at: string;
  kind: "reminder" | "deadline" | "warning_of_sale";
  way: "mail" | "letter" | "text";
  /** The row staff wrote; null for a reminder that went by itself. */
  row: Row | null;
}
export interface LeftCase {
  left: Row;
  job: Row;
  item: Row | null;
  person: Row | null;
  drop: Row | null;
  /** Newest first. */
  notices: Notice[];
  /** What is owed for the item: its work not billed yet, and what is open on its drop-off's invoices. */
  owed: number;
  /** When the next reminder goes by itself; null when none does. */
  next: string | null;
}
const LEFT_KINDS = ["left_1", "left_2", "left_3", "left_1_text", "left_2_text", "left_3_text"];
export const remindersOn = (shop: Row): boolean => [1, 2, 3].some((n) => yes(shop[`left_${String(n)}_on`]));
const nextOf = (port: StaffPort, shop: Row, job: Row): string | null => [1, 2, 3].filter((n) => yes(shop[`left_${String(n)}_on`])).map((n) => str(job[`due_${String(n)}_at`])).filter((d): d is string => d !== null && Date.parse(d) > port.now()).sort()[0] ?? null;
async function casesOf(port: StaffPort, shop: Row, left: readonly Row[], jobs: ReadonlyMap<string, Row>): Promise<LeftCase[]> {
  const [notices, sent, items, people, drops, fees] = await Promise.all([
    port.rows("left_notices", { where: [among("left_item_id", ids(left))], order: "id.desc" }), port.rows("messages", { where: [among("job_id", ids(left, "job_id")), among("kind", LEFT_KINDS), eq("state", "sent")] }),
    port.rows("items", { where: [among("id", ids([...jobs.values()], "item_id"))] }), port.rows("people", { where: [among("id", ids([...jobs.values()], "person_id"))] }), port.rows("drop_offs", { where: [among("id", ids([...jobs.values()], "drop_off_id"))] }), feesBilled(port, [...jobs.values()]),
  ]);
  const [itemOf, personOf, dropOf] = [byId(items), byId(people), byId(drops)];
  return left.flatMap((l) => {
    const job = jobs.get(String(l["job_id"]));
    if (job === undefined) return [];
    const drop = dropOf.get(String(job["drop_off_id"])) ?? null;
    const mine: Notice[] = [
      ...notices.filter((n) => String(n["left_item_id"]) === String(l["id"])).map((n): Notice => ({ at: str(n["sent_on"]) ?? String(n["created_at"]), kind: n["kind"] as Notice["kind"], way: n["way"] as Notice["way"], row: n })),
      ...sent.filter((m) => String(m["job_id"]) === String(job["id"])).map((m): Notice => ({ at: String(m["sent_at"] ?? m["created_at"]), kind: "reminder", way: String(m["kind"]).endsWith("_text") ? "text" : "mail", row: null })),
    ];
    return [{ left: l, job, drop, item: itemOf.get(String(job["item_id"])) ?? null, person: personOf.get(String(job["person_id"])) ?? null, notices: mine.sort((a, b) => b.at.localeCompare(a.at)), owed: (cents(job["to_bill"]) + cents(feeOf(job, fees)) + cents(drop?.["balance"])) / 100, next: nextOf(port, shop, job) }];
  });
}
/** Everything nobody came for, the longest first, and what is ready and not late yet. */
export async function readShelf(port: StaffPort, shop: Row): Promise<{ cases: LeftCase[]; fresh: Row[]; people: Map<string, Row> }> {
  const ready = await port.rows("jobs", { where: [eq("state", "ready")], order: "ready_at.asc" });
  const left = await port.rows("left_items", { where: [among("job_id", ids(ready)), eq("is_closed", 0)] });
  const cases = await casesOf(port, shop, left, byId(ready));
  const late = new Set(ids(left, "job_id"));
  const fresh = ready.filter((j) => !late.has(String(j["id"])));
  const people = byId(await port.rows("people", { where: [among("id", ids(fresh, "person_id"))] }));
  return { people, fresh, cases: cases.sort((a, b) => String(a.job["ready_at"]).localeCompare(String(b.job["ready_at"]))) };
}
export async function readLeft(port: StaffPort, shop: Row, id: string): Promise<(LeftCase & { notes: Row[] }) | null> {
  const left = await port.row("left_items", id);
  const job = left === null ? null : await port.row("jobs", String(left["job_id"]));
  if (left === null || job === null) return null;
  const [[found], notes] = await Promise.all([casesOf(port, shop, [left], byId([job])), port.rows("job_notes", { where: [eq("job_id", job["id"])], order: "id.desc" })]);
  // What was written before it lay here is about the work.
  return found === undefined ? null : { ...found, notes: notes.filter((n) => String(n["created_at"]) >= String(left["opened_at"] ?? left["created_at"])) };
}
/** Whoever may write a credit note runs the shop: they alone send a deadline, and write down how it ended. */
export const runsShop = (port: StaffPort): boolean => port.me().can("credits", "create");
export type Reach = "mail" | "phone" | "none";
export const reachOf = (person: Row | null): Reach => (str(person?.["email"]) !== null ? "mail" : str(person?.["phone"]) !== null ? "phone" : "none");
/** The letter of a kind that counts: one that came back told nobody anything. */
export const letterOf = (c: Pick<LeftCase, "notices">, kind: Notice["kind"]): Notice | null => c.notices.find((n) => n.kind === kind && n.row?.["result"] !== "returned") ?? null;
export const returnedOf = (c: Pick<LeftCase, "notices">): Notice | null => c.notices.find((n) => n.row?.["result"] === "returned") ?? null;

/** What may be done with an item nobody came for. Never more than this, and never by the app itself. */
export type Stand = "settled" | "disputed" | "not_theirs" | "data" | "abroad" | "nothing_owed" | "own";
export function standOf(c: Pick<LeftCase, "left" | "job" | "owed">, shop: Row): Stand {
  if (yes(c.left["is_closed"]) || c.job["state"] !== "ready") return "settled";
  if (yes(c.left["disputed"])) return "disputed";
  if ((str(c.left["owner_is"]) ?? "own") !== "own") return "not_theirs";
  if (yes(c.left["has_data"])) return "data";
  if ((str(shop["country"]) ?? "DE") !== "DE") return "abroad";
  return cents(c.owed) > 0 ? "own" : "nothing_owed";
}
/** The earliest day of a sale: shown for an item of their own, with a debt and no data, after a warning; else null. */
export const saleDay = (c: LeftCase, shop: Row): string | null => (standOf(c, shop) !== "own" ? null : (str(letterOf(c, "warning_of_sale")?.row?.["earliest_sale_on"]) ?? null)?.slice(0, 10) ?? null);
/** A warning of a sale comes after a deadline that has passed. */
export const deadlineOf = (c: Pick<LeftCase, "notices">): string | null => {
  const letter = letterOf(c, "deadline");
  return letter === null ? null : addDays(letter.at.slice(0, 10), DEADLINE_DAYS);
};

/**
 * A reminder or a letter is written down. These rows take no key, so a second try looks for the first one's: one of a kind a
 * day is enough, and nobody is reminded twice by an impatient finger.
 */
export async function writeNotice(port: StaffPort, leftId: string, what: { kind: Notice["kind"]; way: "mail" | "letter"; body: string; owed: number }): Promise<Row> {
  const day = today(port);
  const same = await port.rows("left_notices", { where: [eq("left_item_id", leftId), eq("kind", what.kind), eq("way", what.way), eq("sent_on", day)] });
  // Two letters on one day are two when they say something else: one to the customer, one to the firm that owns it.
  const there = same.find((n) => what.way === "mail" || (str(n["body"]) === what.body.trim() && n["result"] !== "returned"));
  return there ?? port.save("left_notices", clean({ left_item_id: leftId, kind: what.kind, way: what.way, body: what.body.trim(), amount: cents(what.owed) > 0 ? what.owed : undefined, sent_on: day }));
}
export type Ending = "given_to_owner" | "disposed_agreed" | "sold_by_auction" | "other";
/** How it ended, noted by the manager; the job goes with it. Nothing is sold or thrown away by this. */
export async function closeCase(port: StaffPort, c: Pick<LeftCase, "left" | "job">, how: Ending, note: string): Promise<void> {
  await port.update("left_items", String(c.left["id"]), { closed_how: how, closed_note: str(note.trim()) });
  const now = await port.row("jobs", String(c.job["id"]));
  if (now?.["state"] === "ready") await port.update("jobs", String(c.job["id"]), { state: "left_behind" });
}

// ── the load of the bench, and the slots ─────────────────────────────────────
/** A figure about the usual needs so many finished jobs; below it, one long job would be read as a habit. */
export const ENOUGH = 10;
const LOAD_DAYS = 10;
const LOOK_BACK = 28;
const DAY_MS = 86_400_000;
const span = (port: StaffPort, column: string, from: string, to: string): Condition[] => [{ column, op: "gte", value: instantIn(from, "00:00", port.zone()) }, { column, op: "lt", value: instantIn(addDays(to, 1), "00:00", port.zone()) }];
const between = (at: unknown, from: string, to: string, zone: string): boolean => {
  const day = str(at) === null ? null : dayIn(String(at), zone);
  return day !== null && day >= from && day <= to;
};
const total = (rows: readonly Row[], column: string): number => rows.reduce((n, r) => n + (num(r[column]) ?? 0), 0);

export interface LoadKind {
  kind: Row;
  /** Planned for jobs promised for this day; today with what is late. */
  minutes: number;
  jobs: number;
  /** What the busiest of the last four weeks came to in as many open hours as this day has; null while too little was finished to say. */
  usual: number | null;
}
export interface LoadDay {
  day: string;
  open: { opens: string; closes: string } | null;
  /** What a closed day is called, when it is not simply the weekday. */
  closedFor: string | null;
  kinds: LoadKind[];
  booked: Row[];
}
export interface Load {
  days: LoadDay[];
  slots: number;
  /** Who asked for a day and waits for an answer, the first day first. */
  asked: Row[];
  /** Customers with a slot on a day the shop is closed, however far ahead. */
  stranded: Row[];
  /** Jobs whose day has passed: they are counted under today. */
  late: number;
  /** Jobs still to be done without a promised day: they stand on no day. */
  undated: number;
  /** Days on which one more can be booked, the first few. */
  free: string[];
}
export const slotDay = (drop: Row, zone: string): string | null => (str(drop["slot_at"]) === null ? null : dayIn(String(drop["slot_at"]), zone));
export async function readLoad(port: StaffPort, shop: Row): Promise<Load> {
  const [zone, first] = [port.zone(), today(port)];
  const since = addDays(first, -LOOK_BACK);
  const slots = num(shop["slots_a_day"]) ?? 0;
  const [week, closures, allKinds, running, drops, done] = await Promise.all([
    port.rows("opening_hours"), port.rows("closures", { where: [{ column: "to_on", op: "gte", value: since }] }), port.rows("kinds", { order: "position.asc" }), port.rows("jobs", { where: [among("state", RUNNING)] }),
    port.rows("drop_offs", { where: [among("state", ["requested", "booked"])], order: "slot_at.asc" }), port.rows("jobs", { where: [...span(port, "first_ready_at", since, addDays(first, -1)), { column: "state", op: "neq", value: "voided" }] }),
  ]);
  const times = await port.rows("times", { where: [among("job_id", ids(done))] });
  const hours: Hours = { hours: week, closures };
  const clock = groupBy(times, "job_id");
  /** The time a finished job took: by its clock where one ran, else as it was planned. */
  const took = (job: Row): number => total(clock.get(String(job["id"])) ?? [], "minutes") || (num(job["planned_minutes"]) ?? 0);
  const hoursOf = (day: string): number => {
    const open = openOn(hours, day);
    const at = (time: string) => Number(time.slice(0, 2)) + Number(time.slice(3, 5)) / 60;
    return open === null ? 0 : Math.max(0, at(open.closes) - at(open.opens));
  };
  /** Minutes of work in an hour the shop is open. */
  const usualOf = (kindId: string): number | null => {
    const mine = done.filter((j) => String(j["kind_id"]) === kindId && !yes(j["quick"]));
    if (mine.length < ENOUGH) return null;
    const weeks = [0, 7, 14, 21].map((n) => {
      const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(since, n + i));
      const open = days.reduce((sum, d) => sum + hoursOf(d), 0);
      return open === 0 ? 0 : mine.filter((j) => between(j["first_ready_at"], days[0]!, days[6]!, zone)).reduce((sum, j) => sum + took(j), 0) / open;
    });
    const best = Math.max(...weeks);
    return best > 0 ? best : null;
  };
  // A kind that was switched off still counts while something of it is here.
  const kinds = allKinds.filter((k) => yes(k["active"]) || running.some((j) => String(j["kind_id"]) === String(k["id"])));
  const usual = new Map(kinds.map((k) => [String(k["id"]), usualOf(String(k["id"]))]));
  const dayOfJob = (job: Row): string | null => {
    const day = str(job["promised_at"]) === null ? null : dayIn(String(job["promised_at"]), zone);
    return day !== null && day < first ? first : day;
  };
  const booked = drops.filter((d) => d["state"] === "booked");
  const onDay = (day: string) => booked.filter((d) => slotDay(d, zone) === day);
  const days = Array.from({ length: LOAD_DAYS }, (_, i): LoadDay => {
    const day = addDays(first, i);
    const open = openOn(hours, day);
    const closure = closures.find((c) => yes(c["active"] ?? true) && String(c["from_on"]).slice(0, 10) <= day && String(c["to_on"]).slice(0, 10) >= day);
    return {
      day, open, closedFor: closure === undefined ? null : str(closure["reason"]), booked: onDay(day),
      kinds: kinds.map((kind) => {
        const mine = running.filter((j) => String(j["kind_id"]) === String(kind["id"]) && dayOfJob(j) === day);
        const rate = usual.get(String(kind["id"])) ?? null;
        return { kind, jobs: mine.length, minutes: total(mine, "planned_minutes"), usual: rate === null ? null : rate * hoursOf(day) };
      }),
    };
  });
  const free: string[] = [];
  // From tomorrow on: a day that has begun can no longer be booked.
  for (let i = 1; i <= 42 && free.length < 6; i += 1) {
    const day = addDays(first, i);
    if (openOn(hours, day) !== null && onDay(day).length < slots) free.push(day);
  }
  return {
    days, slots, free, asked: drops.filter((d) => d["state"] === "requested"), stranded: booked.filter((d) => (slotDay(d, zone) ?? first) >= first && openOn(hours, slotDay(d, zone) ?? first) === null),
    late: running.filter((j) => str(j["promised_at"]) !== null && dayIn(String(j["promised_at"]), zone) < first).length, undated: running.filter((j) => str(j["promised_at"]) === null).length,
  };
}
/** Whether a slot of that day can still be given: open, not begun, and one left. */
export const roomOn = (load: Load, day: string | null): boolean => day !== null && load.free.includes(day);
const slotMoment = async (port: StaffPort, day: string): Promise<string> => {
  const [week, closures] = await Promise.all([port.rows("opening_hours"), port.rows("closures", { where: [{ column: "to_on", op: "gte", value: today(port) }] })]);
  return instantIn(day, openOn({ hours: week, closures }, day)?.opens ?? "09:00", port.zone());
};
/** Yes to a request, on the day that was asked for or another one. Adminium counts the slots again as it saves. */
export async function bookSlot(port: StaffPort, drop: Row, day: string | null): Promise<Row> {
  return port.update("drop_offs", String(drop["id"]), { ...(day === null ? {} : { slot_at: await slotMoment(port, day) }), ...(drop["state"] === "requested" ? { state: "booked" } : {}) }, undefined, { state: drop["state"] });
}
export const declineSlot = (port: StaffPort, drop: Row, reason: string): Promise<Row> => port.update("drop_offs", String(drop["id"]), { state: "declined", reason: reason.trim() }, undefined, { state: drop["state"] });

// ── figures ──────────────────────────────────────────────────────────────────
export type Span = "week" | "month" | "quarter";
export interface Period {
  span: Span;
  from: string;
  /** Its last day. */
  to: string;
}
const pad = (n: number): string => String(n).padStart(2, "0");
/** The whole week, month or quarter a day lies in. */
export function periodOf(span: Span, day: string): Period {
  if (span === "week") return { span, from: mondayOf(day), to: addDays(mondayOf(day), 6) };
  const [year, month] = [Number(day.slice(0, 4)), Number(day.slice(5, 7))];
  const [first, months] = span === "month" ? [month, 1] : [month - ((month - 1) % 3), 3];
  const next = first + months > 12 ? `${String(year + 1)}-${pad(first + months - 12)}-01` : `${String(year)}-${pad(first + months)}-01`;
  return { span, from: `${String(year)}-${pad(first)}-01`, to: addDays(next, -1) };
}
export const stepOf = (p: Period, way: 1 | -1): Period => periodOf(p.span, way === 1 ? addDays(p.to, 1) : addDays(p.from, -1));

export interface Figures {
  /** Jobs that became ready in the period, those made while the customer waits among them. */
  finished: number;
  cameIn: number;
  wentOut: number;
  /** Days from drop-off to ready, of the job in the middle; null below ten jobs. */
  days: number | null;
  /** Ready after the day that was promised, of the jobs with a promise. */
  late: { n: number; of: number } | null;
  /** Of what was asked in estimates answered in the period, what was approved. */
  approved: { got: number; of: number } | null;
  /** Days a finished job waited or was worked on, on average. */
  time: { customer: number; parts: number; bench: number } | null;
  comebacks: number;
  /** Of the invoices issued in the period that stand. */
  billed: number;
  paid: number;
  open: number;
  /** Paid or credited too much: still to go back. */
  toGive: number;
  /** Not collected on the period's last day; what is owed for it only as of now. */
  shelf: number;
  kinds: { kind: Row; cameIn: number; wentOut: number; days: number | null; late: { n: number; of: number } | null; billed: number }[];
  /** Billed or taken off without a job's line behind it. */
  restBilled: number;
  packages: { pack: Row; jobs: number; comebacks: number; billed: number }[];
  /** Null unless the shop has chosen to see it. */
  people: { person: Row; jobs: number; comebacks: number }[] | null;
}
const middle = (list: readonly number[]): number | null => {
  const sorted = [...list].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length < ENOUGH ? null : sorted.length % 2 === 1 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
};
const daysBetween = (from: unknown, to: unknown): number => (Date.parse(String(to)) - Date.parse(String(from))) / DAY_MS;
const STEPS = ["asked_at", "parts_waited_at", "to_do_at", "in_work_at", "first_ready_at"] as const;
/** How long a job stood in a step: until the next one it reached after it. */
const stood = (job: Row, step: (typeof STEPS)[number]): number => {
  const from = str(job[step]);
  const next = from === null ? undefined : STEPS.filter((s) => s !== step).map((s) => str(job[s])).filter((at): at is string => at !== null && Date.parse(at) > Date.parse(from)).sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  return next === undefined ? 0 : daysBetween(from, next);
};
/**
 * The package a job's line came from. The line itself does not say: one of a package's parts names it, an approved one had it
 * on its estimate, and what was chosen at the counter bears the package's name, in the language of whoever chose it.
 */
async function packsOf(port: StaffPort, lines: readonly Row[], packages: readonly Row[], packageLines: readonly Row[]): Promise<(line: Row | undefined) => string | null> {
  const byPart = new Map(packageLines.map((l) => [String(l["id"]), idOf(l["package_id"])]));
  const byName = new Map(packages.flatMap((p) => namesOf(p["name"]).map((name) => [name, String(p["id"])] as const)));
  const said = byId(await port.rows("approval_lines", { where: [among("id", ids(lines, "approval_line_id"))] }));
  const asked = byId(await port.rows("estimate_lines", { where: [among("id", ids([...said.values()], "estimate_line_id"))] }));
  return (l) => {
    if (l === undefined) return null;
    if (l["source"] === "package") return byPart.get(String(l["package_line_id"])) ?? byName.get(String(l["title"])) ?? null;
    return idOf(asked.get(String(said.get(String(l["approval_line_id"]))?.["estimate_line_id"]))?.["package_id"]);
  };
}
export async function readFigures(port: StaffPort, shop: Row, { from, to }: Period): Promise<Figures> {
  const zone = port.zone();
  const real: Condition = { column: "state", op: "neq", value: "voided" };
  const end = instantIn(addDays(to, 1), "00:00", zone);
  const [came, done, over, answers, invoices, left, kinds, packages, packageLines, staffRows] = await Promise.all([
    port.rows("jobs", { where: [...span(port, "received_at", from, to), real] }), port.rows("jobs", { where: [...span(port, "first_ready_at", from, to), real] }), port.rows("jobs", { where: [...span(port, "ended_at", from, to), real] }),
    port.rows("approvals", { where: [...span(port, "said_at", from, to), eq("kind", "answered")] }), port.rows("invoices", { where: [{ column: "issued_on", op: "gte", value: from }, { column: "issued_on", op: "lte", value: to }, eq("state", "sent")] }),
    port.rows("left_items", { where: [{ column: "opened_at", op: "lt", value: end }] }), port.rows("kinds", { order: "position.asc" }), port.rows("packages", { order: "position.asc" }), port.rows("package_lines"), port.rows("staff"),
  ]);
  const back = came.filter((j) => yes(j["warranty_case"]));
  const [estimates, invoiceLines, firstLines, first, leftJobs] = await Promise.all([
    port.rows("estimates", { where: [among("id", ids(answers, "estimate_id"))] }), port.rows("invoice_lines", { where: [among("invoice_id", ids(invoices))] }),
    port.rows("job_lines", { where: [among("job_id", ids(back, "comeback_of"))] }), port.rows("jobs", { where: [among("id", ids(back, "comeback_of"))] }), port.rows("jobs", { where: [among("id", ids(left, "job_id"))] }),
  ]);
  const work = byId(await port.rows("job_lines", { where: [among("id", ids(invoiceLines, "job_line_id"))] }));
  const billedJobs = byId(await port.rows("jobs", { where: [among("id", [...new Set([...ids([...work.values()], "job_id"), ...ids(invoices, "job_id")])])] }));
  const invoiceOf = byId(invoices);
  const kindOfLine = (l: Row): string | null => idOf(billedJobs.get(String(work.get(String(l["job_line_id"]))?.["job_id"] ?? invoiceOf.get(String(l["invoice_id"]))?.["job_id"]))?.["kind_id"]);
  const packOfLine = await packsOf(port, [...work.values(), ...firstLines], packages, packageLines);
  // Made while the customer waits: such a job has no promise, and no days worth counting.
  const long = done.filter((j) => !yes(j["quick"]));
  const lateOf = (jobs: readonly Row[]) => {
    const promised = jobs.filter((j) => str(j["promised_at_ready"]) !== null);
    return promised.length < ENOUGH ? null : { n: promised.filter((j) => Date.parse(String(j["first_ready_at"])) > Date.parse(String(j["promised_at_ready"]))).length, of: promised.length };
  };
  const daysOf = (jobs: readonly Row[]) => middle(jobs.map((j) => daysBetween(j["received_at"], j["first_ready_at"])));
  const estimateOf = byId(estimates);
  const asked = answers.map((a) => cents(estimateOf.get(String(a["estimate_id"]))?.["total"])).reduce((n, x) => n + x, 0);
  const mean = (step: (typeof STEPS)[number]) => long.reduce((n, j) => n + stood(j, step), 0) / long.length;
  const ofKind = (jobs: readonly Row[], id: string) => jobs.filter((j) => String(j["kind_id"]) === id);
  const grossOf = (lines: readonly Row[]) => lines.reduce((n, l) => n + cents(l["gross"]), 0);
  const billed = invoices.reduce((n, i) => n + cents(i["total"]) - cents(i["credited"]), 0);
  const leftJob = byId(leftJobs);
  const stillThere = (l: Row) => {
    const gone = str(l["closed_at"]) ?? str(leftJob.get(String(l["job_id"]))?.["ended_at"]);
    return gone === null || Date.parse(gone) >= Date.parse(end);
  };
  const perKind = kinds.map((kind) => {
    const id = String(kind["id"]);
    return { kind, cameIn: ofKind(came, id).length, wentOut: ofKind(over, id).length, days: daysOf(ofKind(long, id)), late: lateOf(ofKind(long, id)), billed: grossOf(invoiceLines.filter((l) => kindOfLine(l) === id)) / 100 };
  });
  const makers = byId(first);
  return {
    finished: done.length, cameIn: came.length, wentOut: over.length, days: daysOf(long), late: lateOf(long),
    approved: asked === 0 ? null : { got: answers.reduce((n, a) => n + cents(a["gross"]), 0) / 100, of: asked / 100 },
    time: long.length < ENOUGH ? null : { customer: mean("asked_at"), parts: mean("parts_waited_at"), bench: mean("in_work_at") },
    comebacks: back.length, billed: billed / 100, paid: invoices.reduce((n, i) => n + cents(i["paid"]) - cents(i["refunded"]), 0) / 100, open: invoices.reduce((n, i) => n + Math.max(0, cents(i["balance"])), 0) / 100, toGive: invoices.reduce((n, i) => n + cents(i["to_give_back"]), 0) / 100,
    shelf: left.filter(stillThere).length,
    kinds: perKind.filter((k) => yes(k.kind["active"]) || k.cameIn + k.wentOut > 0 || cents(k.billed) !== 0),
    restBilled: (billed - perKind.reduce((n, k) => n + cents(k.billed), 0)) / 100,
    packages: packages
      .map((pack) => {
        const id = String(pack["id"]);
        const sold = invoiceLines.filter((l) => packOfLine(work.get(String(l["job_line_id"]))) === id);
        return {
          pack, jobs: ids(sold.map((l) => work.get(String(l["job_line_id"]))!), "job_id").length, billed: grossOf(sold) / 100,
          comebacks: back.filter((j) => firstLines.some((l) => String(l["job_id"]) === String(j["comeback_of"]) && packOfLine(l) === id)).length,
        };
      })
      .filter((p) => p.jobs + p.comebacks > 0 || cents(p.billed) !== 0),
    people: !yes(shop["split_by_technician"]) ? null : staffRows
      .map((person) => {
        const by = (j: Row | undefined) => String(j?.["technician_id"]) === String(person["id"]);
        return { person, jobs: done.filter(by).length, comebacks: back.filter((j) => by(makers.get(String(j["comeback_of"])))).length };
      })
      .filter((p) => p.jobs + p.comebacks > 0)
      .sort((a, b) => String(a.person["name"]).localeCompare(String(b.person["name"]))),
  };
}
/** What is owed for the items that lie here now. */
export const owedOnShelf = async (port: StaffPort, shop: Row): Promise<number> => (await readShelf(port, shop)).cases.reduce((n, c) => n + cents(c.owed), 0) / 100;
