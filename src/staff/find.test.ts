/** What a scanner or a hurried hand types is the number on the tag. */
import { expect, it } from "vitest";

import { askedFor } from "./find.ts";

it("reads a number however it is typed, and pads it as the tag does", () => {
  for (const typed of ["R-1042", "r1042", " R 1042 ", "R-01042"]) expect(askedFor(typed), typed).toEqual({ kind: "job", number: "R-1042" });
  expect(askedFor("r921")).toEqual({ kind: "job", number: "R-0921" });
  expect(askedFor("d-418")).toEqual({ kind: "drop_off", number: "D-0418" });
  expect(askedFor("Lorenz")).toEqual({ kind: "words", text: "Lorenz" });
});
