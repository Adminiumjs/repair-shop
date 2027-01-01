/** What the customer owes and pays: always to the shop's own account. */
import {
  among, at, bool, choice, copied, count, createdAt, date, decimal, eq, fk, flag, id, int, KEPT_FOR_TAX, longText, money, opt, personal, personVia, setting, stampNow, sum, table, text, worked, zero, type Column, type Table,
} from "../columns.ts";
import { LINE_MONEY, quantity, taxRate } from "./estimates.ts";
import { always, by, CHANNELS, clientKey, PART_STATES, WORK_NUMBERS } from "./shared.ts";

const SENT = "sent";
/** An invoice says its VAT for each rate it holds; the shop's own rate is the first. */
const RATES = [1, 2, 3] as const;
/** From the first day of the work to its last. */
const DAYS = { coalesce: [{ daysBetween: ["service_from", "service_to"] }, 0] };

export const INVOICES: Table = table(
  "invoices",
  "Invoice",
  "Invoices",
  [
    id,
    createdAt,
    clientKey,
    // Taken as the row is made, inside its save: none twice, none skipped.
    int("number_seq", "Running number", { ...opt, rules: { sequence: { gapless: true, startSetting: setting("invoice_first_number") } } }),
    text("number", 24, "Number", { ...opt, unique: true, rules: { personal: false, format: { from: "number_seq", prefixSetting: setting("invoice_prefix"), pad: 4 } } }),
    // Empty only for a quick job.
    fk("drop_off_id", "drop_offs", "Drop-off", true, { rules: copied("job_id", "drop_off_id") }),
    // Empty when it is for the whole drop-off.
    fk("job_id", "jobs", "Job", true),
    // Whose work it bills: a drop-off's, or a quick job's own. A line names work of the same alone, so work of two customers
    // never stands on one invoice.
    ...WORK_NUMBERS({ via: "drop_off_id", from: "number_seq" }),
    fk("person_id", "people", "Customer", true),
    choice("state", "State", { sent: "Sent", void: "Void" }, { default: SENT, tones: { sent: "info", void: "neutral" } }),
    date("issued_on", "Date", { ...opt, rules: { stamp: { set: "today", on: "create" } } }),
    int("due_days", "Due after (days)", { ...opt, rules: { default: { from: setting("invoice_due_days") } } }),
    date("due_on", "Due", { ...opt, rules: { stamp: { set: { addDays: { date: "created_at", days: "due_days" } }, on: "create" } } }),
    date("service_from", "Work from", opt),
    date("service_to", "Work to", opt),
    // One of the two holds something: a mail names the one day, or from when to when. Both are empty with no day at all.
    int("one_day", "Work on one day", { ...opt, rules: { formula: { div: [1, { if: [{ isNull: "service_to" }, 0, { if: [{ gt: [DAYS, 0] }, 0, 1] }] }] } } }),
    int("more_days", "Work on more than one day", { ...opt, rules: { formula: { div: [1, { if: [{ gt: [DAYS, 0] }, 1, 0] }] } } }),
    // The buyer as they stood on that day: the law keeps the invoice, not the customer's record. No role but those who read
    // customers reads an invoice, and its mail has to name them, which it may not do with a column marked personal.
    text("buyer_name", 160, "Buyer", { ...opt, rules: { personal: false } }),
    text("buyer_address", 400, "Buyer's address", { ...opt, rules: { personal: false } }),
    // The same address in its parts, as an e-invoice asks for it.
    text("buyer_street", 160, "Buyer's street", { ...opt, rules: { personal: false } }),
    // What the PDF prints: the street, or the whole address of an invoice from before it was kept in parts.
    text("buyer_lines", 400, "Buyer's address on the PDF", { ...opt, rules: { personal: false, formula: { if: [{ and: [{ isNull: "buyer_street" }, { isNull: "buyer_postcode" }, { isNull: "buyer_city" }] }, { join: ["buyer_address", " "] }, "buyer_street"] } } }),
    text("buyer_postcode", 20, "Buyer's postcode", { ...opt, rules: { personal: false } }),
    text("buyer_city", 120, "Buyer's town", { ...opt, rules: { personal: false } }),
    text("buyer_country", 2, "Buyer's country", { ...opt, rules: { personal: false } }),
    text("buyer_tax_id", 40, "Buyer's VAT number", { ...opt, rules: { personal: false } }),
    text("buyer_reference", 100, "Buyer reference", { ...opt, rules: { personal: false } }),
    text("order_number", 60, "Buyer's order number", { ...opt, rules: { personal: false } }),
    text("buyer_email", 254, "Buyer's e-mail", { ...opt, semantic: "email", rules: { ...personal, copy: { via: "person_id", from: "email", mode: "always" } } }),
    bool("business", "Business customer", false),
    int("buyer_private", "Private customer", { default: 1, rules: { formula: { if: [eq("business", true), 0, 1] } } }),
    // The shop's own, as it stood on that day.
    text("tax_number", 40, "Tax number", { ...opt, rules: { personal: false, default: { from: setting("tax_number") } } }),
    text("vat_id", 40, "VAT number", { ...opt, rules: { personal: false, default: { from: setting("vat_id") } } }),
    text("currency", 3, "Currency", { ...opt, rules: { default: { from: "connection.currency" } } }),
    choice("channel", "Wants to hear by", CHANNELS, { ...opt, rules: copied("drop_off_id", "channel") }),
    count("lines_count", "Lines", "invoice_lines", "invoice_id"),
    // No invoice goes out empty: with no line at all what is over stands one below nothing, and Adminium refuses the save.
    int("lines_least", "One line at least", { default: -1, rules: { formula: { sub: [0, 1] } } }),
    sum("lines_below", "Lines, counted below nothing", "invoice_lines", "invoice_id", "below", { cap: true, balance: { column: "lines_over", of: "lines_least" } }, "int"),
    int("lines_over", "Lines beyond the first", { default: 0 }),
    sum("net", "Net", "invoice_lines", "invoice_id", "net"),
    sum("tax", "VAT", "invoice_lines", "invoice_id", "tax"),
    sum("total", "Total", "invoice_lines", "invoice_id", "gross"),
    ...RATES.flatMap((n) => [
      decimal(`rate_${String(n)}`, ["VAT rate (%)", "Second VAT rate (%)", "Third VAT rate (%)"][n - 1]!, 2, { ...opt, rules: { validation: { min: 0 }, ...(n === 1 ? { default: { from: setting("tax_rate") } } : {}) } }),
      sum(`net_${String(n)}`, ["Net at that rate", "Net at the second rate", "Net at the third rate"][n - 1]!, "invoice_lines", "invoice_id", "net", { where: { column: "rate_no", eq: n } }),
      sum(`tax_${String(n)}`, ["VAT at that rate", "VAT at the second rate", "VAT at the third rate"][n - 1]!, "invoice_lines", "invoice_id", "tax", { where: { column: "rate_no", eq: n } }),
    ]),
    // Empty with one rate: then no sum over several is said beside it.
    int("more_rates", "Has more than one rate", { ...opt, rules: { formula: { div: [1, { if: [{ isNull: "rate_2" }, 0, 1] }] } } }),
    sum("credited", "Credited", "credits", "invoice_id", "amount"),
    // All credit notes of an invoice together take off no more than was billed, at each of its rates: Adminium refuses the
    // one that would, also of two written at once.
    ...RATES.flatMap((n) => {
      const at = ["at that rate", "at the second rate", "at the third rate"][n - 1]!;
      return [
        worked(`billed_${String(n)}`, `Billed ${at}, with VAT`, { add: [zero(`net_${String(n)}`), zero(`tax_${String(n)}`)] }),
        sum(`credited_${String(n)}`, `Credited ${at}`, "credits", "invoice_id", `part_${String(n)}`, { cap: true, balance: { column: `creditable_${String(n)}`, of: `billed_${String(n)}` } }),
        money(`creditable_${String(n)}`, `Left to credit ${at}`, { default: 0 }),
      ];
    }),
    sum("paid", "Paid", "payments", "invoice_id", "amount", { where: { column: "voided", eq: false } }),
    sum("refunded", "Refunded", "payments", "invoice_id", "given_back", { where: { column: "voided", eq: false } }),
    worked("balance", "Still to pay", { max: [0, { add: [{ sub: [zero("total"), zero("credited")] }, { sub: [zero("refunded"), zero("paid")] }] }] }),
    worked("to_give_back", "To give back", { max: [0, { add: [{ sub: [zero("paid"), zero("refunded")] }, { sub: [zero("credited"), zero("total")] }] }] }),
    // Empty once nothing is open: what a mail asks for, and how to pay it, stands there only as long as there is something.
    worked("to_pay", "Please pay", { div: ["balance", { if: [{ and: [eq("state", SENT), { gt: ["balance", 0] }] }, 1, 0] }] }, opt),
    // 0 open, 1 part paid, 2 paid, 3 money on its way back, 4 void: worked out, never a state somebody sets.
    // The same for money on its way back.
    worked("to_return", "Goes back", { div: ["to_give_back", { if: [{ gt: ["to_give_back", 0] }, 1, 0] }] }, opt),
    int("pay_state", "Payment", { default: 0, rules: { announce: true, formula: { if: [eq("state", "void"), 4, { if: [{ gt: ["to_give_back", 0] }, 3, { if: [{ lte: ["balance", 0] }, 2, { if: [{ gt: ["paid", 0] }, 1, 0] }] }] }] } } }),
    int("pay_open", "Can be paid", { default: 0, rules: { formula: { if: [{ and: [eq("state", SENT), { gt: ["balance", 0] }] }, 1, 0] } } }),
    // Above a fixed price or an EU form nothing is ever billed.
    int("job_over", "Job over its price", { ...opt, rules: always("job_id", "over_fixed") }),
    int("drop_off_over", "Drop-off over its price", { ...opt, rules: always("drop_off_id", "jobs_over_fixed") }),
    int("may_be_made", "May be made", { default: 0, rules: { formula: { if: [{ gt: [{ coalesce: ["job_over", { coalesce: ["drop_off_over", 0] }] }, 0] }, 0, 1] } } }),
    text("void_reason", 300, "Why it is void", { ...opt, rules: { requiredWhen: { column: "state", in: ["void"] } } }),
    at("voided_at", "Void since", { ...opt, rules: stampNow("state", ["void"]) }),
    by,
  ],
  { keyField: "number", keep: KEPT_FOR_TAX },
);

