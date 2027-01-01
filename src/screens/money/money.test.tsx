// @vitest-environment happy-dom
/** The money pages as each role uses them: quick fingers, a broken line, two people at once, and nobody seeing too much. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StaffApp } from "../../app/StaffApp.tsx";
import { mendOf, settingsLack } from "../../components/States.tsx";
import { num, type Row } from "../../data/rows.ts";
import { SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import type { World } from "../../data/world.ts";
import { enter } from "../../staff/enter.ts";
import type { StaffPort } from "../../staff/port.ts";
import { moneyTill, newPress, readBilling, takePayment } from "../../staff/ports/money.ts";
import { sampleStaff } from "../../staff/sample.ts";
import { staff } from "../../staff/state.ts";
import type { StaffView } from "../../surface-nav.ts";
import { clean, control, dialog, draw, field, has, press, settle, textOf, type } from "../../testing/render.tsx";
import { sampleDesk } from "./desk.sample.ts";

beforeEach(() => staff.set({ person: null }));
afterEach(async () => {
  vi.useRealTimers();
  await clean();
});

type Options = { as?: string; rest?: string; locale?: string; world?: World; desk?: boolean; prepare?: (world: World) => void };
const who = (id: string) => SAMPLE_PEOPLE.find((p) => p.id === id)!;
const portOf = (world: World, id: string, desk = true) => ({ ...sampleStaff(world, who(id)), desk: desk ? sampleDesk(world, who(id), { arrives: 0 }) : undefined }) as StaffPort;
async function open(view: StaffView, { as = "miriam", rest, locale, world = sampleWorld(), desk = true, prepare }: Options = {}): Promise<World> {
  prepare?.(world);
  const port = portOf(world, as, desk);
  staff.set({ port, view, rest: rest ?? null, find: "", toast: null, menuOpen: false });
  await enter(port);
  await draw(<StaffApp />, locale);
  await settle();
  return world;
}
const all = (world: World, table: string): Row[] => world.rows.get(table) ?? [];
const jobOf = (world: World, no: string): Row => all(world, "jobs").find((j) => j["number"] === no)!;
const leftOf = (world: World, no: string): Row => all(world, "left_items").find((l) => String(l["job_id"]) === String(jobOf(world, no)["id"]))!;
const page = () => document.querySelector("main")!;
const main = () => textOf(page());
const at = () => [staff.get().view, staff.get().rest];
/** An invoice for one job, as the counter made it earlier. */
async function billed(world: World, no = "R-1033", paid = 0): Promise<string> {
  const port = portOf(world, "miriam");
  const b = (await readBilling(port, String(jobOf(world, no)["id"])))!;
  const mine = b.jobs.find((j) => j.job["number"] === no)!;
  const made = await moneyTill.bill(port, { jobs: [mine.job], lines: mine.lines.flatMap((l) => (l.line === null ? [] : [l.line])), fees: new Map(), feeTitle: "Check fee", drop: b.drop, person: b.person, key: "made-before-the-page-opened" });
  if (paid > 0) await takePayment(port, String(made["id"]), { way: "card", amount: paid, reference: "", receipt: "", day: "2027-03-09" }, newPress());
  return String(made["id"]);
}
/** The line is down for what is saved in a table, until `up()`; `lost`: it lands, and nobody hears of it. */
function down(table: string, lost = false): () => void {
  const port = staff.get().port!;
  const { save } = port;
  port.save = async (ref, values, more) => {
    if (ref !== table) return save(ref, values, more);
    if (lost) await save(ref, values, more);
    throw new TypeError("Failed to fetch");
  };
  return () => void Object.assign(port, { save });
}
async function twice(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
    el.click();
  });
  await settle();
}

