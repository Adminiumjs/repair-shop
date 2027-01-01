/** The estimate in versions, and what the customer said to it. */
import { addOnLink, at, bool, choice, copied, count, createdAt, date, decimal, eq, fk, flag, id, int, money, opt, personal, personVia, photos, setting, signature, staffUser, stampNow, sum, table, text, worked, type Column, type Table } from "../columns.ts";
import { aboutJob, always, CHANNELS_OF_ANSWER, clientKey, JOB_CHANNEL, PART_STATES, PRICE_TYPES, URGENCY, URGENCY_TONES, warranty } from "./shared.ts";

const pct = (rate: string) => ({ div: [{ coalesce: [rate, 0] }, 100] });
/**
 * A line's money, by whether its price includes VAT. Rounded a line at a time, so the lines a customer picks always add up to
 * the total they see.
 */
export const LINE_MONEY = (sign?: Record<string, unknown>): Column[] => {
  const amount = { mul: ["quantity", { coalesce: ["price", 0] }] };
  const net = { if: [eq("with_tax", true), { div: ["amount", { add: [1, pct("tax_rate")] }] }, "amount"] };
  return [
    worked("amount", "Amount", sign === undefined ? amount : { if: [sign, { sub: [0, amount] }, amount] }),
    worked("net", "Net", { round: [net, 2] }),
    worked("tax", "VAT", { if: [eq("with_tax", true), { sub: ["amount", "net"] }, { round: [{ mul: ["amount", pct("tax_rate")] }, 2] }] }),
    worked("gross", "With VAT", { add: ["net", "tax"] }),
    worked("net_price", "Price of one without VAT", { round: [{ div: ["net", "quantity"] }, 2] }),
  ];
};
export const quantity = decimal("quantity", "Quantity", 2, { default: 1, rules: { validation: { min: 0 } } });
export const taxRate = decimal("tax_rate", "VAT rate (%)", 2, { ...opt, rules: { default: { from: setting("tax_rate") } } });

