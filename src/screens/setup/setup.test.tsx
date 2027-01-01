// @vitest-environment happy-dom
/** Set-up as each role uses it: from an empty shop to the first item, quick fingers, a broken line, two people at once. */
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { StaffApp } from "../../app/StaffApp.tsx";
import { num, yes, type Row } from "../../data/rows.ts";
import { SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import { World } from "../../data/world.ts";
import { EN } from "../../i18n/en.ts";
import { languageOfCountry } from "../../i18n/locale.ts";
import { TABLES } from "../../manifest/tables.ts";
import { enter } from "../../staff/enter.ts";
import { textsOf } from "../../staff/ports/setup.ts";
import type { PageState, StaffPort } from "../../staff/port.ts";
import { sampleStaff, type SamplePerson } from "../../staff/sample.ts";
import { staff } from "../../staff/state.ts";
import type { StaffView } from "../../surface-nav.ts";
import { clean, control, dialog, draw, field, has, press, settle, textOf, type } from "../../testing/render.tsx";
import { ALL, bankFields, ITEMS, readAll, SECTIONS } from "./sections.ts";

afterEach(async () => {
  await clean();
});

const SETTER: SamplePerson = { id: "sam", name: "Sam Weber", email: "sam@example.com", roles: ["set-up"] };
const OWNER: SamplePerson = { id: "olga", name: "Olga Owner", email: "olga@example.com", roles: [] };
const NEW: SamplePerson = { id: "usr_new", name: "Nora New", email: "nora@example.com", roles: ["technician"] };
const who = (id: string): SamplePerson => [SETTER, OWNER, NEW].find((p) => p.id === id) ?? SAMPLE_PEOPLE.find((p) => p.id === id)!;
const empty = () => new World(new Map(), { now: Date.parse("2027-03-09T09:20:00Z"), zone: "Europe/Berlin" });
async function open(view: StaffView, { as = "katja", rest = null, world = sampleWorld(), locale, bare = false, more = {} }: { as?: string; rest?: string | null; world?: World; locale?: string; bare?: boolean; more?: Partial<StaffPort> } = {}): Promise<World> {
  const port = { ...sampleStaff(world, who(as)), ...(bare ? { terms: async () => null, published: async () => [], texts: async () => false } : {}), ...more };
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
  it("goes from an empty shop to the first item in seven presses, with one price typed", async () => {
    const world = await open("setup", { world: empty() });
    let taps = 0;
    const tap = async (name: string | RegExp) => {
      taps += 1;
      await press(control(page(), name));
    };
    expect(main()).toContain("Where is your shop?");
    expect(field(page(), "Country").value).toBe("DE");
    await tap("Go on");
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
    expect([taps, ...at()]).toEqual([7, "dropoff", null]);
    expect(all(world, "kinds").map((k) => k["key"])).toEqual(["bike"]);
    expect(all(world, "packages").filter((p) => num(p["price"]) !== null).map((p) => [p["key"], num(p["price"])])).toEqual([["small", 39.5]]);
    expect(all(world, "opening_hours")).toHaveLength(7);
    // Nobody said a name or a rate: neither is made up.
    expect([all(world, "settings").length, num(all(world, "settings")[0]!["tax_rate"])]).toEqual([1, 0]);
  });
  it("puts nothing in twice when it is pressed twice, or pressed again after a lost answer", async () => {
    const world = await open("setup", { world: empty(), as: "sam" });
    await press(control(page(), "Go on"));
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
    await press(control(page(), "Go on"));
    for (let i = 0; i < 4; i += 1) await press(control(page(), "Later"));
    expect(at()).toEqual(["setup", "overview"]);
    expect([...world.rows].filter(([, rows]) => rows.length > 0).map(([table]) => table)).toEqual(["settings"]);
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

describe("the first step: the country and its money", () => {
  const bare = (more: Partial<StaffPort> = {}): Partial<StaffPort> => ({ money: async () => ({ currency: null, mayChange: true }), ...more });
  it("proposes the currency by the country, and cannot be left out", async () => {
    let set = "";
    const world = await open("setup", { world: empty(), as: "olga", more: bare({ setCurrency: async (code) => void (set = code) }) });
    expect(has(page(), "Later")).toBe(false);
    expect(field(page(), "Currency").value).toBe("EUR");
    await type(field(page(), "Country"), "CH");
    expect(field(page(), "Currency").value).toBe("CHF");
    await type(field(page(), "Country"), "");
    expect((control(page(), "Go on") as HTMLButtonElement).disabled).toBe(true);
    await type(field(page(), "Country"), "GB");
    await press(control(page(), "Go on"));
    expect([set, all(world, "settings")[0]!["country"], ...at()]).toEqual(["GBP", "GB", "setup", "kinds"]);
  });
  it("stays once there is an invoice", async () => {
    await open("setup", { as: "olga", rest: "country" });
    expect(main()).toContain("There are invoices already, so it stays.");
    expect(page().querySelectorAll("select")).toHaveLength(1);
  });
  it("tells whoever may not set it who does, and Set-up goes on naming it", async () => {
    const more: Partial<StaffPort> = { money: async () => ({ currency: null, mayChange: false }) };
    await open("setup", { world: empty(), as: "sam", more });
    expect(main()).toContain("Ask whoever runs your Adminium to do it.");
    await open("setup", { world: empty(), as: "sam", rest: "overview", more });
    expect(main()).toContain("Your currency");
    expect(has(page(), "Choose: Your currency")).toBe(false);
  });
});

describe("what only Adminium can switch on", () => {
  const page_ = (state: PageState, mayChange: boolean): Partial<StaffPort> => ({ mails: async () => false, money: async () => ({ currency: "EUR", mayChange }), customerPage: async () => ({ state, url: "http://localhost:4600/apps/repairs/customer/" }) });
  it("is named with where it is done, for the owner; the others read whom to ask", async () => {
    await open("setup", { as: "olga", rest: "overview", more: page_("off", true) });
    for (const said of ["Your page for customers is off", "the public API is switched off", "http://localhost:4600/apps/repairs/customer/", "This address opens only on this computer", "No mail can go out"]) expect(main()).toContain(said);
    expect([...page().querySelectorAll("a[target=_top]")].map((a) => a.getAttribute("href"))).toEqual(expect.arrayContaining(["/studio/settings", "/studio/settings"]));
    await open("setup", { as: "katja", rest: "overview", more: page_("unserved", false) });
    expect(main()).toContain("ADMINIUM_PUBLIC_API_ORIGINS=self");
    expect(main()).toContain("Ask whoever runs your Adminium to do it.");
    expect(page().querySelector('a[href="/studio/settings"]')).toBeNull();
  });
  it("the page is only called on when it answers", async () => {
    await open("settings", { rest: "slots", more: page_("off", true) });
    expect(main()).toContain("Customers cannot open your page yet.");
    expect(main()).not.toContain("is on.");
    await open("settings", { rest: "slots" });
    expect(main()).toContain("Your page for customers is on. It answers.");
    expect(main()).toContain("https://shop.example/apps/repairs/customer/");
  });
});

describe("answers on the customer's page", () => {
  it("take the address of the terms only as one a browser opens safely, and a limit as a price", async () => {
    const world = await open("settings", { rest: "prices" });
    expect(main()).not.toContain("Customers cannot answer online yet");
    await type(field(page(), "Address of your terms"), "http://bikes.example/terms");
    await type(field(page(), "Agree online up to"), "250,50");
    await press(control(document, /^(Save|Keep)/));
    expect(all(world, "settings")[0]!["terms_url"] ?? null).toBeNull();
    await type(field(page(), "Address of your terms"), "https://bikes.example/terms");
    await press(control(document, /^(Save|Keep)/));
    await settle();
    expect([all(world, "settings")[0]!["terms_url"], num(all(world, "settings")[0]!["online_limit"])]).toEqual(["https://bikes.example/terms", 250.5]);
  });
  it("wait for an address on the internet, and the page says so", async () => {
    await open("settings", { rest: "prices", more: { status: { open: async () => false, note: () => Promise.reject(new Error()), link: () => Promise.reject(new Error()) } } });
    expect(main()).toContain("Customers cannot answer online yet");
  });
});

describe("whose name is whose", () => {
  const ada = () => {
    const world = sampleWorld();
    return { world, id: String(world.save(who("katja"), "staff", { name: "Ada Novak", active: true })["id"]) };
  };
  const tied = (world: World, id: string) => all(world, "staff").find((p) => String(p["id"]) === id)!["user_id"] ?? null;
  it("a new technician says which one, whoever runs the shop says yes on Today, and then jobs are theirs to take", async () => {
    const { world, id } = ada();
    await open("myjobs", { as: "usr_new", world });
    expect(main()).toContain("You are signed in as Nora New.");
    expect(has(page(), /^Take \d/)).toBe(false);
    await twice(control(page(), "This is me: Ada Novak"));
    expect(main()).toContain("You said: I am Ada Novak.");
    expect([tied(world, id), all(world, "sign_in_wishes").length]).toEqual([null, 1]);
    await open("today", { as: "katja", world });
    expect(main()).toContain("Nora New is signed in and says: I am Ada Novak.");
    await twice(control(page(), /^Yes, that is right/));
    expect([tied(world, id), all(world, "sign_in_wishes").length, main().includes("Is this right?")]).toEqual(["usr_new", 0, false]);
    await open("myjobs", { as: "usr_new", world });
    expect(staff.get().person).toBe(id);
    expect(main()).not.toContain("Which name is yours?");
  });
  it("a no takes the wish away and ties nothing", async () => {
    const { world, id } = ada();
    await open("myjobs", { as: "usr_new", world });
    await press(control(page(), "This is me: Ada Novak"));
    await open("settings", { rest: "team", world });
    await press(control(page(), /^No: Nora New/));
    expect([tied(world, id), all(world, "sign_in_wishes").length]).toEqual([null, 0]);
    await open("myjobs", { as: "usr_new", world });
    expect(has(page(), "This is me: Ada Novak")).toBe(true);
  });
  it("the counter is not asked for a yes, and nobody with a name is asked for one", async () => {
    const { world } = ada();
    await open("myjobs", { as: "usr_new", world });
    await press(control(page(), "This is me: Ada Novak"));
    await open("today", { as: "miriam", world });
    expect(main()).not.toContain("Is this right?");
    expect(main()).not.toContain("Which name is yours?");
  });
  it("without a free name it says whom to ask", async () => {
    await open("myjobs", { as: "usr_new" });
    expect(main()).toContain("no name in the team is free");
  });
  it("the owner's own name is tied while setting up; whoever only sets up is not put on jobs", async () => {
    const world = await open("setup", { world: empty(), as: "olga", rest: "name" });
    await press(control(page(), "Go on"));
    expect(all(world, "staff").map((p) => [p["name"], p["user_id"]])).toEqual([["Olga Owner", "olga"]]);
    const other = await open("setup", { world: empty(), as: "sam", rest: "name" });
    await press(control(page(), "Go on"));
    expect(all(other, "staff")).toHaveLength(0);
  });
  it("the owner chooses a sign-in from Adminium's list, and never one that is taken", async () => {
    const { world, id } = ada();
    await open("settings", { as: "olga", rest: "team", world, more: { signIns: async () => [{ id: "olga", name: "Olga Owner" }, { id: "usr_new", name: "Nora New" }, { id: "timo", name: "Timo" }] } });
    await press(control(page(), "Change: Ada Novak"));
    expect([...field(dialog(), "Signs in as").querySelectorAll("option")].map((o) => o.getAttribute("value"))).toEqual(["", "olga", "usr_new"]);
    await type(field(dialog(), "Signs in as"), "usr_new");
    await press(control(dialog(), "Save"));
    expect(tied(world, id)).toBe("usr_new");
  });
});

describe("a role that waits for its second factor", () => {
  it("shows what is asked for and no page that complains beside it", async () => {
    const miriam = who("miriam");
    await open("today", { as: "miriam", more: sampleStaff(sampleWorld(), { ...miriam, secondFactorNeeded: true }) });
    const said = document.body.textContent ?? "";
    expect(said).toContain("Your role needs a second step");
    expect(said).not.toMatch(/could not be (loaded|read)|may not do this/);
    // Only the right to look at codes waits: the bench goes on, and the code's own page asks.
    await open("myjobs", { more: sampleStaff(sampleWorld(), { ...who("timo"), roles: ["technician", "codes"], secondFactorNeeded: true }) });
    expect(document.body.textContent).not.toContain("Your role needs a second step");
    expect(main()).toContain("R-10");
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
    expect(main()).toMatch(/\d+ jobs already agreed keep €89\.00\.|One job already agreed keeps €89\.00\./);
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
  it("keep what is typed when one goes to another page of the shop, and say that it is not saved", async () => {
    await open("settings");
    await type(field(page(), "Phone for customers"), "0341 99");
    await act(async () => staff.set({ view: "setup", rest: "overview" }));
    await settle();
    expect(main()).toContain("Something you typed is not saved yet");
    await act(async () => staff.set({ view: "settings", rest: null }));
    await settle();
    expect(field(page(), "Phone for customers").value).toBe("0341 99");
    expect(main()).toContain("One change not saved");
    await press(control(page(), "Leave it as it was"));
    await act(async () => staff.set({ view: "setup", rest: "overview" }));
    await settle();
    expect(main()).not.toContain("Something you typed");
  });
  it("take a whole bank account or none, and check an IBAN", async () => {
    const world = await open("settings", { rest: "invoices" });
    await type(field(page(), "IBAN"), "DE89 3704 0044 0532 0130 01");
    await press(control(page(), "Save the settings"));
    expect(main()).toContain("This IBAN is not right.");
    await type(field(page(), "IBAN"), "de89 3704 0044 0532 0130 00");
    await type(field(page(), "Account holder"), "");
    await press(control(page(), "Save the settings"));
    expect(main()).toContain("This cannot be empty.");
    await type(field(page(), "Account holder"), "Speiche & Platine");
    await press(control(page(), "Save the settings"));
    expect([shop(world)["transfer_iban"], shop(world)["transfer_holder"]]).toEqual(["DE89370400440532013000", "Speiche & Platine"]);
    expect(field(page(), "IBAN").value).toBe("DE89 3704 0044 0532 0130 00");
    expect(bankFields({ country: "GB" }).map((i) => i.column)).toEqual(["transfer_holder", "transfer_account", "transfer_bank_code"]);
    expect(Object.keys(readAll({ transfer_account: "12345678" }, { country: "GB" }, "en-US").faults).sort()).toEqual(["transfer_bank_code", "transfer_holder"]);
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
    // Two papers with the same letters would have the same number.
    for (const letters of ["CN-", "cn-"]) expect(readAll({ invoice_prefix: letters }, {}, "en-US").faults).toEqual({ invoice_prefix: "same" });
    expect(readAll({ invoice_prefix: "K-" }, { credit_prefix: "K-" }, "en-US").faults).toEqual({ invoice_prefix: "same" });
    expect(readAll({ invoice_prefix: "CN-" }, { credit_prefix: "K-" }, "en-US")).toEqual({ patch: { invoice_prefix: "CN-" }, faults: {} });
    expect(readAll({ invoice_prefix: "" }, { invoice_prefix: "RE-" }, "en-US").faults).toEqual({});
    expect(readAll({}, null, "en-US")).toEqual({ patch: {}, faults: {} });
  });
  it("tells a shop whose invoices and credit notes have the same letters already", async () => {
    const said = "Invoices and credit notes begin with the same letters";
    const world = await open("settings", { rest: "invoices" });
    expect(textOf(page())).not.toContain(said);
    clean();
    const settings = world.rows.get("settings")![0]!;
    settings["credit_prefix"] = settings["invoice_prefix"];
    await open("settings", { rest: "invoices", world });
    expect(textOf(page())).toContain(said);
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
  it("are said in the language of the shop's country, whatever its Adminium speaks", () => {
    expect(["DE", "AT", "CH", "FR", "EG", "TW", "GB"].map(languageOfCountry)).toEqual(["de-DE", "de-DE", "de-DE", "fr-FR", "ar-EG", "zh-TW", "en-US"]);
    expect([languageOfCountry("PL"), languageOfCountry(""), languageOfCountry(null)]).toEqual([null, null, null]);
  });
  it("with no words for customers, nothing is open until somebody changes something", async () => {
    const world = await open("hours");
    expect(all(world, "settings")[0]!["hours_text"] ?? null).toBeNull();
    expect(page().textContent).not.toContain("Save the hours");
    await type(page().querySelector('[aria-label="Monday, from"]'), "8.30");
    expect(page().textContent).toContain("Save the hours");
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
  for (const [view, rest] of [["setup", null], ["setup", "country"], ["setup", "overview"], ["setup", "kinds"], ["setup", "name"], ["setup", "pay"], ["setup", "price"], ["kinds", null], ["kinds", "1"], ["packages", null], ["hours", null], ["settings", null]] as const) {
    await open(view, { rest, locale: "de-DE" });
    expect(main(), `${view}/${String(rest)}`).not.toMatch(/setup\.|\{\w+\}|Go on|Later/);
  }
});
