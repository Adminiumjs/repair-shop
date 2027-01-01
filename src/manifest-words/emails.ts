/**
 * The shop's mails, one a kind, in every language that is written (`translations/mail`).
 *
 * The layout stands here once; a language is only its words, so none can lose a block another has. A mark such as `{N}` is
 * filled from the row the mail is about, so a translator never types a variable. No mail carries the customer's own words,
 * photos, an identifier, another person's name or an internal note.
 */
import { GUARANTEE_NOTICE, noticeLanguageOf, noticeLink } from "@adminiumjs/legal-kit";

import { LOCALES, type Labels, type Tag } from "../manifest/labels.ts";
import { LEADS, MAIL_KINDS, templateKey } from "../manifest/message-kinds.ts";
import { MAIL_WORDS } from "./words.ts";

interface Block { block: string; id: string; data: Record<string, unknown>; showWhen?: { var: string }; otherwise?: string }
type Marks = Record<string, string>;
type Fact = [label: string, value: string];
/** A mail's words in one language: a label, or a sentence with its marks filled. */
interface Words {
  tag: Tag;
  label: (key: string) => string;
  say: (part: string) => string;
}
interface Layout {
  marks: Marks;
  /** Lines of the small table under the first sentence. */
  facts?: Fact[];
  /** Rows of a child table: the jobs of a drop-off, the lines of an answer. */
  rows?: { link: string; table: string; via: string; title: string; amount?: string; meta?: string; orderBy?: string };
  /** What staff wrote to the customer on purpose. */
  body?: string;
  /** An invoice can be paid online: the button shows while there is a link to pay by. */
  pay?: true;
  /** The paper the Invoices add-on draws for it: attached where the shop has that add-on. */
  paper?: { kind: string; link: string };
  /** What stands between the facts and the button, where a mail holds more than a table of facts. */
  more?: (w: Words) => Block[];
}

/** Goes only while this variable holds something, or only while it holds nothing. */
const only = (name: string) => ({ onlyWith: name });
const text = (id: string, para: string, data: Record<string, unknown> = {}, var_?: string): Block => ({ block: "email.text", id, data: { paras: [para], ...data }, ...(var_ === undefined ? {} : { showWhen: { var: var_ } }) });
const facts = (id: string, lines: readonly Fact[], data: Record<string, unknown> = {}, var_?: string): Block => ({ block: "email.tax-breakdown", id, data: { lines: lines.map(([label, amount]) => ({ label, amount })), ...data }, ...(var_ === undefined ? {} : { showWhen: { var: var_ } }) });
const OPEN = "invoice.to_pay";
/** The way to the customer's own page: empty where nobody outside reaches the shop's Adminium. */
const LINK = "status_link";
/**
 * The mail is the invoice: who sells and who buys, each line, the VAT of each rate, and how to pay. With the
 * Invoices add-on the same invoice hangs on it as a PDF.
 */
