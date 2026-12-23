/** What the counter decides and adds up, and what it sends when a line breaks in the middle. */
import { describe, expect, it } from "vitest";

import { checksByKind } from "../../kinds/checks.ts";
import { num, yes, type Row } from "../../data/rows.ts";
import { SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import {
  addPhoto, doQuick, draftOf, emptyItem, emptyPerson, findItems, finishIntake, handOver, linesOf, missingOf, monthsOf, needOf, newDraft, newProgress, newQuick, openOn, owedBy, personOf, priceIn, proposals, readHanding, readHistory, readKinds, readTaken, readToday, receiptUsed, roomOf, saveDropOff, splitMake, twins, warrantyEnd, withUsual,
  type Draft, type DraftItem, type HandPlan, type Kind, type Package, type Shop, type StaffPort,
} from "../../staff/ports/counter.ts";
import { saveValues } from "../../staff/ports/fields.ts";
import { noteAsked, noteCalled } from "../../staff/ports/estimates.ts";
import { sampleStaff } from "../../staff/sample.ts";

const at = (who = "miriam", now?: number) => {
  const world = sampleWorld(now);
  return { world, port: sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === who)!) };
};
/** The same port over a line that breaks: the n-th call of a kind lands, and its answer does not (`lost`), or never leaves. */
function broken(port: StaffPort, on: (call: string, table: string) => "lost" | "never" | null): StaffPort {
  const through = async <T,>(call: string, table: string, go: () => Promise<T>): Promise<T> => {
    const how = on(call, table);
    if (how === "never") throw new TypeError("Failed to fetch");
    const out = await go();
    if (how === "lost") throw new TypeError("Failed to fetch");
    return out;
  };
  return { ...port, save: (table, values, more) => through("save", table, () => port.save(table, values, more)), update: (table, id, patch, from) => through("update", table, () => port.update(table, id, patch, from)) };
}
const once = (call: string, table: string, how: "lost" | "never") => {
  let left = 1;
  return (c: string, t: string) => (c === call && t === table && left-- > 0 ? how : null);
};
const words: Shop["words"] = { titleOf: (item, kind) => `${item.colour ?? ""} ${kind.word}`.trim(), battery: "Battery", key: "Key" };
async function shopOf(port: StaffPort): Promise<Shop> {
  const [kinds, [settings]] = await Promise.all([readKinds(port, "en-US"), port.rows("settings")]);
  return { kinds, settings: settings!, words };
}
const bikeOf = (shop: Shop): Kind => shop.kinds.find((k) => k.key === "bike")!;
const packed = (over: Partial<Package>): Package => ({ id: "1", kindId: "1", names: null, name: "Service", price: 35, from: false, quick: false, minutes: 30, warrantyMonths: 24, parts: [], ...over });

describe("prices, faults and what is missing", () => {
  it("reads a price the way it is typed here and there", () => {
    expect(["149", "149,5", "1.249,00", "1,249.00", "€ 12", " 12,00 € "].map(priceIn)).toEqual([149, 149.5, 1249, 1249, 12, 12]);
    expect(["", "a lot", "-5", "12,345,6x", "1.2.3"].map(priceIn)).toEqual([null, null, null, null, null]);
  });
  it("writes a usual fault as a sentence, and a second press takes it out", () => {
    const one = withUsual("Mostly when it is wet.", "Brakes squeak");
    expect(one).toBe("Brakes squeak. Mostly when it is wet.");
    expect(withUsual(one, "Brakes squeak")).toBe("Mostly when it is wet.");
    expect(withUsual("", "Flat tyre")).toBe("Flat tyre.");
  });
  it("names what is missing, the first thing first", () => {
    const item = emptyItem();
    expect(missingOf(item)).toEqual(["item", "fault"]);
    expect(missingOf({ ...item, kindId: "1", fault: "x" })).toEqual(["colour"]);
    // A known item has its name already.
    expect(missingOf({ ...item, kindId: "1", itemId: "4", title: "Blue bike", fault: "x" })).toEqual([]);
    const pack = { ...item, kindId: "1", colour: "red", fault: "x", first: "package" as const };
    expect(missingOf(pack, [packed({})])).toEqual(["package"]);
    expect(missingOf({ ...pack, packageId: "1" }, [packed({})])).toEqual([]);
    expect(missingOf({ ...pack, packageId: "1" }, [packed({ from: true })])).toEqual(["price"]);
    expect(missingOf({ ...pack, first: "fixed", price: "20" })).toEqual([]);
  });
  it("splits make and model, and says which hits share a name", () => {
    expect(splitMake(" Muster  Tour 5 ")).toEqual({ make: "Muster", model: "Tour 5" });
    expect(splitMake("")).toEqual({});
    const hit = (name: string) => ({ person: { name }, item: null, items: [], jobs: 0, last: null });
    expect(twins([hit("Anna Winter"), hit("anna winter")])).toBe(true);
    expect(twins([hit("Anna Winter"), hit("Lore Lorbeer")])).toBe(false);
  });
});

