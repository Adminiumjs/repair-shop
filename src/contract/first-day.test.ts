/**
 * The first day of a shop, on an Adminium where the app was just installed and nothing else was done: no currency, no hours,
 * no kinds, nobody's sign-in tied to a name. Everybody is signed in with their own role and does their part through the very
 * calls their pages make, from the first look at an empty screen to the item that goes home, paid.
 *
 * The other files begin with a shop that is set up. This one is here because that hid what a real first day trips over.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { idOf, str, yes } from "../data/rows.ts";
import { liveStaff } from "../staff/live.ts";
import { newKey, type StaffPort } from "../staff/port.ts";
import { called, readCalls } from "../staff/ports/calls.ts";
import {
  doQuick, emptyItem, emptyPerson, finishIntake, handOver, newDraft, newProgress, newQuick, owedBy, readHanding, readKinds as readDesk, readProposals, readTaken, readToday, saveDropOff, type Draft, type DraftItem, type Shop as Counter,
} from "../staff/ports/counter.ts";
import { askedOf, beginDraft, draftOf, linesOf, noteAnswer, readEstimates, sendEstimate } from "../staff/ports/estimates.ts";
import { readBilling, readIssued, readReady } from "../staff/ports/money.ts";
import { chooseKinds, hoursOf, missingIn, readSettings, readShop, saveHours, saveMember, saveSettings, setCurrency } from "../staff/ports/setup.ts";
import { putMyself, readMyself, readWishes, sayYes, wishFor } from "../staff/ports/signin.ts";
import { addFinding, checksOfJob, makeReady, myClock, readBoard, readJob, readMine, setCheck, startWork, stopClock, takeJob } from "../staff/ports/workshop.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { DAY, MINUTE, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const n = (v: unknown) => Number(v ?? 0);
const PNG = () => new Blob([Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"))], { type: "image/png" });
const SLOW = 400_000;
const ALL = ["counter", "bench", "priced", "manager", "setup"] as const satisfies readonly StaffKey[];

describe.skipIf(why !== null)(`the first day${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    // Each step stands on the one before it, as the day does.
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "first", PORT_BASE + 176 + i * 4, { bare: true });
      const ports = {} as Record<StaffKey | "owner", StaffPort>;
      const portFor = async (caller: Caller): Promise<StaffPort> => {
        const load = async () => parseStaffConfig(ok(await caller.get("/apps/repairs/staff/surface-config.json")));
        return liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, caller.fetcher());
      };
      const reload = async () => {
        ports.owner = await portFor(shop.owner);
        for (const who of ALL) ports[who] = await portFor(shop.staff[who].caller);
      };
      let desk: Counter;
      const at = { job: "", drop: "", silent: "", tech: "" };
      const lena = `lena.first.${engine}@customers.local`;
      const mails = async (to: string) => ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[]).filter((m) => JSON.stringify(m["to"]).toLowerCase().includes(to));
      const takeIn = async (person: Parameters<typeof emptyPerson>[0], item: Partial<DraftItem>): Promise<Draft> => {
        const kind = desk.kinds.find((k) => k.key === "bike")!;
        const draft = await saveDropOff(ports.counter, newDraft(ports.counter, emptyPerson(person), [emptyItem({ kindId: kind.id, colour: "Red", fault: "The brakes squeak.", ...item })]), desk);
        const [day] = await readProposals(ports.counter, desk.settings);
        await finishIntake(ports.counter, (await readTaken(ports.counter, draft.id!))!, { readyBy: day!.at, limit: null, fee: null, codeRefused: false, signature: PNG(), signedName: draft.person.name, termsVersion: null, notes: [] });
        return draft;
      };

      beforeAll(reload, 120_000);

      it("every page opens on an empty shop, for everybody whose page it is", async () => {
        expect(await readSettings(ports.setup)).toBeNull();
        for (const who of ["counter", "manager"] as const) {
          expect((await readToday(ports[who])).ready, who).toEqual([]);
          expect(await readCalls(ports[who]), who).toEqual([]);
          expect((await readReady(ports[who])).ready, who).toEqual([]);
        }
        for (const who of ["bench", "priced", "manager"] as const) {
          expect((await readMine(ports[who])).free, who).toEqual([]);
          expect(await readBoard(ports[who]), who).toBeDefined();
        }
        for (const who of ["owner", "manager", "setup"] as const) expect(missingIn(await readShop(ports[who])).map((m) => m.key), who).toEqual(expect.arrayContaining(["currency", "kinds", "name", "hours", "bank", "taxid"]));
      });

      it("the owner sets the currency, and whoever sets the shop up does the rest", async () => {
        await setCurrency(ports.owner, "EUR");
        await putMyself(ports.owner, "Olga Owner");
        await chooseKinds(ports.setup, ["bike"]);
        await saveHours(ports.setup, hoursOf([]));
        await saveSettings(ports.setup, {
          shop_name: "Hem & Hub", street: "Gartenweg 3", city: "04229 Leipzig", country: "DE", phone: "0341 0000 77", tax_rate: 19, tax_number: "123/456/78901", transfer_holder: "Hem & Hub", transfer_iban: "DE02120300000000202051",
        });
        for (const [name, atCounter] of [["Cora Counter", true], ["Timo Tech", false]] as const) await saveMember(ports.setup, { name, note: "", atCounter, limit: null, active: true, userId: null }, null);
        await reload();
        expect(ports.counter.currency()).toBe("EUR");
        expect(missingIn(await readShop(ports.setup)).map((m) => m.key)).not.toEqual(expect.arrayContaining(["currency"]));
        const [kinds, settings] = await Promise.all([readDesk(ports.counter, "en-US"), readSettings(ports.counter)]);
        expect(kinds.map((k) => k.key)).toEqual(["bike"]);
        desk = { kinds, settings: settings!, words: { titleOf: (one, k) => `${one.colour ?? ""} ${k.word.toLowerCase()}`.trim(), theirsOf: () => "Rotes Fahrrad", battery: "Battery", key: "Key" } };
      }, SLOW);

      it("a technician says which name is theirs, and works once the manager has said yes", async () => {
        const me = await readMyself(ports.bench);
        const timo = String(me.team.find((p) => p["name"] === "Timo Tech")!["id"]);
        await wishFor(ports.bench, timo);
        const [wish] = await readWishes(ports.manager);
        await sayYes(ports.manager, wish!.row);
        at.tech = timo;
        expect(String((await shop.row("staff", timo))["user_id"])).toBe(shop.staff.bench.id);
      });

      it("the counter takes an item in, and the customer hears of it", async () => {
        const draft = await takeIn({ name: "Lena First", email: lena, phone: "0341 0000 501", language: "de-DE" }, {});
        [at.job, at.drop] = [draft.items[0]!.jobId!, draft.id!];
        const mail = JSON.stringify(await shop.until(async () => (await mails(lena))[0], "the mail that it was received", 150_000, 2_000));
        expect(mail).toMatch(/Hem (&|&amp;) Hub/);
        expect(mail).toContain("Guten Tag Lena First");
        // Its name in the customer's language; the shop's own lists keep theirs.
        expect(mail).toContain("Rotes Fahrrad");
        expect((await shop.row("jobs", at.job))["public_title"]).toBe("Red bike");
      }, SLOW);

      it("the bench takes the job, checks it and writes down what it finds", async () => {
        expect(await takeJob(ports.bench, at.job, at.tech)).toBeNull();
        await startWork(ports.bench, at.job, { clock: true, staffId: at.tech });
        for (const c of (await checksOfJob(ports.bench, at.job)).filter((one) => one.when === "before")) await setCheck(ports.bench, at.job, String(c.item["id"]), "before", "ok");
        await addFinding(ports.bench, at.job, { body: "Brake pads are worn", urgency: "safety" });
        const clock = await myClock(ports.bench);
        if (clock !== null) await stopClock(ports.bench, String(clock["id"]));
        expect((await readJob(ports.bench, at.job))!.findings.map((x) => x["body"])).toEqual(["Brake pads are worn"]);
      }, SLOW);

      it("the counter sends the estimate, and notes the yes", async () => {
        const read = async () => (await readEstimates(ports.counter, at.job, "en-US"))!;
        await beginDraft(ports.counter, await read(), [{ type: "work", title: "Set the brakes", price: 30, quantity: 1, position: 1 }, { type: "part", part_state: "new", title: "Brake pads", price: 19, quantity: 1, position: 2 }], newKey());
        const writing = await read();
        await sendEstimate(ports.counter, { read: writing, draft: draftOf(writing)! });
        const out = await read();
        const estimate = askedOf(out)!;
        await noteAnswer(ports.counter, { estimate, chosen: new Map(linesOf(out, estimate).map((l) => [String(l["id"]), true])), how: "phone", name: "Lena First", staffId: null, message: "", signature: null } as Parameters<typeof noteAnswer>[1], newKey());
        await shop.until(async () => (n((await shop.row("jobs", at.job))["approved_total"]) === 49 ? true : undefined), "the sum that was agreed, both lines of it", 150_000, 2_000);
      }, SLOW);

      it("the bench does the work and says it is ready", async () => {
        await shop.until(async () => ((await ports.bench.rows("job_lines", { where: [{ column: "job_id", op: "eq", value: at.job }] })).length === 2 ? true : undefined), "the agreed work at the bench", 150_000, 2_000);
        for (const p of await shop.rows("job_parts")) if (idOf(p["job_id"]) === at.job) {
          await ports.bench.update("job_parts", String(p["id"]), { here: true });
          await ports.bench.update("job_parts", String(p["id"]), { state: "fitted" });
        }
        await startWork(ports.bench, at.job, { clock: true, staffId: at.tech });
        for (const c of (await checksOfJob(ports.bench, at.job)).filter((one) => one.when === "after")) await setCheck(ports.bench, at.job, String(c.item["id"]), "after", "ok");
        await makeReady(ports.bench, at.job, "repaired");
        expect((await shop.row("jobs", at.job))["state"]).toBe("ready");
        expect((await readToday(ports.counter)).ready.map((r) => [idOf(r.job["id"]), r.toPay])).toEqual([[at.job, 49]]);
      }, SLOW);

      it("the counter hands it over by a transfer, and the invoice by mail is whole", async () => {
        const h = (await readHanding(ports.counter, at.job))!;
        expect(owedBy(h.jobs, h.drop)).toBe(49);
        const progress = newProgress();
        await handOver(ports.counter, h, {
          jobs: h.jobs, way: "bank_transfer", receipt: "", reason: "Pays by bank transfer", staffId: null, isCustomer: true, collectedBy: "", proof: "slip", oldParts: "given", signature: null, feeTitle: "Check fee", back: [],
        }, progress);
        const id = String(progress.invoice!["id"]);
        await shop.later(shop.now() + MINUTE);
        const mail = JSON.stringify(await shop.until(async () => (await mails(lena)).find((m) => /Rechnung/.test(String(m["subject"]))), "the invoice by mail", 150_000, 2_000));
        for (const part of ["Gartenweg 3", "123/456/78901", "Lena First", String((await readIssued(ports.counter, id))!.invoice["number"]), "DE02120300000000202051"]) expect(mail, part).toContain(part);
        expect(mail).toMatch(/49[.,]00/);
        expect((await readReady(ports.counter)).unpaid.map((r) => idOf(r["id"]))).toEqual([id]);
        expect((await readBilling(ports.counter, at.job))!.jobs[0]!.lines.filter((l) => !yes(l.line?.["billed"]))).toEqual([]);
      }, SLOW);

      it("somebody without an address is on the list of whom to call, until somebody ticks it", async () => {
        const draft = await takeIn({ name: "Otto Offline", email: "", phone: "0341 0000 502", language: "en-US" }, { colour: "Blue" });
        at.silent = draft.items[0]!.jobId!;
        // Hearing that it was received needs no call: they stood at the counter.
        expect((await readCalls(ports.counter)).map((c) => c.name)).toEqual([]);
        // A day set again within the second it was first set in is no new day where the database counts in seconds.
        await new Promise((r) => setTimeout(r, 1_500));
        await ports.counter.update("jobs", at.silent, { promised_at: new Date(shop.now() + 6 * DAY).toISOString() });
        const call = await shop.until(async () => (await readCalls(ports.counter)).find((c) => idOf(c.job?.["id"]) === at.silent), "the call that is due", 150_000, 3_000);
        expect([call!.name, call!.phone, call!.says.map((s) => s.what)]).toEqual(["Otto Offline", "0341 0000 502", ["day"]]);
        await called(ports.counter, call!);
        expect(await readCalls(ports.counter)).toEqual([]);
        const ticked = await shop.row("messages", call!.messages[0]);
        expect([yes(ticked["called"]), str(ticked["called_at"]) !== null]).toEqual([true, true]);
      }, SLOW);

      it("a quick job at the counter needs no name, and is called what the shop calls such an item", async () => {
        const kind = desk.kinds[0]!;
        const pack = kind.packages.find((p) => p.quick) ?? kind.packages[0]!;
        const job = await doQuick(ports.counter, { pack, item: kind.word, price: 12, way: "till_receipt", receipt: "0001", person: null, settings: desk.settings }, newQuick());
        const row = await shop.row("jobs", job["id"]);
        expect([row["state"], row["public_title"]]).toEqual(["collected", "Bike"]);
      }, SLOW);
    });
  });
});
