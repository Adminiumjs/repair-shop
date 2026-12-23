/** What set-up reads and writes, on the made-up shop: twice is once, and what the shop changed stays the shop's. */
import { describe, expect, it } from "vitest";

import { countryOf, CURRENCIES, currencyIn } from "../../data/countries.ts";
import { idOf, num, yes, type Row } from "../../data/rows.ts";
import { SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import { World } from "../../data/world.ts";
import { KIND_SEEDS } from "../../kinds/seeds.ts";
import { refusalOf, type PageState, type ShopText, type StaffPort } from "../../staff/port.ts";
import {
  agreedWith, Billed, chooseKinds, clockIn, faultOf, hoursInWords, hoursOf, leaveKind, missingIn, moved, nameOf, NO_NAME, ownKey, putInOrder, putTexts, readKinds, readSettings, readShop, saveHours, saveMember, savePackage, savePart, savePrices, saveSettings, setCurrency, takeOut, takeUpKind, textsOf, transferTo, typedNew, typedOf, withText,
} from "../../staff/ports/setup.ts";
import { putMyself, readMyself, readWishes, sayYes, takeBack, wishFor, WishGone } from "../../staff/ports/signin.ts";
import { sampleStaff, type SamplePerson } from "../../staff/sample.ts";
import { COUNTRIES } from "./sections.ts";

const SETTER = { id: "sam", name: "Sam Weber", email: "sam@example.com", roles: ["set-up"] };
const owner: SamplePerson = { id: "olga", name: "Olga Owner", email: "olga@example.com", roles: [] };
const empty = () => new World(new Map(), { now: Date.parse("2027-03-09T09:20:00Z"), zone: "Europe/Berlin" });
const portOn = (world: World, id = "sam"): StaffPort => sampleStaff(world, id === "sam" ? SETTER : SAMPLE_PEOPLE.find((p) => p.id === id)!);
const all = (world: World, table: string): Row[] => world.rows.get(table) ?? [];
const seed = (key: string) => KIND_SEEDS.find((s) => s.key === key)!;
const counts = (world: World) => ["kinds", "kind_fields", "kind_questions", "checklists", "checklist_items", "packages"].map((t) => all(world, t).length);
/** The first save of a table lands, and its answer is lost. */
function lost(port: StaffPort, table: string): StaffPort {
  let first = true;
  return { ...port, save: async (ref, values, more) => {
    const row = await port.save(ref, values, more);
    if (ref !== table || !first) return row;
    first = false;
    throw new TypeError("Failed to fetch");
  } };
}

describe("a kind put into use", () => {
  it("brings all its content as rows of the shop, all five of them", async () => {
    const world = empty();
    await chooseKinds(portOn(world), KIND_SEEDS.map((s) => s.key));
    const kinds = await readKinds(portOn(world));
    expect(kinds.map((k) => k.key)).toEqual(KIND_SEEDS.map((s) => s.key));
    for (const [i, s] of KIND_SEEDS.entries()) {
      const k = kinds[i]!;
      expect([k.fields.length, k.questions.length + (k.usual === null ? 0 : 1), k.lists.flatMap((l) => l.items).length, k.packages.length], s.key).toEqual([s.fields.length, s.questions.length, s.checklists.flatMap((l) => l.items).length, s.packages.length]);
      expect(k.packages.every((p) => num(p["price"]) === null && num(p["warranty_months"]) === 24)).toBe(true);
    }
  });
  it("is put in once: a second press, two at once, and a lost answer all find the first", async () => {
    const world = empty();
    const port = portOn(world);
    await takeUpKind(port, seed("bike"));
    const before = counts(world);
    await takeUpKind(port, seed("bike"));
    expect(counts(world)).toEqual(before);
    await Promise.all([takeUpKind(port, seed("phone")), takeUpKind(port, seed("phone"))]);
    expect(all(world, "kinds")).toHaveLength(2);
    const id = await takeUpKind(lost(port, "kinds"), seed("tailor"));
    expect(all(world, "kinds").filter((k) => k["key"] === "tailor").map((k) => String(k["id"]))).toEqual([id]);
  });
  it("keeps what the shop changed when it is taken out, put back, or another kind comes in", async () => {
    const world = empty();
    const port = portOn(world);
    await chooseKinds(port, ["bike"]);
    const [bike] = await readKinds(port);
    await putTexts(port, "kinds", bike!.id, { name: "Bicycles" }, "en-US");
    await port.update("packages", String(bike!.packages[0]!["id"]), { price: 14 });
    await port.remove("kind_questions", String(bike!.questions[0]!["id"]));
    const kept = JSON.stringify([all(world, "kind_questions"), all(world, "packages")]);
    await chooseKinds(port, ["phone"]);
    expect((await readKinds(port)).map((k) => [k.key, k.active])).toEqual([["bike", false], ["phone", true]]);
    await chooseKinds(port, ["phone", "bike"]);
    const again = (await readKinds(port)).find((k) => k.key === "bike")!;
    expect([again.active, textsOf(again.row["name"])["en-US"], num(again.packages[0]!["price"]), again.questions.length]).toEqual([true, "Bicycles", 14, bike!.questions.length - 1]);
    const bikeRows = (t: string) => all(world, t).filter((r) => String(r["kind_id"]) === again.id);
    expect(JSON.stringify([bikeRows("kind_questions"), bikeRows("packages")])).toBe(kept);
  });
  it("taken out leaves its jobs alone", async () => {
    const world = sampleWorld();
    const jobs = JSON.stringify(all(world, "jobs"));
    await leaveKind(portOn(world, "katja"), "1");
    expect(JSON.stringify(all(world, "jobs"))).toBe(jobs);
  });
});

describe("the parts of a kind", () => {
  const start = async () => {
    const world = empty();
    const port = portOn(world);
    await takeUpKind(port, seed("bike"));
    return { world, port, bike: (await readKinds(port))[0]! };
  };
  it("a new question is there once after a lost answer", async () => {
    const { world, port, bike } = await start();
    const typed = typedNew({ text: "Is it insured?" });
    await savePart(lost(port, "kind_questions"), "kind_questions", typed, "en-US", { parent: bike.id, position: 9 });
    await savePart(port, "kind_questions", typed, "en-US", { parent: bike.id, position: 9 });
    expect(all(world, "kind_questions").filter((q) => textsOf(q["text"])["en-US"] === "Is it insured?")).toHaveLength(1);
  });
  it("one language written leaves the others, and a cleared one goes only while another is there", async () => {
    const { port, bike } = await start();
    const q = bike.questions[0]!;
    await savePart(port, "kind_questions", { ...typedOf(q, "de-DE", "text"), text: "Ein E-Bike?" }, "de-DE", { id: String(q["id"]) });
    const now = textsOf((await port.row("kind_questions", String(q["id"])))!["text"]);
    expect([now["de-DE"], now["en-US"], now["fr-FR"]]).toEqual(["Ein E-Bike?", "E-bike?", "Vélo électrique ?"]);
    expect(withText({ "en-US": "A", "de-DE": "B" }, "de-DE", " ")).toEqual({ "en-US": "A" });
    expect(withText({ "en-US": "A" }, "en-US", "")).toEqual({ "en-US": "A" });
  });
  it("a warning stays with a yes or a no, and goes when the answer is words", async () => {
    const { port, bike } = await start();
    const q = bike.questions.find((one) => one["warn_on"] === "yes")!;
    const at = { id: String(q["id"]) };
    const typed = typedOf(q, "en-US", "text");
    expect((await savePart(port, "kind_questions", typed, "en-US", at))["warn_on"]).toBe("yes");
    const words = await savePart(port, "kind_questions", { ...typed, type: "text" }, "en-US", at);
    expect([words["warn_on"], words["warning"]]).toEqual([null, null]);
  });
  it("one that was used stays, and says how often to whoever may know", async () => {
    const world = sampleWorld();
    const answered = all(world, "job_answers")[0]!["question_id"];
    const n = all(world, "job_answers").filter((a) => a["question_id"] === answered).length;
    expect(await takeOut(portOn(world, "katja"), "kind_questions", String(answered))).toEqual({ gone: false, used: n });
    // Whoever only sets the shop up sees no jobs: Adminium itself refuses, and no number is made up.
    const port = portOn(world);
    const refusing = { ...port, remove: async () => { throw Object.assign(new Error("in use"), { status: 409, code: "CONFLICT" }); } };
    expect(await takeOut(refusing, "kind_questions", String(answered))).toEqual({ gone: false, used: null });
  });
  it("one nobody used goes, also when it is gone already", async () => {
    const { world, port, bike } = await start();
    const id = String(bike.fields[0]!["id"]);
    expect(await takeOut(port, "kind_fields", id)).toEqual({ gone: true });
    expect(await takeOut(port, "kind_fields", id)).toEqual({ gone: true });
    expect(all(world, "kind_fields")).toHaveLength(bike.fields.length - 1);
  });
  it("are put in another order", async () => {
    const { port, bike } = await start();
    await putInOrder(port, "kind_questions", moved(bike.questions, 0, 2));
    expect((await readKinds(port))[0]!.questions.map((q) => q["key"])).toEqual([1, 2, 0].map((i) => bike.questions[i]!["key"]));
  });
});

describe("the price list", () => {
  it("saves each price once, and leaves what somebody else changed meanwhile", async () => {
    const world = empty();
    const port = portOn(world);
    await takeUpKind(port, seed("bike"));
    const packs = (await readKinds(port))[0]!.packages;
    await port.update("packages", String(packs[1]!["id"]), { price: 40 });
    const done: string[] = [];
    const work = savePrices(port, packs.slice(0, 3).map((p, i) => ({ id: String(p["id"]), was: p, patch: { price: 10 + i } })), (id) => done.push(id));
    await expect(work.catch((e: unknown) => Promise.reject(new Error(refusalOf(e)?.code)))).rejects.toThrow("ROW_CHANGED");
    expect(done).toEqual([String(packs[0]!["id"])]);
    expect(all(world, "packages").slice(0, 3).map((p) => num(p["price"]))).toEqual([10, 40, null]);
  });
  it("counts the open jobs that keep the old price, for those who may see jobs only", async () => {
    const world = sampleWorld();
    const katja = portOn(world, "katja");
    const packs = (await readKinds(katja)).flatMap((k) => k.packages);
    const each = await Promise.all(packs.map((p) => agreedWith(katja, p)));
    expect(each.every((n) => n !== null)).toBe(true);
    expect(Math.max(...(each as number[]))).toBeGreaterThan(0);
    expect(await agreedWith(portOn(world), packs[0]!)).toBeNull();
  });
  it("a new package with its part is there once after a lost answer; the part can change and go", async () => {
    const world = empty();
    const port = portOn(world);
    const kindId = await takeUpKind(port, seed("bike"));
    const typed = { key: ownKey(), kindId, names: { "en-US": "Wheel true" }, price: 20, from: false, minutes: 25, months: 24, quick: true, part: { title: "Spokes", itemId: null } };
    const made = await savePackage(lost(port, "packages"), typed, "en-US", { position: 6 });
    const parts = () => all(world, "package_lines");
    expect([all(world, "packages").filter((p) => p["key"] === typed.key).length, parts().length]).toEqual([1, 1]);
    await savePackage(port, { ...typed, part: { title: "Spokes, 14 g", itemId: null } }, "en-US", { id: String(made["id"]), parts: parts() });
    expect(parts().map((l) => textsOf(l["title"])["en-US"])).toEqual(["Spokes, 14 g"]);
    await savePackage(port, { ...typed, part: null }, "en-US", { id: String(made["id"]), parts: parts() });
    expect(parts()).toEqual([]);
  });
});

describe("the hours", () => {
  it("are read as people type them", () => {
    expect(["9", "9:00", "9.30", "0930", "18h00", "24:00", "9:7", "soon", ""].map(clockIn)).toEqual(["09:00", "09:00", "09:30", "09:30", "18:00", null, null, null, null]);
    expect(faultOf({ day: "mon", open: true, opens: "18", closes: "9" })).toBe("order");
    expect(faultOf({ day: "mon", open: false, opens: "", closes: "" })).toBeNull();
  });
  it("are saved once a day however often, and read back as words", async () => {
    const world = empty();
    const port = portOn(world);
    const week = hoursOf([]);
    await saveHours(lost(port, "opening_hours"), week);
    await saveHours(port, week);
    expect(all(world, "opening_hours")).toHaveLength(7);
    expect(hoursInWords(hoursOf(all(world, "opening_hours")), (d) => d)).toBe("mon–fri 09:00–18:00, sat 10:00–14:00");
    await saveHours(port, week.map((d) => (d.day === "wed" ? { ...d, open: false } : d)));
    expect(hoursInWords(hoursOf(all(world, "opening_hours")), (d) => d)).toBe("mon–tue 09:00–18:00, thu–fri 09:00–18:00, sat 10:00–14:00");
  });
});

describe("the settings", () => {
  it("are one row: made by the first save, changed by the next, and never without a name", async () => {
    const world = empty();
    const port = portOn(world);
    await saveSettings(port, { phone: "0341 1" });
    expect([all(world, "settings").length, all(world, "settings")[0]!["shop_name"], nameOf(await readSettings(port))]).toEqual([1, NO_NAME, null]);
    await saveSettings(port, { shop_name: "Spoke & Co" });
    expect([all(world, "settings").length, nameOf(await readSettings(port)), (await readSettings(port))!["phone"]]).toEqual([1, "Spoke & Co", "0341 1"]);
  });
  it("are one row, though two devices save the first at the same moment", async () => {
    const world = empty();
    const port = portOn(world);
    // Neither has seen a row when it writes its own.
    let asked = 0;
    const early = { ...port, rows: async (table: string, more?: Parameters<StaffPort["rows"]>[1]) => (table === "settings" && asked++ < 1 ? [] : port.rows(table, more)) } as StaffPort;
    await saveSettings(port, { street: "A 1" });
    await saveSettings(early, { phone: "0341 1" });
    expect(all(world, "settings")).toHaveLength(1);
    expect(all(world, "settings")[0]).toMatchObject({ street: "A 1", phone: "0341 1" });
  });
  it("two people at once: the second is told", async () => {
    const world = sampleWorld();
    const shown = await readSettings(portOn(world, "katja"));
    await saveSettings(portOn(world), { tax_rate: 7 }, shown);
    await expect(saveSettings(portOn(world, "katja"), { tax_rate: 19.5 }, shown)).rejects.toMatchObject({ code: "ROW_CHANGED" });
    await saveSettings(portOn(world, "katja"), { phone: "0341 2" }, shown);
    expect((await readSettings(portOn(world)))!["tax_rate"]).toBe(7);
  });
  it("belong to whoever runs or sets up the shop: the counter and the bench are refused", async () => {
    const world = sampleWorld();
    for (const id of ["miriam", "timo", "sofia"]) {
      const port = portOn(world, id);
      const tries: [string, () => Promise<unknown>][] = [
        ["settings", () => saveSettings(port, { tax_rate: 0 })], ["kinds", () => leaveKind(port, "1")], ["packages", () => port.update("packages", "1", { price: 1 })], ["a question", () => takeOut({ ...port, me: () => ({ ...port.me(), can: () => false }) }, "kind_questions", "1")],
        ["the hours", () => saveHours(port, hoursOf([]).map((d) => ({ ...d, open: !d.open, opens: "8", closes: "9" })))], ["the team", () => saveMember(port, { name: "X", note: "", atCounter: false, limit: null, active: true, userId: null }, null)],
      ];
      for (const [what, go] of tries) await expect(go(), `${id}: ${what}`).rejects.toMatchObject({ status: 403 });
    }
  });
});

describe("what is missing", () => {
  it("is everything in an empty shop, and less with every step", async () => {
    const world = empty();
    let published: ShopText[] = [];
    const port = { ...portOn(world), published: async () => published, texts: async () => false };
    const keys = async () => missingIn(await readShop(port)).map((m) => m.key);
    expect(await keys()).toEqual(["kinds", "name", "address", "vat", "taxid", "hours", "bank", "reply", "team", "terms", "texts"]);
    await chooseKinds(port, ["tailor"]);
    expect(missingIn(await readShop(port)).find((m) => m.key === "prices")).toMatchObject({ n: 4, of: 4 });
    await saveSettings(port, { shop_name: "Hem", street: "A 1", city: "B", country: "DE", tax_rate: 19, tax_number: "231/123/45678", reply_to: "a@example.com", transfer_holder: "Hem", transfer_iban: "DE89370400440532013000" });
    await saveHours(port, hoursOf([]));
    await saveMember(port, { name: "Ada", note: "", atCounter: true, limit: null, active: true, userId: null }, null);
    expect(await keys()).toEqual(["prices", "terms", "texts"]);
    for (const p of all(world, "packages")) await port.update("packages", String(p["id"]), { price: 9 });
    expect(await keys()).toEqual(["terms", "texts"]);
    // Who asks for a day on the page is told who the shop is and what it keeps, too.
    const lacks = async () => missingIn(await readShop(port)).find((m) => m.key === "terms")?.texts;
    expect(await lacks()).toEqual(["terms"]);
    await saveSettings(port, { slots_online: true });
    expect(await lacks()).toEqual(["terms", "privacy", "legal_notice"]);
    published = ["terms", "privacy"];
    expect(await lacks()).toEqual(["legal_notice"]);
    published = ["terms", "privacy", "legal_notice"];
    expect(await keys()).toEqual(["texts"]);
    published = ["terms"];
    await saveSettings(port, { slots_online: false });
    expect(await keys()).toEqual(["texts"]);
  });
  it("says what only Adminium can switch on, and claims nothing it could not ask", async () => {
    const now = async (over: Partial<StaffPort>) => missingIn(await readShop({ ...portOn(empty()), ...over })).map((m) => m.key);
    const page = (state: PageState) => ({ customerPage: async () => ({ state, url: "https://shop.example/apps/repairs/customer/" }) });
    expect(await now({})).not.toEqual(expect.arrayContaining(["page"]));
    for (const state of ["off", "unserved", "closed", "unknown"] as const) expect(await now(page(state)), state).toContain("page");
    expect(await now({ customerPage: async () => { throw new TypeError("Failed to fetch"); } })).toContain("page");
    expect(await now({ mails: async () => false })).toContain("mails");
    for (const mails of [async () => null, async () => true]) expect(await now({ mails })).not.toContain("mails");
    expect((await now({ money: async () => ({ currency: null, mayChange: true }) }))[0]).toBe("currency");
  });
  it("offers a transfer only with a whole account", () => {
    expect(transferTo(null)).toBeNull();
    expect(transferTo({ transfer_holder: "Hem" })).toBeNull();
    expect(transferTo({ transfer_iban: "DE89370400440532013000" })).toBeNull();
    expect(transferTo({ transfer_holder: "Hem", transfer_account: "12345678" })).toBeNull();
    expect(transferTo({ transfer_holder: "Hem", transfer_account: "12345678", transfer_bank_code: "20-00-00" })).toMatchObject({ iban: null, bankCode: "20-00-00" });
    expect(transferTo({ transfer_holder: "Hem", transfer_iban: "DE89370400440532013000" })).toMatchObject({ holder: "Hem", bic: null });
  });
  it("counts the kinds in use only, and no package off the list", async () => {
    const world = empty();
    const port = portOn(world);
    await chooseKinds(port, ["tailor", "bike"]);
    await leaveKind(port, (await readKinds(port)).find((k) => k.key === "bike")!.id);
    await port.update("packages", String(all(world, "packages").find((p) => p["key"] === "hem")!["id"]), { active: false });
    const missing = missingIn(await readShop(port)).find((m) => m.key === "prices")!;
    expect([missing.n, missing.of]).toEqual([3, 3]);
    expect((await readKinds(port)).filter((k) => yes(k.row["active"])).map((k) => k.key)).toEqual(["tailor"]);
  });
});

describe("the currency", () => {
  const world = () => sampleWorld();
  it("is changed while nothing is billed, and never after", async () => {
    const fresh = sampleStaff(empty(), owner);
    await setCurrency(fresh, "CHF");
    expect([fresh.currency(), (await fresh.money()).currency]).toEqual(["CHF", "CHF"]);
    const busy = sampleStaff(world(), owner);
    await expect(setCurrency(busy, "CHF")).rejects.toBeInstanceOf(Billed);
    expect(busy.currency()).toBe("EUR");
  });
  it("is proposed for every country, and the country by the clock before the language", () => {
    for (const country of COUNTRIES) if (country !== "AQ") expect(CURRENCIES, country).toContain(currencyIn(country));
    expect(["DE", "CH", "GB", "BG", "HR", "DK", "US"].map(currencyIn)).toEqual(["EUR", "CHF", "GBP", "EUR", "EUR", "DKK", "USD"]);
    expect(countryOf(["UTC", "Europe/Zurich"], ["en-US"])).toBe("CH");
    expect(countryOf(["UTC"], ["en", "de-AT"])).toBe("AT");
    expect(countryOf(["UTC"], ["en"])).toBeNull();
  });
});

describe("whose sign-in is whose name", () => {
  const NEW: SamplePerson = { id: "usr_new", name: "Nora New", email: "nora@example.com", roles: ["technician"] };
  const OTHER: SamplePerson = { ...NEW, id: "usr_other", name: "Otto Other", roles: ["counter"] };
  const katja = SAMPLE_PEOPLE.find((p) => p.id === "katja")!;
  const start = () => {
    const world = sampleWorld();
    const add = (name: string) => String(world.save(katja, "staff", { name, active: true })["id"]);
    return { world, ada: add("Ada"), ben: add("Ben"), nora: sampleStaff(world, NEW), otto: sampleStaff(world, OTHER), boss: sampleStaff(world, katja) };
  };
  const tied = (world: World, id: string) => idOf(all(world, "staff").find((p) => String(p["id"]) === id)!["user_id"]);
  it("a wish ties nothing; a yes does", async () => {
    const { world, ada, nora, boss } = start();
    await wishFor(nora, ada);
    expect(tied(world, ada)).toBeNull();
    const [wish] = await readWishes(boss);
    expect(wish).toMatchObject({ who: "Nora New", name: "Ada", taken: false });
    await sayYes(boss, wish!.row);
    expect([tied(world, ada), all(world, "sign_in_wishes").length]).toEqual(["usr_new", 0]);
  });
  it("nobody ties themselves, wishes for another, or reads another's wish", async () => {
    const { world, ada, ben, nora, otto } = start();
    for (const port of [nora, otto]) await expect(port.update("staff", ada, { user_id: port.me().id })).rejects.toMatchObject({ status: 403 });
    await expect(nora.save("sign_in_wishes", { staff_id: ada, user_id: "usr_other" })).rejects.toMatchObject({ status: 403 });
    await wishFor(nora, ada);
    expect([await otto.rows("sign_in_wishes"), await readWishes(nora), await readWishes(otto)]).toEqual([[], [], []]);
    await expect(nora.update("sign_in_wishes", String(all(world, "sign_in_wishes")[0]!["id"]), { staff_id: ben })).rejects.toMatchObject({ status: 403 });
    await expect(otto.remove("sign_in_wishes", String(all(world, "sign_in_wishes")[0]!["id"]))).rejects.toMatchObject({ status: 404 });
  });
  it("one wish a person: another name takes its place, and it can be taken back", async () => {
    const { world, ada, ben, nora } = start();
    await wishFor(nora, ada);
    await wishFor(nora, ada);
    await wishFor(nora, ben);
    expect(all(world, "sign_in_wishes").map((w) => idOf(w["staff_id"]))).toEqual([ben]);
    await takeBack(nora, (await readMyself(nora)).wish!);
    expect((await readMyself(nora)).wish).toBeNull();
  });
  it("a second person to a taken name is refused, and so is a yes to a wish that is over", async () => {
    const { world, ada, ben, nora, otto, boss } = start();
    await wishFor(nora, ada);
    await wishFor(otto, ada);
    const [first, second] = await readWishes(boss);
    await sayYes(boss, first!.row);
    await expect(sayYes(boss, second!.row)).rejects.toBeInstanceOf(WishGone);
    expect(tied(world, ada)).toBe("usr_new");
    await wishFor(otto, ben);
    const shown = (await readWishes(boss))[0]!;
    await takeBack(otto, shown.row);
    await expect(sayYes(boss, shown.row)).rejects.toBeInstanceOf(WishGone);
    expect(tied(world, ben)).toBeNull();
    // Tied by hand on another device while the wish was on the page.
    await wishFor(otto, ben);
    const late = (await readWishes(boss))[0]!;
    await boss.update("staff", ben, { user_id: "usr_third" });
    await expect(sayYes(boss, late.row)).rejects.toMatchObject({ code: "ROW_CHANGED" });
    expect(tied(world, ben)).toBe("usr_third");
  });
  it("whoever sets the shop up puts their own name in once", async () => {
    const world = empty();
    const port = sampleStaff(world, owner);
    await putMyself(lost(port, "staff"), "Olga Owner");
    await putMyself(port, "Olga Owner");
    expect(all(world, "staff").map((p) => [p["name"], p["user_id"]])).toEqual([["Olga Owner", "olga"]]);
  });
});
