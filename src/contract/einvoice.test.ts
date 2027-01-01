/**
 * The shop's own invoices with the Invoices add-on beside them, on a real Adminium: a drawn paper while e-invoices are off,
 * and from the day they are on an original made as the invoice goes out. What is lacking is said before anything is saved.
 * And a shop that updates to it: what it billed before stays as it is.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import { newKey, refusalOf, saidIn, type StaffPort } from "../staff/port.ts";
import { doQuick, newQuick, readKinds } from "../staff/ports/counter.ts";
import { buyerOf, checkBill, moneyTill, newPress, readBilling, readIssued, takeBack, takeOff, tickedAtFirst, type Buyer } from "../staff/ports/money.ts";
import { ENGINES, missingAddOns, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { releasedApp } from "../testing/released.ts";
import { PORT_BASE, shopOn, why, type Row } from "../testing/shop.ts";

const n = (value: unknown) => Number(value ?? 0);
const skipped = why ?? missingAddOns("invoices");
/** Who sells, as the owner types it in the add-on's settings. */
const SELLER = {
  business_name: "Speiche & Platine", seller_street: "Musterstraße 12", seller_postcode: "04229", seller_city: "Leipzig", seller_country: "DE", vat_id: "DE999999999", tax_number: "231/123/45678",
  iban: "DE02120300000000202051", account_holder: "Speiche & Platine", contact_name: "Katja Vogt", contact_phone: "0341 0000 42", contact_email: "shop@example.com",
};
const FIRM: Buyer = { business: true, name: "Muster GmbH", street: "Lindenhof 37", zip: "04229", city: "Leipzig", country: "DE", taxId: "DE123456788", reference: "R-7", order: "PO-7" };

type Shop = ReturnType<typeof shopOn>;
/** What the tests of a shop do, whichever way it came to this version. */
function working(shop: Shop) {
  const port = async (who: "counter" | "manager"): Promise<StaffPort> => {
    const caller: Caller = shop.staff[who].caller;
    const load = async () => parseStaffConfig(ok(await caller.get("/apps/repairs/staff/surface-config.json")));
    return liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, caller.fetcher());
  };
  const line = (title: string, price: number, more: Row = {}) => ({ type: "work", title, quantity: 1, price, source: "package", ...more });
  /** A drop-off that is done, and what its invoice is asked for. */
  const work = async (counter: StaffPort, buyer: Buyer | null, lines: readonly Row[] = [line("Large service", 89)], who: Row | null = null) => {
    const taken = await shop.dropOff(who, [{ price_type: "list", children: { job_lines: lines as never } }]);
    await shop.set("jobs", taken.jobs[0]!["id"], { state: "ready", outcome: "repaired" }, shop.staff.bench.caller);
    const b = (await readBilling(counter, String(taken.jobs[0]!["id"])))!;
    const ticked = b.jobs.flatMap((j) => j.lines.filter((l) => tickedAtFirst(j).includes(l.id)).map((l) => l.line!));
    return { jobs: b.jobs.map((j) => j.job), lines: ticked, fees: new Map<string, number>(), feeTitle: "Check fee", drop: b.drop, person: b.person, buyer: buyer ?? buyerOf(b.person, false, "DE"), key: newKey() };
  };
  /** The e-invoice switched on from a day, as the owner does it, or its settings alone. */
  const settings = async (values: Row) => void ok(await shop.owner.put("/api/v1/add-ons/invoices/settings", { values }));
  const text = async (url: string) => {
    const reply = await shop.staff.counter.caller.fetcher()(`${shop.base}${url}`);
    expect(reply.status, url).toBe(200);
    return reply.text();
  };
  /** Somebody who can be written to: Adminium sends nothing to example.com. This goes no further than the test's own mail sink. */
  const mailed = (name: string) => shop.person(undefined, { name, email: `${name.toLowerCase().replaceAll(" ", ".")}@customers.local` });
  /** The mail to whom the work was for, with the papers on it. */
  const mail = async (what: { person: Row | null }, subject: RegExp) => {
    const to = String(what.person!["email"]).toLowerCase();
    return shop.until(async () => {
      const all = (await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[];
      return all.find((m) => JSON.stringify(m["to"]).toLowerCase().includes(to) && subject.test(String(m["subject"])));
    }, `the mail ${String(subject)} to ${to}`, 150_000, 1_500);
  };
  return { port, line, work, settings, text, mail, mailed };
}

