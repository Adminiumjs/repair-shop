/** The shop itself: its one row of settings, its people at work, its days. */

import { EU_COUNTRIES } from "@adminiumjs/legal-kit";

import { IBAN_COUNTRIES } from "../../data/banks.ts";
import { addOnLink, at, bool, choice, count, createdAt, date, decimal, eq, fk, hhmm, id, int, longText, money, opt, personal, photo, stampNow, staffUser, sum, table, text, WEEKDAYS, words, type Table } from "../columns.ts";
import { clientKey, warranty } from "./shared.ts";

/** Each message staff may switch off, and how it starts. The receipt of an answer has no switch. */
export const SWITCHES: Record<string, { label: string; on: boolean }> = {
  slot_requested_on: { label: "Tell: slot asked for", on: true },
  slot_booked_on: { label: "Tell: slot confirmed", on: true },
  slot_declined_on: { label: "Tell: slot not possible", on: true },
  slot_reminder_on: { label: "Tell: slot tomorrow", on: false },
  received_on: { label: "Tell: item received", on: true },
  approve_on: { label: "Tell: please approve", on: true },
  approve_reminder_on: { label: "Tell: still waiting for an answer", on: false },
  waiting_on: { label: "Tell: waiting for a part", on: true },
  day_moved_on: { label: "Tell: promised day changed", on: true },
  ready_on: { label: "Tell: ready for pickup", on: true },
  left_1_on: { label: "Tell: first pickup reminder", on: false },
  left_2_on: { label: "Tell: second pickup reminder", on: false },
  left_3_on: { label: "Tell: third pickup reminder", on: false },
  invoice_sent_on: { label: "Tell: invoice", on: true },
  payment_receipt_on: { label: "Tell: payment received", on: true },
  refund_on: { label: "Tell: money back", on: true },
  shop_writes_on: { label: "Tell: what staff write to the customer", on: true },
  collected_on: { label: "Tell: collected", on: false },
  link_again_on: { label: "Tell: link sent again", on: true },
};

const positive = { rules: { validation: { min: 0 } } };

/** A condition names at most eight others, so the countries are asked in groups of groups. */
const oneOf = (list: readonly unknown[]): unknown => (list.length <= 8 ? { or: list } : oneOf(Array.from({ length: Math.ceil(list.length / 8) }, (_, i) => ({ or: list.slice(i * 8, i * 8 + 8) }))));
const GOES_BY_IBAN = oneOf(IBAN_COUNTRIES.map((c) => eq("country", c)));

/** On until the shop names its country, so no shop in the EU loses a line it owes its customers. */
const IN_THE_EU = { or: [{ isNull: "country" }, oneOf(EU_COUNTRIES.map((c) => eq("country", c)))] };

const bank = (ref: string, label: string, needs: string, where: Record<string, unknown>) => int(ref, label, { ...opt, rules: { formula: { div: [1, { if: [{ isNull: needs }, 0, { if: [where, 1, 0] }] }] } } });