/** Not above it, by less than a cent: sums of cents are worked out in fractions. */
const NO_MORE = (what: unknown, most: unknown) => ({ lte: [{ sub: [what, most] }, 0.005] });
/** The rate of a line is one of its invoice's. */
const SAME_RATE = (n: number) => ({ and: [{ gte: ["tax_rate", `rate_${String(n)}`] }, { lte: ["tax_rate", `rate_${String(n)}`] }] });
/** What the amounts are in: the invoice's own, also after the shop has changed its currency. Papers and mails read it on the row itself. */
const ITS_CURRENCY = text("currency", 3, "Currency", { ...opt, rules: { personal: false, ...always("invoice_id", "currency") } });
const ofInvoice = (link: Partial<Column>, ...columns: Column[]): Column[] => [
  id,
  createdAt,
  fk("invoice_id", "invoices", "Invoice", false, link),
  personVia("invoice_id"),
  { ...date("issued_on", "Invoice date", opt), rules: always("invoice_id", "issued_on") },
  ...columns,
];

export const INVOICE_LINES: Table = table(
  "invoice_lines",
  "Invoice line",
  "Invoice lines",
  ofInvoice(
    // Only the invoice's own save writes its lines: its total is added up after the last of them, so any later line finds it no longer empty.
    { rules: { linkable: { where: [{ column: "lines_count", lte: 0 }] } } },
    // Written once and closed for good (`states.ts`): a void invoice's line lets go of its work and keeps the rest.
    choice("state", "State", { written: "Written" }, { default: "written" }),
    int("position", "Position", { default: 0 }),
    // Named as the line is written, or never: afterwards the invoice has lines and work not billed has none.
    fk("job_line_id", "job_lines", "Job line", true, { unique: true, rules: { linkable: { same: [{ column: "billed", as: "invoice_id.lines_count" }, { column: "work_of", as: "invoice_id.work_of" }] } } }),
    ITS_CURRENCY,
    choice("kind", "Kind", { line: "Line", check_fee: "Check fee", credit: "Deducted", note: "Note" }, { default: "line" }),
    text("title", 300, "Text", { ...opt, rules: copied("job_line_id", "title") }),
    { ...quantity, ...opt, default: undefined as never, rules: { ...quantity.rules, ...copied("job_line_id", "quantity") } },
    text("unit", 20, "Unit", { ...opt, rules: copied("job_line_id", "unit") }),
    money("price", "Price", { ...opt, rules: { validation: { min: 0 }, ...copied("job_line_id", "price") } }),
    { ...taxRate, rules: copied("job_line_id", "tax_rate") },
    bool("with_tax", "Prices include VAT", true, { nullable: true, rules: copied("job_line_id", "with_tax") }),
    choice("part_state", "New or used", PART_STATES, { ...opt, rules: copied("job_line_id", "part_state") }),
    ...LINE_MONEY(eq("kind", "credit")),
    // What one costs without VAT, to four places: three times a price rounded to the cent is not always the line's sum.
    decimal("net_unit", "Exact price of one without VAT", 4, { ...opt, rules: { formula: { round: [{ div: ["net", "quantity"] }, 4] } } }),
    // A check fee names the job it was agreed for: once, and never more than was agreed.
    fk("fee_job_id", "jobs", "Job of the check fee", true, { unique: true, rules: { linkable: { same: [{ column: "work_of", as: "invoice_id.work_of" }] } } }),
    { ...money("fee_most", "Check fee agreed", opt), rules: always("fee_job_id", "fee_due") },
    { ...money("line_most", "Agreed for the line", opt), rules: always("job_line_id", "live_gross") },
    int("invoice_work", "Whose work the invoice bills", { ...opt, rules: always("invoice_id", "work_of") }),
    // An invoice for one job holds that job's work: its price is judged by that job alone.
    int("fee_job", "Job of the fee", { ...opt, rules: always("fee_job_id", "number_seq") }),
    int("line_of", "Job of the job line", { ...opt, rules: always("job_line_id", "job_no") }),
    int("line_job", "Job of the line", { ...opt, rules: { formula: { coalesce: ["line_of", "fee_job"] } } }),
    int("invoice_job", "Job of the invoice", { ...opt, rules: always("invoice_id", "job_no") }),
    // Which of the invoice's rates it has.
    ...RATES.map((n) => decimal(`rate_${String(n)}`, ["Invoice's VAT rate (%)", "Invoice's second VAT rate (%)", "Invoice's third VAT rate (%)"][n - 1]!, 2, { ...opt, rules: always("invoice_id", `rate_${String(n)}`) })),
    int("rate_no", "Which VAT rate", { default: 0, rules: { formula: { if: [SAME_RATE(1), 1, { if: [SAME_RATE(2), 2, { if: [SAME_RATE(3), 3, 0] }] }] } } }),
    // Of the job the invoice is for; at a rate the invoice names; and nothing on it that nobody agreed to: work as it stands
    // on the job, a check fee as it was agreed, a note that costs nothing. Free text with a price only where there is no job.
    flag("fits", "Belongs on the invoice", {
      and: [
        { or: [{ isNull: "line_job" }, { isNull: "invoice_job" }, { and: [{ gte: ["line_job", "invoice_job"] }, { lte: ["line_job", "invoice_job"] }] }] },
        { or: [{ gt: ["rate_no", 0] }, { and: [NO_MORE({ sub: [0, "gross"] }, 0), NO_MORE("gross", 0)] }] },
        {
          or: [
            { and: [eq("kind", "line"), { or: [{ isNull: "invoice_work" }, NO_MORE("gross", { coalesce: ["line_most", 0] })] }] },
            { and: [eq("kind", "check_fee"), NO_MORE("gross", { coalesce: ["fee_most", 0] })] },
            { and: [eq("kind", "note"), NO_MORE("gross", 0)] },
            eq("kind", "credit"),
          ],
        },
      ],
    }),
    int("below", "Counted below nothing", { default: -1, rules: { formula: { sub: [0, 1] } } }),
  ),
  { keyField: "title", keep: KEPT_FOR_TAX },
);

