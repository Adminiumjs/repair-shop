/**
 * What the bench does on a real Adminium, each as the person who does it and through the same port their screens use: what a
 * technician without prices can never come by, a job taken, two clocks on one, the checks before Ready, and a code nobody
 * keeps yet.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { refusalOf } from "../staff/port.ts";
import { liveStaff } from "../staff/live.ts";
import type { StaffPort } from "../staff/port.ts";
import { addFinding, addNote, codeOf, firstOpen, fitPart, makeReady, moveJob, myClock, openChecks, readBoard, readJob, readMine, sendPhoto, setCheck, showCode, startWork, stopClock, takeJob, toldOf, workedMinutes } from "../staff/ports/workshop.ts";
import { ENGINES, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { MINUTE, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

/** Every column with money in it that the bench without prices must not come by, in any table it reads. */
const MONEY = ["price", "net", "tax", "gross", "total", "amount", "net_price", "price_type", "limit_amount", "approved_total", "limit_total", "work_total", "to_bill", "max_price", "check_fee", "loan_cost", "deposit", "billed", "paid", "balance", "approved_net", "live_gross", "agreed_gross", "limit_gross", "price_from", "open_amount"];
const WORDS = (en: string, de: string) => ({ "en-US": en, "de-DE": de });
const status = async (work: Promise<unknown>): Promise<number | undefined> => work.then(() => 200, (error: unknown) => refusalOf(error)?.status);

