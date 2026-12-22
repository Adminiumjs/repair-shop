/**
 * What the website's demo card offers for Repair Shop, and its words. `vite.config.ts` writes `demo.json` from it in the
 * demo build (a label missing in one of the eight languages stops the build).
 *
 * The config reads this file, so nothing here may touch the page.
 */
import { DEMO_WORDS } from "./words.ts";

export const DEMO_DIR = "repair-shop";
export const CARD_MESSAGES: Record<string, Record<string, string>> = DEMO_WORDS;
export const DEMO_CARD = {
  appKey: "repairs",
  dir: DEMO_DIR,
  frames: ["desktop", "tablet", "phone"] as ("desktop" | "tablet" | "phone")[],
  note: { labelKey: "demo.note" },
  screens: [{ id: "counter", view: "today", icon: "house", side: "staff" as const, labelKey: "demo.screen.counter" }],
};
