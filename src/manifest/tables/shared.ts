/** Words and columns several tables share. */
import { LEAST_WARRANTY } from "../../data/warranty.ts";
import { choice, clientKey as key, createdAt, fk, id, int, opt, personVia, stampWho, text, type Column, type Tone } from "../columns.ts";

/** A screen sends its own key with a save, so the second try of a broken save finds the first one's row. */
export const clientKey: Column = { ...key, rules: { retryKey: true } };
export const warranty: Column = int("warranty_months", "Warranty (months)", { default: LEAST_WARRANTY, rules: { validation: { min: LEAST_WARRANTY, max: 120 } } });
/** What Adminium copies down and nobody types. */
export const always = (via: string, from: string) => ({ copy: { via, from, mode: "always" } });

/**
 * Whose work it is: a drop-off's by its running number, a quick job's by its own, below nothing. The same number on an
 * invoice and on a job's line, so work of two customers never stands on one invoice.
 */
export const WORK_NUMBERS = (dropOff: { via: string; from: string }): Column[] => [
  int("drop_off_no", "Running number of the drop-off", { ...opt, rules: always(dropOff.via, dropOff.from) }),
  int("job_no", "Running number of the job", { ...opt, rules: always("job_id", "number_seq") }),
  int("work_of", "Work of", { ...opt, rules: { formula: { coalesce: ["drop_off_no", { sub: [0, "job_no"] }] } } }),
];

export const DROP_OFF_STATES = { requested: "Asked for", booked: "Booked", arrived: "Here", closed: "Closed", declined: "Not possible", cancelled: "Cancelled", no_show: "Did not come" };
export const JOB_STATES = {
  received: "Received",
  checking: "Checking",
  waiting_approval: "Waiting for approval",
  waiting_parts: "Waiting for parts",
  to_do: "To do",
  in_work: "In work",
  ready: "Ready",
  collected: "Collected",
  left_behind: "Not collected",
  voided: "Void",
};
export const JOB_TONES: Record<string, Tone> = { received: "neutral", checking: "info", waiting_approval: "warn", waiting_parts: "warn", to_do: "info", in_work: "accent", ready: "pos", collected: "neutral", left_behind: "danger", voided: "neutral" };
/** The three ways a job is over. */
export const ENDED = ["collected", "left_behind", "voided"];
export const PRICE_TYPES = { rough: "Rough estimate", fixed: "Fixed price", eu_form: "EU repair form", list: "Price list" };
export const CHANNELS = { mail: "E-mail", text: "Text", both: "E-mail and text" };
export const CHANNELS_OF_ANSWER = { link: "Link", counter: "Counter", phone: "Phone", message: "Message" };
export const RELATIONS = { own: "Their own", leased: "Leased", someone_else: "Somebody else's" };
export const URGENCY = { safety: "Safety", soon: "Soon", notice: "For information" };
export const URGENCY_TONES: Record<string, Tone> = { safety: "danger", soon: "warn", notice: "neutral" };
export const PART_STATES = { new: "New", used: "Used", refurbished: "Refurbished", original: "Original", compatible: "Compatible" };

/** How the customer of a job wants to hear, on a row that a message is about. */
export const JOB_CHANNEL: Column = choice("channel", "Wants to hear by", CHANNELS, { ...opt, rules: always("job_id", "channel") });
/** A row about a job, with its own way to the customer. */
export const aboutJob = (...columns: Column[]): Column[] => [id, createdAt, fk("job_id", "jobs", "Job"), personVia("job_id"), ...columns];
export const by = text("by_name", 120, "By", { ...opt, rules: { ...stampWho, personal: false } });