export const SETTINGS: Table = table("settings", "Shop settings", "Shop settings", [
  id,
  // The same in every row, so there is never a second one, however many devices save the first at once.
  int("only", "The one row", { default: 1, unique: true, rules: { validation: { min: 1, max: 1 } } }),
  text("shop_name", 120, "Shop name", { rules: { personal: false } }),
  text("street", 160, "Street", { ...opt, rules: { personal: false } }),
  text("city", 120, "Postcode and town", { ...opt, rules: { personal: false } }),
  text("country", 2, "Country", { ...opt, rules: { personal: false } }),
  text("phone", 40, "Phone", { ...opt, rules: { personal: false } }),
  text("reply_to", 254, "E-mail", { ...opt, semantic: "email", rules: { personal: false } }),
  text("hours_text", 300, "Opening hours in words", opt),
  // Either of them makes an invoice one: a small business may have no VAT number.
  text("tax_number", 40, "Tax number", { ...opt, rules: { personal: false } }),
  text("vat_id", 40, "VAT number", { ...opt, rules: { personal: false } }),
  // Where a transfer goes: printed on the invoice and in its mail. An IBAN, or where there is none an account number with the bank's code.
  text("transfer_holder", 120, "Account holder", { ...opt, rules: { personal: false } }),
  text("transfer_iban", 34, "IBAN", { ...opt, rules: { personal: false } }),
  text("transfer_bic", 11, "BIC", { ...opt, rules: { personal: false } }),
  text("transfer_account", 20, "Account number", { ...opt, rules: { personal: false } }),
  text("transfer_bank_code", 12, "Sort code or routing number", { ...opt, rules: { personal: false } }),
  // Only the account of the country the shop is in now stands on an invoice: these are filled where that one is.
  bank("by_iban", "Paid to an IBAN", "transfer_iban", { or: [{ isNull: "country" }, GOES_BY_IBAN] }),
  bank("by_bic", "Has a BIC", "transfer_bic", { or: [{ isNull: "country" }, GOES_BY_IBAN] }),
  int("numbered", "Its country goes by account numbers", { default: 0, rules: { formula: { if: [{ or: [{ isNull: "country" }, GOES_BY_IBAN] }, 0, 1] } } }),
  bank("by_number", "Paid to an account number", "transfer_account", { or: [{ isNull: "country" }, { gt: ["numbered", 0] }] }),
  int("in_eu", "In the EU", { ...opt, rules: { formula: { div: [1, { if: [IN_THE_EU, 1, 0] }] } } }),
  // Prices and estimates
  decimal("tax_rate", "VAT rate (%)", 2, { default: 0, ...positive }),
  bool("prices_with_tax", "Prices include VAT", true),
  choice("price_type_default", "Usual kind of price", { rough: "Rough estimate", fixed: "Fixed price", eu_form: "EU repair form", list: "Price list" }, { default: "rough" }),
  int("overrun_pct", "Warn from this much over the estimate (%)", { default: 10, rules: { validation: { min: 0, max: 100 } } }),
  money("check_fee", "Check fee", { ...opt, ...positive }),
  bool("limit_offered", "Offer a spending limit at drop-off", true),
  int("answer_reminder_hours", "Remind about an open estimate after (hours)", { default: 48, rules: { validation: { min: 1, max: 720 } } }),
  // Over this much under one job a link agrees to nothing: the customer is asked to call.
  money("online_limit", "Agreed online up to", { ...opt, ...positive }),
  text("terms_url", 300, "Address of the shop's terms", { ...opt, rules: { personal: false } }),
  bool("eu_form_on", "EU repair form offered", false),
  // Invoices
  text("invoice_prefix", 12, "Invoice prefix", { ...opt, default: "RE-" }),
  text("credit_prefix", 12, "Credit note prefix", { ...opt, default: "CN-" }),
  // Invoices and credit notes are counted apart: with the same letters two papers would have one number. Whoever gives them
  // the same, on whatever page, is asked for what nobody can fill; a shop that has had them since before saves the rest.
  int("letters_same", "Invoices and credit notes begin alike", { default: 0, rules: { formula: { if: [{ or: [{ same: ["invoice_prefix", "credit_prefix"] }, { and: [{ isNull: "invoice_prefix" }, { isNull: "credit_prefix" }] }] }, 1, 0] } } }),
  text("letters_apart", 1, "Different letters for invoices and credit notes", { ...opt, rules: { personal: false, requiredWhen: { column: "letters_same", in: [1] }, changes: [{ while: { column: "letters_same", in: [9] } }] } }),
  int("invoice_first_number", "First invoice number", { default: 1, rules: { validation: { min: 1 } } }),
  int("invoice_due_days", "Invoices are due after (days)", { default: 14, rules: { validation: { min: 0, max: 90 } } }),
  bool("till_receipts_on", "Payments at the shop's own till may be noted", true),
  // Not collected
  int("collect_after_days_1", "First pickup reminder after (days)", { default: 7, rules: { validation: { min: 1, max: 365 } } }),
  int("collect_after_days_2", "Second pickup reminder after (days)", { default: 30, rules: { validation: { min: 1, max: 365 } } }),
  int("collect_after_days_3", "Third pickup reminder after (days)", { default: 60, rules: { validation: { min: 1, max: 365 } } }),
  text("storage_fee_text", 300, "Storage fee, in words", opt),
  longText("left_steps", "What the country's law asks before an item is sold"),
  // Drop-off slots
  bool("slots_online", "Customers may ask for a slot online", false),
  int("slots_a_day", "Drop-off slots a day", { default: 4, rules: { validation: { min: 0, max: 200 } } }),
  int("weeks_ahead", "Slots open this many weeks ahead", { default: 6, rules: { validation: { min: 1, max: 6 } } }),
  choice("page_look", "Look of the page for customers", { bench: "Bench", poster: "Poster", editorial: "Editorial" }, { default: "bench" }),
  // Messages: nothing goes between these times but what somebody is waiting for.
  hhmm("quiet_from", "Messages wait from", true),
  hhmm("quiet_to", "Messages go again from", true),
  bool("clock_on", "Working time is measured", true),
  bool("split_by_technician", "Figures by technician", false),
  ...Object.entries(SWITCHES).map(([ref, { label, on }]) => bool(ref, label, on)),
]);

