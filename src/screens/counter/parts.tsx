/** What the counter's screens share: an item's picture, the steps of a drop-off. */
import { useState } from "react";

import "./counter.css";

import { iconOf } from "../../components/icons.ts";
import { StepBar } from "../../components/job.tsx";
import { Icon, type IconName } from "../../components/ui.tsx";
import { num, str, type Row } from "../../data/rows.ts";
import { translator, useI18n, type T } from "../../i18n/index.tsx";
import { matchLanguage, type Language } from "../../i18n/locale.ts";
import { leadsTo } from "../../staff/find.ts";
import { mayOpen } from "../../staff/nav.ts";
import { emptyItem, photosOf, readKinds, type DraftItem, type Kind, type SaveWords } from "../../staff/ports/counter.ts";
import type { StaffPort } from "../../staff/port.ts";
import { goStaff, staff, tell } from "../../staff/state.ts";

export { Failed, useEvery, useLast, useSaving } from "../../components/saving.tsx";
export { SignaturePad, type Written } from "../../components/SignaturePad.tsx";

// ── colours and names ──
export const COLOURS = ["red", "blue", "green", "black", "white", "silver"] as const;
export type Colour = (typeof COLOURS)[number];
const PAINT: Record<string, string> = { red: "#b8382f", blue: "#2f64a8", green: "#2f7d52", black: "#23292b", white: "#eceeec", silver: "#8d979b" };
export const isColour = (c: string | null): c is Colour => c !== null && (COLOURS as readonly string[]).includes(c);
export const Swatch = ({ colour }: { colour: Colour }) => <span aria-hidden="true" className="c-swatch" style={{ background: PAINT[colour] }} />;
/** English writes an item small in the middle of a name; other languages write it as the shop did. */
const inside = (word: string, locale: string): string => (locale.startsWith("en") ? word.charAt(0).toLowerCase() + word.slice(1) : word);
/** "Blue bike": what an item is called on its label, its list and its slip. Never whose it is. */
export function titleOf(t: T, locale: string, item: DraftItem, kind: Kind | undefined): string {
  if (item.title !== null) return item.title;
  // An e-bike is called one: the question that asks for it is its name.
  const e = kind?.questions.find((q) => q.key === "ebike");
  const word = inside(e !== undefined && item.answers[e.id] === "yes" ? e.text.replace(/\s*\?$/, "") : (kind?.word ?? t("counter.item.plain")), locale);
  const colour = (item.colour ?? "").trim();
  if (colour === "") return word.charAt(0).toUpperCase() + word.slice(1);
  return isColour(colour) ? t(`counter.item.${colour}`, { item: word }) : t("counter.item.other", { colour: colour.charAt(0).toUpperCase() + colour.slice(1), item: word });
}
/** The same words, and what the item is called in the customer's own language: it stands on their slip, their mails and their page. */
export async function saveWordsFor(port: StaffPort, t: T, locale: string, language: string): Promise<SaveWords> {
  const words = saveWords(t, locale);
  const theirs = matchLanguage(language);
  if (theirs === null || theirs === locale) return words;
  const kinds = await import("../../i18n/load.ts").then((m) => m.loadWords(theirs)).then(() => readKinds(port, theirs));
  const said = translator(theirs);
  // A name somebody typed is a name; only one put together here is put together again.
  return { ...words, theirsOf: (item, kind) => (item.title !== null && item.title !== titleOf(t, locale, { ...item, title: null }, kind) ? item.title : titleOf(said, theirs, { ...item, title: null }, kinds.find((k) => k.id === kind.id))) };
}
/** What a job's item is called in another language than the shop's: put together there again, unless somebody named it. */
export async function retitled(port: StaffPort, shop: Language, theirs: Language): Promise<{ kinds: Kind[]; titled: (job: Row, item: Row | undefined, answers: readonly Row[]) => string | null }> {
  const load = await import("../../i18n/load.ts");
  await Promise.all([load.loadWords(shop), load.loadWords(theirs)]);
  const [kinds, there] = await Promise.all([readKinds(port, shop), readKinds(port, theirs)]);
  const [here, said] = [translator(shop), translator(theirs)];
  const titled = (job: Row, item: Row | undefined, answers: readonly Row[]): string | null => {
    const own = str(job["public_title"]);
    const drawn = emptyItem({ kindId: str(job["kind_id"]), colour: str(item?.["colour"]) ?? paintIn(here, own), answers: Object.fromEntries(answers.map((a) => [String(a["question_id"]), str(a["answer"]) ?? ""])) });
    const by = (all: readonly Kind[]) => all.find((k) => k.id === drawn.kindId);
    return own === titleOf(here, shop, drawn, by(kinds)) ? titleOf(said, theirs, drawn, by(there)) : own;
  };
  return { kinds, titled };
}
export const saveWords = (t: T, locale: string): SaveWords => ({ titleOf: (item, kind) => titleOf(t, locale, item, kind), battery: t("counter.stays.battery"), key: t("counter.stays.key") });

