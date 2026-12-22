/** What the counter's screens share: an item's picture, the steps of a drop-off, a name written with a finger, one press at a time. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

import "./counter.css";

import { iconOf } from "../../components/icons.ts";
import { StepBar } from "../../components/job.tsx";
import { Refused } from "../../components/States.tsx";
import { Btn, classes, Icon, type IconName } from "../../components/ui.tsx";
import { num, str, yes, type Row } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n, type T } from "../../i18n/index.tsx";
import { askedFor, jobOf } from "../../staff/find.ts";
import type { DraftItem, Kind, SaveWords } from "../../staff/ports/counter.ts";
import type { StaffPort } from "../../staff/port.ts";
import { goStaff, staff, tell } from "../../staff/state.ts";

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
export const saveWords = (t: T, locale: string): SaveWords => ({ titleOf: (item, kind) => titleOf(t, locale, item, kind), battery: t("counter.stays.battery"), key: t("counter.stays.key") });

/** Its photo, or a plain picture of its kind in its colour until there is one. */
export function ItemPicture({ src, icon, colour, label = "", w, h }: { src?: string | null; icon?: string | undefined; colour?: string | null | undefined; label?: string; w?: number | string; h?: number | string }) {
  const [bad, setBad] = useState(false);
  const size = { width: w ?? "100%", height: h ?? "100%" };
  if (src !== null && src !== undefined && src !== "" && !bad) return <img className="c-pic" src={src} alt={label} style={size} loading="lazy" onError={() => setBad(true)} />;
  const name: IconName = iconOf(icon);
  return (
    <span className="c-pic none" style={size} {...(label === "" ? { "aria-hidden": true } : { role: "img", "aria-label": label })}>
      <Icon name={name} size={typeof h === "number" ? Math.round(h * 0.56) : 56} style={{ color: colour === "black" ? "var(--c-black)" : (PAINT[colour ?? ""] ?? "currentColor") }} />
    </span>
  );
}
/** The colour a name begins with, for the plain picture of an item known by its name alone. */
export function paintIn(t: T, title: unknown): string | null {
  const text = (str(title) ?? "").toLowerCase();
  return COLOURS.find((c) => text.startsWith(t(`counter.colour.${c}`).toLowerCase())) ?? null;
}
export function pictureOf(port: StaffPort, job: Row, item: Row | undefined | null, drop?: Row | null): string | null {
  return port.fileUrl(item?.["photo"]) ?? port.fileUrl(drop == null ? null : (Array.isArray(drop["photos"]) ? drop["photos"][0] : null)) ?? (job["photo"] === undefined ? null : port.fileUrl(job["photo"]));
}

// ── the way through a drop-off ──
const STEPS = ["who", "item", "photos", "promise", "slip"] as const satisfies readonly string[];
export function DropSteps({ at }: { at: number }) {
  const { t } = useI18n();
  return <StepBar steps={STEPS.map((s) => t(`counter.step.${s}`))} at={at} />;
}
export const Counted = ({ n, one, many }: { n: number; one: MessageKey; many: MessageKey }) => <>{useI18n().rich(n === 1 ? one : many, { n })}</>;

/** The one press that saves: a second one while it is on its way does nothing, and what went wrong stays to be read. */
export function useSaving(): { busy: boolean; error: unknown; failed: boolean; run: (work: () => Promise<void>) => Promise<boolean>; clear: () => void } {
  const [state, setState] = useState<{ busy: boolean; error: unknown; failed: boolean }>({ busy: false, error: null, failed: false });
  const on = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const run = useCallback(async (work: () => Promise<void>) => {
    if (on.current) return false;
    on.current = true;
    setState({ busy: true, error: null, failed: false });
    try {
      await work();
      if (here.current) setState({ busy: false, error: null, failed: false });
      return true;
    } catch (error) {
      if (import.meta.env.DEV) console.error(error);
      if (here.current) setState({ busy: false, error, failed: true });
      return false;
    } finally {
      on.current = false;
    }
  }, []);
  const clear = useCallback(() => setState({ busy: false, error: null, failed: false }), []);
  return { ...state, run, clear };
}
export const Failed = ({ saving, children, onRetry }: { saving: ReturnType<typeof useSaving>; children?: ReactNode; onRetry?: () => void }) => (saving.failed ? <Refused error={saving.error} onRetry={onRetry}>{children}</Refused> : null);

/** Read again every so often while somebody may look at it, and when they come back to it. */
export function useEvery(ms: number, again: () => void): void {
  const call = useRef(again);
  call.current = again;
  useEffect(() => {
    const go = () => document.visibilityState !== "hidden" && call.current();
    const id = setInterval(go, ms);
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", go);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", go);
      document.removeEventListener("visibilitychange", go);
    };
  }, [ms]);
}
/** The last thing that was read, so a page without a connection still shows it. */
export function useLast<V>(value: V | null): V | null {
  const last = useRef<V | null>(value);
  if (value !== null) last.current = value;
  return last.current;
}