/** What came in. The till's own receipt number is written down here; there is no drawer, no change and no closing of a day. */
export const WAYS = { online: "Online", card: "Card terminal", bank_transfer: "Bank transfer", till_receipt: "The shop's own till" };
const { online: _online, ...HAND_WAYS } = WAYS;
export const PAYMENTS_TABLE: Table = table(
  "payments",
  "Payment",
  "Payments",
  ofInvoice(
    {},
    clientKey,
    int("number_seq", "Running number", { ...opt, rules: { sequence: { gapless: true, start: 1 } } }),
    text("number", 24, "Number", { ...opt, unique: true, rules: { personal: false, format: { from: "number_seq", prefix: "P-", pad: 4 } } }),
    money("amount", "Amount", { rules: { validation: { min: 0 } } }),
    choice("way", "Paid by", WAYS, { default: "bank_transfer" }),
    text("till_receipt_no", 40, "Till receipt number", { ...opt, unique: true, rules: { personal: false, requiredWhen: { column: "way", in: ["till_receipt"] } } }),
    // What the PDF prints beside the sum: a way its maker has words for, or the till receipt's own number.
    text("way_printed", 40, "How, on the PDF", { ...opt, rules: { personal: false, formula: { if: [among("way", "card", "bank_transfer"), { join: ["way", " "] }, { join: ["till_receipt_no", " "] }] } } }),
    text("reference", 120, "Reference", { ...opt, unique: true, rules: { personal: false } }),
    // `reference` is Adminium's own, for what is paid online.
    text("transfer_reference", 120, "Reference on the transfer", { ...opt, unique: true, rules: { personal: false } }),
    text("provider", 40, "Payment service", opt),
    text("approval_code", 40, "Approval code", { ...opt, rules: { personal: false } }),
    text("last4", 4, "Last four digits", { ...opt, rules: { personal: false } }),
    // Paid in what the invoice asks for, also after the shop has changed its currency.
    text("currency", 3, "Currency", { ...opt, rules: always("invoice_id", "currency") }),
    at("paid_at", "Paid on"),
    money("refunded", "Refunded", opt),
    worked("given_back", "Given back", zero("refunded")),
    // Money given back by hand, the last time: how much and how, said by whoever gives it. Its mail reads it.
    money("back_amount", "Given back by hand, last", { ...opt, rules: { validation: { min: 0 } } }),
    choice("back_way", "Given back by", HAND_WAYS, opt),
    bool("voided", "Void", false),
    text("void_reason", 300, "Why it is void", { ...opt, rules: { requiredWhen: { column: "voided", in: [true] } } }),
    by,
  ),
  { keyField: "number", keep: KEPT_FOR_TAX },
);

