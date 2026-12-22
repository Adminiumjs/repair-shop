/** What the screens of an estimate share: a job's title, a line's picture, a moment in few words, and words to a customer. */
import { BookOpen, Layers, StickyNote, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import "./estimates.css";

import { Tag } from "../../components/job.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { Btn, classes, Icon, Mono, Say, TextArea, type BtnProps, type IconName } from "../../components/ui.tsx";
import { shortName, str, yes, type Row } from "../../data/rows.ts";
import { addDays, instantIn, weekdayText } from "../../i18n/format.ts";
import { translator, useI18n, type T } from "../../i18n/index.tsx";
import { matchLanguage } from "../../i18n/locale.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { giveBack, Moved, photosIn, promise, writeTo } from "../../staff/ports/estimates.ts";
import { changed, goStaff, staff, tell } from "../../staff/state.ts";
import { Failed, useSaving } from "../counter/parts.tsx";

const OWN = { "sticky-note": StickyNote, "book-open": BookOpen } satisfies Record<string, LucideIcon>;
/** A button with an icon only these screens use. */
export function OwnBtn({ own, children, ...rest }: { own: keyof typeof OWN } & BtnProps) {
  const Glyph = OWN[own];
  return (
    <Btn {...rest}>
      <span className="es-own">
        <Glyph size={18} strokeWidth={2} aria-hidden="true" />
        {children}
      </span>
    </Btn>
  );
}
/** One version takes the place of another. */
export const Over = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <div className="say warn" role="status">
    <Layers size={20} strokeWidth={2} aria-hidden="true" />
    <div className="grow">
      <b>{title}</b> {children}
    </div>
  </div>
);
/** The job somebody is on the phone about: "Gave the answer now" leads from the call to its answer. */
export const onThePhone: { job: string | null } = { job: null };

// ── names ──
export const itemOf = (job: Row): string => str(job["public_title"]) ?? str(job["number"]) ?? "";
/** The whole name for whoever reads customers, "Lena K." for the bench. */
export const nameOf = (job: Row, person: Row | null): string => str(person?.["name"]) ?? shortName(str(job["customer_short"]) ?? "");
export const firstOf = (name: string): string => name.trim().split(/\s+/)[0] ?? "";
/** English writes an item small in the middle of a sentence; other languages write it as the shop did. */
export const inside = (title: string, locale: string): string => (locale.startsWith("en") && !/^[A-Z][A-Z0-9-]/.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title);
export const JobTitle = ({ job, children }: { job: Row; children?: ReactNode }) => (
  <span className="es-title">
    <Tag no={str(job["number"]) ?? ""} big />
    <span>{children ?? itemOf(job)}</span>
  </span>
);
/** A job in a list: its tag, what it is and whose. */
export const JobCell = ({ job, person, tight = false }: { job: Row; person: Row | null; tight?: boolean }) => (
  <span className={classes("es-job", tight && "tight")}>
    <Tag no={str(job["number"]) ?? ""} />
    <span>
      <b>{itemOf(job)}</b>
      {tight ? " " : <br />}
      <bdi className="mut">{shortName(nameOf(job, person))}</bdi>
    </span>
  </span>
);

// ── a moment ──
/** "10:12" today, "Mon 17:40" in the last days, "Thu 4 Mar" before. */
export function Since({ at, now }: { at: string; now: number }) {
  const { locale } = useI18n();
  const f = useFormat();
  const [day, today] = [f.dayOf(at), f.dayOf(new Date(now).toISOString())];
  if (day === today) return <Mono>{f.time(at)}</Mono>;
  return day < today && day > addDays(today, -5) ? <span className="d">{weekdayText(locale, day)} <Mono>{f.time(at)}</Mono></span> : <span className="d">{f.day(at)}</span>;
}
export const daysAgo = (day: string, today: string): number => Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86_400_000));

// ── a line ──
export const TYPE_ICON: Record<string, IconName> = { work: "wrench", part: "package", check: "search", note: "file-text" };
export function Picture({ port, photos, type, label, className }: { port: StaffPort; photos: unknown; type: string; label: string; className?: string }) {
  const [bad, setBad] = useState(false);
  const url = port.fileUrl(photosIn(photos)[0]);
  return url === null || bad ? <span className={classes("es-pic none", className)} aria-hidden="true"><Icon name={TYPE_ICON[type] ?? "wrench"} size={24} /></span> : <img className={classes("es-pic", className)} src={url} alt={label} loading="lazy" onError={() => setBad(true)} />;
}
export const PART_STATES = ["new", "used", "refurbished", "original", "compatible"] as const;
export const partWord = (t: T, state: unknown): string => t(`estimates.partState.${PART_STATES.find((s) => s === state) ?? "new"}`);

