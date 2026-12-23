/**
 * The request itself: what it is, what is wrong, photos, a day, and how to reach whoever asks. It books nothing and costs
 * nothing, and the page says so beside the button and again after it. It never asks for a code, PIN or password.
 */
import { newClientKey } from "@adminiumjs/public-client";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { Btn, Card, Go, Icon, Pick, Say, TextField, YesNo, classes } from "../../components/ui.tsx";
import { iconOf } from "../../components/icons.ts";
import { AskError, type Ask, type Day, type Legal, type Offer, type PublicPort, type Question, type Shop, type Trouble } from "../../data/public/port.ts";
import { troubleOf } from "../../data/public/live.ts";
import { shownDays } from "../../data/public/week.ts";
import { wordsIn } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { contactOf } from "./contact.ts";
import { goLegal, legalHref, legalPath } from "./links.ts";
import { Phone, Problem, SendTrouble, ShopCard } from "./parts.tsx";
import { ACCEPT, MOST_PHOTOS, nameOf, PhotoError, readied, type PhotoProblem } from "./photo.ts";

/** A request nobody took up is emptied this many days after it was made. */
export const KEPT_DAYS = 90;
const MOST_FAULT = 1000;
/** Things that open with a code: beside the text, the page says not to write one. */
const LOCKED = new Set(["smartphone", "laptop"]);
type Part = "kind" | "fault" | "day" | "name" | "contact";
const PARTS: readonly Part[] = ["kind", "fault", "day", "name", "contact"];
interface Shot {
  id: string;
  blob: Blob;
  url: string;
}

const WIDE = "(min-width: 900px)";
const media = () => (typeof matchMedia === "function" ? matchMedia(WIDE) : null);
const useWide = (): boolean =>
  useSyncExternalStore(
    (tell) => {
      const m = media();
      m?.addEventListener?.("change", tell);
      return () => m?.removeEventListener?.("change", tell);
    },
    () => media()?.matches ?? false,
    () => false,
  );

/** What was written and answered, as one text the counter reads: the words first, then each answer on a line. */
export function faultOf(typed: string, questions: readonly Question[], answers: Readonly<Record<string, string>>, locale: string): string {
  const lines = questions.flatMap((q) => (answers[q.id] === undefined || answers[q.id]!.trim() === "" ? [] : [`${wordsIn(q.text, locale)} ${answers[q.id]!.trim()}`]));
  return [typed.trim(), ...lines].filter((x) => x !== "").join("\n").slice(0, MOST_FAULT);
}
const stop = (locale: string) => (locale.startsWith("zh") ? "。" : ".");
/** A usual answer pressed goes into the text as a sentence; pressed again, it comes out. */
export function pressed(text: string, phrase: string, locale: string): string {
  const sentence = `${phrase}${stop(locale)}`;
  if (text.includes(sentence)) return text.replace(sentence, "").replace(/ {2,}/g, " ").trim();
  return text.trim() === "" ? sentence : `${text.trim()} ${sentence}`;
}

