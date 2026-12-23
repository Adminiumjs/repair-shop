/** Handing over, invoices and what was paid, and what nobody came for. */
import { addDays, both, dayOf, jobLabel, later, Link, link, OVER, packageOf, stories, type Made, type Sample, VAT_ID } from "./maker.ts";

/** Collected on an invoice: the transfer has not come in, and one of them is late. */
const OPEN_STILL: Record<string, true> = { "R-0962": true, "R-1014": true };
/** What Adminium writes on an invoice from the shop's settings: its VAT rate, by which the net and the VAT are summed, and its number. */
const SOLD = { rate_1: stories.shop.vat, vat_id: VAT_ID };
const PAID_BY = ["card", "till_receipt", "bank_transfer", "card", "online"];

/** How long the jobs of the last weeks were planned for, and where they stood on the way: what the load and the figures count. */
const PLANNED: Record<string, number> = { bike: 110, phone: 75, appliance: 60, garage: 120, tailor: 45 };
function past(s: Sample): void {
  const jobs = new Map((s.tables.get("jobs") ?? []).map(({ label, row }) => [label, row]));
  for (const [i, j] of OVER.filter((o) => !o.quick).entries()) {
    const row = jobs.get(jobLabel(j.no))!;
    row["planned_minutes"] = PLANNED[j.kind] ?? 30;
    // Every third customer was asked first, and every seventh waited for a part.
    const wait = Math.max(0, (Date.parse(`${j.ready.replace(" ", "T")}Z`) - Date.parse(`${j.received.replace(" ", "T")}Z`)) / 60_000);
    const at = (share: number) => later(j.received, Math.round(wait * share));
    if (i % 3 === 0) row["asked_at"] = at(0.1);
    if (i % 7 === 0) row["parts_waited_at"] = at(0.4);
    row["to_do_at"] = at(i % 7 === 0 ? 0.75 : i % 3 === 0 ? 0.35 : 0.1);
    row["in_work_at"] = at(0.85);
    // A few were ready later than they were promised.
    if (i % 11 === 5) row["promised_at_ready"] = later(j.ready, -90);
    for (const { row: clock } of s.tables.get("times") ?? []) if ((clock["job_id"] as Link).to === jobLabel(j.no)) clock["started_at"] = later(j.ready, -(PLANNED[j.kind] ?? 30));
  }
}

