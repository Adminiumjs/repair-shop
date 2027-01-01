/**
 * What the shop rests on, tried on a real Adminium as the people who do it: who reaches what, what a yes sets going, what
 * can't be done twice, and what is left when a customer asks to be forgotten.
 */
import { describe, expect, it } from "vitest";

import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const keysOf = (row: Row | undefined) => Object.keys(row ?? {});
const n = (value: unknown) => Number(value ?? 0);

describe.skipIf(why !== null)(`the base${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "base", PORT_BASE + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const job = (id: unknown) => shop.row("jobs", id);
      const stateOf = async (id: unknown) => (await job(id))["state"];

      describe("who reaches what", () => {
        it("the bench without prices reads every job, no price and no way to reach a customer", async () => {
          const { jobs, person } = await shop.dropOff();
          await shop.estimate(jobs[0]!, [{ title: "Brake pads", price: 38 }]);
          const seen = (await shop.rows("jobs", as("bench"))).find((r) => r["id"] === jobs[0]!["id"]);
          expect(seen?.["customer_short"]).toMatch(/^Customer \S/);
          for (const hidden of ["limit_amount", "approved_total", "work_total", "to_bill", "price_type"]) expect(keysOf(seen), hidden).not.toContain(hidden);
          for (const [table, hidden] of [["estimates", ["net", "tax", "total"]], ["estimate_lines", ["price", "gross", "net_price"]], ["drop_offs", ["new_phone", "signature", "billed", "person_id"]]] as const) {
            const row = (await shop.rows(table, as("bench")))[0];
            expect(row, table).toBeDefined();
            for (const column of hidden) expect(keysOf(row), `${table}.${column}`).not.toContain(column);
          }
          for (const table of ["people", "invoices", "invoice_lines", "payments", "credits", "money_events", "messages", "left_items"]) expect((await as("bench").get(`${shop.url(table)}?limit=1`)).status, table).toBe(403);
          expect((await as("bench").get(`${shop.url("people")}/${String(person["id"])}`)).status).toBe(403);
        });
        it("the bench with prices reads them, and still no customer", async () => {
          expect(keysOf((await shop.rows("estimate_lines", as("priced")))[0])).toContain("gross");
          expect(keysOf((await shop.rows("jobs", as("priced")))[0])).toContain("work_total");
          expect((await as("priced").get(`${shop.url("people")}?limit=1`)).status).toBe(403);
          expect((await as("priced").get(`${shop.url("invoices")}?limit=1`)).status).toBe(403);
        });
        it("whoever sets the shop up sees its kinds and none of its business", async () => {
          expect((await shop.rows("kinds", as("setup"))).length).toBe(2);
          for (const table of ["people", "jobs", "drop_offs", "invoices", "payments", "estimates", "messages"]) expect((await as("setup").get(`${shop.url(table)}?limit=1`)).status, table).toBe(403);
          expect((await shop.save(as("setup"), "kinds", { key: "tailor", name: { "en-US": "Clothes" }, item_word: { "en-US": "Piece" }, plural: { "en-US": "Pieces" } })).status).toBe(201);
          expect((await shop.save(as("counter"), "kinds", { key: "garage", name: { "en-US": "Cars" }, item_word: { "en-US": "Car" }, plural: { "en-US": "Cars" } })).status).toBe(403);
        });
        it("only the manager voids an invoice, gives money back, voids a job and closes an item left behind", async () => {
          const { jobs, person } = await shop.dropOff();
          const invoice = await shop.make("invoices", { person_id: person["id"], buyer_name: "A" }, { invoice_lines: [{ title: "Check", quantity: 1, price: 20, tax_rate: 19, with_tax: true }] }, as("counter"));
          expect((await shop.change(as("counter"), "invoices", invoice["id"], { state: "void", void_reason: "Wrong buyer" })).status).toBe(403);
          expect((await shop.save(as("counter"), "credits", { invoice_id: invoice["id"], amount: 5, reason: "Late" })).status).toBe(403);
          ok(await shop.save(as("manager"), "credits", { invoice_id: invoice["id"], amount: 5, reason: "Late" }), 201);
          // One with a credit note on it is not taken back whole as well, by nobody: a part of it would go back twice.
          expect((await shop.change(as("manager"), "invoices", invoice["id"], { state: "void", void_reason: "Wrong buyer" })).status).toBe(409);
          const other = await shop.make("invoices", { person_id: person["id"], buyer_name: "A" }, { invoice_lines: [{ title: "Check", quantity: 1, price: 20, tax_rate: 19, with_tax: true }] }, as("counter"));
          ok(await shop.change(as("manager"), "invoices", other["id"], { state: "void", void_reason: "Wrong buyer" }));
          expect((await shop.change(as("counter"), "jobs", jobs[0]!["id"], { state: "voided" })).status).toBe(403);
        });
      });

      describe("estimates", () => {
        it("every estimate goes out through the counter, also from a technician who sees prices", async () => {
          const { jobs } = await shop.dropOff();
          const draft = await shop.make("estimates", { job_id: jobs[0]!["id"] }, { estimate_lines: [{ position: 0, type: "work", title: "Chain", quantity: 1, price: 42 }] }, as("priced"));
          const tried = await shop.change(as("priced"), "estimates", draft["id"], { state: "sent" });
          expect(tried.status, JSON.stringify(tried.body)).toBe(403);
          expect((await shop.save(as("priced"), "estimates", { job_id: jobs[0]!["id"], state: "sent" }, { estimate_lines: [{ type: "work", title: "Chain", quantity: 1, price: 42 }] })).status).toBeGreaterThanOrEqual(400);
          expect((await shop.set("estimates", draft["id"], { state: "sent" }, as("counter")))["state"]).toBe("sent");
        });
        it("goes out only with a price on every line, and a package with none is refused on it", async () => {
          const { jobs } = await shop.dropOff();
          const draft = await shop.make("estimates", { job_id: jobs[0]!["id"] }, { estimate_lines: [{ position: 0, type: "work", title: "Chain", quantity: 1, price: 42 }, { position: 1, type: "work", title: "Something on the wheel", quantity: 1 }] }, as("counter"));
          expect((await shop.change(as("counter"), "estimates", draft["id"], { state: "sent" })).status).toBeGreaterThanOrEqual(400);
          const open = (await shop.rows("estimate_lines")).find((r) => r["estimate_id"] === draft["id"] && r["title"] !== "Chain")!;
          await shop.set("estimate_lines", open["id"], { price: 10 }, as("counter"));
          expect(n((await shop.set("estimates", draft["id"], { state: "sent" }, as("counter")))["total"])).toBe(52);
          const words = { "en-US": "Paint" };
          const unpriced = await shop.make("packages", { key: "paint", kind_id: shop.at.bike["id"], name: words });
          const other = await shop.make("estimates", { job_id: jobs[0]!["id"] }, undefined, as("counter"));
          for (const who of ["counter", "priced", "bench", "manager"] as const) expect((await shop.save(as(who), "estimate_lines", { estimate_id: other["id"], package_id: unpriced["id"], title: "Paint", quantity: 1 })).status, who).toBeGreaterThanOrEqual(400);
        });
        it("a yes to two of three makes two lines of work and one part, and the job goes on by itself", async () => {
          const { jobs } = await shop.dropOff();
          const id = jobs[0]!["id"];
          const out = await shop.estimate(jobs[0]!, [{ type: "part", part_state: "new", title: "Rear brake disc", price: 36 }, { type: "work", title: "Chain", price: 42 }, { type: "work", title: "Grips", price: 24 }]);
          await shop.set("jobs", id, { state: "waiting_approval" }, as("counter"));
          const said = ok(await shop.answer(out, [true, true, false]), 201).data;
          expect([n(said["lines_yes"]), n(said["lines_no"])]).toEqual([2, 1]);
          expect((await shop.row("estimates", out.estimate["id"]))["state"]).toBe("answered");
          // Adminium writes the work once the minute to undo is over.
          const lines = await shop.until(async () => { const made = (await shop.rows("job_lines")).filter((r) => r["job_id"] === id); return made.length === 2 ? made : undefined; }, "the approved work", 100_000, 1_000);
          expect(lines.map((r) => [r["title"], r["source"], n(r["gross"])]).sort()).toEqual([["Chain", "approved", 42], ["Rear brake disc", "approved", 36]]);
          // What was approved keeps its warranty: longer is fine, shorter is not, whoever asks.
          await shop.set("job_lines", lines[0]!["id"], { warranty_months: 36 }, as("counter"));
          for (const who of [shop.owner, as("counter"), as("manager")]) expect((await shop.change(who, "job_lines", lines[0]!["id"], { warranty_months: 24 })).status).toBe(422);
          await shop.until(async () => ((await shop.rows("job_parts")).some((r) => r["job_id"] === id && r["title"] === "Rear brake disc") ? true : undefined), "the part to find", 20_000, 500);
          // The job wakes; nobody has to press for it.
          await shop.until(async () => ((await stateOf(id)) === "to_do" ? true : undefined), "the job to go on", 150_000, 2_000);
          expect(n((await job(id))["approved_total"])).toBe(78);
        }, 200_000);
        it("a yes that comes while the job waits for something else leaves no job stuck", async () => {
          // Answered before anybody moved the job to "waiting for approval": the move finds the yes already there.
          const { jobs } = await shop.dropOff();
          const id = jobs[0]!["id"];
          const out = await shop.estimate(jobs[0]!, [{ type: "work", title: "Chain", price: 42 }]);
          ok(await shop.answer(out, [true]), 201);
          expect((await shop.change(as("counter"), "jobs", id, { state: "waiting_approval" })).status).toBeGreaterThanOrEqual(400);
          await shop.until(async () => (n((await job(id))["live_lines"]) === 1 ? true : undefined), "the job to be workable", 150_000, 2_000);
          if ((await stateOf(id)) === "received") await shop.set("jobs", id, { state: "to_do" }, as("bench"));
          expect(await stateOf(id)).toBe("to_do");
          // And one whose part is not here waits for it, and wakes when it comes.
          const part = await shop.make("job_parts", { job_id: id, title: "Chain, 11 speed", qty: 1, state: "wanted", here: false }, undefined, as("bench"));
          await shop.until(async () => ((await stateOf(id)) === "waiting_parts" ? true : undefined), "the job to wait for its part", 150_000, 2_000);
          await shop.set("job_parts", part["id"], { here: true }, as("bench"));
          await shop.until(async () => ((await stateOf(id)) === "to_do" ? true : undefined), "the job to wake", 150_000, 2_000);
        }, 500_000);
        it("a part that came in with its job is looked for, once", async () => {
          const { jobs } = await shop.dropOff(null, [{ children: { job_lines: [{ type: "part", title: "Inner tube", quantity: 2, price: 8, source: "package" }] } }]);
          const wanted = async () => (await shop.rows("job_parts")).filter((r) => r["job_id"] === jobs[0]!["id"]);
          expect((await shop.until(async () => { const found = await wanted(); return found.length > 0 ? found : undefined; }, "the part to find", 150_000, 1_000)).map((r) => [r["title"], r["state"], n(r["qty"])])).toEqual([["Inner tube", "typed", 2]]);
        }, 200_000);
        it("a part says how many: one that does not is refused, and not left out in silence", async () => {
          const { jobs } = await shop.dropOff();
          const tried = await shop.save(as("bench"), "job_parts", { job_id: jobs[0]!["id"], title: "Chain" });
          expect([400, 409, 422], JSON.stringify(tried.body)).toContain(tried.status);
        });
        it("a second answer to the same estimate is refused, and nobody writes approved work by hand", async () => {
          const { jobs } = await shop.dropOff();
          const out = await shop.estimate(jobs[0]!, [{ title: "Chain", price: 42 }]);
          ok(await shop.answer(out, [true]), 201);
          expect((await shop.answer(out, [true])).status).toBeGreaterThanOrEqual(400);
          for (const who of ["counter", "manager"] as const) expect((await shop.save(as(who), "job_lines", { job_id: jobs[0]!["id"], title: "Extra", quantity: 1, price: 99, source: "approved" })).status, who).toBeGreaterThanOrEqual(400);
          expect((await shop.save(as("bench"), "job_lines", { job_id: jobs[0]!["id"], title: "Extra", quantity: 1 })).status).toBeGreaterThanOrEqual(400);
        });
      });

      describe("money", () => {
        it("two invoices saved at the same moment get two numbers, one after the other", async () => {
          const { person } = await shop.dropOff();
          const one = (title: string) => shop.save(as("counter"), "invoices", { person_id: person["id"], buyer_name: "B", client_key: crypto.randomUUID() }, { invoice_lines: [{ title, quantity: 1, price: 10, tax_rate: 19, with_tax: true }] });
          const made = await Promise.all(["a", "b", "c", "d", "e", "f"].map(one));
          for (const reply of made) ok(reply, 201);
          const all = (await shop.rows("invoices")).map((r) => n(r["number_seq"])).sort((a, b) => a - b);
          expect(all).toEqual(all.map((_, k) => all[0]! + k));
          expect(all[0]).toBe(209);
          expect((await shop.rows("invoices")).every((r) => /^SP-\d{4}$/.test(String(r["number"])))).toBe(true);
        });
        it("the same press sent twice makes one invoice", async () => {
          const { person } = await shop.dropOff();
          const key = crypto.randomUUID();
          const send = () => shop.save(as("counter"), "invoices", { person_id: person["id"], buyer_name: "B" }, { invoice_lines: [{ title: "x", quantity: 1, price: 10, tax_rate: 19, with_tax: true }] }, key);
          const [first, second] = [await send(), await send()];
          expect(ok(first, 201).data["id"]).toBe(ok(second).data["id"]);
        });
        it("a job's line is billed once, and VAT is rounded a line at a time", async () => {
          const { jobs, person } = await shop.dropOff();
          const agree = (title: string, price: number) => shop.make("job_lines", { job_id: jobs[0]!["id"], title, quantity: 1, price, source: "agreed" }, undefined, as("counter"));
          const line = await agree("Small service", 35);
          const more = [await agree("Small service", 35), await agree("Flat tyre", 12), await agree("Small service", 35)];
          const bill = (first: unknown) => shop.save(as("counter"), "invoices", { drop_off_id: jobs[0]!["drop_off_id"], person_id: person["id"], buyer_name: "Julia Sommer" }, { invoice_lines: [first, ...more.map((l) => l["id"])].map((id) => ({ job_line_id: id })) });
          const made = await shop.row("invoices", ok(await bill(line["id"]), 201).data["id"]);
          expect([n(made["net"]), n(made["tax"]), n(made["total"])]).toEqual([98.31, 18.69, 117]);
          expect((await bill(line["id"])).status).toBeGreaterThanOrEqual(400);
          ok(await shop.save(as("counter"), "payments", { invoice_id: made["id"], amount: 100, way: "till_receipt", till_receipt_no: "0352", paid_at: new Date(shop.now()).toISOString() }), 201);
          expect(n((await shop.row("invoices", made["id"]))["balance"])).toBe(17);
        });
        it("a quick job is one save: collected at once, and paid on the next", async () => {
          const key = crypto.randomUUID();
          const send = () => shop.save(as("counter"), "jobs", { quick: true, state: "ready", outcome: "repaired", kind_id: shop.at.bike["id"], public_title: "Flat tyre" }, { job_lines: [{ title: "Flat tyre", quantity: 1, price: 12, source: "package" }], handovers: [{ proof: "known" }] }, key);
          const made = ok(await send(), 201).data;
          expect(ok(await send()).data["id"]).toBe(made["id"]);
          expect(await stateOf(made["id"])).toBe("collected");
          const line = (await shop.rows("job_lines")).find((r) => r["job_id"] === made["id"])!;
          const invoice = ok(await shop.save(as("counter"), "invoices", { job_id: made["id"], buyer_name: "" }, { invoice_lines: [{ job_line_id: line["id"] }], payments: [{ amount: 12, way: "till_receipt", till_receipt_no: "0309", paid_at: new Date(shop.now()).toISOString() }] }), 201).data;
          expect(n((await shop.row("invoices", invoice["id"]))["pay_state"])).toBe(2);
        });
      });

      describe("what is left over", () => {
        it("a part nobody let go of is let go within the hour, once its job is over", async () => {
          const { jobs } = await shop.dropOff();
          const part = await shop.make("job_parts", { job_id: jobs[0]!["id"], title: "Rear wheel", qty: 1, state: "wanted", here: true }, undefined, as("bench"));
          // What was agreed stays on a job that is over, whatever becomes of its part.
          const line = await shop.make("job_lines", { job_id: jobs[0]!["id"], title: "Rear wheel, fitted", quantity: 1, price: 90, source: "agreed" }, undefined, as("counter"));
          const tied = await shop.make("job_parts", { job_id: jobs[0]!["id"], job_line_id: line["id"], title: "Spokes", qty: 1, state: "typed", here: true });
          await shop.set("jobs", jobs[0]!["id"], { state: "voided", void_reason: "Written twice" }, as("manager"));
          expect((await shop.row("job_parts", part["id"]))["state"]).toBe("wanted");
          await shop.later(shop.now() + 61 * 60_000);
          await shop.until(async () => ((await shop.row("job_parts", part["id"]))["state"] === "given_back" ? true : undefined), "the part to be let go", 150_000, 2_000);
          await shop.until(async () => ((await shop.row("job_parts", tied["id"]))["state"] === "given_back" ? true : undefined), "the other part to be let go", 150_000, 2_000);
          expect(n((await shop.row("job_lines", line["id"]))["live"])).toBe(1);
          expect((await shop.save(as("counter"), "job_lines", { job_id: jobs[0]!["id"], title: "Late", quantity: 1, price: 5, source: "agreed" })).status).toBe(409);
        }, 200_000);
      });

      describe("a customer who asks to be forgotten", () => {
        const forget = async (who: Row) => {
          const address = String(who["email"]);
          return ok(await shop.owner.post("/api/v1/privacy/erase", { address, confirm: address }));
        };
        const everyWord = async (tables: readonly string[]) => (await Promise.all(tables.map(async (t) => JSON.stringify(await shop.rows(t))))).join("\n");
        // An answer is a contract's record: the law keeps it for its years, with the name on it.
        const WHERE = ["people", "drop_offs", "jobs", "job_notes", "handovers", "messages"];

        it("with a job still open: the name goes everywhere, and the job can be finished", async () => {
          const who = await shop.person(undefined, { name: "Quentin Unforgettable", email: `quentin.${engine}@example.com`, phone: "0341 0000 990" });
          const { jobs } = await shop.dropOff(who);
          const id = jobs[0]!["id"];
          const out = await shop.estimate(jobs[0]!, [{ title: "Chain", price: 42 }]);
          ok(await shop.answer(out, [true], undefined, { name: "Quentin Unforgettable" }), 201);
          await forget(who);
          const left = await everyWord(WHERE);
          expect(left).not.toMatch(/Unforgettable|quentin|0341 0000 990/i);
          expect((await job(id))["customer_short"] ?? "").not.toMatch(/Quentin/);
          // The item is still on the shelf: the agreed work must reach the job, and the shop be able to end it.
          await shop.until(async () => (n((await job(id))["live_lines"]) === 1 ? true : undefined), "the agreed work of a customer who is gone", 150_000, 2_000);
          if ((await stateOf(id)) !== "to_do") await shop.set("jobs", id, { state: "to_do" }, as("bench"));
          await shop.set("jobs", id, { state: "in_work" }, as("bench"));
          await shop.set("jobs", id, { state: "ready", outcome: "repaired" }, as("bench"));
          ok(await shop.save(as("counter"), "handovers", { job_id: id, proof: "slip", unpaid_reason: "Sends a transfer" }), 201);
          expect(await stateOf(id)).toBe("collected");
          await shop.until(async () => ((await shop.row("drop_offs", jobs[0]!["drop_off_id"]))["state"] === "closed" ? true : undefined), "the drop-off to close with its last job", 150_000, 2_000);
        }, 400_000);
        it("with an invoice: the law keeps the invoice as it was, and nothing else", async () => {
          const who = await shop.person(undefined, { name: "Paula Invoiced", email: `paula.${engine}@example.com`, phone: "0341 0000 991" });
          await shop.dropOff(who);
          const invoice = ok(await shop.save(as("counter"), "invoices", { person_id: who["id"], buyer_name: "Paula Invoiced", buyer_address: "Beispielweg 4" }, { invoice_lines: [{ title: "Service", quantity: 1, price: 35, tax_rate: 19, with_tax: true }] }), 201).data;
          await forget(who);
          const kept = await shop.row("invoices", invoice["id"]);
          expect([kept["buyer_name"], kept["buyer_address"], n(kept["total"]), kept["number"]]).toEqual(["Paula Invoiced", "Beispielweg 4", 35, invoice["number"]]);
          expect(await everyWord(WHERE)).not.toMatch(/Paula|0341 0000 991/);
        });
      });
    });
  });
});
