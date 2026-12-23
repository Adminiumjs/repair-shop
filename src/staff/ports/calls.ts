/**
 * Whom somebody has to call: a message was due and there was no address for it, or it did not get through. It stays on the
 * list until somebody ticks that they called, or until what it says is no longer so.
 */
import { byId, groupBy, idOf, str, yes, type Row } from "../../data/rows.ts";
import type { Condition, StaffPort } from "../port.ts";

/** What the customer would have heard. Papers and what was said face to face ask for no call. */
const SAYS = {
  slot_booked: "slot", slot_reminder: "slot", slot_declined: "noSlot", approve: "answer", approve_reminder: "answer", approve_again: "answer", waiting: "part", day_moved: "day",
  ready: "ready", left_1: "ready", left_2: "ready", left_3: "ready", left_notice: "notice", shop_writes: "words",
} as const;
export type Says = (typeof SAYS)[keyof typeof SAYS];
/** A text is a kind of its own: both say the same. */
export const kindOf = (message: Row): string => String(message["kind"]).replace(/_text$/, "");
const saysOf = (message: Row): Says | null => (SAYS as Record<string, Says>)[kindOf(message)] ?? null;
/** Written into a shop to try it out: nobody is there to call. */
const MADE_UP = /^(Sample data|A reserved address)/;
const DAYS = 60 * 86_400_000;
const LINKS = ["note_id", "left_notice_id", "estimate_id", "job_id", "drop_off_id"] as const;
/** What a message is about: the nearest thing it is linked to. */
const about = (m: Row): string => {
  const link = LINKS.find((l) => idOf(m[l]) !== null);
  return link === undefined ? `message:${String(m["id"])}` : `${link}:${idOf(m[link])!}`;
};

export interface Call {
  key: string;
  name: string;
  /** The number to call; null when none is known. */
  phone: string | null;
  job: Row | null;
  drop: Row | null;
  /** What to say, the newest first, each once; with the shop's own words where it wrote some. */
  says: { what: Says; words: string | null }[];
  /** The messages this call stands for. */
  messages: string[];
  since: string;
}
const eq = (column: string, value: unknown): Condition => ({ column, op: "eq", value });
const among = (column: string, value: readonly unknown[]): Condition => ({ column, op: "in", value });
const ids = (rows: readonly Row[], column = "id"): string[] => [...new Set(rows.map((r) => idOf(r[column])).filter((v): v is string => v !== null))];

/** Whether it still has to be said: a customer who has collected needs no call that it is ready. */
function stands(says: Says, job: Row | null, drop: Row | null, estimate: Row | null): boolean {
  const state = String(job?.["state"]);
  const over = job === null || yes(job["ended"]);
  switch (says) {
    case "slot": return drop?.["state"] === "booked";
    case "noSlot": return drop?.["state"] === "declined";
    case "answer": return estimate?.["state"] === "sent" && !over;
    case "part": return state === "waiting_parts";
    case "day": return !over && state !== "ready";
    case "ready": return state === "ready";
    case "notice": case "words": return !over;
  }
}
export async function readCalls(port: StaffPort): Promise<Call[]> {
  if (!port.me().can("messages", "read")) return [];
  const lost = (await port.rows("messages", { where: [among("state", ["failed", "skipped"]), { column: "skip_reason", op: "is_null" }, eq("called", false), { column: "created_at", op: "gte", value: new Date(port.now() - DAYS).toISOString() }], order: "id.desc", limit: 200 }))
    .filter((m) => saysOf(m) !== null && m["text_reason"] !== "no-longer-needed" && !MADE_UP.test(str(m["error"]) ?? ""));
  if (lost.length === 0) return [];
  const [estimates, noted] = await Promise.all([port.rows("estimates", { where: [among("id", ids(lost, "estimate_id"))] }), port.rows("job_notes", { where: [among("id", ids(lost, "note_id"))] })]);
  const [estimateOf, noteOf] = [byId(estimates), byId(noted)];
  const jobOf = (m: Row) => idOf(m["job_id"]) ?? idOf(estimateOf.get(String(m["estimate_id"]))?.["job_id"]) ?? idOf(noteOf.get(String(m["note_id"]))?.["job_id"]);
  const jobs = byId(await port.rows("jobs", { where: [among("id", [...new Set(lost.map(jobOf).filter((x) => x !== null))])] }));
  const dropOf = (m: Row) => idOf(m["drop_off_id"]) ?? idOf(jobs.get(jobOf(m) ?? "")?.["drop_off_id"]);
  const [drops, went] = await Promise.all([
    port.rows("drop_offs", { where: [among("id", [...new Set(lost.map(dropOf).filter((x) => x !== null))])] }),
    // The other way got through, or it went out later: then they know.
    port.rows("messages", { where: [among("state", ["queued", "held", "sent"]), { column: "created_at", op: "gte", value: new Date(Date.parse(lost.map((m) => String(m["created_at"])).sort()[0]!) - 60_000).toISOString() }] }),
  ]);
  const dropAt = byId(drops);
  const people = byId(await port.rows("people", { where: [among("id", [...new Set(lost.map((m) => idOf(m["person_id"]) ?? idOf(jobs.get(jobOf(m) ?? "")?.["person_id"])).filter((x) => x !== null))])] }));
  const reached = (m: Row) => went.some((w) => Date.parse(String(w["created_at"])) >= Date.parse(String(m["created_at"])) - 60_000 && ((kindOf(w) === kindOf(m) && about(w) === about(m)) || (kindOf(w) === "link_again" && jobOf(m) !== null && idOf(w["job_id"]) === jobOf(m))));
  const standing = lost.filter((m) => stands(saysOf(m)!, jobs.get(jobOf(m) ?? "") ?? null, dropAt.get(dropOf(m) ?? "") ?? null, estimateOf.get(String(m["estimate_id"])) ?? null) && !reached(m));
  // One call says all there is to say about one job; a drop-off with nothing taken in yet is a call of its own.
  const calls = groupBy(standing.map((m) => ({ ...m, call: jobOf(m) ?? `drop:${dropOf(m) ?? String(m["id"])}` })), "call");
  return [...calls].map(([key, list]): Call => {
    const [newest] = list as [Row];
    const [job, drop] = [jobs.get(key) ?? null, dropAt.get(dropOf(newest) ?? "") ?? null];
    const person = people.get(idOf(newest["person_id"]) ?? idOf(job?.["person_id"]) ?? "");
    const says: Call["says"] = [];
    for (const m of list) {
      const [what, words] = [saysOf(m)!, str(noteOf.get(String(m["note_id"]))?.["body"])];
      if (!says.some((s) => s.what === what && s.words === words)) says.push({ what, words });
    }
    return {
      key, job, drop, says, messages: list.map((m) => String(m["id"])), since: list.map((m) => String(m["created_at"])).sort()[0]!,
      name: str(person?.["name"]) ?? str(drop?.["new_name"]) ?? str(job?.["customer_short"]) ?? "",
      // A phone on the bench rings nobody: the number they gave for meanwhile comes first.
      phone: str(drop?.["reach_phone"]) ?? str(person?.["phone"]) ?? str(drop?.["new_phone"]),
    };
  }).sort((a, b) => a.since.localeCompare(b.since));
}
export async function called(port: StaffPort, call: Call): Promise<void> {
  for (const id of call.messages) await port.update("messages", id, { called: true });
}
