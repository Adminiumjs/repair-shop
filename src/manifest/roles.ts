/**
 * The shop's roles, kept by Adminium on every read and write; no screen decides what somebody may see.
 *
 *   counter             takes items in, sends estimates, notes answers, hands over, takes payments. No void, no money back.
 *   technician          the bench: every job, its checks, findings, parts and time. A customer is "Lena K."; no contact, no price.
 *   technician-prices   the same, and prices.
 *   manager             everything of the shop, and the only one who voids, gives money back and closes an item left behind.
 *   set-up              kinds, packages, settings, the team: for a partner who has no business with the shop's customers.
 *   codes               beside another role: may show an unlock code.
 *
 * Who reaches customers' addresses and money signs in with a second factor.
 */
import type { Column } from "./columns.ts";
import { PAGE_TABLES } from "./pages.ts";
import { CODES, COUNTER, MANAGER, SET_UP, TECHNICIAN, TECHNICIAN_PRICES } from "./role-keys.ts";
import { TABLES, tableOf } from "./tables.ts";

type Limit = Record<string, unknown>;
type Action = "read" | "create" | "update" | "delete" | "read_pii";

const grant = (tables: string[], ...actions: Action[]) => tables.flatMap((table) => actions.map((action) => `table:@${table}:${action}`));
const columnsOf = (table: string): Column[] => tableOf(table).columns;
const known = (table: string, columns: string[]) => {
  for (const c of columns) if (!columnsOf(table).some((column) => column.ref === c)) throw new Error(`${table} has no column "${c}"`);
  return columns;
};
/** Every column of a table but some: a new column of money must be named here before a technician reads it. */
const allBut = (table: string, hidden: string[]) => {
  known(table, hidden);
  return columnsOf(table).map((c) => c.ref).filter((c) => !hidden.includes(c));
};
const pagesFor = (tables: string[]) => Object.entries(PAGE_TABLES).filter(([, table]) => tables.includes(table)).map(([ref]) => `page:@${ref}:view`);

/** What somebody sets up once: how the shop works. */
const SHOP = ["settings", "staff", "closures", "opening_hours", "kinds", "kind_fields", "kind_questions", "checklists", "checklist_items", "packages", "package_lines"];
/** What is written about an item at the counter and on the bench. */
const WRITTEN_AT_WORK = ["item_values", "job_answers", "accessories", "marks", "job_photos", "job_checks", "findings", "job_notes"];
/** "That's me", said by somebody the team does not know yet: their own request, and never a change of one. */
const WISH = "sign_in_wishes";
const MY_WISH: Limit = { creatable: ["staff_id", "user_mail"], rows: { read: { reach: "own" }, delete: { reach: "own" } } };
const ANY_WISH: Limit = { creatable: ["staff_id", "user_mail"] };
const EVERYTHING = TABLES.map((t) => t.ref);
/** Tables with personal columns: masked for a role that may not read them. */
const PERSONAL = TABLES.filter((t) => t.columns.some((c) => c.rules?.["personal"] === true)).map((t) => t.ref);

// ── what nobody types ────────────────────────────────────────────────────────
const WORKED_OUT = new Set(["copy", "formula", "rollup", "stamp", "code", "linkBy", "band", "sequence", "format"]);
/** A copy that only fills a gap may be typed over; one that always wins may not. */
const workedOut = (c: Column) => Object.entries(c.rules ?? {}).some(([rule, says]) => WORKED_OUT.has(rule) && !(rule === "copy" && (says as { mode?: string }).mode === undefined));
/** Written by Adminium with what an add-on or a payment service says. */
const ANSWERED: Record<string, string[]> = {
  jobs: ["estimates_most"],
  job_parts: ["part_state", "part_got", "part_due", "part_receipt", "hold_until", "let_go"],
  payments: ["provider", "approval_code", "last4", "refunded"],
  job_lines: ["approval_line_id"],
  sealed_codes: ["wiped_at"],
};
/** What Adminium keeps beside a total: how much is left. */
const kept = (table: string) => columnsOf(table).flatMap((c) => (c.rules?.["rollup"] as { balance?: { column: string } } | undefined)?.balance?.column ?? []);
const typed = (table: string, but: string[] = []) =>
  columnsOf(table)
    .filter((c) => c.role === undefined && !kept(table).includes(c.ref) && !workedOut(c) && !(ANSWERED[table] ?? []).includes(c.ref) && !known(table, but).includes(c.ref))
    .map((c) => c.ref);

/** The words of the EU form are not confirmed yet, so no role of the shop offers it. */
const SETTINGS_TYPED: Limit = { writable: typed("settings", ["eu_form_on"]), creatable: typed("settings", ["eu_form_on"]) };