describe("the invoice's page", () => {
  it("makes one invoice of two quick presses, and opens it", async () => {
    const world = await open("invoice", { rest: "job-75" });
    expect(main()).toContain("€64.00");
    expect(main()).toContain("It gets its number now and cannot be changed.");
    const before = all(world, "invoices").length;
    await twice(control(document, "Make the invoice and mail it"));
    expect(all(world, "invoices")).toHaveLength(before + 1);
    expect(at()).toEqual(["invoice", String(all(world, "invoices").at(-1)!["id"])]);
    expect(main()).toContain("SP-0213");
    expect(has(page(), /^Take a payment/)).toBe(true);
    // The counter neither takes an invoice back nor gives money back.
    expect([has(document, "Take the invoice back"), has(document, "Give money back"), has(document, "Take something off")]).toEqual([false, false, false]);
  });
  it("freezes what was sent when nobody answers, and the second try makes no second invoice", async () => {
    const world = await open("invoice", { rest: "job-75" });
    const before = all(world, "invoices").length;
    const up = down("invoices", true);
    await press(control(document, "Make the invoice and mail it"));
    expect(at()).toEqual(["invoice", "job-75"]);
    up();
    // The page reads itself again meanwhile, and the held press outlives it.
    await act(async () => staff.set({ version: staff.get().version + 1 }));
    await settle();
    await press(control(page(), "Try again", "button.mo-go"));
    expect(all(world, "invoices")).toHaveLength(before + 1);
    expect(main()).toContain("SP-0213");
  });
  it("asks for a company's address before it bills one", async () => {
    await open("invoice", { rest: "job-75" });
    await press(control(document, "Business"));
    await type(field(document, "Street"), "");
    expect(main()).toContain("Still missing: the buyer's name, the company's address");
    await type(field(document, "Company"), "Example GmbH");
    expect((control(document, "Make the invoice and mail it") as HTMLButtonElement).disabled).toBe(true);
    await type(field(document, "Street"), "Lindenhof 37");
    expect((control(document, "Make the invoice and mail it") as HTMLButtonElement).disabled).toBe(false);
  });
  it("says that the shop's tax number is missing, and who can type it", async () => {
    await open("invoice", { rest: "job-75", prepare: (world) => Object.assign(all(world, "settings")[0]!, { tax_number: null, vat_id: null }) });
    expect(main()).toContain("The invoice has no tax number");
    await act(async () => staff.set({ port: { ...staff.get().port!, addOns: () => ["invoices"] } }));
    await settle();
    expect(main()).not.toContain("The invoice has no tax number");
    expect(main()).toContain("The shop's tax number is not in Settings");
    expect(main()).toContain("Whoever runs the shop can type it there.");
  });
  it("says what an e-invoice lacks before anything is saved, and a hint once", async () => {
    const world = await open("invoice", { rest: "job-75" });
    const before = all(world, "invoices").length;
    const say = (code: string, text: string) => ({ code, text: { "en-US": text } });
    let answer = { reasons: [say("customer-city", "The customer's town is missing.")], hints: [say("customer-order", "There is no order number.")] };
    await act(async () => staff.set({ port: { ...staff.get().port!, addOns: () => ["invoices"], check: async () => answer, original: async () => null } }));
    await settle();
    const scrolled = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    await press(control(document, "Make the invoice and mail it"));
    // Pressed at the foot of a phone's page: what stops it is brought into sight.
    expect(scrolled).toHaveBeenCalledWith(0, 0);
    scrolled.mockRestore();
    expect(main()).toContain("The e-invoice is not complete yet. Nothing was saved.");
    expect(main()).toContain("The customer's town is missing.");
    expect(main()).toContain("There is no order number.");
    // What it lacks stops it every time; a hint alone only until it was read.
    await press(control(document, "Make the invoice and mail it"));
    expect(all(world, "invoices")).toHaveLength(before);
    answer = { reasons: [], hints: answer.hints };
    await press(control(document, "Make the invoice and mail it"));
    expect(all(world, "invoices")).toHaveLength(before + 1);
  });
  it("opens the original of an invoice where there is one, else the app's own paper", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    await open("invoice", { rest: id, world });
    const [opened, printed] = [vi.fn(() => ({ opener: null })), vi.fn()];
    vi.stubGlobal("open", opened);
    vi.stubGlobal("print", printed);
    try {
      await press(control(page(), "Print"));
      expect([opened.mock.calls.length, printed.mock.calls.length]).toEqual([0, 1]);
      const url = "/api/v1/documents/d1/print";
      await act(async () => staff.set({ port: { ...staff.get().port!, addOns: () => ["invoices"], original: async () => url } }));
      await settle();
      await press(control(page(), "Print"));
      expect(opened.mock.calls).toEqual([[url, "_blank"]]);
      expect(printed.mock.calls.length).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("without a tax number it warns whoever makes it, and is made all the same", async () => {
    const none = (w: World) => void Object.assign(all(w, "settings")[0]!, { tax_number: null, vat_id: null });
    const world = await open("invoice", { rest: "job-75", prepare: none });
    expect(main()).toContain("The invoice has no tax number");
    expect(main()).toContain("tell whoever runs the shop");
    await press(control(page(), /^Make/));
    expect(all(world, "invoices").at(-1)).toMatchObject({ job_id: jobOf(world, "R-1033")["id"] });
    await open("invoice", { rest: "job-75", as: "katja", prepare: none });
    await press(control(page(), "Type it"));
    expect(at()).toEqual(["settings", "invoices"]);
    await open("invoice", { rest: "job-75" });
    expect(main()).not.toContain("The invoice has no tax number");
  });
  it("stands on paper with the number the shop had that day", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    Object.assign(all(world, "settings")[0]!, { vat_id: "DE111111111" });
    await open("invoice", { rest: id, world });
    expect(textOf(document.querySelector(".mo-print"))).toContain("DE999999999");
  });
  it("has nothing to bill twice", async () => {
    const world = sampleWorld();
    await billed(world);
    await open("invoice", { rest: "job-75", world });
    expect(main()).toContain("On invoice SP-0213 since");
    expect((control(document, /^Make/) as HTMLButtonElement).disabled).toBe(true);
  });
  it("is taken back by the manager with a reason, and shows it", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    await open("invoice", { as: "katja", rest: id, world });
    await press(control(document, "Take the invoice back"));
    expect((control(dialog(), "Take it back") as HTMLButtonElement).disabled).toBe(true);
    await type(dialog().querySelector("textarea, input"), "Wrong name");
    await press(control(dialog(), "Take it back"));
    expect(main()).toContain("This invoice was taken back.");
    expect(main()).toContain("“Wrong name” Its number stays used.");
    expect(has(page(), /^Take a payment/)).toBe(false);
  });
  it("with something paid on it, it says why it cannot be taken back", async () => {
    const world = sampleWorld();
    const id = await billed(world, "R-1033", 20);
    await open("invoice", { as: "katja", rest: id, world });
    expect(main()).toContain("€44.00 still open");
    expect(main()).toContain("It cannot be taken back while something is paid on it.");
    expect(has(document, "Take the invoice back")).toBe(false);
  });
});

