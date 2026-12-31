// @vitest-environment happy-dom
/** The pages of an estimate as the counter and the bench use them: quick fingers, a broken line, and two people at once. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { num, type Row } from "../../data/rows.ts";
import { SAMPLE_PEOPLE } from "../../data/sample/index.ts";
import type { World } from "../../data/world.ts";
import { sampleStaff } from "../../staff/sample.ts";
import { staff } from "../../staff/state.ts";
import { askedOf, linesOf, noteAnswer, readEstimates } from "../../staff/ports/estimates.ts";
import { clean, control, dialog, field, has, openStaff, press, settle, textOf, type } from "../../testing/render.tsx";
import { onThePhone } from "./shared.tsx";

beforeEach(() => {
  onThePhone.job = null;
  staff.set({ person: null });
});
afterEach(clean);

const SHELF = {
  "inventory/items": [{ id: 7, name: "Brake pads B01S", sku: "B01S", unit: "pair", active: true }],
  "inventory/stock_points": [{ id: 1, item_id: 7, place_id: 1, available: "3.500" }],
};
const all = (world: World, table: string): Row[] => world.rows.get(table) ?? [];
const jobOf = (world: World, no: string): Row => all(world, "jobs").find((j) => j["number"] === no)!;
const of = (world: World, table: string, no: string) => all(world, table).filter((r) => r["job_id"] === jobOf(world, no)["id"]);
const main = () => textOf(document.querySelector("main"));
/** The line is down for what is saved or changed in a table, until `up()`; `lost`: it lands, and nobody hears of it. */
function down(table: string, lost = false): () => void {
  const port = staff.get().port!;
  const { save, update } = port;
  const fail = async (go: () => Promise<Row>): Promise<Row> => {
    if (lost) await go();
    throw new TypeError("Failed to fetch");
  };
  port.save = (ref, values, more) => (ref === table ? fail(() => save(ref, values, more)) : save(ref, values, more));
  port.update = (ref, id, patch, from, seen) => (ref === table ? fail(() => update(ref, id, patch, from, seen)) : update(ref, id, patch, from, seen));
  return () => void Object.assign(port, { save, update });
}
async function twice(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
    el.click();
  });
  await settle();
}
const leave = async (el: Element) => {
  await act(async () => void el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  await settle();
};
const input = (label: string | RegExp): HTMLInputElement => {
  const hit = [...document.querySelectorAll<HTMLInputElement>("main input, main textarea")].find((e) => (typeof label === "string" ? e.getAttribute("aria-label") === label : label.test(e.getAttribute("aria-label") ?? "")));
  if (hit === undefined) throw new Error(`no field ${String(label)}`);
  return hit;
};
const yn = (line: number, yes: boolean) => document.querySelectorAll<HTMLElement>(".es-say")[line]!.querySelectorAll<HTMLElement>(".yn")[yes ? 0 : 1]!;
const say = async (...yes: boolean[]) => {
  for (const [i, v] of yes.entries()) await press(yn(i, v));
};
/** Somebody else writes an answer down, on another device. */
async function meanwhile(world: World, no: string, yes: boolean[]): Promise<void> {
  const port = sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === "katja")!);
  const r = (await readEstimates(port, no, "en-US"))!;
  const estimate = askedOf(r)!;
  await noteAnswer(port, { estimate, chosen: new Map(linesOf(r, estimate).map((l, i) => [String(l["id"]), yes[i] === true])), how: "phone", name: "Lena Krause", staffId: null, message: "", signature: null }, `katja-was-first-${no}`);
}

