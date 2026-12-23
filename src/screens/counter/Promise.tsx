/** Drop-off, the fourth page: the tablet is turned to the customer. When it is ready, how far we may go, and their name under it. */
import { useCallback, useEffect, useRef, useState } from "react";

import { Faces } from "../../components/job.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { Loading, NotRead, Offline } from "../../components/States.tsx";
import { Btn, Card, classes, Empty, Icon, Mono, Pick, Say, TextField, YesNo } from "../../components/ui.tsx";
import { num, str, theirTitle, yes, type Row } from "../../data/rows.ts";
import { instantIn } from "../../i18n/format.ts";
import { translator, useI18n } from "../../i18n/index.tsx";
import { LANGUAGES, languageStore, matchLanguage, NATIVE, setLanguage, type Language } from "../../i18n/locale.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf, type Terms } from "../../staff/port.ts";
import { finishIntake, openOn, priceIn, readHours, readProposals, readTaken, speakTo, today, type StaffPort, type Taken } from "../../staff/ports/counter.ts";
import { changed, goStaff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { draftAt, dropDraft, keepDraft } from "./drafts.ts";
import { Failed, ItemPicture, paintIn, pictureOf, retitled, SignaturePad, useSaving, type Written } from "./parts.tsx";
import { kindIcon, type Damage } from "./Photos.tsx";

const LIMITS = [30, 50] as const;
type Limit = "none" | "30" | "50" | "other";
type Test = "mode" | "here" | "none";

export default function PromisePage({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const shop = useStaff((s) => s.shop);
  const read = useAsync(() => Promise.all([rest === null ? null : readTaken(port, rest), readProposals(port, shop), port.terms()]), [port, rest]);
  if (read.status === "error") return <Page whole className="c-tablet" title={t("counter.promise.title")}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page whole className="c-tablet" title={t("counter.promise.title")}><Loading /></Page>;
  const [taken, days, terms] = read.value;
  if (taken === null || taken.jobs.length === 0) return <Page whole className="c-tablet" title={t("counter.promise.title")}><Empty act={<Btn onClick={() => goStaff("photos")}>{t("counter.photos.all")}</Btn>}>{t("refused.gone")}</Empty></Page>;
  if (yes(taken.drop["intake_done"])) return <Page whole className="c-tablet" title={t("counter.promise.title")}><Empty act={<Btn kind="main" onClick={() => goStaff("slip", rest)}>{t("counter.step.slip")}</Btn>}>{t("counter.promise.over")}</Empty></Page>;
  return <Agree port={port} taken={taken} days={days} terms={terms} shop={shop} />;
}

function Agree({ port, taken: first, days, terms, shop }: { port: StaffPort; taken: Taken; days: Awaited<ReturnType<typeof readProposals>>; terms: Terms | null; shop: Row }) {
  const { t, rich, locale, list } = useI18n();
  const f = useFormat();
  const { team, person } = useStaff((s) => s);
  const [taken, setTaken] = useState(first);
  const id = String(taken.drop["id"]);
  const asking = taken.jobs.filter((j) => (num(j["live_lines"]) ?? 0) === 0);
  const coded = taken.jobs.some((j) => yes(taken.kinds.get(String(j["kind_id"]))?.["code_possible"]));
  const limits = yes(shop["limit_offered"] ?? true) && asking.length > 0 && !coded;
  const fee = asking.length > 0 ? num(shop["check_fee"]) : null;
  const kept = str(taken.jobs[0]!["promised_at"]);
  const [by, setBy] = useState<string | null>(kept);
  const [otherDay, setOtherDay] = useState(false);
  const [limit, setLimit] = useState<Limit | null>(null);
  const [sum, setSum] = useState("");
  const [agreed, setAgreed] = useState<boolean | null>(null);
  const [test, setTest] = useState<Test | null>(() => (taken.jobs.some((j) => (taken.answers.get(String(j["id"])) ?? []).length > 0 && coded && repairMode(taken, j)) ? "mode" : null));
  const [written, setWritten] = useState(false);
  const [without, setWithout] = useState(false);
  const faces = useRef<HTMLDivElement>(null);
  const [who, setWho] = useState<string | null>(() => str(team.find((p) => String(p["id"]) === String(person))?.["id"]) ?? (person === null ? null : String(person)));
  const [tried, setTried] = useState(false);
  const [reading, setReading] = useState(false);
  const pad = useRef<Written | null>(null);
  const hold = useCallback((p: Written) => {
    pad.current = p;
  }, []);
  const sent = useRef<{ signature?: string; signed?: true; noted?: true }>({});
  const saving = useSaving();
  // The page speaks the customer's language while it is theirs, and the shop's again afterwards.
  const before = useRef<Language>(languageStore.get().language);
  const theirs = matchLanguage(str(first.drop["language"]));
  useEffect(() => {
    const back = before.current;
    if (theirs !== null && theirs !== back) void setLanguage(theirs);
    return () => void setLanguage(back);
  }, [theirs]);
  // Another language is theirs from now on: their slip, their mails and their page speak it, and what they read here too.
  const speaking = useSaving();
  const speak = (next: Language) => {
    void setLanguage(next);
    void speaking.run(async () => {
      const { kinds, titled } = await retitled(port, before.current, next);
      const now = await speakTo(port, taken, next, kinds, (job, item) => titled(job, item, taken.answers.get(String(job["id"])) ?? []));
      setTaken(now);
      const draft = draftAt(id);
      if (draft !== null) keepDraft({ ...draft, person: { ...draft.person, language: next }, items: draft.items.map((item) => ({ ...item, titleTheirs: null })) });
    });
  };

  const limitSum = limit === "other" ? priceIn(sum) : limit === null || limit === "none" ? null : Number(limit);
  const lacks = by === null ? "day" : limit === "other" && limitSum === null ? "sum" : !without && !written ? "sign" : without && who === null ? "who" : null;
  const done = () => {
    if (lacks !== null) return setTried(true);
    void saving.run(async () => {
      // The notes are for the bench: in the shop's language.
      const shops = translator(before.current);
      const notes = [
        ...(without ? [shops("counter.promise.noteUnsigned", { who: str(team.find((p) => String(p["id"]) === who)?.["name"]) ?? port.me().name })] : []),
        ...(test === "here" ? [shops("counter.promise.noteUnlock")] : []),
      ];
      await finishIntake(port, taken, { readyBy: by, limit: limits ? limitSum : null, fee: agreed === true ? fee : null, codeRefused: test === "none", signature: without ? null : ((await pad.current?.picture()) ?? null), signedName: str(taken.person?.["name"]) ?? "", termsVersion: terms?.version ?? null, notes }, sent.current);
      dropDraft(id);
      changed();
      goStaff("slip", id);
    });
  };
  const several = taken.jobs.length > 1;
  const about = (j: Row) => {
    const key = String(j["id"]);
    const marks = (taken.marks.get(key) ?? []).map((m) => t("counter.promise.mark", { what: t(`counter.damage.${m["what"] as Damage}`), place: String(m["place"]) }));
    const stays = (taken.stays.get(key) ?? []).map((s) => String(s["what"]));
    return (
      <li key={key} className="row top_">
        <ItemPicture src={pictureOf(port, j, taken.items.get(String(j["item_id"])), several ? null : taken.drop)} icon={kindIcon(taken, j)} colour={paintIn(t, j["public_title"])} w={several ? 88 : 132} h={several ? 66 : 98} />
        <div className="grow col tight_">
          <b className="who">{theirTitle(j)}</b>
          <p className="c-said">{str(j["fault"]) === null ? null : <q dir="auto">{str(j["fault"])}</q>}</p>
          <p className="mut">
            {t("counter.promise.damage", { x: marks.length === 0 ? t("counter.promise.none") : list(marks) })}
            <br />
            {stays.length === 0 ? t("counter.promise.nothingStays") : t("counter.promise.stays", { x: list(stays) })}
          </p>
        </div>
      </li>
    );
  };
  const known = days.some((d) => d.at === by);
  const left = (
    <>
      <Card title={t(several ? "counter.promise.items" : "counter.promise.item")}>
        <ul className="col">{taken.jobs.map(about)}</ul>
      </Card>
      <fieldset>
        <legend className="c-h2">{t("counter.promise.ready")}</legend>
        <div className="c-days">
          {days.map((d) => (
            <button key={d.at} type="button" className={classes("btn", by === d.at && "on")} aria-pressed={by === d.at} onClick={() => { setBy(d.at); setOtherDay(false); }}>
              <span>{f.day(d.at)} <Mono>{f.time(d.at)}</Mono></span>
              <span className="c-room">{t(`counter.room.${d.room}`)}</span>
            </button>
          ))}
        </div>
        {otherDay ? <LaterDay port={port} value={known ? null : by} onPick={setBy} /> : <Btn kind="quiet" icon="calendar-days" onClick={() => setOtherDay(true)}>{by !== null && !known ? f.when(by) : t("counter.promise.later")}</Btn>}
        {tried && by === null ? <span className="err" role="alert"><Icon name="circle-alert" />{t("counter.promise.noDay")}</span> : null}
      </fieldset>
      {limits ? (
        <fieldset>
          <legend className="c-h2">{t("counter.promise.limit")}</legend>
          <div className="c-limits">
            <Pick size="big" on={limit === "none"} onPick={() => setLimit("none")}>{t("counter.promise.askMe")}</Pick>
            {LIMITS.map((n) => <Pick key={n} size="big" on={limit === String(n)} onPick={() => setLimit(String(n) as Limit)}><Mono>{f.money(n)}</Mono></Pick>)}
            <Pick size="big" on={limit === "other"} onPick={() => setLimit("other")}>{t("counter.promise.other")}</Pick>
          </div>
          {limit === "other" ? <div className="c-short c-gap"><TextField mono inputMode="decimal" autoFocus label={t("counter.promise.upTo")} value={sum} error={tried && limitSum === null ? t("counter.first.noPrice") : undefined} onChange={(e) => setSum(e.target.value)} /></div> : null}
        </fieldset>
      ) : null}
      {fee !== null && fee > 0 ? <YesNo question={t("counter.promise.fee", { s: f.money(fee) })} value={agreed} onAnswer={setAgreed} /> : null}
    </>
  );
  const TESTS = ["mode", "here", "none"] as const satisfies readonly Test[];
  const right = (
    <>
      {coded ? (
        <fieldset>
          <legend className="c-h2">{t("counter.test.title")}</legend>
          <div className="col tight_">
            {TESTS.map((k) => (
              <button key={k} type="button" className={classes("btn t52 c-test", test === k && "on")} aria-pressed={test === k} onClick={() => setTest(k)}>
                {test === k ? <Icon name="check" size={20} /> : <span className="c-blank" />}
                <span>
                  {t(`counter.test.${k}`)}
                  <span className="c-under">{t(`counter.test.${k}Sub`)}</span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      {without ? null : <p>{t("counter.promise.signs")}</p>}
      {terms === null || without ? null : terms.body.length > 600 && reading ? null : <p>{rich("counter.promise.terms", { l: <button type="button" className="c-link" onClick={() => setReading(true)}>{t("counter.promise.termsWord")}</button> })}</p>}
      {without ? (
        <>
          <Say tone="n" icon="signature" title={t("counter.sign.without")}>{t("counter.sign.noted")}</Say>
          <div ref={faces}><Faces counter team={team} value={who} onPick={setWho} /></div>
          {tried && who === null ? <span className="err" role="alert"><Icon name="circle-alert" />{t("counter.sign.whoMissing")}</span> : null}
          <Btn kind="quiet" onClick={() => { setWithout(false); setWritten(false); }}>{t("counter.sign.after")}</Btn>
        </>
      ) : (
        <>
          <SignaturePad height={coded ? 170 : 220} bad={tried && !written} onWritten={setWritten} hold={hold} />
          {tried && !written ? <span className="err" role="alert"><Icon name="circle-alert" />{t("counter.sign.missing")}</span> : null}
        </>
      )}
    </>
  );
  const offline = saving.failed && refusalOf(saving.error) === null;
  return (
    <Page
      whole
      className="c-tablet c-agree"
      title={<bdi>{str(shop["shop_name"]) ?? t("app.name")}</bdi>}
      actions={
        <label className="c-lang">
          <Icon name="globe" />
          <span className="vh">{t("staff.language")}</span>
          <select value={locale} disabled={speaking.busy || saving.busy} onChange={(e) => speak(e.target.value as Language)}>
            {LANGUAGES.map((l) => <option key={l} value={l}>{NATIVE[l]}</option>)}
          </select>
        </label>
      }
      act={
        <>
          <Btn kind="quiet" icon="arrow-left" onClick={() => goStaff("photos", id)}>{t("common.back")}</Btn>
          {without ? null : <Btn kind="quiet" onClick={() => { setWithout(true); setWritten(false); requestAnimationFrame(() => faces.current?.querySelector("button")?.focus()); }}>{t("counter.sign.withoutBtn")}</Btn>}
          <span className="grow" />
          <Btn kind="main" size="big" icon="check" className="c-done" busy={saving.busy || speaking.busy} onClick={done}>{t("counter.promise.done")}</Btn>
        </>
      }
    >
      {offline ? <Offline onRetry={done} /> : <Failed saving={saving} />}
      <Failed saving={speaking} />
      <div className="c-turned">
        <div className="col">{left}</div>
        <div className="col">{right}</div>
      </div>
      {reading && terms !== null ? (
        <Sheet title={t("counter.promise.termsTitle")} onClose={() => setReading(false)}>
          <div className="c-terms" tabIndex={0} lang={terms.language}>{terms.body}</div>
        </Sheet>
      ) : null}
    </Page>
  );
}
/** They said on the page before that repair mode is on. */
function repairMode(taken: Taken, job: Row): boolean {
  const asked = taken.questions;
  return (taken.answers.get(String(job["id"])) ?? []).some((a) => a["answer"] === "yes" && asked.get(String(a["question_id"]))?.["key"] === "repair_mode");
}
/** A day further off than the next three, with the hour the shop closes in mind. */
function LaterDay({ port, value, onPick }: { port: StaffPort; value: string | null; onPick: (at: string | null) => void }) {
  const { t } = useI18n();
  const f = useFormat();
  const hours = useAsync(() => readHours(port), [port]);
  const [day, setDay] = useState(value === null ? "" : f.dayOf(value));
  const open = day === "" || hours.status !== "ready" ? undefined : openOn(hours.value, day);
  return (
    <div className="c-short c-gap">
      <TextField
        type="date"
        label={t("counter.promise.day")}
        min={today(port)}
        value={day}
        error={open === null ? t("counter.promise.shut") : undefined}
        onChange={(e) => {
          const next = e.target.value;
          setDay(next);
          const at = next === "" || hours.status !== "ready" ? null : openOn(hours.value, next);
          onPick(at === null ? null : instantIn(next, at.closes < "17:00" ? `${String(Number(at.closes.slice(0, 2)) - 1).padStart(2, "0")}:00` : "16:00", port.zone()));
        }}
      />
    </div>
  );
}