const sellerIn = ({ label }: Words): Block[] => [
  { block: "email.two-col", id: "parties", data: { a: "{{practice.shop_name}}\n{{practice.street|}}\n{{practice.city|}}", b: `${label("buyer")}\n{{invoice.buyer_name|}}\n{{invoice.buyer_address|}}\n{{invoice.buyer_tax_id|}}` } },
  text("tax-number", `${label("taxNumber")}: {{invoice.tax_number}}`, only("invoice.tax_number")),
  text("vat-id", `${label("vatId")}: {{invoice.vat_id}}`, only("invoice.vat_id")),
  text("order", `${label("order")}: {{invoice.order_number}}`, only("invoice.order_number")),
  text("reference", `${label("reference")}: {{invoice.buyer_reference}}`, only("invoice.buyer_reference")),
];
/** Net and VAT at each rate that `table` holds, and over all of them where there is more than one. */
const ratesIn = ({ label }: Words, table: "invoice" | "credit", holds: (n: number) => string): Block[] => [
  ...[1, 2, 3].map((n) => facts(`rate-${String(n)}`, [[`${label("net")}, ${label("tax")} {{${table}.rate_${String(n)}.percent}}`, `{{${table}.net_${String(n)}.money}}`], [`${label("tax")} {{${table}.rate_${String(n)}.percent}}`, `{{${table}.tax_${String(n)}.money}}`]], only(holds(n)))),
  // With one rate its lines above are the sums already.
  facts("sums", [[label("net"), `{{${table}.net.money}}`], [label("taxAll"), `{{${table}.tax.money}}`]], only(`${table}.more_rates`)),
];
const invoiceIn = (words: Words): Block[] => {
  const { label, say } = words;
  return [
  facts("service-days", [[label("service"), "{{invoice.service_from|}} – {{invoice.service_to|}}"]], only("invoice.more_days")),
  facts("service-day", [[label("service"), "{{invoice.service_to|}}"]], only("invoice.one_day")),
  ...sellerIn(words),
  { block: "email.rows", id: "lines", data: { from: { link: "invoice", table: "invoice_lines", via: "invoice_id", orderBy: "position", limit: 50, where: { column: "kind", in: ["line", "check_fee", "credit"] } }, row: { title: "{{row.title|}}", meta: `{{row.quantity.number}} × {{row.price.money}} · ${label("tax")} {{row.tax_rate.percent}} · ${label("net")} {{row.net.money}}`, amount: "{{row.gross.money}}" } } },
  { block: "email.rows", id: "notes", data: { from: { link: "invoice", table: "invoice_lines", via: "invoice_id", orderBy: "position", limit: 10, where: { column: "kind", in: ["note"] } }, row: { title: "{{row.title|}}" } } },
  ...ratesIn(words, "invoice", (n) => `invoice.rate_${String(n)}`),
  facts("total", [[label("total"), "{{invoice.total.money}}"]]),
  text("settled", say("settled"), { onlyWithout: OPEN }),
  text("please", say("please"), only(OPEN)),
  facts("iban", [[label("holder"), "{{practice.transfer_holder|}}"], [label("iban"), "{{practice.transfer_iban}}"]], only("practice.by_iban"), OPEN),
  facts("bic", [[label("bic"), "{{practice.transfer_bic}}"]], only("practice.by_bic"), OPEN),
  facts("account", [[label("holder"), "{{practice.transfer_holder|}}"], [label("account"), "{{practice.transfer_account}}"], [label("bankCode"), "{{practice.transfer_bank_code|}}"]], only("practice.by_number"), OPEN),
  ];
};
/** A credit note is as complete as its invoice: its own number, what it corrects, the VAT at each rate, and what it changes. */
const creditIn = (words: Words): Block[] => {
  const { label, say } = words;
  return [
    ...sellerIn(words),
    ...ratesIn(words, "credit", (n) => `credit.has_${String(n)}`),
    facts("total", [[label("total"), "{{credit.amount.money}}"]]),
    facts("open", [[label("open"), `{{${OPEN}.money}}`]], only(OPEN)),
    facts("return", [[label("back"), "{{invoice.to_return.money}}"]], only("invoice.to_return")),
    text("settled", say("settled"), { onlyWithout: OPEN }),
  ];
};
/** Money that went back: heard from the payment service, or given by hand. */
const backIn = ({ label }: Words): Block[] => [
  facts("back", [[label("back"), "{{money_event.amount.money}}"]], only("money_event.amount")),
  facts("by-hand", [[label("back"), "{{payment.back_amount.money}}"], [label("how"), "{{payment.back_way.label}}"]], only("payment.back_amount")),
];
/** Paid in part, the receipt says what is open yet. */
const openIn = ({ label }: Words): Block[] => [facts("open", [[label("open"), `{{${OPEN}.money}}`]], only(OPEN))];

/** The hours in words, where the shop wrote any. */
const hoursIn = ({ label }: Words): Block[] => [facts("hours", [[label("hours"), "{{practice.hours_text}}"]], only("practice.hours_text"))];

/** The EU's notice on the legal guarantee, by its name and its address: where the shop is in the EU and the estimate has a part in it. */
const guaranteeIn = ({ tag }: Words): Block[] => [text("guarantee", `${GUARANTEE_NOTICE[tag].name}: ${noticeLink(noticeLanguageOf(tag))}`, only("practice.in_eu"), "estimate.has_parts")];

