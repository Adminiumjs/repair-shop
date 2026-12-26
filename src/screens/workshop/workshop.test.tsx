// @vitest-environment happy-dom
/** The bench's screens, pressed as at the bench: how many presses each act takes, and what is said when one is refused or lost. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SAMPLE_MOMENT } from "../../data/sample/index.ts";
import { sampleCodes } from "../../data/sample/workshop.ts";
import { str, type Row } from "../../data/rows.ts";
import type { World } from "../../data/world.ts";
import type { StaffPort } from "../../staff/port.ts";
import { staff } from "../../staff/state.ts";
import { clean, control, dialog, field, has, openStaff, press, settle, textOf, type } from "../../testing/render.tsx";
import { kept, send } from "./kept.ts";
import { jump } from "./use.ts";

const jobNo = (w: World, no: string): Row => w.rows.get("jobs")!.find((j) => j["number"] === no)!;
const idNo = (w: World, no: string): string => String(jobNo(w, no)["id"]);
const clocks = (w: World, user: string) => w.rows.get("times")!.filter((t) => t["user_id"] === user && str(t["stopped_at"]) === null);
const card = (page: HTMLElement, no: string) => page.querySelector<HTMLElement>(`[data-job="${no}"]`)!;
const column = (page: HTMLElement, step: string) => page.querySelector<HTMLElement>(`[data-step="${step}"]`)!;
/** Pull the plug: every write and every read finds no connection. */
function unplug(): () => void {
  const port = staff.get().port!;
  const was: Partial<StaffPort> = {};
  for (const name of ["rows", "row", "save", "update", "upload"] as const) {
    (was as Record<string, unknown>)[name] = port[name];
    (port as unknown as Record<string, unknown>)[name] = () => Promise.reject(new TypeError("Failed to fetch"));
  }
  return () => Object.assign(port, was);
}
beforeEach(() => {
  localStorage.clear();
  kept.set({ who: null, list: [], offline: false, refused: [] });
  jump.set({ jobId: null, itemId: null, finding: false });
});
afterEach(async () => {
  vi.useRealTimers();
  await clean();
});

