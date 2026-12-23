/**
 * What a shop and its customer can rely on afterwards, each through the very calls the pages make: the invoice that comes by
 * mail is one, what was agreed can't grow dearer, what was signed stays, and nobody is told a day that never changed.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import { newKey, type StaffPort } from "../staff/port.ts";
import { finishIntake, readTaken } from "../staff/ports/counter.ts";
import { buyerOf, moneyTill, newPress, readBilling, readIssued, takeOff } from "../staff/ports/money.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { DAY, MINUTE, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const n = (v: unknown) => Number(v ?? 0);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64");
const SLOW = 400_000;

describe.skipIf(why !== null)(`proof${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "proof", PORT_BASE + 160 + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const ports = {} as Record<"counter" | "manager", StaffPort>;
      let made = 0;
      const mails = async (to: string) => ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[]).filter((m) => JSON.stringify(m["to"]).toLowerCase().includes(to));
      const who = (more: Row = {}) => {
        made += 1;
        return shop.person(undefined, { name: `Rita Review ${String(made)}`, email: `rita${String(made)}.${engine}@customers.local`, street: "Lindenhof 37", zip: "04229", city: "Leipzig", ...more });
      };
      const invoice = (values: Row, lines: readonly Row[], caller: Caller = as("counter")) => shop.save(caller, "invoices", { buyer_name: "Rita Review", ...values }, { invoice_lines: lines });
      const lineOf = (job: Row) => shop.until(async () => (await shop.rows("job_lines")).find((l) => l["job_id"] === job["id"]), "the agreed line", 150_000, 2_000);
      /** A job with one line agreed at a fixed price of 50. */
      const fixed = async () => {
        const person = await who();
        const { jobs, dropOff } = await shop.dropOff(person, [{ price_type: "fixed" }]);
        const out = await shop.estimate(jobs[0]!, [{ title: "Set the brake", price: 50 }], { price_type: "fixed" });
        ok(await shop.answer(out, [true]), 201);
        return { person, dropOff, job: jobs[0]!, line: (await lineOf(jobs[0]!))! };
      };
      const signed = async (person: Row) => {
        const { dropOff } = await shop.dropOff(person);
        const taken = (await readTaken(ports.counter, String(dropOff["id"])))!;
        await finishIntake(ports.counter, taken, { readyBy: new Date(shop.now() + 3 * DAY).toISOString(), limit: null, fee: null, codeRefused: false, signature: new Blob([PNG], { type: "image/png" }), signedName: String(person["name"]), termsVersion: null, notes: [] });
        return (await readTaken(ports.counter, String(dropOff["id"])))!;
      };

      beforeAll(async () => {
        for (const role of ["counter", "manager"] as const) {
          const load = async () => parseStaffConfig(ok(await as(role).get("/apps/repairs/staff/surface-config.json")));
          ports[role] = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as(role).fetcher());
        }
        await shop.set("settings", shop.at.settings["id"], { tax_number: "123/456/78901", transfer_holder: "Speiche & Platine", transfer_iban: "DE02120300000000202051" }, as("manager"));
      }, 120_000);

      it("a first promise is no changed day, and the next one is", async () => {
        const { person, jobs } = await signed(await who()).then((t) => ({ person: t.person!, jobs: t.jobs }));
        await shop.until(async () => ((await mails(String(person["email"]))).length > 0 ? true : undefined), "the mail that it was received", 150_000, 2_000);
        const told = async () => (await shop.rows("messages")).filter((m) => String(m["person_id"]) === String(person["id"]) && m["kind"] === "day_moved");
        await shop.later(shop.now() + 10 * MINUTE);
        await new Promise((r) => setTimeout(r, 90_000));
        expect(await told()).toEqual([]);
        await shop.set("jobs", jobs[0]!["id"], { promised_at: new Date(shop.now() + 5 * DAY).toISOString() }, as("counter"));
        expect(await shop.until(async () => ((await told()).length > 0 ? (await told()).length : undefined), "the mail with the new day", 150_000, 2_000)).toBe(1);
      }, SLOW);

      it("a check fee has the shop's VAT in it", async () => {
        const { jobs } = await shop.dropOff(await who(), [{ check_fee_agreed: 25 }]);
        const id = String(jobs[0]!["id"]);
        ok(await shop.answer(await shop.estimate(jobs[0]!, [{ title: "New fork", price: 180 }]), [false]), 201);
        const over = await shop.until(async () => {
          const j = await shop.row("jobs", id);
          if (j["state"] === "ready") return j;
          await shop.change(as("counter"), "jobs", id, { state: "ready", outcome: "declined" });
          return undefined;
        }, "the declined job on the shelf", 150_000, 3_000);
        // What the mail says it comes to is what is asked at the counter.
        expect(n(over!["price_total"])).toBe(25);
        const b = (await readBilling(ports.counter, id))!;
        const bill = await moneyTill.bill(ports.counter, { jobs: b.jobs.map((j) => j.job), lines: [], fees: new Map([[id, 25]]), feeTitle: "Check fee", drop: b.drop, person: b.person, buyer: buyerOf(b.person), key: newKey() });
        const row = await shop.row("invoices", bill["id"]);
        expect([row["net"], row["tax"], row["total"], row["rate_1"], row["net_1"], row["tax_1"]].map(n)).toEqual([21.01, 3.99, 25, 19, 21.01, 3.99]);
      }, SLOW);

      it("nobody makes an agreed line dearer, and work stands on its own customer's invoice alone", async () => {
        const { person, dropOff, job, line } = await fixed();
        expect(line["state"]).toBe("approved");
        for (const role of ["counter", "manager"] as const) {
          for (const change of [{ price: 5000 }, { quantity: 3 }, { tax_rate: 0 }, { title: "Something else" }]) expect((await shop.change(as(role), "job_lines", line["id"], change)).status, `${role} ${JSON.stringify(change)}`).toBeGreaterThanOrEqual(400);
          expect((await as(role).delete(`${shop.url("job_lines")}/${String(line["id"])}`)).status, role).toBeGreaterThanOrEqual(400);
        }
        const lines = [{ kind: "line", job_line_id: line["id"] }];
        const other = await shop.dropOff(await who());
        for (const [what, values] of Object.entries({ none: {}, "another's drop-off": { drop_off_id: other.dropOff["id"] }, "another's job": { job_id: other.jobs[0]!["id"] } })) {
          expect((await invoice({ person_id: person["id"], ...values }, lines)).status, what).toBeGreaterThanOrEqual(400);
        }
        // Two items of one drop-off: an invoice for the one takes nothing of the other's.
        const two = await shop.dropOff(await who(), [{}, { price_type: "list", children: { job_lines: [{ type: "work", title: "Service", quantity: 1, price: 20, source: "package" }] } }]);
        const service = (await shop.rows("job_lines")).find((l) => l["job_id"] === two.jobs[1]!["id"])!;
        expect((await invoice({ job_id: two.jobs[0]!["id"] }, [{ kind: "line", job_line_id: service["id"] }])).status).toBeGreaterThanOrEqual(400);
        ok(await invoice({ drop_off_id: two.dropOff["id"] }, [{ kind: "line", job_line_id: service["id"] }]), 201);
        expect((await shop.change(as("counter"), "job_lines", service["id"], { price: 90 })).status).toBeGreaterThanOrEqual(400);
        ok(await invoice({ job_id: job["id"], person_id: person["id"] }, lines), 201);
        expect(String((await shop.rows("invoices")).find((r) => r["job_id"] === job["id"])!["drop_off_id"])).toBe(String(dropOff["id"]));
      }, SLOW);

      it("what was signed at the drop-off is neither emptied nor signed over", async () => {
        const { signed: proof } = await signed(await who());
        expect(proof).toMatchObject({ signature: expect.any(String), signed_name: expect.stringContaining("Rita") });
        for (const role of ["counter", "manager"] as const) {
          for (const change of [{ signed_name: "Somebody Else" }, { signature: null }]) expect((await shop.change(as(role), "signatures", proof!["id"], change)).status, role).toBeGreaterThanOrEqual(400);
          expect((await as(role).delete(`${shop.url("signatures")}/${String(proof!["id"])}`)).status, role).toBeGreaterThanOrEqual(400);
          expect((await shop.save(as(role), "signatures", { drop_off_id: proof!["drop_off_id"], signed_name: "Somebody Else" })).status, role).toBeGreaterThanOrEqual(400);
        }
        expect((await as("bench").get(shop.url("signatures"))).status).toBeGreaterThanOrEqual(400);
      }, SLOW);

      it("whoever asks to be forgotten takes their signature with them, and is told what stays", async () => {
        const person = await who();
        const taken = await signed(person);
        const address = String(person["email"]);
        // What stays, and why, is said before anybody confirms: the job with its photos, for the contract.
        const before = ok(await shop.owner.post<{ data: { stays: Row[] } }>("/api/v1/privacy/erase/preview", { address }));
        expect(before.data.stays.filter((s) => /repairs_jobs$/.test(String(s["table"]))).map((s) => [s["reason"], s["count"]])).toEqual([["contract", 1]]);
        const said = ok(await shop.owner.post<{ data: { left: Row[] } }>("/api/v1/privacy/erase", { address, confirm: address }));
        const left = await shop.row("signatures", taken.signed!["id"]);
        expect([left["signed_name"], left["signature"]]).toEqual([null, null]);
        // Nothing else of theirs is left behind, and the job no longer says whose it is.
        expect(said.data.left).toEqual([]);
        expect((await shop.row("jobs", taken.jobs[0]!["id"]))["customer_short"]).toBeNull();
      }, SLOW);

      it("the mail that brings an invoice is the invoice", async () => {
        const { person, job, line } = await fixed();
        const b = (await readBilling(ports.counter, String(job["id"])))!;
        const bill = await moneyTill.bill(ports.counter, { jobs: [b.job], lines: [b.jobs[0]!.lines.find((l) => l.id === String(line["id"]))!.line!], fees: new Map(), feeTitle: "Check fee", drop: b.drop, person: b.person, buyer: buyerOf(b.person), key: newKey() });
        await shop.later(shop.now() + MINUTE);
        const mail = await shop.until(async () => (await mails(String(person["email"]))).find((m) => /invoice/i.test(String(m["subject"]))), "the invoice by mail", 150_000, 2_000);
        const text = JSON.stringify(mail);
        const all = ["Speiche &amp; Platine", "Musterstraße 12", "123/456/78901", "Rita Review", "Lindenhof 37", String(bill["number"]), "Set the brake", "19", "42.02", "7.98", "50.00", "DE02120300000000202051"];
        for (const part of all) expect(text.includes(part) || text.includes(part.replace("&amp;", "&")), `${part} in ${text.slice(0, 6000)}`).toBe(true);
        expect((await readIssued(ports.counter, String(bill["id"])))!.mail).toMatchObject({ kind: "invoice_sent", to_address: String(person["email"]) });
      }, SLOW);

      it("VAT is rounded a line at a time and said for each rate, and a credit note has its share of it", async () => {
        const { jobs, person } = await shop.dropOff();
        const line = (title: string, price: number, rate = 19) => ({ title, quantity: 1, price, tax_rate: rate, with_tax: true });
        // The three jobs of one drop-off in the sample, and something at the lower rate.
        const mixed = await shop.make("invoices", { drop_off_id: jobs[0]!["drop_off_id"], person_id: person["id"], buyer_name: "Hanna Vogt", rate_1: 19, rate_2: 7 }, { invoice_lines: [line("Small service", 35), line("Small service", 35), line("Flat tyre", 12), line("Small service", 35), line("Repair manual", 10.7, 7)] }, as("counter"));
        const row = await shop.row("invoices", mixed["id"], as("counter"));
        expect([row["net_1"], row["tax_1"], row["net_2"], row["tax_2"], row["net"], row["tax"], row["total"]].map(n)).toEqual([98.31, 18.69, 10, 0.7, 108.31, 19.39, 127.7]);
        const { jobs: more, person: other } = await shop.dropOff();
        const plain = await shop.make("invoices", { drop_off_id: more[0]!["drop_off_id"], person_id: other["id"], buyer_name: "Hanna Vogt" }, { invoice_lines: [line("Large service", 119)] }, as("counter"));
        const note = await takeOff(ports.manager, String(plain["id"]), 11.9, "Late", newPress());
        const credit = await shop.row("credits", note["id"]);
        expect([credit["net"], credit["tax"], credit["amount"]].map(n)).toEqual([10, 1.9, 11.9]);
      }, SLOW);
    });
  });
});
