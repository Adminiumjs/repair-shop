/** The five kinds as they are meant to be, word by word, so a slip of the hand in a file of theirs is seen. */
import { describe, expect, it } from "vitest";

import { LANGUAGES } from "../i18n/languages.ts";
import { TABLES } from "../manifest/tables.ts";
import { KIND_SEEDS, rowsOf, type KindSeed } from "./seeds.ts";

const EXPECTED: Record<string, { item: string[]; job: string[]; questions: string[]; before: string[]; after: string[]; safety: string[]; packages: string[]; quick: string[]; flags: Record<string, boolean> }> = {
  bike: {
    item: ["Frame number", "Frame size", "Wheel size", "Motor system", "Battery number", "Lease company"], job: ["Mileage", "Battery left here", "Key left here"],
    questions: ["What is wrong?", "E-bike?", "Battery and key here?", "Changed to go faster?"],
    before: ["Frame and fork", "Brakes on arrival", "Lights on arrival"], after: ["Bolts to torque", "Gears", "Lights", "Brake test", "Test ride", "Battery fitted and locked, if it has one"],
    safety: ["Frame and fork", "Brakes on arrival", "Bolts to torque", "Brake test", "Test ride"],
    packages: ["Flat tyre", "Brake pads", "Small service", "City bike service", "Large service", "E-bike service"], quick: ["Flat tyre"], flags: {},
  },
  phone: {
    item: ["IMEI or serial number", "Storage", "Colour"], job: ["SIM taken out", "Case taken off", "Glass on arrival"],
    questions: ["What is wrong?", "Repair mode on?", "Backup made?", "Water?", "May we test functions?"],
    before: ["Screen", "Touch", "Cameras", "Charging", "Buttons", "Sound"], after: ["Screen", "Touch", "Cameras", "Charging", "Buttons", "Sound", "Seals"], safety: [],
    packages: ["Screen protector", "Battery", "Display", "Charge port", "Water check"], quick: ["Screen protector"], flags: { clock_on: false, code_possible: true, asks_reach: true },
  },
  appliance: {
    item: ["Model number", "Serial number", "Bought on", "Maker's warranty until"], job: ["Purchase receipt here", "Claim number"], questions: ["Under the maker's warranty?", "Safe to plug in?"],
    before: ["Plug", "Cable", "Housing"], after: ["It works", "Electrical safety test"], safety: ["Plug", "Cable", "Electrical safety test"],
    packages: ["Check", "Belt", "Pump", "Carbon brushes"], quick: [], flags: {},
  },
  garage: {
    item: ["Plate", "VIN", "HSN/TSN", "First registration", "Fuel", "Tyre size", "Next inspection"], job: ["Mileage", "Fuel or charge level", "Keys left", "Papers left"],
    questions: ["What do you hear or see?", "Valuables taken out?", "Test drive allowed?"],
    before: ["Lights on arrival", "Tyres on arrival", "Brakes on arrival", "Leaks"], after: ["Test drive", "Brakes", "Fluids", "Warning lamps"], safety: ["Tyres on arrival", "Brakes on arrival", "Test drive", "Brakes"],
    packages: ["Oil and filter", "Brakes, front", "Tyre change", "Battery", "Inspection check"], quick: ["Tyre change", "Battery"], flags: {},
  },
  tailor: {
    item: [], job: ["Measurements", "Colour of thread", "Wanted by"], questions: ["Fitted on?", "Pins set?"], before: ["Stains", "Holes"], after: ["Fit", "Loose threads"], safety: [],
    packages: ["Hem", "Zip", "Sole", "Heel tip"], quick: ["Hem", "Heel tip"], flags: { clock_on: false, keeps_items: false, has_check_step: false, has_approval_step: false, has_parts_step: false },
  },
};
const en = (list: readonly { label?: { "en-US": string }; text?: { "en-US": string }; name?: { "en-US": string } }[]) => list.map((one) => (one.label ?? one.text ?? one.name)!["en-US"]);
const checks = (seed: KindSeed, when: string) => seed.checklists.filter((l) => l.when === when).flatMap((l) => l.items);
/** Every text of a kind, wherever it stands. */
function textsIn(v: unknown): Record<string, string>[] {
  if (typeof v !== "object" || v === null) return [];
  return "en-US" in v ? [v as Record<string, string>] : Object.values(v).flatMap(textsIn);
}

