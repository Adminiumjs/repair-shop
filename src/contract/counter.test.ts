/**
 * The counter on a real Adminium, each as the person who does it, through the very calls the pages make: an item taken in,
 * found again, handed back and brought in once more. What a second press, a lost answer or somebody else's role gets is
 * tried here, as the counter and as a technician.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { idOf, num } from "../data/rows.ts";
import { liveStaff } from "../staff/live.ts";
import { newKey, refusalOf } from "../staff/port.ts";
import {
  addPhoto, doQuick, emptyItem, emptyPerson, findItems, finishIntake, findJobs, findPeople, handOver, newDraft, newProgress, newQuick, owedBy, readHanding, readHistory, readKinds, readPast, readProposals, readTaken, readToday, receiptUsed, saveDropOff, speakTo,
  type DraftItem, type HandPlan, type Shop as Counter, type StaffPort,
} from "../staff/ports/counter.ts";
import { readValues, saveValues } from "../staff/ports/fields.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { DAY, NOW, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const n = (value: unknown) => Number(value ?? 0);
const WORDS = (en: string, de: string) => ({ "en-US": en, "de-DE": de });
const PRICES = ["price", "net", "tax", "gross", "total", "net_price", "price_type", "limit_amount", "check_fee_agreed", "approved_total", "work_total", "to_bill", "balance", "open_gross"];
const status = async (work: Promise<unknown>): Promise<number | undefined> => work.then(() => 200, (error: unknown) => refusalOf(error)?.status);
const picture = (type: string) => new Blob([Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"))], { type });

describe.skipIf(why !== null)(`the counter${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "counter", PORT_BASE + 32 + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const ports = {} as Record<"counter" | "bench" | "priced" | "manager", StaffPort>;
      const portOf = async (who: StaffKey): Promise<StaffPort> => {
        const load = async () => parseStaffConfig(ok(await as(who).get("/apps/repairs/staff/surface-config.json")));
        return liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as(who).fetcher());
      };
      let desk: Counter;
      let made = 0;
      const bike = () => desk.kinds.find((k) => k.key === "bike")!;
      const pack = (name: string) => bike().packages.find((p) => p.name === name)!;
      const item = (colour: string, over: Partial<DraftItem> = {}): DraftItem => emptyItem({ kindId: bike().id, colour, fault: "The brakes squeak.", ...over });
      const somebody = () => emptyPerson({ name: `Nora ${String((made += 1))} Counter`, email: `nora.counter.${String(made)}@example.com`, language: "en-US" });
      const mine = async (table: string, column: string, id: unknown) => (await shop.rows(table)).filter((r) => String(r[column]) === String(id));
      /** One item taken in with a package, its work ready to be done. */
      const packed = async (name = "Small service") => {
        const draft = await saveDropOff(ports.counter, newDraft(ports.counter, somebody(), [item("Red", { first: "package", packageId: pack(name).id })]), desk);
        await finishIntake(ports.counter, (await readTaken(ports.counter, draft.id!))!, { readyBy: new Date(shop.now() + DAY).toISOString(), limit: null, fee: null, codeRefused: false, signature: picture("image/png"), signedName: draft.person.name, termsVersion: null, notes: [] });
        return draft;
      };
      /** …and done: it stands on the shelf. */
      const ready = async (name?: string) => {
        const draft = await packed(name);
        const id = draft.items[0]!.jobId!;
        await shop.set("jobs", id, { state: "in_work" }, as("bench"));
        await shop.set("jobs", id, { state: "ready", outcome: "repaired" }, as("bench"));
        return { draft, id };
      };
      const plan = (jobs: readonly Row[], over: Partial<HandPlan> = {}): HandPlan => ({ jobs, way: "till_receipt", receipt: `T-${String((made += 1))}`, reason: "", staffId: null, isCustomer: true, collectedBy: "", proof: "slip", oldParts: "given", signature: null, feeTitle: "Check fee", back: [], ...over });

      beforeAll(async () => {
        const kind = shop.at.bike["id"];
        await shop.make("kind_questions", { kind_id: kind, key: "battery_key", position: 1, text: WORDS("Battery and key here?", "Akku und Schlüssel hier?"), answer: "yes_no" });
        await shop.make("packages", { key: "small", kind_id: kind, name: WORDS("Small service", "Kleine Inspektion"), price: 35, minutes: 30, warranty_months: 24 });
        await shop.make("packages", { key: "tyre", kind_id: kind, name: WORDS("Flat tyre", "Platter Reifen"), price: 12, minutes: 15, warranty_months: 24, quick: true });
        await shop.make("packages", { key: "tube", kind_id: kind, name: WORDS("New tube", "Neuer Schlauch"), price: 19, minutes: 15 }, { package_lines: [{ type: "part", title: WORDS("Inner tube 28", "Schlauch 28"), quantity: 2 }] });
        for (const [at, key, type, on] of [[1, "frame", "text", "item"], [2, "size", "choice", "item"], [3, "mileage", "number", "job"]] as const) await shop.make("kind_fields", { kind_id: kind, key, type, on, position: at, label: WORDS(key, key), ...(type === "choice" ? { choices: [{ key: "s28", label: WORDS("28 inch", "28 Zoll") }] } : {}) });
        for (const who of ["counter", "bench", "priced", "manager"] as const) ports[who] = await portOf(who);
        const [kinds, [settings]] = await Promise.all([readKinds(ports.counter, "en-US"), ports.counter.rows("settings")]);
        desk = { kinds, settings: settings!, words: { titleOf: (one, k) => `${one.colour ?? ""} ${k.word.toLowerCase()}`.trim(), battery: "Battery", key: "Key" } };
      }, 120_000);

      describe("a drop-off", () => {
        it("with three items is one save, and the same save sent twice is one drop-off", async () => {
          const q = bike().questions.find((one) => one.key === "battery_key")!;
          const draft = newDraft(ports.counter, somebody(), [item("Red", { answers: { [q.id]: "yes" }, first: "package", packageId: pack("Small service").id }), item("Blue"), item("Green", { first: "fixed", price: "20", priceFor: "Rear brake" })]);
          const saved = await saveDropOff(ports.counter, draft, desk);
          expect(saved.no).toMatch(/^D-/);
          expect(saved.items.map((one) => one.jobNo)).toEqual([expect.stringMatching(/^R-/), expect.stringMatching(/^R-/), expect.stringMatching(/^R-/)]);
          // The answer was lost: the page has its person and its items, and sends the drop-off again under its key.
          const again = await saveDropOff(ports.counter, { ...saved, id: null, no: null, items: saved.items.map((one) => ({ ...one, jobId: null, jobNo: null })) }, desk);
          expect([again.id, again.no]).toEqual([saved.id, saved.no]);
          expect(await mine("drop_offs", "person_id", saved.person.id)).toHaveLength(1);
          const jobs = await mine("jobs", "drop_off_id", saved.id);
          expect(jobs.map((j) => [j["public_title"], j["customer_short"]])).toEqual([["Red bike", expect.stringMatching(/^Nora /)], ["Blue bike", expect.any(String)], ["Green bike", expect.any(String)]]);
          expect((await mine("accessories", "job_id", jobs[0]!["id"])).map((a) => a["what"])).toEqual(["Battery", "Key"]);
          expect((await mine("job_answers", "job_id", jobs[0]!["id"])).map((a) => a["answer"])).toEqual(["yes"]);
          expect((await mine("job_lines", "job_id", jobs[0]!["id"])).map((l) => [l["title"], n(l["gross"])])).toEqual([["Small service", 35]]);
          expect((await mine("job_lines", "job_id", jobs[2]!["id"])).map((l) => [l["title"], n(l["gross"])])).toEqual([["Rear brake", 20]]);
        });
        it("speaks another language once the customer picks one: their jobs, a package on the slip and they themselves", async () => {
          const saved = await saveDropOff(ports.counter, newDraft(ports.counter, somebody(), [item("Red", { first: "package", packageId: pack("Small service").id }), item("Blue")]), desk);
          const now = await speakTo(ports.counter, (await readTaken(ports.counter, saved.id!))!, "de-DE", desk.kinds, (job) => `${String(job["public_title"])} auf Deutsch`);
          const there = (await readTaken(ports.counter, saved.id!))!;
          for (const taken of [now, there]) {
            expect(taken.jobs.map((j) => [j["language"], j["title_theirs"], j["public_title"]])).toEqual([["de-DE", "Red bike auf Deutsch", "Red bike"], ["de-DE", "Blue bike auf Deutsch", "Blue bike"]]);
            expect([taken.drop["language"], (taken.lines.get(String(taken.jobs[0]!["id"])) ?? []).map((l) => [l["title"], n(l["gross"])])]).toEqual(["de-DE", [["Kleine Inspektion", 35]]]);
          }
          expect(there.person!["language"]).toBe("de-DE");
          // Gone back to and saved again, the package is still the same one.
          await saveDropOff(ports.counter, { ...saved, person: { ...saved.person, language: "de-DE" } }, desk);
          expect((await mine("job_lines", "job_id", there.jobs[0]!["id"])).filter((l) => n(l["live"]) === 1).map((l) => [l["title"], n(l["warranty_months"])])).toEqual([["Kleine Inspektion", 24]]);
          // What it takes from the stock was noted once, and stays noted.
          expect(n((await ports.counter.row("jobs", String(there.jobs[0]!["id"])))!["work_total"])).toBe(35);
        });
        it("two presses at the same moment are one drop-off", async () => {
          const row = await shop.person();
          const key = newKey();
          const send = () => ports.counter.save("drop_offs", { source: "counter", state: "arrived", person_id: row["id"] }, { clientKey: key, children: { jobs: [{ kind_id: bike().id, fault: "x", public_title: "Red bike", customer_short: "Nora C." }] } });
          await Promise.allSettled([send(), send()]);
          await send();
          const drops = await mine("drop_offs", "person_id", row["id"]);
          expect(drops).toHaveLength(1);
          expect(await mine("jobs", "drop_off_id", drops[0]!["id"])).toHaveLength(1);
        });
        it("takes its pictures, a signature and the day, and work that is agreed goes on the list", async () => {
          const draft = await saveDropOff(ports.counter, newDraft(ports.counter, somebody(), [item("Red", { first: "package", packageId: pack("Small service").id }), item("Blue")]), desk);
          const [redJob] = draft.items;
          expect(await addPhoto(ports.counter, redJob!.jobId!, picture("image/png"), "whole.png")).toHaveLength(1);
          expect(await addPhoto(ports.counter, redJob!.jobId!, picture("image/png"), "damage.png")).toHaveLength(2);
          const taken = (await readTaken(ports.counter, draft.id!))!;
          const [day] = await readProposals(ports.counter, desk.settings);
          await finishIntake(ports.counter, taken, { readyBy: day!.at, limit: 50, fee: 25, codeRefused: false, signature: picture("image/png"), signedName: draft.person.name, termsVersion: "3", notes: [] });
          const now = (await readTaken(ports.counter, draft.id!))!;
          expect(now.jobs.map((j) => now.photos.get(String(j["id"]))?.length ?? 0)).toEqual([2, 0]);
          expect(now.signed?.["signed_terms"]).toBe("3");
          expect(now.signed?.["signature"]).toEqual(expect.any(String));
          expect(now.jobs.map((j) => [j["state"], n(j["limit_amount"]), n(j["check_fee_agreed"])])).toEqual([["to_do", 50, 25], ["received", 50, 25]]);
          expect(Date.parse(String(now.jobs[0]!["promised_at"]))).toBe(Date.parse(day!.at));
        });
        it("writes the shop's own fields on the item and on the job, which the bench may change, and finds the item by them", async () => {
          const field = (label: string) => bike().fields.find((f) => f.label === label)!.id;
          const draft = await saveDropOff(ports.counter, newDraft(ports.counter, somebody(), [item("Green", { values: { [field("frame")]: "WTU 77001", [field("size")]: "s28", [field("mileage")]: "1240" } })]), desk);
          const [itemId, jobId] = [draft.items[0]!.itemId!, draft.items[0]!.jobId!];
          const past = (await readHistory(ports.bench, itemId))!;
          expect(past.values.map((v) => [idOf(v["item_id"]), idOf(v["job_id"]), v["value"]]).sort()).toEqual([[itemId, null, "WTU 77001"], [itemId, null, "s28"], [null, jobId, "1240"]].sort());
          await saveValues(ports.bench, { item_id: itemId }, bike().fields, { [field("frame")]: "WTU 77002", [field("size")]: "" });
          await saveDropOff(ports.counter, draft, desk);
          // The page still said the old number, and whoever saves it means it.
          expect((await readValues(ports.counter, { item_id: itemId })).map((v) => v["value"]).sort()).toEqual(["WTU 77001", "s28"]);
          expect((await findItems(ports.counter, "77001")).map((h) => String(h.item["id"]))).toEqual([itemId]);
        });
        it("brings the part a package takes: noted on the job, not billed beside it, and given back with the package", async () => {
          const draft = await saveDropOff(ports.counter, newDraft(ports.counter, somebody(), [item("White", { first: "package", packageId: pack("New tube").id })]), desk);
          const id = draft.items[0]!.jobId!;
          const parts = async () => (await mine("job_parts", "job_id", id)).map((p) => [p["title"], p["state"], n(p["qty"]), n(p["missing"]), p["job_line_id"] ?? null]);
          expect(await parts()).toEqual([["Inner tube 28", "typed", 2, 0, null]]);
          expect((await mine("job_lines", "job_id", id)).map((l) => [l["title"], n(l["gross"])])).toEqual([["New tube", 19]]);
          await saveDropOff(ports.counter, { ...draft, items: [{ ...draft.items[0]!, packageId: pack("Small service").id }] }, desk);
          expect(await parts()).toEqual([["Inner tube 28", "given_back", 2, 0, null]]);
          expect((await mine("job_lines", "job_id", id)).filter((l) => n(l["live"]) === 1).map((l) => l["title"])).toEqual(["Small service"]);
          // And back again, as somebody who cannot decide does.
          await saveDropOff(ports.counter, { ...draft, items: [{ ...draft.items[0]!, packageId: pack("New tube").id }] }, desk);
          const taken = (await readTaken(ports.counter, String(draft.id)))!;
          expect([taken.lines.get(id)!.map((l) => l["title"]), n((await shop.row("jobs", id))["work_total"])]).toEqual([["New tube"], 19]);
        });
        it("gives no line a warranty under 24 months, by whoever and by any door", async () => {
          // While it is taken in: later a line comes from an estimate.
          const id = (await shop.dropOff()).jobs[0]!["id"];
          const line = { source: "agreed", type: "work", title: "Bell", price: 5, quantity: 1 };
          for (const who of [shop.owner, as("counter"), as("manager")]) {
            expect((await shop.save(who, "job_lines", { job_id: id, ...line, warranty_months: 12 })).status).toBe(422);
            expect((await shop.save(who, "estimates", { job_id: id }, { estimate_lines: [{ position: 0, type: "work", title: "Bell", quantity: 1, price: 5, warranty_months: 0 }] })).status).toBe(422);
          }
          const bell = await shop.make("job_lines", { job_id: id, ...line, warranty_months: 36 }, undefined, as("counter"));
          expect((await shop.change(as("counter"), "job_lines", bell["id"], { warranty_months: 6 })).status).toBe(422);
          for (const who of [shop.owner, as("counter"), as("manager")]) expect((await shop.change(who, "job_lines", bell["id"], { warranty_months: 24 })).status).toBe(422);
          // What was only looked at has none to give: the job goes by its work.
          await shop.make("job_lines", { job_id: id, source: "agreed", type: "check", title: "Looked at", price: 0, quantity: 1, warranty_months: 60 }, undefined, as("counter"));
          expect(n((await shop.row("jobs", id))["warranty_months"])).toBe(36);
        });
        it("keeps the warranty that was agreed: before and after the item is handed over it may grow, and shrinks for nobody", async () => {
          const { id } = await ready();
          const line = async () => (await mine("job_lines", "job_id", id))[0]!;
          const less = async (months: number) => {
            for (const who of [shop.owner, as("counter"), as("manager")]) {
              const tried = await shop.change(who, "job_lines", (await line())["id"], { warranty_months: months });
              expect([tried.status, JSON.stringify(tried.body).includes("ONLY_LATER")], JSON.stringify(tried.body)).toEqual([422, true]);
            }
          };
          await shop.set("job_lines", (await line())["id"], { warranty_months: 30 }, as("counter"));
          await less(24);
          const h = (await readHanding(ports.counter, id))!;
          await handOver(ports.counter, h, plan(h.jobs), newProgress());
          expect((await shop.row("jobs", id))["state"]).toBe("collected");
          await less(24);
          await shop.set("job_lines", (await line())["id"], { warranty_months: 36 }, as("manager"));
          await less(30);
          // A day of its own cannot be sent along to get round it.
          expect((await shop.change(shop.owner, "job_lines", (await line())["id"], { warranty_months: 24, promised_until: "2099-01-01" })).status).toBe(422);
          expect(n((await line())["warranty_months"])).toBe(36);
        });
        it("is not a technician's to write", async () => {
          expect(await status(ports.bench.save("drop_offs", { source: "counter", state: "arrived" }))).toBe(403);
          expect(await status(ports.bench.save("people", { name: "Nobody", email: "nobody@example.com" }))).toBe(403);
        });
      });

      describe("finding", () => {
        it("a customer by a few letters or a phone, a job by its number, its customer and its item", async () => {
          const draft = await packed();
          const person = await shop.person(as("counter"), { name: "Lore Lorbeer", phone: "0341 0000 771" });
          expect((await findPeople(ports.counter, "lorb")).map((h) => String(h.person["id"]))).toEqual([String(person["id"])]);
          expect((await findPeople(ports.counter, "0341 0000771")).map((h) => String(h.person["id"]))).toEqual([String(person["id"])]);
          const no = draft.items[0]!.jobNo!;
          for (const said of [no, no.toLowerCase(), draft.no!, draft.person.name]) expect((await findJobs(ports.counter, said)).open.map((j) => j["number"]), said).toContain(no);
        });
        it("lets a technician without prices look by number, item and short name, and by nothing that is a customer's", async () => {
          const draft = await packed();
          const no = draft.items[0]!.jobNo!;
          for (const said of [no, draft.no!, "red bike", "Nora C"]) expect((await findJobs(ports.bench, said)).open.map((j) => j["number"]), said).toContain(no);
          expect((await findJobs(ports.bench, draft.person.email)).open).toEqual([]);
          const hits = [...(await findJobs(ports.bench, no)).open, ...(await ports.bench.rows("drop_offs"))];
          const keys = new Set(hits.flatMap((row) => Object.keys(row)));
          for (const hidden of [...PRICES, "new_name", "new_phone", "new_email", "reach_phone", "reach_email", "owner_name"]) expect([...keys], hidden).not.toContain(hidden);
          // Nor can such a column be asked about: an answer of "one hit" would tell it.
          for (const [table, column] of [["drop_offs", "new_phone"], ["drop_offs", "reach_phone"], ["jobs", "limit_amount"], ["job_lines", "price"]] as const) {
            expect(await status(ports.bench.rows(table, { where: [{ column, op: "not_null" }] })), `${table}.${column}`).toBeGreaterThanOrEqual(400);
          }
        });
        it("gives a technician without prices the work and no price, no name and no way to reach anybody", async () => {
          const draft = await packed();
          const itemId = draft.items[0]!.itemId!;
          const seen = (await readHistory(ports.bench, itemId))!;
          expect(seen.person).toBeNull();
          expect(seen.jobs.map((j) => j.job["number"])).toEqual([draft.items[0]!.jobNo]);
          expect(seen.jobs[0]!.lines.map((l) => l["title"])).toEqual(["Small service"]);
          const keys = new Set([seen.item, ...seen.jobs.flatMap((j) => [j.job, ...j.lines])].flatMap((r) => Object.keys(r)));
          for (const hidden of PRICES) expect([...keys], hidden).not.toContain(hidden);
          const text = JSON.stringify(await Promise.all(["jobs", "drop_offs", "items"].map((t) => ports.bench.rows(t))));
          expect(text).not.toContain(draft.person.email);
          expect(text).not.toContain(draft.person.name);
          for (const table of ["people", "invoices", "payments", "messages"]) expect(await status(ports.bench.rows(table)), table).toBe(403);
          // One who sees prices sees the work's, and still no customer.
          expect(n((await readHistory(ports.priced, itemId))!.jobs[0]!.lines[0]!["gross"])).toBe(35);
          expect(await status(ports.priced.rows("people"))).toBe(403);
        });
      });

      describe("a handover", () => {
        it("is an invoice, its payment and the item, and a second try adds nothing", async () => {
          const { id } = await ready();
          const h = (await readHanding(ports.counter, id))!;
          expect(owedBy(h.jobs, h.drop, h.fees)).toBe(35);
          const progress = newProgress();
          const p = plan(h.jobs, { receipt: "0317" });
          await handOver(ports.counter, h, p, progress);
          // Every answer was lost: the same keys, from the start.
          await handOver(ports.counter, h, p, { keys: progress.keys }).catch(() => undefined);
          const after = (await readHanding(ports.counter, id))!;
          expect(after.job["state"]).toBe("collected");
          expect(after.invoices.map((one) => [n(one["total"]), n(one["balance"])])).toEqual([[35, 0]]);
          expect(await mine("payments", "invoice_id", after.invoices[0]!["id"])).toHaveLength(1);
          expect(await mine("handovers", "job_id", id)).toHaveLength(1);
          expect(await receiptUsed(ports.counter, "0317")).toBe(after.invoices[0]!["number"]);
        });
        it("with a debt needs a reason and a name, and leaves the sum open", async () => {
          const { id } = await ready();
          const h = (await readHanding(ports.counter, id))!;
          const progress = newProgress();
          expect(await status(handOver(ports.counter, h, plan(h.jobs, { way: "not" }), progress))).toBeGreaterThanOrEqual(400);
          expect((await shop.row("jobs", id))["state"]).toBe("ready");
          const reason = { way: "not" as const, reason: "Pays on Friday" };
          await handOver(ports.counter, h, plan(h.jobs, { ...reason, staffId: String(shop.staff.manager.row["id"]) }), progress);
          const after = (await readHanding(ports.counter, id))!;
          expect(after.job["state"]).toBe("collected");
          expect(after.handover).toMatchObject({ unpaid_reason: "Pays on Friday" });
          expect(n(after.handover!["open_amount"])).toBe(35);
          expect(after.invoices.map((one) => n(one["balance"]))).toEqual([35]);
        });
        it("is not a technician's, and only a ready item goes", async () => {
          const { id } = await ready();
          expect(await status(ports.bench.save("handovers", { job_id: id, proof: "slip", old_parts: "none" }))).toBe(403);
          const draft = await packed();
          expect(await status(ports.counter.save("handovers", { job_id: draft.items[0]!.jobId, proof: "slip", old_parts: "none" }))).toBeGreaterThanOrEqual(400);
        });
      });

      it("a quick job is work, invoice, payment and handover, once for each time it is done", async () => {
        const progress = newQuick();
        const quick = { pack: pack("Flat tyre"), item: "Bike", price: 12, way: "till_receipt" as const, receipt: "0399", person: null, settings: desk.settings };
        const job = await doQuick(ports.counter, quick, progress);
        const again = await doQuick(ports.counter, quick, { keys: progress.keys });
        expect(again["id"]).toBe(job["id"]);
        const id = String(job["id"]);
        expect(await shop.row("jobs", id)).toMatchObject({ state: "collected" });
        expect(await mine("handovers", "job_id", id)).toHaveLength(1);
        const invoices = await mine("invoices", "job_id", id);
        expect(invoices.map((one) => [n(one["total"]), n(one["balance"])])).toEqual([[12, 0]]);
        expect(await status(doQuick(ports.bench, quick, newQuick()))).toBe(403);
      });

      it("a comeback under warranty costs nothing, stands beside the first job, and takes that job's word for the last day", async () => {
        const { id, draft } = await ready();
        const h = (await readHanding(ports.counter, id))!;
        await handOver(ports.counter, h, plan(h.jobs), newProgress());
        const past = (await readPast(ports.counter, id))!;
        expect(num(past.lines[0]!["warranty_months"])).toBe(24);
        const again = await saveDropOff(ports.counter, newDraft(ports.counter, draft.person, [item("Red", { itemId: draft.items[0]!.itemId, title: "Red bike", comebackOf: id, warranty: true, again: ["Small service"], technicianId: String(shop.staff.bench.row["id"]) })]), desk);
        const back = await shop.row("jobs", again.items[0]!.jobId);
        expect(back).toMatchObject({ comeback_of: Number(id), technician_id: shop.staff.bench.row["id"] });
        expect(Boolean(back["warranty_case"])).toBe(true);
        expect((await mine("job_lines", "job_id", back["id"])).map((l) => [l["source"], n(l["gross"])])).toEqual([["warranty", 0]]);
        expect((await readHistory(ports.counter, draft.items[0]!.itemId!))!.jobs.map((j) => String(j.job["id"]))).toEqual([String(back["id"]), id]);
      });

      it("whoever booked is let in once, though two devices do it", async () => {
        const booking = await shop.make("drop_offs", { state: "booked", source: "online", slot_at: "2027-03-10T08:00:00.000Z", new_name: "Hanna Muster", new_email: "hanna.muster@example.com", kind_id: bike().id, fault_words: "yearly service" });
        // The next morning, at the counter.
        await shop.later(NOW + DAY);
        ports.counter = await portOf("counter");
        expect((await readToday(ports.counter)).coming.map((d) => String(d["id"]))).toContain(String(booking["id"]));
        const person = emptyPerson({ name: "Hanna Muster", email: "hanna.muster@example.com" });
        const draft = newDraft(ports.counter, person, [item("Red")], String(booking["id"]));
        const saved = await saveDropOff(ports.counter, draft, desk);
        await saveDropOff(ports.counter, { ...saved, id: null, items: saved.items.map((one) => ({ ...one, jobId: null })) }, desk);
        expect(saved.id).toBe(String(booking["id"]));
        expect(await shop.row("drop_offs", booking["id"])).toMatchObject({ state: "arrived", new_name: null, new_email: null });
        expect(await mine("jobs", "drop_off_id", booking["id"])).toHaveLength(1);
      });
    });
  });
});
