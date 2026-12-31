/** What is billed, paid and given back, and what a broken line or a second pair of hands makes of it. */
import { describe, expect, it } from "vitest";

import { num, yes, type Row } from "../../data/rows.ts";
import { SAMPLE_MOMENT, SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import type { World } from "../../data/world.ts";
import { refusalOf, type StaffPort } from "../../staff/port.ts";
import {
  bookSlot, buyerOf, closeCase, deadlineOf, declineSlot, deskOf, findInvoices, giveBack, isVoid, letterOf, moneyTill, mostBack, newBack, newPress, openOf, owedOnShelf, payDesk, periodOf, readBilling, readFigures, readIssued, readLeft, readLoad, readReady, readShelf, referenceUsed,
  partsOf, ratesLeft, roomOn, runsShop, saleDay, standOf, stepOf, stillTied, takeBack, takeOff, takePayment, TestLink, tickedAtFirst, toGiveBack, townOf, undoPayment, writeNotice, checkBill, type Buyer, type PayPlan,
} from "../../staff/ports/money.ts";
import { sampleStaff } from "../../staff/sample.ts";
import { sampleDesk } from "./desk.sample.ts";

const DAY = 86_400_000;
const at = (who = "katja", world = sampleWorld()) => {
  const person = SAMPLE_PEOPLE.find((p) => p.id === who)!;
  return { world, port: { ...sampleStaff(world, person), desk: sampleDesk(world, person, { arrives: 0 }) } as StaffPort };
};
const all = (world: World, table: string): Row[] => world.rows.get(table) ?? [];
const jobOf = (world: World, no: string): Row => all(world, "jobs").find((j) => j["number"] === no)!;
const shopOf = async (port: StaffPort): Promise<Row> => (await port.rows("settings"))[0]!;
/** The same port over a line that breaks: the first call of a kind lands and nobody hears of it (`lost`), or never leaves. */
function broken(port: StaffPort, call: "save" | "update", table: string, how: "lost" | "never"): StaffPort {
  let left = 1;
  const through = async <T,>(c: string, t: string, go: () => Promise<T>): Promise<T> => {
    const hit = c === call && t === table && left-- > 0;
    if (hit && how === "never") throw new TypeError("Failed to fetch");
    const out = await go();
    if (hit) throw new TypeError("Failed to fetch");
    return out;
  };
  return { ...port, save: (t, values, more) => through("save", t, () => port.save(t, values, more)), update: (t, id, patch, from, seen) => through("update", t, () => port.update(t, id, patch, from, seen)) };
}
const code = async (go: Promise<unknown>) => go.then(() => null, (error: unknown) => refusalOf(error)?.code ?? "no answer");
async function billed(port: StaffPort, world: World, no = "R-1033", key = "one"): Promise<Row> {
  const b = (await readBilling(port, String(jobOf(world, no)["id"])))!;
  const mine = b.jobs.find((j) => j.job["number"] === no)!;
  return moneyTill.bill(port, { jobs: [mine.job], lines: mine.lines.flatMap((l) => (l.line === null ? [] : [l.line])), fees: new Map(), feeTitle: "Check fee", drop: b.drop, person: b.person, key: `the-invoice-of-press-${key}` });
}
const plan = (over: Partial<PayPlan> = {}): PayPlan => ({ way: "bank_transfer", amount: 64, reference: "", receipt: "", day: "2027-03-09", ...over });

describe("an invoice", () => {
  it("bills a job once, with its number taken in the same save", async () => {
    const { world, port } = at("miriam");
    const before = all(world, "invoices").length;
    const one = await billed(port, world);
    expect(one).toMatchObject({ number: "SP-0213", total: 64, balance: 64, state: "sent", buyer_name: "Eva Brühl", buyer_address: "Lindenhof 37, 04229 Leipzig", service_to: "2027-03-09" });
    // The same press again finds the first one's; another press has nothing left to bill.
    expect((await billed(port, world))["id"]).toBe(one["id"]);
    expect(all(world, "invoices")).toHaveLength(before + 1);
    expect((await readBilling(port, String(jobOf(world, "R-1033")["id"])))!.jobs[0]!.lines.map((l) => l.on?.number)).toEqual(["SP-0213", "SP-0213"]);
    expect(await code(billed(port, world, "R-1033", "two"))).not.toBeNull();
  });
  it("leaves no gap in the numbers when one is refused", async () => {
    const { world, port } = at();
    expect((await billed(port, world))["number"]).toBe("SP-0213");
    expect(await code(billed(port, world, "R-1033", "two"))).not.toBeNull();
    expect((await billed(port, world, "R-0934", "three"))["number"]).toBe("SP-0214");
  });
  it("is never changed once it is out, by nobody", async () => {
    const { world, port } = at();
    const one = await billed(port, world);
    expect(await code(port.update("invoices", String(one["id"]), { buyer_name: "Somebody else" }))).not.toBeNull();
    expect(await code(port.remove("invoices", String(one["id"])))).not.toBeNull();
    const [line] = (await readIssued(port, String(one["id"])))!.lines;
    expect(await code(port.update("invoice_lines", String(line!["id"]), { price: 1 }))).not.toBeNull();
    expect(await port.row("invoices", String(one["id"]))).toMatchObject({ buyer_name: "Eva Brühl", total: 64 });
  });
  it("is taken back by whoever runs the shop, keeps its number, and lets its work go", async () => {
    const { world, port } = at();
    const one = await billed(port, world);
    const id = String(one["id"]);
    expect(await code(takeBack(at("miriam", world).port, id, "Wrong"))).not.toBeNull();
    // The line breaks after the invoice is void: a second press lets go of what is still tied.
    const thin = broken(port, "update", "invoice_lines", "never");
    await expect(takeBack(thin, id, "Wrong buyer")).rejects.toThrow("Failed to fetch");
    expect(stillTied((await readIssued(port, id))!)).toBe(true);
    await takeBack(thin, id, "Wrong buyer");
    const v = (await readIssued(port, id))!;
    expect([isVoid(v.invoice), stillTied(v), openOf(v.invoice), v.invoice["number"], v.invoice["void_reason"]]).toEqual([true, false, 0, "SP-0213", "Wrong buyer"]);
    expect((await billed(port, world, "R-1033", "again"))["number"]).toBe("SP-0214");
  });
  it("is not taken back while something is paid on it", async () => {
    const { world, port } = at();
    const one = await billed(port, world);
    await takePayment(port, String(one["id"]), plan({ amount: 10 }), newPress());
    expect(await code(takeBack(port, String(one["id"]), "Wrong"))).not.toBeNull();
    expect((await port.row("invoices", String(one["id"])))!["state"]).toBe("sent");
  });
  it("ticks a finished job whole, and of one in work the parts alone", async () => {
    const { world, port } = at();
    const b = (await readBilling(port, String(jobOf(world, "R-1033")["id"])))!;
    expect(tickedAtFirst(b.jobs[0]!)).toHaveLength(2);
    const inWork = { ...b.jobs[0]!, job: { ...b.jobs[0]!.job, state: "in_work" } };
    expect(tickedAtFirst(inWork)).toEqual(b.jobs[0]!.lines.filter((l) => l.line!["type"] === "part").map((l) => l.id));
  });
  it("reads a buyer and a town the way they are written", () => {
    expect([townOf({ zip: "04229", city: "Leipzig" }), townOf({ zip: "", city: " Leipzig " }), townOf({ zip: "SW1A 1AA", city: "London" })]).toEqual(["04229 Leipzig", "Leipzig", "SW1A 1AA London"]);
    const firm = { name: "Eva Brühl", company: "Muster GmbH", tax_id: "DE000", business: true, zip: "04229", city: "Leipzig" };
    expect([buyerOf(firm).name, buyerOf(firm).taxId, buyerOf(firm, false).name, buyerOf(firm, false).taxId, buyerOf(null).name]).toEqual(["Muster GmbH", "DE000", "Eva Brühl", "", ""]);
    expect([buyerOf(firm, true, "DE").country, buyerOf({ ...firm, country: "AT" }, true, "DE").country]).toEqual(["DE", "AT"]);
  });
  const EVA: Buyer = { business: true, name: " Muster GmbH ", street: "Weg 1", zip: "04229", city: "Leipzig", country: "DE", taxId: "DE000", reference: "04011000-1234512345-06", order: "PO 7" };
  const toBill = async (port: StaffPort, world: World) => {
    const b = (await readBilling(port, String(jobOf(world, "R-1033")["id"])))!;
    const mine = b.jobs.find((j) => j.job["number"] === "R-1033")!;
    return { jobs: [mine.job], lines: mine.lines.flatMap((l) => (l.line === null ? [] : [l.line])), fees: new Map<string, number>(), feeTitle: "Check fee", drop: b.drop, person: b.person, buyer: EVA, notes: ["Not safe yet"] };
  };
  it("holds the buyer's address in its parts too, and a note has the rate of a line", async () => {
    const { world, port } = at();
    const one = await moneyTill.bill(port, { ...(await toBill(port, world)), key: "with-an-address-in-parts" });
    expect(one).toMatchObject({ buyer_name: "Muster GmbH", buyer_address: "Weg 1, 04229 Leipzig", buyer_street: "Weg 1", buyer_postcode: "04229", buyer_city: "Leipzig", buyer_country: "DE", buyer_reference: "04011000-1234512345-06", order_number: "PO 7" });
    const lines = (await readIssued(port, String(one["id"])))!.lines;
    const note = lines.find((l) => l["kind"] === "note")!;
    expect([num(note["tax_rate"]), num(note["gross"])]).toEqual([num(lines[0]!["tax_rate"]), 0]);
  });
  it("is checked before it is saved, only where the shop has the add-on that makes e-invoices", async () => {
    const { world, port } = at();
    const asked: unknown[] = [];
    const lacks = { code: "customer-city", text: { "en-US": "The town is missing." } };
    const check: StaffPort["check"] = async (...of) => (asked.push(of), { reasons: [lacks], hints: [] });
    const what = await toBill(port, world);
    expect(await checkBill({ ...port, check }, what)).toEqual({ reasons: [], hints: [] });
    expect(asked).toEqual([]);
    const having = { ...port, check, addOns: () => ["invoices"] };
    expect((await checkBill(having, what)).reasons).toEqual([lacks]);
    expect(asked).toEqual([["invoice", "invoices", expect.objectContaining({ buyer_city: "Leipzig", job_id: what.jobs[0]!["id"] }), { invoice_lines: expect.arrayContaining([expect.objectContaining({ kind: "note" })]) }]]);
    // Refused is for the save to say; a broken line is not.
    const refuses = (error: unknown): StaffPort => ({ ...having, check: async () => { throw error; } });
    expect(await checkBill(refuses({ status: 422, code: "VALIDATION_FAILED" }), what)).toEqual({ reasons: [], hints: [] });
    await expect(checkBill(refuses(new TypeError("Failed to fetch")), what)).rejects.toThrow("Failed to fetch");
  });
});

describe("a payment", () => {
  it("counts once, however often its button is pressed", async () => {
    const { world, port } = at("miriam");
    const id = String((await billed(port, world))["id"]);
    const press = newPress();
    const thin = broken(port, "save", "payments", "lost");
    await expect(takePayment(thin, id, plan({ amount: 64, reference: "RE 213" }), press)).rejects.toThrow("Failed to fetch");
    expect(await takePayment(thin, id, plan({ amount: 64, reference: "RE 213" }), press)).toHaveProperty("payment");
    expect(all(world, "payments").filter((p) => String(p["invoice_id"]) === id)).toHaveLength(1);
    expect(await port.row("invoices", id)).toMatchObject({ balance: 0, paid: 64 });
  });
  it("goes in after a try that never left", async () => {
    const { world, port } = at("miriam");
    const id = String((await billed(port, world))["id"]);
    const press = newPress();
    const thin = broken(port, "save", "payments", "never");
    await expect(takePayment(thin, id, plan(), press)).rejects.toThrow();
    await takePayment(thin, id, plan(), press);
    expect((await readIssued(port, id))!.payments).toHaveLength(1);
  });
  it("in parts, and never more than is open", async () => {
    const { world, port } = at("miriam");
    const id = String((await billed(port, world))["id"]);
    await takePayment(port, id, plan({ amount: 20, way: "card" }), newPress());
    // Somebody else took the rest while this page still showed it open.
    const other = at("jonas", world).port;
    await takePayment(other, id, plan({ amount: 44, way: "till_receipt", receipt: "9001" }), newPress());
    expect(await takePayment(port, id, plan({ amount: 44 }), newPress())).toEqual({ open: 0 });
    expect(openOf((await port.row("invoices", id))!)).toBe(0);
  });
  it("a day back is kept as that day, and a used reference says where it is", async () => {
    const { world, port } = at("miriam");
    const id = String((await billed(port, world))["id"]);
    await takePayment(port, id, plan({ amount: 5, day: "2027-03-05", reference: " RE 7 " }), newPress());
    expect(String((await readIssued(port, id))!.payments[0]!["paid_at"])).toBe("2027-03-05T11:00:00.000Z");
    expect(await referenceUsed(port, "RE 7")).toBe("SP-0213");
    expect(await referenceUsed(port, "RE 8")).toBeNull();
    expect(await code(takePayment(port, id, plan({ amount: 5, reference: "RE 7" }), newPress()))).not.toBeNull();
    expect((await port.row("invoices", id))!["paid"]).toBe(5);
  });
  it("written down by mistake counts no more, and stays with its reason", async () => {
    const { world, port } = at();
    const id = String((await billed(port, world))["id"]);
    await takePayment(port, id, plan({ amount: 20 }), newPress());
    const [p] = (await readIssued(port, id))!.payments;
    expect(await code(undoPayment(at("miriam", world).port, p!, "x"))).not.toBeNull();
    await undoPayment(port, p!, " Typed twice ");
    const v = (await readIssued(port, id))!;
    expect([openOf(v.invoice), v.payments[0]!["voided"], v.payments[0]!["void_reason"]]).toEqual([64, true, "Typed twice"]);
  });
});

describe("money that goes back", () => {
  const paidOne = async (way: PayPlan["way"] = "card") => {
    const { world, port } = at();
    const id = String((await billed(port, world))["id"]);
    await takePayment(port, id, plan({ way, receipt: way === "till_receipt" ? "9001" : "" }), newPress());
    const v = (await readIssued(port, id))!;
    return { world, port, id, invoice: v.invoice, payment: v.payments[0]! };
  };
  it("gets its credit note first, then the money, and nothing twice", async () => {
    const { world, port, id, invoice, payment } = await paidOne();
    expect(mostBack(invoice, payment)).toBe(64);
    const desk = deskOf(port)!;
    const what = { invoiceId: id, payment, amount: 10, reason: "Light was loose", way: "card" as const, receipt: "" };
    // The answer to the money's step is lost: the second try sees that it is done.
    let left = 1;
    const thin = { ...desk, back: async (w: Parameters<typeof desk.back>[0]) => { const out = await desk.back(w); if (left-- > 0) throw new TypeError("Failed to fetch"); return out; } };
    const press = newBack();
    await expect(giveBack(port, thin, what, press)).rejects.toThrow();
    expect(await giveBack(port, thin, what, press)).toBe("done");
    const v = (await readIssued(port, id))!;
    expect([v.credits.length, num(v.credits[0]!["amount"]), num(v.payments[0]!["given_back"]), openOf(v.invoice), toGiveBack(v.invoice), v.invoice["total"]]).toEqual([1, 10, 10, 0, 0, 64]);
    expect(v.credits[0]!["number"]).toBe("CN-0001");
    expect(all(world, "money_events").filter((e) => String(e["invoice_id"]) === id)).toHaveLength(1);
    expect(mostBack(v.invoice, v.payments[0]!)).toBe(54);
  });
  it("a lost answer to the credit note makes no second one", async () => {
    const { port, id, payment } = await paidOne();
    const thin = broken(port, "save", "credits", "lost");
    const press = newBack();
    const what = { invoiceId: id, payment, amount: 10, reason: "x", way: "card" as const, receipt: "" };
    await expect(giveBack(thin, deskOf(port)!, what, press)).rejects.toThrow();
    expect(toGiveBack((await port.row("invoices", id))!)).toBe(10);
    await giveBack(thin, deskOf(port)!, what, press);
    expect((await readIssued(port, id))!.credits).toHaveLength(1);
  });
  it("in a shop that takes no payments through Adminium it is written on the payment, once", async () => {
    const { world, port, id, payment } = await paidOne();
    const press = newBack();
    const what = { invoiceId: id, payment: { ...payment }, amount: 10, reason: "x", way: "card" as const, receipt: "" };
    const thin = broken(port, "update", "payments", "lost");
    await expect(giveBack(thin, null, what, press)).rejects.toThrow();
    expect(await giveBack(thin, null, what, press)).toBe("done");
    const v = (await readIssued(port, id))!;
    expect([v.credits.length, num(v.payments[0]!["given_back"]), toGiveBack(v.invoice), openOf(v.invoice)]).toEqual([1, 10, 0, 0]);
    // Somebody else gave something back since this page was read.
    expect(await code(giveBack(port, null, what, newBack()))).toBe("ROW_CHANGED");
    expect(await code(giveBack(at("miriam", world).port, null, { ...what, payment: v.payments[0]! }, newBack()))).toBe("FORBIDDEN");
    const online = all(world, "payments").find((p) => p["way"] === "online")!;
    await expect(giveBack(port, null, { ...what, invoiceId: String(online["invoice_id"]), payment: online }, newBack())).rejects.toThrow("online");
  });
  it("is the manager's alone", async () => {
    const { world, id, payment } = await paidOne();
    const { port } = at("miriam", world);
    expect(runsShop(port)).toBe(false);
    expect(await code(giveBack(port, deskOf(port)!, { invoiceId: id, payment, amount: 10, reason: "x", way: "card", receipt: "" }, newBack()))).toBe("FORBIDDEN");
    expect((await readIssued(port, id))!.credits).toHaveLength(0);
  });
  it("paid online it goes back through the provider, and is on its way until it has arrived", async () => {
    const world = sampleWorld();
    const person = SAMPLE_PEOPLE.find((p) => p.id === "katja")!;
    const port = { ...sampleStaff(world, person), desk: sampleDesk(world, person, { arrives: 60_000 }) } as StaffPort;
    const payment = all(world, "payments").find((p) => p["way"] === "online")!;
    const invoiceId = String(payment["invoice_id"]);
    expect(await giveBack(port, deskOf(port)!, { invoiceId, payment: { ...payment }, amount: 5, reason: "x", way: "card", receipt: "" }, newBack())).toBe("asked");
    expect((await deskOf(port)!.look(invoiceId))!.back).toMatchObject([{ amount: 5, state: "asked" }]);
    expect(num(payment["given_back"]) ?? 0).toBe(0);
    world.setNow(world.now() + 61_000);
    expect((await deskOf(port)!.look(invoiceId))!.back).toMatchObject([{ amount: 5, state: "done" }]);
    expect(num((await port.row("payments", String(payment["id"])))!["given_back"])).toBe(5);
  });
  it("all credit notes together take off no more than was billed", async () => {
    const { world, port } = at();
    const id = String((await billed(port, world))["id"]);
    await takeOff(port, id, 60, "The first", newPress());
    // Each alone is less than the invoice; together they are more.
    await expect(port.save("credits", { invoice_id: id, amount: 5, reason: "The second" })).rejects.toThrow();
    await takeOff(port, id, 4, "What was left", newPress());
    expect(await port.row("invoices", id)).toMatchObject({ total: 64, credited: 64, credited_1: 64, creditable_1: 0 });
    await expect(port.save("credits", { invoice_id: id, amount: 0.01, reason: "A cent" })).rejects.toThrow();
  });
  it("something taken off an open invoice needs no payment", async () => {
    const { world, port } = at();
    const id = String((await billed(port, world))["id"]);
    await takeOff(port, id, 4, " Waited too long ", newPress());
    expect(await port.row("invoices", id)).toMatchObject({ total: 64, credited: 4, balance: 60 });
  });
});

describe("a credit note on an invoice with two rates", () => {
  const rates = [{ no: 1, rate: 19, left: 100 }, { no: 2, rate: 7, left: 10.7 }];
  it("is at the rate of what it is for, and shared out by what is left where it is for all of it", () => {
    expect(partsOf(rates, 5, 2)).toEqual({ amount_1: 0, amount_2: 5 });
    expect(partsOf(rates, 110.7, null)).toEqual({ amount_1: 100, amount_2: 10.7 });
    const some = partsOf(rates, 33.33, null) as Record<string, number>;
    expect(Math.round((some["amount_1"]! + some["amount_2"]!) * 100)).toBe(3333);
    expect(partsOf(rates.slice(0, 1), 5, null)).toEqual({});
  });
  it("counts what other credit notes took off already", () => {
    const invoice = { rate_1: 19, net_1: 84.03, tax_1: 15.97, rate_2: 7, net_2: 10, tax_2: 0.7, rate_3: null };
    expect(ratesLeft(invoice, [{ part_1: 0, part_2: 10.7 }])).toEqual([{ no: 1, rate: 19, left: 100 }, { no: 2, rate: 7, left: 0 }]);
  });
});

describe("Adminium's own payments", () => {
  const ask = (answers: Record<string, unknown>) => {
    const sent: { path: string; body: unknown }[] = [];
    const desk = payDesk(async (path, body) => { sent.push({ path, body }); return { data: answers[path] ?? null } as never; }, async () => ({ connectionId: "7", table: "inv" }), () => SAMPLE_MOMENT, () => "Europe/Berlin");
    return { sent, desk };
  };
  const link = (mode: string) => ({ id: "l1", url: "https://repairs.example.com/pay/x", mode, expiresAt: 2, createdAt: 1 });
  it("mails a link that is there, and makes one where there is none", async () => {
    const there = ask({ "/api/v1/payments/links/current": link("live"), "/api/v1/payments/links/l1/email": { to: "eva@example.com" } });
    expect(await there.desk.send("5")).toMatchObject({ to: "eva@example.com", link: { url: "https://repairs.example.com/pay/x" } });
    expect(there.sent.map((s) => s.path)).toEqual(["/api/v1/payments/links/current", "/api/v1/payments/links/l1/email"]);
    const none = ask({ "/api/v1/payments/links": { link: link("live") }, "/api/v1/payments/links/l1/email": { to: "eva@example.com" } });
    await none.desk.send("5");
    expect(none.sent[1]).toEqual({ path: "/api/v1/payments/links", body: { kind: "profile", connectionId: "7", tableName: "inv", rowKey: "5" } });
  });
  it("sends no customer a link only staff can open", async () => {
    const { desk, sent } = ask({ "/api/v1/payments/links/current": link("test") });
    await expect(desk.send("5")).rejects.toBeInstanceOf(TestLink);
    expect(sent).toHaveLength(1);
  });
  it("writes down money given back by hand, on the shop's day", async () => {
    const { desk, sent } = ask({ "/api/v1/payments/record-refund": {} });
    expect(await desk.back({ invoiceId: "5", payment: { id: "9", way: "card" }, amount: 10, reason: "x", way: "till_receipt", receipt: " 77 ", key: "k" })).toBe("done");
    expect(sent[0]!.body).toEqual({ connectionId: "7", table: "inv", recordId: "5", payment: "row:9", amount: "10.00", refundedOn: "2027-03-09", way: "till-receipt", receipt: "77" });
  });
  it("asks the provider for what was paid online, by the attempt behind the row", async () => {
    const panel = { links: { on: true }, waiting: [{}], payments: [{ id: "row:9", attemptId: "a1", refunds: [{ amount: "3.00", state: "failed", createdAt: 1 }, { amount: "2.00", state: "pending", createdAt: 2 }] }] };
    const { desk, sent } = ask({ "/api/v1/payments/panel": panel, "/api/v1/payments/refunds": { refund: { state: "pending" } } });
    expect(await desk.back({ invoiceId: "5", payment: { id: "9", way: "online" }, amount: 10, reason: "x", way: "card", receipt: "", key: "k" })).toBe("asked");
    expect(sent[1]!.body).toMatchObject({ attemptId: "a1", amount: "10.00", key: "k" });
    expect(await desk.look("5")).toEqual({ on: true, reachable: true, paying: true, back: [{ payment: "9", amount: 2, at: 2, state: "asked" }, { payment: "9", amount: 3, at: 1, state: "failed" }] });
    await expect(desk.back({ invoiceId: "5", payment: { id: "8", way: "online" }, amount: 1, reason: "x", way: "card", receipt: "", key: "k" })).rejects.toThrow("not known");
  });
});

describe("what is ready, and what nobody came for", () => {
  it("one line a drop-off, with what is to bill and what is open", async () => {
    const { world, port } = at("miriam");
    const entry = (await readReady(port)).ready.find((r) => r.jobs.some((j) => j["number"] === "R-1033"))!;
    expect([entry.toBill, entry.open, entry.invoice, entry.left]).toEqual([64, 0, null, null]);
    const id = (await billed(port, world))["id"];
    const now = await readReady(port);
    const then = now.ready.find((r) => r.key === entry.key)!;
    expect([then.toBill, then.open, then.invoice?.["id"], now.unpaid.map((i) => i["buyer_name"])]).toEqual([0, 64, id, ["Deniz Polat", "Holger Dietz", then.invoice?.["buyer_name"]]]);
    expect((await findInvoices(port, "0213")).map((i) => i["id"])).toEqual([id]);
    expect((await findInvoices(port, "brühl")).length).toBeGreaterThan(0);
    expect(await findInvoices(port, "%")).toEqual([]);
  });
  it("the longest first, each with what may be done", async () => {
    const { port } = at("miriam");
    const shop = await shopOf(port);
    const { cases, fresh } = await readShelf(port, shop);
    expect(cases.map((c) => [c.job["number"], c.owed, c.notices.length, standOf(c, shop)])).toEqual([["R-0921", 0, 2, "not_theirs"], ["R-0934", 79, 2, "data"]]);
    expect(fresh.map((j) => j["number"])).toEqual(["R-1033"]);
    expect(await owedOnShelf(port, shop)).toBe(79);
  });
  it("one reminder a day, one letter of the same words, and one that came back does not count", async () => {
    const { world, port } = at();
    const shop = await shopOf(port);
    const id = String(all(world, "left_items").find((l) => String(l["job_id"]) === String(jobOf(world, "R-0934")["id"]))!["id"]);
    const read = async () => (await readLeft(port, shop, id))!;
    const mail = { kind: "reminder", way: "mail", body: "Please", owed: 79 } as const;
    expect((await writeNotice(port, id, mail))["id"]).toBe((await writeNotice(port, id, { ...mail, body: "Again" }))["id"]);
    const letter = { kind: "deadline", way: "letter", body: "By the 30th", owed: 79 } as const;
    const one = await writeNotice(port, id, letter);
    expect((await writeNotice(port, id, letter))["id"]).toBe(one["id"]);
    expect(deadlineOf(await read())).toBe("2027-03-30");
    await port.update("left_notices", String(one["id"]), { result: "returned" });
    expect([deadlineOf(await read()), letterOf(await read(), "deadline")]).toEqual([null, null]);
    expect((await writeNotice(port, id, letter))["id"]).not.toBe(one["id"]);
  });
  it("speaks of a sale only for the customer's own item, in Germany, with money owed and no dispute", async () => {
    const { world, port } = at();
    const shop = await shopOf(port);
    const left = all(world, "left_items").find((l) => String(l["job_id"]) === String(jobOf(world, "R-0934")["id"]))!;
    const id = String(left["id"]);
    await port.update("left_items", id, { has_data: false });
    const c = (await readLeft(port, shop, id))!;
    expect(standOf(c, shop)).toBe("own");
    expect(standOf({ ...c, owed: 0 }, shop)).toBe("nothing_owed");
    expect(standOf(c, { ...shop, country: "FR" })).toBe("abroad");
    expect(standOf({ ...c, left: { ...left, disputed: true } }, shop)).toBe("disputed");
    expect(standOf({ ...c, left: { ...left, owner_is: "someone_else" } }, shop)).toBe("not_theirs");
    expect(saleDay(c, shop)).toBeNull();
    await writeNotice(port, id, { kind: "warning_of_sale", way: "letter", body: "We may", owed: 79 });
    const warned = (await readLeft(port, shop, id))!;
    expect(saleDay(warned, shop)).toBe("2027-04-09");
    // Settled another way: nothing counts any more, and the counter could not have done it.
    expect(await code(closeCase(at("miriam", world).port, warned, "other", "x"))).not.toBeNull();
    await closeCase(port, warned, "disposed_agreed", "Agreed on the phone");
    expect([jobOf(world, "R-0934")["state"], standOf((await readLeft(port, shop, id))!, shop)]).toEqual(["left_behind", "settled"]);
  });
  it("the counter writes reminders, and no letter with a deadline", async () => {
    const { world, port } = at("miriam");
    const id = String(all(world, "left_items")[1]!["id"]);
    expect(await code(writeNotice(port, id, { kind: "deadline", way: "letter", body: "x", owed: 0 }))).not.toBeNull();
    await writeNotice(port, id, { kind: "reminder", way: "mail", body: "x", owed: 0 });
  });
});

describe("the load, and the slots", () => {
  it("counts planned hours by promised day, late ones today, against what this shop did", async () => {
    const { port } = at("miriam");
    const load = await readLoad(port, await shopOf(port));
    expect(load.days).toHaveLength(10);
    expect(load.days.map((d) => d.day)[0]).toBe("2027-03-09");
    expect(load.days.find((d) => d.open === null)!.day).toBe("2027-03-14");
    expect(load.late).toBe(2);
    expect(load.free).not.toContain("2027-03-09");
    expect(load.free).not.toContain("2027-03-14");
    const bikes = load.days.map((d) => d.kinds[0]!.usual!);
    // A Saturday has fewer hours, and so less room.
    expect(bikes[4]!).toBeLessThan(bikes[0]!);
  });
  it("says nothing about the usual before ten jobs are done", async () => {
    const world = sampleWorld();
    for (const j of all(world, "jobs")) j["first_ready_at"] = null;
    const { port } = at("miriam", world);
    expect((await readLoad(port, await shopOf(port))).days[0]!.kinds.map((k) => k.usual)).toEqual([null, null]);
  });
  it("gives a slot once, on the day asked for or another", async () => {
    const { world, port } = at("miriam");
    const shop = await shopOf(port);
    const [a, b, c] = (await readLoad(port, shop)).asked;
    await bookSlot(port, a!, null);
    expect(await code(bookSlot(at("jonas", world).port, a!, null))).toBe("ROW_CHANGED");
    await bookSlot(port, b!, "2027-03-16");
    expect((await port.row("drop_offs", String(b!["id"])))).toMatchObject({ state: "booked", slot_at: "2027-03-16T08:00:00.000Z" });
    await declineSlot(port, c!, " We are full ");
    expect((await port.row("drop_offs", String(c!["id"])))).toMatchObject({ state: "declined", reason: "We are full" });
    expect(await code(declineSlot(port, c!, "x"))).toBe("ROW_CHANGED");
    const after = await readLoad(port, shop);
    expect([after.asked.length, roomOn(after, "2027-03-16"), roomOn(after, "2027-03-14"), roomOn(after, null)]).toEqual([0, true, false, false]);
  });
  it("names the booked ones who stand before a closed door", async () => {
    const { world, port } = at("katja");
    const shop = await shopOf(port);
    await port.save("closures", { from_on: "2027-03-10", to_on: "2027-03-10", reason: "Stocktaking", active: true });
    const load = await readLoad(port, shop);
    expect(load.days[1]).toMatchObject({ open: null, closedFor: "Stocktaking" });
    expect(load.stranded.length).toBe(load.days[1]!.booked.length);
    await bookSlot(port, load.stranded[0]!, "2027-03-16");
    expect((await readLoad(port, shop)).stranded).toHaveLength(load.stranded.length - 1);
    expect(all(world, "drop_offs").find((d) => d["id"] === load.stranded[0]!["id"])!["state"]).toBe("booked");
  });
});

describe("figures", () => {
  it("knows its weeks, months and quarters", () => {
    expect(periodOf("week", "2027-03-14")).toMatchObject({ from: "2027-03-08", to: "2027-03-14" });
    expect(periodOf("month", "2027-12-31")).toMatchObject({ from: "2027-12-01", to: "2027-12-31" });
    expect(periodOf("quarter", "2027-11-02")).toMatchObject({ from: "2027-10-01", to: "2027-12-31" });
    expect(stepOf(periodOf("month", "2027-03-09"), -1)).toMatchObject({ from: "2027-02-01", to: "2027-02-28" });
    expect(stepOf(periodOf("quarter", "2027-11-02"), 1).from).toBe("2028-01-01");
  });
  it("adds up: every kind and the rest are what was billed, paid and open what is left of it", async () => {
    const { world, port } = at();
    const shop = await shopOf(port);
    const cents = (n: number) => Math.round(n * 100);
    const one = await billed(port, world);
    await takePayment(port, String(one["id"]), plan({ amount: 20 }), newPress());
    await takeOff(port, String(one["id"]), 4, "x", newPress());
    for (const p of [periodOf("month", "2027-02-10"), periodOf("month", "2027-03-09"), periodOf("quarter", "2027-03-09")]) {
      const f = await readFigures(port, shop, p);
      expect(cents(f.kinds.reduce((n, k) => n + k.billed, 0) + f.restBilled)).toBe(cents(f.billed));
      expect(cents(f.paid) + cents(f.open) - cents(f.toGive)).toBe(cents(f.billed));
    }
    expect((await readFigures(port, shop, periodOf("month", "2027-03-09"))).restBilled).toBe(-4);
  });
  it("leaves out what fewer than ten jobs would say, and an invoice that was taken back", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const march = await readFigures(port, shop, periodOf("month", "2027-03-09"));
    expect([march.finished < 10, march.days, march.late, march.time]).toEqual([true, null, null, null]);
    expect(march.billed).toBe(810);
    const feb = await readFigures(port, shop, periodOf("month", "2027-02-10"));
    expect(feb.days).not.toBeNull();
    expect(feb.kinds.filter((k) => k.days === null).length).toBeGreaterThan(0);
  });
  it("names people only where the shop chose to", async () => {
    const { port } = at();
    const shop = await shopOf(port);
    const feb = periodOf("month", "2027-02-10");
    expect((await readFigures(port, shop, feb)).people).toBeNull();
    const on = (await readFigures(port, { ...shop, split_by_technician: true }, feb)).people!;
    expect(on.map((p) => p.person["name"])).toEqual([...on.map((p) => String(p.person["name"]))].sort((a, b) => a.localeCompare(b)));
  });
});

describe("who sees money", () => {
  it("nobody at the bench reads an invoice, a payment or a credit note", async () => {
    for (const who of ["timo", "aylin", "henrik", "sofia"]) {
      const { port } = at(who);
      for (const table of ["invoices", "invoice_lines", "payments", "credits", "money_events"]) expect([who, table, await code(port.rows(table))]).toEqual([who, table, "FORBIDDEN"]);
    }
    const [job] = await at("timo").port.rows("jobs", { where: [{ column: "number", op: "eq", value: "R-1033" }] });
    for (const c of ["to_bill", "total", "over", "approved_total", "check_fee_agreed"]) expect(job).not.toHaveProperty(c);
    expect(yes(at("timo").port.me().can("invoices", "read"))).toBe(false);
  });
  it("keeps the clock of the shop, not of whoever looks", () => {
    expect(new Date(SAMPLE_MOMENT + DAY).toISOString()).toBe("2027-03-10T09:20:00.000Z");
  });
});
