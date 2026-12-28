/** What is sent, what is answered and what a part costs, on the made-up shop: with two people at once and a line that breaks. */
import { describe, expect, it } from "vitest";

import { num, str, type Row } from "../../data/rows.ts";
import { SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import type { World } from "../../data/world.ts";
import { refusalOf } from "../../staff/port.ts";
import {
  addLine, addPart, agreedAlready, answeredMeanwhile, askFor, askedOf, beginDraft, copyDraft, draftOf, giveBack, isPlainYes, keepNewLines, limitOf, limitWith, linesOf, moneyOf, Moved, noteAnswer, notNeeded, placeOf, putOnEstimate, reachOf, readEstimates, readFindings, readParts,
  readWaiting, sendEstimate, standOf, sumOf, sumTyped, titleFrom, veiled, whoMay, writeTo, type EstimateRead, type Need, type Said, type StaffPort,
} from "../../staff/ports/estimates.ts";
import { sampleStaff } from "../../staff/sample.ts";
import { amountIn, amountText } from "./shared.tsx";

const at = (who = "miriam", world: World = sampleWorld()) => ({ world, port: sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === who)!) });
const all = (world: World, table: string): Row[] => world.rows.get(table) ?? [];
const read = async (port: StaffPort, no: string): Promise<EstimateRead> => (await readEstimates(port, no, "en-US"))!;
/** One call lands and its answer is lost, or it never leaves. */
function broken(port: StaffPort, call: "save" | "update", table: string, how: "lost" | "never"): StaffPort {
  let left = 1;
  const through = async <T,>(c: string, t: string, go: () => Promise<T>): Promise<T> => {
    if (c !== call || t !== table || left-- <= 0) return go();
    if (how === "lost") await go();
    throw new TypeError("Failed to fetch");
  };
  return { ...port, save: (t, v, more) => through("save", t, () => port.save(t, v, more)), update: (t, id, patch, from, seen) => through("update", t, () => port.update(t, id, patch, from, seen)) };
}
const said = (r: EstimateRead, yes: boolean[], more: Partial<Said> = {}): Said => {
  const estimate = more.estimate ?? askedOf(r)!;
  return { estimate, chosen: new Map(linesOf(r, estimate).map((l, i) => [String(l["id"]), yes[i] === true])), how: "phone", name: "Lena Krause", staffId: null, message: "", signature: null, ...more };
};
const refused = async (work: Promise<unknown>) => refusalOf(await work.then(() => null, (e: unknown) => e))?.status ?? null;
const moved = async (work: Promise<unknown>) => work.then(() => null, (e: unknown) => (e instanceof Moved ? e.why : e));

describe("money", () => {
  it("is what Adminium works out, a line at a time", async () => {
    const { port } = at();
    for (const [no, net, tax, total] of [["R-1042", 85.71, 16.29, 102], ["R-1028", 174.79, 33.21, 208], ["R-1038", 120.17, 22.83, 143]] as const) {
      const r = await read(port, no);
      const lines = linesOf(r, askedOf(r) ?? draftOf(r));
      expect(sumOf(lines), no).toEqual({ net, tax, total });
      expect(sumTyped(lines as unknown as { quantity: number; price: number }[], true), no).toEqual({ net, tax, total });
    }
  });
  it("adds the tax where prices come without it, and to each line its own", () => {
    expect(moneyOf({ quantity: 2, price: 10, tax_rate: 19 }, false)).toEqual({ net: 20, tax: 3.8, total: 23.8 });
    expect(sumTyped([{ quantity: 1, price: 119, tax_rate: 19 }, { quantity: 1, price: 107, tax_rate: 7 }, { quantity: 1, price: 50, tax_rate: 0 }], true)).toEqual({ net: 250, tax: 26, total: 276 });
  });
  it("reads an amount as it is typed here and there, and nothing that is not one", () => {
    expect(["36", "36,00", "1.234,50", "1,234.50", "1.234", "€ 12.5"].map(amountIn)).toEqual([36, 36, 1234.5, 1234.5, 1234, 12.5]);
    expect(["", "x", "-3", "1.2.3", "12,3456"].map(amountIn)).toEqual([null, null, null, null, null]);
    expect([amountText(36, "de-DE"), amountText(1234.5, "en-US"), amountText(null, "en-US")]).toEqual(["36,00", "1234.50", ""]);
  });
});