describe("days", () => {
  const hours = { hours: [["mon", 1], ["tue", 1], ["wed", 1], ["thu", 1], ["fri", 1], ["sat", 1], ["sun", 0]].map(([weekday, open]) => ({ weekday, open, opens: "09:00", closes: weekday === "sat" ? "13:00" : "18:00" }) as Row), closures: [{ from_on: "2027-03-12", to_on: "2027-03-12", active: true }] };
  it("offers the next three days that are open, never after closing time", () => {
    const list = proposals(hours, "2027-03-10", ["2027-03-11T10:00:00Z", "2027-03-11T11:00:00Z", "2027-03-11T12:00:00Z"], 4, "Europe/Berlin");
    // Friday is closed; Saturday closes at one; Sunday is Sunday.
    expect(list).toEqual([
      { at: "2027-03-11T15:00:00.000Z", room: "nearly" },
      { at: "2027-03-13T11:00:00.000Z", room: "plenty" },
      { at: "2027-03-15T15:00:00.000Z", room: "plenty" },
    ]);
  });
  it("says closed on a day off and on a weekday without hours", () => {
    expect(openOn(hours, "2027-03-12")).toBeNull();
    expect(openOn(hours, "2027-03-14")).toBeNull();
    expect(openOn(hours, "2027-03-09")).toEqual({ opens: "09:00", closes: "18:00" });
  });
  it("puts the room of a day into words", () => {
    expect([0, 1, 2, 3, 4, 9].map((n) => roomOf(n, 4))).toEqual(["plenty", "plenty", "some", "nearly", "full", "full"]);
    expect(roomOf(5, 0)).toBe("plenty");
  });
  it("ends a warranty in its own month", () => {
    expect(warrantyEnd("2027-02-12", 24)).toBe("2029-02-12");
    expect(warrantyEnd("2027-08-31", 6)).toBe("2028-02-29");
    expect(warrantyEnd("2027-08-31", 0)).toBeNull();
    expect(warrantyEnd(null, 24)).toBeNull();
    expect(["work", "part", "check", "note"].map((type) => monthsOf({ type, warranty_months: 24 }))).toEqual([24, 24, 0, 0]);
  });
});

describe("today", () => {
  it("has the lists of the board", async () => {
    const { port } = at();
    const lists = await readToday(port);
    expect(lists.coming.length).toBe(4);
    expect(lists.requests.length).toBe(3);
    expect(lists.needs.map((n) => [n.job["number"], n.kind])).toEqual([["R-1040", "question"], ["R-1032", "call"], ["R-1030", "declined"]]);
    expect(lists.ready.map((r) => r.job["number"])).toEqual(expect.arrayContaining(["R-1033", "R-0934", "R-0921"]));
  });
  it("asks for an answer until there is one", () => {
    const job = { id: 1, state: "waiting_approval" };
    const asked = { id: 3, kind: "question", question: "As bright?", said_at: "2027-03-09T09:00:00Z" };
    expect(needOf({ ...job, questions_open: 1 }, [asked])?.kind).toBe("question");
    expect(needOf(job, [asked])).toBeNull();
    expect(needOf(job, [])).toBeNull();
  });
  it("a wish for a call stands until somebody notes that they talked, and the next one is a new wish", async () => {
    const { port, world } = at();
    const of = async () => (await readToday(port)).needs.find((n) => n.job["number"] === "R-1032");
    const wish = (await of())!;
    expect(wish.kind).toBe("call");
    await noteCalled(port, wish.approval, "Called back.");
    expect(await of()).toBeUndefined();
    // After it was collected they write from their page too.
    const job = world.rows.get("jobs")!.find((j) => j["state"] === "collected")!;
    await noteAsked(port, { estimate: { job_id: job["id"] }, words: "", how: "phone", name: "Lena Krause", staffId: null }, "ask-again-0123456789abcdef");
    expect((await readToday(port)).needs.find((n) => n.job["id"] === job["id"])?.kind).toBe("call");
  });
});

