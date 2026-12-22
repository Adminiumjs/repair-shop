/**
 * Rows Adminium makes from rows: an approved line becomes work on the job, and a part among the work becomes a part to find.
 * So nobody can slip in work the customer never approved.
 */
const from = (column: string) => ({ from: column });

export const ISSUES = [
  {
    key: "approved-work",
    when: { table: "approval_lines", column: "chosen", to: [true] },
    where: [{ column: "approval_id.kind", in: ["answered"] }],
    make: "job_lines",
    link: "approval_line_id",
    values: {
      job_id: from("job_id"),
      source: from("line_source"),
      type: from("estimate_line_id.type"),
      title: from("estimate_line_id.title"),
      quantity: from("estimate_line_id.quantity"),
      unit: from("estimate_line_id.unit"),
      price: from("estimate_line_id.price"),
      tax_rate: from("estimate_line_id.tax_rate"),
      with_tax: from("estimate_line_id.with_tax"),
      warranty_months: from("estimate_line_id.warranty_months"),
      part_state: from("estimate_line_id.part_state"),
      minutes: from("estimate_line_id.minutes"),
      inventory_item_id: from("estimate_line_id.inventory_item_id"),
    },
  },
  {
    // A quick job writes its own part, already fitted: it is over in the same save.
    key: "part-of-the-work",
    when: { table: "job_lines", column: "type", to: ["part"] },
    where: [{ column: "job_id.quick", in: [false] }],
    make: "job_parts",
    link: "job_line_id",
    values: { job_id: from("job_id"), title: from("title"), inventory_item_id: from("inventory_item_id"), qty: from("quantity") },
  },
];
