/** The shop in memory refuses what a real one refuses, so a screen built on the sample meets it early. */
import { describe, expect, it } from "vitest";

import { SAMPLE_PEOPLE, sampleWorld } from "./sample/index.ts";
import { num, str, type Row } from "./rows.ts";
import type { Who, World } from "./world.ts";

const as = (id: string): Who => { const p = SAMPLE_PEOPLE.find((x) => x.id === id)!; return { id: p.id, name: p.name, roles: p.roles }; };
const job = (w: World, no: string): Row => w.rows.get("jobs")!.find((j) => j["number"] === no)!;
const code = (what: () => unknown): string | null => {
  try {
    what();
    return null;
  } catch (e) {
    return (e as { code: string }).code;
  }
};
const [counter, bench, priced, manager] = [as("miriam"), as("timo"), as("sofia"), as("katja")];

describe("the shop in memory", () => {
  it("shows the bench no price and no customer", () => {
    const w = sampleWorld();
    expect(Object.keys(w.read(bench, "jobs")[0]!)).not.toContain("approved_total");
    expect(code(() => w.read(bench, "people"))).toBe("FORBIDDEN");
    expect(w.read(counter, "people").length).toBeGreaterThan(30);
  });
  it("lets every estimate out through the counter only, and none without a price", () => {
    const w = sampleWorld();
    const draft = w.rows.get("estimates")!.find((e) => e["state"] === "draft")!;
    expect(code(() => w.update(priced, "estimates", String(draft["id"]), { state: "sent" }))).toBe("COLUMN_FORBIDDEN");
    const line = w.rows.get("estimate_lines")!.find((l) => l["estimate_id"] === draft["id"])!;
    w.update(counter, "estimate_lines", String(line["id"]), { price: null });
    expect(code(() => w.update(counter, "estimates", String(draft["id"]), { state: "sent" }))).toBe("STATE_MOVE_REFUSED");
    w.update(counter, "estimate_lines", String(line["id"]), { price: 40 });
    expect(w.update(counter, "estimates", String(draft["id"]), { state: "sent" })["state"]).toBe("sent");
  });
  it("a yes to two of three writes two lines on the job, and changes what was agreed", () => {
    const w = sampleWorld();
    const id = String(job(w, "R-1042")["id"]);
    const out = w.rows.get("estimates")!.find((e) => e["job_id"] === id && e["state"] === "sent")!;
    const lines = w.rows.get("estimate_lines")!.filter((l) => l["estimate_id"] === out["id"]);
    const before = num(job(w, "R-1042")["approved_total"])!;
    w.save(counter, "approvals", { job_id: id, estimate_id: out["id"], kind: "answered", channel: "counter" }, { approval_lines: lines.map((l, i) => ({ estimate_line_id: l["id"], chosen: i < 2 })) });
    expect(num(job(w, "R-1042")["approved_total"])).toBe(before + num(lines[0]!["gross"])! + num(lines[1]!["gross"])!);
    expect(w.rows.get("estimates")!.find((e) => e["id"] === out["id"])!["state"]).toBe("answered");
  });
  it("numbers go on after the sample's", () => {
    const w = sampleWorld();
    const person = w.rows.get("people")![0]!["id"];
    const made = w.save(counter, "drop_offs", { person_id: person, state: "arrived", source: "counter" }, { jobs: [{ kind_id: w.rows.get("kinds")![0]!["id"], fault: "Squeaks", public_title: "Bike" }] });
    expect(str(made["number"])).toBe("D-0419");
    expect(str(w.rows.get("jobs")!.at(-1)!["number"])).toBe("R-1049");
  });
  it("only the manager voids a job", () => {
    const w = sampleWorld();
    const id = String(job(w, "R-1041")["id"]);
    expect(code(() => w.update(counter, "jobs", id, { state: "voided" }))).toBe("COLUMN_FORBIDDEN");
    expect(w.update(manager, "jobs", id, { state: "voided", void_reason: "Written twice" })["state"]).toBe("voided");
  });
});