export function moneyRows(s: Sample): void {
  past(s);
  const buyer = (who: string): Made => ({ person_id: link(`person:${who}`), buyer_name: who, buyer_address: "04229 Leipzig" });
  // One invoice for each job that is over, numbered by its day; the last ones before the clock are the stories' own.
  const billed = OVER.filter((j) => !j.quick).sort((a, b) => a.collected.localeCompare(b.collected));
  let no = 208 - (billed.length - 1) + 1;
  for (const [i, j] of billed.entries()) {
    const number = j.no === "R-0987" ? "SP-0121" : `SP-${String(no++).padStart(4, "0")}`;
    const day = dayOf(j.collected);
    const at = s.add("invoices", { ...SOLD, number, drop_off_id: link(`drop:${j.no}`), job_id: link(jobLabel(j.no)), ...buyer(j.who), state: "sent", due_days: 14, issued_on: day, due_on: addDays(day, 14), service_from: dayOf(j.received), service_to: dayOf(j.ready), currency: "EUR", by_name: "Miriam Roth", created_at: j.collected }, `invoice:${number}`);
    j.lines.forEach((l, k) => s.add("invoice_lines", { invoice_id: at, position: k + 1, job_line_id: link(`done:${j.no}:${String(k + 1)}`), kind: "line", title: both(l.title), quantity: 1, price: l.gross / 100, tax_rate: 19, with_tax: true, created_at: j.collected }));
    if (OPEN_STILL[j.no] === true) continue;
    const way = PAID_BY[i % PAID_BY.length]!;
    s.add("payments", { invoice_id: at, amount: j.lines.reduce((sum, l) => sum + l.gross, 0) / 100, way, till_receipt_no: way === "till_receipt" ? `0${String(230 + i)}` : null, currency: "EUR", paid_at: j.collected, by_name: "Miriam Roth", created_at: j.collected });
  }
  // Paid by the firm that owns it, before anybody came for it: nothing is left to pay.
  const paid = "2027-01-11 16:05";
  const leased = s.add("invoices", { ...SOLD, number: "SP-0009", drop_off_id: link("drop:R-0921"), job_id: link(jobLabel("R-0921")), person_id: link("person:Marc Fuchs"), buyer_name: "Muster Leasing GmbH", buyer_address: "04229 Leipzig", business: true, state: "sent", due_days: 14, issued_on: dayOf(paid), due_on: addDays(dayOf(paid), 14), service_from: "2027-01-05", service_to: "2027-01-11", currency: "EUR", by_name: "Miriam Roth", created_at: paid }, "invoice:SP-0009");
  s.add("invoice_lines", { invoice_id: leased, position: 1, job_line_id: link("agreed:R-0921:1"), kind: "line", title: both(packageOf("small").name), quantity: 1, price: packageOf("small").price / 100, tax_rate: 19, with_tax: true, created_at: paid });
  s.add("payments", { invoice_id: leased, amount: packageOf("small").price / 100, way: "bank_transfer", currency: "EUR", paid_at: paid, by_name: "Miriam Roth", created_at: paid });
  // The quick job of this morning, paid at the shop's own till.
  const { r1048 } = stories;
  const quick = s.add("invoices", { ...SOLD, number: "SP-0210", job_id: link(jobLabel(r1048.no)), state: "sent", due_days: 14, issued_on: dayOf(r1048.at), due_on: addDays(dayOf(r1048.at), 14), service_from: dayOf(r1048.at), service_to: dayOf(r1048.at), currency: "EUR", by_name: "Jonas Weber", created_at: r1048.at }, "invoice:SP-0210");
  s.add("invoice_lines", { invoice_id: quick, position: 1, job_line_id: link(`done:${r1048.no}:1`), kind: "line", title: both(packageOf("flat").name), quantity: 1, price: 12, tax_rate: 19, with_tax: true, created_at: r1048.at });
  s.add("payments", { invoice_id: quick, amount: 12, way: "till_receipt", till_receipt_no: r1048.receipt, currency: "EUR", paid_at: r1048.at, by_name: "Jonas Weber", created_at: r1048.at });
  // Written to the wrong buyer, and made void.
  const wrong = s.add("invoices", { ...SOLD, number: stories.void.no, ...buyer("Muster Kurier GmbH"), business: true, buyer_tax_id: "DE000000000", state: "void", void_reason: both(stories.void.reason), voided_at: "2027-03-08 17:40", due_days: 14, issued_on: "2027-03-08", due_on: "2027-03-22", currency: "EUR", by_name: "Katja Vogel", created_at: "2027-03-08 17:32" }, `invoice:${stories.void.no}`);
  s.add("invoice_lines", { invoice_id: wrong, position: 1, kind: "line", title: both(["Large service", "Große Inspektion"]), quantity: 1, price: 89, tax_rate: 19, with_tax: true, created_at: "2027-03-08 17:32" });

  for (const j of OVER) {
    const day = dayOf(j.collected);
    const months = Math.max(...j.lines.map((l) => l.months ?? 24));
    s.add("handovers", { job_id: link(jobLabel(j.no)), is_customer: true, proof: j.quick ? "known" : "slip", collected_on: day, warranty_until: `${String(Number(day.slice(0, 4)) + Math.floor(months / 12))}${day.slice(4)}`, ...(OPEN_STILL[j.no] === true ? { unpaid_reason: both(["Pays by bank transfer", "Zahlt per Überweisung"]) } : {}), by_name: j.quick ? "Jonas Weber" : "Miriam Roth", created_at: j.collected });
  }

  const LETTER: Record<string, string> = { reminder: "Your item is ready. Please collect it." };
  for (const [no, left] of Object.entries(stories.left)) {
    const at = s.add("left_items", { job_id: link(jobLabel(no)), opened_at: `${left.opened} 09:00`, shelf: no === "R-0921" ? "B4" : "P2", owner_is: left.owner === "leased" ? "leased" : "own", has_data: no === "R-0934", created_at: `${left.opened} 09:00`, by_name: "Miriam Roth" }, `left:${no}`);
    for (const n of left.notices) s.add("left_notices", { left_item_id: at, kind: n.kind, way: n.way, body: both([LETTER[n.kind]!, "Ihr Gegenstand ist fertig. Bitte holen Sie ihn ab."]), sent_on: n.at, created_at: `${n.at} 09:00`, by_name: "Miriam Roth" });
  }
}