describe("the payment's page", () => {
  it("begins with what is open, and saves it once", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    await open("payment", { rest: id, world });
    expect(field(document, "Amount").value).toBe("64.00");
    await twice(control(document, "Save the payment"));
    expect(all(world, "payments").filter((p) => String(p["invoice_id"]) === id)).toHaveLength(1);
    expect(at()).toEqual(["invoice", id]);
    expect(main()).toContain("Nothing is open on this invoice.");
  });
  it("in part it says what stays open, and more than is open cannot be saved", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    await open("payment", { rest: id, world });
    await type(field(document, "Amount"), "20");
    expect(main()).toContain("€44.00 stays open.");
    await type(field(document, "Amount"), "80");
    expect(main()).toContain("€16.00 more than is open.");
    expect((control(document, "Save the payment") as HTMLButtonElement).disabled).toBe(true);
    await press(control(document, "Take the amount down to €64.00"));
    expect(field(document, "Amount").value).toBe("64.00");
    for (const wrong of ["", "0", "abc", "-5"]) {
      await type(field(document, "Amount"), wrong);
      expect([wrong, (control(document, "Save the payment") as HTMLButtonElement).disabled]).toEqual([wrong, true]);
    }
  });
  it("a lost answer is tried again as the very same payment, whatever is read meanwhile", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    await open("payment", { rest: id, world });
    await type(field(document, "Amount"), "20");
    const up = down("payments", true);
    await press(control(document, "Save the payment"));
    expect((document.querySelector("fieldset") as HTMLFieldSetElement).disabled).toBe(true);
    // The page reads again and even that fails: the held payment stays.
    const port = staff.get().port!;
    const { row } = port;
    port.row = () => Promise.reject(new TypeError("Failed to fetch"));
    await act(async () => staff.set({ version: staff.get().version + 1 }));
    await settle();
    Object.assign(port, { row });
    up();
    await press(control(page(), "Try again", "button.mo-go"));
    expect(all(world, "payments").filter((p) => String(p["invoice_id"]) === id).map((p) => num(p["amount"]))).toEqual([20]);
    expect(main()).toContain("€44.00 still open");
  });
  it("does not take again what somebody else took meanwhile", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    await open("payment", { rest: id, world });
    await takePayment(portOf(world, "jonas"), id, { way: "card", amount: 60, reference: "", receipt: "", day: "2027-03-09" }, newPress());
    await press(control(document, "Save the payment"));
    expect(main()).toContain("Something was paid in the meantime. Nothing was saved.");
    expect(field(document, "Amount").value).toBe("4.00");
    expect(all(world, "payments").filter((p) => String(p["invoice_id"]) === id)).toHaveLength(1);
  });
  it("names the invoice a till receipt is on already", async () => {
    const world = sampleWorld();
    const old = all(world, "payments").find((p) => p["way"] === "till_receipt")!;
    const id = await billed(world);
    await open("payment", { rest: id, world });
    await press(control(document, "Till receipt"));
    expect(main()).toContain("Still missing: the receipt's number");
    await type(field(document, /^Number of the till receipt/), String(old["till_receipt_no"]));
    await press(control(document, "Save the payment"));
    const on = all(world, "invoices").find((i) => i["id"] === old["invoice_id"])!["number"];
    expect(main()).toContain(`${String(old["till_receipt_no"])} is on invoice ${String(on)} already.`);
    expect(at()[0]).toBe("payment");
  });
  it("offers a pay link only where a customer can really pay", async () => {
    const world = sampleWorld();
    const id = await billed(world);
    await open("payment", { as: "katja", rest: id, world, desk: false });
    await press(control(document, "Pay link"));
    expect(main()).toContain("Pay links are not possible here yet.");
    expect(has(document, "Send the pay link")).toBe(false);
    await clean();
    await open("payment", { as: "miriam", rest: id, world });
    await press(control(document, "Pay link"));
    expect(main()).toContain("The shop manager sends pay links.");
    await clean();
    await open("payment", { as: "katja", rest: id, world });
    await press(control(document, "Pay link"));
    await press(control(document, "Send the pay link"));
    expect(main()).toContain("Not paid yet.");
    // A link is not a payment.
    expect(all(world, "payments").filter((p) => String(p["invoice_id"]) === id)).toHaveLength(0);
  });
  it("gives back no more than was paid, once, with a credit note", async () => {
    const world = sampleWorld();
    const id = await billed(world, "R-1033", 64);
    const paid = String(all(world, "payments").at(-1)!["id"]);
    await open("payment", { as: "katja", rest: `${id}-back`, world });
    await type(field(document, /^Amount/), "65");
    await type(field(document, /^Reason/), "Light was loose");
    const go = () => document.querySelector<HTMLButtonElement>("button.mo-go")!;
    expect(go().disabled).toBe(true);
    await type(field(document, /^Amount/), "10");
    expect(go().disabled).toBe(false);
    await twice(go());
    expect(main()).toContain("€10.00 is written down as given back.");
    expect(all(world, "credits").filter((c) => String(c["invoice_id"]) === id)).toHaveLength(1);
    expect(num(all(world, "payments").find((p) => String(p["id"]) === paid)!["given_back"])).toBe(10);
  });
  it("tells the counter who gives money back, and offers nothing", async () => {
    const world = sampleWorld();
    const id = await billed(world, "R-1033", 64);
    await open("payment", { rest: `${id}-back`, world });
    expect(main()).toContain("The shop manager gives money back.");
    expect(document.querySelectorAll("main input")).toHaveLength(0);
  });
  it("without online payments it goes back by hand, and what was paid online waits for them", async () => {
    const world = sampleWorld();
    const id = await billed(world, "R-1033", 64);
    await open("payment", { as: "katja", rest: `${id}-back`, world, desk: false });
    await type(field(document, /^Amount/), "10");
    await type(field(document, /^Reason/), "Late");
    expect(main()).not.toContain("gets a mail");
    await twice(document.querySelector<HTMLButtonElement>("button.mo-go")!);
    expect(main()).toContain("€10.00 is written down as given back.");
    expect(num(all(world, "payments").find((p) => String(p["invoice_id"]) === id)!["refunded"])).toBe(10);
    await clean();
    const online = all(world, "payments").find((p) => p["way"] === "online")!;
    await open("payment", { as: "katja", rest: `${String(online["invoice_id"])}-back`, world, desk: false });
    expect(main()).toContain("online payments are switched off");
    expect(document.querySelectorAll("main input")).toHaveLength(0);
  });
});