describe("my jobs", () => {
  it("stops the clock in one press, and starts the next job in one more", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo" });
    expect(textOf(page.querySelector(".ws-now"))).toContain("1 h 10of 1 h 30 planned");
    await press(control(page, "Stop"));
    expect(clocks(world, "timo")).toHaveLength(0);
    await press(control(page, "Start"));
    expect(clocks(world, "timo").map((c) => c["job_id"])).toEqual([idNo(world, "R-1025")]);
    expect(textOf(page.querySelector(".ws-now"))).toContain("Silver city bike");
  });
  it("counts whole minutes, whatever second a clock stopped at", async () => {
    const { page } = await openStaff("myjobs", { as: "timo", now: SAMPLE_MOMENT + 41_300 });
    expect(textOf(page.querySelector(".ws-now"))).toMatch(/1 h 10of/);
  });
  it("starts once for a double tap", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo" });
    const start = control(page, "Start");
    await act(async () => { start.click(); start.click(); });
    await settle();
    expect(world.rows.get("times")!.filter((r) => r["job_id"] === idNo(world, "R-1025"))).toHaveLength(1);
  });
  it("offers to join in where somebody else is at work, and both clocks run", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo", prepare: (w) => { w.rows.get("times")!.find((r) => r["user_id"] === "aylin" && str(r["stopped_at"]) === null)!["job_id"] = idNo(w, "R-1025"); } });
    expect(textOf(page)).toContain("Aylin works on it since");
    await press(control(page, "Join in"));
    expect(world.rows.get("times")!.filter((r) => r["job_id"] === idNo(world, "R-1025") && str(r["stopped_at"]) === null)).toHaveLength(2);
  });
  it("says whose a job is when somebody was quicker", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo" });
    const aylin = String(world.rows.get("staff")!.find((p) => p["name"] === "Aylin Demir")!["id"]);
    world.update({ id: "katja", name: "Katja Vogel", roles: ["manager"] }, "jobs", idNo(world, "R-1041"), { technician_id: aylin });
    await press(control(page, "Take R-1041"));
    expect(textOf(page.querySelector('[role="alert"]'))).toBe("Aylin Demir has taken R-1041 already.");
    expect(jobNo(world, "R-1041")["technician_id"]).toBe(aylin);
    expect(has(page, "Take R-1041")).toBe(false);
  });
  it("shows no clock at the phone bench", async () => {
    const { page } = await openStaff("myjobs", { as: "henrik" });
    expect(has(page, "Stop")).toBe(false);
    expect(has(page, "Open the job")).toBe(true);
  });
  it("asks when they stopped when a clock ran over night, and writes the closing time in one press", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo", now: SAMPLE_MOMENT + 86_400_000 });
    expect(textOf(page)).toContain("The clock on R-1042 has run since Tue 09:40.");
    expect(has(page, "Start")).toBe(false);
    await type(field(page, "At another time"), "09:10");
    await press(control(page, "Save"));
    // Before the start on that day it is ten past nine today.
    expect(clocks(world, "timo")).toHaveLength(0);
    expect(world.rows.get("times")!.find((r) => r["job_id"] === idNo(world, "R-1042") && r["started_at"] === "2027-03-09T08:40:00.000Z")!["stopped_at"]).toBe("2027-03-10T08:10:00.000Z");
  });
  it("takes the closing time of that day in one press", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo", now: SAMPLE_MOMENT + 86_400_000 });
    await press(control(page, "At closing, 18:00"));
    expect(world.rows.get("times")!.filter((r) => r["job_id"] === idNo(world, "R-1042")).at(-1)!["stopped_at"]).toBe("2027-03-09T17:00:00.000Z");
  });
  it("keeps a stop pressed without a connection, with its time, and sends it once", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo" });
    const plug = unplug();
    await press(control(page, "Stop"));
    expect(textOf(page)).toContain("One press waits on this device");
    expect(has(page, "Stop")).toBe(false);
    expect(clocks(world, "timo")).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("repairs.bench.timo")!)).toHaveLength(1);
    const at = kept.get().list[0]!.at;
    plug();
    await act(async () => send(staff.get().port!));
    await settle();
    expect(world.rows.get("times")!.filter((r) => r["job_id"] === idNo(world, "R-1042")).at(-1)!["stopped_at"]).toBe(at);
    expect(localStorage.getItem("repairs.bench.timo")).toBeNull();
    expect(textOf(page)).not.toContain("No connection");
  });
  it("starts and stops without a connection, and both land", async () => {
    const { page, world } = await openStaff("myjobs", { as: "timo" });
    const plug = unplug();
    await press(control(page, "Start"));
    expect(textOf(page.querySelector(".ws-now"))).toContain("Silver city bike");
    await press(control(page, "Stop"));
    plug();
    await act(async () => send(staff.get().port!));
    await settle();
    expect(kept.get().refused).toEqual([]);
    expect(clocks(world, "timo")).toHaveLength(0);
    expect(world.rows.get("times")!.filter((r) => r["job_id"] === idNo(world, "R-1025"))).toHaveLength(1);
  });
});

