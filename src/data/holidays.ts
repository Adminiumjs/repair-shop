/**
 * The public holidays of a whole country, for a shop to pick its closed days from: offered, never assumed. Days that only a
 * state or a region keeps are not in here, and neither is a country that is missing: those are typed in, or come with the
 * add-on for holiday calendars.
 */
import { addDays } from "../i18n/format.ts";

/** A fixed day, "MM-DD", or so many days from Easter Sunday. */
const DAYS = {
  newYear: "01-01", epiphany: "01-06", maundyThursday: -3, goodFriday: -2, easterMonday: 1, labourDay: "05-01", victoryDay: "05-08", ascension: 39, whitMonday: 50, corpusChristi: 60, cyrilMethodius: "07-05", janHus: "07-06",
  bastilleDay: "07-14", swissDay: "08-01", assumption: "08-15", wenceslas: "09-28", germanUnity: "10-03", austrianDay: "10-26", czechDay: "10-28", allSaints: "11-01", armistice: "11-11", freedomDay: "11-17", immaculate: "12-08",
  christmasEve: "12-24", christmasDay: "12-25", secondChristmas: "12-26",
} as const;
export type Holiday = keyof typeof DAYS;
const OF: Record<string, readonly Holiday[]> = {
  DE: ["newYear", "goodFriday", "easterMonday", "labourDay", "ascension", "whitMonday", "germanUnity", "christmasDay", "secondChristmas"],
  AT: ["newYear", "epiphany", "easterMonday", "labourDay", "ascension", "whitMonday", "corpusChristi", "assumption", "austrianDay", "allSaints", "immaculate", "christmasDay", "secondChristmas"],
  CH: ["newYear", "ascension", "swissDay", "christmasDay"],
  FR: ["newYear", "easterMonday", "labourDay", "victoryDay", "ascension", "whitMonday", "bastilleDay", "assumption", "allSaints", "armistice", "christmasDay"],
  DK: ["newYear", "maundyThursday", "goodFriday", "easterMonday", "ascension", "whitMonday", "christmasDay", "secondChristmas"],
  CZ: ["newYear", "goodFriday", "easterMonday", "labourDay", "victoryDay", "cyrilMethodius", "janHus", "wenceslas", "czechDay", "freedomDay", "christmasEve", "christmasDay", "secondChristmas"],
};

/** Easter Sunday of a year in the Gregorian calendar, by the anonymous algorithm. */
export function easter(year: number): string {
  const [a, b, c] = [year % 19, Math.floor(year / 100), year % 100];
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${String(year)}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}
/** Those of the next twelve months, the nearest first; none for a country nobody wrote down here. */
export function holidaysAhead(country: string | null, today: string): { day: string; key: Holiday }[] {
  const first = Number(today.slice(0, 4));
  const end = `${String(first + 1)}${today.slice(4)}`;
  return [first, first + 1]
    .flatMap((year) => (OF[country?.toUpperCase() ?? ""] ?? []).map((key) => {
      const at = DAYS[key];
      return { key, day: typeof at === "number" ? addDays(easter(year), at) : `${String(year)}-${at}` };
    }))
    .filter(({ day }) => day >= today && day < end)
    .sort((a, b) => a.day.localeCompare(b.day));
}
