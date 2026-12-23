/** Every message to a customer, each a row staff can read. */
import { MAIL_KINDS, TEXT_KINDS } from "../message-kinds.ts";
import { at, bool, choice, clientKey, createdAt, fk, id, longText, opt, personal, stampNow, stampWho, table, text, type Table } from "../columns.ts";

export const MESSAGES: Table = table("messages", "Message", "Messages", [
  id,
  createdAt,
  { ...clientKey, rules: { retryKey: true } },
  choice("kind", "Kind", Object.fromEntries([...MAIL_KINDS, ...TEXT_KINDS].map((k) => [k.kind, k.name]))),
  choice("state", "State", { queued: "Waiting to go", held: "Held", sent: "Sent", failed: "Couldn't send", skipped: "Not sent" }, { default: "queued", tones: { queued: "info", held: "warn", sent: "pos", failed: "danger", skipped: "neutral" } }),
  fk("person_id", "people", "To", true),
  fk("drop_off_id", "drop_offs", "Drop-off", true),
  fk("job_id", "jobs", "Job", true),
  fk("estimate_id", "estimates", "Estimate", true),
  fk("approval_id", "approvals", "Answer", true),
  fk("invoice_id", "invoices", "Invoice", true),
  fk("payment_id", "payments", "Payment", true),
  fk("credit_id", "credits", "Credit note", true),
  fk("money_event_id", "money_events", "Money event", true),
  fk("note_id", "job_notes", "Note", true),
  fk("left_notice_id", "left_notices", "Notice about an item not collected", true),
  fk("handover_id", "handovers", "Handover", true),
  text("to_address", 254, "Sent to", { ...opt, rules: personal }),
  text("language", 16, "Language", opt),
  at("due_at", "Due at", opt),
  at("sent_at", "Sent at", opt),
  text("error", 300, "Why", opt),
  text("skip_reason", 40, "Why not sent", opt),
  text("subject_override", 300, "Subject sent", opt),
  longText("body_override", "Words sent"),
  text("repeat_key", 64, "Repeat key", opt),
  text("was", 1000, "Before the change", opt),
  text("text_reason", 40, "Why a text didn't go", opt),
  // No address, so somebody has to call: it stays on the counter's list until this is ticked.
  bool("called", "The customer was called", false),
  at("called_at", "Called on", { ...opt, rules: stampNow("called", [true]) }),
  text("called_by", 120, "Called by", { ...opt, rules: { personal: false, stamp: { set: "user-name", on: { column: "called", values: [true] } } } }),
  text("created_by", 120, "Queued by", { ...opt, rules: stampWho }),
]);