describe("ready for pickup", () => {
  it("shows what is to bill, and where the unpaid ones are", async () => {
    const world = await open("ready");
    expect(main()).toContain("€64.00");
    const mine = [...page().querySelectorAll("li")].find((li) => textOf(li).includes("R-1033"))!;
    await press(control(mine, "Invoice"));
    expect(at()).toEqual(["invoice", `job-${String(jobOf(world, "R-1033")["id"])}`]);
    await clean();
    const id = await billed(world);
    await open("ready", { world });
    await press(control(page(), "Take a payment"));
    expect(at()).toEqual(["payment", id]);
  });
  it("finds an invoice by its number", async () => {
    const world = sampleWorld();
    const some = all(world, "invoices")[3]!;
    await open("ready", { world });
    vi.useFakeTimers();
    await act(async () => {
      const el = field(document, "Number or name of the buyer");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, String(some["number"]));
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    vi.useRealTimers();
    await settle();
    expect(main()).toContain(String(some["number"]));
  });
});

describe("not collected", () => {
  it("reminds once a day, from the list", async () => {
    const world = await open("notcollected");
    const before = all(world, "left_notices").length;
    await twice(control(document, "Remind about R-0934"));
    expect(all(world, "left_notices")).toHaveLength(before + 1);
    expect(has(document, "R-0934: reminded today")).toBe(true);
  });
  it("says that no reminders go by themselves, and offers the switch to whoever has it", async () => {
    const off = (w: World) => Object.assign(all(w, "settings")[0]!, { left_1_on: false, left_2_on: false, left_3_on: false });
    await open("notcollected", { prepare: off });
    expect(main()).toContain("Reminders do not go out by themselves.");
    expect(has(document, "Switch on in Set-up")).toBe(false);
    await clean();
    await open("notcollected", { as: "katja", prepare: off });
    expect(has(document, "Switch on in Set-up")).toBe(true);
  });
  it("offers no sale, no disposal and no step past what holds it", async () => {
    const world = sampleWorld();
    for (const no of ["R-0921", "R-0934"]) {
      await open("leftitem", { as: "katja", rest: String(leftOf(world, no)["id"]), world });
      expect(main()).toContain("The app sells and disposes of nothing.");
      expect(main()).toContain(no === "R-0921" ? "It belongs to a leasing company." : "It holds data.");
      for (const word of [/^sell/i, /^dispose/i, /^throw/i, /warn of a sale/i]) expect([no, String(word), has(document, word)]).toEqual([no, String(word), false]);
      await clean();
    }
  });
  it("writes a letter down only once somebody says that it was sent", async () => {
    window.print = () => undefined;
    const world = sampleWorld();
    const left = leftOf(world, "R-0934");
    left["has_data"] = false;
    await open("leftitem", { as: "katja", rest: String(left["id"]), world });
    const count = () => all(world, "left_notices").filter((n) => n["kind"] === "deadline").length;
    await press(control(document, "Print the letter"));
    expect(count()).toBe(0);
    await press(control(document, "Not sent"));
    expect(count()).toBe(0);
    await press(control(document, "Print the letter"));
    await twice(control(document, "Yes, sent today"));
    expect(count()).toBe(1);
    expect(main()).toContain("it ends on");
  });
  it("the counter reminds and notes, and closes nothing", async () => {
    const world = sampleWorld();
    const id = String(leftOf(world, "R-0934")["id"]);
    await open("leftitem", { rest: id, world });
    expect(main()).toContain("The shop manager writes this letter.");
    expect(has(document, "It ended another way")).toBe(false);
    await clean();
    await open("leftitem", { as: "katja", rest: id, world });
    await press(control(document, "It ended another way"));
    expect((control(dialog(), "Write it down") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("the load and the slots", () => {
  it("answers a request once", async () => {
    const world = await open("load");
    const asked = all(world, "drop_offs").filter((d) => d["state"] === "requested");
    await twice(control(document, /^Confirm Amira/));
    expect(asked.filter((d) => d["state"] === "booked")).toHaveLength(1);
    expect(main()).not.toContain("just now.");
  });
  it("says so when somebody else answered it", async () => {
    const world = await open("load");
    const greta = control(document, /^Decline Greta/);
    for (const d of all(world, "drop_offs").filter((x) => x["state"] === "requested")) d["state"] = "booked";
    await press(greta);
    await press(control(document, "Decline and send"));
    expect(textOf(document.body)).toContain("Somebody answered this just now.");
    expect(all(world, "drop_offs").filter((d) => d["state"] === "declined" && d["reason"] === "We are full")).toHaveLength(0);
  });
  it("keeps the place of whoever works with the keyboard when a pressed button is gone", async () => {
    await open("load");
    const greta = control(document, /^Decline Greta/);
    const row = greta.closest("li")!;
    await act(async () => greta.focus());
    await press(greta);
    await act(async () => new Promise<void>((done) => void setTimeout(done, 100)));
    expect(greta.isConnected).toBe(false);
    expect(document.activeElement).toBe(row);
  });
  it("needs a reason of its own for Other", async () => {
    await open("load");
    await press(control(document, /^Decline Greta/));
    await press(control(document, "Other"));
    expect((control(document, "Decline and send") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("the figures", () => {
  it("name their period, and hold back what a few jobs cannot say", async () => {
    await open("figures", { as: "katja" });
    expect(main()).toContain("March 2027");
    expect(main()).toContain("Too early for some figures");
    expect(main()).toContain("needs 10 jobs");
    expect(main()).toContain("Off.");
    expect(document.querySelector("main")!.textContent).not.toMatch(/NaN|undefined|null|Infinity/);
    await press(control(document, "The period before"));
    expect(main()).toContain("February 2027");
    expect(main()).not.toContain("Too early for some figures");
  });
  it("an empty period says so, and shows no row of zeros", async () => {
    await open("figures", { as: "katja", prepare: (w) => { for (const t of ["jobs", "drop_offs", "invoices", "invoice_lines", "payments", "credits", "estimates", "times", "left_items"]) w.rows.set(t, []); } });
    expect(main()).toContain("Nothing in this period yet.");
    expect(main()).not.toContain("€0");
  });
});

describe("who sees money", () => {
  const VIEWS: [StaffView, string?][] = [["ready"], ["invoice", "55"], ["invoice", "job-75"], ["payment", "55"], ["payment", "55-back"], ["notcollected"], ["leftitem", "2"], ["load"], ["figures"]];
  it("nobody at the bench, on any of these pages, with prices or without", async () => {
    for (const as of ["timo", "aylin", "henrik", "sofia"])
      for (const [view, rest] of VIEWS) {
        await open(view, { as, rest });
        expect([as, view, /[€]|EUR|SP-|CN-0/.exec(textOf(document.body))?.[0] ?? null]).toEqual([as, view, null]);
        await clean();
      }
  });
  it("the counter sees invoices and no figures", async () => {
    await open("figures");
    expect(main()).not.toContain("Billed and paid");
    expect(at()[0]).not.toBe("figures");
    await clean();
    await open("invoice", { rest: "55" });
    expect(main()).toContain("€");
  });
  it("every page opens in German too, without a gap", async () => {
    for (const [view, rest] of VIEWS) {
      await open(view, { as: "katja", rest, locale: "de-DE" });
      expect([view, /money\.[a-z]|\{[a-z]+\}|undefined|\bNaN\b/.exec(main())?.[0] ?? null]).toEqual([view, null]);
      expect(main().length).toBeGreaterThan(40);
      await clean();
    }
  });
});

describe("an invoice from before the shop changed its currency", () => {
  it("is shown, and paid, in the currency it was made in", async () => {
    const world = sampleWorld();
    const one = world.rows.get("invoices")!.find((r) => r["state"] === "sent" && num(r["balance"])! > 0)!;
    one["currency"] = "GBP";
    for (const view of ["invoice", "payment"] as const) {
      await open(view, { rest: String(one["id"]), world });
      expect(document.body.textContent, view).toContain("£");
      expect(document.body.textContent, view).not.toContain("€");
    }
  });
  it("is listed in it beside the others, at the handover too, and when the item comes back", async () => {
    const world = sampleWorld();
    const invoices = world.rows.get("invoices")!.filter((i) => i["state"] === "sent" && i["job_id"] !== null);
    const stateOf = (i: Row) => world.rows.get("jobs")!.find((j) => String(j["id"]) === String(i["job_id"]))!["state"];
    const unpaid = invoices.find((i) => num(i["balance"])! > 0 && stateOf(i) === "collected")!;
    const waits = invoices.find((i) => num(i["balance"]) === 0 && stateOf(i) === "ready")!;
    for (const one of [unpaid, waits]) one["currency"] = "GBP";
    const sum = (i: Row) => `£${num(i["total"])!.toFixed(2)}`;
    await open("ready", { world });
    expect(document.body.textContent).toContain(sum(unpaid));
    expect(document.body.textContent).toContain("€");
    await clean();
    await open("handover", { rest: String(waits["job_id"]), world });
    expect(document.body.textContent).toContain(sum(waits));
    await clean();
    await open("comeback", { rest: String(unpaid["job_id"]), world });
    expect(document.body.textContent).toContain(sum(unpaid));
  });
});

describe("what an e-invoice lacks", () => {
  const said = (code: string, about: string) => ({ code, about, text: { "en-US": code } });
  it("is put right on the customer, or in the add-on's settings", () => {
    expect(settingsLack([said("customer-city", "customer"), said("service", "invoice")], { tax_rate: 0 })).toBe(false);
    for (const one of [said("seller-tax", "settings"), said("tax-reason", "invoice"), said("tax-small", "invoice")]) expect(settingsLack([said("customer-city", "customer"), one], { tax_rate: 0 })).toBe(true);
    // A shop that charges VAT has one line without a rate: nothing in the settings helps it.
    expect(settingsLack([said("tax-reason", "invoice")], { tax_rate: 19 })).toBe(false);
  });
  it("sends nobody to the customer's details while a line has no rate", () => {
    const at19 = { tax_rate: 19 };
    for (const code of ["line-tax", "tax-reason"]) expect(mendOf([said(code, "invoice")], at19)).toBe("refused.heldBackRate");
    expect(mendOf([said("customer-city", "customer"), said("line-tax", "invoice")], at19)).toBe("refused.heldBackSub");
    expect(mendOf([said("seller-tax", "settings")], at19)).toBe("refused.heldBackSettings");
    expect(mendOf([said("service", "invoice")], at19)).toBeNull();
  });
});
