/** What was agreed to be done, and the parts it takes. */
import { PARTS_STOCK } from "../add-ons.ts";
import { addOnLink, among, at, bool, choice, count, createdAt, date, decimal, eq, fk, flag, id, int, money, opt, personVia, stampNow, table, text, worked, type Table } from "../columns.ts";
import { LINE_MONEY, quantity, taxRate } from "./estimates.ts";
import { aboutJob, always, ENDED, JOB_STATES, PART_STATES, warranty, WORK_NUMBERS } from "./shared.ts";

/** Counted as long as it was not dropped, and its part is not one nobody needs after all. */
const live = (then: unknown) => ({ if: [{ and: [{ isNull: "dropped_at" }, { lte: ["part_off", 0] }] }, then, 0] });
/** Under warranty the shop pays, whatever price stands on the line. */
const billable = { if: [eq("source", "warranty"), 0, { coalesce: ["gross", 0] }] };
export const LINE_SOURCES = { approved: "Approved", package: "Package", within_limit: "Within the limit", warranty: "Warranty", agreed: "Agreed at the counter" };

export const JOB_LINES: Table = table(
  "job_lines",
  "Job line",
  "Job lines",
  aboutJob(
    // Made by Adminium from an approved line: staff can only make the other sources, and an approved one never.
    // Whoever writes one says which it is: left out, it would count as agreed.
    choice("source", "Source", LINE_SOURCES, { tones: { approved: "pos", package: "neutral", within_limit: "warn", warranty: "info", agreed: "neutral" } }),
    fk("approval_line_id", "approval_lines", "Approved line", true, { unique: true }),
    fk("package_line_id", "package_lines", "Package line", true),
    // Asked as it is written: what was agreed by word belongs to the drop-off, and a price given then is not raised by a second line.
    int("job_by_word", "The job takes work agreed by word", { ...opt, rules: always("job_id", "by_word") }),
    flag("may_be_written", "May be written", { or: [{ and: [{ neq: ["source", "agreed"] }, { neq: ["source", "package"] }] }, { gt: ["job_by_word", 0] }] }),
    // Set by the rule `parts` for a part that came in with its job, in one save.
    choice("type", "Type", { work: "Work", part: "Part", check: "Check", note: "Note" }, { default: "work" }),
    addOnLink("inventory_item_id", "inventory", "items", "Item in stock"),
    text("title", 200, "Title"),
    quantity,
    text("unit", 20, "Unit", opt),
    money("price", "Price", { ...opt, rules: { validation: { min: 0 }, requiredWhen: { column: "source", in: ["within_limit"] } } }),
    taxRate,
    bool("with_tax", "Prices include VAT", true, { nullable: true, rules: { default: { from: { table: "settings", column: "prices_with_tax" } } } }),
    // Of work and of parts. A check or a note is nothing that could be put right, so it counts for none.
    warranty,
    flag("warranted", "Under warranty from the pickup", { and: [eq("live", 1), among("type", "work", "part")] }),
    // A line is work somebody agreed to, so its months may grow and never shrink, whoever writes: counted from the day
    // it was written they make a day, and that day moves later only (`states.ts`).
    // One that comes from an answered estimate stays as it was answered: what it is, what it costs, and that it is there.
    choice("state", "State", { written: "Written", approved: "Approved", dropped: "Not needed after all" }, { default: "written" }),
    int("warranty_days", "Warranty (days)", { default: 0, rules: { formula: { ceil: { mul: [{ coalesce: ["warranty_months", 0] }, 30.4375] } } } }),
    date("promised_until", "Warranty at least until", { ...opt, rules: { stamp: { set: { addDays: { date: "created_at", days: "warranty_days" } }, on: { columns: ["warranty_days"] }, strict: true } } }),
    choice("part_state", "New or used", PART_STATES, opt),
    int("minutes", "Minutes", { ...opt, rules: { validation: { min: 0 } } }),
    money("approved_gross", "Approved", { ...opt, rules: always("approval_line_id", "gross") }),
    ...LINE_MONEY(),
    at("dropped_at", "Not needed since", { ...opt, rules: stampNow("state", ["dropped"]) }),
    count("part_off", "Its part is not needed", "job_parts", "job_line_id", { where: { column: "not_needed", eq: 1 } }),
    int("live", "Counts", { default: 1, rules: { formula: live(1) } }),
    // Whose work it is, as an invoice names it.
    ...WORK_NUMBERS({ via: "job_id", from: "drop_off_no" }),
    // One invoice line at most names it, and a void invoice lets go of it.
    count("billed", "Billed", "invoice_lines", "job_line_id"),
    worked("live_gross", "Counts for the job", live(billable)),
    worked("agreed_gross", "Agreed", live({ if: [eq("source", "approved"), { coalesce: ["approved_gross", 0] }, { if: [among("source", "package", "agreed"), { coalesce: ["gross", 0] }, 0] }] })),
    worked("limit_gross", "Counts against the limit", live({ if: [eq("source", "within_limit"), { coalesce: ["gross", 0] }, 0] })),
    worked("open_gross", "Not billed yet", live({ if: [{ lte: ["billed", 0] }, billable, 0] })),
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
    choice("part_state", "In stock", { waiting: "Waiting", ordered: "Ordered", held: "Set aside", fulfilled: "Used", released: "No longer reserved" }, { ...opt, tones: { waiting: "warn", ordered: "info", held: "pos", fulfilled: "neutral", released: "neutral" } }),
    decimal("part_got", "Got so far", 3, opt),
    date("part_due", "Expected on, says the stock", opt),
    int("part_receipt", "Asked under", opt),
    // Set as the stock is asked, and never by itself: a part somebody typed as here, or one from before the stock was connected, is not taken from it.
    bool("from_stock", "From the stock", null, opt),
    at("set_aside_at", "Set aside on", { ...opt, rules: stampNow("part_state", ["held"]) }),
    text("supplier", 160, "Supplier", { ...opt, rules: { personal: false } }),
    date("expected_on", "Expected on", opt),
    // Empty until somebody has looked: nobody says that it is here, and nothing waits for it.
    bool("here", "Is here", null, opt),
    at("arrived_at", "Arrived on", { ...opt, rules: { stamp: { set: "now", on: { column: "here", values: [true] } } } }),
    at("fitted_at", "Fitted on", { ...opt, rules: stampNow("state", ["fitted"]) }),
    // What a person says of it goes before what the stock says: a part in their hand is here.
    int("missing", "Missing", { default: 0, rules: { formula: { if: [{ and: [among("state", "typed", "wanted"), { or: [eq("here", false), { and: [{ isNull: "here" }, eq("state", "wanted"), among("part_state", "waiting", "ordered", "released")] }] }] }, 1, 0] } } }),
    // An item of the stock nobody has said anything of yet: the rule `ask` asks for it.
    flag("ask", "To be asked for", { and: [eq("state", "typed"), { gt: ["inventory_item_id", 0] }, { isNull: "here" }, ...ENDED.map((s) => ({ neq: ["job_state", s] }))] }),
    int("free", "Its job is over: to be let go", { default: 0, rules: { formula: { if: [{ and: [among("state", "typed", "wanted"), among("job_state", ...ENDED)] }, 1, 0] } } }),
    // Set by the rule `free` as the job is over: such a part keeps its line. One given back by hand takes its line off the job.
    bool("let_go", "Let go as its job was over", false),
    flag("not_needed", "Not needed after all", { and: [eq("state", "given_back"), { neq: ["let_go", true] }] }),
    flag("may_go", "May be given back", { or: [eq("let_go", true), { and: ENDED.map((s) => ({ neq: ["job_state", s] })) }] }),
    choice("old_part", "Old part", { give_back: "Give back", dispose: "Dispose of", supplier: "To the supplier" }, opt),
    money("deposit", "Deposit", { ...opt, rules: { validation: { min: 0 } } }),
  ],
  {
    keyField: "title",
    // Set aside as it is asked for, waited for where it is missing, taken as it is fitted. Inventory says what became of it.
    postings: [
      {
        id: "part",
        needs: PARTS_STOCK,
        only: { column: "from_stock", eq: true },
        into: { addOn: "inventory", ledger: "stock", action: "hold-item" },
        reserve: { on: { to: ["wanted"] } },
        post: { on: { to: ["fitted"] } },
        reverse: { on: { to: ["given_back", "typed"] } },
        map: { item: "inventory_item_id", quantity: "qty", place: "place_id", batch: "batch_id", for: "job_number", wait: { value: true } },
        heldUntil: "hold_until",
        hears: { part_state: "state", part_got: "got", part_due: "expected_on" },
        receipt: "part_receipt",
      },
    ],
  },
);
export const WORK_TABLES = [JOB_LINES, JOB_PARTS];
