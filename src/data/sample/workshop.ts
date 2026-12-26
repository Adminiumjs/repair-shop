/** What the bench writes: checks, findings and working time, and the way to an unlock code, which the sample only plays. */
import { addDays, dayIn } from "../../i18n/format.ts";
import type { KeptCode, Look } from "../../staff/ports/workshop.ts";
import type { Row } from "../rows.ts";
import { both, jobLabel, later, link, OVER, Person, SAMPLE_ZONE, stories, words, type Both, type Sample } from "./maker.ts";

const CHECKS = ["frame", "brakes_in", "lights_in", "torque", "gears", "lights", "brake_test", "test_ride", "battery"];
const BEFORE = 3;
/** The phone bench looks at the same six things before the work and after it. */
const PHONE: readonly (readonly [key: string, text: Both])[] = [["screen", ["Screen", "Bildschirm"]], ["touch", ["Touch", "Touch"]], ["cameras", ["Cameras", "Kameras"]], ["charging", ["Charging", "Laden"]], ["buttons", ["Buttons", "Tasten"]], ["sound", ["Sound", "Ton"]]];

export function workshopRows(s: Sample): void {
  const job = link(jobLabel("R-1042"));
  CHECKS.forEach((key, i) => {
    const done = i < stories.r1042.checksDone.length;
    s.add("job_checks", { job_id: job, checklist_item_id: link(`check:bike:${key}`), when: i < BEFORE ? "before" : "after", ...(done ? { result: "ok", by_name: "Timo Brandt", checked_on: i < BEFORE ? "2027-03-08 10:40" : "2027-03-09 10:02" } : {}) });
  });
  for (const [started, stopped] of stories.r1042.clock) s.add("times", { job_id: job, user_id: new Person("timo"), started_at: started, stopped_at: stopped });
  s.add("times", { job_id: link(jobLabel("R-1020")), user_id: new Person("aylin"), started_at: "2027-03-09 09:45" });
  // Time is measured on bikes, and not on phones.
  for (const j of OVER) if (j.kind === "bike" && !j.quick) s.add("times", { job_id: link(jobLabel(j.no)), user_id: new Person(j.tech), started_at: later(j.ready, -40), stopped_at: j.ready });
  stories.r1042.v2.lines.forEach((l, i) =>
    s.add("findings", { job_id: job, body: both(l.note), urgency: l.urgency, estimate_line_id: link(`line:R-1042:2:${String(i + 1)}`), by_name: "Timo Brandt", created_at: "2027-03-09 09:58" }),
  );
  s.add("findings", { job_id: link(jobLabel("R-1038")), body: both(stories.r1038.lines[0]!.note!), urgency: "soon", estimate_line_id: link("line:R-1038:1:1"), by_name: "Sofia Marek", created_at: "2027-03-08 15:20" });
  phoneChecks(s);
}

function phoneChecks(s: Sample): void {
  if (!s.has("checklist:phone:before")) {
    const list = s.add("checklists", { kind_id: link("kind:phone"), key: "before", name: words(["Before the repair", "Vor der Reparatur"]), when: "before" }, "checklist:phone:before");
    PHONE.forEach(([key, text], i) => s.add("checklist_items", { checklist_id: list, key, text: words(text), safety: false, position: i }, `check:phone:before:${key}`));
  }
  const write = (no: string, label: string, when: string, results: Record<string, string>, by: string, on: string) => {
    for (const [key, result] of Object.entries(results)) s.add("job_checks", { job_id: link(jobLabel(no)), checklist_item_id: link(`${label}:${key}`), when, result, by_name: by, checked_on: on });
  };
  write("R-1039", "check:phone:before", "before", { screen: "not_ok", touch: "ok", cameras: "ok", charging: "ok", buttons: "ok", sound: "ok" }, "Henrik Lund", "2027-03-08 14:10");
  write("R-1039", "check:phone", "after", { screen: "ok", touch: "ok" }, "Henrik Lund", "2027-03-09 10:05");
  // Without its code it cannot be tested in full.
  write("R-1035", "check:phone:before", "before", { touch: "not_applicable", cameras: "not_applicable", charging: "ok", sound: "not_applicable" }, "Henrik Lund", "2027-03-09 09:50");
}

// ── an unlock code: what the sample plays, in memory alone, and never one that opens anything ──
/** Told from the day the item came in, so it stays true in a week the sample was moved to. */
const KEPT: Record<string, { reason: Both; days: number }> = { "R-1039": { reason: ["Function test after the repair", "Funktionstest nach der Reparatur"], days: 30 } };
const MINUTE = 60_000;
/** Who looked, by the job's row: another shop in memory starts without the looks of the last one. */
const looks = new Map<string, Look[]>();
export const forgetLooks = (): void => looks.clear();
/** Off, as in a real shop: no Adminium keeps a code yet, so the made-up shop shows none. The tests of the code's page switch it on. */
export const sampleCodes = { kept: false };
export function sampleCode(job: Row, locale: string, now: number): KeptCode {
  if (!sampleCodes.kept) return { state: job["code_refused"] === true || job["code_refused"] === 1 ? "none" : "notKept" };
  const no = String(job["number"]);
  const kept = KEPT[no];
  if (kept === undefined) return { state: "none" };
  const given = Date.parse(String(job["received_at"] ?? job["created_at"]));
  const iso = (moment: number) => new Date(moment).toISOString();
  const seen = [...(looks.get(no) ?? []), { name: "Sofia Marek", at: iso(given + MINUTE) }].filter((l) => Date.parse(l.at) <= now);
  const gone = ["collected", "left_behind", "voided"].includes(String(job["state"])) ? String(job["ended_at"] ?? iso(now)) : null;
  return { state: gone === null ? "kept" : "deleted", reason: kept.reason[locale.startsWith("de") ? 1 : 0], givenAt: iso(given), until: addDays(dayIn(iso(given), SAMPLE_ZONE), kept.days), ...(gone === null ? {} : { deletedAt: gone }), looks: seen };
}
export function sampleLook(job: Row, by: string, now: number): { code: string; at: string } | null {
  const no = String(job["number"]);
  if (KEPT[no] === undefined) return null;
  const seen = new Date(now).toISOString();
  looks.set(no, [{ name: by, at: seen }, ...(looks.get(no) ?? [])]);
  return { code: "SAMPLE-CODE", at: seen };
}