// ── words to a customer ──
/** What the shop writes to a customer is in their language, whatever language this page speaks. */
export function useTheirWords(job: Row | null): { t: T; locale: string } {
  const { t, locale } = useI18n();
  const theirs = matchLanguage(str(job?.["language"])) ?? null;
  const [ready, setReady] = useState<string | null>(null);
  useEffect(() => {
    if (theirs === null || theirs === locale) return;
    let on = true;
    void import("../../i18n/load.ts").then((m) => m.loadWords(theirs)).then(() => on && setReady(theirs), () => undefined);
    return () => {
      on = false;
    };
  }, [theirs, locale]);
  return theirs !== null && theirs !== locale && ready === theirs ? { t: translator(theirs), locale: theirs } : { t, locale };
}
/** Whether words can reach them without a call: a mail address, or a phone that takes texts. `on`: the shop's switch for them. */
export function reaches(job: Row, person: Row | null, on: unknown): boolean {
  if (!yes(on ?? true)) return false;
  const channel = str(job["channel"]) ?? "mail";
  // Texts go out only where a provider is connected.
  const [mail, phone] = [str(person?.["email"]) !== null, str(person?.["phone"]) !== null && staff.get().texts];
  return channel === "both" ? mail || phone : channel === "text" ? phone : mail;
}
/** Words of the shop to one customer, read once more before they go. */
export function WriteSheet({ port, job, title, start, quote, answers = null, done, onClose }: { port: StaffPort; job: Row; title: ReactNode; start: string; quote?: string | null; answers?: unknown; done: string; onClose: () => void }) {
  const { t } = useI18n();
  const [body, setBody] = useState(start);
  const typed = useRef(false);
  // Their language may be fetched a moment after the sheet is open.
  useEffect(() => {
    if (!typed.current) setBody(start);
  }, [start]);
  const saving = useSaving();
  const send = () =>
    void saving.run(async () => {
      await writeTo(port, job["id"], body.trim(), answers);
      tell(done);
      changed();
      onClose();
    });
  return (
    <Sheet title={title} onClose={onClose} foot={<Btn kind="main" size="big" icon="send" busy={saving.busy} disabled={body.trim() === ""} onClick={send}>{t("estimates.send")}</Btn>}>
      <div className="row">
        <Tag no={str(job["number"]) ?? ""} />
        <span>{itemOf(job)}</span>
      </div>
      {quote != null ? <blockquote className="es-quote">{quote}</blockquote> : null}
      <TextArea
        label={t("estimates.yourWords")}
        hint={t("estimates.yourWordsHint")}
        rows={6}
        value={body}
        onChange={(e) => {
          typed.current = true;
          setBody(e.target.value);
        }}
        autoFocus
      />
      <Failed saving={saving} />
    </Sheet>
  );
}
/** A part comes later than was promised: another day is promised, and Adminium tells the customer. */
export function LaterSheet({ port, job, person, reach, due, onClose }: { port: StaffPort; job: Row; person: Row | null; reach: boolean; due: string | null; onClose: () => void }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const today = f.dayOf(new Date(port.now()).toISOString());
  const was = str(job["promised_at"]);
  const [day, setDay] = useState(due !== null && due > today ? due : "");
  const [time, setTime] = useState(was === null ? "17:00" : f.time(was));
  const saving = useSaving();
  const same = was !== null && f.dayOf(was) === day && f.time(was) === time;
  const save = () =>
    void saving.run(async () => {
      await promise(port, job, instantIn(day, time, f.zone));
      tell(t(reach ? "estimates.later.told" : "estimates.later.saved"));
      changed();
      onClose();
    });
  return (
    <Sheet title={t("estimates.later.title")} onClose={onClose} foot={<Btn kind="main" size="big" icon="send" busy={saving.busy} disabled={day === "" || day < today || time === "" || same} onClick={save}>{t(reach ? "estimates.later.tell" : "estimates.later.save")}</Btn>}>
      <JobCell job={job} person={person} />
      {was !== null ? <p>{rich("estimates.later.was", { day: <span className="d">{f.day(was)}</span>, time: f.time(was) })}</p> : null}
      <div className="es-pair">
        <label className="fld">
          <span>{t("estimates.later.day")}</span>
          <input type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="fld">
          <span>{t("estimates.later.time")}</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      {reach ? null : <Say tone="warn" icon="phone">{t("estimates.noReach")}</Say>}
      <Failed saving={saving} />
    </Sheet>
  );
}

// ── an amount that is typed ──
/** "1.234,50" and "1,234.50" are the same amount; anything else is none. */
export function amountIn(text: string): number | null {
  const s = text.trim().replace(/[\s€$£]/g, "");
  if (s === "") return null;
  const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  const after = last === -1 ? 0 : s.length - last - 1;
  // Three digits after the only mark could be either; nobody writes a tenth of a cent, so it is a thousand.
  const plain = last === -1 ? s : (after === 1 || after === 2) && /^(\d*|\d{1,3}([.,]\d{3})+)$/.test(s.slice(0, last)) ? `${s.slice(0, last).replace(/[.,]/g, "")}.${s.slice(last + 1)}` : /^\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, "") : "";
  return /^\d{1,8}(\.\d{1,2})?$/.test(plain) ? Number(plain) : null;
}
const latin = (locale: string) => (locale.startsWith("ar") ? "ar-u-nu-latn" : locale);
export const amountText = (n: number | null, locale: string): string => (n === null ? "" : new Intl.NumberFormat(latin(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(n));
export const countText = (n: number, locale: string): string => new Intl.NumberFormat(latin(locale), { maximumFractionDigits: 2, useGrouping: false }).format(n);

/** What a press just did, in the place of the button that is gone: read out, and the keyboard goes on from here. */
export function Told({ now, children }: { now: boolean; children: ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (now && (document.activeElement === null || document.activeElement === document.body)) at.current?.focus();
  }, [now]);
  return <div ref={at} className="es-told" role="status" tabIndex={-1}>{children}</div>;
}

/** An item nobody wants repaired goes to Ready; false when it is not safe and nobody has told the customer: the job's page asks for that. */
export async function toReady(port: StaffPort, job: Row, say: (key: "estimates.waiting.readyDone" | "estimates.unsafe") => string): Promise<boolean> {
  try {
    await giveBack(port, job);
  } catch (error) {
    if (!(error instanceof Moved && error.why === "unsafe")) throw error;
    tell(say("estimates.unsafe"));
    goStaff("job", String(job["id"]));
    return false;
  }
  tell(say("estimates.waiting.readyDone"));
  changed();
  return true;
}
