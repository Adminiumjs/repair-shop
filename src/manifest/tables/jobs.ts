/** The drop-off, the job, and everything written about it at the counter and on the bench. */
import {
  among, at, bool, choice, copied, count, createdAt, date, decimal, eq, fk, flag, followed, heard, id, int, KEPT_FOR_CONTRACT, longText, money, opt, personal, personalFlag, personVia, photo, photos, setting, signature, staffUser, stampNow, stampWho,
  sum, table, text, worked, zero, type Table,
} from "../columns.ts";
import { aboutJob, always, by, CHANNELS, clientKey, DROP_OFF_STATES, ENDED, JOB_CHANNEL, JOB_STATES, JOB_TONES, PRICE_TYPES, RELATIONS, URGENCY, URGENCY_TONES } from "./shared.ts";

export const DROP_OFFS: Table = table(
  "drop_offs",
  "Drop-off",
  "Drop-offs",
  [
    id,
    createdAt,
    clientKey,
    int("number_seq", "Running number", { ...opt, rules: { sequence: { gapless: true, start: 1001, sample: true } } }),
    text("number", 16, "Number", { ...opt, unique: true, rules: { personal: false, format: { from: "number_seq", prefix: "D-", pad: 4 } } }),
    choice("source", "Came in through", { counter: "Counter", phone: "Phone", online: "Slot page" }, { default: "counter" }),
    choice("state", "State", DROP_OFF_STATES, { default: "requested", tones: { requested: "warn", booked: "info", arrived: "accent", closed: "neutral", declined: "neutral", cancelled: "neutral", no_show: "danger" } }),
    text("reason", 300, "Reason", opt),
    fk("person_id", "people", "Customer", true),
    // The opening of the booked day: a slot is a day, never an hour.
    at("slot_at", "Booked day", opt),
    at("slot_remind_at", "Reminder of the slot", { ...opt, rules: { stamp: { set: { moment: { column: "slot_at", time: "09:00", minus: { days: 1 } } }, on: { columns: ["slot_at"] } } } }),
    // Typed by a stranger; empty once the item is here and its customer is linked. The lengths are said twice: not every
    // database holds a text to its width.
    text("new_name", 160, "Name, as typed", { ...opt, rules: { ...personal, validation: { maxLength: 160 } } }),
    text("new_email", 254, "E-mail, as typed", { ...opt, semantic: "email", rules: { ...personal, requiredWhen: { column: "needs_mail", in: [1] }, validation: { maxLength: 254, format: "email" } } }),
    text("new_phone", 40, "Phone, as typed", { ...opt, rules: { ...personal, validation: { maxLength: 40 } } }),
    // A request from the page without a phone number: then it needs a mail address, or nobody could answer it.
    personalFlag("needs_mail", "Only a mail address reaches them", { and: [{ eq: ["source", "online"] }, { eq: ["state", "requested"] }, { isNull: "new_phone" }] }),
    fk("kind_id", "kinds", "Kind", true),
    text("item_words", 160, "Item, in the customer's words", { ...opt, rules: { ...personal, validation: { maxLength: 160 } } }),
    text("fault_words", 1000, "Fault, in the customer's words", { ...opt, rules: { ...personal, validation: { maxLength: 1000 } } }),
    { ...photos("photos", "Photos", 4), rules: { ...personal, file: { accept: ["jpeg", "png"], maxBytes: 10_485_760, maxCount: 4, upload: { kinds: ["jpg", "png"], maxBytes: 10_485_760, maxCount: 4 } } } },
    text("reach_phone", 40, "Reach them meanwhile by phone", { ...opt, rules: personal }),
    text("reach_email", 254, "Reach them meanwhile by e-mail", { ...opt, semantic: "email", rules: personal }),
    choice("relation", "Whose item is it", RELATIONS, { default: "own" }),
    text("owner_name", 160, "Owner, when it is somebody else's", { ...opt, rules: personal }),
    text("terms_version", 40, "Terms shown", { ...opt, rules: { legalVersion: true } }),
    at("slip_printed_at", "Slip printed", opt),
    bool("intake_done", "Intake finished", false),
    at("intake_done_at", "Intake finished on", { ...opt, rules: stampNow("intake_done", [true]) }),
    choice("channel", "Wants to hear by", CHANNELS, { default: "mail" }),
    text("language", 16, "Language", opt),
    text("taken_in_by", 120, "Taken in by", { ...opt, rules: { ...stampWho, personal: false } }),
    int("has_person", "Customer linked", { default: 0, rules: { formula: { if: [{ isNull: "person_id" }, 0, 1] } } }),
    flag("may_start", "May be made", { or: [{ neq: ["state", "arrived"] }, { gt: ["has_person", 0] }] }),
    count("jobs_count", "Jobs", "jobs", "drop_off_id"),
    count("open_jobs", "Jobs not over", "jobs", "drop_off_id", { where: { column: "ended", eq: 0 } }),
    sum("jobs_over_fixed", "Jobs over a price that may not rise", "jobs", "drop_off_id", "over_fixed", {}, "int"),
    heard("all_over", "Every job is over", { and: [eq("state", "arrived"), { gte: ["jobs_count", 1] }, { lte: ["open_jobs", 0] }] }),
    // Of its sent invoices alone: a void one counts for nothing.
    ...(["total", "credited", "paid", "refunded", "balance", "to_give_back"] as const).map((column) =>
      sum(column === "total" ? "billed" : column, { total: "Billed", credited: "Credited", paid: "Paid", refunded: "Refunded", balance: "Still to pay", to_give_back: "To give back" }[column], "invoices", "drop_off_id", column, { where: { column: "state", eq: "sent" } }),
    ),
    // What its invoices are in: empty until there is one, and then what Adminium itself goes by counts.
    text("currency", 3, "Currency", { ...opt, rules: { personal: false, rollup: { from: "invoices", via: "drop_off_id", latest: { of: "currency", by: "number_seq" }, where: { column: "state", eq: "sent" } } } }),
    // On the customer's page, and only where something was taken off an invoice again: each job keeps the price it came to.
    worked("credited_shown", "Taken off afterwards", { div: ["credited", { if: [{ gt: ["credited", 0] }, 1, 0] }] }, opt),
    at("closed_at", "Closed on", { ...opt, rules: stampNow("state", ["closed"]) }),
    // What a keeping period counts from. A visit that never happened is forgotten soon, a real one after the warranty and the usual time to complain.
    date("keep_from", "Personal data kept from", {
      ...opt,
      rules: { stamp: { set: { addDays: { date: "created_at", days: "state", map: { requested: 30, booked: 30, declined: 30, cancelled: 30, no_show: 30, arrived: 1247, closed: 1247 } } }, on: { columns: ["state"] } } },
    }),
  ],
  {
    keyField: "number",
    // One number of slots a day; a day is one slot, from the opening on. A request takes none, and nor does an item that is
    // here: a day can no longer be booked once the shop has opened.
    capacity: {
      slot: "slot_at",
      amount: 1,
      perSlot: setting("slots_a_day"),
      slotMinutes: 1440,
      countWhere: { column: "state", values: ["booked"] },
      hours: { table: "opening_hours", weekday: "weekday", open: "open", opens: "opens", closes: "closes" },
      closures: { table: "closures", from: "from_on", to: "to_on", active: "active" },
      windowDays: 42,
    },
  },
);