export function Form({ port, shop, offer, legal, onOff }: { port: PublicPort; shop: Shop; offer: Offer; legal: Legal; onOff: () => void }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const wide = useWide();
  const { kinds } = offer;
  const [kindId, setKind] = useState<string | null>(kinds.length === 1 ? kinds[0]!.id : null);
  const [fault, setFault] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [shots, setShots] = useState<Shot[]>([]);
  const [reading, setReading] = useState(false);
  const [shotProblem, setShotProblem] = useState<PhotoProblem | "other" | "most" | null>(null);
  const [days, setDays] = useState<readonly Day[] | null>(null);
  const [daysFailed, setDaysFailed] = useState<Trouble | null>(null);
  const [pages, setPages] = useState(1);
  const [day, setDay] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<Partial<Record<Part, MessageKey>>>({});
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ kind: string; fault: string; day: string; by: "mail" | "call" } | null>(null);
  const kind = kinds.find((k) => k.id === kindId) ?? null;

  // ── the days ──
  const today = f.dayOf(new Date(port.now()).toISOString());
  const readDays = useCallback(async (): Promise<readonly Day[] | null> => {
    try {
      const all = await port.days();
      setDays(all);
      setDaysFailed(null);
      return all;
    } catch (error) {
      const why = troubleOf(error);
      if (why.why === "off") onOff();
      else setDaysFailed(why);
      return null;
    }
  }, [port, onOff]);
  useEffect(() => void readDays(), [readDays]);
  const shown = useMemo(() => (days === null ? null : shownDays(days, today)), [days, today]);
  const page = wide ? 8 : 6;
  // The first free day is always on show, and a day once chosen stays there.
  const least = shown === null ? 0 : Math.max(shown.first === null ? 0 : shown.days.indexOf(shown.first) + 1, day === null ? 0 : shown.days.findIndex((d) => d.day === day) + 1);
  const count = Math.max(pages * page, Math.ceil(least / page) * page);
  // A full week: its next free day is chosen already, one press less.
  const offered = shown?.note === "week" && !tried ? shown.first!.day : null;
  useEffect(() => {
    if (offered !== null) setDay((now) => now ?? offered);
  }, [offered]);
  const chosen = shown?.days.find((d) => d.day === day && d.state === "free") ?? null;

  // ── photos ──
  const file = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  const addPhotos = async (files: readonly File[]) => {
    setShotProblem(files.length > MOST_PHOTOS - shots.length ? "most" : null);
    setReading(true);
    for (const one of files.slice(0, MOST_PHOTOS - shots.length)) {
      try {
        const blob = await readied(one);
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setShots((now) => (now.length >= MOST_PHOTOS ? now : [...now, { id: crypto.randomUUID(), blob, url }]));
      } catch (error) {
        setShotProblem(error instanceof PhotoError ? error.problem : "other");
      }
    }
    setReading(false);
  };

  // ── what is still missing ──
  const reach = contactOf(contact);
  const missing: Partial<Record<Part, MessageKey>> = {
    ...(kind === null ? { kind: "slot.kindMissing" } : {}),
    ...(fault.trim() === "" ? { fault: "slot.faultMissing" } : {}),
    ...(chosen === null ? { day: "slot.dayMissing" } : {}),
    ...(name.trim() === "" ? { name: "slot.nameMissing" } : {}),
    ...(reach === null ? { contact: contact.trim() === "" ? "slot.contactMissing" : "slot.contactBad" } : {}),
  };
  const wrong = tried ? { ...refused, ...missing } : refused;
  const at = { kind: useRef<HTMLFieldSetElement>(null), fault: useRef<HTMLTextAreaElement>(null), day: useRef<HTMLFieldSetElement>(null), name: useRef<HTMLInputElement>(null), contact: useRef<HTMLInputElement>(null) };
  const bring = (part: Part | undefined) => {
    const el = part === undefined ? null : at[part].current;
    const to = el instanceof HTMLFieldSetElement ? (el.querySelector<HTMLElement>('button[aria-pressed="true"], button:not([aria-disabled="true"])') ?? el) : el;
    to?.focus();
  };
  const cleared = (part: Part) => setRefused(({ [part]: _gone, ...rest }) => rest);

  // ── sending ──
  const keys = useRef(new Map<string, string>());
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (wait.current !== null && clearTimeout(wait.current)), []);
  // Two presses before the page is drawn again are one.
  const going = useRef(false);
  const send = async () => {
    if (going.current || blocked) return;
    setTried(true);
    setTrouble(null);
    const first = PARTS.find((p) => missing[p] !== undefined);
    if (first !== undefined || kind === null || chosen === null || reach === null) return bring(first);
    going.current = true;
    setBusy(true);
    try {
      // A day can fill while somebody writes: it is looked at once more. Unanswered, the shop's counter sees it anyway.
      const now = await readDays();
      const still = now?.find((d) => d.day === chosen.day);
      if (still !== undefined && still.state !== "free") {
        setGone(chosen.day);
        setDay(null);
        return bring("day");
      }
      const words = faultOf(fault, kind.questions, answers, locale);
      const what: Omit<Ask, "key"> = { kind: kind.id, fault: words, photos: shots.map((s, i) => ({ id: s.id, blob: s.blob, name: nameOf(i + 1, s.blob) })), at: chosen.at!, name: name.trim(), email: reach.email, phone: reach.phone, language: locale };
      // The same request pressed twice, or again after a line that broke, is one request; a changed one is another.
      const same = JSON.stringify([what.kind, what.fault, shots.map((s) => s.id), what.at, what.name, what.email, what.phone]);
      const key = keys.current.get(same) ?? newClientKey();
      keys.current.set(same, key);
      await port.send({ key, ...what });
      setDone({ kind: wordsIn(kind.name, locale), fault: fault.trim(), day: chosen.day, by: reach.email !== null ? "mail" : "call" });
      port.frame?.done();
      port.frame?.scrollIntoView();
      if (port.frame === null) window.scrollTo?.(0, 0);
    } catch (error) {
      const why = error instanceof AskError ? error.trouble : troubleOf(error);
      if (why.why === "off") onOff();
      else if (why.why === "photo") setShotProblem(why.problem);
      else if (why.why === "value" && why.what !== "other") {
        const said: Record<Part, MessageKey> = { kind: "slot.kindMissing", fault: "slot.faultMissing", day: "slot.dayMissing", name: "slot.nameBad", contact: "slot.contactBad" };
        setRefused({ [why.what]: said[why.what] });
        bring(why.what);
      } else {
        setTrouble(why);
        if (why.why === "many") {
          setBlocked(true);
          wait.current = setTimeout(() => {
            setBlocked(false);
            setTrouble(null);
          }, Math.min(why.seconds ?? 60, 86_400) * 1000);
        }
      }
    } finally {
      going.current = false;
      setBusy(false);
    }
  };

  if (done !== null) return <Done {...done} shop={shop} offer={offer} framed={port.frame !== null} />;

  const frame = port.frame;
  const kindWords = kind === null ? "" : wordsIn(kind.name, locale);
  const usual = kind?.questions.find((q) => q.usual) ?? null;
  const others = kind?.questions.filter((q) => !q.usual) ?? [];
  const privacy = legal.texts.privacy === undefined ? null : t("legal.privacy");
  return (
    <>
      {frame !== null ? <h1 className="vh">{t("slot.title")}</h1> : (
        <div className="sl-head">
          <h1>{t("slot.title")}</h1>
          <p className="sl-lead">{t("slot.sub")}</p>
        </div>
      )}
      <form
        className="sl-cols"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="sl-form">
          <Part title={t("slot.kind")} at={at.kind} wrong={wrong.kind}>
            <div className="sl-kinds">
              {kinds.map((k) => (
                <Pick key={k.id} size="big" on={k.id === kindId} icon={iconOf(k.icon)} onPick={() => { setKind(k.id); setAnswers({}); cleared("kind"); }}>
                  {wordsIn(k.name, locale)}
                </Pick>
              ))}
            </div>
          </Part>
          <section className="sl-part">
            <h2 id="sl-fault">{t("slot.fault")}</h2>
            {usual === null || usual.choices.length === 0 ? null : (
              <div className="sl-usual" role="group" aria-label={t("slot.faultUsual")}>
                {usual.choices.map((c) => {
                  const phrase = wordsIn(c.label, locale);
                  return (
                    <button key={c.key} type="button" className={classes("btn", fault.includes(`${phrase}${stop(locale)}`) && "on")} aria-pressed={fault.includes(`${phrase}${stop(locale)}`)} onClick={() => { setFault((now) => pressed(now, phrase, locale).slice(0, 800)); cleared("fault"); }}>
                      {phrase}
                    </button>
                  );
                })}
              </div>
            )}
            <textarea ref={at.fault} rows={3} maxLength={800} aria-labelledby="sl-fault" value={fault} dir="auto" {...(wrong.fault === undefined ? {} : { "aria-invalid": true })} aria-describedby={[kind !== null && LOCKED.has(kind.icon) ? "sl-secrets" : "", wrong.fault === undefined ? "" : "sl-fault-e"].filter((x) => x !== "").join(" ") || undefined} onChange={(e) => { setFault(e.target.value); cleared("fault"); }} />
            {wrong.fault === undefined ? null : <Problem id="sl-fault-e">{t(wrong.fault)}</Problem>}
            {kind !== null && LOCKED.has(kind.icon) ? (
              <p className="sl-secrets" id="sl-secrets">
                <Icon name="lock" size={17} />
                <span>{t("slot.noSecrets")}</span>
              </p>
            ) : null}
            {others.length === 0 ? null : (
              <div className="sl-asked">
                {others.map((q) => (
                  <Asked key={q.id} q={q} value={answers[q.id]} onAnswer={(value) => setAnswers((now) => ({ ...now, [q.id]: value }))} />
                ))}
              </div>
            )}
          </section>
          <section className="sl-part">
            <h2>
              {t("slot.photos")} <span className="sl-aside">{t("slot.photosSub")}</span>
            </h2>
            <div className="sl-photos">
              {shots.map((s, i) => (
                <span key={s.id} className="sl-shot">
                  <img src={s.url} alt={t("slot.photoN", { n: i + 1 })} />
                  <button type="button" className="btn sq" aria-label={t("slot.photoRemove", { n: i + 1 })} onClick={() => { setShots((now) => now.filter((x) => x.id !== s.id)); setShotProblem(null); }}>
                    <Icon name="x" size={18} />
                  </button>
                </span>
              ))}
              {shots.length >= MOST_PHOTOS ? null : (
                <Btn icon="camera" className="sl-add" busy={reading} onClick={() => file.current?.click()}>
                  {t(reading ? "slot.photoBusy" : "slot.photoAdd")}
                </Btn>
              )}
              <input
                ref={file}
                type="file"
                accept={ACCEPT}
                multiple
                hidden
                data-photos=""
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = "";
                  if (files.length > 0) void addPhotos(files);
                }}
              />
            </div>
            {shotProblem === null ? null : <Problem>{t(({ big: "slot.photoBig", kind: "slot.photoKind", other: "slot.photoOther", most: "slot.photoMost" } as const)[shotProblem])}</Problem>}
          </section>
          <Part title={t("slot.day")} at={at.day} wrong={gone === null ? wrong.day : undefined}>
            {gone === null ? null : <Say tone="warn" icon="calendar-x">{rich("slot.dayGone", { day: <b>{f.day(gone)}</b> })}</Say>}
            {daysFailed !== null && days === null ? <SendTrouble trouble={daysFailed} phone={shop.phone} reading onRetry={() => void readDays()} /> : null}
            {shown === null ? (daysFailed === null ? <DaysComing /> : null) : (
              <>
                {gone === null && shown.note === "week" ? <Say tone="n" icon="calendar-x">{rich("slot.weekFull", { day: <b>{f.day(shown.first!.day)}</b> })}</Say> : null}
                {shown.note === "none" ? <Say tone="n" icon="calendar-x">{shop.phone === null ? t("slot.allFull") : rich("slot.allFullCall", { phone: <Phone number={shop.phone} /> })}</Say> : null}
                <div className="sl-days">
                  {shown.days.slice(0, count).map((d) => (
                    <DayButton key={d.day} d={d} on={d.day === chosen?.day} onPick={() => { setDay(d.day); setGone(null); cleared("day"); }} />
                  ))}
                </div>
                {shown.days.length > count && shown.note !== "none" ? <Btn kind="quiet" icon="chevron-down" className="sl-more" onClick={() => setPages(Math.ceil(count / page) + 1)}>{t("slot.dayMore")}</Btn> : null}
              </>
            )}
          </Part>
          <section className="sl-part">
            <h2>{t("slot.you")}</h2>
            <div className="sl-you">
              <Reach label={t("slot.name")} error={wrong.name === undefined ? undefined : t(wrong.name)}>
                {(p) => <input {...p} ref={at.name} autoComplete="name" maxLength={80} dir="auto" value={name} onChange={(e) => { setName(e.target.value); cleared("name"); }} />}
              </Reach>
              <Reach label={t("slot.contact")} error={wrong.contact === undefined ? undefined : t(wrong.contact)}>
                {(p) => <input {...p} ref={at.contact} autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={254} dir={contact === "" ? undefined : "ltr"} value={contact} onChange={(e) => { setContact(e.target.value); cleared("contact"); }} />}
              </Reach>
            </div>
          </section>
        </div>
        <div className="sl-side">
          <Card className="sl-send">
            <h2 className="sl-wide">{t("slot.yourRequest")}</h2>
            {trouble === null ? null : <SendTrouble trouble={trouble} phone={shop.phone} />}
            <p className="sl-sum">
              {kind === null && chosen === null ? null : (
                <>
                  <b>{kind === null ? f.day(chosen!.day) : chosen === null ? kindWords : t("slot.summary", { kind: kindWords, day: f.day(chosen.day) })}</b>
                  <br />
                </>
              )}
              <span className="mut">{t("slot.notBooked")}</span>
            </p>
            <Btn type="submit" kind="main" size="big" wide className="sl-press" busy={busy} disabled={blocked || shown?.note === "none"}>
              {t(busy ? "slot.sending" : "slot.send")}
            </Btn>
            {tried && !busy && Object.keys(wrong).length > 0 ? <Problem>{t("slot.look")}</Problem> : null}
            <p className="sm mut">
              {t("slot.use")} {t("slot.kept", { days: KEPT_DAYS })}{" "}
              {privacy === null ? null : frame !== null ? <a {...frame.linkProps(`/${legalPath("privacy")}`)}>{privacy}</a> : <Go href={legalHref("privacy")} onGo={() => goLegal("privacy")}>{privacy}</Go>}
            </p>
          </Card>
          {frame !== null ? null : <ShopCard shop={shop} offer={offer} />}
        </div>
      </form>
    </>
  );
}