describe("the five kinds", () => {
  it("are these, in this order", () => {
    expect(KIND_SEEDS.map((s) => s.key)).toEqual(Object.keys(EXPECTED));
    expect(KIND_SEEDS.map((s) => s.position)).toEqual([1, 2, 3, 4, 5]);
  });
  for (const seed of KIND_SEEDS)
    describe(seed.key, () => {
      const wanted = EXPECTED[seed.key]!;
      it("has its fields, questions, checks, packages and steps", () => {
        expect(en(seed.fields.filter((f) => f.on === "item"))).toEqual(wanted.item);
        expect(en(seed.fields.filter((f) => f.on === "job"))).toEqual(wanted.job);
        expect(en(seed.questions)).toEqual(wanted.questions);
        expect(en(checks(seed, "before"))).toEqual(wanted.before);
        expect(en(checks(seed, "after"))).toEqual(wanted.after);
        expect(en([...checks(seed, "before"), ...checks(seed, "after")].filter((c) => c.safety === true))).toEqual(wanted.safety);
        expect(en(seed.packages)).toEqual(wanted.packages);
        expect(en(seed.packages.filter((p) => p.quick === true))).toEqual(wanted.quick);
        expect(seed.flags).toEqual(wanted.flags);
      });
      it("says every text in the app's eight languages, none of them empty", () => {
        for (const text of textsIn(seed)) {
          expect(Object.keys(text).sort(), text["en-US"]).toEqual([...LANGUAGES].sort());
          for (const [language, words] of Object.entries(text)) expect(words.trim(), `${language} of ${text["en-US"]!}`).not.toBe("");
        }
      });
      it("fits its tables: known columns, known values, keys once, twelve fields at most", () => {
        const rows = rowsOf(seed);
        const lists: [string, Record<string, unknown>[]][] = [["kinds", [rows.kind]], ["kind_fields", rows.fields], ["kind_questions", rows.questions], ["checklists", rows.checklists.map((l) => l.row)], ...rows.checklists.map((l): [string, Record<string, unknown>[]] => ["checklist_items", l.items]), ["packages", rows.packages]];
        for (const [ref, list] of lists) {
          const columns = new Map(TABLES.find((t) => t.ref === ref)!.columns.map((c) => [c.ref, c]));
          expect(new Set(list.map((r) => r["key"])).size, ref).toBe(list.length);
          for (const row of list)
            for (const [column, value] of Object.entries(row)) {
              const c = columns.get(column);
              expect(c, `${ref}.${column}`).toBeDefined();
              if (c!.enum !== undefined) expect(c!.enum, `${ref}.${column}`).toContain(value);
            }
        }
        expect(rows.fields.length).toBeLessThanOrEqual(12);
        for (const c of [...rows.fields, ...rows.questions]) if (c["type"] === "choice" || c["answer"] === "choice") expect((c["choices"] as unknown[]).length).toBeGreaterThan(1);
      });
      it("warns in words, and names no price and no shorter warranty: both are the shop's own", () => {
        for (const q of seed.questions) expect(q.warn_on === undefined, q.key).toBe(q.warning === undefined);
        for (const p of seed.packages) for (const column of ["price", "warranty_months"]) expect(p, p.key).not.toHaveProperty(column);
      });
      it("never calls an item certified or guaranteed safe", () => {
        for (const text of textsIn(seed)) expect(text["en-US"]).not.toMatch(/certif|guarantee|is safe/i);
      });
    });
});
