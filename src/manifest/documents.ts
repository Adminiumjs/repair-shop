/**
 * The papers of the shop's own rows, drawn by Invoices & Receipts from what is stored: every sum is the one in the row, and
 * the VAT of each rate is the total of its lines, so paper, screen and mail always say the same amount. Without that add-on
 * the app prints them itself.
 */
import { INVOICE_PDF } from "./add-ons.ts";
import { l } from "./labels.ts";

const same = (...columns: string[]) => Object.fromEntries(columns.map((column) => [column, { column }]));
const doc = (kind: string, table: string, name: string, mapping: Record<string, unknown>) => ({ kind, addOn: "invoices", table, name: l(name), feature: INVOICE_PDF, mapping });
const lines = (table: string, via: string) => ({ collection: { table, via, orderBy: "position", columns: { desc: "title", qty: "quantity", rate: "net_price", amount: "net", taxRate: "tax_rate", tax: "tax" } } });
const BUYER = { customerName: { column: "buyer_name" }, customerLines: { column: "buyer_address" }, customerEmail: { column: "buyer_email" }, customerTaxNumber: { column: "buyer_tax_id" } };

export const DOCUMENTS = [
  doc("invoice", "invoices", "Invoice", {
    ...same("number", "currency", "tax", "total", "paid", "refunded", "credited", "balance"),
    issuedAt: { column: "issued_on" },
    dueAt: { column: "due_on" },
    ...BUYER,
    subtotal: { column: "net" },
    serviceFrom: { column: "service_from" },
    serviceTo: { column: "service_to" },
    status: { column: "state" },
    voidedOn: { column: "voided_at" },
    items: lines("invoice_lines", "invoice_id"),
    payments: { collection: { table: "payments", via: "invoice_id", orderBy: "id", unless: "voided", columns: { number: "number", paidOn: "paid_at", method: "way", amount: "amount" } } },
    credits: { collection: { table: "credits", via: "invoice_id", orderBy: "id", columns: { number: "number", issuedOn: "created_at", amount: "amount", reason: "reason" } } },
  }),
  doc("receipt", "payments", "Receipt", {
    ...same("number", "currency", "amount", "voided", "reference"),
    issuedAt: { column: "paid_at" },
    paidWith: { column: "way" },
    customerName: { via: "invoice_id", column: "buyer_name" },
    invoiceNumber: { via: "invoice_id", column: "number" },
    invoiceTotal: { via: "invoice_id", column: "total" },
  }),
  doc("credit-note", "credits", "Credit note", {
    ...same("number", "amount", "reason"),
    issuedAt: { column: "created_at" },
    customerName: { via: "invoice_id", column: "buyer_name" },
    customerLines: { via: "invoice_id", column: "buyer_address" },
    currency: { via: "invoice_id", column: "currency" },
  }),
  doc("quote", "estimates", "Estimate", {
    ...same("tax", "total"),
    number: { via: "job_id", column: "number" },
    issuedAt: { column: "sent_at" },
    validUntil: { column: "valid_until" },
    customerName: { via: "person_id", column: "name" },
    subtotal: { column: "net" },
    scope: { column: "intro" },
    items: lines("estimate_lines", "estimate_id"),
  }),
];
