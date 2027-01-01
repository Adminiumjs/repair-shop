/**
 * What money and the shelf do on a real Adminium, each as the person who does it, through the very calls the pages make: an
 * invoice, a payment, money that goes back, what nobody came for, the slots and the figures. What a second press, a lost
 * answer or somebody else's role gets is tried here.
 */
import { parseStaffConfig, SessionPortError } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { instantIn } from "../i18n/format.ts";
import { liveStaff } from "../staff/live.ts";
import { newKey, refusalOf, type StaffPort } from "../staff/port.ts";
import {
  bookSlot, buyerOf, closeCase, declineSlot, giveBack, moneyTill, newBack, newPress, openOf, payDesk, periodOf, readBilling, readFigures, readIssued, readLeft, readLoad, readReady, readShelf, referenceUsed, slotDay, standOf, stillTied, takeBack, takeOff, takePayment, tickedAtFirst, toGiveBack, undoPayment, writeNotice,
  type PayDesk, type PayPlan,
} from "../staff/ports/money.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { DAY, NOW, PORT_BASE, shopOn, why, ZONE, type Row, type StaffKey } from "../testing/shop.ts";

const n = (value: unknown) => Number(value ?? 0);
const status = async (work: Promise<unknown>): Promise<number | undefined> => work.then(() => 200, (error: unknown) => refusalOf(error)?.status);
const refused = async (work: Promise<unknown>) => expect([400, 403, 409, 422]).toContain(await status(work));