describe("sending", () => {
  it("sends a draft, and the job waits for the answer", async () => {
    const { port, world } = at();
    const r = await read(port, "R-1038");
    const sent = await sendEstimate(port, { read: r, draft: draftOf(r)! });
    expect(sent["state"]).toBe("sent");
    expect(all(world, "jobs").find((j) => j["number"] === "R-1038")!["state"]).toBe("waiting_approval");
  });
  it("finds itself sent when the answer to the first press was lost", async () => {
    const { port } = at();
    const r = await read(port, "R-1038");
    const shown = { read: r, draft: draftOf(r)! };
    await expect(sendEstimate(broken(port, "update", "estimates", "lost"), shown)).rejects.toThrow("Failed to fetch");
    expect((await sendEstimate(port, shown))["state"]).toBe("sent");
    expect((await read(port, "R-1038")).estimates.filter((e) => e["state"] === "sent")).toHaveLength(1);
  });
  it("replaces the version nobody answered: only one waits for an answer", async () => {
    const { port } = at();
    const r = await read(port, "R-1042");
    await copyDraft(port, r, askedOf(r)!, "copy-key-0000000000000001");
    const next = await read(port, "R-1042");
    expect(linesOf(next, draftOf(next)).map((l) => l["title"])).toEqual(linesOf(r, askedOf(r)).map((l) => l["title"]));
    await sendEstimate(port, { read: next, draft: draftOf(next)! });
    const after = await read(port, "R-1042");
    expect(after.estimates.map((e) => standOf(after, e))).toEqual(["approved", "superseded", "sent"]);
    expect(askedOf(after)?.["version"]).toBe(3);
  });
  it("sends nothing over an answer that came first, and goes on with what is new", async () => {
    const { port } = at();
    const r = await read(port, "R-1042");
    await copyDraft(port, r, askedOf(r)!, "copy-key-0000000000000002");
    const shown = await read(port, "R-1042");
    const draft = draftOf(shown)!;
    await addLine(port, String(draft["id"]), { type: "work", title: "Clean the drive", price: 15, position: 4 });
    const writing = await read(port, "R-1042");
    await noteAnswer(port, said(r, [true, true, false]), "answer-key-000000000000001");
    expect(await moved(sendEstimate(port, { read: writing, draft: draftOf(writing)! }))).toBe("answered");
    const late = await read(port, "R-1042");
    expect(answeredMeanwhile(late, draftOf(late))?.["version"]).toBe(2);
    expect(agreedAlready(late, draftOf(late)!)).toHaveLength(2);
    await keepNewLines(port, late, draftOf(late)!);
    const on = await read(port, "R-1042");
    expect(linesOf(on, draftOf(on)).map((l) => l["title"])).toEqual(["Grips", "Clean the drive"]);
    expect((await sendEstimate(port, { read: on, draft: draftOf(on)! }))["state"]).toBe("sent");
  });
  it("does not send lines somebody changed under it, nor a draft whose last day is over", async () => {
    const { port, world } = at();
    const r = await read(port, "R-1038");
    await port.update("estimate_lines", String(linesOf(r, draftOf(r))[0]!["id"]), { price: 99 });
    expect(await moved(sendEstimate(port, { read: r, draft: draftOf(r)! }))).toBe("changed");
    const again = await read(port, "R-1038");
    all(world, "estimates").find((e) => e["id"] === draftOf(again)!["id"])!["valid_until"] = "2027-03-01";
    expect(await moved(sendEstimate(port, { read: again, draft: draftOf(again)! }))).toBe("old");
  });
  it("is the counter's: the bench writes a draft and cannot send it", async () => {
    const { port } = at("timo");
    const r = await read(port, "R-1038");
    expect(await refused(sendEstimate(port, { read: r, draft: draftOf(r)! }))).toBe(403);
  });
  it("says where a mail goes, or why none does", async () => {
    const { port } = at();
    const r = await read(port, "R-1042");
    expect(reachOf(r)).toEqual({ mail: expect.stringContaining("@") as string });
    expect(reachOf({ ...r, person: null })).toEqual({ none: "address" });
    expect(reachOf({ ...r, job: { ...r.job, channel: "text" } })).toEqual({ none: "text" });
    expect(reachOf({ ...r, shop: { ...r.shop, approve_on: false } })).toEqual({ none: "off" });
    expect(veiled("lena@example.com")).toBe("l…@example.com");
  });
});

