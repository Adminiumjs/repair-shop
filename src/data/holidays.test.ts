import { describe, expect, it } from "vitest";

import { easter, holidaysAhead } from "./holidays.ts";

describe("public holidays to pick from", () => {
  it("finds Easter", () => {
    expect([2024, 2025, 2026, 2027, 2038].map(easter)).toEqual(["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2038-04-25"]);
  });
  it("gives the next twelve months of a country, the nearest first, and nothing for one it does not know", () => {
    const days = holidaysAhead("DE", "2026-12-23");
    expect(days.slice(0, 5).map((d) => [d.day, d.key])).toEqual([["2026-12-25", "christmasDay"], ["2026-12-26", "secondChristmas"], ["2027-01-01", "newYear"], ["2027-03-26", "goodFriday"], ["2027-03-29", "easterMonday"]]);
    expect(days).toHaveLength(9);
    expect(holidaysAhead("BR", "2026-12-23")).toEqual([]);
    expect(holidaysAhead(null, "2026-12-23")).toEqual([]);
  });
});
