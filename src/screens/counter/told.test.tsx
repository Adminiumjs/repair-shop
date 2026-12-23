// @vitest-environment happy-dom
/** Who is told, who has to be called, and what is known of an item that comes back. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SAMPLE_MOMENT, sampleWorld } from "../../data/sample/index.ts";
import type { Row } from "../../data/rows.ts";
import type { World } from "../../data/world.ts";
import { richly, translator } from "../../i18n/index.tsx";
import { kindOf } from "../../staff/ports/calls.ts";
import { staff } from "../../staff/state.ts";
import { clean, control, has, openStaff, press, textOf, type } from "../../testing/render.tsx";
import { clearDrafts } from "./drafts.ts";
import { whyOf } from "./Messages.tsx";

beforeEach(() => clearDrafts());
afterEach(clean);

const all = (world: World, table: string): Row[] => world.rows.get(table) ?? [];
const jobNo = (world: World, no: string): Row => all(world, "jobs").find((j) => j["number"] === no)!;
const at = () => staff.get().view;
const main = (page: HTMLElement) => textOf(page.querySelector("main"));
let next = 9000;
/** A message Adminium wrote and could not send. */
function lost(world: World, no: string, kind: string, more: Row = {}): Row {
  const job = jobNo(world, no);
  const row: Row = { id: String((next += 1)), kind, state: "skipped", person_id: job["person_id"], drop_off_id: job["drop_off_id"], job_id: job["id"], to_address: null, error: "No email on file", skip_reason: null, text_reason: null, called: false, created_at: new Date(SAMPLE_MOMENT - 600_000).toISOString(), ...more };
  world.rows.set("messages", [...all(world, "messages"), row]);
  return row;
}

describe("a customer no message reaches", () => {
  it("is on Today with the number, and gone when somebody ticks that they called", async () => {
    let row: Row = {};
    const { page, world } = await openStaff("today", { prepare: (w) => { row = lost(w, "R-1033", "ready"); } });
    const calls = page.querySelector<HTMLElement>(".c-calls")!;
    const phone = String(all(world, "people").find((p) => String(p["id"]) === String(row["person_id"]))!["phone"]);
    expect(textOf(calls)).toContain("Please call");
    expect(textOf(calls)).toContain("It is ready for pickup.");
    expect(calls.querySelector("a")!.getAttribute("href")).toBe(`tel:${phone.replace(/[^\d+]/g, "")}`);
    await press(control(calls, "Called"));
    expect(all(world, "messages").find((m) => m["id"] === row["id"])!["called"]).toBe(true);
    expect(page.querySelector(".c-calls")).toBeNull();
  });
  it("is not called for what is no longer so, for what got through another way, or for a made-up row", async () => {
    const { page } = await openStaff("today", { prepare: (w) => {
      lost(w, "R-1033", "waiting");
      lost(w, "R-1033", "ready", { skip_reason: "no-longer-needed" });
      lost(w, "R-1032", "ready", { error: "Sample data (never sent)" });
      lost(w, "R-1032", "ready_text", { state: "failed" });
      lost(w, "R-1032", "ready", { state: "sent", to_address: "somebody@example.com", error: null });
      lost(w, "R-1033", "invoice_sent");
    } });
    expect(page.querySelector(".c-calls")).toBeNull();
  });
  it("reads in words why a message did not go, and offers the link only where there is one", async () => {
    expect(whyOf({ kind: "ready", error: "No email on file" })).toBe("counter.messages.why.address");
    expect(whyOf({ kind: "ready_text", error: "x" })).toBe("counter.messages.why.number");
    expect(whyOf({ kind: "ready", skip_reason: "no-longer-needed" })).toBe("counter.messages.why.late");
    expect(whyOf({ kind: "ready", error: "550 no such user", to_address: "a@b.example" })).toBe("counter.messages.why.other");
    expect(kindOf({ kind: "approve_again_text" })).toBe("approve_again");
    const { page } = await openStaff("messages", { prepare: (w) => { w.rows.set("messages", []); lost(w, "R-1033", "invoice_sent", { skip_reason: "no-longer-needed", error: null }); } });
    expect(main(page)).toContain("It was no longer needed.");
    expect(main(page)).not.toContain("no-longer-needed");
    expect(has(page, "Send the link again")).toBe(false);
  });
});

