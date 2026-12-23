/**
 * What the shop keeps, and for how long. Each table is in one class and has its own way to its customer; a child reads the end
 * of its job through its link. The owner may change a period, never what happens at its end.
 */
import { l } from "./labels.ts";

const OF_JOB = ["job_id", "ended_at"];
const cls = (key: string, label: string, tables: string[], n: number, unit: "days" | "months" | "years", from: string[], more: Record<string, unknown> = {}) => ({
  key,
  label: l(label),
  tables,
  person: Object.fromEntries(tables.map((t) => [t, "person_id"])),
  keep: { n, unit, from },
  then: "delete",
  ...more,
});

export const RECORD_CLASSES = [
  cls("accounting", "Invoices and payments", ["invoices", "invoice_lines", "payments", "credits", "money_events"], 9, "years", ["issued_on"], { law: "tax" }),
  cls("answers", "Estimates and answers", ["estimates", "estimate_lines", "approvals", "approval_lines", "spoken"], 7, "years", OF_JOB, { law: "contract" }),
  cls("handover", "Handovers and items not collected", ["handovers", "left_items", "left_notices"], 42, "months", OF_JOB, { law: "contract" }),
  cls("work", "Photos, notes and checks", ["findings", "marks", "job_photos", "job_checks", "job_answers", "job_notes", "accessories", "times", "job_lines", "job_parts"], 30, "months", OF_JOB),
  // A job stays with its item; how the item looked when it came in goes with the bench's photos.
  cls("photos", "Pictures of jobs", ["jobs"], 30, "months", ["ended_at"], { then: "empty", empties: ["picture"], law: "contract" }),
  cls("drop-offs", "What was written at drop-off", ["drop_offs"], 60, "days", ["keep_from"], {
    then: "empty",
    empties: ["new_name", "new_email", "new_phone", "item_words", "fault_words", "photos", "reach_phone", "reach_email", "owner_name"],
  }),
  cls("signatures", "Signatures at the drop-off", ["signatures"], 60, "days", ["drop_off_id", "keep_from"], { then: "empty", empties: ["signature", "signed_name"] }),
  cls("messages", "Messages sent", ["messages"], 24, "months", ["sent_at"], { then: "empty", empties: ["to_address", "subject_override", "body_override", "was"] }),
];
