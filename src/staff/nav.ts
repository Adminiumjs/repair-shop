/** The staff menu by role, and which screens a role opens: `can` and Adminium decide what a screen may read and write. */
import type { IconName } from "../components/icons.ts";
import type { MessageKey } from "../i18n/en.ts";
import { SURFACE_NAV, type StaffView } from "../surface-nav.ts";
import type { StaffMe, StaffRole } from "./port.ts";

export interface StaffItem {
  view: StaffView;
  label: MessageKey;
  icon: IconName;
}
const item = (view: StaffView): StaffItem => {
  const row = SURFACE_NAV.find((e) => e.view === view && e.side === "staff") as { icon?: string; labelKey: MessageKey } | undefined;
  if (row?.icon === undefined) throw new Error(`"${view}" has no row in the menu`);
  return { view, label: row.labelKey, icon: row.icon as IconName };
};
const FRONT: readonly StaffView[] = ["today", "dropoff", "jobs", "waiting", "ready", "messages"];
const BENCH: readonly StaffView[] = ["myjobs", "board"];
/** Who and what the shop knows: not opened every hour, so behind "More". */
const KNOWN: readonly StaffView[] = ["people", "items"];
const OFFICE: readonly StaffView[] = [...KNOWN, "load", "notcollected", "figures", "setup"];

const MENUS: Record<StaffRole, { bar: readonly StaffView[]; office: readonly StaffView[] }> = {
  owner: { bar: [...FRONT, "board"], office: OFFICE },
  manager: { bar: [...FRONT, "board"], office: OFFICE },
  counter: { bar: FRONT, office: KNOWN },
  "technician-prices": { bar: BENCH, office: [] },
  technician: { bar: BENCH, office: [] },
  "set-up": { bar: ["setup"], office: [] },
};
/** The top bar's words, and those behind "More". */
export const menuOf = (role: StaffRole): { bar: StaffItem[]; office: StaffItem[] } => ({ bar: MENUS[role].bar.map(item), office: MENUS[role].office.map(item) });

/** The menu word a screen reached from another one stands under. */
const UNDER: Partial<Record<StaffView, StaffView>> = {
  intake: "dropoff", photos: "dropoff", promise: "dropoff", slip: "dropoff", quick: "dropoff", comeback: "dropoff",
  invoice: "ready", payment: "ready", handover: "ready",
  answer: "waiting", estimate: "waiting", euform: "waiting",
  load: "dropoff", notcollected: "ready", leftitem: "ready", kinds: "setup", packages: "setup", hours: "setup", settings: "setup",
};
/** A job and what is done to it stand under the bench for whoever works there, and under Jobs for the counter. */
const OF_A_JOB: readonly StaffView[] = ["job", "checks", "code", "findings", "parts"];

export function underOf(role: StaffRole | null, view: StaffView): StaffView {
  if (role === null) return view;
  const bench = role === "technician" || role === "technician-prices";
  if (OF_A_JOB.includes(view)) return bench ? "myjobs" : "jobs";
  if (MENUS[role].office.includes(view)) return view;
  // Whoever has the office menu finds both there; the counter under what they lead from.
  if (MENUS[role].office.includes("load") && (view === "load" || view === "notcollected" || view === "leftitem")) return view === "load" ? "load" : "notcollected";
  return bench && (view === "estimate" || view === "items" || view === "jobs") ? "myjobs" : (UNDER[view] ?? view);
}
/** In a small shop whoever stands at the counter repairs too: the bench is theirs from Adminium's sidebar, not a word of their top bar. */
const COUNTER: readonly StaffView[] = [...FRONT, ...BENCH, ...OF_A_JOB, "intake", "photos", "promise", "slip", "quick", "comeback", "items", "people", "invoice", "payment", "handover", "answer", "estimate", "euform", "load", "notcollected", "leftitem"];
/** Whoever repairs looks a job up too, by its number or its item; customers they never read. */
const AT_THE_BENCH: readonly StaffView[] = [...BENCH, ...OF_A_JOB, "jobs", "estimate", "items"];
const SET_UP: readonly StaffView[] = ["setup", "kinds", "packages", "hours", "settings"];
const OPENS: Record<StaffRole, ReadonlySet<StaffView> | "all"> = {
  owner: "all",
  manager: "all",
  counter: new Set(COUNTER),
  "technician-prices": new Set(AT_THE_BENCH),
  technician: new Set(AT_THE_BENCH),
  "set-up": new Set(SET_UP),
};
export const roleOpens = (role: StaffRole, view: StaffView): boolean => OPENS[role] === "all" || OPENS[role].has(view);
/** A code is shown to whoever holds the right to it, whatever else they are. */
export const mayOpen = (me: Pick<StaffMe, "role" | "codes">, view: StaffView): boolean => me.role !== null && roleOpens(me.role, view) && (view !== "code" || me.codes || me.role === "owner");