export const STAFF: Table = table(
  "staff",
  "Team member",
  "Team",
  [
    id,
    createdAt,
    staffUser("user_id", "Sign-in", { ...opt, unique: true }),
    text("name", 120, "Name", { rules: { personal: false } }),
    text("colour", 20, "Colour", opt),
    text("role_note", 120, "What they do", opt),
    bool("active", "Works here", true),
    bool("at_counter", "Works at the counter", false),
    money("phone_answer_limit", "May note an answer by phone up to", { ...opt, ...positive }),
  ],
  { keyField: "name" },
);

/** Somebody signed in says which of the team they are. It ties nothing by itself: whoever may write the team confirms it. */
export const SIGN_IN_WISHES: Table = table(
  "sign_in_wishes",
  "Sign-in request",
  "Sign-in requests",
  [
    id,
    createdAt,
    staffUser("user_id", "Who", { ...opt, unique: true, rules: { stamp: { set: "user-id", on: "create", strict: true } } }),
    text("user_name", 120, "Signed in as", { ...opt, rules: { personal: false, stamp: { set: "user-name", on: "create", strict: true } } }),
    // Sent by the page they sign in to, since a name is easily changed. Whoever may see the accounts is shown the account's own.
    text("user_mail", 254, "Signs in with", { ...opt, rules: { personal: false } }),
    fk("staff_id", "staff", "Says they are"),
  ],
  { belongs: [{ column: "user_id", identity: true }] },
);

export const CLOSURES: Table = table(
  "closures",
  "Closed day",
  "Closed days",
  [id, createdAt, date("from_on", "From"), date("to_on", "Until", { rules: { notBefore: { column: "from_on" } } }), text("reason", 160, "Reason", opt), bool("active", "Active", true)],
  { keyField: "reason" },
);

/** Seven rows, one a weekday: when the counter is open, and which days have drop-off slots. */
export const OPENING_HOURS: Table = table("opening_hours", "Opening hours", "Opening hours", [id, choice("weekday", "Weekday", WEEKDAYS, { unique: true }), bool("open", "Open", true), hhmm("opens", "Opens", true), hhmm("closes", "Closes", true)]);

