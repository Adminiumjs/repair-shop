// @vitest-environment happy-dom
/** Set-up as each role uses it: from an empty shop to the first item, quick fingers, a broken line, two people at once. */
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { StaffApp } from "../../app/StaffApp.tsx";
import { num, yes, type Row } from "../../data/rows.ts";
import { SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import { World } from "../../data/world.ts";
import { EN } from "../../i18n/en.ts";
import { TABLES } from "../../manifest/tables.ts";
import { enter } from "../../staff/enter.ts";
import { textsOf } from "../../staff/ports/setup.ts";
import { sampleStaff, type SamplePerson } from "../../staff/sample.ts";
import { staff } from "../../staff/state.ts";
import type { StaffView } from "../../surface-nav.ts";
import { clean, control, dialog, draw, field, has, press, settle, textOf, type } from "../../testing/render.tsx";
import { ALL, ITEMS, readAll, SECTIONS } from "./sections.ts";

afterEach(async () => {
  await clean();
});

const SETTER: SamplePerson = { id: "sam", name: "Sam Weber", email: "sam@example.com", roles: ["set-up"] };
const who = (id: string): SamplePerson => (id === "sam" ? SETTER : SAMPLE_PEOPLE.find((p) => p.id === id)!);
const empty = () => new World(new Map(), { now: Date.parse("2027-03-09T09:20:00Z"), zone: "Europe/Berlin" });
async function open(view: StaffView, { as = "katja", rest = null, world = sampleWorld(), locale, bare = false }: { as?: string; rest?: string | null; world?: World; locale?: string; bare?: boolean } = {}): Promise<World> {
  const port = { ...sampleStaff(world, who(as)), ...(bare ? { terms: async () => null, published: async () => [], texts: async () => false } : {}) };
  staff.set({ port, view, rest, find: "", toast: null, menuOpen: false, person: null });
  await enter(port);
  await draw(<StaffApp />, locale);
  await settle();
  return world;
}
const all = (world: World, table: string): Row[] => world.rows.get(table) ?? [];
const page = () => document.querySelector("main")!;
const main = () => textOf(page());
const at = () => [staff.get().view, staff.get().rest];
/** Presses twice before the first was heard. */
async function twice(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
    el.click();
  });
  await settle();
}
/** The line is down for one table, until `up()`; `lost`: what is saved lands, and nobody hears of it. */
function down(table: string, lost = false): () => void {
  const port = staff.get().port!;
  const { save, update } = port;
  const broken = <A extends unknown[]>(does: (ref: string, ...more: A) => Promise<Row>) => async (ref: string, ...more: A) => {
    if (ref !== table) return does(ref, ...more);
    if (lost) await does(ref, ...more);
    throw new TypeError("Failed to fetch");
  };
  Object.assign(port, { save: broken(save), update: broken(update) });
  return () => void Object.assign(port, { save, update });
}

