/**
 * What the shop's page for customers reads and writes. `live.ts` is the shop's public API, `sample.ts` the made-up shop.
 *
 * It is everything a stranger is told: the shop's own words, the kinds it takes, and a day that is free, full or closed.
 * Never how many places are left, another request, or who works there.
 */
import type { FrameLink } from "@adminiumjs/public-client/frame";

export type Look = "bench" | "poster" | "editorial";
export const LOOKS: readonly Look[] = ["bench", "poster", "editorial"];
export const lookOf = (v: unknown): Look => LOOKS.find((l) => l === v) ?? "bench";

/** The shop as it presents itself. A text it wrote in several languages stays as it came; `wordsIn` picks one. */
export interface Shop {
  name: string;
  street: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  /** The hours in the shop's own words, when it wrote some. */
  hours: unknown;
  /** Whether it takes requests on this page now. */
  open: boolean;
  /** How many weeks ahead a day may be asked for. */
  weeks: number;
  look: Look;
}
export interface Hours {
  weekday: string;
  opens: string;
  closes: string;
}
export interface Question {
  id: string;
  text: unknown;
  answer: "yes_no" | "text" | "choice";
  choices: { key: string; label: unknown }[];
  /** "What is wrong?" with the usual answers to press. */
  usual: boolean;
}
export interface Kind {
  id: string;
  key: string;
  name: unknown;
  icon: string;
  questions: Question[];
}
export interface Offer {
  kinds: Kind[];
  /** The days of the week the shop is open; none until it has said so. */
  hours: Hours[];
}
export interface Day {
  /** `YYYY-MM-DD` on the shop's calendar. */
  day: string;
  state: "free" | "full" | "closed";
  /** Why the shop is closed that day, when it says so. */
  reason: unknown;
  /** The opening of that day: what a request for it carries. */
  at: string | null;
}
export interface Photo {
  id: string;
  blob: Blob;
  name: string;
}
export interface Ask {
  /** One request, however often it is sent. */
  key: string;
  kind: string;
  fault: string;
  photos: readonly Photo[];
  at: string;
  name: string;
  email: string | null;
  phone: string | null;
  language: string;
}

export const LEGAL_KINDS = ["notice", "privacy", "terms", "accessibility"] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];
export interface LegalText {
  body: string;
  /** The language it is written in; null when nobody said. */
  language: string | null;
}
export interface Legal {
  version: number | null;
  publishedAt: string | null;
  texts: Partial<Record<LegalKind, LegalText>>;
}

export type Trouble =
  /** Tried too often; `seconds` until the next try when Adminium says. */
  | { why: "many"; seconds: number | null }
  /** The shop has switched its page off meanwhile. */
  | { why: "off" }
  | { why: "photo"; id: string; problem: "big" | "kind" | "other" }
  /** A value was not taken. */
  | { why: "value"; what: "kind" | "fault" | "day" | "name" | "contact" | "other" }
  | { why: "offline" }
  | { why: "other" };
export class AskError extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble, cause?: unknown) {
    super(`the request was not taken: ${trouble.why}`, { cause });
    this.trouble = trouble;
  }
}

export interface PublicPort {
  readonly source: "sample" | "live";
  /** The shop's own website this page stands in, or null on an address of its own. */
  readonly frame: FrameLink | null;
  now(): number;
  zone(): string;
  currency(): string;
  shop(): Promise<Shop>;
  offer(): Promise<Offer>;
  /** Every day the shop's window reaches, from today on. */
  days(): Promise<Day[]>;
  legal(): Promise<Legal>;
  send(ask: Ask): Promise<void>;
}