export const ESTIMATES: Table = table(
  "estimates",
  "Estimate",
  "Estimates",
  aboutJob(
    clientKey,
    // Whose draft it is: from the bench, a line is taken out of an own one only.
    staffUser("begun_by", "Begun by", { ...opt, rules: { stamp: { set: "user-id", on: "create", strict: true } } }),
    int("version", "Version", { ...opt, rules: { sequence: { gapless: true, start: 1, scope: "job_id", sample: true } } }),
    // The same number, never empty: the customer's page names the version it shows.
    int("version_no", "Version shown", { default: 0, rules: { formula: { coalesce: ["version", 0] } } }),
    choice("kind", "Kind", { first: "First estimate", extra: "Extra work" }, { default: "first" }),
    fk("replaces_id", "estimates", "Replaces", true),
    choice("price_type", "Kind of price", PRICE_TYPES, { ...opt, rules: copied("job_id", "price_type") }),
    choice("state", "State", { draft: "Draft", sent: "Sent", answered: "Answered", superseded: "Replaced", taken_back: "Taken back", expired: "Ran out" }, { default: "draft", tones: { draft: "neutral", sent: "warn", answered: "pos", superseded: "neutral", taken_back: "neutral", expired: "danger" } }),
    text("intro", 1000, "Words above the lines", opt),
    money("max_price", "Most it can cost", { ...opt, rules: { validation: { min: 0 }, requiredWhen: { column: "price_type", in: ["eu_form"] } } }),
    int("days", "Takes this many days", { ...opt, rules: { validation: { min: 0, max: 365 } } }),
    bool("loan_item", "An item on loan meanwhile", false),
    money("loan_cost", "Cost of the item on loan", { ...opt, rules: { validation: { min: 0 } } }),
    text("extras_text", 1000, "Other services", opt),
    text("info_text", 1000, "More information", opt),
    // What saying no to all of it costs: the fee agreed at the drop-off and no other. Declining extra work costs nothing.
    money("fee_agreed", "Check fee agreed", { ...opt, rules: always("job_id", "check_fee_agreed") }),
    money("check_fee", "Check fee", { ...opt, rules: { formula: { div: ["fee_agreed", { if: [{ and: [eq("kind", "first"), { gt: [{ coalesce: ["fee_agreed", 0] }, 0] }] }, 1, 0] }] } } }),
    // Three weeks, thirty days for the EU form, from the day it was begun; whoever sends it may set it anew.
    date("valid_until", "Valid until", { ...opt, rules: { stamp: { set: { addDays: { date: "created_at", days: "price_type", map: { rough: 21, fixed: 21, list: 21, eu_form: 30 } } }, on: "create" } } }),
    // Read from the settings once, and copied down to every line, answer, job line and invoice line. Never read a second time.
    bool("with_tax", "Prices include VAT", true, { nullable: true, rules: { default: { from: setting("prices_with_tax") } } }),
    bool("is_warranty", "At no charge, under warranty", false),
    count("lines_count", "Lines", "estimate_lines", "estimate_id"),
    // Written on the bench by somebody who sees no prices, or from a package the shop has not priced: the counter fills it in first.
    count("unpriced", "Lines without a price", "estimate_lines", "estimate_id", { where: { column: "no_price", eq: 1 } }),
    // A part is goods sold: in the EU its buyer is shown the notice on the legal guarantee before saying yes.
    count("parts_count", "Parts", "estimate_lines", "estimate_id", { where: { column: "type", eq: "part" } }),
    int("has_parts", "Has parts", { ...opt, rules: { formula: { div: [1, { if: [{ gt: ["parts_count", 0] }, 1, 0] }] } } }),
    sum("net", "Net", "estimate_lines", "estimate_id", "net"),
    sum("tax", "VAT", "estimate_lines", "estimate_id", "tax"),
    sum("total", "Total", "estimate_lines", "estimate_id", "gross"),
    int("may_be_sent", "May be sent", { default: 0, rules: { formula: { if: [{ and: [{ lte: ["unpriced", 0] }, { or: [{ gt: ["total", 0] }, eq("is_warranty", true)] }] }, 1, 0] } } }),
    JOB_CHANNEL,
    at("sent_at", "Sent on", { ...opt, rules: stampNow("state", ["sent"]) }),
    at("remind_at", "Remind on", { ...opt, rules: { stamp: { set: { addMinutes: { hours: setting("answer_reminder_hours") } }, on: { column: "state", values: ["sent"] } } } }),
    // Asked for by a press of the shop: the reminder goes now, beside the one that goes by itself.
    at("remind_again_at", "Reminded by the shop on", opt),
    at("answered_at", "Answered on", { ...opt, rules: stampNow("state", ["answered"]) }),
    // An EU form is an offer that stays beside a newer one; of all others one is out at a time (`estimates_out` on the job).
    flag("is_out", "Waits for an answer", { and: [eq("state", "sent"), { neq: ["price_type", "eu_form"] }] }),
    text("seal", 64, "Fingerprint of what was sent", {
      ...opt,
      rules: {
        stamp: {
          set: {
            hashOf: {
              columns: ["job_id", "version_no", "kind", "price_type", "intro", "max_price", "days", "loan_item", "loan_cost", "extras_text", "info_text", "check_fee", "valid_until", "with_tax", "net", "tax", "total"],
              children: [{ table: "estimate_lines", via: "estimate_id", columns: ["position", "type", "title", "note", "quantity", "unit", "price", "tax_rate", "net", "tax", "gross", "part_state", "warranty_months", "urgency"], orderBy: "position" }],
            },
          },
          on: { column: "state", values: ["sent"] },
        },
      },
    }),
  ),
  { keep: { law: "contract" }, belongs: [{ column: "begun_by", identity: true }] },
);

export const ESTIMATE_LINES: Table = table(
  "estimate_lines",
  "Estimate line",
  "Estimate lines",
  [
    id,
    createdAt,
    fk("estimate_id", "estimates", "Estimate"),
    { ...fk("job_id", "jobs", "Job", true), rules: always("estimate_id", "job_id") },
    personVia("estimate_id"),
    int("position", "Position", { default: 0 }),
    choice("type", "Type", { work: "Work", part: "Part", check: "Check", note: "Note" }, { default: "work" }),
    // A package with no price of its own yet is on no estimate.
    fk("package_id", "packages", "Package", true, { rules: { linkable: { where: [{ column: "price", isNull: false }] } } }),
    text("title", 200, "Title"),
    text("note", 1000, "Note", opt),
    quantity,
    text("unit", 20, "Unit", opt),
    // Left out, it is the package's own price: a technician who is shown no prices still puts a priced package on a draft.
    money("price", "Price", { ...opt, rules: { validation: { min: 0 }, ...copied("package_id", "price") } }),
    flag("no_price", "No price yet", { and: [{ isNull: "price" }, { neq: ["type", "note"] }] }),
    taxRate,
    bool("with_tax", "Prices include VAT", true, { nullable: true, rules: always("estimate_id", "with_tax") }),
    ...LINE_MONEY(),
    int("minutes", "Minutes", { ...opt, rules: { validation: { min: 0 } } }),
    addOnLink("inventory_item_id", "inventory", "items", "Item in stock"),
    choice("part_state", "New or used", PART_STATES, { ...opt, rules: { requiredWhen: { column: "type", in: ["part"] } } }),
    warranty,
    choice("urgency", "Urgency", URGENCY, { ...opt, tones: URGENCY_TONES }),
    photos("photos", "Photos the customer sees", 6),
  ],
  { keyField: "title", keep: { law: "contract" }, belongs: [{ via: "estimate_id" }] },
);