describe("a drop-off", () => {
  const filled = (shop: Shop, over: Partial<DraftItem> = {}): DraftItem => emptyItem({ kindId: bikeOf(shop).id, colour: "Red", fault: "Flat tyre.", ...over });
  const draftFor = (port: StaffPort, items: DraftItem[]): Draft => newDraft(port, emptyPerson({ name: "Nora Neumann", phone: "0341 0000 777", channel: "text", textOk: true }), items);
  const count = async (port: StaffPort, tables: readonly string[]) => Promise.all(tables.map(async (t) => (await port.rows(t)).length));
  const TABLES = ["people", "items", "drop_offs", "jobs"] as const;

  it("is one save with every item, its answers and what stays", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const q = (key: string) => bikeOf(shop).questions.find((one) => one.key === key)!.id;
    const before = await count(port, TABLES);
    const saved = await saveDropOff(port, draftFor(port, [filled(shop, { answers: { [q("battery_key")]: "yes", [q("faster")]: "yes" } }), filled(shop, { colour: "Blue" }), filled(shop, { colour: "Green" })]), shop);
    expect(saved.no).toMatch(/^D-\d{4}$/);
    expect(await count(port, TABLES)).toEqual([before[0]! + 1, before[1]! + 3, before[2]! + 1, before[3]! + 3]);
    const taken = (await readTaken(port, saved.id!))!;
    expect(taken.jobs.map((j) => j["public_title"])).toEqual(["Red Bike", "Blue Bike", "Green Bike"]);
    const first = String(taken.jobs[0]!["id"]);
    expect(taken.stays.get(first)!.map((s) => s["what"])).toEqual(["Battery", "Key"]);
    expect(taken.answers.get(first)!.find((a) => String(a["question_id"]) === q("faster"))).toMatchObject({ answer: "yes", warned: true });
    expect(taken.jobs[0]!["customer_short"]).toBe("Nora N.");
  });
  it.each([["people"], ["items"], ["drop_offs"]])("is not doubled when the answer to %s is lost", async (table) => {
    const { port } = at();
    const shop = await shopOf(port);
    const before = await count(port, TABLES);
    let draft = draftFor(port, [filled(shop), filled(shop, { colour: "Blue" })]);
    const keep = (d: Draft) => void (draft = d);
    await expect(saveDropOff(broken(port, once("save", table, "lost")), draft, shop, keep)).rejects.toThrow();
    const saved = await saveDropOff(port, draft, shop, keep);
    expect(await count(port, TABLES)).toEqual([before[0]! + 1, before[1]! + 2, before[2]! + 1, before[3]! + 2]);
    expect(saved.items.every((i) => i.jobId !== null)).toBe(true);
  });
  it("is brought up to the page when somebody goes back", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const small = bikeOf(shop).packages.find((p) => p.price !== null && !p.from)!;
    const saved = await saveDropOff(port, draftFor(port, [filled(shop, { first: "package", packageId: small.id })]), shop);
    const taken = (await readTaken(port, saved.id!))!;
    // Another device has only what is saved.
    const there = draftOf(taken, shop.kinds);
    expect(there.items[0]).toMatchObject({ fault: "Flat tyre.", first: "package", packageId: small.id });
    await saveDropOff(port, { ...there, items: [{ ...there.items[0]!, fault: "Two flat tyres.", first: "fixed", price: "20", priceFor: "Both tyres" }, filled(shop, { colour: "Blue" })] }, shop);
    const now = (await readTaken(port, saved.id!))!;
    expect(now.jobs.map((j) => j["fault"])).toEqual(["Two flat tyres.", "Flat tyre."]);
    expect(now.lines.get(String(now.jobs[0]!["id"]))!.map((l) => [l["title"], num(l["price"])])).toEqual([["Both tyres", 20]]);
  });
  it("brings what a package takes as a part of the job, once, and leaves it when the package changes", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const flat = bikeOf(shop).packages.find((p) => p.parts.length > 0)!;
    const other = bikeOf(shop).packages.find((p) => p.parts.length === 0 && p.price !== null && !p.from)!;
    const saved = await saveDropOff(port, draftFor(port, [filled(shop, { first: "package", packageId: flat.id, price: "15" })]), shop);
    const id = saved.items[0]!.jobId!;
    const parts = async () => (await port.rows("job_parts", { where: [{ column: "job_id", op: "eq", value: id }] })).map((p) => [p["title"], p["state"], num(p["qty"]), num(p["missing"])]);
    expect(await parts()).toEqual([["Inner tube 28", "typed", 1, 0]]);
    // It is in the package's price: no line of its own.
    expect(await port.rows("job_lines", { where: [{ column: "job_id", op: "eq", value: id }] })).toHaveLength(1);
    await saveDropOff(port, saved, shop);
    expect(await parts()).toHaveLength(1);
    const changed = { ...saved, items: [{ ...saved.items[0]!, packageId: other.id, price: "" }] };
    await saveDropOff(port, changed, shop);
    expect(await parts()).toEqual([["Inner tube 28", "given_back", 1, 0]]);
    await saveDropOff(port, saved, shop);
    expect((await parts()).map((p) => p[1])).toEqual(["given_back", "typed"]);
  });
  it("keeps the fields of an item that was here before, and writes only what was typed", async () => {
    const { world, port } = at();
    const shop = await shopOf(port);
    const [size, motor] = ["Frame size", "Motor system"].map((l) => bikeOf(shop).fields.find((f) => f.label === l)!.id) as [string, string];
    const one = await saveDropOff(port, draftFor(port, [filled(shop, { values: { [size]: "54", [motor]: "" } })]), shop);
    const itemId = one.items[0]!.itemId!;
    const values = () => (world.rows.get("item_values") ?? []).filter((v) => String(v["item_id"]) === itemId).map((v) => [String(v["field_id"]), v["value"]]);
    expect(values()).toEqual([[size, "54"]]);
    await saveDropOff(port, newDraft(port, one.person, [emptyItem({ itemId, title: "Red Bike", kindId: bikeOf(shop).id, fault: "Again.", values: { [motor]: "Bosch" } })]), shop);
    expect(values()).toEqual([[size, "54"], [motor, "Bosch"]]);
    await saveValues(port, { item_id: itemId }, bikeOf(shop).fields, { [size]: "" });
    expect(values()).toEqual([[size, null], [motor, "Bosch"]]);
    // The item is found by what stands in a field.
    expect((await findItems(port, "bosch")).map((h) => String(h.item["id"]))).toContain(itemId);
  });
  it("begins with somebody who booked, who is theirs from then on", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const [booked] = (await readToday(port)).coming;
    const id = String(booked!["id"]);
    const saved = await saveDropOff(port, newDraft(port, emptyPerson({ name: String(booked!["new_name"]), email: String(booked!["new_email"]) }), [filled(shop)], id), shop);
    expect(saved.id).toBe(id);
    expect(await port.row("drop_offs", id)).toMatchObject({ state: "arrived", new_name: null, new_phone: null });
  });
  it("names a package as the customer reads it, and finds it again", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const small = bikeOf(shop).packages.find((p) => p.name === "Small service")!;
    const german = { ...draftFor(port, [filled(shop, { first: "package", packageId: small.id })]) };
    german.person = { ...german.person, language: "de-DE" };
    const saved = await saveDropOff(port, german, shop);
    const taken = (await readTaken(port, saved.id!))!;
    expect([...taken.lines.values()].flat()[0]!["title"]).toBe("Kleine Inspektion");
    expect(draftOf(taken, shop.kinds).items[0]).toMatchObject({ first: "package", packageId: small.id });
  });
  it("ends with a day, a name under it, and work that is agreed begins", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const small = bikeOf(shop).packages.find((p) => p.price !== null && !p.from)!;
    const saved = await saveDropOff(port, draftFor(port, [filled(shop), filled(shop, { first: "package", packageId: small.id })]), shop);
    const taken = (await readTaken(port, saved.id!))!;
    await addPhoto(port, String(taken.jobs[1]!["id"]), new Blob(["x"], { type: "image/jpeg" }), "one.jpg");
    const sent = {};
    const said = { readyBy: "2027-03-10T15:00:00.000Z", limit: 50, fee: 25, codeRefused: false, signature: new Blob(["y"], { type: "image/png" }), signedName: "Nora Neumann", termsVersion: "3", notes: ["seen"] };
    await expect(finishIntake(broken(port, once("update", "drop_offs", "never")), taken, said, sent)).rejects.toThrow();
    await finishIntake(port, taken, said, sent);
    const now = (await readTaken(port, saved.id!))!;
    // A picture belongs to the item it is of.
    expect(now.jobs.map((j) => now.photos.get(String(j["id"]))?.length ?? 0)).toEqual([0, 1]);
    expect(now.signed).toMatchObject({ signed_name: "Nora Neumann", signed_terms: "3" });
    expect(now.jobs.map((j) => [j["state"], num(j["limit_amount"]), num(j["check_fee_agreed"])])).toEqual([["received", 50, 25], ["to_do", 50, 25]]);
    // One note a job, though it was pressed twice.
    expect((await port.rows("job_notes")).filter((n) => n["body"] === "seen")).toHaveLength(2);
  });
  it("begins every job with the checks of its kind, and keeps why a comeback is paid for", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const wanted = (await checksByKind(port))(bikeOf(shop).id).length;
    const saved = await saveDropOff(port, draftFor(port, [filled(shop), filled(shop, { notCovered: "The tyre was cut" })]), shop);
    const [first, second] = (await readTaken(port, saved.id!))!.jobs;
    expect(wanted).toBeGreaterThan(0);
    for (const job of [first!, second!]) expect(await port.rows("job_checks", { where: [{ column: "job_id", op: "eq", value: job["id"] }] })).toHaveLength(wanted);
    expect([first!["not_covered_reason"] ?? null, second!["not_covered_reason"]]).toEqual([null, "The tyre was cut"]);
  });
  it("does a comeback's work again for nothing", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    expect(linesOf(filled(shop, { warranty: true, again: ["Gear adjustment"] }), shop)).toMatchObject([{ source: "warranty", title: "Gear adjustment", price: 0 }]);
  });
});

