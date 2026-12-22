/**
 * What estimates and parts do on a real Adminium, each as the person who does it, through the very calls the pages make: what
 * is found on the bench, an estimate priced, sent, replaced and answered, and the parts of the job. What a second press, a
 * lost answer, two people at once or somebody else's role gets is tried here too.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import { newKey, refusalOf } from "../staff/port.ts";
import {
  addLine, addPart, agreedAlready, answerTo, askedOf, askFor, beginDraft, besideOf, copyDraft, draftOf, fitPart, giveBack, keepNewLines, linesOf, Moved, noteAnswer, notNeeded, oldPart, putOnEstimate, readEstimates, readFindings, readParts, readWaiting, removeLine, sendEstimate,
  setHere, standOf, sumOf, sumTyped, writeTo, type EstimateRead, type NewLine, type Said, type StaffPort,
} from "../staff/ports/estimates.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { NOW, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const n = (value: unknown) => Number(value ?? 0);
const on = (value: unknown) => value === true || n(value) === 1;
const PRICES = ["price", "net", "tax", "gross", "total", "net_price", "price_type", "max_price", "loan_cost", "check_fee", "limit_amount", "check_fee_agreed", "approved_total", "approved_net", "approved_tax", "work_total", "to_bill", "balance", "deposit"];
const status = async (work: Promise<unknown>): Promise<number | undefined> => work.then(() => 200, (error: unknown) => refusalOf(error)?.status);
const moved = async (work: Promise<unknown>) => work.then(() => null, (error: unknown) => (error instanceof Moved ? error.why : error));
const picture = () => new Blob([Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"))], { type: "image/png" });
const THREE: NewLine[] = [
  { type: "part", part_state: "new", title: "Rear brake disc", price: 36, position: 1 },
  { type: "work", title: "Chain", price: 42, position: 2 },
  { type: "work", title: "Grips", price: 24, position: 3 },
];

describe.skipIf(why !== null)(`estimates${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "estimates", PORT_BASE + 64 + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const ports = {} as Record<"counter" | "bench" | "priced" | "manager", StaffPort>;
      let small = "";
      const mine = async (table: string, jobId: unknown) => (await shop.rows(table)).filter((r) => String(r["job_id"]) === String(jobId));
      const read = async (jobId: unknown, port = ports.counter): Promise<EstimateRead> => (await readEstimates(port, String(jobId), "en-US"))!;
      const job = async (): Promise<Row> => (await shop.dropOff()).jobs[0]!;
      const send = async (jobId: unknown, port = ports.counter) => {
        const r = await read(jobId, port);
        return sendEstimate(port, { read: r, draft: draftOf(r)! });
      };
      /** An estimate with three lines, out and waiting for its answer. */
      const out = async (lines: readonly NewLine[] = THREE) => {
        const id = (await job())["id"];
        await beginDraft(ports.counter, await read(id), lines, newKey());
        await send(id);
        return { id, shown: await read(id) };
      };
      const said = (r: EstimateRead, yes: readonly boolean[], more: Partial<Said> = {}): Said => {
        const estimate = askedOf(r)!;
        return { estimate, chosen: new Map(linesOf(r, estimate).map((l, at) => [String(l["id"]), yes[at] === true])), how: "phone", name: "Lena Krause", staffId: String(shop.staff.counter.row["id"]), message: "", signature: null, ...more };
      };

      beforeAll(async () => {
        small = String((await shop.make("packages", { key: "small", kind_id: shop.at.bike["id"], name: { "en-US": "Small service", "de-DE": "Kleine Inspektion" }, price: 35, minutes: 30, warranty_months: 24 }))["id"]);
        for (const who of ["counter", "bench", "priced", "manager"] as const) {
          const load = async () => parseStaffConfig(ok(await as(who).get("/apps/repairs/staff/surface-config.json")));
          ports[who] = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as(who).fetcher());
        }
      }, 120_000);

      describe("sending", () => {
        it("adds up each line with its own VAT, as the page does, and the job waits for the answer", async () => {
          const id = (await job())["id"];
          await beginDraft(ports.counter, await read(id), [...THREE, { type: "part", part_state: "used", title: "Map, 7 %", price: 10.7, quantity: 2, position: 4 }], newKey());
          const four = linesOf(await read(id), draftOf(await read(id)));
          await ports.counter.update("estimate_lines", String(four[3]!["id"]), { tax_rate: 7 });
          const r = await read(id);
          const draft = draftOf(r)!;
          const lines = linesOf(r, draft);
          expect(sumOf(lines)).toEqual(sumTyped(lines as unknown as { quantity: number; price: number; tax_rate: number }[], true));
          expect([n(draft["net"]), n(draft["tax"]), n(draft["total"])]).toEqual([105.71, 17.69, 123.4]);
          const sent = await sendEstimate(ports.counter, { read: r, draft });
          expect([sent["state"], n(sent["total"]), (await shop.row("jobs", id))["state"]]).toEqual(["sent", 123.4, "waiting_approval"]);
        });
        it("twice at once is one, and what is out is nobody's to change, not even the manager's", async () => {
          const id = (await job())["id"];
          await beginDraft(ports.counter, await read(id), THREE, newKey());
          const r = await read(id);
          const press = () => sendEstimate(ports.counter, { read: r, draft: draftOf(r)! });
          expect((await Promise.allSettled([press(), press()])).filter((x) => x.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
          expect((await press())["state"]).toBe("sent");
          const [line] = linesOf(await read(id), askedOf(await read(id)));
          const estimate = askedOf(await read(id))!;
          for (const who of ["counter", "manager", "priced", "bench"] as const) {
            expect(await status(ports[who].update("estimate_lines", String(line!["id"]), { title: "Something else" })), who).toBeGreaterThanOrEqual(400);
            expect(await status(ports[who].remove("estimate_lines", String(line!["id"]))), who).toBeGreaterThanOrEqual(400);
            expect(await status(addLine(ports[who], String(estimate["id"]), { type: "work", title: "Late", position: 9 })), who).toBeGreaterThanOrEqual(400);
            expect(await status(ports[who].update("estimates", String(estimate["id"]), { state: "draft" })), who).toBeGreaterThanOrEqual(400);
          }
          expect(n((await shop.row("estimates", estimate["id"]))["total"])).toBe(102);
        });
        it("begins one draft from a press whose answer was lost, and one line too", async () => {
          const id = (await job())["id"];
          const r = await read(id);
          const key = newKey();
          await beginDraft(ports.counter, r, THREE, key);
          await beginDraft(ports.counter, r, THREE, key);
          expect(await mine("estimates", id)).toHaveLength(1);
          const draft = draftOf(await read(id))!;
          const deaf: StaffPort = { ...ports.counter, save: async (...args) => { await ports.counter.save(...args); throw new TypeError("Failed to fetch"); } };
          const line: NewLine = { type: "work", title: "Adjust the gears", price: 15, position: 4 };
          await expect(addLine(deaf, String(draft["id"]), line)).rejects.toThrow("Failed to fetch");
          await addLine(ports.counter, String(draft["id"]), line);
          expect(linesOf(await read(id), draft).filter((l) => l["title"] === "Adjust the gears")).toHaveLength(1);
        });
        it("a new version replaces the one nobody answered, and a yes to the old one is refused", async () => {
          const { id, shown } = await out();
          await copyDraft(ports.counter, shown, askedOf(shown)!, newKey());
          const writing = await read(id);
          const grips = linesOf(writing, draftOf(writing)).find((l) => l["title"] === "Grips")!;
          await removeLine(ports.counter, String(grips["id"]));
          await send(id);
          const after = await read(id);
          expect(after.estimates.map((e) => [e["state"], standOf(after, e), n(e["total"])])).toEqual([["superseded", "superseded", 102], ["sent", "sent", 78]]);
          expect(await status(noteAnswer(ports.counter, said(shown, [true, true, true]), newKey()))).toBe(409);
          expect(await mine("approvals", id)).toEqual([]);
          await noteAnswer(ports.counter, said(after, [true, true]), newKey());
          expect((await mine("approvals", id)).map((a) => n(a["approved_total"]))).toEqual([78]);
        });
        it("a new version is not sent over an answer that came first; what is new goes on alone", async () => {
          const { id, shown } = await out();
          await copyDraft(ports.counter, shown, askedOf(shown)!, newKey());
          await addLine(ports.counter, String(draftOf(await read(id))!["id"]), { type: "work", title: "Clean the drive", price: 15, position: 4 });
          const writing = await read(id);
          await noteAnswer(ports.manager, said(shown, [true, true, false]), newKey());
          expect(await moved(sendEstimate(ports.counter, { read: writing, draft: draftOf(writing)! }))).toBe("answered");
          const late = await read(id);
          expect(agreedAlready(late, draftOf(late)!)).toHaveLength(2);
          await keepNewLines(ports.counter, late, draftOf(late)!);
          await send(id);
          const after = await read(id);
          expect(after.estimates.map((e) => [e["state"], e["kind"], n(e["total"])])).toEqual([["answered", "first", 102], ["sent", "extra", 39]]);
        });
        it("an answer and a new version in the same moment never leave both", async () => {
          const { id, shown } = await out();
          await copyDraft(ports.counter, shown, askedOf(shown)!, newKey());
          const writing = await read(id);
          await Promise.allSettled([sendEstimate(ports.counter, { read: writing, draft: draftOf(writing)! }), noteAnswer(ports.manager, said(shown, [true, true, true]), newKey())]);
          const states = (await read(id)).estimates.map((e) => String(e["state"]));
          const answers = await mine("approvals", id);
          expect([["answered", "draft", 1], ["superseded", "sent", 0]]).toContainEqual([...states, answers.length]);
        });
        it("the EU form stays an offer beside a newer version", async () => {
          await shop.set("settings", shop.at.settings["id"], { eu_form_on: true });
          const id = (await job())["id"];
          await beginDraft(ports.counter, await read(id), THREE, newKey(), { price_type: "eu_form", max_price: 120, days: 5 });
          await send(id);
          const form = await read(id);
          await copyDraft(ports.counter, form, askedOf(form)!, newKey());
          const next = await read(id);
          await ports.counter.update("estimates", String(draftOf(next)!["id"]), { price_type: "rough" });
          await send(id);
          const after = await read(id);
          expect(after.estimates.map((e) => e["state"])).toEqual(["sent", "sent"]);
          expect(String(besideOf(after, after.estimates[1]!)?.["id"])).toBe(String(form.estimates[0]!["id"]));
        });
      });

      describe("an answer", () => {
        it("of some yes makes work of those lines alone, with their sum, and stays as it was said", async () => {
          const { id, shown } = await out();
          const key = newKey();
          const signature = await ports.counter.upload("approvals", "signature", picture(), "signature.png");
          const answer = said(shown, [true, true, false], { how: "counter", signature });
          await noteAnswer(ports.counter, answer, key);
          await noteAnswer(ports.counter, answer, key).catch(() => undefined);
          const [kept, ...more] = await mine("approvals", id);
          expect(more).toEqual([]);
          expect([kept!["channel"], kept!["customer_name"], n(kept!["approved_total"]), n(kept!["approved_tax"]), n(kept!["lines_yes"]), n(kept!["lines_no"])]).toEqual(["counter", "Lena Krause", 78, 12.46, 2, 1]);
          expect([String(kept!["noted_by_staff"]), kept!["signature"]]).toEqual([String(shop.staff.counter.row["id"]), expect.any(String)]);
          expect(await status(ports.manager.update("approvals", String(kept!["id"]), { customer_name: "Somebody" }))).toBeGreaterThanOrEqual(400);
          const after = await read(id);
          expect(linesOf(after, askedOf(after)).map((l) => after.said.get(String(l["id"])))).toEqual([true, true, false]);
          const lines = await shop.until(async () => { const made = await mine("job_lines", id); return made.length >= 2 ? made : undefined; }, "the approved work", 150_000, 1_000);
          expect(lines.map((l) => [l["title"], l["source"], n(l["gross"])]).sort()).toEqual([["Chain", "approved", 42], ["Rear brake disc", "approved", 36]]);
          const [part] = await shop.until(async () => { const made = await mine("job_parts", id); return made.length > 0 ? made : undefined; }, "the part to find", 60_000, 1_000);
          expect([part!["title"], n(part!["qty"])]).toEqual(["Rear brake disc", 1]);
        }, 260_000);
        it("noted by two people at once is one answer, and the second is told", async () => {
          const { id, shown } = await out();
          const both = await Promise.allSettled([noteAnswer(ports.counter, said(shown, [true, false, false]), newKey()), noteAnswer(ports.manager, said(shown, [true, true, true]), newKey())]);
          expect(both.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
          expect(refusalOf((both.find((x) => x.status === "rejected") as PromiseRejectedResult).reason)?.status).toBe(409);
          expect(await mine("approvals", id)).toHaveLength(1);
        });
        it("of no to everything makes no work, and the item is given back", async () => {
          const { id, shown } = await out();
          await noteAnswer(ports.counter, said(shown, [false, false, false]), newKey());
          const row = (await readWaiting(ports.counter)).answers.find((a) => String(a.job["id"]) === String(id))!;
          expect(row.stand).toBe("declined");
          expect(await giveBack(ports.counter, row.job)).toMatchObject({ state: "ready", outcome: "declined" });
          expect(await mine("job_lines", id)).toEqual([]);
        });
        it("is the counter's and the manager's to note, and nobody's on the bench", async () => {
          const { id, shown } = await out();
          for (const who of ["bench", "priced"] as const) expect(await status(noteAnswer(ports[who], said(shown, [true, true, true]), newKey())), who).toBe(403);
          expect(await mine("approvals", id)).toEqual([]);
          expect(answerTo(await read(id), askedOf(shown))).toBeNull();
        });
      });

      describe("the bench", () => {
        it("puts what it found on a draft, with its picture and without a price; the counter prices and sends it", async () => {
          const id = (await job())["id"];
          const found = await ports.bench.save("findings", { job_id: id, body: "Rear tyre worn through. Threads show.", urgency: "safety" });
          await ports.bench.save("findings", { job_id: id, body: "A small service is due.", urgency: "soon" });
          const ref = await ports.bench.upload("findings", "photos", picture(), "tyre.png", String(found["id"]));
          await ports.bench.update("findings", String(found["id"]), { photos: [ref] });
          const f = (await readFindings(ports.bench, String(id), "en-US"))!;
          expect([f.prices, f.packages.find((p) => p.id === small)?.price]).toEqual([false, null]);
          const [tyre, service] = f.findings.map((finding) => finding);
          const needs = [{ finding: tyre!, title: "Rear tyre", part: true, price: null, packageId: null, work: "Fit the tyre" }, { finding: service!, title: "Small service", part: false, price: null, packageId: small, work: "Small service" }];
          const load = async (url: string) => (await as("bench").fetcher()(url)).blob();
          const key = newKey();
          const first = await putOnEstimate(ports.bench, f, needs, key, load);
          expect(first.photosLost).toBe(false);
          await putOnEstimate(ports.bench, f, needs, key, load);
          const draft = await read(id);
          const lines = linesOf(draft, draftOf(draft));
          expect(lines.map((l) => [l["type"], l["title"], n(l["gross"])])).toEqual([["part", "Rear tyre", 0], ["work", "Fit the tyre", 0], ["work", "Small service", 35]]);
          expect(JSON.stringify(lines[0]!["photos"])).toMatch(/\w{8}/);
          expect((await readFindings(ports.bench, String(id), "en-US"))!.on.size).toBe(2);
          expect((await readWaiting(ports.counter)).drafts.map((d) => String(d.job["id"]))).toContain(String(id));
          // Nobody on the bench sends it, and it does not go out while a line has no price.
          for (const who of ["bench", "priced"] as const) expect(await status(ports[who].update("estimates", String(first.estimate["id"]), { state: "sent" })), who).toBe(403);
          expect(await status(send(id))).toBeGreaterThanOrEqual(400);
          await ports.counter.update("estimate_lines", String(lines[0]!["id"]), { price: 45 });
          await ports.counter.update("estimate_lines", String(lines[1]!["id"]), { price: 20 });
          expect(n((await send(id))["total"])).toBe(100);
        });
        it("without prices is sent no sum of an estimate, a line, an answer or a part, and can ask for none", async () => {
          const { id, shown } = await out();
          await noteAnswer(ports.counter, said(shown, [true, false, false]), newKey());
          const e = await read(id, ports.bench);
          const p = (await readParts(ports.bench, String(id)))!;
          const f = (await readFindings(ports.bench, String(id), "en-US"))!;
          expect([e.estimates.length, linesOf(e, askedOf(e)).length, e.person, p.prices]).toEqual([1, 3, null, false]);
          const keys = new Set([e.job, e.shop, p.job, f.job, ...e.estimates, ...[...e.lines.values()].flat(), ...e.answers.values(), ...p.parts, ...[...p.lines.values()].flat(), ...p.coming].flatMap((r) => Object.keys(r)));
          for (const hidden of PRICES) expect([...keys], hidden).not.toContain(hidden);
          for (const [table, column] of [["estimates", "total"], ["estimate_lines", "price"], ["approvals", "approved_total"], ["jobs", "limit_amount"], ["packages", "price"]] as const) {
            expect(await status(ports.bench.rows(table, { where: [{ column, op: "not_null" }] })), `${table}.${column}`).toBeGreaterThanOrEqual(400);
          }
          // One who sees them reads the same estimate with its sums.
          const seen = await read(id, ports.priced);
          expect([n(askedOf(seen)!["total"]), seen.person]).toEqual([102, null]);
        });
      });

      describe("parts", () => {
        it("are here, are fitted, and the old one goes where the customer wants it", async () => {
          const id = (await job())["id"];
          const part = await ports.bench.save("job_parts", { job_id: id, title: "Chain, 11 speed", qty: 2, state: "typed", here: false });
          const ref = String(part["id"]);
          expect((await readWaiting(ports.counter)).parts.map((p) => String(p.part["id"]))).toContain(ref);
          await setHere(ports.bench, ref, true);
          expect((await readWaiting(ports.counter)).parts.map((p) => String(p.part["id"]))).not.toContain(ref);
          await fitPart(ports.bench, ref);
          await oldPart(ports.bench, ref, "give_back");
          const [now] = (await readParts(ports.bench, String(id)))!.parts;
          expect([on(now!["here"]), now!["state"], now!["old_part"], n(now!["qty"])]).toEqual([true, "fitted", "give_back", 2]);
        });
        it("within the limit go on the job up to it, as the counter; the bench asks the customer through a draft", async () => {
          const row = await job();
          const id = row["id"];
          await ports.counter.update("jobs", String(id), { limit_amount: 50 });
          const r = (await readParts(ports.counter, String(id)))!;
          await addPart(ports.counter, r, { title: "Cable", qty: 2, price: 12, way: "within_limit" });
          expect(await moved(addPart(ports.counter, r, { title: "Lamp", qty: 1, price: 26.01, way: "within_limit" }))).toBe("changed");
          expect((await mine("job_lines", id)).map((l) => [l["title"], l["source"], n(l["gross"])])).toEqual([["Cable", "within_limit", 24]]);
          expect(await status(ports.bench.save("job_lines", { job_id: id, source: "within_limit", type: "part", title: "Lamp", quantity: 1 }))).toBe(403);
          await askFor(ports.bench, row, { title: "Lamp", quantity: 1 }, newKey());
          await askFor(ports.bench, row, { title: "Lamp", quantity: 1 }, newKey());
          expect((await mine("estimates", id)).map((e) => [e["state"], n(e["lines_count"])])).toEqual([["draft", 1]]);
          const cable = await shop.until(async () => (await mine("job_parts", id)).find((p) => p["title"] === "Cable"), "the part to find", 150_000, 1_000);
          expect(n(cable["qty"])).toBe(2);
          // Not needed after all: it is off the bill.
          await notNeeded(ports.counter, (await readParts(ports.counter, String(id)))!, (await ports.counter.row("job_parts", String(cable["id"])))!, "Cable is not needed.");
          expect(n((await shop.row("jobs", id))["work_total"])).toBe(0);
          expect((await shop.row("job_parts", cable["id"]))["state"]).toBe("given_back");
        }, 200_000);
      });

      it("a reminder is one message, also when the answer to the first press was lost", async () => {
        const { id } = await out();
        const deaf: StaffPort = { ...ports.counter, save: async (...args) => { await ports.counter.save(...args); throw new TypeError("Failed to fetch"); } };
        await expect(writeTo(deaf, id, "A short reminder.")).rejects.toThrow();
        await writeTo(ports.counter, id, "A short reminder.");
        expect((await mine("job_notes", id)).filter((x) => on(x["to_customer"]))).toHaveLength(1);
        const row = (await readWaiting(ports.counter)).answers.find((a) => String(a.job["id"]) === String(id))!;
        expect(row.reminded).toMatchObject({ own: false });
        expect(Date.parse(row.reminded!.at)).toBeGreaterThanOrEqual(NOW);
      });
    });
  });
});
