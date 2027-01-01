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
  it("a package put on a draft without a price carries the shop's own, which the bench is not shown", () => {
    const w = sampleWorld();
    const draft = w.rows.get("estimates")!.find((e) => e["state"] === "draft")!;
    const pack = w.rows.get("packages")!.find((p) => p["price"] !== null)!;
    const line = { estimate_id: draft["id"], package_id: pack["id"], type: "work", title: "Service", quantity: 1 };
    const made = w.save(bench, "estimate_lines", line);
    const kept = (id: unknown) => w.rows.get("estimate_lines")!.find((l) => l["id"] === id)!;
    expect(Object.keys(w.read(bench, "estimate_lines").find((l) => l["id"] === made["id"])!)).not.toContain("price");
    expect(kept(made["id"])["price"]).toBe(pack["price"]);
    // A price somebody types stays, and one the counter takes away does not come back.
    const own = w.save(counter, "estimate_lines", { ...line, price: 1 })["id"];
    expect(kept(own)["price"]).toBe(1);
    w.update(counter, "estimate_lines", String(own), { price: null });
    expect(kept(own)["price"]).toBeNull();
  });
  it("a yes to two of three writes two lines on the job, and changes what was agreed", () => {
    const w = sampleWorld();
    const id = String(job(w, "R-1042")["id"]);
    const out = w.rows.get("estimates")!.find((e) => e["job_id"] === id && e["state"] === "sent")!;
    const lines = w.rows.get("estimate_lines")!.filter((l) => l["estimate_id"] === out["id"]);
    const before = num(job(w, "R-1042")["approved_total"])!;
    expect(code(() => w.save(counter, "approvals", { job_id: id, estimate_id: out["id"], kind: "answered", channel: "counter" }))).toBe("FORBIDDEN");
    expect(code(() => w.update(counter, "estimates", String(out["id"]), { state: "answered" }))).toBe("COLUMN_FORBIDDEN");
    w.answer(counter, String(out["id"]), { chosen: new Map(lines.map((l, i) => [String(l["id"]), i < 2])), channel: "counter", once: "a-press-of-the-counter" });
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
  it("makes an invoice, numbered after the last one a real shop would count", () => {
    const w = sampleWorld();
    const ready = job(w, "R-1033");
    const line = w.rows.get("job_lines")!.find((l) => l["job_id"] === ready["id"])!;
    const made = w.save(counter, "invoices", { drop_off_id: ready["drop_off_id"], job_id: ready["id"], buyer_name: "Eva Brühl" }, { invoice_lines: [{ title: line["title"], quantity: 1, price: line["price"], tax_rate: 19, with_tax: true, job_line_id: line["id"] }] });
    expect(made["number"]).toBe("SP-0213");
  });
  it("keeps the reason an invoice was taken back for", () => {
    const w = sampleWorld();
    const invoices = w.rows.get("invoices")!;
    const gone = invoices.find((r) => r["state"] === "void")!;
    expect(code(() => w.update(manager, "invoices", String(gone["id"]), { void_reason: "Something else" }))).toBe("COLUMN_FORBIDDEN");
  });
  it("lets nobody shorten the warranty of agreed work: before the yes is billed, after the item is gone, and by no step back", () => {
    const w = sampleWorld();
    const line = (source: string, state: string): string => String(w.rows.get("job_lines")!.find((l) => l["source"] === source && l["type"] === "work" && w.rows.get("jobs")!.some((j) => j["id"] === l["job_id"] && j["state"] === state))!["id"]);
    const months = (id: string) => num(w.rows.get("job_lines")!.find((l) => l["id"] === id)!["warranty_months"]);
    for (const id of [line("approved", "in_work"), line("approved", "collected")]) {
      w.update(manager, "job_lines", id, { warranty_months: 36 });
      for (const who of [counter, manager]) for (const less of [24, 35]) expect(code(() => w.update(who, "job_lines", id, { warranty_months: less }))).toBe("VALIDATION_FAILED");
      w.update(counter, "job_lines", id, { warranty_months: 48 });
      expect(months(id)).toBe(48);
    }
  });
  it("takes a quick job with its handover in one save, and works the warranty out from its work", () => {
    const w = sampleWorld();
    const kind = w.rows.get("kinds")![0]!["id"];
    const made = w.save(counter, "jobs", { quick: true, state: "ready", outcome: "repaired", kind_id: kind, public_title: "Bike" }, { job_lines: [{ type: "work", title: "Flat tyre", quantity: 1, price: 12, source: "agreed", warranty_months: 24 }], handovers: [{ proof: "known" }] });
    expect(made["state"]).toBe("collected");
    expect(w.rows.get("handovers")!.at(-1)!["warranty_until"]).toBe("2029-03-09");
  });
  it("has every part of the work already: a first save makes none", () => {
    const w = sampleWorld();
    const before = w.rows.get("job_parts")!.length;
    w.save(counter, "people", { name: "Somebody" });
    expect(w.rows.get("job_parts")!).toHaveLength(before);
  });
  it("two never get the same job, and one person has one clock", () => {
    const w = sampleWorld();
    const id = String(job(w, "R-1041")["id"]);
    const [timo, aylin] = w.rows.get("staff")!.filter((p) => p["role_note"] === "technician").map((p) => p["id"]);
    const was = { technician_id: job(w, "R-1041")["technician_id"] };
    const next = was.technician_id === timo ? aylin : timo;
    w.update(bench, "jobs", id, { technician_id: next }, undefined, was);
    expect(code(() => w.update(bench, "jobs", id, { technician_id: was.technician_id }, undefined, was))).toBe("ROW_CHANGED");
    const start = () => w.save(bench, "times", { job_id: id, started_at: "2027-03-09T09:15:00.000Z" });
    const running = w.rows.get("times")!.find((t) => t["user_id"] === "timo" && t["stopped_at"] === null);
    if (running === undefined) start();
    expect(code(start)).toBe("VALIDATION_FAILED");
  });
  it("a job is not Repaired while a check is open, and is once the same save closes nothing more", () => {
    const w = sampleWorld();
    const one = job(w, "R-1042");
    expect(num(one["open_checks"])).toBeGreaterThan(0);
    expect(code(() => w.update(bench, "jobs", String(one["id"]), { state: "ready", outcome: "repaired" }))).toBe("STATE_MOVE_REFUSED");
    // It cannot be repaired: nobody waits for the rest of the checks.
    expect(w.update(bench, "jobs", String(one["id"]), { state: "ready", outcome: "not_repairable" })["state"]).toBe("ready");
  });
});