describe("a handover", () => {
  const planOf = (jobs: readonly Row[], over: Partial<HandPlan> = {}): HandPlan => ({ jobs, way: "till_receipt", receipt: "0901", reason: "", staffId: null, isCustomer: true, collectedBy: "", proof: "slip", oldParts: "given", signature: null, feeTitle: "Check fee", back: [], ...over });
  const handing = async (port: StaffPort, no: string) => (await readHanding(port, String((await port.rows("jobs", { where: [{ column: "number", op: "eq", value: no }] }))[0]!["id"])))!;

  it("makes the invoice, takes the money and gives the item back", async () => {
    const { port } = at("jonas");
    const h = await handing(port, "R-1033");
    expect(owedBy(h.jobs, h.drop, h.fees)).toBe(64);
    await handOver(port, h, planOf(h.jobs, { back: [...h.stays.values()].flat().map((a) => String(a["id"])) }), newProgress());
    const after = await handing(port, "R-1033");
    expect(after.job["state"]).toBe("collected");
    expect(num(after.invoices[0]!["total"])).toBe(64);
    expect(num(after.invoices[0]!["balance"])).toBe(0);
    expect(await receiptUsed(port, " 0901 ")).toBe(after.invoices[0]!["number"]);
    expect([...after.stays.values()].flat().every((a) => a["given_back_at"] !== null)).toBe(true);
    // It was the last job of its drop-off, which closes with it.
    expect(after.drop!["state"]).toBe("closed");
  });
  it.each([["invoices", "lost"], ["payments", "lost"], ["handovers", "never"], ["handovers", "lost"]] as const)("goes on where the line broke: %s %s", async (table, how) => {
    const { port } = at("jonas");
    const h = await handing(port, "R-1033");
    const [invoices, payments] = [(await port.rows("invoices")).length, (await port.rows("payments")).length];
    const progress = newProgress();
    await expect(handOver(broken(port, once("save", table, how)), h, planOf(h.jobs), progress)).rejects.toThrow();
    await handOver(port, h, planOf(h.jobs), progress);
    expect([(await port.rows("invoices")).length, (await port.rows("payments")).length]).toEqual([invoices + 1, payments + 1]);
    expect((await handing(port, "R-1033")).job["state"]).toBe("collected");
  });
  it("tells what is not safe: on the job before it is Repaired, on the handover and on the invoice", async () => {
    const { world, port } = at("timo");
    const [check] = world.rows.get("job_checks")!.filter((c) => c["when"] === "after" && c["result"] == null && num(world.rows.get("jobs")!.find((j) => j["id"] === c["job_id"])!["to_bill"])! > 0 && world.rows.get("jobs")!.find((j) => j["id"] === c["job_id"])!["state"] === "in_work" && yes(world.rows.get("checklist_items")!.find((i) => i["id"] === c["checklist_item_id"])!["safety"]));
    const id = String(check!["job_id"]);
    for (const c of world.rows.get("job_checks")!.filter((c) => String(c["job_id"]) === id)) await port.update("job_checks", String(c["id"]), { result: c["id"] === check!["id"] ? "not_ok" : "ok" });
    const ready = () => port.update("jobs", id, { state: "ready", outcome: "repaired" });
    await expect(ready()).rejects.toMatchObject({ details: { requires: "may_be_ready" } });
    await port.update("job_checks", String(check!["id"]), { told: true, note: "Told at the counter" });
    await ready();
    const desk = sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === "jonas")!);
    const h = (await readHanding(desk, id))!;
    expect(h.unsafe.get(id)).toMatchObject([{ note: "Told at the counter" }]);
    const jobs = h.jobs.filter((j) => String(j["id"]) === id);
    await expect(desk.save("handovers", { job_id: id, proof: "slip", unpaid_reason: "x", noted_by_staff: 1 })).rejects.toThrow();
    await handOver(desk, h, planOf(jobs, { told: new Map([[id, ["Not safe: brakes"]]]) }), newProgress());
    const after = (await readHanding(desk, id))!;
    expect(after.handover).toMatchObject({ safety_note: "Not safe: brakes" });
    const lines = await desk.rows("invoice_lines", { where: [{ column: "invoice_id", op: "eq", value: after.invoices[0]!["id"] }] });
    expect(lines.filter((l) => l["kind"] === "note").map((l) => [l["title"], num(l["gross"])])).toEqual([["Not safe: brakes", 0]]);
  });
  it("does not go back as it came with a check on arrival that is not safe, before the customer is told", async () => {
    const { world, port } = at("timo");
    const rowOf = (table: string, id: unknown) => world.rows.get(table)!.find((r) => r["id"] === id)!;
    const check = world.rows.get("job_checks")!.find((c) => c["when"] === "before" && ["checking", "to_do", "in_work"].includes(String(rowOf("jobs", c["job_id"])["state"])) && yes(rowOf("checklist_items", c["checklist_item_id"])["safety"]))!;
    const id = String(check["job_id"]);
    await port.update("job_checks", String(check["id"]), { result: "not_ok" });
    for (const outcome of ["declined", "not_repairable", "returned_as_is"]) await expect(port.update("jobs", id, { state: "ready", outcome }), outcome).rejects.toMatchObject({ details: { requires: "may_be_ready" } });
    await port.update("job_checks", String(check["id"]), { told: true, note: "Told by phone" });
    expect((await port.update("jobs", id, { state: "ready", outcome: "declined" }))["state"]).toBe("ready");
    expect(num((await port.row("jobs", id))!["unsafe_checks"])).toBe(1);
  });
  it("goes out unpaid only with a reason and a name", async () => {
    const { port } = at("jonas");
    const h = await handing(port, "R-1033");
    const [katja] = await port.rows("staff", { where: [{ column: "name", op: "ilike", value: "%Katja%" }] });
    await expect(handOver(port, h, planOf(h.jobs, { way: "not", reason: "" }), newProgress())).rejects.toMatchObject({ status: 422 });
    const again = await handing(port, "R-1033");
    await handOver(port, again, planOf(again.jobs, { way: "not", reason: "Pays on Friday", staffId: String(katja!["id"]) }), newProgress());
    const after = await handing(port, "R-1033");
    expect(after.handover).toMatchObject({ unpaid_reason: "Pays on Friday" });
    expect(num(after.handover!["open_amount"])).toBe(64);
  });
  it("gives a declined item back for nothing, or for the fee they agreed to", async () => {
    const { port } = at("jonas");
    const id = String((await port.rows("jobs", { where: [{ column: "number", op: "eq", value: "R-1030" }] }))[0]!["id"]);
    await port.update("jobs", id, { state: "ready", outcome: "declined" });
    const h = (await readHanding(port, id))!;
    expect(owedBy(h.jobs, h.drop, h.fees)).toBe(num(h.job["check_fee_agreed"]) ?? 0);
    expect(owedBy(h.jobs, h.drop, new Map([[id, 25]]))).toBe(25);
    await handOver(port, h, planOf(h.jobs, { way: null, oldParts: "none" }), newProgress());
    expect((await port.row("jobs", id))!["state"]).toBe("collected");
  });
});

