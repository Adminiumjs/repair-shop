/** Everything the shop tells a customer: a message is a mail or a text, so each text is a kind of its own. */
export interface Kind {
  kind: string;
  name: string;
}
const kind = (key: string, name: string): Kind => ({ kind: key, name });

export const MAIL_KINDS: Kind[] = [
  kind("slot_requested", "Slot asked for"),
  kind("slot_booked", "Slot confirmed"),
  kind("slot_declined", "Slot not possible"),
  kind("slot_reminder", "Slot tomorrow"),
  kind("received", "Received"),
  kind("approve", "Please approve"),
  kind("approve_reminder", "Still waiting for an answer"),
  kind("approve_again", "Reminded by the shop"),
  kind("answer_receipt", "Receipt of an answer"),
  kind("waiting", "Waiting for a part"),
  kind("day_moved", "Promised day changed"),
  kind("ready", "Ready for pickup"),
  kind("left_1", "First pickup reminder"),
  kind("left_2", "Second pickup reminder"),
  kind("left_3", "Third pickup reminder"),
  kind("left_notice", "Notice, written by staff"),
  kind("invoice_sent", "Invoice"),
  kind("payment_receipt", "Payment received"),
  kind("credit_note", "Credit note"),
  kind("refund", "Money back"),
  kind("shop_writes", "Message from the shop"),
  kind("collected", "Collected"),
  kind("link_again", "Link sent again"),
];
export const TEXT_KINDS: Kind[] = [
  kind("slot_reminder_text", "Text: slot tomorrow"),
  kind("received_text", "Text: received"),
  kind("approve_text", "Text: please approve"),
  kind("approve_reminder_text", "Text: still waiting for an answer"),
  kind("approve_again_text", "Text: reminded by the shop"),
  kind("waiting_text", "Text: waiting for a part"),
  kind("day_moved_text", "Text: promised day changed"),
  kind("ready_text", "Text: ready for pickup"),
  kind("left_1_text", "Text: first pickup reminder"),
  kind("left_2_text", "Text: second pickup reminder"),
  kind("left_3_text", "Text: third pickup reminder"),
  kind("shop_writes_text", "Text: message from the shop"),
  kind("link_again_text", "Text: link sent again"),
];
/**
 * What leads to the customer's page: a mail and its text alike. Not an invoice or a receipt, which may be about a quick job
 * that has no page, and has a way to pay of its own.
 */
const LED = ["received", "approve", "approve_reminder", "approve_again", "answer_receipt", "waiting", "day_moved", "ready", "left_1", "left_2", "left_3", "shop_writes", "link_again"];
export const LEADS: string[] = [...MAIL_KINDS, ...TEXT_KINDS].map((k) => k.kind).filter((k) => LED.includes(k.replace(/_text$/, "")));
/** `slot_booked` → `repairs-slot-booked`. */
export const templateKey = (key: string): string => `repairs-${key.replaceAll("_", "-")}`;
