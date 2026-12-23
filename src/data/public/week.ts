/** The shop's days as its page shows them: the opening a request is for, and which day is offered first. */
import { addDays, instantIn, mondayOf } from "../../i18n/format.ts";
import type { Day, Hours } from "./port.ts";

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export interface Closure {
  from: string;
  to: string;
  reason: unknown;
}
export const weekdayOf = (day: string): string => WEEK[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7]!;
/** The opening of a day, or null on one the shop is not open. */
export function momentOf(hours: readonly Hours[], day: string, zone: string): string | null {
  const open = hours.find((h) => h.weekday === weekdayOf(day));
  return open === undefined ? null : instantIn(day, open.opens, zone);
}
/** Adminium answers for 31 days at a time. */
export function spanOf(days: number): { from: number; days: number }[] {
  const out: { from: number; days: number }[] = [];
  for (let from = 0; from < days; from += 31) out.push({ from, days: Math.min(31, days - from) });
  return out;
}

export interface Shown {
  days: Day[];
  /** The first day that is free, or null when none is. */
  first: Day | null;
  /** What is said above the days: nothing is free any more this week, or on any day at all. */
  note: "week" | "none" | null;
}
/** The days a visitor sees: from today when it can still be asked for, else from the next one the shop has not begun. */
export function shownDays(all: readonly Day[], today: string): Shown {
  const days = all.filter((d) => d.day > today || (d.day === today && d.state === "free"));
  const first = days.find((d) => d.state === "free" && d.at !== null) ?? null;
  if (first === null) return { days, first, note: "none" };
  const full = days.slice(0, days.indexOf(first)).some((d) => d.state === "full");
  return { days, first, note: full && first.day >= addDays(mondayOf(days[0]!.day), 7) ? "week" : null };
}

/** Whole opening hours in rows: days that follow each other with the same hours are one. */
export function hourRows(hours: readonly Hours[]): { from: string; to: string; opens: string; closes: string }[] {
  const out: { from: string; to: string; opens: string; closes: string }[] = [];
  for (const [at, weekday] of WEEK.entries()) {
    const h = hours.find((x) => x.weekday === weekday);
    if (h === undefined) continue;
    const last = out.at(-1);
    if (last !== undefined && last.to === WEEK[at - 1] && last.opens === h.opens && last.closes === h.closes) last.to = weekday;
    else out.push({ from: weekday, to: weekday, opens: h.opens, closes: h.closes });
  }
  return out;
}
/** Any day that falls on a weekday, to write its name in the page's language. */
export const dayNamed = (weekday: string): string => addDays("2027-03-01", WEEK.indexOf(weekday as (typeof WEEK)[number]));
