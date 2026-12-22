/** The pieces the bench screens share: days and durations in few words, faces, the clock, checks, photos, and two sheets. */
import { Hand, Square, Upload, Users, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import "./workshop.css";

import { ScanField } from "../../components/Scan.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { Refused, wordsFor } from "../../components/States.tsx";
import { JOB_STATE, Tag } from "../../components/job.tsx";
import { Btn, classes, Icon, Initials, Mono, Say, TextField, Tick, type BtnProps, type IconName } from "../../components/ui.tsx";
import { num, shortName, str, wordsIn, yes, type Row } from "../../data/rows.ts";
import { addDays, weekdayText } from "../../i18n/format.ts";
import { useI18n, type T } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { jobOf } from "../../staff/find.ts";
import { refusalOf, type StaffPort } from "../../staff/port.ts";
import { checksOfJob, endAt, isDone, likelyEnd, OUTCOMES, untold, type Check, type Outcome, type Telling, type Way, type Why } from "../../staff/ports/workshop.ts";
import { goStaff, tell } from "../../staff/state.ts";
import { useScanner } from "../../staff/useScanner.ts";
import { send, useKept } from "./kept.ts";

const OWN = { square: Square, hand: Hand, users: Users, upload: Upload } satisfies Record<string, LucideIcon>;
export type OwnIcon = keyof typeof OWN;
export function Own({ name, size = 18 }: { name: OwnIcon; size?: number }) {
  const Glyph = OWN[name];
  return <Glyph size={size} strokeWidth={2} aria-hidden="true" style={{ flexShrink: 0, display: "block" }} />;
}
/** A button with an icon only the bench uses. */
export const OwnBtn = ({ own, children, busy, ...rest }: { own: OwnIcon } & BtnProps) => (
  <Btn busy={busy} {...rest}>
    <span className="ws-own">
      {busy === true ? null : <Own name={own} size={rest.size === "big" ? 22 : 18} />}
      {children}
    </span>
  </Btn>
);

// ── few words ──
/** "45 min", "1 h 05". */
export const lasts = (t: T, minutes: number): string => {
  // Whole minutes: a clock stops at any second.
  const m = Math.max(0, Math.floor(minutes));
  return m < 60 ? t("workshop.min", { m }) : t("workshop.hm", { h: Math.floor(m / 60), m: String(m % 60).padStart(2, "0") });
};
/** "10:20" today, "Mon 17:40" in the last days, "Thu 4 Mar" before. */
export function Since({ at, now }: { at: string; now: number }) {
  const { locale } = useI18n();
  const f = useFormat();
  const [day, today] = [f.dayOf(at), f.dayOf(new Date(now).toISOString())];
  if (day === today) return <Mono>{f.time(at)}</Mono>;
  return day < today && day > addDays(today, -5) ? <>{weekdayText(locale, day)} <Mono>{f.time(at)}</Mono></> : <>{f.day(at)}</>;
}
/** "Mon" within a week, "Thu 4 Mar" beyond it. */
export function useDayWord(now: number): (day: string) => string {
  const { locale } = useI18n();
  const f = useFormat();
  const today = f.dayOf(new Date(now).toISOString());
  return (day) => (day > addDays(today, -7) && day < addDays(today, 7) ? weekdayText(locale, day) : f.day(day));
}
/** "today 16:00", "by Wed 10 Mar", or with its time. */
export function Promised({ at, now, time = true, late = false }: { at: unknown; now: number; time?: boolean; late?: boolean }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const moment = str(at);
  if (moment === null) return <>{t("workshop.noPromise")}</>;
  const today = f.dayOf(moment) === f.dayOf(new Date(now).toISOString());
  if (late) return <>{rich("workshop.lateWas", { day: today ? <Mono>{f.time(moment)}</Mono> : <>{f.day(moment)}</> })}</>;
  if (today) return <>{rich(time ? "workshop.byToday" : "workshop.today", { time: f.time(moment) })}</>;
  return time ? <>{rich("workshop.byDayTime", { day: <>{f.day(moment)}</>, time: f.time(moment) })}</> : <>{rich("workshop.byDay", { day: <>{f.day(moment)}</> })}</>;
}
export const titleOf = (job: Row | null): string => str(job?.["public_title"]) ?? str(job?.["number"]) ?? "";
/** "T. Brandt" of a stamp's whole name. */
export function byName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.length < 2 ? name : `${words[0]![0]!}. ${words.at(-1)!}`;
}
export const firstName = (person: Row | null | undefined): string => (str(person?.["name"]) ?? "").split(" ")[0]!;
export const customerOf = (job: Row): string => shortName(str(job["customer_short"]) ?? "");
export const textOfCheck = (check: Check, locale: string): string => wordsIn(check.item["text"], locale);
export function whyWords(t: T, why: Why): string {
  const n = why.n ?? 1;
  if (why.key === "missing") return n === 1 ? t("workshop.why.missing1") : t("workshop.why.missing", { n });
  if (why.key === "checks") return n === 1 ? t("workshop.why.checks1") : t("workshop.why.checks", { n });
  return t(`workshop.why.${why.key}`);
}