const ALL_PARTS = { add: [{ add: ["part_1", "part_2"] }, "part_3"] };
/** Something taken off an invoice that is out: numbered on its own, and never changed. */
export const CREDITS: Table = table(
  "credits",
  "Credit note",
  "Credit notes",
  ofInvoice(
    {},
    clientKey,
    int("number_seq", "Running number", { ...opt, rules: { sequence: { gapless: true, start: 1 } } }),
    text("number", 24, "Number", { ...opt, unique: true, rules: { personal: false, format: { from: "number_seq", prefixSetting: setting("credit_prefix"), pad: 4 } } }),
    ITS_CURRENCY,
    // `issued_on` is its invoice's day, this one its own.
    date("credited_on", "Date of the credit note", { ...opt, rules: { stamp: { set: "today", on: "create" } } }),
    money("amount", "Amount", { rules: { validation: { min: 0 } } }),
    choice("state", "State", { written: "Written" }, { default: "written" }),
    // How much of it is at which of the invoice's rates: said by whoever writes it, and left out where the invoice has one.
    ...RATES.flatMap((n) => [
      money(`amount_${String(n)}`, ["Of it at the VAT rate", "Of it at the second rate", "Of it at the third rate"][n - 1]!, { ...opt, rules: { validation: { min: 0 } } }),
      decimal(`rate_${String(n)}`, ["VAT rate (%)", "Second VAT rate (%)", "Third VAT rate (%)"][n - 1]!, 2, { ...opt, rules: always("invoice_id", `rate_${String(n)}`) }),
      { ...money(`billed_net_${String(n)}`, ["Billed at that rate, net", "Billed at the second rate, net", "Billed at the third rate, net"][n - 1]!, opt), rules: always("invoice_id", `net_${String(n)}`) },
      { ...money(`billed_tax_${String(n)}`, ["Billed at that rate, VAT", "Billed at the second rate, VAT", "Billed at the third rate, VAT"][n - 1]!, opt), rules: always("invoice_id", `tax_${String(n)}`) },
    ]),
    flag("one_rate", "The invoice has one rate", { and: [2, 3].map((n) => ({ lte: [{ add: [zero(`billed_net_${String(n)}`), zero(`billed_tax_${String(n)}`)] }, 0] })) }),
    ...RATES.map((n) =>
      worked(`part_${String(n)}`, ["At the VAT rate", "At the second rate", "At the third rate"][n - 1]!, n > 1 ? zero(`amount_${String(n)}`) : { if: [{ and: [{ isNull: "amount_1" }, { gt: ["one_rate", 0] }] }, "amount", zero("amount_1")] }),
    ),
    // The VAT in each part, at that part's own rate; all of a rate gives back exactly what was billed at it.
    ...RATES.map((n) => {
      const [part, net, tax] = [`part_${String(n)}`, zero(`billed_net_${String(n)}`), zero(`billed_tax_${String(n)}`)];
      const rate = { coalesce: [`rate_${String(n)}`, 0] };
      return worked(`tax_${String(n)}`, ["VAT at that rate", "VAT at the second rate", "VAT at the third rate"][n - 1]!, { if: [{ gte: [part, { add: [net, tax] }] }, tax, { round: [{ div: [{ mul: [part, rate] }, { add: [100, rate] }] }, 2] }] });
    }),
    ...RATES.map((n) => worked(`net_${String(n)}`, ["Net at that rate", "Net at the second rate", "Net at the third rate"][n - 1]!, { sub: [`part_${String(n)}`, `tax_${String(n)}`] })),
    // Empty where it takes nothing off at that rate, or off one rate alone: a mail leaves that out.
    ...RATES.map((n) => int(`has_${String(n)}`, ["Takes off at the VAT rate", "Takes off at the second rate", "Takes off at the third rate"][n - 1]!, { ...opt, rules: { formula: { div: [1, { if: [{ gt: [`part_${String(n)}`, 0] }, 1, 0] }] } } })),
    int("more_rates", "Has more than one rate", { ...opt, rules: { formula: { div: [1, { if: [{ gt: [{ add: [{ coalesce: ["has_1", 0] }, { add: [{ coalesce: ["has_2", 0] }, { coalesce: ["has_3", 0] }] }] }, 1] }, 1, 0] }] } } }),
    // Each part is no more than was billed at its rate, and together they are the amount.
    flag("fits", "Goes with the invoice", {
      and: [
        ...RATES.map((n) => NO_MORE(`part_${String(n)}`, { add: [zero(`billed_net_${String(n)}`), zero(`billed_tax_${String(n)}`)] })),
        NO_MORE("amount", ALL_PARTS),
        NO_MORE(ALL_PARTS, "amount"),
      ],
    }),
    worked("tax", "VAT", { add: [{ add: ["tax_1", "tax_2"] }, "tax_3"] }),
    worked("net", "Net", { sub: ["amount", "tax"] }),
    text("reason", 300, "Reason"),
    fk("payment_id", "payments", "Money goes back on", true),
    by,
  ),
  { keyField: "number", keep: KEPT_FOR_TAX },
);