/**
 * What a scan at the counter opens: an item that is ready is handed over, any other job is opened, a slip opens what its
 * drop-off waits for, and words are looked for.
 */
export async function openScanned(port: StaffPort, text: string): Promise<void> {
  const asked = askedFor(text);
  if (asked.kind === "job") {
    const job = await jobOf(port, text);
    if (job !== null) return goStaff(job["state"] === "ready" ? "handover" : "job", String(job["id"]));
  } else if (asked.kind === "drop_off") {
    const [drop] = await port.rows("drop_offs", { where: [{ column: "number", op: "eq", value: asked.number }], limit: 1 });
    if (drop !== undefined) {
      const id = String(drop["id"]);
      const jobs = await port.rows("jobs", { where: [{ column: "drop_off_id", op: "eq", value: id }], order: "id.asc" });
      const ready = jobs.find((j) => j["state"] === "ready");
      if (ready !== undefined) return goStaff("handover", String(ready["id"]));
      if (drop["state"] === "arrived" && !yes(drop["intake_done"])) return goStaff("photos", id);
      if (drop["state"] === "booked") return goStaff("dropoff");
      if (jobs.length === 1) return goStaff("job", String(jobs[0]!["id"]));
    }
  }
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

// ── a name written with a finger ──
export interface Written {
  /** The picture of it, or null while nothing is written. */
  picture: () => Promise<Blob | null>;
}
export function SignaturePad({ height, bad = false, onWritten, hold }: { height: number; bad?: boolean; onWritten: (written: boolean) => void; hold: (pad: Written) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const lines = useRef<[number, number][][]>([]);
  const [any, setAny] = useState(false);
  const draw = useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext?.("2d") ?? null;
    if (el === null || ctx === null) return;
    const box = el.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    if (el.width !== Math.round(box.width * ratio) || el.height !== Math.round(box.height * ratio)) {
      el.width = Math.round(box.width * ratio);
      el.height = Math.round(box.height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    stroke(ctx, lines.current, getComputedStyle(el).color);
  }, []);
  useLayoutEffect(() => {
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [draw, height]);
  useEffect(() => {
    hold({
      picture: async () => {
        if (lines.current.length === 0) return null;
        // On paper and in either look: always dark on nothing.
        const all = lines.current.flat();
        const [w, h] = [Math.max(...all.map(([x]) => x)) + 12, Math.max(...all.map(([, y]) => y)) + 12];
        const out = document.createElement("canvas");
        out.width = Math.ceil(w * 2);
        out.height = Math.ceil(h * 2);
        const ctx = out.getContext?.("2d") ?? null;
        if (ctx === null) return new Blob([JSON.stringify(lines.current)], { type: "image/png" });
        ctx.scale(2, 2);
        stroke(ctx, lines.current, "#142224");
        return new Promise((done) => out.toBlob(done, "image/png"));
      },
    });
  }, [hold]);
  const at = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  return (
    <div className="fld">
      <span className="c-h2">{t("counter.sign.title")}</span>
      <div className={classes("c-sign", bad && "bad")} style={{ height }}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={any ? t("counter.sign.there") : t("counter.sign.here")}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            lines.current.push([at(e)]);
            if (!any) onWritten(true);
            setAny(true);
            draw();
          }}
          onPointerMove={(e) => {
            if (e.buttons === 0 || lines.current.length === 0) return;
            lines.current.at(-1)!.push(at(e));
            draw();
          }}
        />
        <span className="line" aria-hidden="true" />
        <Btn
          kind="quiet"
          onClick={() => {
            lines.current = [];
            setAny(false);
            onWritten(false);
            draw();
          }}
        >
          {t("counter.sign.clear")}
        </Btn>
      </div>
    </div>
  );
}
function stroke(ctx: CanvasRenderingContext2D, lines: readonly (readonly [number, number])[][], colour: string): void {
  ctx.strokeStyle = ctx.fillStyle = colour;
  ctx.lineWidth = 2.6;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const line of lines) {
    ctx.beginPath();
    ctx.moveTo(...line[0]!);
    if (line.length === 1) ctx.lineTo(line[0]![0] + 0.1, line[0]![1]);
    for (const [i, [x, y]] of line.entries()) {
      const next = line[i + 1];
      if (i > 0) ctx.quadraticCurveTo(x, y, next === undefined ? x : (x + next[0]) / 2, next === undefined ? y : (y + next[1]) / 2);
    }
    ctx.stroke();
  }
}

/** Which of the day's rooms a proposal stands in, in words. */
export const minutesSince = (port: StaffPort, at: string): number => Math.max(0, Math.round((port.now() - Date.parse(at)) / 60_000));
export const daysSince = (at: string, day: string): number => Math.max(0, Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${at}T12:00:00Z`)) / 86_400_000));
export const amount = (v: unknown): number => num(v) ?? 0;
