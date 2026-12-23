/**
 * A message as the customer reads it: the shop's own templates, filled from the rows it is about. The same words and marks
 * go into Adminium, so a mail here says what the real one says.
 *
 * Demo build only.
 */
import type { Row } from "../data/rows.ts";
import { yes } from "../data/rows.ts";
import type { World } from "../data/world.ts";
import { formatFor, type Format } from "../i18n/format.ts";
import { templateKey } from "../manifest/message-kinds.ts";
import { OUTBOX } from "../manifest/outbox.ts";
import { TABLES } from "../manifest/tables.ts";
import { emailTemplates } from "../manifest-words/emails.ts";
import { textTemplates } from "../manifest-words/texts.ts";
import { demoWord } from "./words.ts";

export interface Line {
  title: string;
  meta: string;
  amount: string;
}
export type Part = { is: "heading"; text: string } | { is: "sides"; sides: string[][] } | { is: "text"; paras: string[] } | { is: "facts"; lines: { label: string; value: string }[] } | { is: "rows"; lines: Line[] };
export type Letter = { by: "mail"; subject: string; parts: Part[]; footer: string } | { by: "text"; body: string };

const same = (label: string) => ({ "en-US": label });
const MAILS = new Map(emailTemplates(same).map((t) => [t.key, t.locales as Record<string, { subject: string; footer: string; blocks: { block: string; id: string; data: Record<string, unknown>; showWhen?: { var: string } }[] }>]));
const TEXTS = new Map(textTemplates(same).map((t) => [t.key, t.locales as Record<string, { body: string }>]));
const HOUSE = { id: "post", name: "The post", roles: [] };
const columnOf = (table: string, column: string) => TABLES.find((t) => t.ref === table)?.columns.find((c) => c.ref === column);

/** A mail keeps asking for what was open when it went, also once that is paid. */
function asSent(world: World, message: Row, invoice: Row): Row {
  const sent = Date.parse(String(message["sent_at"] ?? message["created_at"]));
  if (invoice["state"] !== "sent" || Number.isNaN(sent)) return invoice;
  const paid = world.read(HOUSE, "payments").filter((p) => String(p["invoice_id"]) === String(invoice["id"]) && Date.parse(String(p["paid_at"])) <= sent).reduce((sum, p) => sum + Number(p["amount"]), 0);
  const open = Math.round((Number(invoice["total"]) - paid) * 100) / 100;
  return { ...invoice, to_pay: open > 0 ? open : null };
}
/** What stands behind a mark's first word: the shop, the customer, or a row the message is linked to. */
function rowBehind(world: World, message: Row, word: string): { table: string; row: Row } | null {
  if (word === "practice") return { table: "settings", row: world.read(HOUSE, "settings")[0] ?? {} };
  const column = word === "recipient" ? OUTBOX.recipient.via : (OUTBOX.links as Record<string, string>)[word];
  const table = column === undefined ? undefined : columnOf("messages", column)?.references;
  const row = table === undefined ? undefined : world.read(HOUSE, table).find((r) => String(r["id"]) === String(message[column!]));
  if (row !== undefined) return { table: table!, row: word === "invoice" ? asSent(world, message, row) : row };
  if (word !== "recipient") return null;
  // Asked for on the slot page: nobody is on file yet, only a name as typed.
  const { via, name } = OUTBOX.recipient.fallback;
  const asked = world.read(HOUSE, "drop_offs").find((r) => String(r["id"]) === String(message[via]));
  return asked === undefined ? null : { table: "people", row: { name: asked[name] } };
}
const numberText = (locale: string, v: unknown, style: "decimal" | "percent" = "decimal"): string =>
  new Intl.NumberFormat(locale.startsWith("ar") ? `${locale}-u-nu-latn` : locale, { style, maximumFractionDigits: 4 }).format(Number(v));
