/**
 * What the parts of the sample are made with. A row is written in the shop's own terms: a moment as "2027-03-09 10:20" on
 * its wall, another row by its label, a text the shop typed as `[English, German]`. `index.ts` turns them into rows in
 * memory, or into the file an operator adds.
 */
import stories from "./stories.json" with { type: "json" };

export { stories };
/** Tuesday 9 March 2027, 10:20 in Leipzig. */
export const CLOCK = stories.clock;
export const TODAY = CLOCK.slice(0, 10);
export const SAMPLE_ZONE = stories.shop.tz;

export type Both = readonly [en: string, de: string];
export class Link {
  readonly to: string;
  constructor(to: string) {
    this.to = to;
  }
}
/** Somebody who works there, as Adminium knows them. */
export class Person {
  readonly key: string;
  constructor(key: string) {
    this.key = key;
  }
}
export type Value = string | number | boolean | null | undefined | Both | Link | Person | Record<string, unknown> | readonly Record<string, unknown>[];
export type Made = Record<string, Value>;

export const link = (label: string): Link => new Link(label);
/** What the shop wrote, in the language of whoever adds the sample. */
export const both = (words: readonly string[] | Both): Both => [words[0]!, words[1] ?? words[0]!];
/** A list's word in both languages, as the shop's own set-up holds it. */
export const words = ([en, de]: Both) => ({ "en-US": en, "de-DE": de });
export const euros = (cents: number): number => cents / 100;

export const dayOf = (moment: string): string => moment.slice(0, 10);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const sunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
/** So many days on, never a Sunday. */
export function openDay(day: string, n: number): string {
  let at = day;
  for (let left = n; left > 0 || sunday(at); ) {
    at = addDays(at, 1);
    if (!sunday(at)) left -= 1;
  }
  return at;
}
export const daysTo = (day: string, from = TODAY): number => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
export const later = (moment: string, minutes: number): string => new Date(Date.parse(`${moment.replace(" ", "T")}:00Z`) + minutes * 60_000).toISOString().slice(0, 16).replace("T", " ");

/** Nobody's: the number is in no register. */
export const VAT_ID = "DE999999999";

export class Sample {
  readonly tables = new Map<string, { label: string; row: Made }[]>();
  private readonly labels = new Set<string>();

  add(table: string, row: Made, label?: string): Link {
    const list = this.tables.get(table) ?? [];
    const name = label ?? `${table}:${String(list.length + 1)}`;
    if (this.labels.has(name)) throw new Error(`two rows of the sample are called "${name}"`);
    this.labels.add(name);
    list.push({ label: name, row });
    this.tables.set(table, list);
    return new Link(name);
  }
  has(label: string): boolean {
    return this.labels.has(label);
  }
}

// ── the jobs, as every part of the sample needs them ──
export interface Line {
  type: string;
  title: Both;
  gross: number;
  package?: string;
  source?: string;
  months?: number;
  used?: boolean;
  urgency?: string;
  note?: Both;
}
export interface Story {
  no: string;
  kind: string;
  title: Both;
  look: string;
  who: string;
  state: string;
  tech: string | null;
  received: string;
  promised: string;
  dropOff?: string;
  fault?: Both;
  since?: string;
  lines?: Line[];
  part?: { name: Both; supplier?: string; due?: string; state: string };
  declined?: { title: Both; gross: number; urgency: string; at: string; way: string };
  comebackOf?: string;
  readyAt?: string;
  due?: number;
  outcome?: string;
  leased?: boolean;
  holdsData?: boolean;
  repairMode?: boolean;
  reach?: string;
  answer?: string;
  declinedAt?: string;
  question?: Both;
  questionAt?: string;
  /** When the customer asked to be called instead of answering. */
  call?: string;
  accessories?: Both[];
}
export const OPEN = stories.open as unknown as Story[];
export const packageOf = (key: string) => stories.packages.find((p) => p.id === key)!;
export const packageLine = (key: string): Line => ({ type: "work", title: both(packageOf(key).name), gross: packageOf(key).price, package: key, months: packageOf(key).months });