describe("an answer", () => {
  it("is one row however often it is pressed, with the sum of the lines that were wanted", async () => {
    const { port, world } = at("jonas");
    const r = await read(port, "R-1042");
    const before = all(world, "approvals").length;
    const answer = said(r, [true, true, false]);
    // The line broke before the shop's own note was kept, and once more after it was.
    for (const how of ["never", "lost"] as const) await expect(noteAnswer(broken(port, "save", "spoken", how), answer, "one-press-0000000000000001")).rejects.toThrow();
    await noteAnswer(port, answer, "one-press-0000000000000001");
    expect([all(world, "approvals").length, all(world, "spoken").length]).toEqual([before + 1, 1]);
    const after = await read(port, "R-1042");
    const got = after.answers.get(String(answer.estimate["id"]))!;
    expect([num(got["gross"]), num(got["tax"]), num(got["lines_yes"])]).toEqual([78, 12.46, 2]);
    expect([...answer.chosen.keys()].map((id) => after.said.get(id))).toEqual([true, true, false]);
  });
  it("is taken from the first of two people, and the second is refused", async () => {
    const world = sampleWorld();
    const [jonas, miriam] = [at("jonas", world).port, at("miriam", world).port];
    const r = await read(jonas, "R-1042");
    await noteAnswer(jonas, said(r, [true, false, false]), "from-jonas-000000000000001");
    expect(await refused(noteAnswer(miriam, said(r, [true, true, true]), "from-miriam-00000000000001"))).toBe(409);
    expect(num((await read(miriam, "R-1042")).answers.get(String(askedOf(r)!["id"]))!["gross"])).toBe(36);
  });
  it("of no to everything makes no work; the item goes back", async () => {
    const { port, world } = at();
    const r = await read(port, "R-1027");
    await noteAnswer(port, said(r, [false, false], { name: "Rosa Lindt" }), "no-to-all-0000000000000001");
    const job = (await port.row("jobs", String(r.job["id"])))!;
    expect([num(job["live_lines"]), all(world, "job_lines").filter((l) => l["job_id"] === job["id"])]).toEqual([0, []]);
    const row = (await readWaiting(port)).answers.find((a) => a.job["number"] === "R-1027")!;
    expect(row.stand).toBe("declined");
    expect((await giveBack(port, row.job))["outcome"]).toBe("declined");
  });
  it("cannot be written on the bench", async () => {
    const { port } = at("sofia");
    expect(await refused(noteAnswer(port, said(await read(port, "R-1042"), [true, true, true]), "from-the-bench-00000000001"))).toBe(403);
  });
  it("needs more than a plain yes when there are several lines", () => {
    expect(["yes", "Yes!", " Ja. ", "ok 👍", "passt"].map((x) => isPlainYes(x, 3))).toEqual([true, true, true, true, true]);
    expect([isPlainYes("yes", 1), isPlainYes("yes to the disc", 3), isPlainYes("1 and 2", 3)]).toEqual([false, false, false]);
  });
  it("on the phone holds the least limit of who is signed in and who says they stand here", () => {
    const team = [{ id: 1, phone_answer_limit: 200, role_note: "Counter", name: "J" }, { id: 2, phone_answer_limit: null, role_note: "Manager", name: "K" }, { id: 3, phone_answer_limit: 50, role_note: "Counter", name: "M" }];
    expect([limitOf(team, ["1"]), limitOf(team, ["1", "3"]), limitOf(team, ["2", null]), limitOf(team, ["2", "1"])]).toEqual([200, 50, null, 200]);
    expect(whoMay(team, 208)?.["name"]).toBe("K");
    expect(whoMay([team[0]!], 208)).toBeNull();
  });
});