describe("an answer on the phone", () => {
  it("ticks nothing by itself, says what is missing, and is written once though it is pressed twice", async () => {
    const { page, world } = await openStaff("answer", { as: "jonas", rest: "R-1042" });
    expect(page.querySelectorAll('.yn[aria-pressed="true"]')).toHaveLength(0);
    const before = all(world, "approvals").length;
    await press(control(page, "Write down the answer"));
    expect(main()).toContain("Yes or no is missing on 3 lines.");
    await say(true, true);
    expect(main()).toContain("Yes or no is missing: Grips.");
    await say(true, true, false);
    expect(main()).toContain("Choose how they said it.");
    await press(control(page, "On the phone"));
    expect(main()).toContain("You agree that Lena said yes to €78.00. Lena gets a confirmation now.");
    expect(all(world, "approvals")).toHaveLength(before);
    await twice(control(page, "Write down the answer"));
    expect(all(world, "approvals")).toHaveLength(before + 1);
    const got = all(world, "approvals").at(-1)!;
    expect([got["channel"], got["name"], num(got["gross"]), got["noted_by"]]).toEqual(["phone", null, 78, "jonas"]);
    expect(all(world, "spoken")).toHaveLength(1);
    expect(all(world, "spoken")[0]).toMatchObject({ kind: "answer", estimate_id: got["estimate_id"], name: "Lena Krause", channel: "phone" });
    expect(main()).toContain("Lena said yes to €78.00.");
    expect(main()).toContain("Jonas Weber");
    expect(has(page, "Write down the answer")).toBe(false);
  });
  it("lands once when the line broke after it was saved, and keeps the choices", async () => {
    const { page, world } = await openStaff("answer", { as: "jonas", rest: "R-1042" });
    await say(true, false, false);
    await press(control(page, "On the phone"));
    const before = all(world, "approvals").length;
    const up = down("spoken", true);
    await press(control(page, "Write down the answer"));
    expect(main()).toContain("No connection");
    expect(yn(0, true).getAttribute("aria-pressed")).toBe("true");
    up();
    await press(control(page, "Write down the answer"));
    expect(all(world, "approvals")).toHaveLength(before + 1);
    expect(main()).toContain("Lena said yes to €36.00.");
  });
  it("is never written over one that came first", async () => {
    const { page, world } = await openStaff("answer", { as: "jonas", rest: "R-1042" });
    await say(true, true, true);
    await press(control(page, "On the phone"));
    await meanwhile(world, "R-1042", [true, false, false]);
    const before = all(world, "approvals").length;
    await press(control(page, "Write down the answer"));
    expect(all(world, "approvals")).toHaveLength(before);
    expect(main()).toContain("You cannot write a second answer over it.");
    expect(has(page, "Write down the answer")).toBe(false);
    await press(control(page, "See the answer"));
    expect(main()).toContain("Lena said yes to €36.00.");
  });
  it("above what the shop set for a call is better handed on; it is a word of advice, and says so", async () => {
    const { page, world } = await openStaff("answer", { as: "jonas", rest: "R-1028" });
    await say(true, true);
    await press(control(page, "On the phone"));
    expect(main()).toContain("The shop set up to €200.00 a call. Better hand it to Katja Vogel.");
    expect((control(page, "Write down the answer") as HTMLButtonElement).disabled).toBe(false);
    await press(control(page, "At the counter"));
    expect(main()).not.toContain("Better hand it");
    await press(control(page, "On the phone"));
    const before = all(world, "approvals").length;
    await press(control(page, "Hand it to Katja"));
    expect(all(world, "approvals")).toHaveLength(before);
    expect(String(all(world, "job_notes").at(-1)!["body"])).toContain("€208.00");
    expect(staff.get().view).toBe("waiting");
  });
  it("by message is not taken from a plain yes, and the shop asks back", async () => {
    const { page, world } = await openStaff("answer", { rest: "R-1042" });
    await press(control(page, "By message"));
    await type(field(page, "What the message says"), "Ja!");
    expect(main()).toContain("This is not an answer yet.");
    await press(control(page, "Write back"));
    expect(dialog().querySelector("textarea")!.value).toContain("1. ");
    await press(control(dialog(), "Send"));
    expect([all(world, "job_notes").at(-1)!["to_customer"], document.querySelector('[role="dialog"]')]).toEqual([true, null]);
    await type(field(page, "What the message says"), "The disc and the chain, please.");
    expect(main()).not.toContain("This is not an answer yet.");
  });
  it("of no to everything says what happens to the check fee and leads to Ready", async () => {
    const { page, world } = await openStaff("answer", { rest: "R-1027" });
    await say(false, false);
    await press(control(page, "On the phone"));
    expect(main()).toContain("You agree that Rosa said no to everything.");
    await press(control(page, "Write down the answer"));
    expect(main()).toContain("Everything was declined.");
    expect(of(world, "job_lines", "R-1027")).toEqual([]);
    await press(control(page, "Ready", "main button"));
    expect([jobOf(world, "R-1027")["state"], jobOf(world, "R-1027")["outcome"]]).toEqual(["ready", "declined"]);
  });
  it("of no to everything on an unsafe item goes to the job first, where the customer is told", async () => {
    const { page, world } = await openStaff("waiting", { prepare: (w) => { const job = jobOf(w, "R-1030"); w.save({ id: "x", name: "Timo Brandt", roles: [] }, "job_checks", { job_id: job["id"], checklist_item_id: all(w, "checklist_items").find((c) => c["safety"] === true)!["id"], when: "before", result: "not_ok" }); } });
    const row = [...page.querySelectorAll<HTMLElement>(".es-wait > li")].find((li) => textOf(li).includes("R-1030"))!;
    await press(control(row, "Ready"));
    expect([jobOf(world, "R-1030")["state"], staff.get().view]).toEqual(["waiting_approval", "job"]);
  });
  it("without a mail address prints the receipt", async () => {
    const print = vi.fn();
    window.print = print;
    const { page } = await openStaff("answer", { rest: "R-1042", prepare: (w) => { all(w, "people").find((p) => p["name"] === "Lena Krause")!["email"] = null; } });
    await say(true, true, false);
    await press(control(page, "At the counter"));
    expect(main()).toContain("No mail address for the receipt.");
    await press(control(page, "Write it down and print"));
    await act(async () => { await new Promise((r) => setTimeout(r, 90)); });
    expect(print).toHaveBeenCalledTimes(1);
  });
  it("that is only a wish for a call leaves the estimate open", async () => {
    const { page, world } = await openStaff("answer", { rest: "R-1042" });
    await press(control(page, "They want a call back"));
    const before = all(world, "spoken").length;
    await press(control(page, "Save the note"));
    expect(all(world, "spoken")).toHaveLength(before + 1);
    expect(all(world, "spoken").at(-1)).toMatchObject({ kind: "call", estimate_id: null, name: "Lena Krause" });
    expect(of(world, "estimates", "R-1042").at(-1)!["state"]).toBe("sent");
  });
  it("that is a question is kept in their words", async () => {
    const { page, world } = await openStaff("answer", { rest: "R-1042" });
    await press(control(page, "They want a call back"));
    await type(field(page, "What do they want to know?"), "Is it still safe?");
    await press(control(page, "Save the note"));
    expect(all(world, "spoken").at(-1)).toMatchObject({ kind: "question", words: "Is it still safe?", estimate_id: null });
  });
});