const HAND_SOURCES = ["package", "within_limit", "warranty", "agreed"];
/** Approved work is Adminium's to write: by hand only the other sources, each marked as such. */
const LINES_BY_HAND: Limit = { creatable: typed("job_lines"), creatableValues: { source: HAND_SOURCES, state: ["written"] }, writable: typed("job_lines", ["job_id", "source", "package_line_id", "with_tax"]), writableValues: { state: ["dropped"] } };
/** Of a message that reached nobody only that they were called; the rest is Adminium's. */
const CALLED: Limit = { writable: ["called"] };
const PAID_BY_HAND: Limit = { creatable: typed("payments", ["void_reason", "voided", "back_amount", "back_way"]), creatableValues: { way: ["card", "bank_transfer", "till_receipt"] } };
/** From the bench only a part, and only where nobody has to be asked: within what the customer lets the shop spend, which Adminium adds up, or at the shop's own cost. */
const PART_FROM_BENCH: Limit = {
  creatable: known("job_lines", ["job_id", "source", "type", "title", "quantity", "unit", "price", "part_state", "inventory_item_id"]),
  creatableValues: { source: ["within_limit", "warranty"], type: ["part"] },
};
/** The last day an offer holds is set by whoever sends it: Adminium proposes one, and once it is out the day only moves on. */
const ESTIMATE_TYPED = [...typed("estimates", ["job_id"]), "valid_until"];
/** An answer or an expiry is never typed. */
const ESTIMATE_MOVES = { state: ["draft", "sent", "taken_back"] };

// ── money a technician without prices never sees ─────────────────────────────
const JOB_MONEY = ["price_type", "limit_amount", "limit_gross", "check_fee_agreed", "check_fee_agreed_at", "approved_total", "limit_total", "work_total", "fee_due", "price_total", "price_shown", "to_bill", "covered", "over", "over_pct", "over_fixed"];
const LINE_MONEY = ["price", "tax_rate", "with_tax", "amount", "net", "tax", "gross", "net_price"];
const JOB_LINE_MONEY = [...LINE_MONEY, "approved_gross", "live_gross", "agreed_gross", "limit_gross", "open_gross", "billed"];
const ESTIMATE_MONEY = ["price_type", "max_price", "loan_cost", "fee_agreed", "check_fee", "with_tax", "net", "tax", "total"];
const APPROVAL_MONEY = ["net", "tax", "gross"];
const HANDOVER_MONEY = ["owed_job", "owed_drop_off", "open_amount", "unpaid", "unpaid_reason"];
const DROP_OFF_MONEY = ["billed", "credited", "credited_shown", "paid", "refunded", "balance", "to_give_back"];
const DROP_OFF_CONTACT = ["person_id", "new_name", "new_email", "new_phone", "needs_mail", "reach_phone", "reach_email", "owner_name"];
/** What a technician changes of a job. How it ended goes with Ready; void and left behind are the manager's. */
const BENCH_JOB: Limit = {
  writable: ["state", "technician_id", "planned_minutes", "outcome"],
  writableValues: { state: ["checking", "waiting_approval", "waiting_parts", "to_do", "in_work", "ready"] },
};
const DRAFT = { creatableValues: { state: ["draft"] } };