describe("the first set-up", () => {
  it("goes from an empty shop to the first item in six presses, with one price typed", async () => {
    const world = await open("setup", { world: empty() });
    let taps = 0;
    const tap = async (name: string | RegExp) => {
      taps += 1;
      await press(control(page(), name));
    };
    expect(main()).toContain("What do you repair?");
    expect((control(page(), "Go on") as HTMLButtonElement).disabled).toBe(true);
    await tap(/^Bikes/);
    await tap("Go on");
    expect(at()).toEqual(["setup", "name"]);
    await tap("Go on");
    await tap("Go on");
    taps += 1;
    await type(field(page(), "Price with VAT"), "39.50");
    await tap("Take in the first item");
    expect([taps, ...at()]).toEqual([6, "dropoff", null]);
    expect(all(world, "kinds").map((k) => k["key"])).toEqual(["bike"]);
    expect(all(world, "packages").filter((p) => num(p["price"]) !== null).map((p) => [p["key"], num(p["price"])])).toEqual([["small", 39.5]]);
    expect(all(world, "opening_hours")).toHaveLength(7);
    // Nobody said a name or a rate: neither is made up.
    expect([all(world, "settings").length, num(all(world, "settings")[0]!["tax_rate"])]).toEqual([1, 0]);
  });
  it("puts nothing in twice when it is pressed twice, or pressed again after a lost answer", async () => {
    const world = await open("setup", { world: empty(), as: "sam" });
    await press(control(page(), /^Phones/));
    await twice(control(page(), "Go on"));
    expect(all(world, "kinds")).toHaveLength(1);
    await press(control(page(), "Back"));
    await press(control(page(), /^Tailor/));
    const up = down("kinds", true);
    await press(control(page(), "Go on"));
    up();
    if (staff.get().rest !== "name") await press(control(page(), "Go on"));
    expect(all(world, "kinds").map((k) => k["key"])).toEqual(["phone", "tailor"]);
    await type(field(page(), "Name of the shop"), "Hem & Heel");
    const again = down("opening_hours", true);
    await press(control(page(), "Go on"));
    expect(main()).toContain("No connection");
    expect(field(page(), "Name of the shop").value).toBe("Hem & Heel");
    again();
    await press(control(page(), "Go on"));
    expect([all(world, "opening_hours").length, all(world, "settings").length, all(world, "settings")[0]!["shop_name"]]).toEqual([7, 1, "Hem & Heel"]);
    expect(at()).toEqual(["setup", "pay"]);
  });
  it("lets every step wait, and then says what is missing and what it is for", async () => {
    const world = await open("setup", { world: empty(), as: "sam", bare: true });
    for (let i = 0; i < 4; i += 1) await press(control(page(), "Later"));
    expect(at()).toEqual(["setup", "overview"]);
    expect([...world.rows.values()].every((rows) => rows.length === 0)).toBe(true);
    for (const said of ["What you repair", "The name of your shop", "An invoice needs street, town and country.", "Your VAT rate is 0 %", "Your opening hours", "Who works here", "Your legal texts", "Not published yet: terms."]) expect(main()).toContain(said);
    // Whoever only sets the shop up is offered no drop-off.
    expect(has(page(), "Take in an item")).toBe(false);
    await press(control(page(), "Choose: What you repair"));
    await press(control(page(), /^Small garage/));
    await press(control(page(), "Go on"));
    await act(async () => staff.set({ view: "setup", rest: null }));
    await settle();
    expect(main()).toContain("Welcome back. Your kind is still chosen.");
    expect(main()).toContain("5 of 5 packages have no price");
  });
  it("takes the VAT rate as people type it and refuses what is none", async () => {
    const world = await open("setup", { world: empty(), rest: "kinds" });
    await press(control(page(), /^Bikes/));
    await press(control(page(), "Go on"));
    await act(async () => staff.set({ rest: "price" }));
    await settle();
    await type(field(page(), "Your VAT rate, in %"), "190");
    await press(control(page(), "Take in the first item"));
    expect(main()).toContain("Type a number from 0 to 100");
    await type(field(page(), "Your VAT rate, in %"), "7,7");
    await press(control(page(), "Take in the first item"));
    expect(num(all(world, "settings")[0]!["tax_rate"])).toBe(7.7);
  });
});

describe("who may open it", () => {
  const VIEWS = ["setup", "kinds", "packages", "hours", "settings"] as const;
  it("the counter and the bench are sent to their own page, and see none of it", async () => {
    for (const as of ["miriam", "timo", "sofia"])
      for (const view of VIEWS) {
        await open(view, { as });
        expect(VIEWS as readonly string[], `${as} on ${view}`).not.toContain(staff.get().view);
      }
  });
  it("whoever sets up the shop, and whoever runs it, open every page", async () => {
    for (const as of ["sam", "katja"])
      for (const view of VIEWS) {
        await open(view, { as });
        expect(staff.get().view).toBe(view);
        expect(page().querySelector("h1")).not.toBeNull();
        expect(main()).not.toMatch(/setup\.|not here yet|could not be read/);
      }
  });
});

