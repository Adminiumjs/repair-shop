/**
 * The demo's one shop: the made-up shop in memory, on the Tuesday nearest to today, with what it writes to its customers. The
 * counter, the bench, the office and the customer all look at the same rows, so what one does the next one sees.
 *
 * Its rules are the sample's, and those are the manifest's. Nothing here decides who may do what.
 *
 * Demo build only.
 */
import { memoryRows, SAMPLE_ZONE } from "../data/sample/index.ts";
import { CLOCK } from "../data/sample/maker.ts";
import type { Row } from "../data/rows.ts";
import type { Rows } from "../data/worked.ts";
import { World, type Children, type Who } from "../data/world.ts";
import { dayIn } from "../i18n/format.ts";
import { holidaysAhead, momentOn, moveTo, tuesdayFor } from "./calendar.ts";
import { HEARD, Post } from "./post.ts";

const [WRITTEN_FOR, AT] = [CLOCK.slice(0, 10), CLOCK.slice(11)];
/** The sample's invoices carry the year it was written for. A series without a year is right in any. */
const SERIES = "SP-2027-";
const MOST_SPEAK = "de-DE";
const german = (locale: string): boolean => locale.startsWith("de");

function rowsOn(day: string, locale: string): Rows {
  const rows = memoryRows(locale, moveTo(WRITTEN_FOR, day));
  for (const list of rows.values())
    for (const row of list)
      for (const [column, v] of Object.entries(row)) {
        if (typeof v === "string" && v.startsWith(SERIES)) row[column] = `SP-${v.slice(SERIES.length)}`;
        // The shop's customers speak the visitor's language, or a visitor could not read what they are sent.
        else if (column === "language") row[column] = locale;
      }
  rows.set("closures", holidaysAhead(day).map((h, i): Row => ({ id: String(i + 1), created_at: new Date(momentOn(day, AT, SAMPLE_ZONE)).toISOString(), from_on: h.day, to_on: h.day, reason: h.name[german(locale) ? 1 : 0], active: true })));
  return rows;
}

export class DemoShop extends World {
  readonly day: string;
  readonly opened: number;
  private locale: string;
  private readonly post: Post;
  /** Moves on with every change, so whoever looks looks again. */
  changes = 0;

  constructor(locale: string, today = dayIn(new Date().toISOString(), SAMPLE_ZONE)) {
    const day = tuesdayFor(today);
    const start = momentOn(day, AT, SAMPLE_ZONE);
    super(rowsOn(day, locale), { now: start, zone: SAMPLE_ZONE });
    [this.day, this.opened, this.locale] = [day, start, locale];
    this.post = new Post(this.rows, () => this.now(), this.zone);
    this.post.past();
  }

  // ── a save, and who hears of it ──
  private below = (children: Children): Children => Object.fromEntries(Object.entries(children).map(([ref, rows]) => [ref, rows.map(({ children: more, ...row }) => ({ ...this.readable(row), ...(more === undefined ? {} : { children: this.below(more) }) }))]));
  /** A new customer is offered German first, as most speak it there. A visitor who does not could not read what is written to them. */
  private readable = (values: Row): Row => (values["language"] === MOST_SPEAK ? { ...values, language: this.locale } : values);
  private heard<T>(run: () => T): T {
    const before = new Map([...HEARD].map((ref) => [ref, (this.rows.get(ref) ?? []).map((r) => ({ ...r }))]));
    const out = run();
    this.post.hear(before);
    this.changes += 1;
    return out;
  }
  override save(who: Who, ref: string, values: Row, children: Children = {}, clientKey?: string): Row {
    return this.heard(() => super.save(who, ref, this.readable(values), this.below(children), clientKey));
  }
  override update(who: Who, ref: string, id: string, patch: Row, from?: Row, seen?: Row): Row {
    return this.heard(() => super.update(who, ref, id, this.readable(patch), from, seen));
  }
  override remove(who: Who, ref: string, id: string): void {
    this.heard(() => super.remove(who, ref, id));
  }

  /** What the shop typed is there in two languages; what a visitor typed or changed stays as it is. */
  speak(locale: string): void {
    if (locale === this.locale) return;
    const [mine, theirs] = [this.locale, locale].map((l) => new World(rowsOn(this.day, l), { now: this.now(), zone: this.zone }).rows);
    const like = (v: unknown) => (typeof v === "object" ? JSON.stringify(v) : v);
    for (const [ref, list] of this.rows) {
      const [a, b] = [mine!, theirs!].map((rows) => new Map((rows.get(ref) ?? []).map((r) => [r["id"], r])));
      for (const row of list) {
        const [old, next] = [a!.get(row["id"]), b!.get(row["id"])];
        if (ref === "messages" || old === undefined || next === undefined) {
          if (row["language"] === this.locale) row["language"] = locale;
          continue;
        }
        for (const [column, v] of Object.entries(old)) if (like(v) !== like(next[column]) && like(row[column]) === like(v)) row[column] = next[column];
      }
    }
    this.locale = locale;
    this.changes += 1;
  }

  // ── what the stories point at ──
  private find(ref: string, column: string, v: string): Row {
    const row = this.rows.get(ref)!.find((r) => r[column] === v);
    if (row === undefined) throw new Error(`the demo's shop has no "${v}"`);
    return row;
  }
  job = (no: string): Row => this.find("jobs", "number", no);
  dropOff = (no: string): Row => this.find("drop_offs", "number", no);
  person = (name: string): Row => this.find("people", "name", name);
  invoiceOf(jobId: unknown): Row | null {
    const line = this.rows.get("invoice_lines")!.find((l) => String(this.rows.get("job_lines")!.find((j) => j["id"] === l["job_line_id"])?.["job_id"] ?? "") === String(jobId));
    return this.rows.get("invoices")!.find((i) => i["state"] !== "void" && (String(i["job_id"] ?? "") === String(jobId) || i["id"] === line?.["invoice_id"])) ?? null;
  }
  /** The last payment somebody made at the shop's own till, with a name to it. */
  lastAtTheTill = (): Row => this.rows.get("payments")!.filter((p) => p["way"] === "till_receipt" && p["person_id"] !== null).at(-1)!;
  /** Mails with a day of their own go when the clock gets there. */
  tick(): void {
    this.post.send();
  }
}
