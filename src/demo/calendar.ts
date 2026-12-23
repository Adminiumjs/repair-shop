/**
 * When the demo plays. The made-up shop lives on a Tuesday at 10:20, and that Tuesday is the one nearest to whoever looks,
 * as with the sample an operator adds: every date keeps its weekday, so nothing is promised for a Sunday.
 *
 * A week with a public holiday would have the shop working on it. So the Tuesday goes back week by week to the last quiet
 * one, a day still to come that is a holiday is the next open day, and the holidays ahead are days the shop is closed.
 *
 * Demo build only.
 */
import { addDays, instantIn, mondayOf } from "../i18n/format.ts";

export interface Holiday {
  day: string;
  name: readonly [en: string, de: string];
}
const at = (year: number, month: number, day: number): string => `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
/** Easter Sunday, by the rule everybody counts it with. */
export function easterOf(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const f = Math.floor((a + 11 * d + 22 * e) / 451);
  const n = d + e - 7 * f + 114;
  return at(year, Math.floor(n / 31), (n % 31) + 1);
}
const weekday = (day: string): number => new Date(`${day}T12:00:00Z`).getUTCDay();
/** The public holidays of Leipzig. */
export function holidaysOf(year: number): Holiday[] {
  const easter = easterOf(year);
  let penance = at(year, 11, 22);
  while (weekday(penance) !== 3) penance = addDays(penance, -1);
  return [
    { day: at(year, 1, 1), name: ["New Year's Day", "Neujahr"] },
    { day: addDays(easter, -2), name: ["Good Friday", "Karfreitag"] },
    { day: addDays(easter, 1), name: ["Easter Monday", "Ostermontag"] },
    { day: at(year, 5, 1), name: ["May Day", "Tag der Arbeit"] },
    { day: addDays(easter, 39), name: ["Ascension Day", "Christi Himmelfahrt"] },
    { day: addDays(easter, 50), name: ["Whit Monday", "Pfingstmontag"] },
    { day: at(year, 10, 3), name: ["Day of German Unity", "Tag der Deutschen Einheit"] },
    { day: at(year, 10, 31), name: ["Reformation Day", "Reformationstag"] },
    { day: penance, name: ["Day of Repentance and Prayer", "Buß- und Bettag"] },
    { day: at(year, 12, 25), name: ["Christmas Day", "1. Weihnachtstag"] },
    { day: at(year, 12, 26), name: ["Second day of Christmas", "2. Weihnachtstag"] },
  ];
}
const known = new Map<number, Map<string, Holiday>>();
export function holidayOn(day: string): Holiday | null {
  const year = Number(day.slice(0, 4));
  if (!known.has(year)) known.set(year, new Map(holidaysOf(year).map((h) => [h.day, h])));
  return known.get(year)!.get(day) ?? null;
}
const works = (day: string): boolean => weekday(day) !== 0 && holidayOn(day) === null;

/** The Tuesday the demo plays on: the nearest, from Saturday on the next one. */
export function tuesdayFor(today: string): string {
  let day = addDays(mondayOf(addDays(today, 2)), 1);
  const quiet = (tuesday: string) => [-1, 0, 1, 2, 3, 4].every((n) => holidayOn(addDays(tuesday, n)) === null);
  while (!quiet(day)) day = addDays(day, -7);
  return day;
}
/** Puts a day of the sample, written for one Tuesday, where it falls for another. */
export function moveTo(from: string, to: string): (day: string) => string {
  const by = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  return (day) => {
    let moved = addDays(day, by);
    // What is over has happened; a day to come is one the shop works on. A day a year off is the end of a warranty.
    if (moved > to && moved < addDays(to, 60) && weekday(day) !== 0) while (!works(moved)) moved = addDays(moved, 1);
    return moved;
  };
}
/** The holidays the shop's customers must know of, so many days ahead. */
export const holidaysAhead = (from: string, days = 70): Holiday[] => Array.from({ length: days }, (_, i) => holidayOn(addDays(from, i + 1))).filter((h): h is Holiday => h !== null);
export const momentOn = (day: string, time: string, zone: string): number => Date.parse(instantIn(day, time, zone));