/** What the customer signs for may change until the drop-off is taken in, by anybody; from then on by nobody. */
const UNTIL_SIGNED = { changes: [{ while: { column: "taking_in", in: [1] } }] };

/** What was signed at the drop-off. Proof, so it is closed from its first moment (`states.ts`): only a keeping period or an erasure empties it. */
export const SIGNATURES: Table = table(
  "signatures",
  "Signature at the drop-off",
  "Signatures at the drop-off",
  [
    id,
    createdAt,
    clientKey,
    fk("drop_off_id", "drop_offs", "Drop-off", false, { unique: true }),
    personVia("drop_off_id"),
    choice("state", "State", { written: "Written" }, { default: "written" }),
    { ...signature(), rules: { ...signature().rules, ...personal } },
    text("signed_name", 160, "Signed by", { ...opt, rules: personal }),
    // What the customer read as they signed: the drop-off's own version is what stood when it was made, or was booked.
    text("signed_terms", 40, "Terms signed for (version)", opt),
    at("signed_at", "Signed", { ...opt, rules: { stamp: { set: "now", on: "create" } } }),
    by,
  ],
);

/** When something was last said on a job. */
const newest = (ref: string, label: string, from: string, of: string, where: { column: string; eq: string | boolean }) =>
  at(ref, label, { ...opt, rules: { rollup: { from, via: "job_id", latest: { of, by: of }, where } } });
