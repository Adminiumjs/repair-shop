/** What a job asks of the stock, on the made-up shop: with one, without one, and with one that cannot be asked. */
import { describe, expect, it } from "vitest";

import { SAMPLE_PEOPLE, sampleWorld } from "../../data/sample/index.ts";
import type { Row } from "../../data/rows.ts";
import { SessionPortError } from "@adminiumjs/app-kit/staff";
import type { StaffPort } from "../port.ts";
import { sampleStaff } from "../sample.ts";
import { addPart, askFor, readParts } from "./estimates.ts";
import { askAgain, askedSoon, byStock, findStock, fitPart, stockItem, takenAtOnce } from "./stock.ts";

const SHELF = {
  "inventory/items": [
    { id: 7, name: "Brake pads B01S", sku: "B01S", unit: "pair", active: true },
    { id: 8, name: "Brake cable", sku: null, unit: "each", active: true },
    { id: 9, name: "Brake shoes, old", sku: "B99", unit: "pair", active: false },
  ],
  "inventory/stock_points": [{ id: 1, item_id: 7, place_id: 1, available: "2.000" }, { id: 2, item_id: 7, place_id: 2, available: "1.500" }],
};
const shop = (addOns: readonly string[] = ["inventory"]) => {
  const world = sampleWorld();
  return { world, port: sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === "timo")!, { addOns, beside: SHELF }) };
};
const jobId = (port: StaffPort) => port.rows("jobs", { where: [{ column: "number", op: "eq", value: "R-1036" }] }).then(([job]) => job!["id"]);
const part = async (port: StaffPort, more: Row = {}) => port.save("job_parts", { job_id: await jobId(port), title: "Brake pads", qty: 1, ...more });
/** The stock says no to every save that names it. */
const saying = (port: StaffPort, reason: string): StaffPort => ({
  ...port,
  update: (t, id, patch, from, seen) => (patch["from_stock"] === true ? Promise.reject(new SessionPortError("no", 409, "POSTING_REFUSED", { reason })) : port.update(t, id, patch, from, seen)),
});

describe("what is in stock", () => {
  it("is found by its name or its number, with how many are free over every place", async () => {
    const { port } = shop();
    expect((await findStock(port, "brake")).map((x) => [x.id, x.free])).toEqual([["8", 0], ["7", 3.5]]);
    expect((await findStock(port, "b01")).map((x) => x.name)).toEqual(["Brake pads B01S"]);
    expect([await findStock(port, "b"), await findStock(port, "%%"), await findStock(port, "saddle")]).toEqual([[], [], []]);
    expect((await stockItem(port, "7"))?.name).toBe("Brake pads B01S");
  });
  it("is nothing in a shop without one", async () => {
    const { port } = shop([]);
    expect([await findStock(port, "brake"), await stockItem(port, "7"), takenAtOnce(port, [{ title: "Pads", quantity: 1, itemId: "7" }])]).toEqual([[], null, []]);
  });
  it("says how many only where it may be read", async () => {
    const { port } = shop();
    const blind = { ...port, rows: (t: string, q?: never) => (t === "inventory/stock_points" ? Promise.reject(new Error("no")) : port.rows(t, q)) } as StaffPort;
    expect((await findStock(blind, "b01"))[0]!.free).toBeNull();
  });
});

describe("a part of the stock", () => {
  it("is asked for in a moment, and nobody has to say whether it is here before that", async () => {
    const { port } = shop();
    const one = await part(port, { inventory_item_id: 7 });
    expect([Number(one["ask"]), askedSoon(port, one), byStock(port, one)]).toEqual([1, true, false]);
    expect(askedSoon(port, { ...one, created_at: new Date(port.now() - 120_000).toISOString() })).toBe(false);
    expect(askedSoon(shop([]).port, one)).toBe(false);
    expect(byStock(port, { ...one, state: "wanted", from_stock: 1 })).toBe(true);
  });
  it("is taken from it as it is fitted; one that is typed is not", async () => {
    const { port } = shop();
    const one = await part(port, { inventory_item_id: 7 });
    expect(await fitPart(port, String(one["id"]))).toMatchObject({ state: "fitted", from_stock: true });
    const typed = await part(port);
    expect((await fitPart(port, String(typed["id"])))["from_stock"] ?? null).toBeNull();
    // Somebody said it is here before the stock was asked: theirs to say.
    const said = await part(port, { inventory_item_id: 7, here: true });
    expect((await fitPart(port, String(said["id"])))["from_stock"] ?? null).toBeNull();
  });
  it("is fitted without it when the stock cannot be asked, and not when it says no", async () => {
    const { port } = shop();
    const one = String((await part(port, { inventory_item_id: 7 }))["id"]);
    await expect(fitPart(saying(port, "out-of-stock"), one)).rejects.toMatchObject({ code: "POSTING_REFUSED" });
    expect((await port.row("job_parts", one))!["state"]).toBe("typed");
    expect((await fitPart(saying(port, "add-on-unavailable"), one))["state"]).toBe("fitted");
  });
  it("is asked for anew by going back once", async () => {
    const { port } = shop();
    const one = await part(port, { inventory_item_id: 7, state: "wanted", from_stock: true });
    expect(await askAgain(port, String(one["id"]))).toMatchObject({ state: "wanted", from_stock: true });
  });
  it("keeps its item from the bench to the job and to the customer's estimate", async () => {
    const { port, world } = shop();
    const read = (await readParts(port, "R-1036"))!;
    expect(Number((await addPart(port, read, { title: "Pads", qty: 1, price: 0, way: "warranty", itemId: "7" }))["inventory_item_id"])).toBe(7);
    await askFor(port, read.job, { title: "Pads for the back", quantity: 1, inventory_item_id: 7 }, "ask-for-the-pads-000000001");
    expect(Number(world.rows.get("estimate_lines")!.find((l) => l["title"] === "Pads for the back")!["inventory_item_id"])).toBe(7);
  });
  it("of a quick job is taken at once, and only what is of the stock", () => {
    expect(takenAtOnce(shop().port, [{ title: "Tube", quantity: 2, itemId: "8" }, { title: "Patch", quantity: 1, itemId: null }])).toEqual([{ title: "Tube", qty: 2, inventory_item_id: 8, state: "fitted", from_stock: true }]);
  });
});
