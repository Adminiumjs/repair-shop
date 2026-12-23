/**
 * What the made-up shop would write to its customers. The producers are the manifest's own, so a message comes, waits or is
 * left out as Adminium decides it; here nothing is sent, and the customer's side of the demo shows it.
 *
 * A mail that waits a moment for somebody to change their mind goes at once here. One with a day of its own waits for it.
 *
 * Demo build only.
 */
import { byId, idOf, str, yes, type Row } from "../data/rows.ts";
import type { Rows } from "../data/worked.ts";
import { dayIn, addDays, instantIn, timeIn } from "../i18n/format.ts";
import { OUTBOX, PRODUCERS } from "../manifest/outbox.ts";
import { TABLES } from "../manifest/tables.ts";

interface Where { column: string; eq?: unknown; in?: unknown[]; isNull?: boolean }
interface Heard { table: string; column?: string; to?: unknown; columns?: string[]; where?: Where | Where[] }
interface Producer {
  kind: string;
  link: string;
  gate?: { setting: { column: string } };
  onCreate?: Heard;
  onChange?: Heard;
  quiet?: { from: { column: string }; to: { column: string } };
  due?: { date: string; days: number; at: string };
  repeat?: true;
  dropWhen?: (Where & { reason: string })[];
}
const ALL = PRODUCERS as unknown as Producer[];
const LINKS: readonly string[] = [...Object.values(OUTBOX.links), OUTBOX.recipient.via];
const listOf = <T,>(v: T | readonly T[] | undefined): readonly T[] => (v === undefined ? [] : Array.isArray(v) ? (v as readonly T[]) : [v as T]);
const same = (a: unknown, b: unknown): boolean => (typeof b === "boolean" ? yes(a) === b : typeof b === "number" ? Number(a ?? 0) === b : a === b);
const fits = (row: Row, w: Where): boolean => (w.isNull !== undefined ? (idOf(row[w.column]) === null) === w.isNull : w.in !== undefined ? w.in.some((v) => same(row[w.column], v)) : same(row[w.column], w.eq));
const targetOf = (table: string, column: string): string | undefined => TABLES.find((t) => t.ref === table)?.columns.find((c) => c.ref === column)?.references;

/** The tables whose rows somebody is told about. */
export const HEARD: ReadonlySet<string> = new Set(ALL.flatMap((p) => [p.onCreate?.table, p.onChange?.table].filter((t): t is string => t !== undefined)));

/** What a message about a row is linked to: the row's own links, and those one row further. */
function linksOf(rows: Rows, table: string, row: Row, own: string): Row {
  const out: Row = { [own]: row["id"] };
  const from = (ref: string, of: Row, column: string): string | null => (idOf(of[column]) !== null && targetOf(ref, column) === targetOf("messages", column) ? idOf(of[column]) : null);
  const take = (ref: string, of: Row) => {
    for (const column of LINKS) if (out[column] === undefined) { const id = from(ref, of, column); if (id !== null) out[column] = id; }
  };
  take(table, row);
  for (const [column, id] of Object.entries({ ...out })) {
    const ref = targetOf("messages", column);
    const next = ref === undefined || column === own ? undefined : rows.get(ref)?.find((r) => String(r["id"]) === String(id));
    if (next !== undefined) take(ref!, next);
  }
  return out;
}