describe("somebody who sees no prices", () => {
  it("is sent none: not of an estimate, a line, an answer, a part or the job", async () => {
    const { port } = at("timo");
    for (const no of ["R-1042", "R-1036"]) {
      const [r, p] = [await read(port, no), (await readParts(port, no))!];
      const f = (await readFindings(port, no, "en-US"))!;
      const rows = [r.job, ...r.estimates, ...r.lines.values(), ...r.answers.values(), p.job, ...p.parts, ...p.lines.values(), ...p.coming, f.job].flat();
      const keys = new Set(rows.flatMap((x) => Object.keys(x)));
      expect([...keys].filter((k) => /(?<!no_)price$|^net$|^tax$|gross|amount$|total$|deposit|limit_|check_fee$/.test(k))).toEqual([]);
      expect([r.packages.every((x) => x.price === null), p.prices, f.prices, r.person]).toEqual([true, false, false, null]);
      expect(r.shop["check_fee"]).toBeUndefined();
    }
  });
});

describe("findings on an estimate", () => {
  const needs = (list: Row[]): Need[] => list.map((finding) => ({ finding, title: titleFrom(String(finding["body"])), part: true, price: null, packageId: null, work: "Fit it" }));
  it("begin a draft with the part and its work, and a second try adds nothing", async () => {
    const world = sampleWorld();
    const { port } = at("timo", world);
    const job = all(world, "jobs").find((j) => j["state"] === "checking" && j["number"] !== "R-1038") ?? all(world, "jobs").find((j) => j["state"] === "in_work" && j["number"] !== "R-1042")!;
    const no = String(job["number"]);
    await port.save("findings", { job_id: job["id"], body: "Rear tyre worn through. Threads show.", urgency: "safety" });
    const f = (await readFindings(port, no, "en-US"))!;
    const list = needs(f.findings.filter((x) => !f.on.has(String(x["id"]))));
    await expect(putOnEstimate(broken(port, "update", "findings", "never"), f, list, "findings-key-0000000000001")).rejects.toThrow();
    const { estimate } = await putOnEstimate(port, f, list, "findings-key-0000000000001");
    const after = (await readFindings(port, no, "en-US"))!;
    expect(linesOf(after, estimate).filter((l) => l["title"] === "Rear tyre worn through")).toHaveLength(1);
    expect(linesOf(after, estimate).filter((l) => l["title"] === "Fit it")).toHaveLength(list.length);
    expect(after.on.size).toBe(after.findings.length);
    expect((await readWaiting(at("miriam", world).port)).drafts.map((d) => d.job["number"])).toContain(no);
  });
  it("take a name out of what was written down", () => {
    expect([titleFrom("Chain. Stretched."), titleFrom("Port sits loose"), titleFrom("a ".repeat(50))].map((x) => x.length <= 62)).toEqual([true, true, true]);
    expect(titleFrom("Chain. Stretched.")).toBe("Chain");
  });
});