/** The state and the condition together, so it never matters which of the two came first. */
const GO = { and: [eq("state", "waiting_approval"), { lte: ["open_estimates", 0] }, { gte: ["live_lines", 1] }] };
const PARK = { and: [eq("state", "to_do"), { gte: ["parts_missing", 1] }, eq("has_parts_step", true)] };
const WAKE = { and: [eq("state", "waiting_parts"), { lte: ["parts_missing", 0] }] };

/** So many days after Ready, in the morning; emptied when Ready is taken back. */
const dueAfter = (n: 1 | 2 | 3) => at(`due_${String(n)}_at`, ["First pickup reminder", "Second pickup reminder", "Third pickup reminder"][n - 1]!, { ...opt, rules: { stamp: { set: { deadline: { days: setting(`collect_after_days_${String(n)}`), time: "09:00" } }, on: { column: "state", values: ["ready"] }, clearOnBack: true } } });

export const JOBS: Table = table(
  "jobs",
  "Job",
  "Jobs",
  [
    id,
    createdAt,
    clientKey,
    int("number_seq", "Running number", { ...opt, rules: { sequence: { gapless: true, start: 1001, sample: true } } }),
    text("number", 16, "Number", { ...opt, unique: true, rules: { personal: false, format: { from: "number_seq", prefix: "R-", pad: 4 } } }),
    // Empty only on a quick job.
    fk("drop_off_id", "drop_offs", "Drop-off", true),
    int("drop_off_no", "Running number of the drop-off", { ...opt, rules: always("drop_off_id", "number_seq") }),
    fk("item_id", "items", "Item", true),
    // Whose work it is: the same number as on its lines and on an invoice.
    int("work_of", "Work of", { ...opt, rules: { formula: { coalesce: ["drop_off_no", { sub: [0, "number_seq"] }] } } }),
    { ...fk("person_id", "people", "Customer", true), rules: always("drop_off_id", "person_id") },
    // "Lena K.": all a technician ever sees of a customer. The counter writes it; listed in `people.ts`, so an erasure empties it.
    text("customer_short", 80, "Customer", { ...opt, rules: { personal: false } }),
    fk("kind_id", "kinds", "Kind"),
    bool("has_check_step", "Has a checking step", true, { rules: always("kind_id", "has_check_step") }),
    bool("has_approval_step", "Has an approval step", true, { rules: always("kind_id", "has_approval_step") }),
    bool("has_parts_step", "Has a waiting-for-parts step", true, { rules: always("kind_id", "has_parts_step") }),
    choice("state", "State", JOB_STATES, { default: "received", tones: JOB_TONES }),
    bool("quick", "Quick job", false),
    choice("outcome", "How it ended", { repaired: "Repaired", declined: "Declined", not_repairable: "Cannot be repaired", returned_as_is: "Given back unrepaired" }, { ...opt, tones: { repaired: "pos", declined: "warn", not_repairable: "danger", returned_as_is: "neutral" }, rules: { requiredWhen: { column: "state", in: ["ready", "collected"] } } }),
    // The slip says it, and the customer signs for it.
    bool("taken_in", "Drop-off is finished", null, { ...opt, rules: { copy: { via: "drop_off_id", from: "intake_done", mode: "always", follow: true } } }),
    int("taking_in", "Is being taken in", { default: 1, rules: { formula: { if: [eq("taken_in", true), 0, 1] } } }),
    text("fault", 1000, "Fault, in the customer's words", { ...opt, rules: UNTIL_SIGNED }),
    text("public_title", 160, "What the customer's page calls it", opt),
    // The shop reads its own language on its lists; what goes to the customer names the item in theirs.
    text("title_theirs", 160, "Its name in the customer's language", opt),
    fk("comeback_of", "jobs", "Comes back from", true),
    bool("warranty_case", "Under warranty", false),
    text("not_covered_reason", 300, "Why it is not under warranty", opt),
    fk("technician_id", "staff", "Technician", true),
    choice("priority", "Priority", { normal: "Normal", urgent: "Urgent" }, { default: "normal", tones: { normal: "neutral", urgent: "danger" } }),
    int("planned_minutes", "Planned minutes", { default: 0, rules: { validation: { min: 0, max: 60000 } } }),
    at("promised_at", "Promised for", opt),
    choice("price_type", "Kind of price", PRICE_TYPES, { default: "rough" }),
    money("limit_amount", "May spend without asking", { ...opt, rules: { validation: { min: 0 }, ...UNTIL_SIGNED } }),
    money("check_fee_agreed", "Check fee agreed", { ...opt, rules: { validation: { min: 0 }, ...UNTIL_SIGNED } }),
    at("check_fee_agreed_at", "Check fee agreed on", { ...opt, rules: { stamp: { set: "now", on: { column: "check_fee_agreed", filled: true } } } }),
    // How it is shown on lists. The pictures of the drop-off are rows of their own, closed once the customer has signed.
    photo("picture", "Picture"),
    bool("code_refused", "No code given: full test not possible", false),
    text("language", 16, "Language", { ...opt, rules: copied("drop_off_id", "language") }),
    choice("channel", "Wants to hear by", CHANNELS, { default: "mail" }),
    at("link_again_at", "Link sent again", opt),
    text("void_reason", 300, "Why it is void", { ...opt, rules: { requiredWhen: { column: "state", in: ["voided"] } } }),
    // ── worked out by Adminium ──
    // Its price, in its mails and on the customer's page, is in what it was billed in: on its own, or with its drop-off.
    text("own_currency", 3, "Currency of its own invoice", { ...opt, rules: { personal: false, rollup: { from: "invoices", via: "job_id", latest: { of: "currency", by: "number_seq" }, where: { column: "state", eq: "sent" } } } }),
    text("drop_off_currency", 3, "Currency of the drop-off", { ...opt, rules: { personal: false, ...followed("drop_off_id", "currency") } }),
    text("currency", 3, "Currency", { ...opt, rules: { personal: false, formula: { if: [{ isNull: "own_currency" }, { join: ["drop_off_currency", " "] }, "own_currency"] } } }),
    choice("drop_off_state", "State of the drop-off", DROP_OFF_STATES, { ...opt, rules: always("drop_off_id", "state") }),
    flag("start_ok", "May be made", { or: [{ and: [eq("state", "received"), eq("drop_off_state", "arrived")] }, { and: [eq("state", "ready"), eq("quick", true)] }] }),
    flag("ended", "Is over", among("state", ...ENDED)),
    // The first day is a promise and no change. Set in one save the two are the same moment; a later day moves the second alone.
    at("day_first_at", "First promised on", { ...opt, rules: { stamp: { set: "now", on: { column: "promised_at", filled: true } } } }),
    at("day_set_at", "Promised day set on", { ...opt, rules: { stamp: { set: "now", on: { columns: ["promised_at"] } } } }),
    flag("tells_day", "A new day is told", { and: [among("state", "received", "checking", "waiting_approval", "waiting_parts", "to_do", "in_work"), { gt: [{ hoursBetween: ["day_first_at", "day_set_at"] }, 0] }] }),
    // When each step was reached: the customer's page shows a day beside every one.
    at("received_at", "Received", { ...opt, rules: { stamp: { set: "now", on: "create" } } }),
    at("checked_at", "Checked", { ...opt, rules: stampNow("state", ["checking"]) }),
    at("asked_at", "Waiting for approval since", { ...opt, rules: stampNow("state", ["waiting_approval"]) }),
    at("parts_waited_at", "Waiting for parts since", { ...opt, rules: stampNow("state", ["waiting_parts"]) }),
    at("to_do_at", "Agreed", { ...opt, rules: stampNow("state", ["to_do"]) }),
    at("in_work_at", "In work since", { ...opt, rules: stampNow("state", ["in_work"]) }),
    // The first Ready stays the first: how it ended is filled once, and a job taken back keeps it.
    at("first_ready_at", "First ready", { ...opt, rules: { stamp: { set: "now", on: { column: "outcome", filled: true } } } }),
    at("promised_at_ready", "Promise, as it stood at the first Ready", { ...opt, rules: { stamp: { set: { copy: "promised_at" }, on: { column: "outcome", filled: true } } } }),
    at("ready_at", "Ready since", { ...opt, rules: { stamp: { set: "now", on: { column: "state", values: ["ready"] }, clearOnBack: true } } }),
    at("collected_at", "Collected on", { ...opt, rules: stampNow("state", ["collected"]) }),
    at("ended_at", "Over since", { ...opt, rules: stampNow("state", ENDED) }),
    dueAfter(1),
    dueAfter(2),
    dueAfter(3),
    count("open_estimates", "Estimates waiting for an answer", "estimates", "job_id", { where: { column: "state", eq: "sent" } }),
    // One estimate a job waits at a time. A second is refused in its own save, so two people who send at once never leave two.
    sum("estimates_out", "Estimates out", "estimates", "job_id", "is_out", { cap: true, balance: { column: "estimates_left", of: "estimates_most" } }, "int"),
    int("estimates_most", "Estimates out at a time", { default: 1 }),
    int("estimates_left", "Estimates that may still go out", { default: 1 }),
    count("answers_count", "Answers", "approvals", "job_id"),
    count("spoken_count", "Notes of talks", "spoken", "job_id"),
    int("heard_count", "Heard from the customer", { default: 0, rules: { formula: { add: ["answers_count", "spoken_count"] } } }),
    count("answered_count", "Estimates answered", "approvals", "job_id", { where: { column: "kind", eq: "answered" } }),
    // Work agreed on by word of mouth is written while the item is taken in. Later, the customer is asked with an estimate.
    flag("by_word", "Work may be agreed by word", { and: [{ gt: ["taking_in", 0] }, { lte: ["answered_count", 0] }] }),
    count("live_lines", "Agreed lines", "job_lines", "job_id", { where: { column: "live", eq: 1 } }),
    sum("parts_missing", "Parts missing", "job_parts", "job_id", "missing", {}, "int"),
    count("open_checks", "Checks open", "job_checks", "job_id", { where: { column: "open", eq: 1 } }),
    // A repaired item answers for the checks after the work; one that goes back as it was, for those on arrival too.
    count("unsafe_all", "Safety checks not all right", "job_checks", "job_id", { where: { column: "unsafe", eq: 1 } }),
    count("unsafe_after", "Safety checks not all right after the work", "job_checks", "job_id", { where: { column: "unsafe_after", eq: 1 } }),
    count("untold_all", "Not safe, and the customer does not know", "job_checks", "job_id", { where: { column: "untold", eq: 1 } }),
    count("untold_after", "Not safe after the work, and the customer does not know", "job_checks", "job_id", { where: { column: "untold_after", eq: 1 } }),
    int("unsafe_checks", "Goes back not safe", { default: 0, rules: { formula: { if: [eq("outcome", "repaired"), zero("unsafe_after"), zero("unsafe_all")] } } }),
    int("untold_checks", "Goes back not safe, and the customer does not know", { default: 0, rules: { formula: { if: [eq("outcome", "repaired"), zero("untold_after"), zero("untold_all")] } } }),
    count("left_closed", "Not-collected case closed", "left_items", "job_id", { where: { column: "is_closed", eq: 1 } }),
    count("questions", "Questions asked on their page", "approvals", "job_id", { where: { column: "kind", eq: "question" } }),
    count("questions_spoken", "Questions asked in person", "spoken", "job_id", { where: { column: "kind", eq: "question" } }),
    count("answers", "Questions answered", "job_notes", "job_id", { where: { column: "is_answer", eq: 1 } }),
    int("questions_open", "Questions open", { default: 0, rules: { formula: { max: [0, { sub: [{ add: ["questions", "questions_spoken"] }, "answers"] }] } } }),
    // Asked to be called: open until an estimate is answered after it, or somebody notes that they talked.
    newest("wish_page_at", "Asked for a call on their page", "approvals", "said_at", { column: "kind", eq: "call" }),
    newest("wish_spoken_at", "Asked for a call in person", "spoken", "said_at", { column: "kind", eq: "call" }),
    newest("answered_at", "Newest answer", "approvals", "said_at", { column: "kind", eq: "answered" }),
    newest("talked_at", "Called back, as they asked", "job_notes", "created_at", { column: "called", eq: true }),
    int("wish_open", "Wants to be called", {
      default: 0,
      rules: { formula: { max: (["wish_page_at", "wish_spoken_at"] as const).map((wish) => ({ if: [{ isNull: wish }, 0, { if: [{ and: (["answered_at", "talked_at"] as const).map((since) => ({ or: [{ isNull: since }, { gt: [{ hoursBetween: [since, wish] }, 0] }] })) }, 1, 0] }] })) } },
    }),
    // What the counter's day lists, whatever state the job is in: they may write from their page after it was collected, too.
    flag("wants_word", "The customer waits for a word", { or: [{ gt: ["questions_open", 0] }, { gt: ["wish_open", 0] }, { and: [eq("state", "waiting_approval"), { gt: ["answered_count", 0] }, { lte: ["open_estimates", 0] }, { lte: ["live_lines", 0] }] }] }),
    heard("go", "Approved: goes on", GO),
    heard("park", "Parts missing: waits", PARK),
    heard("wake", "Nothing missing: goes on", WAKE),
    flag("may_be_ready", "May be ready", { and: [{ lte: ["untold_checks", 0] }, { or: [{ neq: ["outcome", "repaired"] }, { and: [{ lte: ["parts_missing", 0] }, { lte: ["open_checks", 0] }] }] }] }),
    // Money: what was agreed, what the work comes to, and by how much it is over.
    sum("approved_total", "Agreed", "job_lines", "job_id", "agreed_gross"),
    // What is left of the limit is called as the line's own share of it: a refusal names the column, and Adminium leaves the sum
    // out for whoever does not read the one of that name on the line.
    sum("limit_total", "Done within the limit", "job_lines", "job_id", "limit_gross", { cap: true, balance: { column: "limit_gross", of: "limit_amount" } }),
    money("limit_gross", "Left of the limit", { default: 0 }),
    sum("work_total", "Work so far", "job_lines", "job_id", "live_gross"),
    // The agreed fee is owed by whoever declined, and is part of the sum they are told.
    worked("fee_due", "Check fee owed", { if: [eq("outcome", "declined"), zero("check_fee_agreed"), 0] }),
    worked("price_total", "Total price", { add: [zero("work_total"), "fee_due"] }),
    // On the customer's page once the item is ready, and only where there is something to pay.
    money("price_shown", "To pay, once it is ready", { ...opt, rules: { formula: { div: ["price_total", { if: [{ and: [{ gt: ["price_total", 0] }, among("state", "ready", "collected", "left_behind")] }, 1, 0] }] } } }),
    sum("to_bill", "Not billed yet", "job_lines", "job_id", "open_gross"),
    count("billed_lines", "Lines billed", "job_lines", "job_id", { where: { column: "billed", eq: 1 } }),
    worked("covered", "Covered by an answer or the limit", { add: [zero("approved_total"), { min: [zero("limit_total"), zero("limit_amount")] }] }),
    worked("over", "Over what was agreed", { max: [0, { sub: [zero("work_total"), zero("covered")] }] }),
    int("over_pct", "Over what was agreed (%)", { default: 0, rules: { formula: { if: [{ gt: ["covered", 0] }, { ceil: { div: [{ mul: ["over", 100] }, "covered"] } }, 0] } } }),
    heard("over_told", "Costs more than was agreed", { gt: ["work_total", "covered"] }),
    flag("over_fixed", "Over a price that may not rise", { and: [{ gt: ["over", 0] }, among("price_type", "fixed", "eu_form")] }),
    sum("minutes_done", "Minutes worked", "times", "job_id", "minutes", {}, "int"),
    int("warranty_months", "Longest warranty (months)", { ...opt, rules: { rollup: { from: "job_lines", via: "job_id", latest: { of: "warranty_months", by: "warranty_months" }, where: { column: "warranted", eq: 1 } } } }),
    count("photos_count", "Findings", "findings", "job_id"),
  ],
  // What was agreed, for what, and how the item came in: an erasure leaves it and says so, and takes the name from it.
  { keyField: "number", keep: KEPT_FOR_CONTRACT },
);

