/**
 * What the customer signed for and what they agreed to, against whoever writes to Adminium past the pages: damage, pictures,
 * the check fee and the limit stay as they were signed, and an invoice for a job holds nothing nobody agreed to.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import type { StaffPort } from "../staff/port.ts";
import { addPhoto, finishIntake, readTaken, seenLater, takeOffSlip } from "../staff/ports/counter.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { DAY, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const PNG = () => new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64")], { type: "image/png" });

describe.skipIf(why !== null)(`signed${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "signed", PORT_BASE + 192 + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const ports = {} as Record<"counter" | "manager", StaffPort>;
      let made = 0;
      const mails = async (to: string) => ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[]).filter((m) => JSON.stringify(m["to"]).toLowerCase().includes(to));
      const who = () => { made += 1; return shop.person(undefined, { name: `Sara Second ${String(made)}`, email: `sara${String(made)}.${engine}@customers.local` }); };
      const bill = (job: Row, lines: readonly Row[], more: Row = {}) => shop.save(as("counter"), "invoices", { buyer_name: "Sara Second", job_id: job["id"], person_id: job["person_id"], ...more }, { invoice_lines: lines.map((l, n) => ({ position: n + 1, ...l })) });
      /** A drop-off with a scratch, a lock and a picture, signed for with a fee of 25 and a limit of 50. */
      const signed = async () => {
        const { dropOff, jobs } = await shop.dropOff(await who());
        const id = String(jobs[0]!["id"]);
        const port = ports.counter;
        await port.save("marks", { job_id: id, place: "Frame", what: "scratch" });
        const slip = await port.save("marks", { job_id: id, place: "Saddle", what: "dent" });
        await takeOffSlip(port, "marks", slip);
        await port.save("accessories", { job_id: id, what: "Lock" });
        await addPhoto(port, id, PNG(), "whole.png");
        const taken = (await readTaken(port, String(dropOff["id"])))!;
        await finishIntake(port, taken, { readyBy: new Date(shop.now() + 3 * DAY).toISOString(), limit: 50, fee: 25, codeRefused: false, signature: PNG(), signedName: "Sara Second", termsVersion: null, notes: [] });
        return { id, taken: (await readTaken(port, String(dropOff["id"])))! };
      };

      beforeAll(async () => {
        for (const role of ["counter", "manager"] as const) {
          const load = async () => parseStaffConfig(ok(await as(role).get("/apps/repairs/staff/surface-config.json")));
          ports[role] = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as(role).fetcher());
        }
      }, 120_000);

      it("damage, pictures, what stays, the fault, the fee and the limit are closed, for everybody", async () => {
        const { id, taken } = await signed();
        const job = taken.jobs[0]!;
        const [marks, stays, photos] = [taken.marks.get(id)!, taken.stays.get(id)!, taken.photos.get(id)!];
        expect([marks.map((m) => m["place"]), stays.map((s) => s["what"]), photos.length, Number(job["check_fee_agreed"]), Number(job["limit_amount"])]).toEqual([["Frame"], ["Lock"], 1, 25, 50]);
        const [photo] = await ports.counter.rows("job_photos", { where: [{ column: "job_id", op: "eq", value: id }] });
        for (const role of ["counter", "manager"] as const) {
          for (const change of [{ check_fee_agreed: 90 }, { limit_amount: 500 }, { limit_amount: null }, { fault: "Something else" }]) expect((await shop.change(as(role), "jobs", id, change)).status, `${role} ${JSON.stringify(change)}`).toBeGreaterThanOrEqual(400);
          expect((await shop.save(as(role), "marks", { job_id: id, place: "Frame", what: "crack" })).status, role).toBeGreaterThanOrEqual(400);
          for (const [table, row, change] of [["marks", marks[0]!, { place: "Fork" }], ["accessories", stays[0]!, { what: "Nothing" }], ["job_photos", photo!, { photo: null }]] as const) {
            for (const c of [change, { state: "removed" }]) expect((await shop.change(as(role), table, row["id"], c)).status, `${role} ${table} ${JSON.stringify(c)}`).toBeGreaterThanOrEqual(400);
            expect((await as(role).delete(`${shop.url(table)}/${String(row["id"])}`)).status, `${role} ${table}`).toBeGreaterThanOrEqual(400);
          }
        }
        // The key they left is still handed back.
        ok(await shop.change(as("counter"), "accessories", stays[0]!["id"], { given_back_at: new Date(shop.now()).toISOString() }));
      }, 200_000);

      it("damage seen later is an entry of its own, with its day and who saw it, and not on the slip", async () => {
        const { id, taken } = await signed();
        await seenLater(ports.counter, id, "Crack in the saddle", PNG(), { key: crypto.randomUUID() });
        const now = (await readTaken(ports.counter, String(taken.drop["id"])))!;
        expect(now.marks.get(id)).toHaveLength(1);
        expect(now.later.get(id)).toMatchObject([{ body: "Crack in the saddle", by_name: expect.any(String), created_at: expect.any(String) }]);
      }, 200_000);

      it("an invoice for a job holds nothing that nobody agreed to", async () => {
        const { jobs } = await shop.dropOff(await who(), [{ price_type: "fixed", check_fee_agreed: 25 }]);
        const job = jobs[0]!;
        const out = await shop.estimate(job, [{ title: "Set the brake", price: 50 }], { price_type: "fixed" });
        ok(await shop.answer(out, [true]), 201);
        const line = await shop.until(async () => (await shop.rows("job_lines")).find((l) => l["job_id"] === job["id"]), "the agreed line", 150_000, 2_000);
        for (const [what, row] of Object.entries({
          "free text": { kind: "line", title: "Extra", quantity: 1, price: 777 }, "a fee nobody owes": { kind: "check_fee", title: "Check fee", quantity: 1, price: 5000 },
          "a fee of a job that was not declined": { kind: "check_fee", fee_job_id: job["id"], title: "Check fee", quantity: 1, price: 25 }, "a note with a price": { kind: "note", title: "A note", quantity: 1, price: 900 },
          "the line made dearer": { kind: "line", job_line_id: line!["id"], price: 90, title: "Set the brake" },
        })) expect((await bill(job, [row])).status, what).toBeGreaterThanOrEqual(400);
        // A rate the invoice does not name would stand in no part of its VAT.
        expect((await bill(job, [{ kind: "line", job_line_id: line!["id"] }], { rate_1: 7 })).status).toBeGreaterThanOrEqual(400);
        // Once the estimate is answered, nothing more is agreed by word.
        for (const source of ["agreed", "package"]) expect((await shop.save(as("counter"), "job_lines", { job_id: job["id"], source, type: "work", title: "Extra", quantity: 1, price: 500 })).status, source).toBeGreaterThanOrEqual(400);
        ok(await bill(job, [{ kind: "line", job_line_id: line!["id"] }, { kind: "note", title: "Thank you", quantity: 1, price: 0 }]), 201);
      }, 400_000);

      it("a check fee is billed once, as it was agreed", async () => {
        const { jobs } = await shop.dropOff(await who(), [{ check_fee_agreed: 25 }]);
        const [job] = jobs;
        ok(await shop.answer(await shop.estimate(job!, [{ title: "New fork", price: 180 }]), [false]), 201);
        await shop.until(async () => ((await shop.change(as("counter"), "jobs", job!["id"], { state: "ready", outcome: "declined" })).status === 200 ? true : undefined), "the declined job on the shelf", 150_000, 3_000);
        const fee = { kind: "check_fee", fee_job_id: job!["id"], title: "Check fee", quantity: 1, tax_rate: 19, with_tax: true };
        expect((await bill(job!, [{ ...fee, price: 26 }], { rate_1: 19 })).status).toBeGreaterThanOrEqual(400);
        ok(await bill(job!, [{ ...fee, price: 25 }], { rate_1: 19 }), 201);
        expect((await bill(job!, [{ ...fee, price: 25 }], { rate_1: 19 })).status).toBeGreaterThanOrEqual(400);
      }, 400_000);

      it("whoever still owes is not told that they get money back", async () => {
        const person = await who();
        const { jobs } = await shop.dropOff(person);
        const line = await shop.make("job_lines", { job_id: jobs[0]!["id"], source: "agreed", type: "work", title: "Service", quantity: 1, price: 90, tax_rate: 19 }, undefined, as("counter"));
        const invoice = ok(await bill(jobs[0]!, [{ kind: "line", job_line_id: line["id"] }]), 201).data;
        ok(await shop.save(as("manager"), "credits", { invoice_id: invoice["id"], amount: 10, reason: "Late" }, {}), 201);
        await shop.later(shop.now() + 60_000);
        const mail = await shop.until(async () => (await mails(String(person["email"]))).find((m) => /back|credit/i.test(String(m["subject"]))), "the mail about the credit note", 150_000, 2_000);
        expect(String(mail!["subject"])).not.toMatch(/money back/i);
        expect(JSON.stringify(mail)).toContain("80.00");
      }, 400_000);
    });
  });
});