describe("the board", () => {
  it("moves a job in two presses, and says so", async () => {
    const { page, world } = await openStaff("board", { as: "timo" });
    await press(control(card(page, "R-1024"), "Move R-1024 to …"));
    expect([...dialog().querySelectorAll(".ws-ways button")].map(textOf)).toEqual(["In work", "Waiting for approvalNo estimate is waiting", "To doOne part is still missing", "ReadyOne part is still missing"]);
    await press(control(dialog(), "In work"));
    expect(jobNo(world, "R-1024")["state"]).toBe("in_work");
    expect(textOf(document.querySelector(".toast"))).toBe("R-1024 moved to In work.");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
  it("asks how it ended before Ready", async () => {
    const { page, world } = await openStaff("board", { as: "henrik" });
    await press(control(card(page, "R-1019"), "Move R-1019 to …"));
    await press(control(dialog(), "Ready"));
    await press(control(dialog(), "Cannot be repaired"));
    expect([jobNo(world, "R-1019")["state"], jobNo(world, "R-1019")["outcome"]]).toEqual(["ready", "not_repairable"]);
  });
  it("puts a refused job back and says why", async () => {
    const { page, world } = await openStaff("board", { as: "timo" });
    const at = (x: number, y: number, what: string, on: EventTarget) => act(async () => void on.dispatchEvent(new PointerEvent(what, { bubbles: true, pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y })));
    document.elementFromPoint = () => column(page, "to_do");
    await at(10, 10, "pointerdown", card(page, "R-1024"));
    await at(60, 10, "pointermove", document);
    expect(textOf(column(page, "in_work").querySelector(".ws-says"))).toBe("Drop here to start work");
    expect(textOf(column(page, "received").querySelector(".ws-says"))).toBe("A job does not go back here");
    await at(60, 10, "pointerup", document);
    await settle();
    expect(textOf(column(page, "waiting_parts").querySelector('[role="alert"]'))).toMatch(/^Not moved\. One part is still missing: .+, expected /);
    expect(jobNo(world, "R-1024")["state"]).toBe("waiting_parts");
  });
  it("says when a job went on by itself", async () => {
    const { page, world } = await openStaff("board", { as: "katja" });
    const part = world.rows.get("job_parts")!.find((p) => p["title"] === "Motor cable")!;
    world.update({ id: "miriam", name: "Miriam Roth", roles: ["counter"] }, "job_parts", String(part["id"]), { here: true });
    await act(async () => staff.set((s) => ({ version: s.version + 1 })));
    await settle();
    expect(textOf(page)).toContain("R-1036 moved to To do: the last part is here.");
  });
  it("shows one bench, and one person's jobs", async () => {
    const { page } = await openStaff("board", { as: "katja" });
    await press(control(page, "Phones"));
    expect(card(page, "R-1042")).toBeNull();
    expect(card(page, "R-1039")).not.toBeNull();
  });
  it("shows six of a long column, and the rest in one press", async () => {
    const { page } = await openStaff("board", { as: "katja", prepare: (w) => { for (const no of ["R-1019", "R-1020", "R-1039"]) jobNo(w, no)["state"] = "to_do"; } });
    expect(column(page, "to_do").querySelectorAll("[data-job]")).toHaveLength(6);
    await press(control(column(page, "to_do"), "3 more"));
    expect(column(page, "to_do").querySelectorAll("[data-job]")).toHaveLength(9);
  });
});

describe("a job", () => {
  const open = async (no: string, as: string, more: Parameters<typeof openStaff>[1] = {}) => openStaff("job", { as, rest: no, ...more });
  it("holds Ready back for a safety check and leads to it", async () => {
    const { page, world } = await open("R-1042", "timo");
    await press(control(page, "Ready"));
    expect(textOf(page.querySelector('[role="alert"]'))).toContain("Not ready yet. “Brake test” is not ticked.");
    expect(textOf(page.querySelector(".ws-mine"))).toContain("Brake test");
    expect(jobNo(world, "R-1042")["state"]).toBe("in_work");
  });
  it("is ready in two presses once its checks are done, and every clock stops", async () => {
    const { page, world } = await open("R-1042", "timo", { prepare: (w) => { for (const c of w.rows.get("job_checks")!.filter((r) => r["job_id"] === idNo(w, "R-1042"))) c["result"] = "ok"; w.update({ id: "timo", name: "", roles: ["technician"] }, "jobs", idNo(w, "R-1042"), { planned_minutes: 90 }); } });
    await press(control(page, "Ready"));
    expect(textOf(dialog())).toContain("Lena K. gets the message: ready for pickup.");
    await press(control(dialog(), "Repaired"));
    expect(jobNo(world, "R-1042")["state"]).toBe("ready");
    expect(clocks(world, "timo")).toHaveLength(0);
  });
  describe("with something that is not safe", () => {
    const unsafe = (w: World) => {
      for (const c of w.rows.get("job_checks")!.filter((r) => r["job_id"] === idNo(w, "R-1042"))) c["result"] = "ok";
      brake(w)["result"] = "not_ok";
      w.update({ id: "timo", name: "", roles: ["technician"] }, "jobs", idNo(w, "R-1042"), { planned_minutes: 90 });
    };
    const brake = (w: World) => {
      const items = w.rows.get("checklist_items")!.filter((i) => i["key"] === "brake_test").map((i) => i["id"]);
      return w.rows.get("job_checks")!.find((c) => c["job_id"] === idNo(w, "R-1042") && items.includes(c["checklist_item_id"]))!;
    };
    it("is ready only once the customer is told, and it is kept with the job", async () => {
      const { page, world } = await open("R-1042", "timo", { prepare: unsafe });
      await press(control(page, "Ready"));
      const outcome = () => control(dialog(), "Repaired") as HTMLButtonElement;
      expect(outcome().disabled).toBe(true);
      await press(dialog().querySelector<HTMLElement>('input[type="checkbox"]')!);
      expect(outcome().disabled).toBe(true);
      await press(control(dialog(), "The customer does not want it repaired"));
      await press(outcome());
      expect(jobNo(world, "R-1042")["state"]).toBe("ready");
      expect(brake(world)["note"]).toBe("The customer does not want it repaired");
      expect([brake(world)["told"], brake(world)["told_by"]]).toEqual([true, "Timo Brandt"]);
      expect(textOf(page)).toContain("“Brake test” is not OK. The customer is told: The customer does not want it repaired");
    });
    it("asks again once the check has a new answer", async () => {
      const { page, world } = await open("R-1042", "timo", { prepare: (w) => { unsafe(w); Object.assign(brake(w), { told: true, note: "By phone" }); } });
      const row = () => page.querySelector<HTMLElement>('[role="group"][aria-label="Brake test"]')!;
      await press(control(row(), "OK"));
      expect([brake(world)["result"], brake(world)["told"], brake(world)["note"] ?? null]).toEqual(["ok", false, null]);
    });
    it("asks the same on the board", async () => {
      const { page, world } = await openStaff("board", { as: "timo", prepare: unsafe });
      await press(control(card(page, "R-1042"), "Move R-1042 to …"));
      await press(control(dialog(), "Ready"));
      expect((control(dialog(), "Repaired") as HTMLButtonElement).disabled).toBe(true);
      expect((control(dialog(), "Declined") as HTMLButtonElement).disabled).toBe(true);
      expect(jobNo(world, "R-1042")["state"]).toBe("in_work");
    });
  });
  it("shows a technician without prices none, and the manager what was agreed", async () => {
    const bench = await open("R-1042", "timo");
    expect(textOf(bench.page)).not.toMatch(/€|Money/);
    const office = await open("R-1042", "katja");
    expect(textOf(office.page)).toContain("Agreed€127.00");
    expect(textOf(office.page)).toContain("With all 3 extra lines: €229.00");
  });
  it("has nothing to start while the customer has not answered", async () => {
    const { page } = await open("R-1040", "sofia");
    expect(has(page, "Start work")).toBe(false);
    expect(textOf(page)).toContain("No work yet. The estimate waits for an answer since 09:55.");
  });
  it("names a declined safety line, and what a comeback came back from", async () => {
    expect(textOf((await open("R-1031", "aylin")).page)).toContain("Front brake pads declined by the customer. Safety. By link, Fri 18:22.");
    expect(textOf((await open("R-1043", "aylin")).page)).toContain("Comeback of R-0987. Collected Fri 12 Feb. Under warranty.");
  });
  it("ticks a part as fitted in one press", async () => {
    const { page, world } = await open("R-1042", "timo");
    await press(control(page, "Fitted"));
    expect(world.rows.get("job_parts")!.find((p) => p["job_id"] === idNo(world, "R-1042"))!["state"]).toBe("fitted");
  });
  it("keeps a note typed without a connection", async () => {
    const { page, world } = await open("R-1042", "timo");
    await press(control(page, "Write"));
    await type(field(page, "Note"), "Bell is loose");
    const plug = unplug();
    await press(control(page, "Save"));
    expect(textOf(page)).toContain("Bell is looseNot sent yet");
    plug();
    await act(async () => send(staff.get().port!));
    await settle();
    expect(world.rows.get("job_notes")!.filter((n) => n["body"] === "Bell is loose")).toHaveLength(1);
  });
  it("says so when there is no such job", async () => {
    expect(textOf((await open("R-9999", "timo")).page)).toContain("There is no such job.");
  });
});

describe("the checks", () => {
  const open = (no: string, as: string) => openStaff("checks", { as, rest: no });
  const row = (page: HTMLElement, name: string) => page.querySelector<HTMLElement>(`[role="group"][aria-label="${name}"]`)!;
  const checkOf = (w: World, no: string, key: string) => {
    const items = w.rows.get("checklist_items")!.filter((i) => i["key"] === key).map((i) => i["id"]);
    return w.rows.get("job_checks")!.find((c) => c["job_id"] === idNo(w, no) && items.includes(c["checklist_item_id"]));
  };
  it("takes one press a check", async () => {
    const { page, world } = await open("R-1042", "timo");
    expect(textOf(page)).toContain("Checks 6 of 9");
    await press(control(row(page, "Brake test"), "OK"));
    expect(checkOf(world, "R-1042", "brake_test")!["result"]).toBe("ok");
    expect(textOf(page)).toContain("7 are OK");
  });
  it("is not taken back by a second tap a moment later", async () => {
    const { page, world } = await open("R-1042", "timo");
    const ok = control(row(page, "Brake test"), "OK");
    await act(async () => { ok.click(); ok.click(); });
    await settle();
    expect(checkOf(world, "R-1042", "brake_test")!["result"]).toBe("ok");
  });
  it("keeps what is not OK as one finding, however it is typed on", async () => {
    const { page, world } = await open("R-1042", "timo");
    await press(control(row(page, "Battery fitted and locked, if it has one"), "Not OK"));
    await type(field(page, "What did you find?"), "Lock is stiff");
    await press(control(page, "Soon"));
    await type(field(page, "What did you find?"), "Lock is stiff, needs oil");
    await act(async () => void field(page, "What did you find?").dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    await settle();
    const found = world.rows.get("findings")!.filter((f) => String(f["body"]).startsWith("Lock"));
    expect(found.map((f) => [f["body"], f["urgency"]])).toEqual([["Lock is stiff, needs oil", "soon"]]);
    expect(textOf(page)).toContain("Kept as a finding. It can go on an estimate.");
  });
  it("offers Ready at the bottom once nothing is left", async () => {
    const { page } = await open("R-1042", "timo");
    for (const name of ["Brake test", "Test ride", "Battery fitted and locked, if it has one"]) await press(control(row(page, name), "OK"));
    expect(textOf(page)).toContain("All 9 are OK");
    expect(textOf(page.querySelector(".p-foot"))).toBe("Ready");
  });
  it("puts a phone's before and after side by side", async () => {
    const { page } = await open("R-1039", "henrik");
    expect(textOf(page.querySelector(".ws-ba tbody tr"))).toBe("ScreenNot OKOKNot OK");
    expect(textOf(page)).toContain("Never photograph what is on the screen.");
  });
  it("says what cannot be tested without a code", async () => {
    const { page } = await open("R-1035", "henrik");
    expect(textOf(page)).toContain("No code given: full test not possible.");
    expect(textOf(page)).toContain("Checks 4 of 6");
  });
  it("shows a check pressed without a connection at once, and only its last answer is sent", async () => {
    const { page, world } = await open("R-1042", "timo");
    const plug = unplug();
    await press(control(row(page, "Brake test"), "Not OK"));
    await press(control(row(page, "Brake test"), "OK"));
    expect(textOf(page)).toContain("7 are OK");
    expect(kept.get().list).toHaveLength(1);
    plug();
    await act(async () => send(staff.get().port!));
    await settle();
    expect(checkOf(world, "R-1042", "brake_test")!["result"]).toBe("ok");
  });
});

describe("an unlock code", () => {
  beforeEach(() => { sampleCodes.kept = true; });
  afterEach(() => { sampleCodes.kept = false; });
  it("is shown for a minute after one press, then hidden, with whoever looked written down", async () => {
    const { page } = await openStaff("code", { as: "katja", rest: "R-1039" });
    expect(textOf(page)).not.toContain("SAMPLE-CODE");
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    await act(async () => control(page, "Show for 60 seconds").click());
    await act(async () => vi.advanceTimersByTimeAsync(50));
    await act(async () => vi.advanceTimersByTimeAsync(50));
    expect(textOf(page.querySelector(".ws-code"))).toBe("SAMPLE-CODE");
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    vi.useRealTimers();
    await settle();
    expect(page.querySelector(".ws-code")).toBeNull();
    expect(textOf(page)).toContain("Hidden again. Seen by K. Vogel");
    expect(textOf(page)).toContain("Who looked managers only");
  });
  it("is gone at once when Hide is pressed, and is nowhere on the device", async () => {
    const { page } = await openStaff("code", { as: "katja", rest: "R-1039" });
    await press(control(page, "Show for 60 seconds"));
    await press(control(page, "Hide"));
    expect(document.documentElement.outerHTML).not.toContain("SAMPLE-CODE");
    expect(JSON.stringify({ ...localStorage })).not.toContain("SAMPLE-CODE");
  });
  it("says there is none", async () => {
    const { page } = await openStaff("code", { as: "katja", rest: "R-1035" });
    expect(textOf(page)).toContain("No codeThe customer did not leave one.");
    expect(has(page, "Show for 60 seconds")).toBe(false);
  });
});