// ── kinds of item: rows, never code ──────────────────────────────────────────
export const KINDS: Table = table(
  "kinds",
  "Kind of item",
  "Kinds of item",
  [
    id,
    createdAt,
    text("key", 40, "Key", { unique: true }),
    words("name", "Name"),
    words("item_word", "One item is called"),
    words("plural", "Several are called"),
    // What the page for customers calls it, where the bench's word says too little to a stranger.
    words("page_word", "On the page for customers", true),
    text("icon", 40, "Icon", { default: "wrench" }),
    bool("active", "In use", true),
    int("position", "Position", { default: 0 }),
    bool("has_check_step", "Has a checking step", true),
    bool("has_approval_step", "Has an approval step", true),
    bool("has_parts_step", "Has a waiting-for-parts step", true),
    bool("keeps_items", "Items are kept with their customer", true),
    bool("code_possible", "An unlock code is possible", false),
    bool("clock_on", "Working time is measured", true),
    bool("asks_reach", "Ask where to reach the customer meanwhile", false),
    int("field_limit", "Most fields", { default: 12, rules: { validation: { min: 0, max: 12 } } }),
    sum("fields_used", "Fields in use", "kind_fields", "kind_id", "counts", { cap: true, balance: { column: "fields_left", of: "field_limit" } }, "int"),
    int("fields_left", "Fields left", opt),
  ],
  { keyField: "key" },
);

export const KIND_FIELDS: Table = table(
  "kind_fields",
  "Field of a kind",
  "Fields of kinds",
  [
    id,
    createdAt,
    fk("kind_id", "kinds", "Kind"),
    text("key", 40, "Key"),
    words("label", "Label"),
    choice("type", "Type", { text: "Text", number: "Number", date: "Date", choice: "Choice", yes_no: "Yes or no" }, { default: "text" }),
    words("choices", "Choices", true),
    choice("on", "Belongs to", { item: "The item", job: "The job" }, { default: "item" }),
    int("position", "Position", { default: 0 }),
    bool("active", "Active", true),
    // A hidden field takes no place among those a kind may have.
    int("counts", "Counts", { default: 1, rules: { formula: { if: [eq("active", true), 1, 0] } } }),
  ],
  { keyField: "key", unique: [["kind_id", "key"]] },
);

export const KIND_QUESTIONS: Table = table(
  "kind_questions",
  "Drop-off question",
  "Drop-off questions",
  [
    id,
    createdAt,
    fk("kind_id", "kinds", "Kind"),
    text("key", 40, "Key"),
    words("text", "Question"),
    choice("answer", "Answered with", { yes_no: "Yes or no", text: "Words", choice: "A choice" }, { default: "yes_no" }),
    words("choices", "Choices", true),
    text("warn_on", 120, "Warn on this answer", opt),
    words("warning", "Warning", true),
    bool("online", "Also on the slot page", false),
    int("position", "Position", { default: 0 }),
    bool("active", "Active", true),
  ],
  { keyField: "key", unique: [["kind_id", "key"]] },
);

export const CHECKLISTS: Table = table(
  "checklists",
  "Checklist",
  "Checklists",
  [id, createdAt, fk("kind_id", "kinds", "Kind"), text("key", 40, "Key"), words("name", "Name"), choice("when", "When", { before: "Before the work", after: "After the work" }, { default: "before" }), bool("active", "Active", true)],
  { keyField: "key", unique: [["kind_id", "key"]] },
);

export const CHECKLIST_ITEMS: Table = table(
  "checklist_items",
  "Check",
  "Checks",
  [
    id,
    createdAt,
    fk("checklist_id", "checklists", "Checklist"),
    text("key", 40, "Key"),
    words("text", "What is checked"),
    bool("safety", "Safety", false),
    bool("needs_value", "Asks for a measured value", false),
    bool("needs_photo", "Asks for a photo", false),
    int("position", "Position", { default: 0 }),
    bool("active", "Active", true),
  ],
  { keyField: "key", unique: [["checklist_id", "key"]] },
);

