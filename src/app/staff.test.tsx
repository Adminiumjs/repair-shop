// @vitest-environment happy-dom
/** Each person's first screen, and what is said to somebody who opens one that is not theirs. */
import { describe, expect, it } from "vitest";

import { openStaff } from "../testing/render.tsx";
import type { StaffView } from "../surface-nav.ts";
import { STAFF_SCREENS } from "./staffScreens.ts";

const heading = (page: HTMLElement) => page.querySelector("main h1")?.textContent ?? "";

describe("the staff side on the made-up shop", () => {
  it("opens every screen for the manager, each under a heading", async () => {
    for (const view of Object.keys(STAFF_SCREENS) as StaffView[]) {
      const { page } = await openStaff(view, { as: "katja", rest: "1" });
      expect(heading(page), view).not.toBe("");
      expect(page.querySelectorAll("main"), view).toHaveLength(1);
    }
  });
  it("shows a technician the bench and nothing of the counter", async () => {
    const { page } = await openStaff("myjobs", { as: "timo" });
    const menu = [...page.querySelectorAll("header.top nav a")].map((a) => a.textContent);
    expect(menu).toEqual(["My jobs", "Board"]);
  });
  it("speaks German", async () => {
    const { page } = await openStaff("today", { as: "miriam", locale: "de-DE" });
    expect(heading(page)).toBe("Heute");
  });
});