describe("the editor", () => {
  it("prices a line, sends once though it is pressed twice, and only reads what went out", async () => {
    const { page, world } = await openStaff("estimate", { rest: "R-1038" });
    const price = input("Price with VAT: Charge port, new");
    await type(price, "50,00");
    expect(main()).toContain("€148.00");
    await press(control(page, "Fixed"));
    await twice(control(page, "Send"));
    const [sent] = of(world, "estimates", "R-1038");
    expect([sent!["state"], num(sent!["total"]), sent!["price_type"], jobOf(world, "R-1038")["price_type"], jobOf(world, "R-1038")["state"]]).toEqual(["sent", 148, "fixed", "fixed", "waiting_approval"]);
    expect(document.querySelectorAll("main .es-edit")).toHaveLength(0);
    expect(main()).toContain("This was sent and stays as it is.");
    expect(main()).toMatch(/On its way to p…@/);
  });
  it("keeps what was typed when the line breaks, and sends it as a draft no further", async () => {
    const { page, world } = await openStaff("estimate", { rest: "R-1038" });
    const up = down("estimate_lines");
    const price = input("Price with VAT: Charge port, new");
    await type(price, "60");
    await leave(price);
    expect(main()).toContain("A line is not saved yet.");
    await press(control(page, "Send"));
    expect(main()).toContain("Not sent. There is no connection. The estimate is kept as a draft.");
    expect(of(world, "estimates", "R-1038")[0]!["state"]).toBe("draft");
    expect(input("Price with VAT: Charge port, new").value).toBe("60");
    up();
    await press(control(page, "Send again"));
    expect([of(world, "estimates", "R-1038")[0]!["state"], num(of(world, "estimates", "R-1038")[0]!["total"])]).toEqual(["sent", 158]);
  });
  it("leaves nothing behind when only looked at; the first line makes the draft", async () => {
    const { page, world } = await openStaff("estimate", { rest: "R-1034" });
    const before = all(world, "estimates").length;
    expect((control(page, "Send") as HTMLButtonElement).disabled).toBe(true);
    await press(control(page, "Work"));
    expect(document.activeElement?.className).toBe("t");
    const title = document.activeElement!;
    await leave(title);
    expect(all(world, "estimates")).toHaveLength(before);
    await type(title, "Adjust the gears");
    await leave(title);
    expect(all(world, "estimates")).toHaveLength(before + 1);
    expect(document.contains(title)).toBe(true);
    await press(control(page, "Send"));
    expect(main()).toContain("One line has no price yet.");
    const price = input("Price with VAT: Adjust the gears");
    await type(price, "15");
    await leave(price);
    expect(num(all(world, "estimates").at(-1)!["total"])).toBe(15);
  });
  it("says that it is too late when the customer answered first, and goes on with the new lines", async () => {
    const { page, world } = await openStaff("estimate", { rest: "R-1042" });
    await press(control(page, "New version"));
    await press(control(page, /Take a package/));
    await press([...dialog().querySelectorAll<HTMLElement>("li button")][0]!);
    await meanwhile(world, "R-1042", [true, true, false]);
    await press(control(page, "Send"));
    expect(main()).toContain("Too late to send. Lena has answered version 2 meanwhile.");
    expect((control(page, "Send") as HTMLButtonElement).disabled).toBe(true);
    await press(control(page, "Keep only the new lines"));
    expect(document.querySelectorAll(".es-edit > li")).toHaveLength(2);
    await press(control(page, "Send"));
    expect(of(world, "estimates", "R-1042").at(-1)).toMatchObject({ state: "sent", kind: "extra", replaces_id: null });
  });
  it("moves a line with the keyboard and takes one out", async () => {
    const { page, world } = await openStaff("estimate", { rest: "R-1038" });
    const titles = () => of(world, "estimate_lines", "R-1038").sort((a, b) => num(a["position"])! - num(b["position"])!).map((l) => l["title"]);
    const [first, second, third] = titles();
    await act(async () => control(page, `Move: ${String(first)}`).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    await settle();
    expect(titles()).toEqual([second, first, third]);
    await press(control(page, `Remove the line: ${String(third)}`));
    expect(titles()).toEqual([second, first]);
  });
  it("takes no deduction as a line of its own", async () => {
    const { page, world } = await openStaff("estimate", { rest: "R-1038" });
    await type(input("Price with VAT: Battery"), "-10");
    await press(control(page, "Send"));
    expect(main()).toContain("Take a deduction off the price of its line");
    expect(of(world, "estimates", "R-1038")[0]!["state"]).toBe("draft");
  });
  it("shows no sum to somebody on the bench without prices, and lets them send nothing", async () => {
    const { page } = await openStaff("estimate", { as: "timo", rest: "R-1038" });
    expect(main()).not.toMatch(/€|VAT/);
    expect(has(page, "Send")).toBe(false);
    expect(has(page, "Give it to the counter")).toBe(true);
    expect(page.querySelectorAll(".amt")).toHaveLength(0);
  });
});

describe("findings", () => {
  const found = (no: string) => (w: World) => w.save({ id: "x", name: "Timo Brandt", roles: [] }, "findings", { job_id: jobOf(w, no)["id"], body: "Rear tyre worn through. Threads show.", urgency: "safety" });
  it("are given to the counter in three presses, without a word of money", async () => {
    const { page, world } = await openStaff("findings", { as: "timo", rest: "R-1034", prepare: found("R-1034") });
    await press(control(page, "Put on the estimate"));
    expect(main()).toContain("Part: Rear tyre worn through");
    expect(main()).not.toMatch(/€|VAT/);
    await twice(control(page, "Give it to the counter"));
    expect(of(world, "estimates", "R-1034").map((e) => [e["state"], num(e["lines_count"]), num(e["unpriced"])])).toEqual([["draft", 1, 1]]);
    expect(of(world, "findings", "R-1034").every((f) => f["estimate_line_id"] !== null)).toBe(true);
    expect(staff.get().view).toBe("job");
  });
  it("say so when other work is chosen without a word for it, and give nothing", async () => {
    const { page, world } = await openStaff("findings", { as: "timo", rest: "R-1034", prepare: found("R-1034") });
    await press(control(page, "Put on the estimate"));
    const work = page.querySelector<HTMLSelectElement>("select")!;
    await type(work, "words");
    await press(control(page, "Give it to the counter"));
    expect(main()).toContain("Say what the other work is");
    expect(of(world, "estimates", "R-1034")).toHaveLength(0);
  });
  it("on a version that went out are only shown", async () => {
    const { page } = await openStaff("findings", { as: "timo", rest: "R-1042" });
    expect(main()).toContain("On estimate 2, sent 10:12");
    expect(has(page, "Put on the estimate")).toBe(false);
    expect(has(page, "Write down another finding")).toBe(true);
  });
});

describe("parts", () => {
  it("are here, are fitted, and say what becomes of the old one", async () => {
    const { page, world } = await openStaff("parts", { as: "timo", rest: "R-1036" });
    const cable = () => of(world, "job_parts", "R-1036").find((p) => p["title"] === "Motor cable")!;
    expect(main()).toContain("Expected Wed 10 Mar");
    expect(main()).not.toContain("€");
    await press(control(page, "Is here"));
    expect(cable()["here"]).toBe(true);
    await press(control(page, "Fitted"));
    expect(cable()["state"]).toBe("fitted");
    await press(control(page, "Give it back"));
    expect(cable()["old_part"]).toBe("give_back");
  });
  it("say who brings one that is not here, and one nobody needs is off the job", async () => {
    const { page, world } = await openStaff("parts", { as: "timo", rest: "R-1036" });
    const cable = () => of(world, "job_parts", "R-1036").find((p) => p["title"] === "Motor cable")!;
    const supplier = field(page, "Supplier");
    await type(supplier, "Radteile Nord");
    await leave(supplier);
    expect(cable()["supplier"]).toBe("Radteile Nord");
    await press(control(page, "Not needed"));
    expect(cable()["state"]).toBe("given_back");
    expect(num(of(world, "job_lines", "R-1036").find((l) => l["id"] === cable()["job_line_id"])!["live_gross"])).toBe(0);
  });
  it("of the stock say what the stock says, and what somebody holds goes before it", async () => {
    const given = (over: Row) => openStaff("parts", {
      as: "timo", rest: "R-1036", addOns: ["inventory"], beside: SHELF,
      prepare: (world) => void Object.assign(of(world, "job_parts", "R-1036").find((p) => p["title"] === "Motor cable")!, { here: null, expected_on: null, state: "wanted", from_stock: true, inventory_item_id: 7, ...over }),
    });
    const cable = (world: World) => of(world, "job_parts", "R-1036").find((p) => p["title"] === "Motor cable")!;
    const row = () => textOf([...document.querySelectorAll(".es-parts > li")].find((li) => textOf(li).includes("Motor cable")));
    await given({ part_state: "held", part_got: 1 });
    expect(row()).toMatch(/Set aside for this job.*Fitted.*Not needed/);
    expect(row()).not.toContain("Must be ordered");
    const { page, world } = await given({ part_state: "ordered", part_due: "2027-03-12" });
    expect(row()).toContain("Expected Fri 12 Mar");
    expect(row()).not.toContain("Fitted");
    await press(control(page, "Is here"));
    expect([cable(world)["here"], cable(world)["state"], num(cable(world)["missing"])]).toEqual([true, "wanted", 0]);
    await press(control(page, "Fitted"));
    expect(cable(world)["state"]).toBe("fitted");
    const let_go = await given({ part_state: "released" });
    expect(row()).toContain("No longer set aside.");
    await press(control(let_go.page, "Set it aside again"));
    expect(cable(let_go.world)).toMatchObject({ state: "wanted", from_stock: true });
  });
  it("are found in the stock by a few letters, and typed only when they are not in it", async () => {
    const { page, world } = await openStaff("parts", { as: "timo", rest: "R-1036", addOns: ["inventory"], beside: SHELF });
    const found = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 300)); }); await settle(); };
    await type(field(page, "Which part?"), "b01");
    await found();
    await press(control(page, /Brake pads B01S 3\.5 free/));
    await found();
    expect(field(page, "Which part?").value).toBe("Brake pads B01S");
    expect(main()).toContain("From your stock: Brake pads B01S 3.5 free");
    await press(control(page, "Under warranty"));
    expect(all(world, "job_lines").at(-1)).toMatchObject({ title: "Brake pads B01S", inventory_item_id: 7 });
    await type(field(page, "Which part?"), "Odd bolt");
    await found();
    expect(main()).not.toContain("From your stock");
    await press(control(page, "Under warranty"));
    expect(all(world, "job_lines").at(-1)!["inventory_item_id"] ?? null).toBeNull();
  });
  it("asks who approves a part before anybody was asked, and never says that nobody did", async () => {
    const { page } = await openStaff("parts", { as: "timo", rest: "R-1036" });
    await type(field(page, "Which part?"), "Lamp");
    expect(main()).toContain("Who approves it?");
    expect(main()).not.toContain("not approved");
  });
  it("shows the name of a part and what is free of it as two words", async () => {
    const { page } = await openStaff("parts", { as: "timo", rest: "R-1036", addOns: ["inventory"], beside: SHELF });
    await type(field(page, "Which part?"), "b01");
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    await settle();
    // One child in the button: it sets its children side by side and drops the space between them.
    const pick = control(page, /Brake pads B01S/);
    const both = pick.querySelector(".mut")!.parentElement!;
    expect([both === pick, textOf(both)]).toEqual([false, "Brake pads B01S 3.5 free"]);
  });
  it("and findings of a job without a customer's name have no dot with nothing behind it", async () => {
    for (const view of ["parts", "findings"] as const) {
      const { page } = await openStaff(view, { rest: "R-1036", prepare: (world) => void Object.assign(jobOf(world, "R-1036"), { customer_short: "", person_id: null }) });
      const head = [...page.querySelectorAll("header, .page-head, .es-wide")].map(textOf).filter((x) => x !== "");
      expect(head.length, view).toBeGreaterThan(0);
      for (const line of head) expect(line, view).not.toMatch(/·\s*(·|$)|^\s*·/);
      expect(main(), view).not.toMatch(/· (·|At the|In |Approved|Waiting|Ready)/);
    }
  });
  it("from the bench go on a job under warranty or within the limit, and over it the customer is asked", async () => {
    const { page, world } = await openStaff("parts", { as: "timo", rest: "R-1036" });
    const lines = all(world, "job_lines").length;
    await type(field(page, "Which part?"), "Lamp");
    await press(control(page, "Under warranty"));
    expect(all(world, "job_lines")).toHaveLength(lines + 1);
    expect(all(world, "job_lines").at(-1)).toMatchObject({ title: "Lamp", source: "warranty", type: "part" });
    await type(field(page, "Which part?"), "Lamp");
    await type(field(page, "Price with VAT"), "900");
    await press(control(page, "Within the limit"));
    expect(all(world, "job_lines")).toHaveLength(lines + 1);
    expect(main()).toContain("That is above the limit.");
    expect(main()).not.toContain("€");
    await type(field(page, "Which part?"), "Lamp");
    await press(control(page, "Ask the customer"));
    expect(of(world, "estimate_lines", "R-1036").at(-1)).toMatchObject({ title: "Lamp", type: "part" });
  });
});