describe.skipIf(why !== null)(`the bench${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "workshop", PORT_BASE + 48 + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const team = (who: StaffKey): string => String(shop.staff[who].row["id"]);
      const ports = {} as Record<"bench" | "priced" | "counter" | "manager", StaffPort>;
      const items: Row[] = [];
      const open = async (who: StaffPort, id: unknown) => (await readJob(who, String(id)))!;
      const clocksOf = async (id: unknown) => (await shop.rows("times")).filter((t) => String(t["job_id"]) === String(id));
      /** A job that may be worked on. */
      const workable = async (): Promise<Row> => {
        const { jobs } = await shop.dropOff(null, [{ price_type: "warranty", children: { job_lines: [{ type: "work", title: "Large service", quantity: 1, price: 89, source: "package" }] } }]);
        return jobs[0]!;
      };

      beforeAll(async () => {
        for (const who of ["bench", "priced", "counter", "manager"] as const) {
          const load = async () => parseStaffConfig(ok(await as(who).get("/apps/repairs/staff/surface-config.json")));
          ports[who] = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as(who).fetcher());
        }
        const list = await shop.make("checklists", { key: "bike_after", kind_id: shop.at.bike["id"], when: "after", name: WORDS("Before it goes back", "Vor der Rückgabe") });
        items.push(await shop.make("checklist_items", { checklist_id: list["id"], key: "gears", position: 0, text: WORDS("Gears", "Schaltung") }));
        items.push(await shop.make("checklist_items", { checklist_id: list["id"], key: "brake_test", position: 1, text: WORDS("Brake test", "Bremsprobe"), safety: true }));
      }, 120_000);

      describe("prices", () => {
        let job: Row;
        beforeAll(async () => {
          job = await workable();
          await shop.estimate(job, [{ title: "Chain", price: 4711 }]);
        }, 60_000);
        it("no list and no row the bench reads carries one", async () => {
          for (const table of ["jobs", "job_lines", "job_parts", "estimates", "estimate_lines", "approvals", "approval_lines", "drop_offs", "packages", "package_lines", "handovers"]) {
            const list = await as("bench").get<{ data: Row[] }>(`${shop.url(table)}?limit=200`);
            if (list.status === 403) continue;
            for (const row of ok(list).data) for (const column of MONEY) expect(Object.keys(row), `${table}.${column}`).not.toContain(column);
          }
          const read = await open(ports.bench, job["id"]);
          expect(read.lines.map((l) => l["title"])).toContain("Large service");
          expect(read.takenIn?.["taken_in_by"]).toBe("Counter person");
          expect(JSON.stringify(read)).not.toMatch(/4711|"(gross|total|net|price|limit_amount)":/);
          expect(JSON.stringify(await readBoard(ports.bench))).not.toMatch(/"(work_total|limit_amount|to_bill|price_type)":/);
          expect(JSON.stringify(await readMine(ports.bench))).not.toMatch(/"(work_total|limit_amount|to_bill|price_type)":/);
        });
        it("nor can it be asked for by name, sorted by, filtered on or found in a search", async () => {
          const url = shop.url("estimate_lines");
          for (const query of ["select=id,price", "order=price.desc", `where=${encodeURIComponent(JSON.stringify({ and: [{ column: "price", op: "gt", value: 4000 }] }))}`, `agg=${encodeURIComponent(JSON.stringify([{ fn: "sum", column: "price" }]))}`]) {
            const reply = await as("bench").get(`${url}?${query}`);
            expect(reply.status === 200 ? JSON.stringify(reply.body) : "", query).not.toMatch(/4711|"price"/);
            if (!query.startsWith("select")) expect(reply.status, query).toBeGreaterThanOrEqual(400);
          }
          expect(JSON.stringify((await as("bench").get(`${url}?q=4711`)).body)).not.toContain("4711");
          expect(JSON.stringify((await as("bench").get("/api/v1/search?q=4711")).body)).not.toMatch(/"price"|4711\.|:4711/);
        });
        it("nor taken away in a file", async () => {
          for (const table of ["jobs", "job_lines", "estimate_lines", "estimates"]) {
            const asked = await as("bench").post("/api/v1/exports", { connectionId: shop.connection(), source: { kind: "table", ref: shop.ids()[table], query: {} }, format: "csv" });
            expect([401, 403], `${table}: ${JSON.stringify(asked.body).slice(0, 300)}`).toContain(asked.status);
          }
        });
        it("nor come back from what they write themselves", async () => {
          const line = await shop.save(as("bench"), "estimate_lines", { estimate_id: (await shop.rows("estimates"))[0]!["id"], title: "Grips", quantity: 1, price: 24 });
          expect(line.status).toBeGreaterThanOrEqual(400);
          const planned = ok(await shop.change(as("bench"), "jobs", job["id"], { planned_minutes: 90 })).data;
          for (const column of MONEY) expect(Object.keys(planned), column).not.toContain(column);
        });
        it("the technician with prices and the counter read them on the same screen", async () => {
          for (const who of ["priced", "counter"] as const) expect(Number((await open(ports[who], job["id"])).lines[0]!["gross"]), who).toBe(89);
        });
      });

      describe("a job", () => {
        it("is taken by whoever is quicker, and the other is told whose it is", async () => {
          const job = await workable();
          const id = String(job["id"]);
          expect((await readMine(ports.bench)).free.map((j) => String(j["id"]))).toContain(id);
          expect(await takeJob(ports.bench, id, team("bench"))).toBeNull();
          expect(await takeJob(ports.priced, id, team("priced"))).toBe("Technician person");
          expect(String((await shop.row("jobs", id))["technician_id"])).toBe(team("bench"));
          // In the same moment: one of them has it, and both know who.
          const both = String((await workable())["id"]);
          const said = await Promise.all([takeJob(ports.bench, both, team("bench")), takeJob(ports.priced, both, team("priced"))]);
          expect(said.filter((name) => name === null)).toHaveLength(1);
          expect(String((await shop.row("jobs", both))["technician_id"])).toBe(said[0] === null ? team("bench") : team("priced"));
          expect((await readMine(ports.bench)).next.map((j) => String(j["id"]))).toContain(id);
        });
        it("has two clocks at once, one for each technician, and one press makes one clock", async () => {
          const job = await workable();
          const id = String(job["id"]);
          await shop.set("jobs", id, { state: "to_do" }, as("counter"));
          await Promise.all([startWork(ports.bench, id, { clock: true, staffId: team("bench") }), startWork(ports.bench, id, { clock: true, staffId: team("bench") })]);
          await startWork(ports.priced, id, { clock: true, staffId: team("priced") });
          expect((await shop.row("jobs", id))["state"]).toBe("in_work");
          expect(String((await shop.row("jobs", id))["technician_id"])).toBe(team("bench"));
          const clocks = await clocksOf(id);
          expect(clocks.map((c) => String(c["user_id"])).sort()).toEqual([shop.staff.bench.id, shop.staff.priced.id].sort());
          // A second one of the same person is refused by Adminium itself, whatever a screen does.
          expect((await shop.save(as("bench"), "times", { job_id: id, started_at: new Date(shop.now()).toISOString() })).status).toBeGreaterThanOrEqual(400);
          // Nobody stops the other's by mistake: theirs is their own.
          await shop.later(shop.now() + 30 * MINUTE);
          await stopClock(ports.bench, String((await myClock(ports.bench))!["id"]), new Date(shop.now()).toISOString());
          const after = await clocksOf(id);
          expect(after.filter((c) => c["stopped_at"] === null).map((c) => String(c["user_id"]))).toEqual([shop.staff.priced.id]);
          expect(Math.round(workedMinutes(after, shop.now()))).toBeGreaterThanOrEqual(59);
          expect(Math.round(workedMinutes(after, shop.now()))).toBeLessThanOrEqual(61);
          await stopClock(ports.priced, String((await myClock(ports.priced))!["id"]), new Date(shop.now()).toISOString());
        });
        it("stops the clock on the last job when the next one is started", async () => {
          const [one, two] = [await workable(), await workable()];
          for (const job of [one, two]) await shop.set("jobs", job["id"], { state: "to_do" }, as("counter"));
          await startWork(ports.bench, String(one["id"]), { clock: true, staffId: team("bench") });
          await startWork(ports.bench, String(two["id"]), { clock: true, staffId: team("bench") });
          expect((await clocksOf(one["id"])).every((c) => c["stopped_at"] !== null)).toBe(true);
          expect(String((await myClock(ports.bench))!["job_id"])).toBe(String(two["id"]));
          await stopClock(ports.bench, String((await myClock(ports.bench))!["id"]));
        });
        it("keeps a finding with its photo, a note, and a part ticked as fitted", async () => {
          const job = await workable();
          const id = String(job["id"]);
          const finding = await addFinding(ports.bench, id, { body: "Brake disc below 1.8 mm", urgency: "safety" });
          const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
          await sendPhoto(ports.bench, id, new Blob([png], { type: "image/png" }), "disc.png", { findingId: String(finding["id"]) });
          await addNote(ports.bench, id, "Bell is loose");
          const part = await shop.make("job_parts", { job_id: id, title: "Brake pads", qty: 1, state: "reserved", here: true }, undefined, as("bench"));
          await fitPart(ports.bench, String(part["id"]));
          const read = await open(ports.bench, id);
          expect(read.findings.map((f) => [f["body"], f["urgency"]])).toEqual([["Brake disc below 1.8 mm", "safety"]]);
          expect(read.photos).toHaveLength(1);
          expect(read.notes.map((n) => n["body"])).toEqual(["Bell is loose"]);
          expect(read.parts.map((p) => p["state"])).toEqual(["fitted"]);
        });
      });

      describe("ready", () => {
        it("is refused while a safety check is open, by the screen and by Adminium, and goes once it is done", async () => {
          const job = await workable();
          const id = String(job["id"]);
          await shop.set("jobs", id, { state: "to_do" }, as("counter"));
          await startWork(ports.bench, id, { clock: true, staffId: team("bench") });
          await setCheck(ports.bench, id, String(items[0]!["id"]), "after", "ok");
          expect(await status(makeReady(ports.bench, id, "repaired"))).toBe(409);
          const read = await open(ports.bench, id);
          expect(openChecks(read.checks)).toHaveLength(1);
          expect(firstOpen(read.checks)!.safety).toBe(true);
          expect((await shop.change(as("bench"), "jobs", id, { state: "ready", outcome: "repaired" })).status).toBeGreaterThanOrEqual(400);
          expect((await shop.row("jobs", id))["state"]).toBe("in_work");
          await setCheck(ports.bench, id, String(items[1]!["id"]), "after", "ok");
          await makeReady(ports.bench, id, "repaired");
          const done = await shop.row("jobs", id);
          expect([done["state"], done["outcome"]]).toEqual(["ready", "repaired"]);
          expect((await clocksOf(id)).every((c) => c["stopped_at"] !== null)).toBe(true);
        });
        it("waits until the customer is told that something is not safe, and what was said stays with the job", async () => {
          const job = await workable();
          const id = String(job["id"]);
          await shop.set("jobs", id, { state: "to_do" }, as("counter"));
          await startWork(ports.bench, id, { clock: false, staffId: team("bench") });
          await setCheck(ports.bench, id, String(items[0]!["id"]), "after", "ok");
          await setCheck(ports.bench, id, String(items[1]!["id"]), "after", "not_ok");
          expect(await status(makeReady(ports.bench, id, "repaired"))).toBe(409);
          expect((await shop.row("jobs", id))["state"]).toBe("in_work");
          await makeReady(ports.bench, id, "repaired", [{ itemId: String(items[1]!["id"]), words: "By phone, new pads refused" }]);
          expect((await shop.row("jobs", id))["state"]).toBe("ready");
          // The counter hands it over and reads there what the customer knows, and who wrote it.
          const read = await open(ports.counter, id);
          expect(read.checks.map(toldOf).filter((words) => words !== null)).toEqual(["By phone, new pads refused"]);
          expect(read.checks.map((c) => c.row?.["told_by"] ?? null)).toContain("Technician person");
          // Back on the bench and looked at again: what was said was about the answer before.
          await moveJob(ports.counter, read.job, "in_work");
          await setCheck(ports.bench, id, String(items[1]!["id"]), "after", "ok");
          await setCheck(ports.bench, id, String(items[1]!["id"]), "after", "not_ok");
          expect(await status(makeReady(ports.bench, id, "repaired"))).toBe(409);
          expect((await shop.change(as("bench"), "jobs", id, { state: "ready", outcome: "repaired" })).status).toBeGreaterThanOrEqual(400);
          expect(await status(makeReady(ports.bench, id, "declined"))).toBe(409);
          expect((await shop.row("jobs", id))["state"]).toBe("in_work");
        });
        it("needs no check for what cannot be repaired", async () => {
          const job = await workable();
          await shop.set("jobs", job["id"], { state: "to_do" }, as("counter"));
          await startWork(ports.priced, String(job["id"]), { clock: false, staffId: team("priced") });
          await makeReady(ports.priced, String(job["id"]), "not_repairable");
          expect((await shop.row("jobs", job["id"]))["state"]).toBe("ready");
        });
        it("is taken back by the counter, who names the state they saw, and by no technician", async () => {
          const job = await workable();
          await shop.set("jobs", job["id"], { state: "to_do" }, as("counter"));
          await startWork(ports.priced, String(job["id"]), { clock: false, staffId: null });
          await makeReady(ports.priced, String(job["id"]), "returned_as_is");
          const ready = (await ports.counter.row("jobs", String(job["id"])))!;
          expect(await status(moveJob(ports.priced, ready, "in_work"))).toBe(403);
          await moveJob(ports.counter, ready, "in_work");
          expect((await shop.row("jobs", job["id"]))["state"]).toBe("in_work");
        });
        it("answers one check once, however often it is pressed", async () => {
          const job = await workable();
          const press = (port: StaffPort) => setCheck(port, String(job["id"]), String(items[0]!["id"]), "after", "ok");
          await Promise.all([press(ports.bench), press(ports.bench), press(ports.priced)]);
          expect((await shop.rows("job_checks")).filter((c) => String(c["job_id"]) === String(job["id"]))).toHaveLength(1);
        });
      });

      it("keeps no code yet, and says so to everybody", async () => {
        const job = await workable();
        for (const who of ["bench", "counter", "manager"] as const) {
          expect((await codeOf(ports[who], job, "en-US")).state, who).toBe("notKept");
          expect(await showCode(ports[who], job, "Somebody"), who).toBeNull();
        }
        expect(await shop.rows("sealed_codes")).toHaveLength(0);
      });
    });
  });
});
