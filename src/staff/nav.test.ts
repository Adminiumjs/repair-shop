/** Nobody is offered a screen Adminium would refuse them, and every screen is reached by somebody. */
import { describe, expect, it } from "vitest";

import { STAFF_SCREENS } from "../app/staffScreens.ts";
import { ROLES } from "../manifest/roles.ts";
import { SURFACE_NAV, SURFACE_PARAMS } from "../surface-nav.ts";
import { menuOf, mayOpen, roleOpens, underOf } from "./nav.ts";
import type { StaffRole } from "./port.ts";
import { rolesOf } from "./roles.ts";

const STAFF: StaffRole[] = ["manager", "counter", "technician-prices", "technician", "set-up"];
const holds = (role: StaffRole, permission: string) => ROLES.find((r) => r.key === role)!.permissions.includes(permission);

describe("the menu", () => {
  for (const role of STAFF)
    it(`offers a ${role} only what they may open, here and in Adminium's sidebar`, () => {
      const { bar, office } = menuOf(role);
      for (const { view } of [...bar, ...office]) {
        expect(roleOpens(role, view), view).toBe(true);
        const row = SURFACE_NAV.find((e) => e.view === view) as { requires?: string };
        expect(holds(role, row.requires!), `${view} asks for ${row.requires!}`).toBe(true);
      }
    });
  it("a row of the sidebar opens its screen for whoever is offered it", () => {
    for (const row of SURFACE_NAV) if (row.side === "staff") for (const role of STAFF) if (holds(role, (row as { requires: string }).requires)) expect(roleOpens(role, row.view), `${row.view} for ${role}`).toBe(true);
  });
  it("every screen has an address, and stands under a word of the menu", () => {
    const addressed = new Set<string>([...SURFACE_NAV, ...SURFACE_PARAMS].map((e) => e.view));
    for (const view of Object.keys(STAFF_SCREENS) as (keyof typeof STAFF_SCREENS)[]) {
      expect(addressed.has(view), view).toBe(true);
      const { bar, office } = menuOf("manager");
      expect([...bar, ...office].map((i) => i.view), view).toContain(view === "myjobs" ? "board" : underOf("manager", view));
    }
  });
  it("the counter finds the load and what nobody came for under the word that leads there", () => {
    const { bar } = menuOf("counter");
    for (const [view, word] of [["load", "dropoff"], ["notcollected", "ready"], ["leftitem", "ready"]] as const) {
      expect(roleOpens("counter", view)).toBe(true);
      expect([underOf("counter", view), bar.some((i) => i.view === word)]).toEqual([word, true]);
    }
  });
  it("a code is only for whoever holds the right to it", () => {
    expect(mayOpen({ role: "technician", codes: false }, "code")).toBe(false);
    expect(mayOpen({ role: "technician", codes: true }, "code")).toBe(true);
    expect(rolesOf(["repairs-technician", "repairs-codes"], false)).toEqual({ role: "technician", codes: true });
  });
});
