/**
 * A shop that changes its currency in Adminium after it has billed: what was billed stays in the currency it was billed in, on
 * its payments, credit notes and lines, in the mails about it, on paper and on the customer's page. And the letters before the
 * numbers: invoices and credit notes never begin alike, whoever sets them, on whatever page.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import type { StaffPort } from "../staff/port.ts";
import { buyerOf, moneyTill, newPress, readBilling, readIssued, takeOff, takePayment, tickedAtFirst, type PayPlan } from "../staff/ports/money.ts";
import { ENGINES, missingAddOns, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { HOUR, PORT_BASE, shopOn, why, type Row } from "../testing/shop.ts";

const HOME = "https://repairs.example.com";
const n = (value: unknown) => Number(value ?? 0);
const skipped = why ?? missingAddOns("invoices");

describe.skipIf(skipped !== null)(`a shop that changes its currency${skipped === null ? "" : `, skipped: ${skipped}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, { timeout: 300_000 }, () => {
      const shop = shopOn(engine as Engine, "cur", PORT_BASE + 288 + i * 4, { addOns: ["invoices"] });
      const port = async (who: "counter" | "manager"): Promise<StaffPort> => {
        const { caller } = shop.staff[who];
        const load = async () => parseStaffConfig(ok(await caller.get("/apps/repairs/staff/surface-config.json")));
        return liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, caller.fetcher());
      };
      const taken = (titles: readonly string[], price: number, who: Row | null) => shop.dropOff(who, titles.map((title) => ({ price_type: "list", children: { job_lines: [{ type: "work", title, quantity: 1, price, source: "package" }] } })));
      const finish = (job: Row) => shop.set("jobs", job["id"], { state: "ready", outcome: "repaired" }, shop.staff.bench.caller);
      const done = async (titles: readonly string[], price = 89, who: Row | null = null) => {
        const all = await taken(titles, price, who);
        for (const j of all.jobs) await finish(j);
        return all;
      };
      const bill = async (job: unknown): Promise<string> => {
        const b = (await readBilling(counter, String(job)))!;
        const j = b.jobs.find((x) => String(x.job["id"]) === String(job))!;
        const lines = j.lines.filter((l) => tickedAtFirst(j).includes(l.id)).map((l) => l.line!);
        return String((await moneyTill.bill(counter, { jobs: [j.job], lines, fees: new Map(), feeTitle: "Check fee", drop: b.drop, person: b.person, buyer: buyerOf(b.person, false, "DE"), key: crypto.randomUUID() }))["id"]);
      };
      const pay = (amount: number): PayPlan => ({ way: "card", amount, reference: "", receipt: "", day: "2027-03-09" });
      const to = (name: string) => shop.person(undefined, { name, email: `${name}.${engine}@customers.local` });
      const mailsTo = async (name: string): Promise<string[]> => ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[]).filter((m) => JSON.stringify(m["to"]).toLowerCase().includes(`${name}.${engine}@`)).map((m) => `${String(m["subject"])}\n${String(m["text"])}`);
      const drawn = async (kind: string, table: string, id: string): Promise<string> => {
        const { caller } = shop.staff.counter;
        const { printUrl } = ok(await caller.post<{ printUrl: string }>("/api/v1/apps/repairs/documents/render", { kind, ref: table, pk: { id } }), 201);
        return (await caller.fetcher()(`${shop.base}${printUrl}`)).text();
      };
      const inMoney = async (currency: string, act: () => Promise<void>) => {
        ok(await shop.owner.patch(`/api/v1/connections/${shop.connection()}`, { currency }));
        try { await act(); } finally { ok(await shop.owner.patch(`/api/v1/connections/${shop.connection()}`, { currency: "EUR" })); }
      };
      const under = async (table: string, invoice: string) => (await shop.rows(table)).filter((r) => String(r["invoice_id"]) === invoice);
      let [counter, manager] = [] as unknown as [StaffPort, StaffPort];
      beforeAll(async () => { [counter, manager] = [await port("counter"), await port("manager")]; });

      for (const other of ["JPY", "KWD"]) {
        it(`keeps the cents of a euro invoice that is paid and lowered after a change to ${other}`, async () => {
          const id = await bill((await done(["Pedal"], 89.5)).jobs[0]!["id"]);
          await inMoney(other, async () => {
            await takePayment(counter, id, pay(40.55), newPress());
            const note = await takeOff(manager, id, 9.45, "A scratch", newPress());
            expect([n(note["amount"]), n(note["tax"]), n(note["net"])]).toEqual([9.45, 1.51, 7.94]);
            const { invoice, payments } = (await readIssued(manager, id))!;
            expect(["total", "tax", "paid", "credited", "balance"].map((c) => n(invoice[c]))).toEqual([89.5, 14.29, 40.55, 9.45, 39.5]);
            expect(payments.map((p) => n(p["amount"]))).toEqual([40.55]);
            for (const table of ["payments", "credits", "invoice_lines"]) expect((await under(table, id)).map((r) => r["currency"]), table).toEqual(["EUR"]);
            const paper = await drawn("credit-note", "credits", String(note["id"]));
            for (const sum of ["€9.45", "€7.94", "€1.51"]) expect(paper, sum).toContain(sum);
            expect(await drawn("invoice", "invoices", id)).toContain("€39.50");
          });
        });
      }

      it("names the invoice's currency in the mails that go out after the change, on every line", async () => {
        const nora = await bill((await done(["New chain"], 89, await to("nora"))).jobs[0]!["id"]);
        // From here on mails wait for the evening, and the currency changes before it.
        await shop.set("settings", shop.at.settings["id"], { quiet_from: "08:00", quiet_to: "20:00" });
        try {
          const late = await done(["Waiting wheel"], 89, await to("wanda"));
          const wanda = await bill(late.jobs[0]!["id"]);
          await inMoney("USD", async () => {
            await takePayment(counter, nora, pay(40), newPress());
            await takeOff(manager, nora, 9, "A scratch", newPress());
            await shop.later(shop.now() + 11 * HOUR);
            const has = (list: string[], sum: string) => list.some((m) => m.includes(sum));
            await shop.until(async () => { const [a, b] = [await mailsTo("nora"), await mailsTo("wanda")]; return has(a, "€9.00") && has(a, "€40.00") && b.some((m) => m.includes("Waiting wheel") && m.includes("€89.00")) ? true : undefined; }, "the mails", 200_000, 2_000);
            for (const mail of [...(await mailsTo("nora")), ...(await mailsTo("wanda"))]) expect(mail).not.toContain("$");
            expect((await shop.row("invoices", wanda))["currency"]).toBe("EUR");
          });
        } finally {
          await shop.set("settings", shop.at.settings["id"], { quiet_from: null, quiet_to: null });
        }
      });

      it("shows the customer what an item comes to, and what was taken off, in what it was billed in", async () => {
        const two = await done(["Brakes", "Gears"]);
        const id = await bill(two.jobs[0]!["id"]);
        await takeOff(manager, id, 9, "It took a day longer", newPress());
        ok(await shop.owner.put("/api/v1/settings/email", { publicOrigin: HOME }));
        await inMoney("USD", async () => {
          const fresh = await done(["Bell"]);
          const shown = async (drop: unknown) => {
            const token = (await (await port("counter")).status.link(String(drop), false)).link.split("#")[1]!;
            const res = await fetch(`${shop.base}/x/status/api/open`, { method: "POST", headers: { "content-type": "application/json", origin: HOME }, body: JSON.stringify({ token, language: "en-US" }) });
            expect(res.status).toBe(200);
            return JSON.stringify(await res.json());
          };
          const old = await shown(two.dropOff["id"]);
          expect([old.includes("EUR"), old.includes("USD")], old.slice(0, 1500)).toEqual([true, false]);
          const now = await shown(fresh.dropOff["id"]);
          expect([now.includes("EUR"), now.includes("USD")], now.slice(0, 1500)).toEqual([false, true]);
          expect((await shop.row("jobs", two.jobs[0]!["id"]))["currency"]).toBe("EUR");
          expect((await shop.row("jobs", fresh.jobs[0]!["id"]))["currency"]).toBeNull();
        });
      });

      it("writes a payment down in the invoice's currency, whatever somebody types", async () => {
        const id = await bill((await done(["Saddle"])).jobs[0]!["id"]);
        await shop.save(shop.staff.counter.caller, "payments", { invoice_id: id, amount: 40, way: "card", currency: "JPY", paid_at: new Date(shop.now()).toISOString() });
        for (const p of await under("payments", id)) expect(p["currency"]).toBe("EUR");
        expect((await shop.row("invoices", id))["currency"]).toBe("EUR");
      });

      it("never gives invoices and credit notes the same letters, whoever sets them", async () => {
        const id = shop.at.settings["id"];
        const tries: [string, Caller][] = [["the owner", shop.owner], ["the manager", shop.staff.manager.caller], ["who sets up", shop.staff.setup.caller]];
        for (const [who, caller] of tries) {
          for (const values of [{ credit_prefix: "SP-" }, { invoice_prefix: "CN-" }, { credit_prefix: null, invoice_prefix: null }, { credit_prefix: "SP-", letters_apart: "x" }]) expect((await shop.change(caller, "settings", id, values)).status, `${who} ${JSON.stringify(values)}`).toBeGreaterThanOrEqual(400);
        }
        const now = await shop.row("settings", id);
        expect([now["invoice_prefix"], now["credit_prefix"], n(now["letters_same"])]).toEqual(["SP-", "CN-", 0]);
        // Other letters, or none for one of the two, are fine.
        for (const credit_prefix of ["G-", null, "CN-"]) ok(await shop.change(shop.staff.manager.caller, "settings", id, { credit_prefix }));
      });
    });
  });
});
