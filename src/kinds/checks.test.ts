/** A new job's checks are its kind's, and what the shop switched off is not among them. */
import { describe, expect, it } from "vitest";

import { SAMPLE_PEOPLE, sampleWorld } from "../data/sample/index.ts";
import { sampleStaff } from "../staff/sample.ts";
import { checksByKind } from "./checks.ts";

describe("the checks of a new job", () => {
  it("come from the lists of its kind, before and after, and are saved with it", async () => {
    const world = sampleWorld();
    const port = sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === "miriam")!);
    const kind = (key: string) => world.rows.get("kinds")!.find((k) => k["key"] === key)!["id"];
    const off = world.rows.get("checklist_items")!.filter((i) => i["key"] === "touch").at(-1)!;
    off["active"] = false;
    const checks = await checksByKind(port);
    const phone = checks(kind("phone"));
    expect([phone.filter((c) => c["when"] === "before").length, phone.filter((c) => c["when"] === "after").length]).toEqual([6, 5]);
    expect(checks(kind("bike"))).toHaveLength(9);
    const taken = await port.save("drop_offs", { person_id: world.rows.get("people")![0]!["id"], state: "arrived", source: "counter" }, { children: { jobs: [{ kind_id: kind("phone"), fault: "It is dark", public_title: "Phone", children: { job_checks: phone } }] } });
    const job = world.rows.get("jobs")!.find((j) => j["drop_off_id"] === taken["id"])!;
    expect(job["open_checks"]).toBe(11);
  });
});