const COMMON: Marks = { "{SHOP}": "{{appName}}", "{NAME}": "{{recipient.name}}", "{PHONE}": "{{practice.phone|}}" };
const SLOT: Layout = { marks: { "{DAY}": "{{drop_off.slot_at.date}}" } };
const JOB: Layout = { marks: { "{N}": "{{job.number}}", "{ITEM}": "{{job.title_theirs}}", "{DAY}": "{{job.promised_at.date}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"]] };
const ESTIMATE: Layout = { marks: { "{N}": "{{job.number}}", "{ITEM}": "{{job.title_theirs}}", "{TOTAL}": "{{estimate.total.money}}", "{UNTIL}": "{{estimate.valid_until}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"], ["total", "{TOTAL}"], ["valid", "{UNTIL}"]], rows: { link: "estimate", table: "estimate_lines", via: "estimate_id", title: "{{row.title}}", meta: "{{row.note|}}", amount: "{{row.gross.money}}", orderBy: "position" }, more: guaranteeIn };

export const LAYOUTS: Record<string, Layout> = {
  slot_requested: SLOT,
  slot_booked: SLOT,
  slot_declined: { marks: { ...SLOT.marks, "{REASON}": "{{drop_off.reason}}" } },
  slot_reminder: SLOT,
  received: { marks: { "{N}": "{{drop_off.number}}" }, facts: [["dropOff", "{N}"]], rows: { link: "drop_off", table: "jobs", via: "drop_off_id", title: "{{row.title_theirs}}", meta: "{{row.number}}", amount: "{{row.promised_at.date}}" } },
  approve: ESTIMATE,
  approve_reminder: ESTIMATE,
  approve_again: ESTIMATE,
  answer_receipt: {
    marks: { "{N}": "{{job.number}}", "{TOTAL}": "{{answer.gross.money}}", "{HOW}": "{{answer.channel.label}}", "{WHEN}": "{{answer.said_at.date}}, {{answer.said_at.time}}" },
    facts: [["job", "{N}"], ["how", "{HOW}"], ["when", "{WHEN}"], ["approved", "{TOTAL}"]],
    rows: { link: "answer", table: "approval_lines", via: "approval_id", title: "{{row.title}}", meta: "{{row.chosen}}", amount: "{{row.gross.money}}" },
  },
  waiting: JOB,
  day_moved: { ...JOB, facts: [["job", "{N}"], ["item", "{ITEM}"], ["newDay", "{DAY}"]] },
  ready: { marks: { ...JOB.marks, "{TOTAL}": "{{job.price_total.money}}", "{HOW}": "{{job.outcome.label}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"], ["outcome", "{HOW}"], ["total", "{TOTAL}"]], more: hoursIn },
  left_1: JOB,
  left_2: JOB,
  left_3: JOB,
  left_notice: { ...JOB, body: "{{notice.body}}" },
  invoice_sent: { marks: { "{N}": "{{invoice.number}}", "{TOTAL}": "{{invoice.total.money}}", "{DUE}": "{{invoice.due_on}}", "{OPEN}": "{{invoice.to_pay.money}}" }, facts: [["invoice", "{N}"], ["date", "{{invoice.issued_on}}"]], more: invoiceIn, pay: true, paper: { kind: "invoice", link: "invoice" } },
  payment_receipt: { marks: { "{N}": "{{invoice.number}}", "{TOTAL}": "{{payment.amount.money}}", "{HOW}": "{{payment.way.label}}" }, facts: [["invoice", "{N}"], ["paid", "{TOTAL}"], ["how", "{HOW}"]], more: openIn },
  refund: { marks: { "{N}": "{{invoice.number}}" }, facts: [["invoice", "{N}"]], more: backIn },
  credit_note: { marks: { "{N}": "{{invoice.number}}", "{NOTE}": "{{credit.number}}" }, facts: [["credit", "{NOTE}"], ["date", "{{credit.created_at.date}}"], ["invoice", "{N}"], ["why", "{{credit.reason}}"]], more: creditIn, paper: { kind: "credit-note", link: "credit" } },
  shop_writes: { ...JOB, body: "{{note.body}}" },
  collected: { marks: { "{N}": "{{job.number}}", "{ITEM}": "{{job.title_theirs}}", "{UNTIL}": "{{handover.warranty_until}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"], ["warranty", "{UNTIL}"]] },
  link_again: JOB,
};