describe.skipIf(why !== null)(`money${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "money", PORT_BASE + 80 + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const ports = {} as Record<"counter" | "bench" | "priced" | "manager", StaffPort>;
      let settings: Row;
      let made = 0;
      /** Adminium's own payments, as this person's page asks them. */
      const deskOf = (who: "counter" | "manager"): PayDesk =>
        payDesk(
          async <T,>(path: string, body: unknown) => {
            const reply = await as(who).post<T>(path, body);
            if (reply.status >= 400) throw new SessionPortError(JSON.stringify(reply.body), reply.status, reply.code ?? "ERROR", reply.details);
            return reply.body;
          },
          async () => ({ connectionId: shop.connection(), table: shop.ids()["invoices"]! }), shop.now, () => ZONE,
        );
      const line = (title: string, price: number, more: Row = {}) => ({ type: "work", title, quantity: 1, price, source: "package", ...more });
      /** A drop-off whose jobs are done and stand on the shelf. */
      const ready = async (jobs: readonly Row[][] = [[line("Large service", 89)]]) => {
        const taken = await shop.dropOff(null, jobs.map((lines) => ({ price_type: "list", children: { job_lines: lines } })));
        for (const j of taken.jobs) await shop.set("jobs", j["id"], { state: "ready", outcome: "repaired" }, as("bench"));
        return { ...taken, id: String(taken.jobs[0]!["id"]) };
      };
      /** Billed the way the invoice's page does it: what it ticks at first, for the whole drop-off or one job of it. */
      const bill = async (jobId: string, { who = "counter", key = newKey(), whole = true }: { who?: "counter" | "manager"; key?: string; whole?: boolean } = {}) => {
        const b = (await readBilling(ports[who], jobId))!;
        const jobs = b.jobs.filter((j) => whole || String(j.job["id"]) === jobId);
        const lines = jobs.flatMap((j) => j.lines.filter((l) => tickedAtFirst(j).includes(l.id)).map((l) => l.line!));
        return moneyTill.bill(ports[who], { jobs: jobs.map((j) => j.job), lines, fees: new Map(), feeTitle: "Check fee", drop: b.drop, person: b.person, buyer: buyerOf(b.person), key });
      };
      const plan = (amount: number, over: Partial<PayPlan> = {}): PayPlan => ({ way: "till_receipt", amount, reference: "", receipt: `M-${String((made += 1))}`, day: "2027-03-09", ...over });
      const issued = async (id: unknown) => (await readIssued(ports.counter, String(id)))!;

      beforeAll(async () => {
        for (const who of ["counter", "bench", "priced", "manager"] as const) {
          const load = async () => parseStaffConfig(ok(await as(who).get("/apps/repairs/staff/surface-config.json")));
          ports[who] = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as(who).fetcher());
        }
        settings = (await ports.manager.rows("settings"))[0]!;
      }, 120_000);

      describe("an invoice", () => {
        it("bills a drop-off with Adminium's own sums, once, however often it is pressed", async () => {
          const { id, jobs, person } = await ready([[line("Large service", 89), line("Bell", 11.9)], [line("Flat tyre", 12)]]);
          const key = newKey();
          await Promise.allSettled([bill(id, { key }), bill(id, { key })]);
          const one = await bill(id, { key });
          const v = await issued(one["id"]);
          expect([n(v.invoice["net"]), n(v.invoice["tax"]), n(v.invoice["total"]), openOf(v.invoice), v.invoice["buyer_name"]]).toEqual([94.87, 18.03, 112.9, 112.9, person["name"]]);
          expect(v.lines.map((l) => [l["title"], n(l["gross"])])).toEqual([["Large service", 89], ["Bell", 11.9], ["Flat tyre", 12]]);
          expect((await shop.rows("invoices")).filter((r) => String(r["drop_off_id"]) === String(jobs[0]!["drop_off_id"]))).toHaveLength(1);
          // Another press has nothing left: each line stands on one invoice.
          const again = (await readBilling(ports.counter, id))!;
          expect(again.jobs.flatMap((j) => j.lines.map((l) => l.on?.number))).toEqual([v.invoice["number"], v.invoice["number"], v.invoice["number"]]);
          await refused(moneyTill.bill(ports.counter, { jobs: [again.job], lines: again.jobs[0]!.lines.map((l) => l.line!), fees: new Map(), feeTitle: "x", drop: again.drop, person: again.person, key: newKey() }));
        }, 120_000);
        it("is never changed once it is out, neither by the counter nor by the manager", async () => {
          const one = await bill((await ready()).id);
          const before = await issued(one["id"]);
          for (const who of ["counter", "manager"] as const) {
            await refused(ports[who].update("invoices", String(one["id"]), { buyer_name: "Somebody else" }));
            await refused(ports[who].update("invoice_lines", String(before.lines[0]!["id"]), { price: 1 }));
            await refused(ports[who].remove("invoices", String(one["id"])));
          }
          const after = await issued(one["id"]);
          expect([after.invoice["buyer_name"], n(after.invoice["total"]), after.lines.length]).toEqual([before.invoice["buyer_name"], 89, 1]);
        }, 120_000);
        /** Every way there is to touch the lines of an invoice, by everybody: each is refused, and its lines and its total stay as they are. */
        const closed = async (id: string) => {
          const lines = async () => (await shop.rows("invoice_lines")).filter((r) => String(r["invoice_id"]) === id);
          const [before, total] = [await lines(), n((await shop.row("invoices", id))["total"])];
          const [first] = before;
          const spare = (await shop.rows("job_lines")).find((r) => n(r["billed"]) === 0)!;
          const more = { invoice_id: id, title: "More", quantity: 1, price: 5 };
          const table = `/api/v1/data/${shop.connection()}/${encodeURIComponent(shop.ids()["invoice_lines"]!)}`;
          for (const [who, caller] of [["the owner", shop.owner], ...(["counter", "manager", "priced", "bench", "setup"] as const).map((w) => [w, as(w)] as const)] as const) {
            const tried: Record<string, number> = {
              add: (await shop.save(caller, "invoice_lines", more)).status,
              "add work": (await shop.save(caller, "invoice_lines", { invoice_id: id, job_line_id: spare["id"] })).status,
              change: (await shop.change(caller, "invoice_lines", first!["id"], { price: 1 })).status,
              "name other work": (await shop.change(caller, "invoice_lines", first!["id"], { job_line_id: spare["id"] })).status,
              remove: (await caller.delete(`${table}/${String(first!["id"])}`)).status,
              "change several": (await caller.post(`${table}/bulk`, { action: "update", ids: before.map((r) => r["id"]), values: { quantity: 9 } })).status,
              "remove several": (await caller.post(`${table}/bulk`, { action: "delete", ids: before.map((r) => r["id"]) })).status,
            };
            // The owner is stopped by the data's own rules, never by a missing right.
            for (const [what, said] of Object.entries(tried)) expect(who === "the owner" ? [409, 422] : [403, 404, 409, 422], `${who}: ${what}`).toContain(said);
            const several = await caller.post<{ results?: { ok: boolean }[] }>(`${table}/one-by-one`, { creates: [more, more] });
            expect(several.status === 200 ? several.body.results!.filter((r) => r.ok).length : 0, `${who}: add several`).toBe(0);
          }
          const added = await shop.owner.bringIn(shop.connection(), shop.ids()["invoice_lines"]!, `invoice_id,title,quantity,price\n${id},More,1,5\n${id},Still more,1,5\n`);
          const over = await shop.owner.bringIn(shop.connection(), shop.ids()["invoice_lines"]!, `id,price\n${String(first!["id"])},1\n`, { mode: "upsert", matchColumn: "id" });
          expect([added.inserted, added.updated, over.inserted, over.updated, added.statuses[0], over.statuses[0]]).toEqual([0, 0, 0, 0, 201, 201]);
          expect(await lines()).toEqual(before);
          expect(n((await shop.row("invoices", id))["total"])).toBe(total);
        };
        it("takes no line, no change and no removal once it is out, whoever asks and by whichever door", async () => {
          await ready();
          await closed(String((await bill((await ready([[line("Large service", 89), line("Bell", 11.9)]])).id))["id"]));
        }, 240_000);
        it("nor when it is paid, corrected or void", async () => {
          await ready();
          const paid = String((await bill((await ready()).id))["id"]);
          await takePayment(ports.counter, paid, plan(89), { key: newKey(), tried: false });
          await closed(paid);
          const corrected = await bill((await ready()).id);
          await shop.make("credits", { invoice_id: corrected["id"], amount: 9, reason: "A scratch" }, undefined, as("manager"));
          await closed(String(corrected["id"]));
          const gone = await bill((await ready()).id);
          await shop.set("invoices", gone["id"], { state: "void", void_reason: "Wrong buyer" }, as("manager"));
          await closed(String(gone["id"]));
          // All a void one does is let go of its work; there is no way back from that either.
          const [held] = (await issued(gone["id"])).lines;
          const letGo = ok(await shop.change(as("manager"), "invoice_lines", held!["id"], { job_line_id: null })) as { data: Row; undoToken?: unknown };
          expect([letGo.data["job_line_id"], letGo.data["title"], n(letGo.data["gross"]), letGo.undoToken ?? null]).toEqual([null, "Large service", 89, null]);
        }, 480_000);
        it("the same doors stand open elsewhere, so it is the invoice that closes them", async () => {
          const table = `/api/v1/data/${shop.connection()}/${encodeURIComponent(shop.ids()["closures"]!)}`;
          const day = (reason: string) => ({ reason, from_on: "2027-08-02", to_on: "2027-08-03" });
          const mine = async () => (await shop.rows("closures")).filter((r) => String(r["from_on"]).startsWith("2027-08-")).sort((a, b) => Number(a["id"]) - Number(b["id"]));
          expect(ok(await shop.owner.post<{ results: { ok: boolean }[] }>(`${table}/one-by-one`, { creates: [day("One"), day("Two")] })).results.map((r) => r.ok)).toEqual([true, true]);
          const ids = (await mine()).map((r) => r["id"]);
          ok(await shop.owner.post(`${table}/bulk`, { action: "update", ids, values: { active: false } }));
          expect((await shop.owner.bringIn(shop.connection(), shop.ids()["closures"]!, "reason,from_on,to_on\nBrought in,2027-08-04,2027-08-05\n")).inserted).toBe(1);
          expect((await shop.owner.bringIn(shop.connection(), shop.ids()["closures"]!, `id,reason\n${String(ids[0])},Changed\n`, { mode: "upsert", matchColumn: "id" })).updated).toBe(1);
          ok(await shop.owner.post(`${table}/bulk`, { action: "delete", ids: [ids[1]] }));
          expect((await mine()).map((r) => [r["reason"], r["active"] === true || r["active"] === 1])).toEqual([["Changed", false], ["Brought in", true]]);
        }, 120_000);
        it("goes out with its lines or not at all", async () => {
          const numbers = async () => (await shop.rows("invoices")).length;
          const before = await numbers();
          for (const caller of [as("counter"), shop.owner]) expect(await shop.save(caller, "invoices", { buyer_name: "Nobody" }).then((r) => [r.status, r.code])).toEqual([409, "BALANCE_EXCEEDED"]);
          expect(await numbers()).toBe(before);
          const made = ok(await shop.save(as("counter"), "invoices", { buyer_name: "Anna Vogt" }, { invoice_lines: [{ title: "Tube", quantity: 2, price: 8, tax_rate: 19 }, { title: "Bell", quantity: 1, price: 12, tax_rate: 19 }] }), 201).data;
          expect([n(made["total"]), n(made["lines_count"])]).toEqual([28, 2]);
        }, 60_000);
        it("carries the shop's tax and VAT number as they stood that day, and goes out without either", async () => {
          const made = () => shop.make("invoices", { buyer_name: "Hanna Vogt" }, { invoice_lines: [{ title: "Chain", quantity: 1, price: 42, tax_rate: 19, with_tax: true }] }, as("counter"));
          const numbers = async (id: unknown) => { const row = await shop.row("invoices", id); return [row["tax_number"] ?? null, row["vat_id"] ?? null]; };
          const bare = await made();
          await shop.set("settings", shop.at.settings["id"], { tax_number: "231/123/45678", vat_id: "DE999999999" }, as("manager"));
          const named = await made();
          await shop.set("settings", shop.at.settings["id"], { tax_number: null, vat_id: "DE999999998" }, as("manager"));
          expect([await numbers(bare["id"]), await numbers(named["id"])]).toEqual([[null, null], ["231/123/45678", "DE999999999"]]);
          expect((await shop.change(as("manager"), "invoices", named["id"], { vat_id: "DE999999998" })).status).toBeGreaterThanOrEqual(400);
        });
        it("is taken back by the manager alone, keeps its number, and its work is billed again under the next one", async () => {
          const { id } = await ready();
          const one = await bill(id);
          expect(await status(takeBack(ports.counter, String(one["id"]), "Wrong buyer"))).toBe(403);
          await takeBack(ports.manager, String(one["id"]), "Wrong buyer");
          const v = await issued(one["id"]);
          expect([v.invoice["state"], v.invoice["number"], v.invoice["void_reason"], openOf(v.invoice), stillTied(v)]).toEqual(["void", one["number"], "Wrong buyer", 0, false]);
          // Once, with its reason: another is not written over it.
          expect(await status(ports.manager.update("invoices", String(one["id"]), { void_reason: "Something else" }))).toBeGreaterThanOrEqual(400);
          expect((await issued(one["id"])).invoice["void_reason"]).toBe("Wrong buyer");
          const two = await bill(id);
          expect(two["number"]).not.toBe(one["number"]);
          await refused(takePayment(ports.counter, String(one["id"]), plan(1), { key: newKey(), tried: true }));
          // Whatever was refused meanwhile, no number is missing.
          const seq = (await shop.rows("invoices")).map((r) => n(r["number_seq"])).sort((a, b) => a - b);
          expect(seq).toEqual(seq.map((_, at) => seq[0]! + at));
        }, 120_000);
      });

      describe("a payment", () => {
        it("counts once: two presses together, a lost answer, and one more", async () => {
          const one = await bill((await ready()).id);
          const id = String(one["id"]);
          const what = plan(40);
          const press = { key: newKey(), tried: true };
          await Promise.allSettled([takePayment(ports.counter, id, what, press), takePayment(ports.counter, id, what, press)]);
          await takePayment(ports.counter, id, what, press);
          const v = await issued(id);
          expect([v.payments.length, openOf(v.invoice)]).toEqual([1, 49]);
        }, 120_000);
        it("comes in parts, and not more of it than is open", async () => {
          const id = String((await bill((await ready()).id))["id"]);
          await takePayment(ports.counter, id, plan(20, { way: "bank_transfer", reference: `RE ${engine} 1`, receipt: "" }), newPress());
          expect(await takePayment(ports.manager, id, plan(89), newPress())).toEqual({ open: 69 });
          await takePayment(ports.manager, id, plan(69, { way: "card", receipt: "" }), newPress());
          const v = await issued(id);
          expect([v.payments.length, openOf(v.invoice), n(v.invoice["pay_state"])]).toEqual([2, 0, 2]);
          expect(await referenceUsed(ports.counter, `RE ${engine} 1`)).toBe(v.invoice["number"]);
        }, 120_000);
        it("takes a till receipt and a reference once", async () => {
          const [a, b] = [String((await bill((await ready()).id))["id"]), String((await bill((await ready()).id))["id"])];
          await takePayment(ports.counter, a, plan(10, { receipt: "TWICE" }), newPress());
          await refused(takePayment(ports.counter, b, plan(10, { receipt: "TWICE" }), newPress()));
          await takePayment(ports.counter, a, plan(10, { way: "bank_transfer", reference: "TWICE", receipt: "" }), newPress());
          await refused(takePayment(ports.counter, b, plan(10, { way: "bank_transfer", reference: "TWICE", receipt: "" }), newPress()));
          expect((await issued(b)).payments).toHaveLength(0);
        }, 120_000);
        it("written down by mistake is set aside by the manager, and an online one is nobody's to write", async () => {
          const id = String((await bill((await ready()).id))["id"]);
          await takePayment(ports.counter, id, plan(89), newPress());
          const [p] = (await issued(id)).payments;
          expect(await status(undoPayment(ports.counter, p!, "Typed twice"))).toBe(403);
          await undoPayment(ports.manager, p!, "Typed twice");
          const v = await issued(id);
          expect([openOf(v.invoice), v.payments[0]!["void_reason"]]).toEqual([89, "Typed twice"]);
          await refused(ports.counter.save("payments", { invoice_id: id, amount: 5, way: "online", paid_at: new Date(shop.now()).toISOString() }));
        }, 120_000);
      });

      describe("money that goes back", () => {
        it("without online payments what went back by hand is written on the payment, once, by the manager", async () => {
          const id = String((await bill((await ready()).id))["id"]);
          await takePayment(ports.counter, id, plan(89, { way: "card", receipt: "" }), newPress());
          expect(await deskOf("manager").look(id)).toEqual({ on: false, reachable: false, paying: false, back: [] });
          const [payment] = (await issued(id)).payments;
          const what = { invoiceId: id, payment: payment!, amount: 10, reason: "Light was loose", way: "card" as const, receipt: "" };
          expect(await status(giveBack(ports.counter, null, what, newBack()))).toBe(403);
          await refused(ports.counter.update("payments", String(payment!["id"]), { refunded: 5 }));
          const press = newBack();
          const lost: StaffPort = { ...ports.manager, update: async (...all) => { await ports.manager.update(...all); throw new TypeError("Failed to fetch"); } };
          await expect(giveBack(lost, null, what, press)).rejects.toThrow("Failed to fetch");
          expect(await giveBack(ports.manager, null, what, press)).toBe("done");
          const v = await issued(id);
          expect([v.credits.length, n(v.payments[0]!["given_back"]), openOf(v.invoice), toGiveBack(v.invoice), n(v.invoice["total"])]).toEqual([1, 10, 0, 0, 89]);
          // Somebody else, whose page still shows nothing given back.
          await refused(giveBack(ports.manager, null, what, newBack()));
          expect(n((await issued(id)).payments[0]!["given_back"])).toBe(10);
        }, 120_000);
        it("gets a credit note of its own, then the money, and nothing twice", async () => {
          ok(await shop.owner.post("/api/v1/payments/apps/switch", { connectionId: shop.connection(), appKey: "repairs", enabled: true }));
          const id = String((await bill((await ready()).id))["id"]);
          await takePayment(ports.counter, id, plan(89, { way: "card", receipt: "" }), newPress());
          const [payment] = (await issued(id)).payments;
          const what = { invoiceId: id, payment: payment!, amount: 10, reason: "Light was loose", way: "card" as const, receipt: "" };
          expect(await status(giveBack(ports.counter, deskOf("counter"), what, newBack()))).toBe(403);
          expect((await issued(id)).credits).toHaveLength(0);
          // The answer to the credit note is lost, then the one to the money: each step is there once.
          const press = newBack();
          const lost = (port: StaffPort): StaffPort => ({ ...port, save: async (table, values, more) => { await port.save(table, values, more); throw new TypeError("Failed to fetch"); } });
          await expect(giveBack(lost(ports.manager), deskOf("manager"), what, press)).rejects.toThrow("Failed to fetch");
          expect(toGiveBack((await issued(id)).invoice)).toBe(10);
          const desk = deskOf("manager");
          await expect(giveBack(ports.manager, { ...desk, back: async (w) => { await desk.back(w); throw new TypeError("Failed to fetch"); } }, what, press)).rejects.toThrow("Failed to fetch");
          expect(await giveBack(ports.manager, desk, what, press)).toBe("done");
          const v = await issued(id);
          expect([v.credits.length, n(v.credits[0]!["amount"]), n(v.payments[0]!["given_back"]), openOf(v.invoice), toGiveBack(v.invoice), n(v.invoice["total"])]).toEqual([1, 10, 10, 0, 0, 89]);
          expect(v.credits[0]!["number"]).toEqual(expect.stringMatching(/\d/));
          expect(v.events).toHaveLength(1);
        }, 120_000);
        it("taking something off an open invoice leaves less open, and the invoice as it was", async () => {
          const id = String((await bill((await ready()).id))["id"]);
          expect(await status(takeOff(ports.counter, id, 9, "Late", newPress()))).toBe(403);
          const press = newPress();
          await takeOff(ports.manager, id, 9, "Late", press);
          await takeOff(ports.manager, id, 9, "Late", press);
          const v = await issued(id);
          expect([v.credits.length, n(v.invoice["total"]), openOf(v.invoice)]).toEqual([1, 89, 80]);
        }, 120_000);
        it("a shop without a payment provider is told that no customer can pay with a link", async () => {
          const id = String((await bill((await ready()).id))["id"]);
          const now = await deskOf("manager").look(id);
          expect([now.on, now.reachable, now.paying, now.back]).toEqual([true, false, false, []]);
        }, 120_000);
      });

      describe("ready, and not collected", () => {
        it("the list says what is to bill, and what is open once it is billed", async () => {
          const { id, dropOff } = await ready();
          const find = async () => (await readReady(ports.counter)).ready.find((r) => r.key === String(dropOff["id"]))!;
          expect([(await find()).toBill, (await find()).invoice]).toEqual([89, null]);
          const one = await bill(id);
          await takePayment(ports.counter, String(one["id"]), plan(9), newPress());
          const now = await find();
          expect([now.toBill, now.open, String(now.invoice?.["id"])]).toEqual([0, 80, String(one["id"])]);
        }, 120_000);
        it("the counter reminds, the manager sets a deadline and says how it ended; nothing ends by itself", async () => {
          const { id } = await ready();
          const left = await ports.counter.save("left_items", { job_id: id, shelf: "A4" });
          const leftId = String(left["id"]);
          expect((await readShelf(ports.counter, settings)).cases.map((c) => String(c.left["id"]))).toContain(leftId);
          const mail = { kind: "reminder", way: "mail", body: "Please collect your bike.", owed: 89 } as const;
          const first = await writeNotice(ports.counter, leftId, mail);
          expect(String((await writeNotice(ports.counter, leftId, mail))["id"])).toBe(String(first["id"]));
          const letter = { kind: "deadline", way: "letter", body: "By 30 March.", owed: 89 } as const;
          await refused(writeNotice(ports.counter, leftId, letter));
          await writeNotice(ports.manager, leftId, letter);
          const c = (await readLeft(ports.manager, settings, leftId))!;
          expect([c.notices.map((x) => x.kind).sort(), c.owed, standOf(c, settings), c.job["state"]]).toEqual([["deadline", "reminder"], 89, "own", "ready"]);
          await refused(closeCase(ports.counter, c, "disposed_agreed", "Agreed"));
          // Not left behind before somebody has written how it ended.
          await refused(ports.manager.update("jobs", id, { state: "left_behind" }));
          await closeCase(ports.manager, c, "disposed_agreed", "Agreed on the phone");
          const over = (await readLeft(ports.manager, settings, leftId))!;
          expect([over.job["state"], standOf(over, settings), over.left["closed_how"]]).toEqual(["left_behind", "settled", "disposed_agreed"]);
        }, 120_000);
      });

      describe("the load and the slots", () => {
        const ask = (day: string) => shop.make("drop_offs", { source: "online", new_name: "Amira Asked", new_email: "amira.asked@example.com", kind_id: shop.at.bike["id"], item_words: "City bike", fault_words: "Light is out", slot_at: instantIn(day, "09:00", ZONE) });
        it("a request gets one answer, whoever is quicker", async () => {
          const [a, b, c] = [await ask("2027-03-11"), await ask("2027-03-11"), await ask("2027-03-12")];
          const find = async (row: Row) => (await ports.counter.row("drop_offs", String(row["id"])))!;
          expect((await find(a!))["state"]).toBe("requested");
          const seen = await find(a!);
          await bookSlot(ports.counter, seen, null);
          await refused(bookSlot(ports.manager, seen, null));
          await bookSlot(ports.counter, await find(b!), "2027-03-16");
          expect([(await find(b!))["state"], slotDay(await find(b!), ZONE)]).toEqual(["booked", "2027-03-16"]);
          const third = await find(c!);
          await declineSlot(ports.counter, third, "We are full");
          await refused(declineSlot(ports.manager, third, "Something else"));
          expect([(await find(c!))["state"], (await find(c!))["reason"]]).toEqual(["declined", "We are full"]);
          expect(await status(bookSlot(ports.bench, await find(b!), "2027-03-17"))).toBe(403);
        }, 120_000);
        it("no day gets more than it has slots", async () => {
          const rows: Row[] = [];
          for (let at = 0; at < 7; at += 1) rows.push(await ask("2027-03-18"));
          const seen = await Promise.all(rows.map(async (r) => (await ports.counter.row("drop_offs", String(r["id"])))!));
          const said: (number | undefined)[] = [];
          for (const row of seen) said.push(await status(bookSlot(ports.counter, row, null)));
          expect(said.filter((x) => x === 200)).toHaveLength(6);
          const load = await readLoad(ports.counter, settings);
          expect(load.days.find((d) => d.day === "2027-03-18")!.booked).toHaveLength(6);
          expect(load.free).not.toContain("2027-03-18");
        }, 180_000);
        it("counts the planned time of the day a job is promised for", async () => {
          const { jobs } = await shop.dropOff();
          await shop.set("jobs", jobs[0]!["id"], { promised_at: new Date(NOW + 3 * DAY).toISOString(), planned_minutes: 95 }, as("counter"));
          const load = await readLoad(ports.counter, settings);
          const bikes = load.days.find((d) => d.day === "2027-03-12")!.kinds.find((k) => String(k.kind["id"]) === String(shop.at.bike["id"]))!;
          expect([bikes.minutes, bikes.jobs, bikes.usual]).toEqual([95, 1, null]);
        }, 120_000);
      });

      describe("the figures", () => {
        it("say what the invoices of the period say, to the cent", async () => {
          const month = periodOf("month", "2027-03-09");
          const f = await readFigures(ports.manager, settings, month);
          const cents = (v: unknown) => Math.round(n(v) * 100);
          const mine = (await shop.rows("invoices")).filter((r) => r["state"] !== "void");
          expect(cents(f.billed)).toBe(mine.reduce((sum, r) => sum + cents(r["total"]) - cents(r["credited"]), 0));
          expect(cents(f.paid) + cents(f.open) - cents(f.toGive)).toBe(cents(f.billed));
          expect(cents(f.kinds.reduce((sum, k) => sum + k.billed, 0) + f.restBilled)).toBe(cents(f.billed));
          expect(f.people).toBeNull();
          const before = await readFigures(ports.manager, settings, periodOf("month", "2027-02-09"));
          expect([before.billed, before.finished, before.days]).toEqual([0, 0, null]);
        }, 120_000);
      });

      describe("who sees money", () => {
        const TABLES = ["invoices", "invoice_lines", "payments", "credits", "money_events"] as const;
        it("nobody at the bench: not on the pages, not by asking, not in a file", async () => {
          const id = String((await bill((await ready([[line("Large service", 4711)]])).id))["id"]);
          for (const who of ["bench", "priced"] as const) {
            for (const table of TABLES) {
              expect(await status(ports[who].rows(table)), `${who} ${table}`).toBe(403);
              const asked = await as(who).post("/api/v1/exports", { connectionId: shop.connection(), source: { kind: "table", table: shop.ids()[table] }, format: "csv" });
              expect([401, 403], `${who} ${table} in a file`).toContain(asked.status);
            }
            await refused(ports[who].save("payments", { invoice_id: id, amount: 1, way: "card", paid_at: new Date(shop.now()).toISOString() }));
            await refused(ports[who].save("invoices", { buyer_name: "x" }, { children: { invoice_lines: [{ title: "x", quantity: 1, price: 1 }] } }));
          }
          for (const path of [`/api/v1/payments/panel`, `/api/v1/payments/links/current`]) {
            const body = path.endsWith("panel") ? { connectionId: shop.connection(), table: shop.ids()["invoices"], recordId: id } : { kind: "profile", connectionId: shop.connection(), tableName: shop.ids()["invoices"], rowKey: id };
            const reply = await as("bench").post(path, body);
            if (reply.status === 200) expect((reply.body as { data: unknown }).data, path).toBeNull();
            expect(JSON.stringify(reply.body), path).not.toContain("4711");
          }
          expect(JSON.stringify((await as("bench").get("/api/v1/search?q=4711")).body)).not.toMatch(/4711\.|:4711/);
        }, 120_000);
      });
    });
  });
});
