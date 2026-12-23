/** The app's pages in the dashboard: plain pages over the tables, for whoever runs the server and for what no screen covers. */
import { l, titles } from "./labels.ts";

export const NAV_GROUPS = [
  { key: "counter", label: l("Counter"), order: 1 },
  { key: "bench", label: l("Workshop"), order: 2 },
  { key: "money", label: l("Money"), order: 3 },
  { key: "shop", label: l("The shop"), order: 4 },
];

type Field = Record<string, unknown>;
const f = (column: string, control?: string): Field => ({ column, ...(control === undefined ? {} : { control }) });
const title = (column: string): Field => ({ column, control: "title", span: 2 });
const wide = (column: string): Field => ({ column, control: "textarea", span: 2 });
const yes = (column: string): Field => f(column, "toggle-row");
const ref = (column: string) => f(column, "reference");
const sel = (column: string) => f(column, "select");
const when = (column: string) => f(column, "datetime");
const day = (column: string) => f(column, "date");
const num = (column: string) => f(column, "number");
const sumOf = (column: string) => f(column, "currency");

interface Spec { ref: string; title: string; group: string; icon: string; order: number; table: string; fields: Field[] }
const page = (key: string, name: string, group: string, icon: string, order: number, table: string, fields: Field[]): Spec => ({ ref: `rep-${key}`, title: name, group, icon, order, table, fields });

const SPECS: Spec[] = [
  page("drop-offs", "Drop-offs", "counter", "inbox", 1, "drop_offs", [ref("person_id"), sel("source"), sel("state"), when("slot_at"), f("item_words"), wide("fault_words"), sel("relation"), wide("reason")]),
  page("customers", "Customers", "counter", "users", 2, "people", [title("name"), f("company"), f("email", "email"), f("phone"), f("street"), f("zip"), f("city"), sel("channel"), yes("business"), f("tax_id"), wide("note")]),
  page("items", "Items", "counter", "package", 3, "items", [title("public_name"), ref("person_id"), ref("kind_id"), f("make"), f("model"), f("colour"), f("identifier"), f("identifier2"), day("next_check_on"), yes("archived")]),
  page("messages", "Messages", "counter", "mail", 4, "messages", [sel("kind"), ref("person_id"), f("to_address"), sel("state"), when("due_at"), when("sent_at"), f("error")]),
  page("jobs", "Jobs", "bench", "wrench", 1, "jobs", [ref("drop_off_id"), ref("item_id"), ref("kind_id"), sel("state"), sel("outcome"), wide("fault"), f("public_title"), ref("technician_id"), sel("priority"), when("promised_at"), num("planned_minutes"), sel("price_type")]),
  page("parts", "Parts of jobs", "bench", "cog", 2, "job_parts", [title("title"), ref("job_id"), num("qty"), sel("state"), yes("here"), day("part_due"), sel("old_part")]),
  page("estimates", "Estimates", "bench", "file-text", 3, "estimates", [ref("job_id"), sel("kind"), sel("price_type"), sel("state"), wide("intro"), day("valid_until")]),
  page("answers", "Answers", "bench", "check-check", 4, "approvals", [ref("job_id"), ref("estimate_id"), sel("kind"), sel("channel"), when("said_at"), wide("question")]),
  page("talks", "Notes of talks", "bench", "message-square", 9, "spoken", [ref("job_id"), sel("kind"), sel("channel"), when("said_at"), wide("words")]),
  page("invoices", "Invoices", "money", "receipt", 1, "invoices", [ref("drop_off_id"), ref("job_id"), ref("person_id"), sel("state"), f("buyer_name"), wide("buyer_address"), wide("void_reason")]),
  page("payments", "Payments", "money", "credit-card", 2, "payments", [ref("invoice_id"), sumOf("amount"), sel("way"), f("till_receipt_no"), when("paid_at"), yes("voided"), wide("void_reason")]),
  page("credits", "Credit notes", "money", "undo-2", 3, "credits", [ref("invoice_id"), sumOf("amount"), f("reason"), ref("payment_id")]),
  page("left", "Items not collected", "money", "archive", 4, "left_items", [ref("job_id"), f("shelf"), sumOf("value"), sel("owner_is"), yes("has_data"), yes("disputed"), sel("closed_how"), wide("closed_note")]),
  page("kinds", "Kinds of item", "shop", "shapes", 1, "kinds", [title("key"), f("icon"), num("position"), yes("active"), yes("has_check_step"), yes("has_approval_step"), yes("has_parts_step"), yes("clock_on")]),
  page("packages", "Packages", "shop", "layers", 2, "packages", [title("key"), ref("kind_id"), sumOf("price"), yes("price_from"), num("minutes"), num("warranty_months"), yes("quick"), yes("active")]),
  page("team", "Team", "shop", "id-card", 3, "staff", [title("name"), f("user_id"), f("role_note"), yes("active"), sumOf("phone_answer_limit")]),
  page("hours", "Opening hours", "shop", "clock", 4, "opening_hours", [sel("weekday"), yes("open"), f("opens"), f("closes")]),
  page("closed-days", "Closed days", "shop", "calendar-x", 5, "closures", [title("reason"), day("from_on"), day("to_on"), yes("active")]),
  page("settings", "Shop settings", "shop", "settings", 6, "settings", [title("shop_name"), f("street"), f("city"), f("country"), f("phone"), f("reply_to", "email"), f("tax_number"), f("vat_id"), num("tax_rate"), yes("prices_with_tax"), f("invoice_prefix"), num("invoice_first_number"), f("credit_prefix")]),
];

export const pages = (): unknown[] =>
  SPECS.map((spec) => ({
    ref: spec.ref,
    template: "page-crud",
    title: { key: `mft.${spec.ref.replaceAll("-", ".")}`, fallback: spec.title },
    titles: titles(spec.title),
    nav: { group: spec.group, icon: spec.icon, order: spec.order },
    bindings: { rows: spec.table },
    config: { form: { v: 2, sections: [{ id: "s1", fields: spec.fields }] } },
  }));
export const PAGE_TABLES: Record<string, string> = Object.fromEntries(SPECS.map((spec) => [spec.ref, spec.table]));