describe("parts", () => {
  it("say where they are, a stock's answers too", () => {
    const place = (part: Row) => placeOf({ qty: 1, state: "typed", ...part }, "2027-03-09");
    expect(place({ here: true })).toEqual({ at: "here" });
    expect(place({ here: false })).toEqual({ at: "missing" });
    expect(place({ here: false, part_due: "2027-03-05" })).toEqual({ at: "expected", day: "2027-03-05", late: 4 });
    expect(place({ state: "wanted", part_state: "held" })).toEqual({ at: "held" });
    expect(place({ state: "wanted", part_state: "released" })).toEqual({ at: "released" });
    expect(place({ state: "wanted", part_state: "waiting", part_got: 1, qty: 2 })).toEqual({ at: "some", got: 1, of: 2 });
    expect(place({ state: "wanted" })).toEqual({ at: "looking" });
    // In somebody's hand, or said to be missing: their word goes first. And with the stock switched off nothing it said counts.
    expect([place({ state: "wanted", part_state: "waiting", here: true }), place({ state: "wanted", part_state: "held", here: false })]).toEqual([{ at: "here" }, { at: "missing" }]);
    expect(placeOf({ qty: 1, state: "wanted", part_state: "held" }, "2027-03-09", false)).toEqual({ at: "missing" });
    expect([place({ state: "fitted" }), place({ state: "given_back" })]).toEqual([{ at: "fitted" }, { at: "back" }]);
  });
  it("within the limit go up to it and not a cent over", async () => {
    const { port, world } = at();
    const job = all(world, "jobs").find((j) => j["number"] === "R-1036")!;
    await port.update("jobs", String(job["id"]), { limit_amount: 50 });
    const r = (await readParts(port, "R-1036"))!;
    await addPart(port, r, { title: "Cable tie", qty: 2, price: 12, way: "within_limit" });
    expect(limitWith((await port.row("jobs", String(job["id"])))!, 26)).toEqual({ used: 50, all: 50, fits: true });
    expect(await moved(addPart(port, r, { title: "Lamp", qty: 1, price: 26.01, way: "within_limit" }))).toBe("limit");
    await addPart(port, r, { title: "Bolt", qty: 1, price: 9, way: "warranty" });
    expect(all(world, "job_lines").filter((l) => ["Cable tie", "Lamp", "Bolt"].includes(String(l["title"]))).map((l) => [l["title"], num(l["quantity"]), num(l["price"])])).toEqual([["Cable tie", 2, 12], ["Bolt", 1, 0]]);
  });
  it("that nobody needs are off the bill, from the bench too", async () => {
    const world = sampleWorld();
    const { port } = at("miriam", world);
    const r = (await readParts(port, "R-1036"))!;
    const cable = r.parts.find((p) => p["job_line_id"] != null)!;
    const total = num(r.job["work_total"])!;
    await notNeeded(port, String(cable["id"]));
    expect(num((await port.row("jobs", String(r.job["id"])))!["work_total"])).toBeLessThan(total);
    const timo = at("timo", world).port;
    const other = (await readParts(timo, "R-1024"))!;
    const bolt = other.parts.find((p) => p["job_line_id"] != null)!;
    await notNeeded(timo, String(bolt["id"]));
    expect(num(all(world, "job_lines").find((l) => l["id"] === bolt["job_line_id"])!["live"])).toBe(0);
  });
  it("are asked for on the draft, once", async () => {
    const { port, world } = at("timo");
    const job = all(world, "jobs").find((j) => j["number"] === "R-1036")!;
    const part = { title: "Lamp", quantity: 1 };
    await askFor(port, job, part, "ask-for-a-lamp-00000000001");
    await askFor(port, job, part, "ask-for-a-lamp-00000000002");
    const drafts = all(world, "estimates").filter((e) => e["job_id"] === job["id"] && e["state"] === "draft");
    expect([drafts.length, all(world, "estimate_lines").filter((l) => l["estimate_id"] === drafts[0]!["id"]).length]).toEqual([1, 1]);
  });
});

it("writes a note once when the answer to the first try was lost", async () => {
  const { port, world } = at();
  const job = all(world, "jobs").find((j) => j["number"] === "R-1027")!;
  const before = all(world, "job_notes").length;
  const flaky = broken(port, "save", "job_notes", "lost");
  await expect(writeTo(flaky, job["id"], "A short reminder.")).rejects.toThrow();
  await writeTo(flaky, job["id"], "A short reminder.");
  expect(all(world, "job_notes")).toHaveLength(before + 1);
  await writeTo(flaky, job["id"], "A short reminder.");
  expect(all(world, "job_notes")).toHaveLength(before + 2);
});

it("begins no second draft from one press", async () => {
  const { port, world } = at();
  const r = await read(port, "R-1033");
  const line = { type: "work" as const, title: "Adjust the gears", price: 15, position: 1 };
  await expect(beginDraft(broken(port, "save", "estimates", "lost"), r, [line], "begin-key-0000000000000001")).rejects.toThrow();
  await beginDraft(port, r, [line], "begin-key-0000000000000001");
  expect(all(world, "estimates").filter((e) => e["job_id"] === r.job["id"] && str(e["state"]) === "draft")).toHaveLength(1);
});