describe("a quick job", () => {
  it.each([[null], ["jobs"], ["invoices"], ["payments"]])("is done once, with a line broken at %s", async (table) => {
    const { port } = at("jonas");
    const shop = await shopOf(port);
    const pack = bikeOf(shop).packages.find((p) => p.quick)!;
    const before = [(await port.rows("jobs")).length, (await port.rows("invoices")).length, (await port.rows("payments")).length];
    const plan = { pack, item: "Bike", price: pack.price!, way: "till_receipt" as const, receipt: "0902", person: null, settings: shop.settings };
    const progress = newQuick();
    if (table !== null) await expect(doQuick(broken(port, once("save", table, "lost")), plan, progress)).rejects.toThrow();
    const job = await doQuick(port, plan, progress);
    expect([(await port.rows("jobs")).length, (await port.rows("invoices")).length, (await port.rows("payments")).length]).toEqual(before.map((n) => n + 1));
    expect((await port.row("jobs", String(job["id"])))!["state"]).toBe("collected");
  });
});

describe("the past of an item", () => {
  const grey = async (port: StaffPort) => (await port.rows("jobs", { where: [{ column: "number", op: "eq", value: "R-1042" }] }))[0]!;
  it("has the newest job first, what was refused, and the day it was collected", async () => {
    const { port } = at();
    const h = (await readHistory(port, String((await grey(port))["item_id"])))!;
    expect(h.jobs.map((j) => j.job["number"])).toEqual(["R-1042", "R-0846", "R-0718"]);
    expect(h.jobs[1]!.declined.map((d) => d["title"])).toEqual(["Front brake pads"]);
    expect(h.jobs[1]!.collected).toBe("2026-10-15");
  });
  it("keeps the jobs of whoever had it before to themselves", async () => {
    const { port } = at();
    const id = String((await grey(port))["item_id"]);
    const [other] = await port.rows("people", { where: [{ column: "name", op: "eq", value: "Lore Lorbeer" }] });
    await port.update("items", id, { person_id: other!["id"] });
    const h = (await readHistory(port, id))!;
    expect([h.jobs.length, h.before]).toEqual([0, 3]);
    expect(personOf(h.person!).name).toBe("Lore Lorbeer");
  });
  it("shows a technician without prices no price and no name", async () => {
    const { port } = at("timo");
    const h = (await readHistory(port, String((await grey(port))["item_id"])))!;
    expect(h.person).toBeNull();
    expect(h.jobs.length).toBe(3);
    expect(h.jobs.flatMap((j) => j.lines).every((l) => l["price"] === undefined && l["gross"] === undefined)).toBe(true);
  });
});