const BENCH_READS = ["settings", "staff", "closures", "opening_hours", "kinds", "kind_fields", "kind_questions", "checklists", "checklist_items", "packages", "package_lines", "items", "drop_offs", "jobs", ...WRITTEN_AT_WORK, "times", "sealed_codes", "handovers", "estimates", "estimate_lines", "approvals", "approval_lines", "spoken", "job_lines", "job_parts"];
const BENCH_PERMISSIONS = [
  "app:@:staff",
  ...grant(BENCH_READS, "read"),
  // A part is found by its VIN, and a phone by its IMEI: the item's own numbers, never its owner's.
  ...grant(["items", "item_values"], "read_pii"),
  ...grant(["jobs"], "update"),
  ...grant(["accessories", "marks", "job_checks", "findings", "job_notes", "item_values"], "create", "update"),
  ...grant([WISH], "read", "create", "delete"),
  ...grant(["times"], "create", "update"),
  ...grant(["job_parts"], "create", "update"),
  ...grant(["job_lines"], "create"),
  ...grant(["estimates", "estimate_lines"], "create", "update"),
  ...grant(["estimate_lines"], "delete"),
  ...pagesFor(["jobs", "job_parts"]),
];
/** An estimate begun on the bench: the counter prices and sends it. */
const benchLimits = (prices: boolean): Record<string, Limit> => {
  const hide = (table: string, hidden: string[]) => (prices ? {} : { readable: allBut(table, hidden) });
  const estimate = typed("estimates", ["state", "replaces_id", "is_warranty", ...(prices ? [] : ["price_type", "max_price", "loan_cost", "with_tax"]), "remind_again_at"]);
  const line = typed("estimate_lines", prices ? ["with_tax"] : ["price", "tax_rate", "with_tax"]);
  return {
    drop_offs: { readable: allBut("drop_offs", [...DROP_OFF_CONTACT, ...DROP_OFF_MONEY]) },
    jobs: { ...BENCH_JOB, ...hide("jobs", JOB_MONEY) },
    packages: hide("packages", ["price", "price_from"]),
    package_lines: hide("package_lines", ["price"]),
    settings: { readable: allBut("settings", ["check_fee", "online_limit", "invoice_prefix", "credit_prefix", "invoice_first_number", "tax_number", "vat_id", "transfer_holder", "transfer_iban", "transfer_bic", "transfer_account", "transfer_bank_code"]) },
    [WISH]: MY_WISH,
    staff: { readable: allBut("staff", ["phone_answer_limit"]) },
    estimates: { ...hide("estimates", ESTIMATE_MONEY), creatable: [...estimate, "state"], ...DRAFT, writable: estimate },
    estimate_lines: { ...hide("estimate_lines", LINE_MONEY), creatable: line, writable: line, rows: { delete: { reach: "own" } } },
    approvals: { readable: allBut("approvals", ["name", "sent_to", ...(prices ? [] : APPROVAL_MONEY)]) },
    spoken: { readable: allBut("spoken", ["name", "signature"]) },
    approval_lines: hide("approval_lines", ["net", "tax", "gross"]),
    job_lines: { ...hide("job_lines", JOB_LINE_MONEY), ...PART_FROM_BENCH },
    job_parts: { ...hide("job_parts", ["deposit"]), creatable: typed("job_parts", ["deposit"]), writable: typed("job_parts", ["job_id", "job_line_id", "deposit"]) },
    handovers: { readable: allBut("handovers", ["collected_by", "signature", ...(prices ? [] : HANDOVER_MONEY)]) },
    sealed_codes: { readable: allBut("sealed_codes", ["reason_note"]) },
    times: { writable: ["stopped_at"] },
  };
};
const secrets = (limits: Record<string, Limit>) => Object.fromEntries(Object.entries(limits).filter(([, limit]) => Object.keys(limit).length > 0));

// ── counter ──────────────────────────────────────────────────────────────────
const COUNTER_PERMISSIONS = [
  "app:@:staff",
  ...grant(EVERYTHING, "read"),
  ...grant(PERSONAL, "read_pii"),
  ...grant(["people", "items", "drop_offs", "jobs", ...WRITTEN_AT_WORK, "times", "estimates", "estimate_lines", "job_lines", "job_parts", "left_items", "left_notices"], "create", "update"),
  ...grant(["estimate_lines", "job_lines"], "delete"),
  // An answer is noted through Adminium, which writes it as if it were given on the customer's page.
  "answers:@:note",
  ...grant(["signatures", "spoken", "handovers", "invoices", "invoice_lines", "payments"], "create"),
  ...grant([WISH], "create", "delete"),
  // Whoever no message reaches is called, and that is ticked off.
  ...grant(["messages"], "update"),
  "texts:@:read",
  "texts:@:reply",
  ...pagesFor(EVERYTHING.filter((t) => !SHOP.includes(t) && t !== "credits")),
];
const COUNTER_LIMITS: Record<string, Limit> = {
  [WISH]: MY_WISH,
  jobs: { writable: typed("jobs", ["drop_off_id", "quick", "void_reason"]), writableValues: { state: ["checking", "waiting_approval", "waiting_parts", "to_do", "in_work", "ready"] } },
  estimates: { writable: ESTIMATE_TYPED, writableValues: ESTIMATE_MOVES },
  job_lines: LINES_BY_HAND,
  payments: PAID_BY_HAND,
  messages: CALLED,
  times: { writable: ["stopped_at"] },
  // A reminder is the counter's; how it ends is the manager's.
  left_items: { creatable: ["job_id", "shelf", "value", "owner_is", "has_data"], writable: ["shelf", "value", "owner_is", "has_data", "disputed"] },
  left_notices: { creatable: typed("left_notices"), creatableValues: { kind: ["reminder"] }, writable: ["sent_on", "result", "proof"] },
};