/** Its photo, or a plain picture of its kind in its colour until there is one. */
export function ItemPicture({ src, icon, colour, label = "", w, h }: { src?: string | null; icon?: string | undefined; colour?: string | null | undefined; label?: string; w?: number | string; h?: number | string }) {
  const [bad, setBad] = useState(false);
  const size = { width: w ?? "100%", height: h ?? "100%" };
  if (src !== null && src !== undefined && src !== "" && !bad) return <img className="c-pic" src={src} alt={label} style={size} loading="lazy" onError={() => setBad(true)} />;
  const name: IconName = iconOf(icon);
  return (
    <span className={colour === "white" ? "c-pic none pale" : "c-pic none"} style={size} {...(label === "" ? { "aria-hidden": true } : { role: "img", "aria-label": label })}>
      <Icon name={name} size={typeof h === "number" ? Math.round(h * 0.56) : 56} style={{ color: colour === "black" ? "var(--c-black)" : (PAINT[colour ?? ""] ?? "currentColor") }} />
    </span>
  );
}
/** The colour a name begins or ends with ("Red bike", "Fahrrad, rot"), for the plain picture of an item known by its name alone. */
export function paintIn(t: T, title: unknown): string | null {
  const text = (str(title) ?? "").toLowerCase();
  return COLOURS.find((c) => ((word) => text.startsWith(word) || text.endsWith(` ${word}`))(t(`counter.colour.${c}`).toLowerCase())) ?? null;
}
export function pictureOf(port: StaffPort, job: Row, item: Row | undefined | null, drop?: Row | null): string | null {
  return port.fileUrl(str(job["picture"])) ?? port.fileUrl(item?.["photo"]) ?? (drop == null ? null : port.fileUrl(photosOf(drop)[0]));
}

// ── the way through a drop-off ──
const STEPS = ["who", "item", "photos", "promise", "slip"] as const satisfies readonly string[];
export function DropSteps({ at }: { at: number }) {
  const { t } = useI18n();
  return <StepBar steps={STEPS.map((s) => t(`counter.step.${s}`))} at={at} />;
}

/**
 * What a scan at the counter opens: an item that is ready is handed over, any other job is opened, a slip opens what its
 * drop-off waits for, and words are looked for.
 */
export async function openScanned(port: StaffPort, text: string): Promise<void> {
  const me = port.me();
  const found = await leadsTo(port, text, (view) => mayOpen(me, view));
  if (found !== null) return goStaff(found.view, found.rest);
  staff.set({ find: text });
  goStaff("jobs");
}
/** The same, from a field: without a connection it says so and stays. */
export const scanned = (port: StaffPort, t: T) => (text: string) => void openScanned(port, text).catch(() => tell(`${t("state.offline")} ${t("counter.scanAgain")}`));

/** "Oct 2026": short enough for a line in a list. */
export const shortMonth = (locale: string, day: string): string => new Intl.DateTimeFormat(locale.startsWith("ar") ? "ar-u-nu-latn" : locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
/** "Tuesday 9 March". */
export const longDay = (locale: string, day: string): string => new Intl.DateTimeFormat(locale.startsWith("en") ? "en-GB" : locale.startsWith("ar") ? "ar-u-nu-latn" : locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`)).replace(",", locale.startsWith("en") ? "" : ",");

/** The picture sent is small enough for a slow line, and turned the way it was taken. */
export async function shrink(file: Blob, longest = 1800): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85))) ?? file;
  } catch {
    return file;
  }
}

export const minutesSince = (port: StaffPort, at: string): number => Math.max(0, Math.round((port.now() - Date.parse(at)) / 60_000));
export const daysSince = (at: string, day: string): number => Math.max(0, Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${at}T12:00:00Z`)) / 86_400_000));
export const amount = (v: unknown): number => num(v) ?? 0;