// ── no connection ──
/** On top of each bench screen: what waits to be sent, and what Adminium did not take when it came late. */
export function KeptBar({ port }: { port: StaffPort }) {
  const { t } = useI18n();
  const { list, offline, refused } = useKept();
  return (
    <>
      {offline || list.length > 0 ? (
        <Say tone="warn" icon="wifi-off" title={t("state.offline")} act={<Btn icon="refresh-cw" onClick={() => void send(port)}>{t("common.tryAgain")}</Btn>}>
          {list.length === 0 ? t("state.offlineSub") : list.length === 1 ? t("workshop.kept1") : t("workshop.kept", { n: list.length })}
        </Say>
      ) : null}
      {refused.map(({ press, error }) => (
        <Say key={press.id} tone="danger" icon="circle-x" title={t(`workshop.late.${press.act.do}`)}>
          {refusalOf(error) === null ? null : wordsFor(t, refusalOf(error)!)}
          {press.act.do === "note" || press.act.do === "finding" ? ` “${press.act.body}”` : null}
        </Say>
      ))}
    </>
  );
}

// ── the clock ──
export const Timer = ({ minutes, planned }: { minutes: number; planned: number }) => {
  const { t } = useI18n();
  return (
    <span className="ws-timer">
      <Icon name="timer" size={24} />
      <strong>{lasts(t, minutes)}</strong>
      {planned > 0 ? <span className="mut">{t("workshop.ofPlanned", { time: lasts(t, planned) })}</span> : null}
    </span>
  );
};
/** A clock from an earlier day: when did they stop? The shop's closing time is one press. */
export function WhenStopped({ time, no, hours, now, busy, onStop, onGoOn }: { time: Row; no: string; hours: readonly Row[]; now: number; busy: boolean; onStop: (at: string) => void; onGoOn: () => void }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const [typed, setTyped] = useState("");
  const [bad, setBad] = useState(false);
  const likely = likelyEnd(time, hours, f.zone);
  const save = () => {
    const at = endAt(time, typed, now, f.zone);
    setBad(at === null);
    if (at !== null) onStop(at);
  };
  return (
    <section className="card pad ws-now">
      <h2>{t("workshop.leftOn")}</h2>
      <p>{rich("workshop.leftOnSub", { no, since: <Since at={String(time["started_at"])} now={now} /> })}</p>
      {likely !== null ? (
        <Btn kind="main" size="big" wide busy={busy} onClick={() => onStop(likely)}>
          {t("workshop.atClosing", { time: f.time(likely) })}
        </Btn>
      ) : null}
      <form
        className="ws-typed"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <TextField label={t("workshop.stoppedAt")} type="time" value={typed} onChange={(e) => setTyped(e.target.value)} error={bad ? t("workshop.stoppedBad") : undefined} />
        <Btn size="glove" type="submit" disabled={busy || typed === ""}>{t("common.save")}</Btn>
      </form>
      <Btn kind="quiet" onClick={onGoOn}>{t("workshop.stillAtIt")}</Btn>
    </section>
  );
}

