/**
 * The made-up shop: Speiche & Platine in Leipzig, a bike bench and a phone bench, on Tuesday 9 March 2027 at 10:20. Every
 * name, number and sum is in `stories.json`; each part of the app adds its own rows (`counter.ts`, `workshop.ts` …).
 *
 *   sampleWorld()   the shop in memory, for a page on the sample
 *   buildSample()   the file an operator adds from Adminium, in the `adminium.sample/1` format
 *
 * Dates in the file count from that Tuesday, so a sample added on any day keeps each date's weekday. Every address is on
 * example.com, which Adminium never sends to. Unlock codes are never in it.
 */
import { instantIn } from "../../i18n/format.ts";
import { TABLES } from "../../manifest/tables.ts";
import type { SamplePerson } from "../../staff/sample.ts";
import type { Row } from "../rows.ts";
import { fillsGap, type Rows } from "../worked.ts";
import { World } from "../world.ts";
import { counterRows } from "./counter.ts";
import { estimateRows } from "./estimates.ts";
import { CLOCK, daysTo, Link, Person, Sample, SAMPLE_ZONE, type Value } from "./maker.ts";
import { moneyRows } from "./money.ts";
import { shopRows } from "./shop.ts";
import { mayShowCodes, TEAM } from "./team.ts";
import { forgetLooks, workshopRows } from "./workshop.ts";

export { SAMPLE_ZONE };
export { SAMPLE_FILE } from "./file.ts";
export const SAMPLE_FORMAT = "adminium.sample/1";
export const SAMPLE_MOMENT = Date.parse(instantIn(CLOCK.slice(0, 10), CLOCK.slice(11), SAMPLE_ZONE));
/** Who may be at the screen: the team, the counter first. An app's own role is what each holds. */
export const SAMPLE_PEOPLE: readonly SamplePerson[] = TEAM.map((p) => ({ id: p.key, name: p.name, email: p.email, roles: mayShowCodes(p.key) ? [p.role, "codes"] : [p.role] }));

/** Tables in the order their rows can point at each other: whoever is named comes first, and what was paid before the handover that asks for it. */
const ORDER = ["settings", "staff", "closures", "opening_hours", "kinds", "kind_fields", "kind_questions", "checklists", "checklist_items", "packages", "package_lines", "people", "items", "drop_offs", "signatures", "jobs", "item_values", "job_answers", "accessories", "marks", "job_checks", "times", "estimates", "estimate_lines", "findings", "approvals", "approval_lines", "spoken", "job_notes", "job_lines", "job_parts", "invoices", "invoice_lines", "payments", "credits", "handovers", "left_items", "left_notices", "messages"];
export function sampleRows(): Sample {
  const s = new Sample();
  shopRows(s);
  counterRows(s);
  estimateRows(s);
  workshopRows(s);
  moneyRows(s);
  partsOfWork(s);
  for (const ref of s.tables.keys()) if (!ORDER.includes(ref)) throw new Error(`"${ref}" has no place in the order of the sample`);
  return s;
}
/** What Adminium writes from a part among the work, so the first save on the sample does not find it missing: fitted once its job is done. */
function partsOfWork(s: Sample): void {
  const rowsOf = (ref: string) => s.tables.get(ref) ?? [];
  const named = new Set(rowsOf("job_parts").flatMap(({ row }) => (row["job_line_id"] instanceof Link ? [row["job_line_id"].to] : [])));
  const jobs = new Map(rowsOf("jobs").map(({ label, row }) => [label, row]));
  for (const { label, row } of rowsOf("job_lines")) {
    const job = jobs.get((row["job_id"] as Link).to)!;
    if (row["type"] !== "part" || job["quick"] === true || named.has(label)) continue;
    s.add("job_parts", { job_id: row["job_id"], job_line_id: new Link(label), title: row["title"], qty: row["quantity"], state: ["ready", "collected"].includes(String(job["state"])) ? "fitted" : "typed", here: true, arrived_at: row["created_at"], created_at: row["created_at"] });
  }
}
const isBoth = (v: Value): v is readonly [string, string] => Array.isArray(v) && v.length === 2 && typeof v[0] === "string";
const columnOf = (ref: string, column: string) => {
  const found = TABLES.find((t) => t.ref === ref)?.columns.find((c) => c.ref === column);
  if (found === undefined) throw new Error(`${ref} has no column "${column}"`);
  return found;
};

