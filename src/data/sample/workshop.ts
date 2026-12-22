/** What the bench writes: checks, findings and working time. */
import { both, jobLabel, later, link, OVER, Person, stories, type Sample } from "./maker.ts";

const CHECKS = ["frame", "brakes_in", "lights_in", "torque", "gears", "lights", "brake_test", "test_ride", "battery"];
const BEFORE = 3;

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
  s.add("findings", { job_id: link(jobLabel("R-1038")), body: both(stories.r1038.lines[0]!.note!), urgency: "soon", by_name: "Sofia Marek", created_at: "2027-03-08 15:20" });
}