// ── sheets ──
const OUTCOME_ICON: Record<Outcome, IconName> = { repaired: "circle-check", not_repairable: "ban", returned_as_is: "undo-2", declined: "circle-x" };
/** Ready was pressed: how did it end? One more press, and the customer is told. */
export function OutcomeSheet({ port, job, busy, error, warn, only, onPick, onClose }: { port: StaffPort; job: Row; busy: string | null; error: unknown; warn?: ReactNode; only?: readonly Outcome[]; onPick: (outcome: Outcome, told: Telling[]) => void; onClose: () => void }) {
  const { t, locale } = useI18n();
  const id = String(job["id"]);
  const list = only ?? OUTCOMES;
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [lost, setLost] = useState<unknown>(null);
  // Read as the sheet opens, and again after a refusal: a check may have changed on another tablet.
  useEffect(() => {
    let here = true;
    checksOfJob(port, id).then((c) => { if (here) { setChecks(c); setLost(null); } }, (e: unknown) => { if (here) setLost(e); });
    return () => { here = false; };
  }, [port, id, error]);
  const [said, setSaid] = useState<Record<string, { on: boolean; words: string }>>({});
  const asked = checks === null ? [] : checks.filter((c) => list.some((o) => untold(checks, o).includes(c)));
  const saidOf = (c: Check) => said[String(c.item["id"])] ?? { on: false, words: "" };
  const put = (c: Check, patch: Partial<{ on: boolean; words: string }>) => setSaid((all) => ({ ...all, [String(c.item["id"])]: { ...(all[String(c.item["id"])] ?? { on: false, words: "" }), ...patch } }));
  const isSaid = (c: Check) => saidOf(c).on && saidOf(c).words.trim() !== "";
  const told = asked.filter(isSaid).map((c) => ({ itemId: String(c.item["id"]), words: saidOf(c).words.trim(), note: t("workshop.toldNote", { check: textOfCheck(c, locale), words: saidOf(c).words.trim() }) }));
  return (
    <Sheet title={<span className="row"><Tag no={str(job["number"]) ?? ""} /> {t("workshop.outcome")}</span>} onClose={onClose}>
      {warn}
      {asked.map((c) => (
        <div key={String(c.item["id"])} className="ws-told" role="group" aria-label={textOfCheck(c, locale)}>
          <Tick on={saidOf(c).on} onChange={(on) => put(c, { on })} label={t("workshop.told", { check: textOfCheck(c, locale) })} />
          <TextField label={t("workshop.toldHow")} maxLength={400} value={saidOf(c).words} onChange={(e) => put(c, { words: e.target.value })} />
          <span className="row wrap" style={{ gap: 8 }}>
            {(["workshop.told.counter", "workshop.told.phone", "workshop.told.refused"] as const).map((key) => (
              <Btn key={key} onClick={() => put(c, { words: saidOf(c).words.includes(t(key)) ? saidOf(c).words : [saidOf(c).words.trim(), t(key)].filter((w) => w !== "").join(". ") })}>{t(key)}</Btn>
            ))}
          </span>
        </div>
      ))}
      <div className="col stack" style={{ gap: 8 }}>
        {list.map((o) => (
          <Btn key={o} size="big" icon={OUTCOME_ICON[o]} busy={busy === o} disabled={busy !== null || checks === null || untold(checks, o).some((c) => !isSaid(c))} onClick={() => onPick(o, told.filter((x) => untold(checks ?? [], o).some((c) => String(c.item["id"]) === x.itemId)))}>
            {t(`workshop.outcome.${o}`)}
          </Btn>
        ))}
      </div>
      {error !== null ? <Refused error={error} /> : lost !== null ? <Refused error={lost} /> : null}
      <p className="mut sm">{asked.some((c) => !isSaid(c)) ? t("workshop.toldFirst") : t("workshop.outcomeSub", { name: customerOf(job) })}</p>
    </Sheet>
  );
}
/** Where a job may go, the open ways first; a closed one says why. */
export function MoveSheet({ job, ways, busy, error, onMove, onClose }: { job: Row; ways: readonly Way[]; busy: boolean; error: ReactNode; onMove: (way: Way) => void; onClose: () => void }) {
  const { t } = useI18n();
  // A step back is never offered, so it is not listed either.
  const list = [...ways].filter((w) => w.why === null || !["back", "checked", "noStep"].includes(w.why.key)).sort((a, b) => Number(a.why !== null) - Number(b.why !== null));
  return (
    <Sheet title={<span className="row"><Tag no={str(job["number"]) ?? ""} /> {t("workshop.moveTo")}</span>} onClose={onClose}>
      <div className="col stack ws-ways">
        {list.map((w, i) => (
          <Btn key={w.to} kind={w.why === null && i === 0 ? "main" : "plain"} size="big" icon={JOB_STATE[w.to].icon} disabled={w.why !== null || busy} onClick={() => onMove(w)}>
            <span className="grow">{t(`job.state.${w.to}`)}</span>
            {w.why !== null ? <span className="ws-why">{whyWords(t, w.why)}</span> : null}
          </Btn>
        ))}
      </div>
      {error}
    </Sheet>
  );
}
/** The label on the item, read by the camera or typed. */
export function ScanSheet({ port, onClose }: { port: StaffPort; onClose: () => void }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState("");
  const [nothing, setNothing] = useState<string | null>(null);
  const looking = useRef(false);
  const find = async (text: string) => {
    if (looking.current) return;
    looking.current = true;
    try {
      const job = await jobOf(port, text);
      if (job === null) setNothing(text);
      else {
        onClose();
        goStaff("job", String(job["id"]));
      }
    } catch {
      setNothing(text);
    } finally {
      looking.current = false;
    }
  };
  const { video, state } = useScanner(true, (text) => void find(text), "environment");
  return (
    <Sheet title={t("workshop.scan")} onClose={onClose}>
      <div className="ws-camera" hidden={state === "blocked" || state === "none"}>
        <video ref={video} playsInline muted />
      </div>
      {state === "blocked" || state === "none" ? <Say tone="n" icon="camera">{t("workshop.noCamera")}</Say> : null}
      <ScanField big value={typed} onChange={setTyped} onEnter={(text) => void find(text)} label={t("workshop.typeNumber")} />
      {nothing !== null ? <Say tone="danger" icon="circle-x" title={t("staff.nothingFound")}>{nothing}</Say> : null}
    </Sheet>
  );
}

