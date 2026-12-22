/**
 * The shop's mails, one a kind, in every language that is written (`translations/mail`).
 *
 * The layout stands here once; a language is only its words, so none can lose a block another has. A mark such as `{N}` is
 * filled from the row the mail is about, so a translator never types a variable. No mail carries the customer's own words,
 * photos, an identifier, another person's name or an internal note.
 */
import { LOCALES, type Labels, type Tag } from "../manifest/labels.ts";
import { MAIL_KINDS, templateKey } from "../manifest/message-kinds.ts";
import { MAIL_WORDS } from "./words.ts";

interface Block { block: string; id: string; data: Record<string, unknown>; showWhen?: { var: string }; otherwise?: string }
type Marks = Record<string, string>;
type Fact = [label: string, value: string];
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
}

const COMMON: Marks = { "{SHOP}": "{{appName}}", "{FIRST}": "{{recipient.first_name}}", "{HOURS}": "{{practice.hours_text|}}", "{PHONE}": "{{practice.phone|}}" };
const SLOT: Layout = { marks: { "{DAY}": "{{drop_off.slot_at.date}}" } };
const JOB: Layout = { marks: { "{N}": "{{job.number}}", "{ITEM}": "{{job.public_title}}", "{DAY}": "{{job.promised_at.date}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"]] };
const ESTIMATE: Layout = { marks: { "{N}": "{{job.number}}", "{ITEM}": "{{job.public_title}}", "{TOTAL}": "{{estimate.total.money}}", "{UNTIL}": "{{estimate.valid_until}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"], ["total", "{TOTAL}"], ["valid", "{UNTIL}"]], rows: { link: "estimate", table: "estimate_lines", via: "estimate_id", title: "{{row.title}}", meta: "{{row.note|}}", amount: "{{row.gross.money}}", orderBy: "position" } };

export const LAYOUTS: Record<string, Layout> = {
  slot_requested: SLOT,
  slot_booked: SLOT,
  slot_declined: { marks: { ...SLOT.marks, "{REASON}": "{{drop_off.reason}}" } },
  slot_reminder: SLOT,
  received: { marks: { "{N}": "{{drop_off.number}}" }, facts: [["dropOff", "{N}"]], rows: { link: "drop_off", table: "jobs", via: "drop_off_id", title: "{{row.public_title}}", meta: "{{row.number}}", amount: "{{row.promised_at.date}}" } },
  approve: ESTIMATE,
  approve_reminder: ESTIMATE,
  approve_again: ESTIMATE,
  answer_receipt: {
    marks: { "{N}": "{{job.number}}", "{TOTAL}": "{{answer.approved_total.money}}", "{HOW}": "{{answer.channel.label}}", "{WHEN}": "{{answer.created_at.date}}, {{answer.created_at.time}}" },
    facts: [["job", "{N}"], ["how", "{HOW}"], ["when", "{WHEN}"], ["approved", "{TOTAL}"]],
    rows: { link: "answer", table: "approval_lines", via: "approval_id", title: "{{row.title}}", meta: "{{row.chosen}}", amount: "{{row.gross.money}}" },
  },
  waiting: JOB,
  day_moved: { ...JOB, facts: [["job", "{N}"], ["item", "{ITEM}"], ["newDay", "{DAY}"]] },
  ready: { marks: { ...JOB.marks, "{TOTAL}": "{{job.work_total.money}}", "{HOW}": "{{job.outcome.label}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"], ["outcome", "{HOW}"], ["total", "{TOTAL}"], ["hours", "{HOURS}"]] },
  left_1: JOB,
  left_2: JOB,
  left_3: JOB,
  left_notice: { ...JOB, body: "{{notice.body}}" },
  invoice_sent: { marks: { "{N}": "{{invoice.number}}", "{TOTAL}": "{{invoice.total.money}}", "{DUE}": "{{invoice.due_on}}" }, facts: [["invoice", "{N}"], ["total", "{TOTAL}"], ["due", "{DUE}"]], pay: true },
  payment_receipt: { marks: { "{N}": "{{invoice.number}}", "{TOTAL}": "{{payment.amount.money}}", "{HOW}": "{{payment.way.label}}" }, facts: [["invoice", "{N}"], ["paid", "{TOTAL}"], ["how", "{HOW}"]] },
  refund: { marks: { "{N}": "{{invoice.number}}" }, facts: [["invoice", "{N}"]] },
  shop_writes: { ...JOB, body: "{{note.body}}" },
  collected: { marks: { "{N}": "{{job.number}}", "{ITEM}": "{{job.public_title}}", "{UNTIL}": "{{handover.warranty_until}}" }, facts: [["job", "{N}"], ["item", "{ITEM}"], ["warranty", "{UNTIL}"]] },
  link_again: JOB,
};

export const fill = (text: string, marks: Marks): string => text.replace(/\{[A-Z]+\}/g, (mark) => marks[mark] ?? COMMON[mark] ?? mark);

function letter(kind: string, tag: Tag) {
  const w = MAIL_WORDS[tag];
  const layout = LAYOUTS[kind]!;
  const say = (part: string) => fill(w[`${kind}.${part}`]!, layout.marks);
  const label = (key: string) => w[`label.${key}`]!;
  const blocks: Block[] = [
    { block: "email.heading", id: "heading", data: { text: say("heading") } },
    { block: "email.text", id: "body", data: { paras: [say("body")] } },
  ];
  if (layout.body !== undefined) blocks.push({ block: "email.text", id: "words", data: { paras: [layout.body] } });
  if (layout.facts !== undefined) blocks.push({ block: "email.tax-breakdown", id: "facts", data: { lines: layout.facts.map(([key, value]) => ({ label: label(key), amount: fill(value, layout.marks) })) } });
  if (layout.rows !== undefined) {
    const { link, table, via, orderBy = "id", ...row } = layout.rows;
    blocks.push({ block: "email.rows", id: "rows", data: { from: { link, table, via, orderBy, limit: 30 }, row } });
  }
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
  MAIL_KINDS.map(({ kind, name }) => ({ key: templateKey(kind), name: l(name), locales: Object.fromEntries(writtenIn(kind).map((tag) => [tag, letter(kind, tag)])) }));