export class Post {
  private readonly rows: Rows;
  private readonly now: () => number;
  private readonly zone: string;
  constructor(rows: Rows, now: () => number, zone: string) {
    [this.rows, this.now, this.zone] = [rows, now, zone];
  }
  private get list(): Row[] {
    return this.rows.get("messages")!;
  }
  private settings(): Row {
    return this.rows.get("settings")?.[0] ?? {};
  }
  /** Something was saved: whoever is to hear of it is written to. `before` holds the rows as they stood. */
  hear(before: ReadonlyMap<string, readonly Row[]>): void {
    for (const p of ALL) {
      const on = p.onCreate ?? p.onChange!;
      const was = byId(before.get(on.table) ?? []);
      for (const row of this.rows.get(on.table) ?? []) {
        const old = was.get(String(row["id"]));
        if (p.onCreate !== undefined ? old !== undefined : old === undefined || !this.changed(on, old, row)) continue;
        this.queue(p, on, row, this.now());
      }
    }
  }
  private changed(on: Heard, old: Row, row: Row): boolean {
    if (on.columns !== undefined) return on.columns.some((c) => (old[c] ?? null) !== (row[c] ?? null));
    const to = (r: Row) => listOf(on.to).some((v) => same(r[on.column!], v));
    return to(row) && !to(old);
  }
  private queue(p: Producer, on: Heard, row: Row, now: number, past = false): Row | null {
    const settings = this.settings();
    if (p.gate !== undefined && !yes(settings[p.gate.setting.column])) return null;
    if (!listOf(on.where).every((w) => fits(row, w))) return null;
    if (p.repeat !== true && this.list.some((m) => m["kind"] === p.kind && String(m[p.link] ?? "") === String(row["id"]))) return null;
    const links = linksOf(this.rows, on.table, row, p.link);
    const person = this.rows.get("people")!.find((r) => String(r["id"]) === String(links["person_id"] ?? ""));
    const drop = this.rows.get("drop_offs")!.find((r) => String(r["id"]) === String(links["drop_off_id"] ?? ""));
    const byText = p.kind.endsWith("_text");
    const to = byText ? (str(drop?.["reach_phone"]) ?? str(person?.["phone"]) ?? (person === undefined ? str(drop?.["new_phone"]) : null)) : (str(person?.["email"]) ?? (person === undefined ? str(drop?.["new_email"]) : null));
    let due = now;
    if (p.due !== undefined) {
      const day = str(row[p.due.date]);
      if (day === null) return null;
      due = Date.parse(instantIn(addDays(dayIn(day, this.zone), p.due.days), p.due.at, this.zone));
    } else if (p.quiet !== undefined) due = this.awake(now, str(settings[p.quiet.from.column]), str(settings[p.quiet.to.column]));
    const message: Row = {
      ...Object.fromEntries(TABLES.find((t) => t.ref === "messages")!.columns.map((c) => [c.ref, c.default === undefined || c.default === "now" ? null : c.default])),
      ...links, id: String(this.list.reduce((top, m) => Math.max(top, Number(m["id"])), 0) + 1), created_at: new Date(now).toISOString(),
      kind: p.kind, state: "queued", to_address: to, language: str(person?.["language"]) ?? str(drop?.["language"]) ?? "en-US", due_at: new Date(due).toISOString(),
    };
    if (to === null) Object.assign(message, { state: "skipped", skip_reason: byText ? "no-phone" : "no-email" });
    // What was written before the clock went out then, whatever became of the job since. A reminder may have been let go.
    if (past && p.due === undefined && to !== null) Object.assign(message, { state: "sent", sent_at: message["due_at"] });
    this.list.push(message);
    this.send();
    return message;
  }
  /** Out of the hours nobody is written to in, on to the morning. */
  private awake(at: number, from: string | null, to: string | null): number {
    if (from === null || to === null) return at;
    const moment = new Date(at).toISOString();
    const [day, time] = [dayIn(moment, this.zone), timeIn(moment, this.zone)];
    const quiet = from > to ? time >= from || time < to : time >= from && time < to;
    return quiet ? Date.parse(instantIn(time >= to ? addDays(day, 1) : day, to, this.zone)) : at;
  }
  /** What is due goes out, and what no longer matters is left out. */
  send(): void {
    const now = this.now();
    for (const m of this.list) {
      if (m["state"] !== "queued" || Date.parse(String(m["due_at"])) > now) continue;
      const p = ALL.find((x) => x.kind === m["kind"]);
      const about = p === undefined ? undefined : this.rows.get((p.onCreate ?? p.onChange!).table)?.find((r) => String(r["id"]) === String(m[p.link]));
      const over = p?.dropWhen?.find((w) => about !== undefined && fits(about, w));
      Object.assign(m, over !== undefined ? { state: "skipped", skip_reason: over.reason } : { state: "sent", sent_at: String(m["due_at"]) });
    }
  }
  /**
   * What was written before the clock, for the rows a shop begins with: each message at the moment its step was reached.
   * The sample names a few itself, one that did not arrive among them; those stay as they are.
   */
  past(): void {
    const own = [...this.list];
    const REACHED: Record<string, string> = { intake_done: "intake_done_at", sent: "sent_at", waiting_parts: "parts_waited_at", ready: "ready_at" };
    const made: { p: Producer; on: Heard; row: Row; at: number }[] = [];
    for (const p of ALL) {
      const on = p.onCreate ?? p.onChange!;
      if (on.columns !== undefined) continue;
      for (const row of this.rows.get(on.table) ?? []) {
        const step = p.onCreate !== undefined ? "created_at" : (REACHED[on.column === "state" ? String(on.to) : on.column!] ?? null);
        const at = step === null ? null : str(row[p.kind === "answer_receipt" ? "said_at" : step]);
        if (at === null || Date.parse(at) > this.now()) continue;
        // The state it reached may be behind it by now.
        made.push({ p, on, row: on.column === "state" ? { ...row, state: listOf(on.to)[0] } : row, at: Date.parse(at) });
      }
    }
    made.sort((a, b) => a.at - b.at);
    this.rows.set("messages", []);
    /** The sample's own words for this step: by what it is about, else by the job, on the same day. */
    const named = (p: Producer, row: Row, at: number) =>
      own.find((m) => {
        const about = idOf(m[p.link]);
        return m["kind"] === p.kind && Math.abs(Date.parse(String(m["due_at"])) - at) < 86_400_000 && (about === null ? idOf(m["job_id"]) !== null && idOf(m["job_id"]) === idOf(row["job_id"] ?? row["id"]) : about === String(row["id"]));
      });
    for (const { p, on, row, at } of made) {
      const known = named(p, row, at);
      if (known !== undefined) {
        own.splice(own.indexOf(known), 1);
        this.list.push({ ...known, ...linksOf(this.rows, on.table, row, p.link) });
        continue;
      }
      const m = this.queue(p, on, row, at, true);
      if (m !== null && m["state"] === "skipped") this.list.pop();
    }
    this.list.push(...own);
    this.list.sort((a, b) => String(a["due_at"]).localeCompare(String(b["due_at"])));
    this.list.forEach((m, i) => { m["id"] = String(i + 1); });
  }
}