describe("what a declined job comes to", () => {
  it("is the agreed check fee, on Today as at the handover", async () => {
    const { page } = await openStaff("today", { prepare: (w) => {
      const job = jobNo(w, "R-1033");
      for (const l of all(w, "job_lines")) if (String(l["job_id"]) === String(job["id"])) l["state"] = "dropped";
      Object.assign(job, { outcome: "declined", check_fee_agreed: 25, to_bill: 0 });
    } });
    const row = [...page.querySelectorAll<HTMLElement>("[aria-labelledby=t-r] li")].find((li) => textOf(li).includes("R-1033"))!;
    expect(textOf(row)).toContain("€25.00");
  });
});

describe("an item that comes back", () => {
  const collected = (w: World) => all(w, "jobs").find((j) => j["state"] === "collected" && j["item_id"] !== null && all(w, "job_lines").some((l) => String(l["job_id"]) === String(j["id"]) && Number(l["warranty_months"]) >= 12))!;
  it("is led to its page from the collected job and from the item's history", async () => {
    const id = String(collected(sampleWorld())["id"]);
    const { page } = await openStaff("job", { rest: id });
    await press(control(page, "It came back"));
    expect([at(), staff.get().rest]).toEqual(["comeback", id]);
    clean();
    const history = await openStaff("items", { rest: String(collected(sampleWorld())["item_id"]) });
    expect(has(history.page, "It came back")).toBe(true);
  });
  it("says by itself at the drop-off that work on it is under warranty", async () => {
    const { page, world } = await openStaff("people", { rest: String(collected(sampleWorld())["person_id"]) });
    await press(control(page, /New drop-off/));
    expect(at()).toBe("intake");
    const name = String(all(world, "items").find((i) => String(i["id"]) === String(collected(world)["item_id"]))!["public_name"]);
    await press([...page.querySelectorAll<HTMLElement>("button.c-item")].find((b) => textOf(b).includes(name))!);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(main(page)).toContain("Under warranty until");
    await press(control(page, "It came back"));
    expect(at()).toBe("comeback");
  });
});

describe("how an item came in", () => {
  it("is read on the job's page: marks, answers, what stays, and what was agreed", async () => {
    const { page } = await openStaff("job", { prepare: (w) => {
      const job = jobNo(w, "R-1033");
      job["limit_amount"] = 50;
      w.rows.set("marks", [...all(w, "marks"), { id: "9901", job_id: job["id"], place: "Frame", what: "dent", state: "written" }]);
      w.rows.set("accessories", [...all(w, "accessories"), { id: "9902", job_id: job["id"], what: "Lock", state: "written" }]);
    }, rest: String(jobNo(sampleWorld(), "R-1033")["id"]) });
    for (const said of ["At the drop-off", "Frame: Dent", "Lock", "May be spent without asking: €50.00"]) expect(main(page), said).toContain(said);
  });
});

describe("a drop-off the customer has signed", () => {
  it("shows its pictures page closed, and takes damage seen later as an entry of its own", async () => {
    const w0 = sampleWorld();
    const [dropId, jobId] = [String(jobNo(w0, "R-1033")["drop_off_id"]), String(jobNo(w0, "R-1033")["id"])];
    const { page, world } = await openStaff("photos", { rest: dropId });
    expect(main(page)).toContain("This drop-off is finished.");
    expect(main(page)).not.toContain("Tap the place");
    await press(control(page, "Damage seen later"));
    await type(document.querySelector("textarea")!, "Crack in the saddle");
    await press(control(document, "Save"));
    expect(all(world, "findings").at(-1)).toMatchObject({ job_id: jobId, body: "Crack in the saddle", seen_later: true });
    expect(all(world, "marks").filter((m) => String(m["job_id"]) === jobId)).toEqual([]);
    expect(main(page)).toContain("Crack in the saddle");
  });
});

describe("a date at the end of a sentence", () => {
  it("brings one full stop, not two", () => {
    expect(translator("en-US")("counter.back.until", { d: "13. Jan." }).endsWith("..")).toBe(false);
    const shown = JSON.stringify(richly("am {d}. Bitte", { d: "13. Jan." }));
    expect(shown).toContain("\" Bitte\"");
  });
});
