/** What the pages of money and the shelf share: whose item it is, an amount as it is typed, a press that is sent again as it was. */
import { useEffect, useRef, type ReactNode } from "react";

import "./money.css";

import { Tag } from "../../components/job.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Icon, type IconName } from "../../components/ui.tsx";
import { num, str, type Row } from "../../data/rows.ts";
import { translator, useI18n, type T } from "../../i18n/index.tsx";
import { matchLanguage } from "../../i18n/locale.ts";
import { refusalOf } from "../../staff/port.ts";
import type { Async } from "../../state/useAsync.ts";
import type { StaffPort } from "../../staff/ports/money.ts";
import { ItemPicture, paintIn } from "../counter/parts.tsx";

/** An amount as somebody here types it: 64.00, or 64,00. */
export const typed = (amount: number, locale: string): string => new Intl.NumberFormat(locale.startsWith("ar") ? "ar-u-nu-latn" : locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(amount);

const WAYS = { online: "send", card: "credit-card", bank_transfer: "landmark", till_receipt: "receipt" } as const satisfies Record<string, IconName>;
export type PaidWay = keyof typeof WAYS;
export const wayOf = (payment: Row): PaidWay => (str(payment["way"]) ?? "bank_transfer") in WAYS ? (payment["way"] as PaidWay) : "bank_transfer";
export const wayIcon = (way: PaidWay): IconName => WAYS[way];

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
        <span className="sm sub"><bdi>{who}</bdi>{more > 0 ? ` · ${t(more === 1 ? "money.more1" : "money.more", { n: more })}` : ""}</span>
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

const AROUND = "li, section, main";
/**
 * A saving that keeps the place of whoever works without a mouse: a button that is switched off or gone once it was pressed
 * takes the focus with it. Then the button gets it back, or what stood around it: never the next button, which a second
 * Enter would press.
 */
export function useSavingHere(): ReturnType<typeof useSaving> {
  const saving = useSaving();
  const last = useRef<{ el: HTMLElement; around: HTMLElement[] } | null>(null);
  useEffect(() => {
    const note = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      const around: HTMLElement[] = [];
      for (let up = el.closest<HTMLElement>(AROUND); up !== null; up = up.parentElement?.closest<HTMLElement>(AROUND) ?? null) around.push(up);
      last.current = around.length === 0 ? null : { el, around };
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);
  // After every drawing: only the page itself knows which of its buttons it took away.
  useEffect(() => {
    if (saving.busy) return undefined;
    const wait = setTimeout(() => {
      const was = last.current;
      if (was === null || (document.activeElement !== null && document.activeElement !== document.body)) return;
      if (was.el.isConnected && !was.el.matches(":disabled")) return was.el.focus({ preventScroll: true });
      const place = was.around.find((el) => el.isConnected);
      if (place === undefined) return;
      if (!place.hasAttribute("tabindex")) place.tabIndex = -1;
      place.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(wait);
  });
  return saving;
}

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
/** The rate all these lines have, or none when they differ. */
export function rateOf(lines: readonly Row[]): number | undefined {
  const rates = new Set(lines.map((l) => num(l["tax_rate"]) ?? 0));
  return rates.size === 1 ? [...rates][0] : undefined;
}

/** Once something was read it stays on the page: a line that breaks never takes away a save that waits for its answer. */
export function useKept<V>(read: Async<V> & { reload: () => void }): Async<V> & { reload: () => void } {
  const last = useRef<{ value: V } | null>(null);
  if (read.status === "ready") last.current = { value: read.value };
  // Refused is not a broken line: what somebody may not see any more goes.
  if (read.status === "error" && refusalOf(read.error) !== null) last.current = null;
  return read.status !== "ready" && last.current !== null ? { status: "ready", value: last.current.value, reload: read.reload } : read;
}
