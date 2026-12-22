/** The checks of a job, saved with the job itself: Adminium counts the open ones, and "Repaired" waits for them wherever it is pressed. */
import { idOf, yes, type Row } from "../data/rows.ts";
import type { StaffPort } from "../staff/port.ts";

/** By kind, the rows a new job takes as its `job_checks`: every check of the kind's lists in use, none of them done. */
export async function checksByKind(port: StaffPort): Promise<(kindId: unknown) => Row[]> {
  const [lists, items] = await Promise.all([port.rows("checklists"), port.rows("checklist_items", { order: "position.asc" })]);
  return (kindId) =>
    lists
      .filter((l) => idOf(l["kind_id"]) === idOf(kindId) && yes(l["active"]))
      .flatMap((l) => items.filter((i) => yes(i["active"]) && idOf(i["checklist_id"]) === idOf(l["id"])).map((i) => ({ checklist_item_id: i["id"], when: l["when"] })));
}