// ── manager ──────────────────────────────────────────────────────────────────
const MANAGER_PERMISSIONS = [
  "app:@:staff",
  "privacy:@:people",
  "legal:@:edit",
  // Money goes back only through whoever runs the shop.
  "payments:@:refund",
  ...grant(EVERYTHING, "read"),
  ...grant(PERSONAL, "read_pii"),
  ...grant([...SHOP, "people", "items", "drop_offs", "jobs", ...WRITTEN_AT_WORK, "times", "estimates", "estimate_lines", "job_lines", "job_parts", "left_items", "left_notices", "invoices", "payments"], "create", "update"),
  ...grant([...SHOP.filter((t) => t !== "settings"), "estimate_lines", "job_lines", "times", WISH], "delete"),
  "answers:@:note",
  ...grant(["signatures", "spoken", "handovers", "invoice_lines", "credits", WISH], "create"),
  // A void invoice's line lets go of its work.
  ...grant(["invoice_lines", "messages"], "update"),
  "texts:@:read",
  "texts:@:reply",
  ...pagesFor(EVERYTHING),
];
const MANAGER_LIMITS: Record<string, Limit> = {
  settings: SETTINGS_TYPED,
  [WISH]: ANY_WISH,
  estimates: { writable: ESTIMATE_TYPED, writableValues: ESTIMATE_MOVES },
  job_lines: LINES_BY_HAND,
  messages: CALLED,
  payments: { ...PAID_BY_HAND, writable: ["voided", "void_reason", "refunded", "back_amount", "back_way"] },
  // Taken back once, with its reason: neither is changed afterwards.
  invoices: { writable: ["state", "void_reason"], writableValues: { state: ["void"] }, writableFrom: { state: ["sent"] } },
  invoice_lines: { writable: ["job_line_id", "fee_job_id"] },
  times: { writable: ["started_at", "stopped_at", "corrected_by"] },
};

/** What there is of a part, for whoever puts one on a job, an estimate or a package: its name and how many are free, never what it cost. */
const STOCK = [
  { addOn: "inventory", table: "items", actions: ["read"], limit: { readable: ["id", "name", "sku", "unit", "decimals", "active"] } },
  { addOn: "inventory", table: "stock_points", actions: ["read"], limit: { readable: ["id", "item_id", "place_id", "available"] } },
];

const WRITTEN: { key: string; name: string; names: Record<string, string>; secondFactor?: true; permissions: string[]; tables?: typeof STOCK; limits?: Record<string, Limit> }[] = [
  { key: COUNTER, name: "Counter", names: { "de-DE": "Theke" }, secondFactor: true, permissions: COUNTER_PERMISSIONS, tables: STOCK, limits: COUNTER_LIMITS },
  { key: TECHNICIAN, name: "Technician", names: { "de-DE": "Werkstatt" }, permissions: BENCH_PERMISSIONS, tables: STOCK, limits: secrets(benchLimits(false)) },
  { key: TECHNICIAN_PRICES, name: "Technician with prices", names: { "de-DE": "Werkstatt mit Preisen" }, permissions: BENCH_PERMISSIONS, tables: STOCK, limits: secrets(benchLimits(true)) },
  { key: MANAGER, name: "Shop manager", names: { "de-DE": "Leitung" }, secondFactor: true, permissions: MANAGER_PERMISSIONS, tables: STOCK, limits: MANAGER_LIMITS },
  { key: SET_UP, name: "Set-up", names: { "de-DE": "Einrichtung" }, permissions: ["app:@:staff", "legal:@:edit", ...grant(SHOP, "read", "create", "update"), ...grant(SHOP.filter((t) => t !== "settings"), "delete"), ...grant([WISH], "read", "create", "delete"), ...pagesFor(SHOP)], tables: STOCK, limits: { settings: SETTINGS_TYPED, [WISH]: ANY_WISH } },
  // Beside another role. What it opens comes with sealed values; until then it opens the staff screens and no more.
  { key: CODES, name: "May show codes", names: { "de-DE": "Darf Codes zeigen" }, secondFactor: true, permissions: ["app:@:staff", ...grant(["sealed_codes"], "read")] },
];

/** Whoever writes a table whole writes every column but those Adminium works out. */
export const ROLES = WRITTEN.map((role) => {
  const limits: Record<string, Limit> = { ...role.limits };
  for (const { ref } of TABLES) {
    for (const [action, list] of [["create", "creatable"], ["update", "writable"]] as const) {
      if (!role.permissions.includes(`table:@${ref}:${action}`) || limits[ref]?.[list] !== undefined) continue;
      limits[ref] = { ...limits[ref], [list]: typed(ref) };
    }
  }
  return { ...role, ...(Object.keys(limits).length === 0 ? {} : { limits }) };
});