describe("the kinds", () => {
  it("takes one in and out again, and says that nothing is lost", async () => {
    const world = await open("kinds", { world: empty() });
    await twice(control(page(), "Add: Tailor and shoes"));
    await press(control(page(), "Add: Bikes"));
    expect(all(world, "kinds").filter((k) => k["key"] === "tailor")).toHaveLength(1);
    await press(control(page(), "Take out of use: Bikes"));
    expect(textOf(document.querySelector(".toast"))).toContain("Jobs and everything you changed stay.");
    expect(yes(all(world, "kinds").find((k) => k["key"] === "bike")!["active"])).toBe(false);
    await press(control(page(), "Use again: Bikes"));
    expect(yes(all(world, "kinds").find((k) => k["key"] === "bike")!["active"])).toBe(true);
  });
  it("a new question is three presses, shows itself beside the list while it is typed, and is there once", async () => {
    const world = await open("kinds", { rest: "1" });
    await press(control(page(), "New question"));
    await type(field(page(), "New question"), "Is it insured?");
    expect(textOf(page().querySelector(".su-look"))).toContain("Is it insured?");
    const up = down("kind_questions", true);
    await press(control(page(), "Save the question"));
    up();
    if (has(page(), "Save the question")) await twice(control(page(), "Save the question"));
    const made = all(world, "kind_questions").filter((q) => textsOf(q["text"])["en-US"] === "Is it insured?");
    expect(made).toHaveLength(1);
    expect([made[0]!["answer"], yes(made[0]!["active"])]).toEqual(["yes_no", true]);
  });
  it("one in use cannot go: it says how often it is used, and is hidden instead", async () => {
    const world = await open("kinds", { rest: "1" });
    const used = all(world, "job_answers").map((a) => String(a["question_id"]));
    const q = all(world, "kind_questions").find((one) => used.includes(String(one["id"])) && String(one["kind_id"]) === "1" && one["key"] !== "usual")!;
    const name = textsOf(q["text"])["en-US"]!;
    await press(control(page(), `Change: ${name}`));
    await press(control(dialog(), "Take out"));
    expect(textOf(dialog())).toContain(`“${name}” cannot go.`);
    await press(control(dialog(), "Hide"));
    expect(yes(all(world, "kind_questions").find((one) => one["id"] === q["id"])!["active"])).toBe(false);
    await press(control(page(), `Show again: ${name}`));
    expect(yes(all(world, "kind_questions").find((one) => one["id"] === q["id"])!["active"])).toBe(true);
  });
  it("questions move with the arrow keys", async () => {
    const world = await open("kinds", { rest: "1" });
    const order = () => all(world, "kind_questions").filter((q) => String(q["kind_id"]) === "1" && q["key"] !== "usual").sort((a, b) => Number(a["position"]) - Number(b["position"])).map((q) => q["key"]);
    const before = order();
    await act(async () => void control(page(), /^Move “E-bike/).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    await settle();
    expect(order()).toEqual([before[1], before[0], ...before.slice(2)]);
  });
  it("words are written in one language and say where another lacks them", async () => {
    const world = await open("kinds", { rest: "1" });
    await press(control(page(), "New question"));
    await type(field(page(), "New question"), "Is it insured?");
    await press(control(page(), "Save the question"));
    await type(field(page(), "Words in"), "de-DE");
    expect(main()).toContain("Deutsch is missing");
    await type(field(page(), "One"), "Rad");
    await press(control(page(), "Save the words"));
    const word = textsOf(all(world, "kinds")[0]!["item_word"]);
    expect([word["de-DE"], word["en-US"]]).toEqual(["Rad", "Bike"]);
  });
  it("takes no thirteenth field", async () => {
    const world = sampleWorld();
    for (let i = 0; all(world, "kind_fields").filter((f) => String(f["kind_id"]) === "1").length < 12; i += 1) world.save(who("katja"), "kind_fields", { kind_id: 1, key: `own_${String(i)}`, label: { "en-US": `Own ${String(i)}` } });
    await open("kinds", { rest: "1", world });
    expect((control(page(), "New field") as HTMLButtonElement).disabled).toBe(true);
    expect(main()).toContain("12 of 12");
    // A hidden one takes no place; shown again, it does.
    const [first] = all(world, "kind_fields").filter((f) => String(f["kind_id"]) === "1");
    await staff.get().port!.update("kind_fields", String(first!["id"]), { active: false });
    await open("kinds", { rest: "1", world });
    expect(main()).toContain("11 of 12");
    world.save(who("katja"), "kind_fields", { kind_id: 1, key: "twelfth", label: { "en-US": "Twelfth" } });
    await open("kinds", { rest: "1", world });
    await press(control(page(), /^Show again/));
    expect(main()).toContain("Twelve is the most.");
    expect(yes(all(world, "kind_fields").find((f) => f["id"] === first!["id"])!["active"])).toBe(false);
  });
});

describe("the price list", () => {
  const large = (world: World) => all(world, "packages").find((p) => p["key"] === "large")!;
  it("a price is typed and saved, and it says what stays as it was agreed", async () => {
    const world = await open("packages");
    const lines = JSON.stringify([all(world, "estimate_lines"), all(world, "job_lines")]);
    await type(page().querySelector('[aria-label="Price with VAT: Large service"]'), "95");
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    await settle();
    expect(main()).toContain("One price changed: Large service, €95.00.");
    expect(main()).toMatch(/Jobs already agreed keep €89\.00\. There are \d+\.|A job already agreed keeps €89\.00\./);
    await twice(control(page(), "Save the price"));
    expect(num(large(world)["price"])).toBe(95);
    expect(JSON.stringify([all(world, "estimate_lines"), all(world, "job_lines")])).toBe(lines);
  });
  it("somebody else was quicker: it says so, shows theirs, and a second press is one's own word", async () => {
    const world = await open("packages");
    await type(page().querySelector('[aria-label="Price with VAT: Large service"]'), "95");
    world.update(who("katja"), "packages", String(large(world)["id"]), { price: 92 });
    await press(control(page(), "Save the price"));
    expect(main()).toContain("Somebody changed this just now.");
    expect([num(large(world)["price"]), main().includes("was €92.00")]).toEqual([92, true]);
    await press(control(page(), "Save the price"));
    expect(num(large(world)["price"])).toBe(95);
  });
  it("words are no price, and nothing is saved beside them", async () => {
    const world = await open("packages");
    await type(page().querySelector('[aria-label="Price with VAT: Small service"]'), "40");
    await type(page().querySelector('[aria-label="Price with VAT: Large service"]'), "soon");
    await press(control(page(), "Save the prices"));
    expect(main()).toContain("Type a price, like 89.00");
    expect(num(all(world, "packages").find((p) => p["key"] === "small")!["price"])).toBe(35);
  });
  it("a new package is never given a warranty shorter than 24 months", async () => {
    const world = await open("packages");
    await press(control(page(), "New package"));
    await type(field(dialog(), "Name"), "Wheel true");
    await type(field(dialog(), "Warranty, months"), "12");
    await press(control(dialog(), "Save"));
    expect(textOf(dialog())).toContain("Type a number from 24 to 120.");
    await type(field(dialog(), "Warranty, months"), "36");
    await twice(control(dialog(), "Save"));
    expect(all(world, "packages").filter((p) => textsOf(p["name"])["en-US"] === "Wheel true").map((p) => num(p["warranty_months"]))).toEqual([36]);
  });
  it("a long list has a search and a button for each kind", async () => {
    const world = sampleWorld();
    for (let i = 0; i < 51; i += 1) world.save(who("katja"), "packages", { kind_id: 1, key: `p${String(i)}`, name: { "en-US": `Extra ${String(i)}` } });
    const n = all(world, "packages").filter((p) => Number(p["kind_id"]) < 3).length;
    await open("packages", { world });
    expect(main()).toContain(`${String(n)} of ${String(n)} shown`);
    await type(page().querySelector('input[type="search"]'), "service");
    expect(main()).toContain(`4 of ${String(n)} shown`);
    await press(control(page(), /^Phones and electronics \d+$/));
    expect(main()).toContain(`0 of ${String(n)} shown`);
  });
});

describe("the settings", () => {
  const shop = (world: World) => all(world, "settings")[0]!;
  it("keep what is typed while one looks at another page of them, and save it in one press", async () => {
    const world = await open("settings");
    await type(field(page(), "Phone for customers"), "0341 99");
    await press(control(page(), "Prices and estimates"));
    await type(field(page(), "VAT rate, in %"), "7");
    expect(main()).toContain("2 changes not saved");
    expect(main()).toContain("Lines and invoices that are there keep their rate.");
    const lines = JSON.stringify([all(world, "job_lines"), all(world, "invoice_lines"), all(world, "invoices"), all(world, "jobs")]);
    await twice(control(page(), "Save the settings"));
    expect([shop(world)["phone"], num(shop(world)["tax_rate"])]).toEqual(["0341 99", 7]);
    expect(JSON.stringify([all(world, "job_lines"), all(world, "invoice_lines"), all(world, "invoices"), all(world, "jobs")])).toBe(lines);
  });
  it("have an address for each part, and open the first for one they do not know", async () => {
    await open("settings", { rest: "invoices" });
    expect(field(page(), "VAT number")).toBeDefined();
    expect(field(page(), "Tax number")).toBeDefined();
    await press(control(page(), "Prices and estimates"));
    expect(at()).toEqual(["settings", "prices"]);
    await open("settings", { rest: "nothing" });
    expect(field(page(), "Phone for customers")).toBeDefined();
  });
  it("lead to what is wrong, and lose nothing on a broken line", async () => {
    const world = await open("settings");
    await press(control(page(), "Not collected"));
    await type(field(page(), "Second reminder after, in days"), "5");
    await press(control(page(), "Your shop"));
    await press(control(page(), "Save the settings"));
    expect(main()).toContain("Has to be later than the one before.");
    await type(field(page(), "Second reminder after, in days"), "21");
    const up = down("settings");
    await press(control(page(), "Save the settings"));
    expect(main()).toContain("No connection");
    expect(field(page(), "Second reminder after, in days").value).toBe("21");
    up();
    await press(control(page(), "Save the settings"));
    expect(num(shop(world)["collect_after_days_2"])).toBe(21);
  });
  it("somebody else changed the same one: it is not written over", async () => {
    const world = await open("settings");
    await type(field(page(), "Phone for customers"), "1");
    world.update(who("sam"), "settings", String(shop(world)["id"]), { phone: "2" });
    await press(control(page(), "Save the settings"));
    expect(main()).toContain("Somebody changed this just now.");
    expect(shop(world)["phone"]).toBe("2");
  });
  it("offer no EU repair form while its official words are not confirmed", async () => {
    await open("settings");
    await press(control(page(), "Prices and estimates"));
    expect([...page().querySelectorAll(".su-page option")].map((o) => o.getAttribute("value"))).toEqual(["rough", "fixed", "list"]);
    expect(ALL.map((i) => i.column)).not.toContain("eu_form_on");
  });
  it("tell the shop which points nobody has checked", async () => {
    await open("settings");
    await press(control(page(), "Open points"));
    expect(main()).toContain("No lawyer and no tax adviser has confirmed these points.");
    expect(page().querySelectorAll(".su-points li")).toHaveLength(9);
  });
  it("are columns of the shop with their own words, limits and first values", () => {
    const columns = new Map(TABLES.find((t) => t.ref === "settings")!.columns.map((c) => [c.ref, c]));
    expect(new Set(ALL.map((i) => i.column)).size).toBe(ALL.length);
    for (const i of ALL) {
      const c = columns.get(i.column);
      expect(c, i.column).toBeDefined();
      expect(EN).toHaveProperty([`setup.set.${i.column}`]);
      if (i.start !== undefined) expect(c!.default, i.column).toBe(i.start);
      const rule = c!.rules?.["validation"] as { min?: number; max?: number } | undefined;
      if (i.as === "whole" && rule?.max !== undefined) expect([i.min, i.max], i.column).toEqual([rule.min, rule.max]);
    }
    expect(SECTIONS.every((s) => ITEMS[s] !== undefined)).toBe(true);
    expect(readAll({}, null, "en-US")).toEqual({ patch: {}, faults: {} });
  });
  it("somebody new stands in the team once, after a lost answer too", async () => {
    const world = await open("settings");
    await press(control(page(), "Team"));
    await press(control(page(), "Add somebody"));
    await type(field(dialog(), "Name"), "Ada Novak");
    const up = down("staff", true);
    await press(control(dialog(), "Save"));
    up();
    await press(control(dialog(), "Save"));
    expect(all(world, "staff").filter((p) => p["name"] === "Ada Novak")).toHaveLength(1);
    expect(staff.get().team.some((p) => p["name"] === "Ada Novak")).toBe(true);
  });
});

it("Enter in a field is the button of its page, once", async () => {
  const world = await open("packages");
  const enterIn = (el: Element | null) => act(async () => { for (let i = 0; i < 2; i += 1) el!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  const price = page().querySelector('[aria-label="Price with VAT: Small service"]');
  await type(price, "40");
  await enterIn(price);
  await settle();
  expect(num(all(world, "packages").find((p) => p["key"] === "small")!["price"])).toBe(40);
  await press(control(page(), "New package"));
  await type(field(dialog(), "Name"), "Wheel true");
  await enterIn(field(dialog(), "Name"));
  await settle();
  expect(all(world, "packages").filter((p) => textsOf(p["name"])["en-US"] === "Wheel true")).toHaveLength(1);
});

describe("the hours", () => {
  it("are typed as one likes, and the words for customers follow them", async () => {
    const world = await open("hours", { world: empty(), as: "sam" });
    await type(page().querySelector('[aria-label="Monday, from"]'), "8.30");
    await twice(control(page(), "Save the hours"));
    expect(all(world, "opening_hours").find((h) => h["weekday"] === "mon")).toMatchObject({ opens: "08:30", closes: "18:00" });
    expect(all(world, "settings")[0]!["hours_text"]).toBe("Mon 08:30–18:00, Tue–Fri 09:00–18:00, Sat 10:00–14:00");
  });
  it("closed days are added once and taken out", async () => {
    const world = await open("hours");
    const n = all(world, "closures").length;
    await type(field(page(), "First day"), "2027-08-02");
    await type(field(page(), "Last day"), "2027-07-30");
    await press(control(page(), "Add"));
    expect(main()).toContain("The last day is before the first.");
    await type(field(page(), "Last day"), "2027-08-13");
    const up = down("closures", true);
    await press(control(page(), "Add"));
    up();
    await press(control(page(), "Add"));
    expect(all(world, "closures")).toHaveLength(n + 1);
    await press(control(page(), /^Take out: Mon 2 Aug 2027/));
    expect(all(world, "closures")).toHaveLength(n);
  });
});

it("reads in German on every page, with no word missing", async () => {
  for (const [view, rest] of [["setup", null], ["setup", "kinds"], ["setup", "name"], ["setup", "pay"], ["setup", "price"], ["kinds", null], ["kinds", "1"], ["packages", null], ["hours", null], ["settings", null]] as const) {
    await open(view, { rest, locale: "de-DE" });
    expect(main(), `${view}/${String(rest)}`).not.toMatch(/setup\.|\{\w+\}|Go on|Later/);
  }
});