/** A refund done or undone, a dispute opened, won or lost, dated when the money moved. Written by Adminium alone. */
export const MONEY_EVENTS: Table = table(
  "money_events",
  "Money event",
  "Money events",
  [
    id,
    createdAt,
    fk("payment_id", "payments", "Payment"),
    { ...fk("invoice_id", "invoices", "Invoice", true), rules: always("payment_id", "invoice_id") },
    personVia("payment_id"),
    { ...date("issued_on", "Invoice date", opt), rules: always("payment_id", "issued_on") },
    text("ref", 120, "Reference", { unique: true, rules: { personal: false } }),
    choice("kind", "Event", { refund: "Refund", refund_undone: "Refund undone", dispute_opened: "Dispute opened", dispute_won: "Dispute won", dispute_lost: "Dispute lost" }, { tones: { refund: "neutral", refund_undone: "info", dispute_opened: "danger", dispute_won: "pos", dispute_lost: "danger" } }),
    money("amount", "Amount"),
    at("at", "When the money moved"),
    text("currency", 3, "Currency", opt),
    choice("source", "Done by", { staff: "Staff", member: "The customer", app: "The app", auto: "Automatic", provider: "The payment service", dispute: "A dispute" }, opt),
  ],
  { keep: KEPT_FOR_TAX },
);

