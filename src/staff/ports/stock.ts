/**
 * What the shop has in stock, over the staff port: to be found by a few letters, set aside for a job, taken as it is fitted.
 * Inventory keeps it, and says what became of a part it was asked for (`part_state` of `job_parts`). Without it a part is
 * typed, and staff say themselves whether it is here.
 */
import { idOf, num, str, yes, type Row } from "../../data/rows.ts";
import { refusalOf, type StaffPort } from "../port.ts";

export const stockOn = (port: StaffPort): boolean => port.addOns().includes("inventory");

export interface StockItem {
  id: string;
  name: string;
  unit: string | null;
  /** How many nobody has set aside, over every place; null where this person is not told. */
  free: number | null;
}
const SHOWN = 6;
const thousandths = (v: unknown): number => Math.round((num(v) ?? 0) * 1000);
/** What the stock has by a few letters of its name or its number. */
export async function findStock(port: StaffPort, text: string): Promise<StockItem[]> {
  const said = text.trim().replace(/[%_\\]/g, " ");
  if (!stockOn(port) || said.length < 2) return [];
  const by = (column: string, value: string) => port.rows("inventory/items", { where: [{ column: "active", op: "eq", value: true }, { column, op: "ilike", value }], order: "name.asc", limit: SHOWN });
  const [named, numbered] = await Promise.all([by("name", `%${said}%`), by("sku", `${said}%`)]);
  const found = [...new Map([...numbered, ...named].map((row) => [String(row["id"]), row])).values()].slice(0, SHOWN);
  return withFree(port, found);
}
async function withFree(port: StaffPort, items: readonly Row[]): Promise<StockItem[]> {
  if (items.length === 0) return [];
  const points = await port.rows("inventory/stock_points", { where: [{ column: "item_id", op: "in", value: items.map((i) => i["id"]) }] }).catch(() => null);
  return items.map((i) => ({
    id: String(i["id"]), name: str(i["name"]) ?? String(i["id"]), unit: str(i["unit"]),
    free: points === null ? null : points.filter((p) => String(p["item_id"]) === String(i["id"])).reduce((sum, p) => sum + thousandths(p["available"]), 0) / 1000,
  }));
}
export async function stockItem(port: StaffPort, id: string): Promise<StockItem | null> {
  if (!stockOn(port)) return null;
  const row = await port.row("inventory/items", id);
  return row === null ? null : ((await withFree(port, [row]))[0] ?? null);
}

/** The stock could not be asked: switched off a moment ago, updating, or too old to set anything aside. */
export const stockAway = (error: unknown): boolean => {
  const r = refusalOf(error);
  return r?.code === "POSTING_REFUSED" && (r.reason ?? "").startsWith("add-on");
};
/** A part of the stock is taken from it as it is fitted; when the stock cannot be asked the job goes on without it. */
export async function fitPart(port: StaffPort, id: string): Promise<Row> {
  const part = await port.row("job_parts", id);
  const takes = part?.["state"] === "typed" && num(part["ask"]) === 1 && stockOn(port);
  if (!takes) return port.update("job_parts", id, { state: "fitted" });
  try {
    return await port.update("job_parts", id, { state: "fitted", from_stock: true });
  } catch (error) {
    if (!stockAway(error)) throw error;
    return port.update("job_parts", id, { state: "fitted" });
  }
}
/** A part somebody let go of in Inventory is asked for anew: it goes to the end of those who wait. */
export async function askAgain(port: StaffPort, id: string): Promise<Row> {
  await port.update("job_parts", id, { state: "typed" });
  return port.update("job_parts", id, { state: "wanted", from_stock: true });
}
/** The parts of a package done on the spot, taken from the stock as they are noted; none without a stock. */
export const takenAtOnce = (port: StaffPort, parts: readonly { title: string; quantity: number; itemId: string | null }[]): Row[] =>
  stockOn(port) ? parts.flatMap((p) => (idOf(p.itemId) === null ? [] : [{ title: p.title, qty: p.quantity, inventory_item_id: Number(p.itemId), state: "fitted", from_stock: true }])) : [];
/** The stock has not been asked yet, but will be in a moment: whoever looks now says nothing about it. */
export const askedSoon = (port: StaffPort, part: Row): boolean =>
  stockOn(port) && part["state"] === "typed" && num(part["ask"]) === 1 && port.now() - Date.parse(String(part["created_at"])) < 60_000;
/** The stock says where this part is; else somebody of the shop does. */
export const byStock = (port: StaffPort, part: Row): boolean => stockOn(port) && part["state"] === "wanted" && yes(part["from_stock"]);