export const ITEM_VALUES: Table = table(
  "item_values",
  "Value of a field",
  "Values of fields",
  [id, createdAt, fk("item_id", "items", "Item", true), fk("job_id", "jobs", "Job", true), fk("field_id", "kind_fields", "Field"), text("value", 300, "Value", { ...opt, rules: personal })],
  { unique: [["item_id", "field_id"], ["job_id", "field_id"]] },
);
export const JOB_ANSWERS: Table = table("job_answers", "Answer at drop-off", "Answers at drop-off", aboutJob(fk("question_id", "kind_questions", "Question"), text("answer", 500, "Answer", opt), bool("warned", "Warned", false)), { unique: [["job_id", "question_id"]] });
/** On the slip, or taken off it again before the customer signed (`states.ts`). */
const LISTED = choice("state", "State", { written: "Written", removed: "Removed" }, { default: "written" });
export const ACCESSORIES: Table = table("accessories", "Accessory", "Accessories", aboutJob(LISTED, text("what", 120, "What"), int("count", "How many", { default: 1, rules: { validation: { min: 1, max: 999 } } }), at("given_back_at", "Given back", opt)), { keyField: "what" });
export const MARKS: Table = table("marks", "Mark on the item", "Marks on the item", aboutJob(LISTED, text("place", 120, "Where"), ...(["x", "y"] as const).map((way) => decimal(way, way === "x" ? "From the left (%)" : "From the top (%)", 1, { ...opt, rules: { validation: { min: 0, max: 100 } } })), choice("what", "What", { scratch: "Scratch", dent: "Dent", crack: "Crack", missing: "Missing", other: "Other" }, { default: "scratch" }), text("note", 300, "Note", opt), photo("photo", "Photo")), { keyField: "place" });

