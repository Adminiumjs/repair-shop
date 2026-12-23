/** The made-up shop: the counts the boards show, sums that add up, a file that is up to date, and nothing real in it. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { num, str, type Row } from "../rows.ts";
import { buildSample, memoryRows, SAMPLE_FILE, sampleWorld } from "./index.ts";
import { stories } from "./maker.ts";

const world = sampleWorld();
const rows = (ref: string) => world.rows.get(ref)!;
const job = (no: string) => rows("jobs").find((j) => j["number"] === no)!;
const count = (list: Row[], column: string) => Object.fromEntries([...new Set(list.map((r) => String(r[column])))].map((v) => [v, list.filter((r) => String(r[column]) === v).length]));

describe("the made-up shop", () => {
  it("has the jobs of the boards, state by state", () => {
    const states = count(rows("jobs"), "state");
    expect(states).toMatchObject({ received: 5, checking: 4, waiting_approval: 5, waiting_parts: 4, to_do: 6, in_work: 4, ready: 3 });
    expect(states["collected"]).toBe(stories.closed.length + stories.history.jobs.length);
    expect(rows("drop_offs").filter((d) => d["state"] === "booked")).toHaveLength(14);
    expect(rows("drop_offs").filter((d) => d["state"] === "requested")).toHaveLength(3);
  });
  it("rounds each line and adds up: 117.00 is 98.31 and 18.69", () => {
    const lines = rows("job_lines").filter((l) => stories.d0418.jobs.some((no) => job(no)["id"] === l["job_id"]));
    const sum = (column: string) => Math.round(lines.reduce((n, l) => n + num(l[column])!, 0) * 100) / 100;
    expect([sum("net"), sum("tax"), sum("gross")]).toEqual([98.31, 18.69, 117]);
    const extra = rows("estimates").find((e) => e["job_id"] === job("R-1042")["id"] && e["version"] === 2)!;
    expect([num(extra["net"]), num(extra["tax"]), num(extra["total"])]).toEqual([85.71, 16.29, 102]);
  });
  it("a job whose part is missing says so, one with its parts does not", () => {
    for (const no of ["R-1024", "R-1026", "R-1029", "R-1036"]) expect(num(job(no)["parts_missing"]), no).toBe(1);
    expect(num(job("R-1042")["parts_missing"])).toBe(0);
  });
  it("what was approved is what the customer agreed to", () => {
    expect(num(job("R-1042")["approved_total"])).toBe(127);
    expect(num(job("R-1031")["approved_total"])).toBe(25);
    expect(num(job("R-1030")["approved_total"])).toBe(0);
  });
  it("a job that is over is paid, but for two that wait for a transfer", () => {
    const open = rows("invoices").filter((i) => i["state"] === "sent" && num(i["balance"])! > 0);
    expect(open.map((i) => [i["buyer_name"], num(i["balance"])])).toEqual([["Deniz Polat", 89], ["Holger Dietz", 49]]);
    expect(num(job("R-0934")["to_bill"])).toBe(79);
  });
  it("an invoice sums its net and its VAT by rate, as Adminium does", () => {
    for (const i of rows("invoices")) expect([num(i["net_1"]), num(i["tax_1"]), i["vat_id"]], String(i["number"])).toEqual([num(i["net"]), num(i["tax"]), "DE999999999"]);
  });
  it("holds no row Adminium would refuse", () => {
    expect(sampleWorld().refused(memoryRows())).toEqual([]);
  });
  it("numbers are used once", () => {
    for (const ref of ["drop_offs", "jobs", "invoices"]) {
      const numbers = rows(ref).map((r) => str(r["number"])).filter((n) => n !== null);
      expect(new Set(numbers).size, ref).toBe(numbers.length);
    }
  });
});
describe("the file an operator adds", () => {
  const bundle = buildSample();
  const text = `${JSON.stringify(bundle)}\n`;
  it("is up to date (npm run sample)", () => {
    expect(readFileSync(join(import.meta.dirname, "..", "..", "..", SAMPLE_FILE), "utf8")).toBe(text);
  });
  it("is small, names every row it points at, and has no address, code or day it must not", () => {
    const all = bundle.tables.flatMap((t) => t.rows);
    expect(all.length).toBeLessThanOrEqual(1500);
    const labels = all.map((r) => r["@label"]).filter((l) => l !== undefined);
    expect(new Set(labels).size).toBe(labels.length);
    const seen = new Set<unknown>();
    for (const row of all) {
      for (const v of Object.values(row)) {
        const cell = v as { "@ref"?: string; "@day"?: number } | null;
        if (typeof cell === "object" && cell !== null && cell["@ref"] !== undefined) expect(seen.has(cell["@ref"]), cell["@ref"]).toBe(true);
        if (typeof cell === "object" && cell !== null && cell["@day"] !== undefined) expect(Math.abs(cell["@day"])).toBeLessThanOrEqual(366);
      }
      seen.add(row["@label"]);
    }
    for (const [mail] of text.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) expect(mail.endsWith("@example.com"), mail).toBe(true);
    expect(bundle.tables.some((t) => t.ref === "sealed_codes")).toBe(false);
  });
});