/** In a sentence that runs from right to left a phone number keeps its own direction, or its groups are read backwards. */
const RIGHT_TO_LEFT: Marks = { "{PHONE}": `\u2066${COMMON["{PHONE}"]!}\u2069` };
export const fill = (text: string, marks: Marks, tag: Tag): string => text.replace(/\{[A-Z]+\}/g, (mark) => marks[mark] ?? (tag.startsWith("ar") ? RIGHT_TO_LEFT[mark] : undefined) ?? COMMON[mark] ?? mark);

function letter(kind: string, tag: Tag) {
  const w = MAIL_WORDS[tag];
  const layout = LAYOUTS[kind]!;
  const say = (part: string) => fill(w[`${kind}.${part}`]!, layout.marks, tag);
  // A language still to be written says a label in English.
  const label = (key: string) => (w[`label.${key}`] ?? MAIL_WORDS["en-US"][`label.${key}`])!;
  const blocks: Block[] = [
    { block: "email.heading", id: "heading", data: { text: say("heading") } },
    { block: "email.text", id: "body", data: { paras: [say("body")] } },
  ];
  if (layout.body !== undefined) blocks.push({ block: "email.text", id: "words", data: { paras: [layout.body] } });
  if (layout.facts !== undefined) blocks.push({ block: "email.tax-breakdown", id: "facts", data: { lines: layout.facts.map(([key, value]) => ({ label: label(key), amount: fill(value, layout.marks, tag) })) } });
  if (layout.rows !== undefined) {
    const { link, table, via, orderBy = "id", ...row } = layout.rows;
    blocks.push({ block: "email.rows", id: "rows", data: { from: { link, table, via, orderBy, limit: 30 }, row } });
  }
  if (LEADS.includes(kind)) {
    // An estimate is answered on the page; where there is no way to it, by a call.
    if (kind.startsWith("approve")) for (const [key, when] of [["online", "onlyWith"], ["call", "onlyWithout"]] as const) if (w[`page.${key}`] !== undefined) blocks.push(text(key, fill(w[`page.${key}`]!, layout.marks, tag), { [when]: LINK }));
    blocks.push({ block: "email.button", id: "page", data: { label: label(kind.startsWith("approve") ? "answer" : "page"), url: `{{${LINK}}}` }, showWhen: { var: LINK } });
  }
  if (layout.more !== undefined) blocks.push(...layout.more({ tag, label, say }));
  if (layout.paper !== undefined) blocks.push(text("attached", say("attached"), { withAttachment: true }));
  if (layout.pay === true) blocks.push({ block: "email.button", id: "pay", data: { label: label("payNow"), url: "{{pay_url}}" }, showWhen: { var: "pay_url" } });
  return {
    subject: say("subject"),
    preheader: say("preheader"),
    blocks,
    footer: "{{appName}} · {{practice.street|}} · {{practice.city|}} · {{practice.phone|}}",
  };
}
/** The languages a mail is written in: a language with a kind's words missing is left out, and Adminium sends the English one. */
const writtenIn = (kind: string) => LOCALES.filter((tag) => ["subject", "preheader", "heading", "body"].every((part) => MAIL_WORDS[tag][`${kind}.${part}`] !== undefined));

export const emailTemplates = (l: (label: string) => Labels) =>
  MAIL_KINDS.map(({ kind, name }) => ({ key: templateKey(kind), name: l(name), ...(LAYOUTS[kind]!.paper === undefined ? {} : { attach: { ...LAYOUTS[kind]!.paper, optional: true } }), locales: Object.fromEntries(writtenIn(kind).map((tag) => [tag, letter(kind, tag)])) }));
