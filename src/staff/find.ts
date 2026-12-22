/** What a scan or a typed line means: a job's number, a drop-off's, or words to look for. A label holds the job's number. */
import { yes, type Row } from "../data/rows.ts";
import type { StaffView } from "../surface-nav.ts";
import type { StaffPort } from "./port.ts";

export type Asked = { kind: "job" | "drop_off"; number: string } | { kind: "words"; text: string };
export function askedFor(text: string): Asked {
  const said = text.trim();
  const hit = /^([RD])[-–\s]?0*(\d{1,9})$/i.exec(said);
  if (hit !== null) return { kind: hit[1]!.toUpperCase() === "R" ? "job" : "drop_off", number: `${hit[1]!.toUpperCase()}-${hit[2]!.padStart(4, "0")}` };
  return { kind: "words", text: said };
}
/** The one job a scanned label or a typed number names; null when it names none, or is not a number. */
export async function jobOf(port: StaffPort, text: string): Promise<Row | null> {
  const asked = askedFor(text);
  return asked.kind !== "job" ? null : ((await port.rows("jobs", { where: [{ column: "number", op: "eq", value: asked.number }], limit: 1 }))[0] ?? null);
}
/**
 * Where a scan leads somebody who may open `opens`: a job that is ready to its handover, any other job to its page, a slip
 * to what its drop-off waits for. Null when it names none: then it is something to look for.
 */
export async function leadsTo(port: StaffPort, text: string, opens: (view: StaffView) => boolean): Promise<{ view: StaffView; rest: string | null } | null> {
  const to = (view: StaffView, id: unknown) => (opens(view) ? { view, rest: String(id) } : null);
  const ofJob = (job: Row) => (job["state"] === "ready" ? to("handover", job["id"]) : null) ?? to("job", job["id"]);
  const asked = askedFor(text);
  if (asked.kind === "words") return null;
  if (asked.kind === "job") {
    const job = await jobOf(port, text);
    return job === null ? null : ofJob(job);
  }
  const [drop] = await port.rows("drop_offs", { where: [{ column: "number", op: "eq", value: asked.number }], limit: 1 });
  if (drop === undefined) return null;
  const jobs = await port.rows("jobs", { where: [{ column: "drop_off_id", op: "eq", value: drop["id"] }] });
  const ready = jobs.find((j) => j["state"] === "ready");
  if (ready !== undefined) return ofJob(ready);
  if (drop["state"] === "arrived" && !yes(drop["intake_done"]) && opens("photos")) return to("photos", drop["id"]);
  if (drop["state"] === "booked" && opens("dropoff")) return { view: "dropoff", rest: null };
  return jobs.length === 1 ? ofJob(jobs[0]!) : null;
}
