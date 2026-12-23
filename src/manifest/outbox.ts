/**
 * What queues each message, and which switch of the settings holds it back.
 *
 * A mail goes when the customer wants mail, its text when they want texts. All wait for the morning but the three somebody
 * is waiting for: a slot asked for, an estimate to answer, the receipt of an answer. No message carries the customer's own
 * words, photos, an identifier, another person's name or an internal note.
 */
import { setting } from "./columns.ts";
import { LEADS, MAIL_KINDS, templateKey, TEXT_KINDS } from "./message-kinds.ts";
import { STATUS_PAGE } from "./status-pages.ts";
import { ENDED } from "./tables/shared.ts";

type Word = Record<string, unknown>;
type Producer = Word & { kind: string; link: string };

const QUIET = { quiet: { from: setting("quiet_from"), to: setting("quiet_to") } };
const MAIL = { column: "channel", in: ["mail", "both"] };
const TEXT = { column: "channel", in: ["text", "both"] };
const gate = (column: string) => ({ gate: { setting: setting(column) } });
const gone = (column: string, ...values: (string | number)[]) => ({ column, in: values, reason: "no-longer-needed" });

interface Told {
  kind: string;
  link: string;
  /** The switch in the settings; none for what always goes. */
  on?: string;
  /** What happened: `where` gets the customer's way of hearing added. */
  event: "onCreate" | "onChange";
  of: Word & { where?: Word[] };
  more?: Word;
  /** Somebody is waiting for it: it goes at any hour. One with a time of its own keeps to that. */
  now?: true;
}
const queue = (t: Told, kind: string, way: Word | null): Producer => {
  const where = [...(t.of.where ?? []), ...(way === null ? [] : [way])];
  return {
    kind,
    link: t.link,
    ...(t.on === undefined ? {} : gate(t.on)),
    [t.event]: { ...t.of, ...(where.length === 0 ? { where: undefined } : { where: where.length === 1 ? where[0] : where }) },
    ...(t.now === true || t.more?.["due"] !== undefined ? {} : QUIET),
    ...t.more,
  };
};
const mail = (t: Told, way: Word | null = MAIL): Producer => queue(t, t.kind, way);
const both = (t: Told): Producer[] => [mail(t), queue(t, `${t.kind}_text`, TEXT)];

const jobTo = (state: string, more: Word[] = []) => ({ table: "jobs", column: "state", to: state, where: more });
const STILL_READY = [gone("state", "in_work", ...ENDED)];
const remindedAt = (n: 1 | 2 | 3): Told => ({
  kind: `left_${String(n)}`,
  link: "job_id",
  on: `left_${String(n)}_on`,
  event: "onChange",
  of: jobTo("ready", [{ column: "quick", eq: false }]),
  more: { repeat: true, due: { date: `due_${String(n)}_at`, days: 0, at: "09:00" }, dropWhen: STILL_READY },
});
const slotTomorrow: Omit<Told, "event" | "of"> = {
  kind: "slot_reminder",
  link: "drop_off_id",
  on: "slot_reminder_on",
  more: { due: { date: "slot_remind_at", days: 0, at: "09:00" }, dropWhen: [gone("state", "arrived", "closed", "cancelled", "declined", "no_show")] },
};

