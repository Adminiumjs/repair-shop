/**
 * A shop that updates from the version before this one, with its money in every state: an invoice paid in part, one with money
 * given back, one taken back, two on one drop-off, and mails that were written before and go out after. What was billed stays
 * as it was, and what this version works out anew stands on the old rows too.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import type { StaffPort } from "../staff/port.ts";
import { buyerOf, giveBack, moneyTill, newBack, newPress, readBilling, readIssued, takeBack, takeOff, takePayment, tickedAtFirst, type PayPlan } from "../staff/ports/money.ts";
import { ENGINES, missingAddOns, ok, type Engine } from "../testing/contract-harness.ts";
import { releasedApp } from "../testing/released.ts";
import { HOUR, PORT_BASE, shopOn, why, type Row } from "../testing/shop.ts";

const BEFORE = "0.1.2";
const HOME = "https://repairs.example.com";
const n = (value: unknown) => Number(value ?? 0);
const skipped = why ?? missingAddOns("invoices");

describe.skipIf(skipped !== null)(`a shop that updates from ${BEFORE}${skipped === null ? "" : `, skipped: ${skipped}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, { timeout: 300_000 }, () => {
      const shop = shopOn(engine as Engine, "upd", PORT_BASE + 272 + i * 4, { addOns: ["invoices"], app: () => releasedApp(BEFORE) });
      const port = async (who: "counter" | "manager"): Promise<StaffPort> => {
        const { caller } = shop.staff[who];
        const load = async () => parseStaffConfig(ok(await caller.get("/apps/repairs/staff/surface-config.json")));
        return liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, caller.fetcher());
      };
      const line = (title: string, price: number) => ({ type: "work", title, quantity: 1, price, source: "package" });
      const done = async (titles: readonly string[], who: Row | null = null) => {
        const taken = await shop.dropOff(who, titles.map((title) => ({ price_type: "list", children: { job_lines: [line(title, 89)] } })));
        for (const j of taken.jobs) await shop.set("jobs", j["id"], { state: "ready", outcome: "repaired" }, shop.staff.bench.caller);
        return taken;
      };
      const bill = async (by: StaffPort, job: unknown): Promise<string> => {
        const b = (await readBilling(by, String(job)))!;
        const j = b.jobs.find((x) => String(x.job["id"]) === String(job))!;
        const lines = j.lines.filter((l) => tickedAtFirst(j).includes(l.id)).map((l) => l.line!);
        return String((await moneyTill.bill(by, { jobs: [j.job], lines, fees: new Map(), feeTitle: "Check fee", drop: b.drop, person: b.person, buyer: buyerOf(b.person, false, "DE"), key: crypto.randomUUID() }))["id"]);
      };
      const pay = (amount: number, more: Partial<PayPlan>): PayPlan => ({ way: "till_receipt", amount, reference: "", receipt: "", day: "2027-03-09", ...more });
      const mailsTo = async (name: string): Promise<Row[]> => ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[]).filter((m) => JSON.stringify(m["to"]).toLowerCase().includes(`${name}.${engine}@`));
      const drawn = async (kind: string, table: string, id: string): Promise<string> => {
        const { caller } = shop.staff.counter;
        const { printUrl } = ok(await caller.post<{ printUrl: string }>("/api/v1/apps/repairs/documents/render", { kind, ref: table, pk: { id } }), 201);
        const page = await caller.fetcher()(`${shop.base}${printUrl}`);
        expect(page.status).toBe(200);
        return page.text();
      };

      const currencies = async (table: string, invoice: string) => (await shop.rows(table)).filter((r) => String(r["invoice_id"]) === invoice).map((r) => r["currency"]);

      const old = {} as Record<"part" | "back" | "gone" | "first" | "second" | "oneDay" | "moreDays" | "withPart" | "workOnly" | "euro", string>;
      const was = new Map<string, Row>();
      let pair: Row;
      let [counter, manager] = [] as unknown as [StaffPort, StaffPort];

      beforeAll(async () => {
        [counter, manager] = [await port("counter"), await port("manager")];
        old.part = await bill(counter, (await done(["Large service"])).jobs[0]!["id"]);
        await takePayment(counter, old.part, pay(20, { receipt: "0401" }), newPress());
        await takePayment(counter, old.part, pay(30, { way: "bank_transfer", reference: "Part one" }), newPress());
        await takePayment(counter, old.part, pay(5, { receipt: "0499" }), newPress());

        old.back = await bill(counter, (await done(["New chain"])).jobs[0]!["id"]);
        await takePayment(counter, old.back, pay(89, { way: "card" }), newPress());
        const [paid] = (await readIssued(manager, old.back))!.payments;
        await giveBack(manager, null, { invoiceId: old.back, payment: paid!, amount: 10, reason: "The light was loose", way: "card", receipt: "" }, newBack());

        old.gone = await bill(counter, (await done(["Flat tyre"])).jobs[0]!["id"]);
        await takeBack(manager, old.gone, "Wrong buyer");

        const two = await done(["Brakes", "Gears"]);
        pair = two.dropOff;
        old.first = await bill(counter, two.jobs[0]!["id"]);
        old.second = await bill(counter, two.jobs[1]!["id"]);
        await takeOff(manager, old.first, 9, "It took a day longer", newPress());

        // These two mails wait for the evening: written by the version before, sent by this one.
        await shop.set("settings", shop.at.settings["id"], { quiet_from: "08:00", quiet_to: "20:00" });
        const to = (name: string) => shop.person(undefined, { name, email: `${name}.${engine}@customers.local` });
        old.oneDay = await bill(counter, (await done(["Saddle"], await to("olga"))).jobs[0]!["id"]);
        const long = await done(["Wheel"], await to("mona"));
        const [work] = (await shop.rows("job_lines")).filter((l) => String(l["job_id"]) === String(long.jobs[0]!["id"]));
        old.moreDays = String(ok(await shop.save(shop.staff.counter.caller, "invoices", { drop_off_id: long.dropOff["id"], job_id: long.jobs[0]!["id"], person_id: long.person["id"], buyer_name: "Mona", service_from: "2027-03-05", service_to: "2027-03-09" }, { invoice_lines: [{ position: 1, kind: "line", job_line_id: work!["id"], tax_rate: 19 }] }), 201).data["id"]);

        // Two estimates that are out: one with a part in it, one of work alone.
        const asked = async (lines: Row[]) => String((await shop.estimate((await shop.dropOff()).jobs[0]!, lines)).estimate["id"]);
        old.withPart = await asked([{ type: "part", part_state: "new", title: "Brake disc", price: 36 }, { title: "Fit it", price: 20 }]);
        old.workOnly = await asked([{ title: "Clean the chain", price: 20 }]);

        // Billed in euros, and paid after the shop has changed its currency: the version before noted that payment in the new one.
        old.euro = await bill(counter, (await done(["Old light"])).jobs[0]!["id"]);
        ok(await shop.owner.patch(`/api/v1/connections/${shop.connection()}`, { currency: "USD" }));
        await takePayment(counter, old.euro, pay(50, { way: "card" }), newPress());
        ok(await shop.owner.patch(`/api/v1/connections/${shop.connection()}`, { currency: "EUR" }));
        expect(await currencies("payments", old.euro)).toEqual(["USD"]);
        // And its letters are the same, which that version took from whoever set them outside the app's own page.
        await shop.set("settings", shop.at.settings["id"], { credit_prefix: "SP-" });

        for (const table of ["invoices", "invoice_lines", "payments", "credits", "drop_offs"]) for (const r of await shop.rows(table)) was.set(`${table}/${String(r["id"])}`, r);
        expect(await shop.update()).toMatchObject({ from: BEFORE });
        [counter, manager] = [await port("counter"), await port("manager")];
      }, 600_000);

      it("keeps every invoice, line, payment and credit note as it was", async () => {
        for (const [key, before] of was) {
          const [table, id] = key.split("/") as [string, string];
          const now = await shop.row(table, id);
          for (const [column, value] of Object.entries(before)) if (column !== "updated_at" && !(table === "payments" && column === "currency")) expect([key, column, now[column]]).toEqual([key, column, value]);
        }
        const standing = async (id: string) => { const r = await shop.row("invoices", id); return [r["state"], n(r["total"]), n(r["paid"]), n(r["refunded"]), n(r["credited"]), n(r["balance"]), n(r["to_give_back"])]; };
        expect(await Promise.all([old.part, old.back, old.gone, old.first, old.second].map(standing))).toEqual([["sent", 89, 55, 0, 0, 34, 0], ["sent", 89, 89, 10, 10, 0, 0], ["void", 89, 0, 0, 0, 89, 0], ["sent", 89, 0, 0, 9, 80, 0], ["sent", 89, 0, 0, 0, 89, 0]]);
      });

      it("works out on the old rows what it has anew", async () => {
        const days = async (id: string) => { const r = await shop.row("invoices", id); return [r["one_day"], r["more_days"]].map((x) => (x === null ? null : n(x))); };
        expect([await days(old.part), await days(old.moreDays)]).toEqual([[1, null], [null, 1]]);
        const of = async (id: string) => (await shop.rows("payments")).filter((p) => String(p["invoice_id"]) === id).map((p) => p["way_printed"]);
        expect([await of(old.part), await of(old.back)]).toEqual([["0401", "bank_transfer", "0499"], ["card"]]);
        const drop = await shop.row("drop_offs", pair["id"]);
        expect([n(drop["billed"]), n(drop["credited"]), n(drop["credited_shown"])]).toEqual([178, 9, 9]);
        const plain = await shop.row("drop_offs", (await shop.row("invoices", old.part))["drop_off_id"]);
        expect(plain["credited_shown"]).toBeNull();
        expect([(await shop.row("estimates", old.withPart))["has_parts"], (await shop.row("estimates", old.workOnly))["has_parts"]].map((x) => (x === null ? null : n(x)))).toEqual([1, null]);
        expect(n((await shop.row("settings", shop.at.settings["id"]))["in_eu"])).toBe(1);
      });

      it("puts the invoice's currency on its old payments, lines and credit notes, also where a payment was noted in another", async () => {
        for (const id of [old.part, old.back, old.first, old.euro]) {
          for (const table of ["payments", "invoice_lines", "credits"]) for (const c of await currencies(table, id)) expect([table, id, c]).toEqual([table, id, "EUR"]);
        }
        expect([(await currencies("payments", old.euro)).length, (await currencies("credits", old.back)).length]).toEqual([1, 1]);
        const euro = await shop.row("invoices", old.euro);
        expect([euro["currency"], n(euro["paid"]), n(euro["balance"])]).toEqual(["EUR", 50, 39]);
        expect([(await shop.row("drop_offs", pair["id"]))["currency"], (await shop.row("jobs", euro["job_id"]))["currency"]]).toEqual(["EUR", "EUR"]);
      });

      it("knows that its invoices and credit notes begin alike, saves the rest all the same, and takes other letters once", async () => {
        const id = shop.at.settings["id"];
        const { caller } = shop.staff.manager;
        expect(n((await shop.row("settings", id))["letters_same"])).toBe(1);
        ok(await shop.change(caller, "settings", id, { invoice_due_days: 21 }));
        ok(await shop.change(caller, "settings", id, { credit_prefix: "CN-" }));
        expect(n((await shop.row("settings", id))["letters_same"])).toBe(0);
        expect((await shop.change(caller, "settings", id, { credit_prefix: "SP-" })).status).toBeGreaterThanOrEqual(400);
      });

      it("names the shop's own numbers on a PDF, as long as the add-on was told none", async () => {
        await shop.set("settings", shop.at.settings["id"], { tax_number: "231/555/0815", vat_id: "DE888888888" }, shop.staff.manager.caller);
        expect(await drawn("invoice", "invoices", await bill(counter, (await done(["Bell"])).jobs[0]!["id"]))).toContain("231/555/0815");
        ok(await shop.owner.put("/api/v1/add-ons/invoices/settings", { values: { tax_number: "999/000/1" } }));
        const page = await drawn("invoice", "invoices", await bill(counter, (await done(["Basket"])).jobs[0]!["id"]));
        expect([page.includes("999/000/1"), /231\/555|DE888/.test(page)]).toEqual([true, false]);
        ok(await shop.owner.put("/api/v1/add-ons/invoices/settings", { values: { tax_number: "" } }));
      });

      it("keeps the reason of the one that was taken back, whoever asks for another", async () => {
        const reply = await shop.change(shop.staff.manager.caller, "invoices", old.gone, { void_reason: "Something else" });
        expect([403, 404]).toContain(reply.status);
        expect((await shop.row("invoices", old.gone))["void_reason"]).toBe("Wrong buyer");
      });

      it("lists on the PDF what was paid, without what was set aside", async () => {
        const wrong = (await readIssued(manager, old.part))!.payments.find((p) => p["till_receipt_no"] === "0499")!;
        await manager.update("payments", String(wrong["id"]), { voided: true, void_reason: "Typed twice" });
        const page = await drawn("invoice", "invoices", old.part);
        for (const part of ["Payments so far", "Bank transfer", "0401", "20.00", "30.00", "39.00"]) expect(page, part).toContain(part);
        expect(page).not.toMatch(/0499|bank_transfer/);
        // Paid whole, with a part given back: what came, what went, and nothing owed.
        const back = await drawn("invoice", "invoices", old.back);
        for (const part of ["Payments so far", "89.00", "10.00", "The light was loose"]) expect(back, part).toContain(part);
        expect(await drawn("invoice", "invoices", old.gone)).not.toContain("Payments so far");
        expect(await drawn("invoice", "invoices", old.second)).not.toContain("Payments so far");
      });

      it("says on the customer's page what was taken off again, and only where something was", async () => {
        ok(await shop.owner.put("/api/v1/settings/email", { publicOrigin: HOME }));
        const now = await port("counter");
        const shown = async (drop: unknown, language: string) => {
          const token = (await now.status.link(String(drop), false)).link.split("#")[1]!;
          const res = await fetch(`${shop.base}/x/status/api/open`, { method: "POST", headers: { "content-type": "application/json", origin: HOME }, body: JSON.stringify({ token, language }) });
          expect(res.status).toBe(200);
          const page = (await res.json()) as { status: { show: { label: string; value: { value: string; kind: string } }[] } };
          return page.status.show.map((s) => [s.label, s.value.kind === "money" ? n(s.value.value) : s.value.value]);
        };
        expect(await shown(pair["id"], "en-US")).toEqual([["Drop-off", pair["number"]], ["Taken off afterwards", 9]]);
        expect((await shown(pair["id"], "de-DE"))[1]).toEqual(["Nachträglich abgezogen", 9]);
        const plain = (await shop.row("invoices", old.part))["drop_off_id"];
        expect(await shown(plain, "en-US")).toHaveLength(1);
      });

      it("sends a mail from before with the day of the work once, or from when to when", async () => {
        expect([await mailsTo("olga"), await mailsTo("mona")]).toEqual([[], []]);
        await shop.later(shop.now() + 10 * HOUR);
        const text = async (name: string, id: string) => {
          const number = String((await shop.row("invoices", id))["number"]);
          const mail = await shop.until(async () => (await mailsTo(name)).find((m) => String(m["subject"]).includes(number)), `the mail to ${name}`, 150_000, 1_500);
          return String(mail["text"]);
        };
        const workIn = (body: string) => body.split("\n").filter((l) => /Work done/.test(l)).join("|");
        const one = workIn(await text("olga", old.oneDay));
        const more = workIn(await text("mona", old.moreDays));
        expect([one.match(/2027/g)?.length, more.match(/2027/g)?.length, one.includes("–"), more.includes("–")], `${one} // ${more}`).toEqual([1, 2, false, true]);
      });

      it("writes a payment down in the invoice's currency after the shop has changed its own, and says so in the mail", async () => {
        ok(await shop.owner.patch(`/api/v1/connections/${shop.connection()}`, { currency: "USD" }));
        try {
          await takePayment(counter, old.oneDay, pay(40, { receipt: "0501" }), newPress());
          await takePayment(counter, old.oneDay, pay(49, { way: "bank_transfer", reference: "Rest" }), newPress());
          const v = (await readIssued(counter, old.oneDay))!;
          expect([v.invoice["currency"], n(v.invoice["paid"]), n(v.invoice["balance"]), v.payments.map((p) => p["currency"])]).toEqual(["EUR", 89, 0, ["EUR", "EUR"]]);
          const receipts = await shop.until(async () => { const got = (await mailsTo("olga")).filter((m) => /49\.00|40\.00/.test(String(m["text"]))); return got.length >= 2 ? got : undefined; }, "the receipts", 150_000, 1_500);
          for (const mail of receipts) expect(String(mail["text"])).toMatch(/€(40|49)\.00/);
          expect(await drawn("invoice", "invoices", old.oneDay)).toMatch(/€89\.00/);
          // What is billed from now on is in the new one.
          const id = await bill(counter, (await done(["Lamp"])).jobs[0]!["id"]);
          expect((await shop.row("invoices", id))["currency"]).toBe("USD");
        } finally {
          ok(await shop.owner.patch(`/api/v1/connections/${shop.connection()}`, { currency: "EUR" }));
        }
      });

      it("bills, pays and corrects as a new shop does", async () => {
        const id = await bill(counter, (await done(["Pedals"])).jobs[0]!["id"]);
        await takePayment(counter, id, pay(89, { receipt: "0500" }), newPress());
        const [paid] = (await readIssued(manager, id))!.payments;
        await giveBack(manager, null, { invoiceId: id, payment: paid!, amount: 9, reason: "A scratch", way: "card", receipt: "" }, newBack());
        const v = (await readIssued(counter, id))!;
        expect([n(v.invoice["paid"]), n(v.invoice["refunded"]), n(v.invoice["credited"]), n(v.invoice["balance"]), v.payments[0]!["way_printed"]]).toEqual([89, 9, 9, 0, "0500"]);
        const last = (await shop.rows("invoices")).map((r) => n(r["number_seq"])).sort((a, b) => a - b);
        expect(last).toEqual(last.map((_, at) => last[0]! + at));
      });
    });
  });
});