// ── not collected ────────────────────────────────────────────────────────────
export const LEFT_ITEMS: Table = table(
  "left_items",
  "Item not collected",
  "Items not collected",
  [
    id,
    createdAt,
    fk("job_id", "jobs", "Job", false, { unique: true }),
    personVia("job_id"),
    { ...fk("drop_off_id", "drop_offs", "Drop-off", true), rules: always("job_id", "drop_off_id") },
    at("opened_at", "Opened", { ...opt, rules: { stamp: { set: "now", on: "create" } } }),
    text("shelf", 80, "Shelf", opt),
    money("value", "Value, roughly", { ...opt, rules: { validation: { min: 0 } } }),
    choice("owner_is", "Whose item is it", { own: "Their own", leased: "Leased", someone_else: "Somebody else's" }, { ...opt, rules: copied("drop_off_id", "relation") }),
    bool("has_data", "Holds personal data", false),
    bool("disputed", "Disputed", false),
    choice("closed_how", "How it ended", { collected: "Collected", given_to_owner: "Given to its owner", sold_by_auction: "Sold at an auction", disposed_agreed: "Disposed of, as agreed", other: "Other" }, opt),
    text("closed_note", 500, "Note", opt),
    int("is_closed", "Closed", { default: 0, rules: { formula: { if: [{ isNull: "closed_how" }, 0, 1] } } }),
    at("closed_at", "Closed on", { ...opt, rules: { stamp: { set: "now", on: { column: "closed_how", filled: true } } } }),
    by,
  ],
  { keep: { law: "contract" } },
);
export const LEFT_NOTICES: Table = table(
  "left_notices",
  "Notice about an item not collected",
  "Notices about items not collected",
  [
    id,
    createdAt,
    fk("left_item_id", "left_items", "Item not collected"),
    { ...fk("job_id", "jobs", "Job", true), rules: always("left_item_id", "job_id") },
    personVia("left_item_id"),
    choice("kind", "Kind", { reminder: "Reminder", deadline: "Deadline", warning_of_sale: "Warning of a sale" }, { default: "reminder", tones: { reminder: "neutral", deadline: "warn", warning_of_sale: "danger" } }),
    choice("way", "Sent by", { mail: "E-mail", letter: "Letter", text: "Text" }, { default: "letter" }),
    { ...longText("body", "Text"), nullable: undefined as never },
    money("amount", "Amount owed", opt),
    date("sent_on", "Sent on", opt),
    // Counted for a warning alone: empty for a reminder and a deadline.
    int("sale_days", "Days to wait", { ...opt, rules: { formula: { div: [31, { if: [eq("kind", "warning_of_sale"), 1, 0] }] } } }),
    date("earliest_sale_on", "Earliest day of a sale", { ...opt, rules: { stamp: { set: { addDays: { date: "sent_on", days: "sale_days" } }, on: { columns: ["sent_on"] } } } }),
    { ref: "proof", type: "text", maxLength: 64, nullable: true, label: text("x", 1, "Proof").label!, rules: { file: { accept: ["pdf", "jpeg", "png"], maxBytes: 10_485_760 } } },
    choice("result", "Result", { delivered: "Delivered", returned: "Came back", unknown: "Not known" }, { default: "unknown", tones: { delivered: "pos", returned: "danger", unknown: "neutral" } }),
    by,
  ],
  { keep: { law: "contract" } },
);

export const MONEY_TABLES: Table[] = [INVOICES, INVOICE_LINES, PAYMENTS_TABLE, CREDITS, MONEY_EVENTS, LEFT_ITEMS, LEFT_NOTICES];