/**
 * What the customer answered, or asked, on their own page or as staff noted it. Adminium alone writes it, with the answer and
 * in one save: its columns are Adminium's, and no role, rule or key makes such a row.
 */
export const APPROVALS: Table = table(
  "approvals",
  "Answer",
  "Answers",
  aboutJob(
    fk("estimate_id", "estimates", "Estimate", true),
    choice("kind", "Kind", { answered: "Answered", call: "Please call me", question: "Question" }, { default: "answered", tones: { answered: "pos", call: "warn", question: "warn" } }),
    choice("channel", "Through", CHANNELS_OF_ANSWER, { default: "link" }),
    at("said_at", "Said on", {}),
    int("version", "Version", opt),
    text("seal", 64, "Fingerprint of what was answered", opt),
    money("net", "Approved, net", opt),
    money("tax", "Approved, VAT", opt),
    money("gross", "Approved", opt),
    text("currency", 3, "Currency", opt),
    int("lines_yes", "Lines approved", opt),
    int("lines_no", "Lines declined", opt),
    text("button", 120, "Words on the button", opt),
    text("language", 16, "Language", opt),
    text("question", 500, "Question", { ...opt, rules: personal }),
    text("sent_to", 120, "Link sent to", { ...opt, rules: personal }),
    at("copied_at", "Link copied before, on", opt),
    staffUser("copied_by", "Link copied before, by", opt),
    staffUser("noted_by", "Noted by", opt),
    text("name", 160, "Name", { ...opt, rules: personal }),
    text("once", 64, "Key of the press", { unique: true, rules: { personal: false } }),
  ),
  { keep: { law: "contract" } },
);

export const APPROVAL_LINES: Table = table(
  "approval_lines",
  "Answered line",
  "Answered lines",
  [
    id,
    createdAt,
    fk("approval_id", "approvals", "Answer"),
    fk("estimate_line_id", "estimate_lines", "Estimate line"),
    { ...fk("job_id", "jobs", "Job", true), rules: always("approval_id", "job_id") },
    personVia("approval_id"),
    bool("chosen", "Approved", false),
    // The row Adminium makes on the job says where it came from: this is the only place that says "approved".
    choice("line_source", "Source", { approved: "Approved" }, { default: "approved" }),
    text("title", 200, "Title"),
    money("net", "Net", opt),
    money("tax", "VAT", opt),
    money("gross", "With VAT", opt),
  ],
  { keyField: "title", unique: [["approval_id", "estimate_line_id"]], keep: { law: "contract" } },
);

/**
 * What staff write down of a talk: beside an answer they noted the signature, the customer's own words and which of the team
 * it was; and by itself a question, or a wish to be called. Only added to, never changed.
 */
export const SPOKEN: Table = table(
  "spoken",
  "Note of a talk",
  "Notes of talks",
  aboutJob(
    clientKey,
    choice("kind", "Kind", { answer: "An answer", call: "Please call me", question: "Question" }, { tones: { answer: "pos", call: "warn", question: "warn" } }),
    // Beside an answer that is there, and one note to each.
    fk("estimate_id", "estimates", "Estimate", true, { unique: true, rules: { linkable: { where: [{ column: "state", eq: "answered" }] } } }),
    choice("channel", "Through", { counter: "Counter", phone: "Phone", message: "Message" }, { default: "counter" }),
    text("name", 160, "Name", { ...opt, rules: personal }),
    text("words", 500, "In their words", { ...opt, rules: { ...personal, requiredWhen: { column: "kind", in: ["question"] } } }),
    signature(),
    at("said_at", "Said on", { ...opt, rules: { stamp: { set: "now", on: "create" } } }),
    fk("noted_by_staff", "staff", "Who are you?", true),
    staffUser("noted_by", "Noted by", { ...opt, rules: { stamp: { set: "user-id", on: "create" } } }),
  ),
  { keep: { law: "contract" } },
);
export const ESTIMATE_TABLES = [ESTIMATES, ESTIMATE_LINES, APPROVALS, APPROVAL_LINES, SPOKEN];