/** How the item came in; the bench's own pictures are its findings'. */
export const JOB_PHOTOS: Table = table("job_photos", "Photo at the drop-off", "Photos at the drop-off", aboutJob(clientKey, LISTED, { ...photo("photo", "Photo"), nullable: undefined as never }, by), { keep: KEPT_FOR_CONTRACT });

export const JOB_CHECKS: Table = table(
  "job_checks",
  "Check of a job",
  "Checks of jobs",
  aboutJob(
    fk("checklist_item_id", "checklist_items", "Check"),
    choice("when", "When", { before: "Before the work", after: "After the work" }, { default: "before" }),
    choice("result", "Result", { ok: "All right", not_ok: "Not all right", not_applicable: "Does not apply" }, { ...opt, tones: { ok: "pos", not_ok: "danger", not_applicable: "neutral" } }),
    flag("open", "Open", { isNull: "result" }),
    text("value", 60, "Measured", opt),
    text("note", 500, "Note", opt),
    photo("photo", "Photo"),
    // A safety check that is not all right: the item does not go back before the customer is told.
    bool("safety", "Safety", false, { rules: always("checklist_item_id", "safety") }),
    bool("told", "The customer is told", false),
    at("told_at", "Told on", { ...opt, rules: stampNow("told", [true]) }),
    text("told_by", 120, "Told by", { ...opt, rules: { personal: false, stamp: { set: "user-name", on: { column: "told", values: [true] } } } }),
    flag("unsafe", "Not safe", { and: [eq("safety", true), eq("result", "not_ok")] }),
    flag("unsafe_after", "Not safe after the work", { and: [{ gt: ["unsafe", 0] }, eq("when", "after")] }),
    flag("untold", "Not safe, and the customer does not know", { and: [{ gt: ["unsafe", 0] }, { neq: ["told", true] }] }),
    flag("untold_after", "Not safe after the work, and the customer does not know", { and: [{ gt: ["untold", 0] }, eq("when", "after")] }),
    { ...by, rules: { personal: false, stamp: { set: "user-name", on: { columns: ["result"] } } } },
    at("checked_on", "Checked on", { ...opt, rules: { stamp: { set: "now", on: { columns: ["result"] } } } }),
  ),
  { unique: [["job_id", "checklist_item_id"]] },
);
export const FINDINGS: Table = table("findings", "Finding", "Findings", aboutJob(clientKey, text("body", 1000, "What was found"), bool("seen_later", "Damage seen after the drop-off", false), choice("urgency", "Urgency", URGENCY, { default: "notice", tones: URGENCY_TONES }), photos("photos", "Photos", 6), fk("estimate_line_id", "estimate_lines", "On the estimate as", true), by), { keyField: "body" });
export const JOB_NOTES: Table = table(
  "job_notes",
  "Note",
  "Notes",
  aboutJob({ ...longText("body", "Note", { rules: { mentions: { about: "job_id" } } }), nullable: undefined as never }, bool("to_customer", "Sent to the customer", false), fk("answers_id", "approvals", "Answers the question", true), fk("answers_spoken_id", "spoken", "Answers what was asked in person", true), bool("called", "They were called, as they asked", false),
    int("is_answer", "Is an answer", { default: 0, rules: { formula: { if: [{ or: [eq("called", true), { and: [{ isNull: "answers_id" }, { isNull: "answers_spoken_id" }] }] }, 0, 1] } } }),
    JOB_CHANNEL, by),
  { keyField: "body" },
);
export const TIMES: Table = table(
  "times",
  "Working time",
  "Working times",
  aboutJob(
    staffUser("user_id", "Who", { ...opt, rules: { stamp: { set: "user-id", on: "create" } } }),
    at("started_at", "Started"),
    at("stopped_at", "Stopped", opt),
    int("minutes", "Minutes", { ...opt, rules: { formula: { mul: [{ hoursBetween: ["started_at", "stopped_at"] }, 60] } } }),
    // 1 while the clock runs, empty after: one running clock a person.
    int("open_mark", "Running", { ...opt, rules: { formula: { div: [1, { if: [{ isNull: "stopped_at" }, 1, 0] }] } } }),
    text("corrected_by", 120, "Corrected by", { ...opt, rules: { personal: false } }),
  ),
  { unique: [["user_id", "open_mark"]] },
);
/** The code itself comes with sealed values; until then nobody can keep one. */
export const SEALED_CODES: Table = table(
  "sealed_codes",
  "Unlock code",
  "Unlock codes",
  [
    id,
    createdAt,
    fk("job_id", "jobs", "Job", false, { unique: true }),
    personVia("job_id"),
    choice("code_kind", "Kind", { pin: "PIN", pattern: "Pattern", password: "Password" }, { default: "pin" }),
    choice("reason", "Why it is needed", { function_test: "Test of functions", data_transfer: "Data transfer", board_repair: "Board repair", other: "Other" }, { default: "function_test" }),
    text("reason_note", 200, "Why, in words", { ...opt, rules: { requiredWhen: { column: "reason", in: ["other"] } } }),
    text("given_by", 120, "Taken by", { ...opt, rules: { ...stampWho, personal: false } }),
    at("given_at", "Taken on", { ...opt, rules: { stamp: { set: "now", on: "create" } } }),
    at("wiped_at", "Deleted on", opt),
  ],
);

