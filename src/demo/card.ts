/**
 * What the website's demo card offers for Repair Shop, and its words. `vite.config.ts` writes `demo.json` from it in the
 * demo build (a label missing in one of the eight languages stops the build); `bridge.ts` answers to its ids. A shortcut is
 * a story, from the side of whoever is looking.
 *
 * The config reads this file, so nothing here may touch the page.
 */
import { DEMO_WORDS } from "./words.ts";

export const DEMO_DIR = "repair-shop";
export const CARD_MESSAGES: Record<string, Record<string, string>> = DEMO_WORDS;

export const PERSONAS = { counter: "miriam", bench: "timo", office: "katja", customer: null } as const;
export type Persona = keyof typeof PERSONAS;
const story = (id: string, icon: string) => ({ id, icon, labelKey: `demo.${id}.title` });
const screen = (persona: Persona, id: string, icon: string, shortcuts: ReturnType<typeof story>[] = [], view = id) => ({
  id, view, icon, persona, side: persona === "customer" ? ("customer" as const) : ("staff" as const), labelKey: `demo.screen.${id}`, ...(shortcuts.length === 0 ? {} : { shortcuts }),
});
export const DEMO_CARD = {
  appKey: "repairs",
  dir: DEMO_DIR,
  frames: ["desktop", "tablet", "phone"] as ("desktop" | "tablet" | "phone")[],
  note: { labelKey: "demo.note" },
  personas: [
    { id: "counter", icon: "store", labelKey: "demo.persona.counter", who: { labelKey: "demo.persona.counter.who" } },
    { id: "bench", icon: "wrench", labelKey: "demo.persona.bench", who: { labelKey: "demo.persona.bench.who" } },
    { id: "office", icon: "chart-column", labelKey: "demo.persona.office", who: { labelKey: "demo.persona.office.who" } },
    { id: "customer", icon: "user-round", labelKey: "demo.persona.customer", who: { labelKey: "demo.persona.customer.who" } },
  ],
  screens: [
    screen("counter", "today", "house", [story("part", "hourglass"), story("replaced", "file-text")]),
    screen("counter", "dropoff", "inbox", [story("family", "users-round"), story("quick", "zap")]),
    screen("counter", "ready", "circle-check", [story("till", "receipt")]),
    screen("bench", "myjobs", "wrench", [story("extra", "bike"), story("declined", "shield-alert"), story("comeback", "repeat")]),
    screen("bench", "board", "columns-3", [story("phone", "smartphone"), story("code", "lock")]),
    screen("office", "figures", "chart-column"),
    screen("office", "notcollected", "archive", [story("left", "archive")]),
    screen("customer", "mail", "mail", [{ id: "extra-customer", icon: "bike", labelKey: "demo.extra.title" }, { id: "left-customer", icon: "archive", labelKey: "demo.left.title" }]),
    screen("customer", "slot", "calendar-plus"),
  ],
  clock: { advance: [], reset: { labelKey: "demo.again" } },
};
export type ScreenId = "today" | "dropoff" | "ready" | "myjobs" | "board" | "figures" | "notcollected" | "mail" | "slot";