function said(f: Format, locale: string, table: string, row: Row, path: readonly string[]): string {
  const [column, as] = path;
  const v = row[column!];
  if (column === "first_name" && v === undefined) return String(row["name"] ?? "").split(" ")[0]!;
  if (v === null || v === undefined || v === "") return "";
  const c = columnOf(table, column!);
  if (as === "money") return f.money(Number(v));
  if (as === "number") return numberText(locale, v);
  if (as === "percent") return numberText(locale, Number(v) / 100, "percent");
  if (as === "date") return f.date(String(v));
  if (as === "time") return f.time(String(v));
  const labels = (c?.rules?.["enumLabels"] as { labels: Record<string, Record<string, string>> } | undefined)?.labels[String(v)];
  if (as === "label" || labels !== undefined) return labels?.[locale] ?? labels?.["en-US"] ?? String(v);
  if (c?.type === "date") return f.date(String(v));
  return c?.type === "bool" ? demoWord(locale, yes(v) ? "demo.yes" : "demo.no") : String(v);
}

export function letterOf(world: World, message: Row, locale: string): Letter | null {
  const kind = String(message["kind"]);
  const key = templateKey(kind);
  const language = String(message["language"] ?? locale);
  const f = formatFor(language, world.zone, "EUR");
  const shop = world.read(HOUSE, "settings")[0] ?? {};
  const fill = (text: string, own?: { table: string; row: Row }): string =>
    text.replace(/\{\{([^}|]+)(?:\|([^}]*))?\}\}/g, (_, mark: string, or: string | undefined) => {
      const [word, ...path] = mark.trim().split(".");
      if (word === "appName") return String(shop["shop_name"] ?? "");
      const at = word === "row" ? own : rowBehind(world, message, word!);
      return (at == null ? "" : said(f, language, at.table, at.row, path)) || (or ?? "");
    });
  if (kind.endsWith("_text")) {
    const words = TEXTS.get(key);
    const text = words?.[language] ?? words?.["en-US"];
    return text === undefined ? null : { by: "text", body: fill(text.body) };
  }
  const words = MAILS.get(key);
  const mail = words?.[language] ?? words?.["en-US"];
  if (mail === undefined) return null;
  const parts: Part[] = [];
  // As Adminium does: a block may go only while a variable holds something, or only while it holds nothing.
  const holds = (name: unknown): boolean => fill(`{{${String(name)}}}`).trim() !== "";
  for (const { block, data, showWhen } of mail.blocks) {
    if ((data["onlyWith"] !== undefined && !holds(data["onlyWith"])) || (data["onlyWithout"] !== undefined && holds(data["onlyWithout"])) || (showWhen !== undefined && !holds(showWhen.var))) continue;
    if (block === "email.heading") parts.push({ is: "heading", text: fill(String(data["text"])) });
    else if (block === "email.text") parts.push({ is: "text", paras: (data["paras"] as string[]).flatMap((p) => fill(p).split("\n\n")) });
    else if (block === "email.two-col") parts.push({ is: "sides", sides: [data["a"], data["b"]].map((side) => fill(String(side)).split("\n").filter((line) => line.trim() !== "")) });
    else if (block === "email.tax-breakdown") parts.push({ is: "facts", lines: (data["lines"] as { label: string; amount: string }[]).map((l) => ({ label: fill(l.label), value: fill(l.amount) })) });
    else if (block === "email.rows") {
      const { link, table, via, orderBy, where } = data["from"] as { link: string; table: string; via: string; orderBy: string; where?: { column: string; in: string[] } };
      const row = data["row"] as { title: string; meta?: string; amount?: string };
      const column = (OUTBOX.links as Record<string, string>)[link]!;
      const list = world.read(HOUSE, table).filter((r) => String(r[via] ?? "") === String(message[column] ?? "") && (where === undefined || where.in.includes(String(r[where.column])))).sort((a, b) => Number(a[orderBy] ?? a["id"]) - Number(b[orderBy] ?? b["id"]) || Number(a["id"]) - Number(b["id"]));
      const say = (text: string | undefined, r: Row) => (text === undefined ? "" : fill(text, { table, row: r }));
      if (list.length > 0) parts.push({ is: "rows", lines: list.map((r) => ({ title: say(row.title, r), meta: say(row.meta, r), amount: say(row.amount, r) })) });
    }
  }
  return { by: "mail", subject: fill(mail.subject), parts, footer: fill(mail.footer).replace(/(?: · )+$/, "").replace(/(?: · ){2,}/g, " · ") };
}