export const HANDOVERS: Table = table(
  "handovers",
  "Handover",
  "Handovers",
  [
    id,
    createdAt,
    clientKey,
    fk("job_id", "jobs", "Job", false, { unique: true }),
    personVia("job_id"),
    { ...fk("drop_off_id", "drop_offs", "Drop-off", true), rules: always("job_id", "drop_off_id") },
    bool("quick", "Quick job", false, { rules: always("job_id", "quick") }),
    text("collected_by", 160, "Collected by", { ...opt, rules: personal }),
    bool("is_customer", "Is the customer", true),
    choice("proof", "Proof", { slip: "Slip", id_seen: "ID seen", known: "Known to us", message: "Message shown" }, { default: "slip" }),
    signature(),
    // What was owed at that moment, worked out and never ticked: this job's lines not billed yet, and what is open on the drop-off's invoices.
    money("owed_job", "Not billed at the handover", { ...opt, rules: always("job_id", "to_bill") }),
    money("owed_drop_off", "Open on invoices at the handover", { ...opt, rules: always("drop_off_id", "balance") }),
    worked("open_amount", "Owed at the handover", { if: [eq("quick", true), 0, { add: [zero("owed_job"), zero("owed_drop_off")] }] }),
    flag("unpaid", "Handed over unpaid", { gt: ["open_amount", 0] }),
    text("unpaid_reason", 300, "Why it is handed over unpaid", { ...opt, rules: { requiredWhen: { column: "unpaid", in: [1] } } }),
    // What the customer was told is not all right, in the words they were given: a job with such a check does not go without them.
    int("unsafe_checks", "Safety checks not all right", { ...opt, rules: always("job_id", "unsafe_checks") }),
    flag("must_say", "The customer has to be told", { gt: [zero("unsafe_checks"), 0] }),
    text("safety_note", 1000, "What the customer was told is not safe", { ...opt, rules: { requiredWhen: { column: "must_say", in: [1] } } }),
    choice("old_parts", "Old parts", { given: "Given to the customer", disposed: "Disposed of", supplier: "Back to the supplier", none: "None" }, { default: "none" }),
    fk("noted_by_staff", "staff", "Who are you?", true),
    date("collected_on", "Collected on", { ...opt, rules: { stamp: { set: "today", on: "create" } } }),
    int("warranty_months", "Warranty (months)", { ...opt, rules: always("job_id", "warranty_months") }),
    int("warranty_days", "Warranty (days)", { default: 0, rules: { formula: { ceil: { mul: [zero("warranty_months"), 30.4375] } } } }),
    date("warranty_until", "Warranty until", { ...opt, rules: { stamp: { set: { addDays: { date: "created_at", days: "warranty_days" } }, on: "create" } } }),
    by,
  ],
  { keep: { law: "contract" } },
);

export const JOB_TABLES: Table[] = [DROP_OFFS, SIGNATURES, JOBS, ITEM_VALUES, JOB_ANSWERS, ACCESSORIES, MARKS, JOB_PHOTOS, JOB_CHECKS, FINDINGS, JOB_NOTES, TIMES, SEALED_CODES, HANDOVERS];