export const PRODUCERS: Producer[] = [
  // ── a slot ── by mail alone, since nobody has said yes to texts yet
  mail({ kind: "slot_requested", link: "drop_off_id", on: "slot_requested_on", event: "onCreate", of: { table: "drop_offs", where: [{ column: "source", eq: "online" }, { column: "state", eq: "requested" }] }, now: true }, null),
  mail({ kind: "slot_booked", link: "drop_off_id", on: "slot_booked_on", event: "onChange", of: { table: "drop_offs", column: "state", to: "booked" } }, null),
  mail({ kind: "slot_booked", link: "drop_off_id", on: "slot_booked_on", event: "onCreate", of: { table: "drop_offs", where: [{ column: "state", eq: "booked" }] } }, null),
  mail({ kind: "slot_declined", link: "drop_off_id", on: "slot_declined_on", event: "onChange", of: { table: "drop_offs", column: "state", to: "declined" } }, null),
  ...both({ ...slotTomorrow, event: "onChange", of: { table: "drop_offs", column: "state", to: "booked" } }),
  ...both({ ...slotTomorrow, event: "onCreate", of: { table: "drop_offs", where: [{ column: "state", eq: "booked" }] } }),
  // ── the repair ── once a drop-off, with all its items
  ...both({ kind: "received", link: "drop_off_id", on: "received_on", event: "onChange", of: { table: "drop_offs", column: "intake_done", to: true } }),
  ...both({ kind: "approve", link: "estimate_id", on: "approve_on", event: "onChange", of: { table: "estimates", column: "state", to: "sent" }, now: true, more: { holdSeconds: 5, dropWhen: [gone("state", "answered", "superseded", "taken_back", "expired")] } }),
  ...both({ kind: "approve_reminder", link: "estimate_id", on: "approve_reminder_on", event: "onChange", of: { table: "estimates", column: "state", to: "sent" }, more: { due: { date: "remind_at", days: 0, at: "09:00" }, dropWhen: [gone("state", "answered", "superseded", "taken_back", "expired")] } }),
  // Asked for by a press: no switch holds it back, and it goes at any hour.
  ...both({ kind: "approve_again", link: "estimate_id", event: "onChange", of: { table: "estimates", columns: ["remind_again_at"], changed: true, where: [{ column: "remind_again_at", isNull: false }, { column: "state", eq: "sent" }] }, now: true, more: { repeat: true, holdSeconds: 5, dropWhen: [gone("state", "answered", "superseded", "taken_back", "expired")] } }),
  // Always: whoever answered gets it in writing at the address on file, however the answer came.
  mail({ kind: "answer_receipt", link: "approval_id", event: "onCreate", of: { table: "approvals", where: [{ column: "kind", eq: "answered" }] }, now: true }, null),
  ...both({ kind: "waiting", link: "job_id", on: "waiting_on", event: "onChange", of: jobTo("waiting_parts"), more: { repeat: true, holdSeconds: 1800, dropWhen: [gone("state", "received", "checking", "waiting_approval", "to_do", "in_work", "ready", ...ENDED)] } }),
  ...both({ kind: "day_moved", link: "job_id", on: "day_moved_on", event: "onChange", of: { table: "jobs", columns: ["promised_at"], changed: true, where: [{ column: "promised_at", isNull: false }, { column: "tells_day", eq: 1 }] }, more: { repeat: true, holdSeconds: 60, was: ["promised_at"], dropWhen: [gone("state", "ready", ...ENDED)] } }),
  ...both({ kind: "ready", link: "job_id", on: "ready_on", event: "onChange", of: jobTo("ready", [{ column: "quick", eq: false }]), more: { repeat: true, holdSeconds: 60, dropWhen: STILL_READY } }),
  // ── not collected ──
  ...both(remindedAt(1)),
  ...both(remindedAt(2)),
  ...both(remindedAt(3)),
  mail({ kind: "left_notice", link: "left_notice_id", event: "onCreate", of: { table: "left_notices", where: [{ column: "way", eq: "mail" }] } }, null),
  // ── money ── a quick job of nobody on file has no one to tell
  mail({ kind: "invoice_sent", link: "invoice_id", on: "invoice_sent_on", event: "onCreate", of: { table: "invoices", where: [{ column: "person_id", isNull: false }] }, more: { holdSeconds: 30, dropWhen: [{ column: "state", eq: "void", reason: "void" }] } }, null),
  mail({ kind: "payment_receipt", link: "payment_id", on: "payment_receipt_on", event: "onCreate", of: { table: "payments", where: [{ column: "voided", eq: false }, { column: "person_id", isNull: false }] }, more: { holdSeconds: 30, dropWhen: [{ column: "voided", eq: true, reason: "void" }] } }, null),
  mail({ kind: "refund", link: "money_event_id", on: "refund_on", event: "onCreate", of: { table: "money_events", where: [{ column: "kind", eq: "refund" }] } }, null),
  // What was paid by hand goes back by hand: Adminium has no event of its own for it.
  mail({ kind: "refund", link: "payment_id", on: "refund_on", event: "onChange", of: { table: "payments", columns: ["refunded"], changed: true, where: [{ column: "way", in: ["card", "bank_transfer", "till_receipt"] }, { column: "refunded", isNull: false }] }, more: { repeat: true } }, null),
  // The document, whether or not money moves: it says what is open now, or what goes back.
  mail({ kind: "credit_note", link: "credit_id", on: "invoice_sent_on", event: "onCreate", of: { table: "credits" }, more: { holdSeconds: 30 } }, null),
  // ── words ──
  ...both({ kind: "shop_writes", link: "note_id", on: "shop_writes_on", event: "onCreate", of: { table: "job_notes", where: [{ column: "to_customer", eq: true }] } }),
  mail({ kind: "collected", link: "handover_id", on: "collected_on", event: "onCreate", of: { table: "handovers", where: [{ column: "quick", eq: false }] } }, null),
  ...both({ kind: "link_again", link: "job_id", on: "link_again_on", event: "onChange", of: { table: "jobs", columns: ["link_again_at"], changed: true, where: [{ column: "link_again_at", isNull: false }] }, now: true, more: { repeat: true } }),
].map((p) => JSON.parse(JSON.stringify(p)) as Producer);

const ALL = [...MAIL_KINDS, ...TEXT_KINDS].map((k) => k.kind);

export const OUTBOX = {
  table: "messages",
  columns: { kind: "kind", status: "state", to: "to_address", language: "language", due: "due_at", sentAt: "sent_at", error: "error", skipReason: "skip_reason", subjectOverride: "subject_override", bodyOverride: "body_override", repeatKey: "repeat_key", was: "was", textReason: "text_reason" },
  links: {
    drop_off: "drop_off_id", job: "job_id", estimate: "estimate_id", answer: "approval_id", invoice: "invoice_id", payment: "payment_id", credit: "credit_id", money_event: "money_event_id", note: "note_id", notice: "left_notice_id", handover: "handover_id",
  },
  recipient: {
    via: "person_id", table: "people", email: "email", name: "name", language: "language", phone: "phone",
    // Asked for on the slot page: nobody is on file yet.
    fallback: { via: "drop_off_id", email: "new_email", name: "new_name", language: "language", phone: "new_phone" },
    // A phone on the bench rings nobody: the number they gave for meanwhile.
    textPhone: { via: "drop_off_id", column: "reach_phone" },
  },
  settings: { table: "settings", name: "shop_name", phone: "phone", replyTo: "reply_to" },
  kinds: Object.fromEntries(ALL.map((kind) => [kind, templateKey(kind)])),
  channels: Object.fromEntries(TEXT_KINDS.map((k) => [k.kind, "sms"])),
  classes: Object.fromEntries(ALL.map((kind) => [kind, "service"])),
  waiting: ["approve_text", "approve_again_text", "link_again_text"],
  // Where nobody outside can reach the shop's Adminium, the message goes without its link and says to call.
  statusLinks: LEADS.map((kind) => ({ kind, page: STATUS_PAGE, link: "drop_off", orWithout: true })),
  producers: PRODUCERS,
};