/** A job that is over. Its days are spread over the three weeks before the clock. */
export interface Over {
  no: string;
  kind: string;
  who: string;
  tech: string;
  received: string;
  ready: string;
  collected: string;
  lines: Line[];
  title: Both;
  quick: boolean;
}
const LOOKS: Record<string, Both[]> = {
  bike: [["Blue city bike", "Blaues Stadtrad"], ["Black e-bike", "Schwarzes E-Bike"], ["Silver touring bike", "Silbernes Tourenrad"], ["Green road bike", "Grünes Rennrad"], ["Red children's bike", "Rotes Kinderrad"]],
  phone: [["Black phone", "Schwarzes Telefon"], ["White phone", "Weißes Telefon"], ["Blue tablet", "Blaues Tablet"], ["Red phone", "Rotes Telefon"]],
  appliance: [["Vacuum cleaner", "Staubsauger"], ["Drill", "Bohrmaschine"], ["Washing machine", "Waschmaschine"], ["Coffee machine", "Kaffeemaschine"]],
  garage: [["Grey small car", "Grauer Kleinwagen"], ["Blue van", "Blauer Transporter"], ["Red estate car", "Roter Kombi"], ["White small car", "Weißer Kleinwagen"]],
  tailor: [["Winter coat", "Wintermantel"], ["Trousers", "Hose"], ["Leather boots", "Lederstiefel"], ["Summer dress", "Sommerkleid"]],
};
const FRIEDA = "Frieda Lorenz";
/** Who had something repaired in the last weeks, beside those whose item is here now. */
export const REGULARS = ["Frieda Lorenz", "Karl Lorenzen", "Lore Lorbeer", "Anna Winter", "Jan Brühl", "Bernd Kruse", "Carla Voss", "Deniz Polat", "Elif Sahin", "Felix Ahrens", "Gesa Thiel", "Holger Dietz", "Irina Wolkow", "Jonna Riek", "Kai Lindemann", "Lotte Brandner", "Milan Novak", "Nele Harms", "Omar Khalil", "Pia Sander", "Quirin Moll", "Renate Fink", "Sven Olsen", "Tilda Krone", "Umut Yildiz", "Vera Stahl", "Wim Jansen", "Xenia Papadakis", "Yusuf Demirel", "Zoe Martens"];
const PACKS: Record<string, string[]> = { bike: ["city", "flat", "small", "large", "city", "ebike"], phone: ["battery", "protector", "display", "battery", "water"] };
const OTHER_PRICES: Record<string, Line> = {
  appliance: { type: "work", title: ["Carbon brushes", "Kohlebürsten"], gross: 4500 }, garage: { type: "work", title: ["Oil and filter", "Öl und Filter"], gross: 8900 }, tailor: { type: "work", title: ["Zip", "Reißverschluss"], gross: 2200 },
};
export const OVER: Over[] = stories.closed.map((c, i) => {
  const n = Number(c.no.slice(2));
  const nth = n - 961;
  const collected = c.collected ?? openDay("2027-02-15", Math.round((nth / 57) * 13) + (nth % 5));
  const quick = (c as { quick?: boolean }).quick === true;
  const received = quick ? c.collected! : c.no === "R-0987" ? "2027-02-10" : openDay("2027-02-08", Math.round((nth / 57) * 12));
  const packs = PACKS[c.kind];
  const hour = String(9 + (nth % 8 + 8) % 8).padStart(2, "0");
  const lines: Line[] = c.no === "R-0987" ? (stories.r0987.lines as unknown as Line[]) : quick ? [packageLine("flat")] : packs === undefined ? [OTHER_PRICES[c.kind]!] : [packageLine(packs[i % packs.length]!)];
  const looks = LOOKS[c.kind]!;
  const regular = REGULARS[(nth * 7) % REGULARS.length]!;
  // Frieda Lorenz has two bikes and no phone.
  const who = c.who ?? (quick ? "" : regular === FRIEDA && c.kind !== "bike" ? REGULARS[1]! : regular);
  return {
    no: c.no, kind: c.kind, quick, lines, who,
    tech: c.kind === "phone" ? (i % 2 === 0 ? "henrik" : "sofia") : i % 2 === 0 ? "timo" : "aylin",
    received: `${received} ${quick ? "10:02" : `${hour}:${nth % 2 === 0 ? "10" : "40"}`}`,
    ready: quick ? stories.r1048.at : `${collected > openDay(received, 1) ? openDay(received, 1) : collected} 09:20`,
    collected: quick ? stories.r1048.at : `${collected} ${String(11 + (i % 6))}:${i % 2 === 0 ? "05" : "35"}`,
    title: quick ? ["Bike", "Fahrrad"] : c.no === "R-0987" ? ["Red city bike", "Rotes Stadtrad"] : who === FRIEDA ? ["Blue e-bike", "Blaues E-Bike"] : looks[i % looks.length]!,
  };
});
/** Every job of the sample by its number, over or not. */
export const jobLabel = (no: string): string => `job:${no}`;
export const seqOf = (no: string): number => Number(no.replace(/^\D+/, ""));