describe.skipIf(skipped !== null)(`invoices as e-invoices${skipped === null ? "" : `, skipped: ${skipped}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, { timeout: 300_000 }, () => {
      describe("a shop that has the add-on", () => {
        const shop = shopOn(engine as Engine, "einv", PORT_BASE + 240 + i * 4, { addOns: ["invoices"] });
        const { port, line, work, settings, text, mail, mailed } = working(shop);
        let counter: StaffPort;
        let manager: StaffPort;
        const count = async () => (await shop.rows("invoices")).length;
        const originalOf = async (kind: "invoice" | "credit-note", table: string, id: unknown) => {
          const made = await counter.original(kind, table, String(id));
          expect(made, `${kind} of ${table} ${String(id)}`).not.toBeNull();
          return text(made!);
        };
        beforeAll(async () => {
          [counter, manager] = [await port("counter"), await port("manager")];
        }, 120_000);

        it("sends the invoice as a PDF that names the shop, before anybody typed a name in the add-on", async () => {
          const what = await work(counter, FIRM, undefined, await mailed("Pia Paper"));
          const made = await moneyTill.bill(counter, what);
          const got = await mail(what, new RegExp(String(made["number"])));
          expect(got["attachments"], JSON.stringify(got)).toHaveLength(1);
          expect(String(got["text"])).toContain("attached");
          const drawn = ok(await shop.staff.counter.caller.post<{ printUrl: string }>("/api/v1/apps/repairs/documents/render", { kind: "invoice", ref: "invoices", pk: { id: made["id"] } }));
          const page = await text(drawn.printUrl);
          const own = shop.at.settings;
          for (const part of [String(own["shop_name"]), String(own["street"])]) expect(page, part).toContain(part.replaceAll("&", "&amp;"));
          expect(page).not.toMatch(/>\s*Adminium\s*</);
          // And its credit note the same way.
          const note = await takeOff(manager, String(made["id"]), 20, "The bell was scratched", newPress());
          const told = await mail(what, new RegExp(String(note["number"])));
          expect(told["attachments"], JSON.stringify(told)).toHaveLength(1);
          expect(String(told["text"])).toContain("The credit note is attached.");
        });

        it("sends it at once and without a paper while the add-on is switched off for the shop", async () => {
          await shop.addOn("invoices", false);
          try {
            const off = await port("counter");
            expect(off.addOns()).not.toContain("invoices");
            const what = await work(off, FIRM, undefined, await mailed("Nora Nopaper"));
            const made = await moneyTill.bill(off, what);
            const got = await mail(what, new RegExp(String(made["number"])));
            expect([got["attachments"] ?? [], String(got["text"]).match(/attached|being prepared/i)]).toEqual([[], null]);
          } finally {
            await shop.addOn("invoices", true);
          }
        });

        it("draws no original while e-invoices are off, and asks for nothing", async () => {
          expect(counter.addOns()).toContain("invoices");
          const what = await work(counter, { ...FIRM, street: "", zip: "", city: "", taxId: "" });
          expect((await checkBill(counter, what)).reasons).toEqual([]);
          const made = await moneyTill.bill(counter, what);
          expect(await counter.original("invoice", "invoices", String(made["id"]))).toBeNull();
        });

        it("says what is lacking before anything is saved, and a save says it too and takes no number", async () => {
          await settings({ ...SELLER, einvoices_from: "2027-03-09" });
          // Up to 250 euros any paper will do: a business above that is owed an e-invoice.
          const lacking = await work(counter, { ...FIRM, street: "", zip: "", city: "" }, [line("New drive", 389)]);
          const before = await count();
          const said = await checkBill(counter, lacking);
          expect(said.reasons.length, JSON.stringify(said)).toBeGreaterThan(0);
          for (const locale of ["de-DE", "ar-EG", "zh-TW"]) expect(saidIn(said.reasons[0]!, locale)).not.toBe(saidIn(said.reasons[0]!, "en-US"));
          expect(await count()).toBe(before);
          const held = refusalOf(await moneyTill.bill(counter, lacking).then(() => null, (error: unknown) => error));
          expect([held?.code, held?.held.map((r) => r.code)]).toEqual(["DOCUMENT_HELD_BACK", said.reasons.map((r) => r.code)]);
          expect(await count()).toBe(before);
          // Complete, the same work is billed under the very next number.
          const last = (await shop.rows("invoices")).map((r) => n(r["number_seq"])).sort((a, b) => b - a)[0]!;
          const what = { ...lacking, buyer: FIRM, key: newKey() };
          expect((await checkBill(counter, what)).reasons).toEqual([]);
          expect(await count()).toBe(before);
          const made = await moneyTill.bill(counter, what);
          expect(n((await shop.row("invoices", made["id"]))["number_seq"])).toBe(last + 1);
        });

        it("makes the original as the invoice goes out, with its buyer, its reference and a price that needs four places", async () => {
          const what = { ...(await work(counter, FIRM, [line("Spokes", 10, { quantity: 3 }), line("Book", 12.99, { quantity: 7, tax_rate: 7 })])), notes: ["The rear light is broken. Please do not ride at night."] };
          expect((await checkBill(counter, what)).reasons).toEqual([]);
          const made = await moneyTill.bill(counter, what);
          const page = await originalOf("invoice", "invoices", made["id"]);
          for (const part of [String(made["number"]), "Muster GmbH", "Lindenhof 37", "04229", "PO-7", "Spokes", "The rear light is broken"]) expect(page, part).toContain(part);
        });

        it("bills a quick job for nobody in particular", async () => {
          await shop.make("packages", { key: "tyre", kind_id: shop.at.bike["id"], name: { "en-US": "Flat tyre", "de-DE": "Platter Reifen" }, price: 12, minutes: 15, warranty_months: 24, quick: true });
          const [pack] = (await readKinds(counter, "en-US")).flatMap((k) => k.packages);
          const job = await doQuick(counter, { pack: pack!, item: "Bike", price: 12, way: "till_receipt", receipt: "0401", person: null, settings: shop.at.settings }, newQuick());
          const [invoice] = (await shop.rows("invoices")).filter((r) => String(r["job_id"]) === String(job["id"]));
          expect([n(invoice!["total"]), n(invoice!["balance"])]).toEqual([12, 0]);
          await originalOf("invoice", "invoices", invoice!["id"]);
        });

        it("makes a credit note with the app's own sums, and one that cancels an invoice taken back", async () => {
          const what = await work(counter, FIRM, [line("Large service", 89), line("Book", 12.99, { tax_rate: 7 })]);
          const made = await moneyTill.bill(counter, what);
          const id = String(made["id"]);
          await originalOf("invoice", "invoices", id);
          const note = await takeOff(manager, id, 20, "The bell was scratched", newPress());
          const page = await originalOf("credit-note", "credits", note["id"]);
          for (const part of [String(note["number"]), String(made["number"]), "The bell was scratched"]) expect(page, part).toContain(part);
          // A part of it is taken back already: not the whole as well, whichever way it is asked for.
          expect(refusalOf(await manager.update("invoices", id, { state: "void", void_reason: "Wrong" }).then(() => null, (error: unknown) => error))?.status).toBe(409);
          expect((await shop.row("invoices", id))["state"]).toBe("sent");

          const wrong = await moneyTill.bill(counter, await work(counter, FIRM));
          await originalOf("invoice", "invoices", wrong["id"]);
          await takeBack(manager, String(wrong["id"]), "Wrong buyer");
          expect(await originalOf("credit-note", "invoices", wrong["id"])).toContain(String(wrong["number"]));
          // The invoice itself stays the paper that went out.
          expect(await originalOf("invoice", "invoices", wrong["id"])).toContain("Muster GmbH");
        });

        it("a shop without VAT bills as one that charges none", async () => {
          await shop.set("settings", shop.at.settings["id"], { tax_rate: 0 }, shop.staff.manager.caller);
          await settings({ small_business: true });
          try {
            const what = await work(counter, FIRM, [line("Large service", 89, { tax_rate: 0 })]);
            expect((await checkBill(counter, what)).reasons).toEqual([]);
            const made = await moneyTill.bill(counter, what);
            expect([n(made["tax"]), n(made["total"])]).toEqual([0, 89]);
            await originalOf("invoice", "invoices", made["id"]);
          } finally {
            await shop.set("settings", shop.at.settings["id"], { tax_rate: 19 }, shop.staff.manager.caller);
            await settings({ small_business: false });
          }
        });
      });

      describe("a shop that updates from 0.1.1", () => {
        const shop = shopOn(engine as Engine, "einvup", PORT_BASE + 256 + i * 4, { app: () => releasedApp("0.1.1") });
        const { port, work, settings, text } = working(shop);

        it("keeps what it billed before as it was, and makes originals of what it bills from the day on", async () => {
          const old = await port("counter");
          const before = async () => {
            // As 0.1.1 wrote it: a buyer in one line, and nothing of the parts.
            const what = await work(old, null);
            return ok(await shop.save(shop.staff.counter.caller, "invoices", { drop_off_id: what.drop!["id"], job_id: what.jobs[0]!["id"], person_id: what.person!["id"], buyer_name: "Muster GmbH", buyer_address: "Lindenhof 37, 04229 Leipzig", service_from: "2027-03-09", service_to: "2027-03-09", rate_1: 19 }, { invoice_lines: what.lines.map((l, at) => ({ kind: "line", job_line_id: l["id"], position: at + 1 })) }), 201).data;
          };
          const [first, second] = [await before(), await before()];
          const was = await shop.row("invoices", first["id"]);
          expect(await shop.update(["invoices"])).toMatchObject({ from: "0.1.1" });
          const now = await shop.row("invoices", first["id"]);
          for (const [column, value] of Object.entries(was)) if (column !== "updated_at") expect([column, now[column]]).toEqual([column, value]);

          await settings({ ...SELLER, einvoices_from: "2027-03-09" });
          const [counter, manager] = [await port("counter"), await port("manager")];
          expect(counter.addOns()).toContain("invoices");
          for (const one of [first, second]) expect(await counter.original("invoice", "invoices", String(one["id"]))).toBeNull();
          // Something taken off it, and one taken back: both still go. Those papers are of the day, and ordinary PDFs as their invoice is.
          const note = await takeOff(manager, String(first["id"]), 20, "The bell was scratched", newPress());
          expect(n((await readIssued(counter, String(first["id"])))!.invoice["balance"])).toBe(69);
          const paper = await counter.original("credit-note", "credits", String(note["id"]));
          expect(paper).not.toBeNull();
          expect(await text(paper!)).toContain("Lindenhof 37, 04229 Leipzig");
          await takeBack(manager, String(second["id"]), "Wrong buyer");
          expect((await shop.row("invoices", second["id"]))["state"]).toBe("void");
          expect(await counter.original("credit-note", "invoices", String(second["id"]))).not.toBeNull();

          const made = await moneyTill.bill(counter, await work(counter, FIRM));
          expect(await counter.original("invoice", "invoices", String(made["id"]))).not.toBeNull();
        });
      });
    });
  });
});