// ── photos ──
/** Longest side of a photo that is sent: enough to see a hairline crack, small enough for a bad signal. */
const LONGEST = 2000;
export async function smaller(file: File): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const by = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * by);
    canvas.height = Math.round(picture.height * by);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    // Drawn anew, it carries no place and no device either.
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85))) ?? file;
  } catch {
    return file;
  }
}
/** A button that opens the camera, or the pictures of a device that has none. */
export function PhotoButton({ onPhoto, children, className, big = false, label }: { onPhoto: (file: File) => void; children: ReactNode; className?: string; big?: boolean; label?: string }) {
  const id = useId();
  return (
    <label className={classes("btn ws-photo", big && "big p", className)} htmlFor={id}>
      <Icon name="camera" size={big ? 24 : 20} />
      <span>{children}</span>
      <input
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        className="vh"
        aria-label={label}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // The same picture may be taken again.
          e.target.value = "";
          if (file !== undefined) onPhoto(file);
        }}
      />
    </label>
  );
}
export interface Sent {
  key: string;
  url: string;
  state: "sending" | "waits" | "sent" | "refused";
}
export function Strip({ urls, mine, children }: { urls: readonly string[]; mine: readonly Sent[]; children?: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const all = [...urls.map((url) => ({ key: url, url, waits: false })), ...mine.filter((m) => m.state !== "sent" && m.state !== "refused").map((m) => ({ key: m.key, url: m.url, waits: true }))];
  return (
    <>
      <div className="ws-strip">
        {all.map((p, i) => (
          <button key={p.key} type="button" className={classes("ws-thumb", p.waits && "waits")} aria-label={t("workshop.photoN", { n: i + 1 })} onClick={() => setOpen(p.url)}>
            <img src={p.url} alt="" loading="lazy" />
          </button>
        ))}
        {children}
      </div>
      {open !== null ? (
        <Sheet title={t("workshop.photos")} onClose={() => setOpen(null)}>
          <img className="ws-full" src={open} alt="" />
        </Sheet>
      ) : null}
    </>
  );
}
/** Send photos one after the other, and again when the connection is back; they stay in the page's memory until then. */
export function usePhotos(sendOne: (file: Blob, name: string, to: string | null) => Promise<void>): { list: Sent[]; add: (file: File, to?: string | null) => void } {
  const [list, setList] = useState<Sent[]>([]);
  const files = useRef(new Map<string, { file: Blob; to: string | null }>());
  const busy = useRef(false);
  const how = useRef(sendOne);
  how.current = sendOne;
  const mark = (key: string, state: Sent["state"]) => setList((all) => all.map((p) => (p.key === key ? { ...p, state } : p)));
  const go = useRef(async () => {
    if (busy.current) return;
    busy.current = true;
    for (const [key, { file, to }] of files.current) {
      mark(key, "sending");
      try {
        await how.current(file, `${key}.jpg`, to);
        files.current.delete(key);
        mark(key, "sent");
      } catch (error) {
        const no = refusalOf(error) !== null;
        mark(key, no ? "refused" : "waits");
        if (no) files.current.delete(key);
        else break;
      }
    }
    busy.current = false;
  });
  useEffect(() => {
    const again = () => void go.current();
    window.addEventListener("online", again);
    const timer = setInterval(() => files.current.size > 0 && again(), 15_000);
    const leaving = (e: BeforeUnloadEvent) => {
      if (files.current.size > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", leaving);
    return () => {
      window.removeEventListener("online", again);
      window.removeEventListener("beforeunload", leaving);
      clearInterval(timer);
    };
  }, []);
  const add = (file: File, to: string | null = null) => {
    const key = crypto.randomUUID();
    setList((all) => [...all, { key, url: URL.createObjectURL(file), state: "sending" }]);
    void smaller(file).then((small) => {
      files.current.set(key, { file: small, to });
      return go.current();
    });
  };
  return { list, add };
}
/** "3 of 4 sent. The last one follows. You can go on." */
export function PhotosSent({ list }: { list: readonly Sent[] }) {
  const { t } = useI18n();
  const waiting = list.filter((p) => p.state === "waits" || p.state === "sending").length;
  const refused = list.filter((p) => p.state === "refused").length;
  return (
    <>
      {waiting > 0 && list.some((p) => p.state === "waits") ? (
        <div className="say warn" role="status">
          <Own name="upload" size={20} />
          <div className="grow">
            <b>{t("workshop.sentOf", { a: list.length - refused - waiting, b: list.length - refused })}</b> {t(waiting === 1 ? "workshop.lastFollows" : "workshop.restFollows")}
          </div>
        </div>
      ) : null}
      {refused > 0 ? <Say tone="danger" icon="circle-x" title={t("workshop.photoRefused")} /> : null}
    </>
  );
}
export const NeverScreen = () => {
  const { t } = useI18n();
  return <Say tone="warn" icon="eye-off" title={t("workshop.neverScreen")} />;
};

/** Who does it, as a face or as "nobody yet". */
export const Who = ({ person, size = 28, name = false }: { person: Row | null | undefined; size?: number; name?: boolean }) => {
  const { t } = useI18n();
  const full = str(person?.["name"]);
  return full === null ? (name ? <span className="mut">{t("workshop.nobodyYet")}</span> : null) : (
    <span className="ws-who">
      <Initials name={full} size={size} />
      {name ? <span>{full.split(" ")[0]}</span> : <span className="vh">{full}</span>}
    </span>
  );
};
/** A phone bench may keep a code, and never photographs a screen. */
export const isDevice = (kind: Row | undefined): boolean => yes(kind?.["code_possible"]);
export const planned = (job: Row | null): number => num(job?.["planned_minutes"]) ?? 0;
export const sayRefused = (t: T, error: unknown): void => {
  const r = refusalOf(error);
  tell(r === null ? t("state.offline") : wordsFor(t, r));
};

// ── checks ──
/** Pressed twice by a wet glove it is pressed once: the second press within a moment is not a second thought. */
const TWICE = 600;
export function CheckBtn({ on, onPress, disabled, children }: { on: boolean; onPress: () => void; disabled?: boolean; children: ReactNode }) {
  const last = useRef(0);
  return (
    <Btn
      size="glove"
      className={on ? "on" : undefined}
      aria-pressed={on}
      disabled={disabled}
      onClick={(e) => {
        if (e.timeStamp - last.current < TWICE) return;
        last.current = e.timeStamp;
        onPress();
      }}
    >
      {children}
    </Btn>
  );
}
/** "6 are OK", "All 9 are OK", "4 are OK, 1 is not, 1 does not apply": the answers nobody has to come back to. */
export function okWords(t: T, checks: readonly Check[]): string | null {
  const done = checks.filter(isDone);
  const n = (result: Check["result"]) => done.filter((c) => c.result === result).length;
  if (done.length === 0) return null;
  if (n("ok") === checks.length) return t("workshop.allOk", { n: checks.length });
  const said = [["workshop.okCount", n("ok")], ["workshop.notOkCount", n("not_ok")], ["workshop.naCount", n("not_applicable")]] as const;
  return said.filter(([, many]) => many > 0).map(([key, many]) => t(many === 1 ? `${key}1` : key, { n: many })).join(", ");
}
