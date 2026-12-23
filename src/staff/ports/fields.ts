/** A kind's own fields (a frame number, a mileage) and what is filled in for one item or one job. */
import { idOf, num, str, wordsIn, yes, type Row } from "../../data/rows.ts";
import type { StaffPort } from "../port.ts";

export type FieldType = "text" | "number" | "date" | "choice" | "yes_no";
export interface Field {
  id: string;
  label: string;
  type: FieldType;
  choices: { key: string; label: string }[];
  /** Of the item, so it is there again next time; or of this one job. */
  on: "item" | "job";
}
/** By the field's id, as it is typed or picked. */
export type Values = Record<string, string>;
export type Owner = { item_id: string } | { job_id: string };

export const listIn = (v: unknown): Row[] => {
  const list: unknown = typeof v === "string" ? JSON.parse(v) : v;
  return Array.isArray(list) ? (list as Row[]) : [];
};
/** The fields in use, in the shop's order. */
export const fieldsIn = (rows: readonly Row[], locale: string): Field[] =>
  rows
    .filter((r) => yes(r["active"] ?? true))
    .sort((a, b) => (num(a["position"]) ?? 0) - (num(b["position"]) ?? 0))
    .map((r) => ({
      id: String(r["id"]), label: wordsIn(r["label"], locale), type: (str(r["type"]) ?? "text") as FieldType, on: r["on"] === "job" ? "job" : "item",
      choices: listIn(r["choices"]).map((c) => ({ key: String(c["key"]), label: wordsIn(c["label"], locale) })),
    }));
export const valuesIn = (rows: readonly Row[]): Values => Object.fromEntries(rows.flatMap((r) => (str(r["value"]) === null ? [] : [[String(r["field_id"]), str(r["value"])!]])));
const where = (owner: Owner) => Object.entries(owner).map(([column, value]) => ({ column, op: "eq" as const, value }));
export const readValues = (port: StaffPort, owner: Owner): Promise<Row[]> => port.rows("item_values", { where: where(owner) });

/** What was filled in for an item or a job that is made in the same save. */
export const filledIn = (fields: readonly Field[], on: Field["on"], values: Values): Row[] =>
  fields.flatMap((f) => {
    const value = values[f.id]?.trim() ?? "";
    return f.on !== on || value === "" ? [] : [{ field_id: f.id, value }];
  });
/** Brings an item or a job that is there already up to what was typed: only what was touched, and only where it differs. */
export async function saveValues(port: StaffPort, owner: Owner, fields: readonly Field[], values: Values): Promise<void> {
  const on = "item_id" in owner ? "item" : "job";
  const touched = fields.filter((f) => f.on === on && values[f.id] !== undefined);
  if (touched.length === 0) return;
  const there = await readValues(port, owner);
  for (const f of touched) {
    const value = values[f.id]!.trim();
    const row = there.find((r) => idOf(r["field_id"]) === f.id);
    if (row === undefined) {
      if (value !== "") await port.save("item_values", { ...owner, field_id: f.id, value });
    } else if ((str(row["value"]) ?? "") !== value) await port.update("item_values", String(row["id"]), { value: value === "" ? null : value });
  }
}
