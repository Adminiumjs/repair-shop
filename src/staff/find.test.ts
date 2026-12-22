/** What a scanner or a hurried hand types is the number on the tag. */
import { expect, it } from "vitest";

import { SAMPLE_PEOPLE, sampleWorld } from "../data/sample/index.ts";
import { askedFor, leadsTo } from "./find.ts";
import { mayOpen } from "./nav.ts";
import { sampleStaff } from "./sample.ts";

it("reads a number however it is typed, and pads it as the tag does", () => {
  for (const typed of ["R-1042", "r1042", " R 1042 ", "R-01042"]) expect(askedFor(typed), typed).toEqual({ kind: "job", number: "R-1042" });
  expect(askedFor("r921")).toEqual({ kind: "job", number: "R-0921" });
  expect(askedFor("d-418")).toEqual({ kind: "drop_off", number: "D-0418" });
  expect(askedFor("Lorenz")).toEqual({ kind: "words", text: "Lorenz" });
});
it("leads the counter to the handover of what is ready, and the bench to its job", async () => {
  const world = sampleWorld();
  const idOf = (table: string, number: string) => String(world.rows.get(table)!.find((r) => r["number"] === number)!["id"]);
  const at = (as: string) => sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === as)!);
  const ask = (as: string, text: string) => leadsTo(at(as), text, (view) => mayOpen(at(as).me(), view));
  expect(await ask("miriam", "R-1033")).toEqual({ view: "handover", rest: idOf("jobs", "R-1033") });
  expect(await ask("miriam", "D-0405")).toEqual({ view: "handover", rest: idOf("jobs", "R-1033") });
  expect(await ask("timo", "R-1033")).toEqual({ view: "job", rest: idOf("jobs", "R-1033") });
  expect(await ask("miriam", "R-1042")).toEqual({ view: "job", rest: idOf("jobs", "R-1042") });
  expect(await ask("miriam", "R-9999")).toBeNull();
  expect(await ask("miriam", "Lorenz")).toBeNull();
});
it("a customer is found in the sample by the pattern a database would take", async () => {
  const port = sampleStaff(sampleWorld(), SAMPLE_PEOPLE.find((p) => p.id === "miriam")!);
  const names = async (value: string) => (await port.rows("people", { where: [{ column: "name", op: "ilike", value }] })).length;
  expect(await names("%lorenz%")).toBeGreaterThan(1);
  expect(await names("lorenz")).toBe(0);
  expect(await names("frieda%z")).toBe(1);
  expect((await port.rows("people", { where: [{ column: "phone", op: "ilike", value: "%0341%0000%100%" }] })).length).toBe(1);
});
