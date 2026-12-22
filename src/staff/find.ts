/** What a scan or a typed line means: a job's number, a drop-off's, or words to look for. A label holds the job's number. */
import type { Row } from "../data/rows.ts";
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
