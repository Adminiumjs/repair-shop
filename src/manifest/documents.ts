/**
 * The papers the Invoices add-on draws, where the shop has it: an invoice, a credit note, and what cancels an invoice that
 * was taken back. With e-invoices switched on there, each is made once, as it is issued, and stays as it went out.
 * Without the add-on the app's own paper and mails say the same.
 *
 * `BOOKS` is what makes them that: which of the app's tables hold invoices and credit notes, and when one is issued.
 */
import { l } from "./labels.ts";
import { INVOICES_ADD_ON } from "./add-ons.ts";

const col = (column: string) => ({ column });
/** Of the invoice a credit note is written on. */
const its = (column: string) => ({ via: "invoice_id", column });

/** Who buys, and for when: the same on all three, as the invoice holds it. */
const buyer = (from: (column: string) => Record<string, string>) => ({
  customerName: from("buyer_name"),
  customerLines: from("buyer_lines"),
  customerPostcode: from("buyer_postcode"),
  customerCity: from("buyer_city"),
  customerCountry: from("buyer_country"),
  customerPrivate: from("buyer_private"),
  customerEmail: from("buyer_email"),
  customerTaxNumber: from("buyer_tax_id"),
  buyerReference: from("buyer_reference"),
  serviceFrom: from("service_from"),
  serviceTo: from("service_to"),
  currency: from("currency"),
});
const LINES = {
  collection: {
    table: "invoice_lines",
    via: "invoice_id",
    orderBy: "position",
    columns: { desc: "title", qty: "quantity", unit: "unit", rate: "net_price", price: "net_unit", amount: "net", taxRate: "tax_rate", tax: "tax" },
  },
};
const SUMS = { subtotal: col("net"), tax: col("tax"), total: col("total") };
const paper = { addOn: INVOICES_ADD_ON, issuedTo: col("person_id") };

export const DOCUMENTS = [
  {
    ...paper,
    kind: "invoice",
    table: "invoices",
    name: l("Invoice"),
    mapping: {
      ...buyer(col),
      ...SUMS,
      number: col("number"),
      issuedAt: col("issued_on"),
      dueAt: col("due_on"),
      poNumber: col("order_number"),
      status: col("state"),
      voidedOn: col("voided_at"),
      paid: col("paid"),
      refunded: col("refunded"),
      credited: col("credited"),
      balance: col("balance"),
      items: LINES,
      payments: { collection: { table: "payments", via: "invoice_id", orderBy: "id", columns: { number: "number", paidOn: "paid_at", method: "way_printed", amount: "amount" }, unless: "voided" } },
      credits: { collection: { table: "credits", via: "invoice_id", orderBy: "number_seq", columns: { number: "number", issuedOn: "credited_on", amount: "amount", reason: "reason" } } },
    },
  },
  {
    ...paper,
    kind: "credit-note",
    table: "credits",
    name: l("Credit note"),
    mapping: {
      ...buyer(its),
      number: col("number"),
      issuedAt: col("credited_on"),
      references: its("number"),
      referenceDate: its("issued_on"),
      amount: col("amount"),
      reason: col("reason"),
      // What it takes back at each rate is the app's own sum: printed as it is, and never divided anew.
      ...Object.fromEntries([1, 2, 3].flatMap((n) => [[`net${String(n)}`, col(`net_${String(n)}`)], [`tax${String(n)}`, col(`tax_${String(n)}`)], [`taxRate${String(n)}`, col(`rate_${String(n)}`)]])),
    },
  },
  {
    ...paper,
    kind: "credit-note",
    table: "invoices",
    name: l("Cancellation"),
    where: { column: "state", in: ["void"] },
    mapping: { ...buyer(col), ...SUMS, issuedAt: col("voided_at"), references: col("number"), referenceDate: col("issued_on"), reason: col("void_reason"), items: LINES },
  },
];

export const BOOKS = {
  invoices: {
    table: "invoices",
    document: {
      number: "number",
      day: "issued_on",
      due: "due_on",
      currency: "currency",
      when: { column: "state", in: ["sent"] },
      void: { column: "state", in: ["void"] },
      net: "net",
      tax: "tax",
      total: "total",
      lines: { part: "invoice_lines", net: "net", tax: "tax", rate: "tax_rate" },
    },
    credits: { part: "credits", number: "number", day: "credited_on", amount: "amount" },
  },
};