describe("waiting", () => {
  it("lists who has not answered, oldest first, and reminds once a day", async () => {
    const { page, world } = await openStaff("waiting");
    const rows = [...page.querySelectorAll<HTMLElement>(".es-wait:not(.two):not(.parts) > li")];
    expect(rows.map((r) => /R-\d+/.exec(textOf(r))![0])).toEqual(["R-1027", "R-1030", "R-1032", "R-1028", "R-1040", "R-1042"]);
    await twice(control(rows[0]!, "Remind"));
    expect(of(world, "estimates", "R-1027")[0]!["remind_again_at"]).not.toBeNull();
    const again = page.querySelector<HTMLElement>(".es-wait:not(.two):not(.parts) > li")!;
    expect(textOf(again)).toContain("Written to today");
    expect((control(again, "Remind") as HTMLButtonElement).disabled).toBe(true);
  });
  it("notes a call with one press, and leads to the answer with the phone chosen", async () => {
    const { page, world } = await openStaff("waiting");
    const call = () => control(page.querySelector<HTMLElement>(".es-wait:not(.two):not(.parts) > li")!, "Call");
    await press(call());
    await press(control(dialog(), "Not reached"));
    expect(all(world, "job_notes").at(-1)!["body"]).toBe("Called, not reached.");
    expect(main()).toContain("Called, not reached.");
    await press(call());
    await press(control(dialog(), "Gave the answer now"));
    expect(staff.get().view).toBe("answer");
    expect(control(page, "On the phone").getAttribute("aria-pressed")).toBe("true");
  });
  it("tells a customer of another day when a part comes late", async () => {
    const { page, world } = await openStaff("waiting");
    await press(control(page, "Tell them"));
    const day = dialog().querySelector<HTMLInputElement>('input[type="date"]')!;
    expect(day.value).toBe("2027-03-10");
    await press(control(dialog(), /^Save/));
    expect(String(jobOf(world, "R-1024")["promised_at"])).toMatch(/^2027-03-10T/);
  });
  it("makes a new draft of one that ran out", async () => {
    const { page, world } = await openStaff("waiting", { prepare: (w) => { const e = of(w, "estimates", "R-1027")[0]!; e["state"] = "expired"; e["valid_until"] = "2027-03-08"; } });
    const row = page.querySelector<HTMLElement>(".es-wait:not(.two):not(.parts) > li")!;
    expect(textOf(row)).toContain("Ran out yesterday.");
    await press(control(row, "Send again"));
    expect(of(world, "estimates", "R-1027").map((e) => e["state"])).toEqual(["expired", "draft"]);
    expect(staff.get().view).toBe("estimate");
  });
  it("says so when nothing waits", async () => {
    const { page } = await openStaff("waiting", { prepare: (w) => {
      w.rows.set("jobs", all(w, "jobs").filter((j) => j["ended"] === true || j["ended"] === 1));
      w.rows.set("estimates", all(w, "estimates").filter((e) => e["state"] === "answered"));
    } });
    expect(has(page, "Go to Ready")).toBe(true);
  });
});