/** A question answered by pressing: its heading names the group, and a problem is said under it. */
function Part({ title, at, wrong, children }: { title: string; at: React.RefObject<HTMLFieldSetElement | null>; wrong: MessageKey | undefined; children: ReactNode }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <fieldset ref={at} className="sl-part" tabIndex={-1} aria-describedby={wrong === undefined ? undefined : id}>
      <legend>
        <h2>{title}</h2>
      </legend>
      {children}
      {wrong === undefined ? null : <Problem id={id}>{t(wrong)}</Problem>}
    </fieldset>
  );
}

function Reach({ label, error, children }: { label: string; error: string | undefined; children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode }) {
  const id = useId();
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(error === undefined ? {} : { "aria-describedby": `${id}-e`, "aria-invalid": true as const }) })}
      {error === undefined ? null : <Problem id={`${id}-e`}>{error}</Problem>}
    </div>
  );
}

function DayButton({ d, on, onPick }: { d: Day; on: boolean; onPick: () => void }) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const free = d.state === "free" && d.at !== null;
  const why = wordsIn(d.reason, locale);
  return (
    <button type="button" className={classes("btn", on && "on")} aria-pressed={on} {...(free ? {} : { "aria-disabled": true })} onClick={free ? onPick : undefined}>
      <span className="sl-date">{f.day(d.day)}</span>
      <span className="sl-is">{free ? t("slot.dayFree") : d.state === "full" ? t("slot.dayFull") : why !== "" ? why : t("slot.dayClosed")}</span>
    </button>
  );
}
function DaysComing() {
  const { t } = useI18n();
  return (
    <div className="sl-days" role="status" aria-label={t("common.loading")}>
      {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="sk sl-day-sk" />)}
    </div>
  );
}