/** Where a day of the sample falls: on itself, or moved to when somebody looks (the website's demo). */
export type DayMove = (day: string) => string;
/**
 * The rows as a screen reads them: keys as text, moments as instants, a typed text in one language, each day where `on`
 * puts it.
 */
export function memoryRows(locale = "en-US", on: DayMove = (day) => day): Rows {
  forgetLooks();
  const s = sampleRows();
  const ids = new Map([...s.tables].flatMap(([, list]) => list.map((r, i) => [r.label, String(i + 1)] as const)));
  const out: Rows = new Map();
  for (const ref of ORDER) {
    const list = s.tables.get(ref) ?? [];
    out.set(ref, list.map(({ label, row }): Row => {
      const made: Row = { id: ids.get(label), created_at: instantIn(on(CLOCK.slice(0, 10)), CLOCK.slice(11), SAMPLE_ZONE) };
      for (const c of TABLES.find((t) => t.ref === ref)!.columns) if (c.role === undefined) made[c.ref] = fillsGap(c) ? undefined : (c.default ?? null);
      for (const [key, v] of Object.entries(row)) {
        const c = columnOf(ref, key);
        if (v === undefined || v === null) made[key] = null;
        else if (v instanceof Link) {
          const id = ids.get(v.to);
          if (id === undefined) throw new Error(`${ref}.${key} points at "${v.to}", which is not in the sample`);
          made[key] = id;
        } else if (v instanceof Person) made[key] = v.key;
        else if (isBoth(v)) made[key] = v[locale.startsWith("de") ? 1 : 0];
        else made[key] = c.type === "timestamptz" ? instantIn(on(String(v).slice(0, 10)), String(v).slice(11, 16), SAMPLE_ZONE) : c.type === "date" ? on(String(v)) : v;
      }
      return made;
    }));
  }
  return out;
}
export const sampleWorld = (now = SAMPLE_MOMENT, locale = "en-US"): World => new World(memoryRows(locale), { now, zone: SAMPLE_ZONE });

export interface SampleBundle {
  format: typeof SAMPLE_FORMAT;
  app: "repairs";
  weekAnchor: "tue";
  assets: Record<string, never>;
  tables: { ref: string; rows: Record<string, unknown>[] }[];
}
/** The most days a sample may count. */
const FAR = 366;
/** A series the law counts takes no number from a sample. */
const COUNTED = (ref: string, column: string) => (columnOf(ref, column).rules?.["sequence"] as { sample?: true } | undefined)?.sample !== true;
export function buildSample(): SampleBundle {
  const s = sampleRows();
  const named = new Set([...s.tables.values()].flatMap((list) => list.flatMap(({ row }) => Object.values(row).flatMap((v) => (v instanceof Link ? [v.to] : [])))));
  const tables = ORDER.filter((ref) => s.tables.has(ref)).map((ref) => ({
    ref,
    rows: s.tables.get(ref)!.map(({ label, row }) => {
      const out: Record<string, unknown> = named.has(label) ? { "@label": label.normalize("NFD").replace(/[^A-Za-z0-9:._-]/g, "-") } : {};
      for (const c of TABLES.find((t) => t.ref === ref)!.columns) if (c.rules?.["sequence"] !== undefined && COUNTED(ref, c.ref)) out[c.ref] = null;
      for (const [key, v] of Object.entries(row)) {
        const c = columnOf(ref, key);
        if (v === undefined || v === null || (v === c.default && c.type !== "bool")) continue;
        if (v instanceof Link) out[key] = { "@ref": v.to.normalize("NFD").replace(/[^A-Za-z0-9:._-]/g, "-") };
        else if (v instanceof Person) out[key] = { "@person": v.key };
        else if (isBoth(v)) out[key] = { "@t": { "en-US": v[0], "de-DE": v[1] } };
        else if (c.type === "timestamptz") out[key] = { "@day": daysTo(String(v).slice(0, 10)), "@week": true, "@time": String(v).slice(11, 16) };
        // A day more than a year off (the end of a warranty) cannot be counted from the day the sample is added.
        else if (c.type === "date") out[key] = Math.abs(daysTo(String(v))) > FAR ? v : { "@day": daysTo(String(v)), "@week": true };
        else out[key] = v;
      }
      return out;
    }),
  }));
  return { format: SAMPLE_FORMAT, app: "repairs", weekAnchor: "tue", assets: {}, tables };
}
