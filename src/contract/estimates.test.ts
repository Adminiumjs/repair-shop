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
  addLine, addPart, agreedAlready, answerTo, askedOf, askFor, beginDraft, besideOf, copyDraft, draftOf, giveBack, keepNewLines, linesOf, Moved, noteAnswer, noteAsked, notNeeded, oldPart, partComes, putOnEstimate, readEstimates, readFindings, readParts, readWaiting, remindAgain, removeLine, sendEstimate,
  setHere, standOf, sumOf, sumTyped, writeTo, type EstimateRead, type NewLine, type Said, type StaffPort,
} from "../staff/ports/estimates.ts";
import { fitPart } from "../staff/ports/stock.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { NOW, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const n = (value: unknown) => Number(value ?? 0);
const on = (value: unknown) => value === true || n(value) === 1;
const PRICES = ["price", "net", "tax", "gross", "total", "net_price", "price_type", "max_price", "loan_cost", "check_fee", "limit_amount", "check_fee_agreed", "approved_total", "limit_total", "limit_gross", "work_total", "to_bill", "balance", "deposit"];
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
          expect((await mine("approvals", id)).map((a) => n(a["gross"]))).toEqual([78]);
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
        it("of two sent for one job at once one goes out, and the other hears why", async () => {
          const id = (await job())["id"];
          await beginDraft(ports.counter, await read(id), THREE, newKey());
          await shop.make("estimates", { job_id: id }, { estimate_lines: [{ type: "work", title: "Bell", quantity: 1, price: 9, position: 1 }] }, as("manager"));
          const [one, two] = (await mine("estimates", id)).map((e) => String(e["id"]));
          const both = await Promise.all([shop.change(as("counter"), "estimates", one, { state: "sent" }), shop.change(as("manager"), "estimates", two, { state: "sent" })]);
          expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
          expect(JSON.stringify(both.find((r) => r.status === 409)!.body)).toContain("BALANCE_EXCEEDED");
          expect((await mine("estimates", id)).map((e) => e["state"]).sort()).toEqual(["draft", "sent"]);
          // From the page: the second person is told, and nothing went out.
          const shown = await read(id);
          const left = draftOf(shown)!;
          const blind: EstimateRead = { ...shown, estimates: shown.estimates.filter((e) => e["state"] === "draft") };
          expect(await moved(sendEstimate({ ...ports.counter, rows: async (table, query) => (await ports.counter.rows(table, query)).filter((r) => table !== "estimates" || r["state"] === "draft") }, { read: blind, draft: left }))).toBe("other");
        });
        it("the counter sets a draft's last day, and nobody moves it once the estimate is out", async () => {
          const id = (await job())["id"];
          await beginDraft(ports.counter, await read(id), THREE, newKey());
          const draft = draftOf(await read(id))!;
          await ports.counter.update("estimates", String(draft["id"]), { valid_until: "2027-03-20" });
          await send(id);
          expect(String(askedOf(await read(id))!["valid_until"]).slice(0, 10)).toBe("2027-03-20");
          // What was sent is what is answered: more time is a new version.
          for (const day of ["2027-03-15", "2027-03-25"]) for (const who of ["counter", "manager", "priced"] as const) expect(await status(ports[who].update("estimates", String(draft["id"]), { valid_until: day })), `${who} ${day}`).toBeGreaterThanOrEqual(400);
        });
        it("a wish for a call and a question are kept as such, and the estimate stays open", async () => {
          const { id, shown } = await out();
          const estimate = askedOf(shown)!;
          const asks = { estimate, how: "phone", name: "Lena Krause", staffId: String(shop.staff.counter.row["id"]), words: "" } as const;
          const key = newKey();
          await noteAsked(ports.counter, asks, key);
          await noteAsked(ports.counter, asks, key);
          expect([(await mine("spoken", id)).map((a) => a["kind"]), await mine("approvals", id)]).toEqual([["call"], []]);
          const waits = async () => (await readWaiting(ports.manager)).answers.find((a) => String(a.job["id"]) === String(id))!;
          expect(await waits()).toMatchObject({ stand: "open", asks: "call" });
          await noteAsked(ports.counter, { ...asks, words: "Is it still safe?" }, newKey());
          expect(await waits()).toMatchObject({ stand: "open", asks: "question", approval: { words: "Is it still safe?" } });
          await writeTo(ports.counter, id, "Yes, for a week or two.", (await waits()).approval);
          // The reply settles the question; the call is still wanted, until they answer or somebody notes the talk.
          expect([(await waits()).asks, n((await shop.row("jobs", id))["questions_open"])]).toEqual(["call", 0]);
          expect((await mine("estimates", id)).map((e) => e["state"])).toEqual(["sent"]);
          await noteAnswer(ports.counter, said(shown, [true, true, true]), newKey());
        });
        it("the shop's own reminder writes to the customer, each time it is asked for", async () => {
          const { id, shown } = await out();
          const estimate = askedOf(shown)!;
          const written = async () => (await mine("messages", id)).filter((m) => m["kind"] === "approve_again").length;
          await remindAgain(ports.counter, estimate);
          await shop.until(async () => (await written()) === 1, "the reminder", 90_000, 1_000);
          expect((await readWaiting(ports.counter)).answers.find((a) => String(a.job["id"]) === String(id))!.reminded).toMatchObject({ own: false });
          await remindAgain(ports.counter, estimate);
          await shop.until(async () => (await written()) === 2, "the second reminder", 90_000, 1_000);
          expect(await status(remindAgain(ports.bench, estimate))).toBe(403);
        }, 200_000);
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

      it("names the EU's notice on the legal guarantee in its mail: where a part is sold, by a shop in the EU", async () => {
        const settings = (values: Row) => shop.set("settings", shop.at.settings["id"], values, as("manager"));
        const mailTo = async (name: string, lines: readonly NewLine[], language = "en-US") => {
          const person = await shop.person(undefined, { name, email: `${name}.${engine}@customers.local`, language });
          const id = (await shop.dropOff(person)).jobs[0]!["id"];
          await beginDraft(ports.counter, await read(id), lines, newKey());
          await send(id);
          await shop.later(shop.now() + 60_000);
          const number = String((await shop.row("jobs", id))["number"]);
          const all = async () => ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[]).filter((m) => JSON.stringify(m["to"]).toLowerCase().includes(`${name}.${engine}@`) && String(m["subject"]).includes(number));
          return String((await shop.until(async () => (await all())[0], `the estimate to ${name}`, 150_000, 1_500))!["text"]);
        };
        const work = THREE.slice(1);
        const country = (await shop.row("settings", shop.at.settings["id"]))["country"];
        try {
          expect(await mailTo("pia", THREE)).toMatch(/notice on the legal guarantee: ?\S*https:\/\/europa\.eu\//);
          expect(await mailTo("wim", work)).not.toMatch(/legal guarantee|europa\.eu/);
          await settings({ country: "CH" });
          expect(await mailTo("urs", THREE)).not.toMatch(/legal guarantee|europa\.eu/);
        } finally {
          await settings({ country });
        }
      }, 400_000);

      describe("an answer", () => {
        it("of some yes makes work of those lines alone, with their sum, and stays as it was said", async () => {
          const { id, shown } = await out();
          const key = newKey();
          const signature = await ports.counter.upload("spoken", "signature", picture(), "signature.png");
          const answer = said(shown, [true, true, false], { how: "counter", signature });
          await noteAnswer(ports.counter, answer, key);
          await noteAnswer(ports.counter, answer, key);
          const [kept, ...more] = await mine("approvals", id);
          expect(more).toEqual([]);
          expect([kept!["channel"], kept!["name"], n(kept!["gross"]), n(kept!["tax"]), n(kept!["lines_yes"]), n(kept!["lines_no"])]).toEqual(["counter", "Lena Krause", 78, 12.46, 2, 1]);
          expect([kept!["noted_by"], String(kept!["seal"]).length]).toEqual([shop.staff.counter.id, 64]);
          const beside = await mine("spoken", id);
          expect(beside.map((s) => [s["kind"], String(s["noted_by_staff"]), s["name"], s["signature"]])).toEqual([["answer", String(shop.staff.counter.row["id"]), "Lena Krause", expect.any(String)]]);
          for (const [table, row] of [["approvals", kept!], ["spoken", beside[0]!]] as const) for (const who of ["counter", "manager"] as const) expect(await status(ports[who].update(table, String(row["id"]), { name: "Somebody" })), `${who} ${table}`).toBeGreaterThanOrEqual(400);
          const after = await read(id);
          expect(linesOf(after, askedOf(after)).map((l) => after.said.get(String(l["id"])))).toEqual([true, true, false]);
          const lines = await shop.until(async () => { const made = await mine("job_lines", id); return made.length >= 2 ? made : undefined; }, "the approved work", 150_000, 1_000);
          expect(lines.map((l) => [l["title"], l["source"], n(l["gross"])]).sort()).toEqual([["Chain", "approved", 42], ["Rear brake disc", "approved", 36]]);
          const [part] = await shop.until(async () => { const made = await mine("job_parts", id); return made.length > 0 ? made : undefined; }, "the part to find", 60_000, 1_000);
          expect([part!["title"], n(part!["qty"])]).toEqual(["Rear brake disc", 1]);
        }, 260_000);
        it("is nobody's to write by hand, the estimate moves by nothing else, and takes no line afterwards", async () => {
          const { jobs } = await shop.dropOff();
          const draft = await shop.make("estimates", { job_id: jobs[0]!["id"] }, { estimate_lines: [{ type: "work", title: "Chain", quantity: 1, price: 42 }] }, as("counter"));
          ok(await shop.save(as("counter"), "estimate_lines", { estimate_id: draft["id"], type: "work", title: "Grips", quantity: 1, price: 24 }), 201);
          await shop.set("estimates", draft["id"], { state: "sent" }, as("counter"));
          const lines = (await shop.rows("estimate_lines")).filter((r) => r["estimate_id"] === draft["id"]);
          const by = { estimate_id: draft["id"], job_id: jobs[0]!["id"], kind: "answered", channel: "counter", said_at: new Date(shop.now()).toISOString(), once: `by-hand-${engine}` };
          for (const [who, caller] of [["counter", as("counter")], ["manager", as("manager")], ["the owner", shop.owner]] as const) {
            expect((await shop.save(caller, "approvals", by)).status, who).toBeGreaterThanOrEqual(400);
            expect((await shop.change(caller, "estimates", draft["id"], { state: "answered" })).status, who).toBeGreaterThanOrEqual(400);
            expect((await shop.save(caller, "spoken", { job_id: jobs[0]!["id"], estimate_id: draft["id"], kind: "answer", channel: "counter" })).status, `${who}, beside no answer`).toBeGreaterThanOrEqual(400);
          }
          const [one, two] = (await shop.rows("estimate_lines")).filter((r) => r["estimate_id"] === draft["id"]).sort((a, b) => Number(a["position"]) - Number(b["position"]) || Number(a["id"]) - Number(b["id"]));
          const said = ok(await shop.answer({ estimate: await shop.row("estimates", draft["id"]), lines: [one!, two!] }, [false, true]), 201).data;
          for (const [who, caller] of [["counter", as("counter")], ["manager", as("manager")], ["the owner", shop.owner]] as const) {
            expect((await shop.save(caller, "estimate_lines", { estimate_id: draft["id"], type: "work", title: "More", quantity: 1, price: 5 })).status, who).toBe(409);
            expect((await shop.save(caller, "approval_lines", { approval_id: said["id"], estimate_line_id: lines[0]!["id"], chosen: true, title: "Chain" })).status, who).toBeGreaterThanOrEqual(400);
          }
        }, 60_000);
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
          for (const [table, column] of [["estimates", "total"], ["estimate_lines", "price"], ["approvals", "gross"], ["jobs", "limit_amount"], ["packages", "price"]] as const) {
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
        it("say who brings them and when, and when they were fitted", async () => {
          const id = (await job())["id"];
          const ref = String((await ports.bench.save("job_parts", { job_id: id, title: "Chain", qty: 1, state: "typed", here: false }))["id"]);
          await partComes(ports.bench, ref, { supplier: "Radteile Nord", expected_on: "2027-03-12" });
          await setHere(ports.bench, ref, true);
          await fitPart(ports.bench, ref);
          const now = (await ports.counter.row("job_parts", ref))!;
          expect([now["supplier"], String(now["expected_on"]).slice(0, 10), Date.parse(String(now["fitted_at"])) >= NOW]).toEqual(["Radteile Nord", "2027-03-12", true]);
        });
        it("go on the job from the bench up to the limit or under warranty, and nothing else does; no sum is told", async () => {
          for (const who of ["bench", "priced"] as const) {
            const id = (await job())["id"];
            await ports.counter.update("jobs", String(id), { limit_amount: 50 });
            const part = { job_id: id, type: "part", title: "Cable", quantity: 2 };
            const put = (values: Row) => shop.save(as(who), "job_lines", { ...part, ...values });
            const first = await put({ source: "within_limit", price: 12 });
            expect(first.status, who).toBe(201);
            const over = await put({ source: "within_limit", price: 13.01 });
            expect([over.status, JSON.stringify(over.body).includes("BALANCE_EXCEEDED")], who).toEqual([409, true]);
            if (who === "bench") {
              for (const hidden of PRICES) expect(Object.keys(first.body.data), hidden).not.toContain(hidden);
              // What is left of the limit is not in the refusal either.
              expect(JSON.stringify(over.body)).not.toMatch(/\b(26|24|50|0\.02)\b/);
            }
            // Two at once never take more than is left.
            const both = await Promise.all([put({ source: "within_limit", price: 13 }), put({ source: "within_limit", price: 13 })]);
            expect(both.map((r) => r.status).sort(), who).toEqual([201, 409]);
            expect((await put({ source: "warranty", price: 0 })).status, who).toBe(201);
            // Which one it is has to be said, and it is never agreed or approved from here; nor is it work.
            for (const values of [{}, { source: "agreed", price: 5 }, { source: "approved", price: 5 }, { source: "package", price: 5 }, { source: "warranty", type: "work" }, { source: "within_limit" }, { source: "warranty", dropped_at: new Date(NOW).toISOString() }]) {
              expect((await put(values)).status, `${who} ${JSON.stringify(values)}`).toBeGreaterThanOrEqual(400);
            }
            const line = (await mine("job_lines", id))[0]!;
            expect((await shop.change(as(who), "job_lines", line["id"], { price: 1 })).status, who).toBe(403);
            expect(n((await shop.row("jobs", id))["limit_total"]), who).toBe(50);
          }
          // Without a limit nothing is within it.
          const none = (await job())["id"];
          expect((await shop.save(as("bench"), "job_lines", { job_id: none, source: "within_limit", type: "part", title: "Bolt", quantity: 1, price: 1 })).status).toBe(409);
        });
        it("a warranty part costs the customer nothing, whatever price stands on it", async () => {
          const id = (await job())["id"];
          await shop.make("job_lines", { job_id: id, source: "warranty", type: "part", title: "Hub", quantity: 1, price: 80 }, undefined, as("bench"));
          expect(n((await shop.row("jobs", id))["work_total"])).toBe(0);
        });
        it("within the limit go on the job up to it, as the counter; the bench asks the customer through a draft", async () => {
          const row = await job();
          const id = row["id"];
          await ports.counter.update("jobs", String(id), { limit_amount: 50 });
          const r = (await readParts(ports.counter, String(id)))!;
          await addPart(ports.counter, r, { title: "Cable", qty: 2, price: 12, way: "within_limit" });
          expect(await moved(addPart(ports.counter, r, { title: "Lamp", qty: 1, price: 26.01, way: "within_limit" }))).toBe("limit");
          expect((await mine("job_lines", id)).map((l) => [l["title"], l["source"], n(l["gross"])])).toEqual([["Cable", "within_limit", 24]]);
          await askFor(ports.bench, row, { title: "Lamp", quantity: 1 }, newKey());
          await askFor(ports.bench, row, { title: "Lamp", quantity: 1 }, newKey());
          expect((await mine("estimates", id)).map((e) => [e["state"], n(e["lines_count"])])).toEqual([["draft", 1]]);
          const cable = await shop.until(async () => (await mine("job_parts", id)).find((p) => p["title"] === "Cable"), "the part to find", 150_000, 1_000);
          expect(n(cable["qty"])).toBe(2);
          // Not needed after all: it is off the bill.
          await notNeeded(ports.bench, String(cable["id"]));
          expect(n((await shop.row("jobs", id))["work_total"])).toBe(0);
          expect((await shop.row("job_parts", cable["id"]))["state"]).toBe("given_back");
        }, 200_000);
      });

      it("the bench takes back a line of an own draft only, and never one that went out", async () => {
        const id = (await job())["id"];
        const line = async (who: "bench" | "priced") => {
          const made = await beginDraft(ports[who], await read(id, ports[who]), [{ type: "part", title: `Part of the ${who}`, position: 1 }], newKey());
          return (await mine("estimate_lines", id)).find((l) => String(l["estimate_id"]) === String(made["id"]))!;
        };
        const [own, others] = [await line("bench"), await line("priced")];
        const remove = (who: StaffKey, row: Row) => as(who).delete(`${shop.url("estimate_lines")}/${String(row["id"])}`);
        expect((await remove("bench", others)).status).toBeGreaterThanOrEqual(400);
        expect((await remove("bench", own)).status).toBeLessThan(300);
        expect((await mine("estimate_lines", id)).map((l) => l["title"])).toEqual(["Part of the priced"]);
        await ports.counter.update("estimate_lines", String(others["id"]), { price: 10 });
        await ports.counter.update("estimates", String(others["estimate_id"]), { state: "sent" });
        expect((await remove("priced", others)).status).toBe(409);
      });
      it("whoever copies the customer's link reads answers and invoices: the counter and the manager", async () => {
        for (const who of ["counter", "manager"] as const) for (const table of ["approvals", "approval_lines", "estimates", "invoices", "invoice_lines"]) expect((await as(who).get(`${shop.url(table)}?limit=1`)).status, `${who} ${table}`).toBe(200);
        for (const who of ["bench", "priced"] as const) expect((await as(who).get(`${shop.url("invoices")}?limit=1`)).status, who).toBe(403);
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
