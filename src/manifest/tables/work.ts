/** What was agreed to be done, and the parts it takes. */
import { addOnLink, among, at, bool, choice, count, createdAt, date, decimal, eq, fk, id, int, money, opt, personVia, table, text, worked, type Table } from "../columns.ts";
import { LINE_MONEY, quantity, taxRate } from "./estimates.ts";
import { aboutJob, always, ENDED, JOB_STATES, PART_STATES } from "./shared.ts";

/** Counted as long as it was not dropped. */
const live = (then: unknown) => ({ if: [{ isNull: "dropped_at" }, then, 0] });
export const LINE_SOURCES = { approved: "Approved", package: "Package", within_limit: "Within the limit", warranty: "Warranty", agreed: "Agreed at the counter" };

export const JOB_LINES: Table = table(
  "job_lines",
  "Job line",
  "Job lines",
  aboutJob(
    // Made by Adminium from an approved line: staff can only make the other sources, and an approved one never.
    choice("source", "Source", LINE_SOURCES, { default: "agreed", tones: { approved: "pos", package: "neutral", within_limit: "warn", warranty: "info", agreed: "neutral" } }),
    fk("approval_line_id", "approval_lines", "Approved line", true, { unique: true }),
    fk("package_line_id", "package_lines", "Package line", true),
    // Set by the rule `parts` for a part that came in with its job, in one save.
    bool("part_due", "Part to be found", false),
    choice("type", "Type", { work: "Work", part: "Part", check: "Check", note: "Note" }, { default: "work" }),
    addOnLink("inventory_item_id", "inventory", "items", "Item in stock"),
    text("title", 200, "Title"),
    quantity,
    text("unit", 20, "Unit", opt),
    money("price", "Price", { ...opt, rules: { validation: { min: 0 } } }),
    taxRate,
    bool("with_tax", "Prices include VAT", true, { nullable: true, rules: { default: { from: { table: "settings", column: "prices_with_tax" } } } }),
    int("warranty_months", "Warranty (months)", { default: 24, rules: { validation: { min: 0, max: 120 } } }),
    choice("part_state", "New or used", PART_STATES, opt),
    int("minutes", "Minutes", { ...opt, rules: { validation: { min: 0 } } }),
    money("approved_gross", "Approved", { ...opt, rules: always("approval_line_id", "gross") }),
    ...LINE_MONEY(),
    at("dropped_at", "Not needed after all", opt),
    int("live", "Counts", { default: 1, rules: { formula: live(1) } }),
    // One invoice line at most names it, and a void invoice lets go of it.
    count("billed", "Billed", "invoice_lines", "job_line_id"),
    worked("live_gross", "Counts for the job", live({ coalesce: ["gross", 0] })),
    worked("agreed_gross", "Agreed", live({ if: [eq("source", "approved"), { coalesce: ["approved_gross", 0] }, { if: [among("source", "package", "agreed"), { coalesce: ["gross", 0] }, 0] }] })),
    worked("limit_gross", "Counts against the limit", live({ if: [eq("source", "within_limit"), { coalesce: ["gross", 0] }, 0] })),
    worked("open_gross", "Not billed yet", live({ if: [{ lte: ["billed", 0] }, { coalesce: ["gross", 0] }, 0] })),
  ),
  { keyField: "title" },
);

/** One row for each piece that may be used alone. What Inventory answers is written by Adminium. */
export const JOB_PARTS: Table = table(
  "job_parts",
  "Part of a job",
  "Parts of jobs",
  [
    id,
    createdAt,
    fk("job_line_id", "job_lines", "Job line", true, { unique: true }),
    fk("job_id", "jobs", "Job"),
    personVia("job_id"),
    choice("job_state", "State of the job", JOB_STATES, { ...opt, rules: { copy: { via: "job_id", from: "state", mode: "always", follow: true } } }),
    text("job_number", 16, "Job number", { ...opt, rules: { personal: false, copy: { via: "job_id", from: "number", mode: "always" } } }),
    text("title", 200, "Title"),
    addOnLink("inventory_item_id", "inventory", "items", "Item in stock"),
    // No default: a stock ledger reads a quantity left to one as not given, so whoever makes the row says how many.
    decimal("qty", "Quantity", 2, { rules: { validation: { min: 0 } } }),
    addOnLink("place_id", "inventory", "places", "Place"),
    addOnLink("batch_id", "inventory", "batches", "Batch"),
    choice("state", "State", { typed: "Noted", wanted: "Wanted", fitted: "Fitted", given_back: "Given back" }, { default: "typed", tones: { typed: "neutral", wanted: "warn", fitted: "pos", given_back: "neutral" } }),
    // A hold cannot be moved, so it is asked for five years; the end of the job lets go of it.
    date("hold_until", "Set aside until", { ...opt, rules: { stamp: { set: { addDays: { date: "created_at", days: 1826 } }, on: "create" } } }),
    choice("part_state", "In stock", { waiting: "Waiting", ordered: "Ordered", held: "Set aside", fulfilled: "Used", released: "Let go" }, { ...opt, tones: { waiting: "warn", ordered: "info", held: "pos", fulfilled: "neutral", released: "neutral" } }),
    decimal("part_got", "Got so far", 3, opt),
    date("part_due", "Expected on", opt),
    bool("here", "Is here", true),
    at("arrived_at", "Arrived on", { ...opt, rules: { stamp: { set: "now", on: { column: "here", values: [true] } } } }),
    int("missing", "Missing", { default: 0, rules: { formula: { if: [{ or: [{ and: [eq("state", "wanted"), among("part_state", "waiting", "ordered")] }, { and: [among("state", "typed", "wanted"), eq("here", false)] }] }, 1, 0] } } }),
    int("free", "Its job is over: to be let go", { default: 0, rules: { formula: { if: [{ and: [among("state", "typed", "wanted"), among("job_state", ...ENDED)] }, 1, 0] } } }),
    choice("old_part", "Old part", { give_back: "Give back", dispose: "Dispose of", supplier: "To the supplier" }, opt),
    money("deposit", "Deposit", { ...opt, rules: { validation: { min: 0 } } }),
  ],
  { keyField: "title" },
);
export const WORK_TABLES = [JOB_LINES, JOB_PARTS];