describe("the EU form", () => {
  it("is not there while the shop has it switched off", async () => {
    await openStaff("euform", { rest: "R-1038" });
    expect(main()).toContain("The EU form is switched off in Settings.");
    await openStaff("estimate", { rest: "R-1038" });
    expect(main()).not.toContain("EU form");
  });
  it("is filled in on the draft, never with a highest price below the total, and says nobody checked it", async () => {
    const { page, world } = await openStaff("estimate", { rest: "R-1038", prepare: (w) => { all(w, "settings")[0]!["eu_form_on"] = true; } });
    await press(control(page, "EU form"));
    await press(control(page, "Fill it in"));
    expect(staff.get().view).toBe("euform");
    expect(main()).toContain("Not checked by a lawyer yet.");
    await type(field(page, "Highest price"), "100");
    await press(control(page, "Save"));
    expect(main()).toContain("The highest price is below the total.");
    await type(field(page, "Highest price"), "160");
    const print = vi.fn();
    window.print = print;
    await press(control(page, "Print"));
    expect(print).not.toHaveBeenCalled();
    await type(field(page, "Days until it is repaired"), "5");
    await press(control(page, "Print"));
    expect(print).toHaveBeenCalledTimes(1);
    await press(control(page, "Save"));
    expect(of(world, "estimates", "R-1038")[0]).toMatchObject({ price_type: "eu_form", days: 5 });
    expect(num(of(world, "estimates", "R-1038")[0]!["max_price"])).toBe(160);
  });
});

it("speaks German on every page", async () => {
  for (const [view, rest, words] of [["answer", "R-1042", "Laut vorlesen"], ["estimate", "R-1038", "Kostenvoranschlag"], ["findings", "R-1042", "Befunde"], ["parts", "R-1036", "Teil dazu"], ["waiting", undefined, "Auf Antwort"]] as const) {
    await openStaff(view, { ...(rest === undefined ? {} : { rest }), locale: "de-DE" });
    expect(main(), view).toContain(words);
    expect(main(), view).not.toMatch(/estimates\.|\{\w+\}/);
  }
});