export const PACKAGES: Table = table(
  "packages",
  "Package",
  "Packages",
  [
    id,
    createdAt,
    fk("kind_id", "kinds", "Kind"),
    text("key", 40, "Key"),
    words("name", "Name"),
    // Empty until the shop types its own.
    money("price", "Price", { ...opt, ...positive }),
    bool("price_from", "Price from", false),
    int("minutes", "Minutes", { default: 30, rules: { validation: { min: 0 } } }),
    warranty,
    bool("quick", "Quick job", false),
    int("position", "Position", { default: 0 }),
    bool("active", "Active", true),
  ],
  { keyField: "key", unique: [["kind_id", "key"]] },
);

export const PACKAGE_LINES: Table = table("package_lines", "Package line", "Package lines", [
  id,
  createdAt,
  fk("package_id", "packages", "Package"),
  choice("type", "Type", { work: "Work", part: "Part" }, { default: "work" }),
  words("title", "Title"),
  addOnLink("inventory_item_id", "inventory", "items", "Item in stock"),
  decimal("quantity", "Quantity", 2, { default: 1, ...positive }),
  int("minutes", "Minutes", { ...opt, ...positive }),
  money("price", "Price", { ...opt, ...positive }),
  int("position", "Position", { default: 0 }),
]);

// ── people and their items ───────────────────────────────────────────────────
export const PEOPLE_TABLE: Table = table(
  "people",
  "Customer",
  "Customers",
  [
    id,
    createdAt,
    clientKey,
    // Not masked: a technician has no access to this table at all. An erasure clears it like the rest.
    text("name", 160, "Name", { semantic: "name", rules: { personal: false } }),
    text("company", 160, "Company", opt),
    text("email", 254, "E-mail", { ...opt, semantic: "email", rules: personal }),
    text("phone", 40, "Phone", { ...opt, rules: personal }),
    text("street", 160, "Street", { ...opt, rules: personal }),
    text("city", 120, "Town", { ...opt, rules: personal }),
    text("zip", 20, "Postcode", { ...opt, rules: personal }),
    // Empty: the shop's own.
    text("country", 2, "Country", { ...opt, rules: { personal: false } }),
    text("language", 16, "Language", opt),
    bool("business", "Business customer", false),
    text("tax_id", 40, "VAT number", { ...opt, rules: { personal: false } }),
    choice("channel", "Wants to hear by", { mail: "E-mail", text: "Text", both: "E-mail and text" }, { default: "mail" }),
    bool("text_ok", "Said yes to texts about a repair", false),
    at("text_ok_at", "Said yes to texts on", { ...opt, rules: stampNow("text_ok", [true]) }),
    longText("note", "Note", { rules: personal }),
  ],
  { keyField: "name" },
);
export const ITEMS: Table = table(
  "items",
  "Item",
  "Items",
  [
    id,
    createdAt,
    clientKey,
    fk("person_id", "people", "Customer"),
    fk("kind_id", "kinds", "Kind"),
    text("make", 80, "Make", opt),
    text("model", 120, "Model", opt),
    text("colour", 40, "Colour", opt),
    text("identifier", 60, "Plate, frame, IMEI or serial number", { ...opt, rules: personal }),
    text("identifier2", 60, "Vehicle identification number", { ...opt, rules: personal }),
    text("public_name", 120, "What the customer's page calls it"),
    date("next_check_on", "Next check due", opt),
    photo("photo", "Photo"),
    bool("archived", "No longer in use", false),
    count("jobs_count", "Repairs", "jobs", "item_id"),
  ],
  { keyField: "public_name" },
);

export const SHOP_TABLES: Table[] = [SETTINGS, STAFF, SIGN_IN_WISHES, CLOSURES, OPENING_HOURS, KINDS, KIND_FIELDS, KIND_QUESTIONS, CHECKLISTS, CHECKLIST_ITEMS, PACKAGES, PACKAGE_LINES, PEOPLE_TABLE, ITEMS];
