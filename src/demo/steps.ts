/**
 * The five steps a visitor can take themselves, from an item on the counter to its handover. What is done is read from the
 * shop, never remembered: a step is done when its row is there, whichever way somebody got to it.
 *
 * Demo build only.
 */
import { idOf, str, yes, type Row } from "../data/rows.ts";
import type { DemoShop } from "./shop.ts";

export const STEPS = ["take", "ask", "answer", "work", "hand"] as const;
export type Step = (typeof STEPS)[number];
export interface Progress {
  /** How many are done, one after the other. */
  done: number;
  next: Step | null;
  /** The job they are about, once there is one, and whose it is. */
  job: Row | null;
}
/** The highest id of each table as the demo opened: what is above it, the visitor made. */
export type Marks = ReadonlyMap<string, number>;
export const marksOf = (shop: DemoShop): Marks => new Map([...shop.rows].map(([ref, list]) => [ref, list.reduce((top, r) => Math.max(top, Number(r["id"])), 0)]));

export function progressOf(shop: DemoShop, marks: Marks): Progress {
  const made = (ref: string) => (shop.rows.get(ref) ?? []).filter((r) => Number(r["id"]) > (marks.get(ref) ?? 0));
  const jobOf = (id: unknown): Row | null => shop.rows.get("jobs")!.find((j) => String(j["id"]) === idOf(id)) ?? null;
  const taken = made("drop_offs").filter((d) => ["arrived", "closed"].includes(String(d["state"])) && yes(d["intake_done"])).at(-1);
  const mine = taken === undefined ? undefined : shop.rows.get("jobs")!.find((j) => String(j["drop_off_id"]) === String(taken["id"]));
  const about = (row: Row): boolean => idOf(row["job_id"]) === String(mine?.["id"]);
  const asked = made("estimates").some((e) => about(e) && e["state"] !== "draft");
  const answered = made("approvals").some((a) => about(a) && a["kind"] === "answered");
  const ready = mine !== undefined && str(mine["ready_at"]) !== null;
  const over = mine !== undefined && mine["state"] === "collected";
  const flags = [mine !== undefined, asked || answered, answered, ready, over];
  // Who skips the estimate and repairs at once is as far as the job is.
  const done = flags.lastIndexOf(true) + 1;
  return { done, next: STEPS[done] ?? null, job: mine === undefined ? null : jobOf(mine["id"]) };
}
