/** What the pages of money and the shelf share: whose item it is, an amount as it is typed, a press that is sent again as it was. */
import { useRef, type ReactNode } from "react";

import "./money.css";

import { Tag, type RateSum } from "../../components/job.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Icon, type IconName } from "../../components/ui.tsx";
import { num, str, type Row } from "../../data/rows.ts";
import { translator, useI18n, type T } from "../../i18n/index.tsx";
import { matchLanguage } from "../../i18n/locale.ts";
import { FormatProvider, useFormat } from "../../i18n/useFormat.tsx";
import { refusalOf } from "../../staff/port.ts";
import { cents } from "../../staff/ports/counter.ts";
import type { StaffPort } from "../../staff/ports/money.ts";
import { ItemPicture, paintIn } from "../counter/parts.tsx";

const WAYS = { online: "send", card: "credit-card", bank_transfer: "landmark", till_receipt: "receipt" } as const satisfies Record<string, IconName>;
export type PaidWay = keyof typeof WAYS;
export const wayOf = (payment: Row): PaidWay => (str(payment["way"]) ?? "bank_transfer") in WAYS ? (payment["way"] as PaidWay) : "bank_transfer";
export const wayIcon = (way: PaidWay): IconName => WAYS[way];

/** An invoice's amounts are in the currency it was made in, also after the shop has changed its own. */
export function InIts({ invoice, children }: { invoice: Row; children: ReactNode }) {
  const { zone } = useFormat();
  const currency = str(invoice["currency"]);
  return currency === null ? <>{children}</> : <FormatProvider zone={zone} currency={currency}>{children}</FormatProvider>;
}

export const lineIcon = (type: unknown): IconName => (type === "part" ? "package" : type === "check" ? "search" : "wrench");

export function Picture({ port, job, item, kind, w = 74, h = 56 }: { port: StaffPort; job: Row; item: Row | null | undefined; kind: Row | undefined; w?: number | string; h?: number }) {
  const { t } = useI18n();
  return <ItemPicture src={port.fileUrl(item?.["photo"])} icon={str(kind?.["icon"]) ?? undefined} colour={paintIn(t, job["public_title"])} label={str(job["public_title"]) ?? ""} w={w} h={h} />;
}
/** The item money is about: its picture, number and name, and whose it is. */
export const Which = ({ port, job, item, kind, who, more = 0 }: { port: StaffPort; job: Row; item: Row | null | undefined; kind: Row | undefined; who: ReactNode; more?: number }) => {
  const { t } = useI18n();
  return (
    <div className="row mo-which">
      <Picture port={port} job={job} item={item} kind={kind} />
      <div className="grow">
        <Tag no={String(job["number"])} />
        <b>{str(job["public_title"])}</b>
        <span className="sm sub"><bdi>{who}</bdi>{more > 0 ? ` · ${t("money.more", { n: more })}` : ""}</span>
      </div>
    </div>
  );
};
export const Line = ({ icon, title, sub, amount }: { icon: IconName; title: ReactNode; sub?: ReactNode; amount: ReactNode }) => (
  <li className="row mo-line">
    <span className="mo-ic"><Icon name={icon} /></span>
    <span className="grow">{title}{sub === undefined || sub === null ? null : <span className="sm sub mo-under">{sub}</span>}</span>
    {amount}
  </li>
);

/**
 * What a press sends is held until it is answered: a second try after a broken line sends the very same, so the key that
 * makes both one press never stands for something typed in between.
 */
export function useHeld<P>(saving: ReturnType<typeof useSaving>): { frozen: boolean; run: (make: () => P, work: (held: P) => Promise<void>) => Promise<boolean> } {
  const held = useRef<P | null>(null);
  const run = (make: () => P, work: (held: P) => Promise<void>) =>
    saving.run(async () => {
      held.current ??= make();
      try {
        await work(held.current);
        held.current = null;
      } catch (error) {
        // Refused is answered: nothing was written, and what is typed next is a new press.
        if (refusalOf(error) !== null) held.current = null;
        throw error;
      }
    });
  return { run, frozen: saving.failed && held.current !== null };
}
/** The words for one customer, in their language: a reminder or a letter is written in it, whatever this page speaks. */
export async function wordsFor(job: Row, here: string): Promise<{ t: T; locale: string }> {
  const theirs = matchLanguage(str(job["language"]));
  if (theirs === null || theirs === undefined) return { t: translator(here), locale: here };
  if (theirs !== here) {
    const { loadWords } = await import("../../i18n/load.ts");
    await loadWords(theirs);
  }
  return { t: translator(theirs), locale: theirs };
}
/** What the lines of each rate come to, the highest rate first. */
export function byRate(lines: readonly Row[]): RateSum[] {
  const sums = new Map<number, { net: number; tax: number }>();
  for (const l of lines) {
    if (l["kind"] === "note") continue;
    const rate = num(l["tax_rate"]) ?? 0;
    const sum = sums.get(rate) ?? { net: 0, tax: 0 };
    sums.set(rate, { net: sum.net + cents(l["net"]), tax: sum.tax + cents(l["tax"]) });
  }
  return [...sums].sort(([a], [b]) => b - a).map(([rate, s]) => ({ rate, net: s.net / 100, tax: s.tax / 100 }));
}
/** The rate all these lines have, or none when they differ. */
export function rateOf(lines: readonly Row[]): number | undefined {
  const rates = new Set(lines.map((l) => num(l["tax_rate"]) ?? 0));
  return rates.size === 1 ? [...rates][0] : undefined;
}