/** A question the shop asks about this kind before it sees the item; each may be left open. */
function Asked({ q, value, onAnswer }: { q: Question; value: string | undefined; onAnswer: (value: string) => void }) {
  const { t, locale } = useI18n();
  const text = wordsIn(q.text, locale);
  if (q.answer === "yes_no") return <YesNo question={text} value={value === undefined ? null : value === t("common.yes")} onAnswer={(yes) => onAnswer(t(yes ? "common.yes" : "common.no"))} />;
  if (q.answer === "text" || q.choices.length === 0) return q.choices.length === 0 && q.answer === "choice" ? null : <TextField label={text} hint={t("common.optional")} dir="auto" maxLength={120} value={value ?? ""} onChange={(e) => onAnswer(e.target.value)} />;
  return (
    <fieldset>
      <legend className="lbl">{text}</legend>
      <div className="sl-usual">
        {q.choices.map((c) => {
          const label = wordsIn(c.label, locale);
          return <Pick key={c.key} size="plain" on={value === label} onPick={() => onAnswer(value === label ? "" : label)}>{label}</Pick>;
        })}
      </div>
    </fieldset>
  );
}

function Done({ kind, fault, day, by, shop, offer, framed }: { kind: string; fault: string; day: string; by: "mail" | "call"; shop: Shop; offer: Offer; framed: boolean }) {
  const { t } = useI18n();
  const f = useFormat();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <div className="sl-done">
        <Icon name={by === "mail" ? "mail-check" : "phone-call"} size={44} />
        <h1 ref={head} tabIndex={-1}>{t("slot.done")}</h1>
        <p className="sl-lead">{t(by === "mail" ? "slot.doneMail" : "slot.doneCall")}</p>
      </div>
      <Card className="sl-asked-for">
        <p>
          {kind} · <bdi>{fault}</bdi>
          <br />
          <b>{f.day(day)}</b>
        </p>
      </Card>
      {framed ? null : <ShopCard shop={shop} offer={offer} />}
    </>
  );
}
