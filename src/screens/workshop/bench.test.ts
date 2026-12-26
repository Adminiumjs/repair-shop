/** What the bench decides and adds up: time worked, where a job may go, what a card says, and who is first. */
import { describe, expect, it, onTestFinished } from "vitest";

import { SAMPLE_MOMENT, SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import { str, type Row } from "../../data/rows.ts";
import type { World } from "../../data/world.ts";
import { STATES } from "../../manifest/states.ts";
import { sampleCodes } from "../../data/sample/workshop.ts";
import { sampleStaff } from "../../staff/sample.ts";
import type { StaffPort } from "../../staff/port.ts";
import { instantIn } from "../../i18n/format.ts";
import {
  addFinding, checksOf, codeOf, endAt, firstOpen, forgotten, likelyEnd, makeReady, markOf, minutesOf, moveJob, myClock, openChecks, pastOf, readBoard, readJob, readMine, refsIn, sendPhoto, setCheck, showCode, startWork, STEPS, stopClock, takeJob, waysOf, workedMinutes,
} from "../../staff/ports/workshop.ts";

const ZONE = "Europe/Berlin";
const time = (from: string, to: string | null = null, minutes: number | null = null): Row => ({ id: "1", started_at: from, stopped_at: to, minutes });
const ms = (at: string) => Date.parse(at);
const portOf = (w: World, id: string): StaffPort => sampleStaff(w, SAMPLE_PEOPLE.find((p) => p.id === id)!);
const jobNo = (w: World, no: string): Row => w.rows.get("jobs")!.find((j) => j["number"] === no)!;
const idNo = (w: World, no: string): string => String(jobNo(w, no)["id"]);
const staffOf = (w: World, name: string): string => String(w.rows.get("staff")!.find((p) => String(p["name"]).startsWith(name))!["id"]);
const refused = (p: Promise<unknown>) => p.then(() => null, (e: { code?: string; details?: { requires?: string } }) => e.details?.requires ?? e.code);

describe("time worked", () => {
  it("counts whole minutes, over midnight too", () => {
    expect(minutesOf(time("2027-03-09T21:30:00Z", "2027-03-10T00:10:59Z"), 0)).toBe(160);
    expect(minutesOf(time("2027-03-09T21:30:00Z"), ms("2027-03-09T21:30:59Z"))).toBe(0);
  });
  it("counts what really passed in the nights the clocks change", () => {
    // 01:30 to 03:30 on the wall is one hour in spring, and three in autumn.
    expect(minutesOf(time(instantIn("2027-03-28", "01:30", ZONE), instantIn("2027-03-28", "03:30", ZONE)), 0)).toBe(60);
    expect(minutesOf(time(instantIn("2027-10-31", "01:30", ZONE), instantIn("2027-10-31", "03:30", ZONE)), 0)).toBe(180);
  });
  it("never counts below nothing when a device's clock is behind", () => {
    expect(minutesOf(time("2027-03-09T10:00:00Z"), ms("2027-03-09T09:59:00Z"))).toBe(0);
  });
  it("adds everybody up: what Adminium worked out for a stopped clock, and what runs", () => {
    const now = ms("2027-03-09T10:00:00Z");
    expect(workedMinutes([time("2027-03-09T08:00:00Z", "2027-03-09T08:31:00Z", 30), time("2027-03-09T09:20:00Z"), time("2027-03-09T09:50:00Z")], now)).toBe(30 + 40 + 10);
    expect(workedMinutes([], now)).toBe(0);
  });
  it("finds the moment of a time on the wall on either side of a change", () => {
    expect(instantIn("2027-03-28", "01:30", ZONE)).toBe("2027-03-28T00:30:00.000Z");
    expect(instantIn("2027-03-28", "03:00", ZONE)).toBe("2027-03-28T01:00:00.000Z");
    expect(instantIn("2027-10-31", "03:30", ZONE)).toBe("2027-10-31T02:30:00.000Z");
    expect(instantIn("2027-07-01", "18:00", "America/New_York")).toBe("2027-07-01T22:00:00.000Z");
  });
});

describe("a clock left running over night", () => {
  const hours = [{ weekday: "mon", open: 1, opens: "09:00", closes: "18:00" }, { weekday: "sun", open: 0, opens: null, closes: null }];
  const monday = time("2027-03-08T15:50:00Z");
  const morning = ms("2027-03-09T08:00:00Z");
  it("is one of an earlier day that nobody can still be at", () => {
    expect(forgotten(monday, morning, ZONE)).toBe(true);
    expect(forgotten(monday, ms("2027-03-08T22:00:00Z"), ZONE)).toBe(false);
    // Somebody who works past midnight is left alone.
    expect(forgotten(time("2027-03-08T21:30:00Z"), ms("2027-03-08T23:20:00Z"), ZONE)).toBe(false);
    expect(forgotten({ ...monday, stopped_at: "2027-03-08T16:00:00Z" }, morning, ZONE)).toBe(false);
  });
  it("most likely ended when the shop closed, if it was started before", () => {
    expect(likelyEnd(monday, hours, ZONE)).toBe("2027-03-08T17:00:00.000Z");
    expect(likelyEnd(time("2027-03-08T18:00:00Z"), hours, ZONE)).toBeNull();
    expect(likelyEnd(time("2027-03-07T10:00:00Z"), hours, ZONE)).toBeNull();
  });
  it("takes a typed end on the same day, or past midnight, never ahead of now", () => {
    expect(endAt(monday, "17:30", morning, ZONE)).toBe("2027-03-08T16:30:00.000Z");
    expect(endAt(monday, "0:15", morning, ZONE)).toBe("2027-03-08T23:15:00.000Z");
    expect(endAt(monday, "16:00", morning, ZONE)).toBeNull();
    expect(endAt(monday, "half six", morning, ZONE)).toBeNull();
  });
});

describe("where a job may go", () => {
  const job = (more: Row): Row => ({ state: "to_do", live_lines: 1, parts_missing: 0, open_checks: 0, open_estimates: 0, has_check_step: true, has_approval_step: true, has_parts_step: true, ...more });
  const why = (j: Row, to: string, undo = false) => waysOf(j, undo).find((w) => w.to === to)!.why?.key ?? null;
  it("never offers a move Adminium does not know", () => {
    const moves = STATES["jobs"]!["moves"] as Record<string, (string | { to: string })[]>;
    for (const from of STEPS)
      for (const way of waysOf(job({ state: from, open_estimates: 1, parts_missing: from === "waiting_parts" ? 0 : 1 }), true).filter((w) => w.why === null))
        expect(moves[from]!.map((m) => (typeof m === "string" ? m : m.to)), `${from} to ${way.to}`).toContain(way.to);
  });
  it("says why a waiting job stays: the board's own example", () => {
    const waiting = job({ state: "waiting_parts", parts_missing: 1 });
    expect(waysOf(waiting, false).map((w) => [w.to, w.why?.key ?? null])).toEqual([["received", "back"], ["checking", "checked"], ["waiting_approval", "noEstimate"], ["to_do", "missing"], ["in_work", null], ["ready", "missing"]]);
  });
  it("wants agreed work before To do, and To do before In work", () => {
    expect(why(job({ state: "received", live_lines: 0 }), "to_do")).toBe("noWork");
    expect(why(job({ state: "received", live_lines: 0 }), "in_work")).toBe("noWork");
    expect(why(job({ state: "checking" }), "in_work")).toBe("first");
    expect(why(job({ state: "checking" }), "to_do")).toBeNull();
  });
  it("holds Ready for a part and for a check", () => {
    expect(why(job({ parts_missing: 2 }), "ready")).toBe("missing");
    expect(why(job({ open_checks: 1 }), "ready")).toBe("checks");
    expect(why(job({}), "ready")).toBeNull();
  });
  it("skips the steps a kind does without, and parks nothing that waits for nothing", () => {
    expect(why(job({ state: "received", has_check_step: 0 }), "checking")).toBe("noStep");
    expect(why(job({}), "waiting_parts")).toBe("noneMissing");
  });
  it("takes Ready back only for whoever may", () => {
    expect(why(job({ state: "ready" }), "in_work")).toBe("isReady");
    expect(why(job({ state: "ready" }), "in_work", true)).toBeNull();
    expect(why(job({ state: "ready" }), "to_do", true)).toBe("isReady");
  });
});

describe("the board", () => {
  it("has every open job once, the late ones first, each with the one strip that matters", async () => {
    const { cards } = await readBoard(portOf(sampleWorld(), "timo"));
    expect(cards).toHaveLength(31);
    const of = (step: string) => cards.filter((c) => c.step === step).map((c) => c.no);
    expect(Object.fromEntries(STEPS.map((s) => [s, of(s).length]))).toEqual({ received: 5, checking: 4, waiting_approval: 5, waiting_parts: 4, to_do: 6, in_work: 4, ready: 3 });
    const mark = (no: string) => cards.find((c) => c.no === no)!.mark?.kind ?? null;
    expect([mark("R-1024"), mark("R-1025"), mark("R-1042"), mark("R-1036"), mark("R-1043"), mark("R-0921"), mark("R-1019")]).toEqual(["late", "late", "extra", "part", "comeback", null, null]);
    expect(of("to_do")[0]).toBe("R-1025");
    expect(of("in_work")[0]).toBe("R-1042");
    expect(cards.find((c) => c.no === "R-1036")!.part).toEqual({ title: "Motor cable", due: "2027-03-10" });
  });
  it("says an answer is here only while the job still waits", () => {
    const row = { state: "waiting_approval", answers_count: 1, open_estimates: 0, promised_at: "2027-03-12T10:00:00Z" };
    const now = ms("2027-03-09T09:00:00Z");
    expect(markOf(row, null, now, ZONE)).toEqual({ kind: "answer" });
    expect(markOf({ ...row, open_estimates: 1 }, null, now, ZONE)).toBeNull();
    expect(markOf({ ...row, state: "ready", promised_at: "2027-03-01T10:00:00Z" }, null, now, ZONE)).toBeNull();
  });
});

describe("my jobs", () => {
  it("puts the job on the clock on top, then mine by promise, then what is free", async () => {
    const w = sampleWorld();
    const read = await readMine(portOf(w, "timo"));
    expect(read.clock?.job?.["number"]).toBe("R-1042");
    expect(workedMinutes(read.times, SAMPLE_MOMENT)).toBe(70);
    expect(read.next.map((j) => j["number"])).toEqual(["R-1025", "R-1021", "R-1037"]);
    expect(read.free.map((j) => j["number"]).slice(0, 3)).toEqual(["R-1041", "R-1045", "R-1046"]);
    expect(read.free).toHaveLength(5);
  });
  it("shows the phone bench its job without a clock, and what is free on its own bench first", async () => {
    const read = await readMine(portOf(sampleWorld(), "henrik"));
    expect(read.clock).toBeNull();
    expect(read.now?.["number"]).toBe("R-1039");
    expect(read.free.map((j) => j["number"])[0]).toBe("R-1044");
    expect(read.free.length).toBeGreaterThan(1);
  });
  it("says a job came back when its last part arrived today", async () => {
    const w = sampleWorld();
    const part = w.rows.get("job_parts")!.find((p) => p["title"] === "Motor cable")!;
    w.update({ id: "miriam", name: "Miriam Roth", roles: ["counter"] }, "job_parts", String(part["id"]), { here: true });
    const read = await readMine(portOf(w, "aylin"));
    expect([read.back?.job["number"], read.back?.part]).toEqual(["R-1036", "Motor cable"]);
    expect(read.next.map((j) => j["number"])).not.toContain("R-1036");
  });
});

describe("the clock", () => {
  it("stops the one that runs and starts here, in one press", async () => {
    const w = sampleWorld();
    const port = portOf(w, "timo");
    await startWork(port, idNo(w, "R-1025"), { clock: true, staffId: staffOf(w, "Timo") });
    expect(jobNo(w, "R-1025")["state"]).toBe("in_work");
    const mine = w.rows.get("times")!.filter((t) => t["user_id"] === "timo" && str(t["stopped_at"]) === null);
    expect(mine.map((t) => t["job_id"])).toEqual([idNo(w, "R-1025")]);
  });
  it("pressed twice, runs once", async () => {
    const w = sampleWorld();
    const port = portOf(w, "timo");
    const start = () => startWork(port, idNo(w, "R-1025"), { clock: true, staffId: staffOf(w, "Timo") });
    await Promise.all([start(), start()]);
    expect(w.rows.get("times")!.filter((t) => t["job_id"] === idNo(w, "R-1025"))).toHaveLength(1);
  });
  it("runs for two people on one job, and Ready stops both", async () => {
    const w = sampleWorld();
    const [timo, aylin] = [portOf(w, "timo"), portOf(w, "aylin")];
    const id = idNo(w, "R-1021");
    await startWork(timo, id, { clock: true, staffId: staffOf(w, "Timo") });
    await startWork(aylin, id, { clock: true, staffId: staffOf(w, "Aylin") });
    expect(jobNo(w, "R-1021")["technician_id"]).toBe(staffOf(w, "Timo"));
    expect(w.rows.get("times")!.filter((t) => t["job_id"] === id && str(t["stopped_at"]) === null)).toHaveLength(2);
    await makeReady(timo, id, "declined");
    expect(w.rows.get("times")!.filter((t) => t["job_id"] === id && str(t["stopped_at"]) === null)).toHaveLength(0);
    expect(await myClock(aylin)).toBeNull();
  });
  it("keeps the time it was stopped at when it is stopped again, and never ends before it began", async () => {
    const w = sampleWorld();
    const port = portOf(w, "timo");
    const running = (await myClock(port))!;
    await stopClock(port, String(running["id"]), "2027-03-09T09:15:00.000Z");
    await stopClock(port, String(running["id"]));
    expect((await port.row("times", String(running["id"])))!["stopped_at"]).toBe("2027-03-09T09:15:00.000Z");
  });
  it("is not started on a kind whose time is not measured", async () => {
    const w = sampleWorld();
    await startWork(portOf(w, "henrik"), idNo(w, "R-1023"), { clock: false, staffId: staffOf(w, "Henrik") });
    expect(jobNo(w, "R-1023")["state"]).toBe("in_work");
    expect(w.rows.get("times")!.some((t) => t["job_id"] === idNo(w, "R-1023"))).toBe(false);
  });
});

describe("taking a job", () => {
  it("is the first one's, and the second is told whose it is", async () => {
    const w = sampleWorld();
    const id = idNo(w, "R-1045");
    expect(await takeJob(portOf(w, "timo"), id, staffOf(w, "Timo"))).toBeNull();
    expect(await takeJob(portOf(w, "aylin"), id, staffOf(w, "Aylin"))).toBe("Timo Brandt");
    expect(await takeJob(portOf(w, "timo"), id, staffOf(w, "Timo"))).toBeNull();
    expect(jobNo(w, "R-1045")["technician_id"]).toBe(staffOf(w, "Timo"));
    // Just come in and taken: it stays in sight, on the list of whoever took it.
    expect(jobNo(w, "R-1045")["state"]).toBe("received");
    expect((await readMine(portOf(w, "timo"))).next.map((j) => j["number"])).toContain("R-1045");
  });
});

describe("the checks", () => {
  it("count as open from the first day, whether or not a row is written", async () => {
    const w = sampleWorld();
    const read = (await readJob(portOf(w, "aylin"), idNo(w, "R-1031")))!;
    expect(read.checks).toHaveLength(9);
    expect(openChecks(read.checks)).toHaveLength(9);
    expect(read.checks.slice(0, 3).every((c) => c.when === "before")).toBe(true);
  });
  it("sends whoever presses Ready to a safety check first", async () => {
    const w = sampleWorld();
    const read = (await readJob(portOf(w, "timo"), idNo(w, "R-1042")))!;
    expect(firstOpen(read.checks)!.item["key"]).toBe("brake_test");
  });
  it("hold Ready back for a repaired job even where no row was ever written, and not for one given back", async () => {
    const w = sampleWorld();
    const port = portOf(w, "timo");
    const id = idNo(w, "R-1021");
    expect(await refused(makeReady(port, id, "repaired"))).toBe("may_be_ready");
    expect(w.rows.get("job_checks")!.filter((c) => c["job_id"] === id)).toHaveLength(9);
    await makeReady(port, id, "returned_as_is");
    expect(jobNo(w, "R-1021")["state"]).toBe("ready");
  });
  it("take a press, a second thought, and the same press twice", async () => {
    const w = sampleWorld();
    const port = portOf(w, "timo");
    const id = idNo(w, "R-1021");
    const item = String((await readJob(port, id))!.checks[0]!.item["id"]);
    const rows = () => w.rows.get("job_checks")!.filter((c) => c["job_id"] === id);
    await Promise.all([setCheck(port, id, item, "before", "ok"), setCheck(port, id, item, "before", "ok")]);
    expect(rows().map((r) => r["result"])).toEqual(["ok"]);
    await setCheck(port, id, item, "before", null);
    expect(rows().map((r) => r["result"])).toEqual([null]);
  });
  it("leave out what the shop no longer checks, but never what was answered", () => {
    const lists = [{ id: "1", kind_id: "7", when: "after", active: true, position: 0 }, { id: "2", kind_id: "8", when: "after", active: true, position: 0 }];
    const items = [{ id: "1", checklist_id: "1", active: 0, position: 0 }, { id: "2", checklist_id: "1", active: 0, position: 1 }, { id: "3", checklist_id: "1", active: 1, position: 2 }, { id: "4", checklist_id: "2", active: 1, position: 0 }];
    expect(checksOf("7", lists, items, [{ checklist_item_id: "1", when: "after", result: "ok" }]).map((c) => c.item["id"])).toEqual(["1", "3"]);
  });
});

describe("findings, photos and the past", () => {
  it("do not write a finding twice when its answer never came", async () => {
    const w = sampleWorld();
    const port = portOf(w, "timo");
    const id = idNo(w, "R-1021");
    const at = new Date(SAMPLE_MOMENT).toISOString();
    const one = await addFinding(port, id, { body: "Chain worn", urgency: "soon" });
    expect((await addFinding(port, id, { body: "Chain worn", urgency: "soon" }, at))["id"]).toBe(one["id"]);
  });
  it("keep photos together on one finding, six at the most", async () => {
    const w = sampleWorld();
    const port = portOf(w, "timo");
    const id = idNo(w, "R-1021");
    for (let i = 0; i < 7; i += 1) await sendPhoto(port, id, new Blob(["x"]), `${String(i)}.jpg`, { body: "Photo" });
    expect(w.rows.get("findings")!.filter((f) => f["job_id"] === id).map((f) => refsIn(f["photos"]).length)).toEqual([6, 1]);
  });
  it("read a list of photos however the database keeps it", () => {
    expect([refsIn(["a", "b"]), refsIn('["a","b"]'), refsIn("a"), refsIn(null), refsIn("[broken")]).toEqual([["a", "b"], ["a", "b"], ["a"], [], []]);
  });
  it("tell what happened, the last thing first", async () => {
    const w = sampleWorld();
    const past = pastOf((await readJob(portOf(w, "timo"), idNo(w, "R-1042")))!);
    expect(past.map((p) => p.kind)).toEqual(["extra", "findings", "started", "answered", "sent", "takenIn"]);
    expect(past[0]).toMatchObject({ n: 3 });
    expect(past[1]).toMatchObject({ n: 3, by: "Timo Brandt" });
  });
  it("name what the customer declined", async () => {
    const w = sampleWorld();
    const read = (await readJob(portOf(w, "aylin"), idNo(w, "R-1031")))!;
    expect(read.declined.map((d) => d.line["title"])).toEqual(["Front brake pads"]);
  });
});

describe("Ready, taken back", () => {
  it("is the counter's to do", async () => {
    const w = sampleWorld();
    const ready = jobNo(w, "R-1033");
    await expect(moveJob(portOf(w, "timo"), ready, "in_work")).rejects.toMatchObject({ code: "STATE_MOVE_REFUSED", details: { roles: expect.anything() } });
    await moveJob(portOf(w, "miriam"), ready, "in_work");
    expect(jobNo(w, "R-1033")["state"]).toBe("in_work");
  });
});

describe("an unlock code", () => {
  it("is only played by the sample, and each look is written down first", async () => {
    const w = sampleWorld();
    const port = portOf(w, "katja");
    const job = jobNo(w, "R-1039");
    expect((await codeOf(port, job, "en-US")).state).toBe("notKept");
    sampleCodes.kept = true;
    onTestFinished(() => { sampleCodes.kept = false; });
    expect((await codeOf(port, job, "en-US")).state).toBe("kept");
    await showCode(port, job, "Henrik Lund");
    expect((await codeOf(port, job, "en-US")).looks!.map((l) => l.name)).toEqual(["Henrik Lund", "Sofia Marek"]);
    expect(await showCode(port, jobNo(w, "R-1035"), "Henrik Lund")).toBeNull();
  });
  it("is not kept by a live shop yet, and says so", async () => {
    const live = { ...portOf(sampleWorld(), "katja"), source: "live" as const };
    expect(await codeOf(live, { number: "R-1039" }, "en-US")).toEqual({ state: "notKept" });
    expect(await showCode(live, { number: "R-1039" }, "Henrik Lund")).toBeNull();
  });
  it("is in no row of the sample", () => {
    expect(JSON.stringify([...sampleWorld().rows])).not.toContain("SAMPLE-CODE");
  });
});
