/**
 * A job's parts and the shop's stock on a real Adminium, each as the person who does it: set aside as the part is asked
 * for, ordered where it is missing, taken from the shelf as it is fitted, and given back when the job is called off. And
 * the same shop when Inventory is switched off, or not there at all.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import { newKey } from "../staff/port.ts";
import { doQuick, newQuick, readKinds } from "../staff/ports/counter.ts";
import { addPart, notNeeded, placeOf, readParts, setHere, todayAt, type StaffPort } from "../staff/ports/estimates.ts";
import { askAgain, findStock, fitPart } from "../staff/ports/stock.ts";
import { ENGINES, missingAddOns, ok, type Caller, type Engine } from "../testing/contract-harness.ts";
import { MINUTE, PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const n = (value: unknown) => Number(value ?? 0);
const yes = (value: unknown) => value === true || n(value) === 1;
const skipped = why ?? missingAddOns("inventory");
const WHO = ["counter", "bench", "priced", "manager", "setup"] as const satisfies readonly StaffKey[];
type Ports = Record<(typeof WHO)[number], StaffPort>;

async function portsOf(shop: ReturnType<typeof shopOn>): Promise<Ports> {
  const ports = {} as Ports;
  for (const who of WHO) {
    const caller: Caller = shop.staff[who].caller;
    const load = async () => parseStaffConfig(ok(await caller.get("/apps/repairs/staff/surface-config.json")));
    ports[who] = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, caller.fetcher());
  }
  return ports;
}

describe.skipIf(skipped !== null)(`parts from the stock${skipped === null ? "" : `, skipped: ${skipped}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, { timeout: 300_000 }, () => {
      const shop = shopOn(engine as Engine, "parts", PORT_BASE + 224 + i * 4, { addOns: ["inventory"] });
      let ports: Ports;
      let shelf: Row;
      let supplier: Row;
      let unit: unknown;

      const item = async (name: string, more: Row = {}) => String((await shop.make("inventory/items", { name, unit_id: unit, ...more }))["id"]);
      /** Goods booked in, as the Receive page does it. */
      const book = async (itemId: string, qty: number) => {
        const receipt = await shop.make("inventory/receipts", { place_id: shelf["id"], kind: "opening" });
        const line = await shop.make("inventory/receipt_lines", { receipt_id: receipt["id"], item_id: Number(itemId), qty_typed: qty, unit_cost: "5.00" });
        await shop.set("inventory/receipts", receipt["id"], { status: "posting" });
        await shop.set("inventory/receipt_lines", line["id"], { status: "posted" });
        await shop.set("inventory/receipts", receipt["id"], { status: "posted" });
      };
      const point = async (itemId: string) => (await shop.rows("inventory/stock_points")).find((p) => String(p["item_id"]) === itemId);
      const stock = async (itemId: string) => { const p = await point(itemId); return [n(p?.["on_hand"]), n(p?.["available"])]; };
      const job = async (): Promise<Row> => (await shop.dropOff()).jobs[0]!;
      /** A part of the stock put on a job from the bench, under warranty so that nobody has to be asked. */
      const wants = async (itemId: string, title: string, qty = 1, jobId?: unknown, by: StaffPort = ports.bench) => {
        const id = String(jobId ?? (await job())["id"]);
        await addPart(by, (await readParts(by, id))!, { title, qty, price: 0, way: "warranty", itemId });
        const part = await shop.until(async () => (await shop.rows("job_parts")).find((p) => String(p["job_id"]) === id && p["title"] === title), `${title} on the list`, 150_000, 500);
        return { job: id, part: String(part["id"]) };
      };
      const says = (part: string, state: string) => shop.until(async () => { const p = await shop.row("job_parts", part); return p["part_state"] === state ? p : undefined; }, `the stock to say "${state}"`, 150_000, 500);
      const at = async (part: string) => placeOf((await ports.bench.row("job_parts", part))!, todayAt(ports.bench)).at;

      beforeAll(async () => {
        ports = await portsOf(shop);
        unit = (await shop.rows("inventory/units"))[0]!["id"];
        shelf = (await shop.rows("inventory/places"))[0] ?? (await shop.make("inventory/places", { name: "Shelf" }));
        const [settings] = await shop.rows("inventory/settings");
        await shop.set("inventory/settings", settings!["id"], { default_place_id: shelf["id"] });
        supplier = await shop.make("inventory/suppliers", { name: "Radteile Nord" });
      }, 120_000);

      it("is found by a few letters by everybody who puts a part on a job, with how many are free and never what it cost", async () => {
        const id = await item("Brake pads B01S", { sku: "B01S" });
        await book(id, 4);
        for (const who of WHO) {
          expect(await findStock(ports[who], "brake pa"), who).toEqual([{ id, name: "Brake pads B01S", unit: expect.anything(), free: 4 }]);
          expect((await findStock(ports[who], "b01")).map((x) => x.id), who).toEqual([id]);
          const [seen] = await ports[who].rows("inventory/items", { limit: 1 });
          expect(Object.keys(seen!).filter((c) => /cost|value|supplier/.test(c)), who).toEqual([]);
        }
      });

      it("sets a part aside for its job, takes it as it is fitted, and nobody else gets it in between", async () => {
        const id = await item("Chain 11");
        await book(id, 1);
        const one = await wants(id, "Chain 11");
        await says(one.part, "held");
        expect([await at(one.part), await stock(id)]).toEqual(["held", [1, 0]]);
        const row = await shop.row("job_parts", one.part);
        expect([row["state"], n(row["missing"]), n(row["part_got"])]).toEqual(["wanted", 0, 1]);
        const [kept] = (await shop.rows("inventory/reservations")).filter((r) => String(r["item_id"]) === id);
        expect(kept!["for_label"]).toBe((await shop.row("jobs", one.job))["number"]);
        await fitPart(ports.bench, one.part);
        expect([await stock(id), (await shop.row("job_parts", one.part))["state"]]).toEqual([[0, 0], "fitted"]);
      });

      it("two jobs that ask for the last one: one has it, the other waits, and gets it when the first is called off", async () => {
        const id = await item("Rear light");
        await book(id, 1);
        const [a, b] = await Promise.all([job(), job()]);
        const both = await Promise.all([wants(id, "Rear light", 1, a["id"]), wants(id, "Rear light", 1, b["id"], ports.counter)]);
        const state = async (p: { part: string }) => (await shop.row("job_parts", p.part))["part_state"];
        await shop.until(async () => ((await Promise.all(both.map(state))).every((s) => s != null) ? true : undefined), "an answer for both", 150_000, 500);
        expect((await Promise.all(both.map(state))).sort()).toEqual(["held", "waiting"]);
        const [first, second] = (await state(both[0]!)) === "held" ? both : [both[1]!, both[0]!];
        expect([n((await shop.row("job_parts", second!.part))["missing"]), await at(second!.part)]).toEqual([1, "waiting"]);
        await notNeeded(ports.bench, first!.part);
        await says(second!.part, "held");
        expect([n((await shop.row("job_parts", second!.part))["missing"]), await stock(id)]).toEqual([0, [1, 0]]);
      });

      it("a missing part stops the job, is told as it comes, and the job goes on", async () => {
        const id = await item("Hub gear cable");
        await shop.make("inventory/item_suppliers", { item_id: Number(id), supplier_id: supplier["id"], pack_size: 1, price: "3.00", rank: "preferred" });
        const one = await wants(id, "Hub gear cable", 2);
        await says(one.part, "waiting");
        await shop.set("jobs", one.job, { state: "to_do" }, shop.staff.bench.caller);
        await shop.until(async () => ((await shop.row("jobs", one.job))["state"] === "waiting_parts" ? true : undefined), "the job to wait for its part", 150_000, 1_000);
        await book(id, 5);
        await says(one.part, "held");
        await shop.until(async () => ((await shop.row("jobs", one.job))["state"] !== "waiting_parts" ? true : undefined), "the job to go on", 150_000, 1_000);
        expect(await stock(id)).toEqual([5, 3]);
      });

      it("a job that is called off lets go of its parts", async () => {
        const id = await item("Saddle");
        await book(id, 1);
        const one = await wants(id, "Saddle");
        await says(one.part, "held");
        await shop.set("jobs", one.job, { state: "voided", void_reason: "Called off" }, shop.staff.manager.caller);
        await shop.later(shop.now() + 61 * MINUTE);
        await shop.until(async () => ((await shop.row("job_parts", one.part))["state"] === "given_back" ? true : undefined), "the part to be let go", 150_000, 1_000);
        expect(await stock(id)).toEqual([1, 1]);
      });

      it("one that a manager let go of in the stock is missing, and is set aside anew when somebody asks", async () => {
        const id = await item("Bell");
        await book(id, 1);
        const one = await wants(id, "Bell");
        await says(one.part, "held");
        const [kept] = (await shop.rows("inventory/reservations")).filter((r) => String(r["item_id"]) === id);
        await shop.set("inventory/reservations", kept!["id"], { state: "released" });
        await says(one.part, "released");
        expect([n((await shop.row("job_parts", one.part))["missing"]), await at(one.part)]).toEqual([1, "released"]);
        await askAgain(ports.bench, one.part);
        await says(one.part, "held");
        expect(await stock(id)).toEqual([1, 0]);
      });

      it("one in somebody's hand is here, whatever the stock says, and is booked off as it is fitted", async () => {
        const id = await item("Tyre 28");
        const one = await wants(id, "Tyre 28");
        await says(one.part, "waiting");
        await setHere(ports.bench, one.part, true);
        expect([n((await shop.row("job_parts", one.part))["missing"]), await at(one.part)]).toEqual([0, "here"]);
        await fitPart(ports.bench, one.part);
        expect((await stock(id))[0]).toBe(-1);
        // Also of an item that stops when it is out: the work is done, and the shelf is what has to be counted.
        const strict = await item("Battery", { when_out: "stop" });
        const two = await wants(strict, "Battery");
        await says(two.part, "waiting");
        await setHere(ports.bench, two.part, true);
        await fitPart(ports.bench, two.part);
        expect([(await shop.row("job_parts", two.part))["state"], (await stock(strict))[0], yes((await point(strict))!["needs_count"])]).toEqual(["fitted", -1, true]);
      });

      it("a part that is no item of the stock stays theirs to say", async () => {
        const id = (await job())["id"];
        const part = await ports.bench.save("job_parts", { job_id: id, title: "Odd bolt", qty: 1 });
        await shop.later(shop.now() + 11 * MINUTE);
        await setHere(ports.bench, String(part["id"]), false);
        const now = await shop.row("job_parts", part["id"]);
        expect([now["state"], n(now["missing"]), now["part_state"] ?? null]).toEqual(["typed", 1, null]);
      });

      it("a quick job takes the part of its package at once", async () => {
        const id = await item("Inner tube");
        await book(id, 3);
        await shop.make("packages", { key: "puncture", kind_id: shop.at.bike["id"], name: { "en-US": "Puncture" }, price: 18, minutes: 15, warranty_months: 24, quick: true }, { package_lines: [{ type: "part", title: { "en-US": "Inner tube" }, quantity: 1, inventory_item_id: Number(id) }] });
        const pack = (await readKinds(ports.counter, "en-US")).flatMap((k) => k.packages).find((p) => p.name === "Puncture")!;
        const [settings] = await ports.counter.rows("settings");
        const progress = newQuick();
        const plan = { pack, item: "Bike", price: 18, way: "till_receipt" as const, receipt: `T-${newKey().slice(0, 8)}`, person: null, settings: settings! };
        const done = await doQuick(ports.counter, plan, progress);
        const parts = (await shop.rows("job_parts")).filter((p) => String(p["job_id"]) === String(done["id"]));
        expect([parts.map((p) => [p["title"], p["state"]]), await stock(id)]).toEqual([[["Inner tube", "fitted"]], [2, 2]]);
      });

      it("switched off, the shop goes on by hand, and a part that waited is said to be here by whoever holds it", async () => {
        const id = await item("Pedal");
        const one = await wants(id, "Pedal");
        await says(one.part, "waiting");
        await shop.addOn("inventory", false);
        ports = await portsOf(shop);
        expect([ports.bench.addOns().includes("inventory"), await findStock(ports.bench, "Pedal")]).toEqual([false, []]);
        await setHere(ports.bench, one.part, true);
        await fitPart(ports.bench, one.part);
        expect((await shop.row("job_parts", one.part))["state"]).toBe("fitted");
        const typed = await ports.bench.save("job_parts", { job_id: one.job, title: "Spoke", qty: 1 });
        await fitPart(ports.bench, String(typed["id"]));
        expect((await shop.row("job_parts", typed["id"]))["state"]).toBe("fitted");
        await shop.addOn("inventory", true);
      });
    });
  });
});
