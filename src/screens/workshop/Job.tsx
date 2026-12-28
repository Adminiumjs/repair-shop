/** One job on one page: how it stands on top, what is to be done with a hand free, and everything known about it below. */
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { hrefOf } from "../../app/address.ts";
import { StateChip, SumBox, Tag, Timeline, UrgencyChip, Money, type Moment } from "../../components/job.tsx";
import { Facts } from "../../components/fields.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { CopyPageLink } from "../../components/PageLink.tsx";
import { Loading, NotRead, Refused, wordsFor } from "../../components/States.tsx";
import { Btn, Card, Chip, Empty, Go, Icon, Mono, Say, TextArea, type IconName } from "../../components/ui.tsx";
import { dueOf, groupBy, idOf, num, str, wordsIn, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { mayOpen, underOf } from "../../staff/nav.ts";
import { refusalOf, type StaffPort } from "../../staff/port.ts";
import {
  codeOf, firstOpen, fitPart, forgotten, giveJob, isDone, makeReady, measures, moveJob, myClock, openChecks, pastOf, phaseOf, readJob, runs, sendPhoto, stateOf, stopClock, toldOf, twice, waysOf, workedMinutes, type JobRead, type KeptCode, type Outcome, type Past, type Result, type Telling, type Urgency, type Way,
} from "../../staff/ports/workshop.ts";
import { listIn } from "../../staff/ports/fields.ts";
import { placeOf, todayAt } from "../../staff/ports/estimates.ts";
import { askedSoon, byStock } from "../../staff/ports/stock.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { clockNow, press, useKept, useSending, withKept } from "./kept.ts";
import { byName, CheckBtn, customerOf, firstName, isDevice, KeptBar, MoveSheet, okWords, OutcomeSheet, PhotoButton, PhotosSent, planned, sayRefused, Since, Strip, textOfCheck, Timer, titleOf, usePhotos, WhenStopped, Who, whyWords } from "./parts.tsx";
import { AsTaken } from "./AsTaken.tsx";
import { jobIdOf, jump, useAct, useAgain, useNow, useRead } from "./use.ts";

const LINE_ICON: Record<string, IconName> = { work: "wrench", part: "package", check: "clipboard-check", note: "info" };
type Open = "more" | "move" | "outcome" | "hand" | null;

const choiceOf = (question: Row, key: string): unknown => listIn(question["choices"]).find((c) => c["key"] === key)?.["label"];

export default function Job({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const { value, error, reload } = useRead(async () => {
    const id = await jobIdOf(port, rest);
    return id === null ? { read: null } : { read: await readJob(port, id) };
  }, [port, rest]);
  useSending(port);
  useAgain(reload);
  const back = () => goStaff(underOf(port.me().role, "job"));
  if (value === null || value.read === null)
    return (
      <Page title={t("workshop.job.title")} onBack={back}>
        {value !== null ? <Empty>{t("workshop.noJob")}</Empty> : error !== null ? <NotRead error={error} onRetry={reload} /> : <Loading />}
      </Page>
    );
  return <TheJob port={port} read={value.read} onBack={back} />;
}

function TheJob({ port, read, onBack }: { port: StaffPort; read: JobRead; onBack: () => void }) {
  const { t, rich, locale, comma, colon, list } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const { list: waiting } = useKept();
  const now = useNow(port);
  const act = useAct();
  const [open, setOpen] = useState<Open>(null);
  const [only, setOnly] = useState<readonly Outcome[] | undefined>(undefined);
  /** Ready was pressed too early: what it waits for is said, until it is done. */
  const [held, setHeld] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [stillAtIt, setStillAtIt] = useState(false);
  const [sheetSays, setSheetSays] = useState<ReactNode>(null);
  const { job, kind, tech, team } = read;
  const id = String(job["id"]);
  const no = str(job["number"]) ?? "";
  const me = port.me();
  const state = stateOf(job);
  const staffId = idOf(team.find((p) => idOf(p["user_id"]) === me.id)?.["id"]);
  const over = yes(job["ended"]);
  const writes = !over && me.can("jobs", "update");
  const undo = me.role === "owner" || me.role === "manager" || me.role === "counter";
  const checks = withKept(read.checks, waiting, id);
  const left = openChecks(checks);
  const { now: phase } = phaseOf(state, checks);
  const listed = phase.filter((c) => showDone || !isDone(c));
  const missing = read.parts.filter((p) => num(p["missing"]) === 1);
  const photos = usePhotos(async (file, name) => {
    await sendPhoto(port, id, file, name, { body: t("workshop.photoBody") });
    changed();
  });

  // ── the clock ──
  const measured = measures(shop, kind);
  const mineRead = read.times.find((r) => runs(r) && idOf(r["user_id"]) === me.id);
  const onNow = clockNow(mineRead === undefined ? null : { timeId: String(mineRead["id"]), jobId: id, startedAt: String(mineRead["started_at"]) }, waiting);
  const mine = onNow !== null && onNow.jobId === id ? onNow : null;
  const others = read.times.filter((r) => runs(r) && idOf(r["user_id"]) !== me.id);
  const minutes = workedMinutes(mine === null && mineRead !== undefined ? read.times.map((r) => (r === mineRead ? { ...r, stopped_at: waiting.filter((p) => p.act.do === "stop" && p.jobId === id).at(-1)?.at ?? new Date(now).toISOString() } : r)) : read.times, now) + (mine !== null && mine.timeId === null ? workedMinutes([{ started_at: mine.startedAt, stopped_at: null }], now) : 0);
  const old = mineRead !== undefined && mine !== null && forgotten(mineRead, now, port.zone()) && !stillAtIt ? mineRead : null;
  const works = state === "checking" || state === "in_work" || state === "to_do" || state === "received";
  const clockShown = measured && (mine !== null || others.length > 0 || state === "in_work" || state === "checking" || minutes > 0);

  const start = () =>
    act.run("start", async () => {
      const other = await myClock(port).catch(() => null);
      if (other !== null && idOf(other["job_id"]) !== id && forgotten(other, now, port.zone())) {
        tell(t("workshop.leftOnFirst"));
        goStaff("myjobs");
        return;
      }
      await press(port, id, { do: "start", clock: measured, staffId });
    });
  const stop = (at?: string) =>
    act.run("stop", async () => {
      if (at !== undefined && mineRead !== undefined) await stopClock(port, String(mineRead["id"]), at).then(changed);
      else await press(port, id, { do: "stop", timeId: mine?.timeId ?? null });
    });

  // ── ready ──
  const ready = () => {
    act.clear();
    if (left.length > 0 || missing.length > 0) {
      setHeld(true);
      return;
    }
    setOnly(undefined);
    setOpen("outcome");
  };
  const end = (outcome: Outcome, told: Telling[]) =>
    act.run(outcome, async () => {
      try {
        await makeReady(port, id, outcome, told);
        setOpen(null);
        tell(rich("workshop.moved", { no, state: <>{t("job.state.ready")}</> }));
      } catch (e) {
        if (refusalOf(e)?.reason === "may_be_ready") {
          setOpen(null);
          setHeld(true);
          return;
        }
        throw e;
      } finally {
        changed();
      }
    });
  const first = firstOpen(checks);
  const box = useRef<HTMLDivElement>(null);
  const isHeld = held && (left.length > 0 || missing.length > 0);
  useEffect(() => {
    if (!isHeld) setHeld(false);
  }, [isHeld]);
  const goToFirst = () => {
    const row = box.current?.querySelector<HTMLElement>(".ws-mine");
    row?.scrollIntoView({ block: "center" });
    row?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  };
  const move = (way: Way) =>
    act.run("move", async () => {
      setSheetSays(null);
      if (way.to === "ready") {
        setOpen(null);
        ready();
        return;
      }
      try {
        await moveJob(port, job, way.to);
        setOpen(null);
        tell(rich("workshop.moved", { no, state: <>{t(`job.state.${way.to}`)}</> }));
      } catch (e) {
        const r = refusalOf(e);
        setSheetSays(<Say tone="danger" icon="circle-x" title={t("workshop.notMoved")}>{r === null ? t("workshop.noConnection") : wordsFor(t, r)}</Say>);
      }
      changed();
    });

  // ── the page ──
  // Everything looked at: what was found comes next, then the estimate of it.
  const looked = phase.length > 0 && phase.every(isDone);
  const main =
    state === "collected" && mayOpen(me, "comeback") ? <Btn kind="main" size="big" icon="rotate-ccw" onClick={() => goStaff("comeback", id)}>{t("counter.back.itCame")}</Btn>
    : !writes ? null
    : state === "in_work" ? <Btn kind="main" size="big" icon="circle-check" busy={act.busy !== null && act.busy !== "start" && act.busy !== "stop"} onClick={ready}>{t("job.state.ready")}</Btn>
    : state === "to_do" ? <Btn kind="main" size="big" icon="play" busy={act.busy === "start"} onClick={() => void start()}>{t("workshop.startWork")}</Btn>
    : state === "received" && yes(job["has_check_step"] ?? true) ? <Btn kind="main" size="big" icon="play" busy={act.busy === "start"} onClick={() => void start()}>{t("workshop.startCheck")}</Btn>
    : state === "checking" && looked && read.findings.length > 0 && mayOpen(me, "estimate") ? <Btn kind="main" size="big" icon="file-text" onClick={() => goStaff("estimate", id)}>{t("workshop.estimate")}</Btn>
    : state === "checking" && looked && mayOpen(me, "findings") ? <Btn kind="main" size="big" icon="search" onClick={() => goStaff("findings", id)}>{t("workshop.findings")}</Btn>
    : state === "checking" ? <Btn kind="main" size="big" icon="clipboard-check" onClick={() => goStaff("checks", id)}>{t("workshop.checksGo")}</Btn>
    : null;
  const more = writes ? <Btn size="big" icon="ellipsis" onClick={() => setOpen("more")}>{t("workshop.moreBtn")}</Btn> : null;
  const phone = str(read.takenIn?.["reach_phone"]) ?? str(read.person?.["phone"]);
  const facts = (
    <>
      <bdi>{customerOf(job)}</bdi>
      {phone === null ? null : <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}><Mono>{phone}</Mono></a>}
      <span>{str(job["promised_at"]) === null ? t("workshop.noPromise") : rich("workshop.promised", { day: <b>{f.day(String(job["promised_at"]))} <Mono>{f.time(String(job["promised_at"]))}</Mono></b> })}</span>
      <Who person={tech} name />
    </>
  );
  const priced = "approved_total" in job;
  const extra = read.estimates.filter((e) => e["state"] === "sent");
  const linesOf = groupBy(read.estimateLines, "estimate_id");
  const urgencyOf = (row: Row) => str(row["urgency"]) as Urgency | null;
  const declinedSafe = read.declined.filter((d) => urgencyOf(d.line) === "safety");
  const by = (channel: string) => t(`workshop.by.${["link", "phone", "counter", "message"].includes(channel) ? (channel as "link") : "counter"}`);
  const waitsSince = str(job["asked_at"]);
  // An answer came and no estimate is out: a full no waits for the counter, any other goes on by itself in a moment.
  const answered = extra.length > 0 ? undefined : [...read.approvals].filter((a) => a["kind"] === "answered").sort((a, b) => String(b["said_at"] ?? b["created_at"]).localeCompare(String(a["said_at"] ?? a["created_at"])))[0];

  return (
    <Page
      className="ws-job"
      onBack={onBack}
      title={
        <span className="ws-title">
          <span><Tag no={no} big /> <StateChip state={state} /></span>
          <span className="ws-name">{titleOf(job)}</span>
        </span>
      }
      sub={facts}
      actions={
        <div className="ws-acts">
          <span className="row">{more}{main}</span>
          {state === "in_work" && left.length > 0 ? <span className="mut sm">{t("workshop.why.checks", { n: left.length })}</span> : null}
        </div>
      }
      act={more === null && main === null ? undefined : <span className="row"><span className="grow ws-fill">{main ?? more}</span>{main === null ? null : more}</span>}
    >
      <div className="ws-under">
        <div className="ws-only-narrow">
          <p className="hd" style={{ fontSize: 26 }}>{titleOf(job)}</p>
          <p className="row wrap mut" style={{ gap: "4px 14px" }}>{facts}</p>
        </div>
        <KeptBar port={port} />
        {act.error !== null && open === null ? <Refused error={act.error} /> : null}
        {old !== null ? (
          <WhenStopped time={old} no={no} hours={read.hours} now={now} busy={act.busy !== null} onStop={(at) => void stop(at)} onGoOn={() => setStillAtIt(true)} />
        ) : clockShown ? (
          <div className="ws-clock">
            <Timer minutes={minutes} planned={planned(job)} />
            {planned(job) > 0 ? <span className={minutes > planned(job) ? "ws-bar over" : "ws-bar"}><span style={{ width: `${String(Math.min(100, (100 * minutes) / planned(job)))}%` }} /></span> : <span className="grow" />}
            {mine !== null ? (
              <Btn icon="square" size="glove" busy={act.busy === "stop"} onClick={() => void stop()}>{t("workshop.stop")}</Btn>
            ) : works && writes && state !== "to_do" && state !== "received" ? (
              <Btn size="glove" icon="play" busy={act.busy === "start"} onClick={() => void start()}>{t(others.length > 0 ? "workshop.joinIn" : "workshop.startClock")}</Btn>
            ) : null}
          </div>
        ) : null}
        {others.length > 0 ? (
          <p className="ws-late" style={{ color: "var(--warn)" }}>
            <Icon name="timer" size={17} />
            <span>{rich("workshop.worksOnIt", { name: <>{others.map((o) => firstName(team.find((p) => idOf(p["user_id"]) === idOf(o["user_id"])))).filter((n) => n !== "").join(comma) || t("workshop.somebody")}</>, since: <Since at={String(others[0]!["started_at"])} now={now} /> })}</span>
          </p>
        ) : null}
        {isHeld ? (
          missing.length > 0 ? (
            <Say tone="danger" icon="circle-x" title={t("workshop.notReady")} act={mayOpen(me, "parts") ? <button type="button" className="ws-text" onClick={() => goStaff("parts", id)}>{t("workshop.goToParts")}</button> : undefined}>
              {whyWords(t, { key: "missing", n: missing.length })}{colon}{list(missing.map((p) => str(p["title"]) ?? ""))}.
            </Say>
          ) : first !== null ? (
            <Say tone="danger" icon="circle-x" title={t("workshop.notReady")} act={<button type="button" className="ws-text" onClick={goToFirst}>{t("workshop.goTo", { check: textOfCheck(first, locale) })}</button>}>
              {t("workshop.notTicked", { check: textOfCheck(first, locale) })}
            </Say>
          ) : null
        ) : null}
        {state === "waiting_approval" && answered !== undefined ? (
          (num(answered["lines_yes"]) ?? 0) === 0 ? <Say tone="warn" icon="circle-x" title={t("workshop.allNo")}>{t("workshop.allNoSub")}</Say> : <Say tone="info" icon="clock" title={t("workshop.answerIn")}>{t("workshop.answerInSub")}</Say>
        ) : state === "waiting_approval" ? (
          <Say tone="warn" icon="hourglass" title={t("workshop.noWorkYet")}>
            {waitsSince === null ? t("workshop.waitsAnswer") : rich("workshop.waitsAnswerSince", { since: <Since at={waitsSince} now={now} /> })}
          </Say>
        ) : null}
        {state === "waiting_parts" && missing.length > 0 ? (
          <Say tone="warn" icon="package" title={whyWords(t, { key: "missing", n: missing.length })}>{missing.map((p) => (dueOf(p) === null ? str(p["title"]) : t("workshop.partDue", { part: str(p["title"]) ?? "", day: f.day(dueOf(p)!) }))).join(" · ")}</Say>
        ) : null}
        {state === "ready" && str(job["ready_at"]) !== null ? <Say tone="pos" icon="circle-check">{rich("workshop.readySince", { since: <Since at={String(job["ready_at"])} now={now} /> })}</Say> : null}
        {checks.filter((c) => c.safety && toldOf(c) !== null).map((c) => (
          <Say key={String(c.item["id"])} tone="danger" icon="shield-alert" title={t("workshop.toldSafe", { check: textOfCheck(c, locale) })}>
            {t("workshop.toldWords", { words: toldOf(c)! })}
            {str(c.row?.["told_at"]) !== null ? <span className="mut sm" style={{ display: "block" }}>{str(c.row!["told_by"]) ?? t("workshop.somebody")}{comma}<Since at={String(c.row!["told_at"])} now={now} /></span> : null}
          </Say>
        ))}
        {declinedSafe.map(({ line, approval }) => (
          <Say key={String(line["id"])} tone="danger" icon="shield-alert" title={t("workshop.declinedSafe", { line: str(line["title"]) ?? "" })}>
            {t("job.urgency.safety")}. {by(str(approval["channel"]) ?? "")}{comma}<Since at={String(approval["said_at"] ?? approval["created_at"])} now={now} />.
          </Say>
        ))}
        {read.comebackOf !== null || idOf(job["comeback_of"]) !== null ? (
          <Say tone="n" icon="rotate-ccw" title={rich("workshop.comebackOf", { no: str(read.comebackOf?.["number"]) ?? "" })}>
            {str(read.comebackOf?.["collected_at"]) !== null ? <>{t("workshop.collectedOn", { day: f.day(String(read.comebackOf!["collected_at"])) })} </> : null}
            {yes(job["warranty_case"]) ? t("workshop.underWarranty") : null}
          </Say>
        ) : null}
      </div>
      <div className={priced ? "ws-grid three" : "ws-grid"} ref={box}>
        <div>
          <Card title={t("workshop.said")}>
            {str(job["fault"]) !== null ? <p dir="auto" style={{ fontSize: 17 }}>{t("common.quoted", { x: str(job["fault"])! })}</p> : <p className="mut">{t("workshop.saidNothing")}</p>}
            {read.asked.length === 0 ? null : (
              <dl className="ws-asked-in">
                {read.asked.map(({ question, answer }) => (
                  <div key={String(question["id"])}>
                    <dt className="mut sm">{wordsIn(question["text"], locale)}</dt>
                    <dd>{question["answer"] === "yes_no" && (answer === "yes" || answer === "no") ? t(`common.${answer}`) : question["answer"] === "choice" ? wordsIn(choiceOf(question, answer), locale) || answer : answer}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>
          {read.findings.length === 0 ? null : (
            <Card title={t("workshop.findings")}>
              <ul className="ws-lines">
                {read.findings.map((x) => <li key={String(x["id"])}><bdi className="grow">{str(x["body"])}</bdi>{urgencyOf(x) === null ? null : <UrgencyChip urgency={urgencyOf(x)!} />}</li>)}
              </ul>
            </Card>
          )}
          <Card title={t("job.state.to_do")}>
            {read.lines.length + read.declined.length === 0 ? <p className="mut">{t("workshop.nothingAgreed")}</p> : null}
            <ul className="ws-lines">
              {read.lines.map((l) => (
                <li key={String(l["id"])}>
                  <Icon name={LINE_ICON[String(l["type"])] ?? "wrench"} size={20} />
                  <span className="grow">
                    {str(l["title"])}
                    {l["source"] === "warranty" ? <span className="mut sm" style={{ display: "block" }}>{t("workshop.warranty")}</span> : null}
                  </span>
                  {"gross" in l ? <Money of={l["gross"]} /> : null}
                </li>
              ))}
              {read.declined.map(({ line }) => (
                <li key={`no-${String(line["id"])}`} className="no">
                  <Icon name="circle-x" size={20} />
                  <span className="grow">
                    <s>{str(line["title"])}</s>
                    <span className="mut sm" style={{ display: "block" }}>{t("workshop.outcome.declined")}</span>
                  </span>
                  {urgencyOf(line) !== null ? <UrgencyChip urgency={urgencyOf(line)!} /> : null}
                </li>
              ))}
            </ul>
            {extra.map((e) => (
              <div key={String(e["id"])}>
                <p className="ws-asked">{str(e["sent_at"]) === null ? t("workshop.askedNoAnswer") : rich("workshop.askedAt", { at: <Since at={String(e["sent_at"])} now={now} /> })}</p>
                <ul className="ws-lines asked">
                  {(linesOf.get(String(e["id"])) ?? []).map((l) => (
                    <li key={String(l["id"])}>
                      <Icon name="circle-help" size={20} />
                      <span className="grow">{str(l["title"])}</span>
                      {urgencyOf(l) !== null ? <UrgencyChip urgency={urgencyOf(l)!} /> : null}
                      {"gross" in l ? <Money of={l["gross"]} /> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Card>
          {priced ? null : <Parts port={port} read={read} writes={writes} />}
          <Card title={t("workshop.photos")}>
            <div className="col">
              <PhotosSent list={photos.list} />
              <Strip urls={read.photos.map((p) => port.fileUrl(p)).filter((u) => u !== null)} mine={photos.list}>
                {!over && me.can("findings", "create") ? <PhotoButton onPhoto={(file) => photos.add(file)}>{t("workshop.add")}</PhotoButton> : null}
              </Strip>
              {isDevice(kind) ? <p className="mut sm">{t("workshop.neverScreen")}</p> : null}
            </div>
          </Card>
        </div>
        <div>
          {phase.length > 0 ? (
            <Card title={t("workshop.checksOf", { a: phase.filter(isDone).length, b: phase.length })} right={<Go className="ws-act" href={hrefOf("checks", id)} onGo={() => goStaff("checks", id)}>{t("workshop.allChecks")}</Go>}>
              {listed.map((c) => {
                  const text = textOfCheck(c, locale);
                  const item = String(c.item["id"]);
                  const put = (result: Result) => {
                    const again = c.result === result;
                    void press(port, id, { do: "check", itemId: item, when: c.when, result: again ? null : result }).catch((e: unknown) => sayRefused(t, e));
                    if (result === "not_ok" && !again) {
                      jump.set({ jobId: id, itemId: item, finding: true });
                      goStaff("checks", id);
                    }
                  };
                  return (
                    <div key={item} className={isHeld && c === first ? "ws-check ws-mine" : "ws-check"} role="group" aria-label={text}>
                      <span className="grow">
                        {text}
                        {twice(listed, c) ? <span className="mut sm" style={{ display: "block" }}>{t(c.when === "before" ? "workshop.before" : "workshop.after")}</span> : null}
                        {c.safety ? <span className="ws-safety">{t("job.urgency.safety")}</span> : null}
                      </span>
                      <CheckBtn on={c.result === "ok"} disabled={!writes} onPress={() => put("ok")}>{t("workshop.ok")}</CheckBtn>
                      <CheckBtn on={c.result === "not_ok"} disabled={!writes} onPress={() => put("not_ok")}>{t("workshop.notOk")}</CheckBtn>
                    </div>
                  );
                })}
              <Done checks={phase} open={showDone} onOpen={() => setShowDone(!showDone)} />
            </Card>
          ) : null}
          {priced ? <Parts port={port} read={read} writes={writes} /> : null}
          <Facts card port={port} title={t("fields.ofJob")} fields={read.fields} values={read.values} owner={{ job_id: id }} writes={writes && !over && me.can("item_values", "update")} />
          <AsTaken port={port} read={read} />
          {isDevice(kind) ? <Code port={port} job={job} now={now} /> : null}
          {priced ? <Notes port={port} read={read} now={now} /> : null}
          {priced ? null : <><Notes port={port} read={read} now={now} /><Card title={t("workshop.past")}><Timeline moments={moments(read, now)} /></Card></>}
        </div>
        {priced ? (
          <div>
            <Card title={t("workshop.money")} right={mayOpen(me, "invoice") ? <Go className="ws-act" href={hrefOf("invoice", `job-${id}`)} onGo={() => goStaff("invoice", `job-${id}`)}>{t("workshop.invoice")}</Go> : undefined}>
              <SumBox row={{ net: sumOf(read.lines, "net"), tax: sumOf(read.lines, "tax"), total: sumOf(read.lines, "gross") }} rate={oneRate(read.lines)} label={yes(job["warranty_case"]) ? t("workshop.warranty") : t("workshop.agreed")} />
              {extra.filter((e) => (num(e["total"]) ?? 0) > 0).map((e) => (
                <p key={String(e["id"])} className="mut sm" style={{ borderTop: "1px solid var(--border)", marginTop: 14, paddingTop: 14 }}>
                  {e["kind"] !== "extra" ? rich("workshop.askedSum", { sum: f.money(num(e["total"]) ?? 0) }) : rich("workshop.withExtra", { n: <>{linesOf.get(String(e["id"]))?.length ?? 0}</>, sum: f.money(sumOf(read.lines, "gross") + (num(e["total"]) ?? 0)) })}
                </p>
              ))}
            </Card>
            <Card title={t("workshop.past")}><Timeline moments={moments(read, now)} /></Card>
          </div>
        ) : null}
      </div>

      {open === "more" ? (
        <Sheet title={<span className="row"><Tag no={no} /> {titleOf(job)}</span>} onClose={() => setOpen(null)}>
          <div className="menu">
            <MoreRow icon="clipboard-check" onClick={() => goStaff("checks", id)}>{t("workshop.checksGo")}</MoreRow>
            {mayOpen(me, "findings") ? <MoreRow icon="search" onClick={() => goStaff("findings", id)}>{t("workshop.findings")}</MoreRow> : null}
            {mayOpen(me, "estimate") ? <MoreRow icon="file-text" onClick={() => goStaff("estimate", id)}>{t("workshop.estimate")}</MoreRow> : null}
            {mayOpen(me, "answer") && extra.length > 0 ? <MoreRow icon="phone-call" onClick={() => goStaff("answer", id)}>{t("workshop.noteAnswer")}</MoreRow> : null}
            {mayOpen(me, "invoice") ? <MoreRow icon="receipt-text" onClick={() => goStaff("invoice", `job-${id}`)}>{t("workshop.invoice")}</MoreRow> : null}
            {mayOpen(me, "parts") ? <MoreRow icon="package" onClick={() => goStaff("parts", id)}>{t("workshop.parts")}</MoreRow> : null}
            <MoreRow icon="arrow-right-left" onClick={() => { setSheetSays(null); setOpen("move"); }}>{t("workshop.moveTo")}</MoreRow>
            <MoreRow icon="user-round" onClick={() => setOpen("hand")}>{t("workshop.handTo")}</MoreRow>
            {state !== "ready" ? <MoreRow icon="ban" onClick={() => { act.clear(); setOnly(["not_repairable", "returned_as_is", "declined"]); setOpen("outcome"); }}>{t("workshop.endOther")}</MoreRow> : null}
            <CopyPageLink port={port} dropOff={str(job["drop_off_id"])} />
          </div>
        </Sheet>
      ) : null}
      {open === "move" ? <MoveSheet job={job} ways={waysOf({ ...job, open_checks: left.length }, undo)} busy={act.busy !== null} error={sheetSays} onMove={(w) => void move(w)} onClose={() => setOpen(null)} /> : null}
      {open === "hand" ? (
        <Sheet title={<span className="row"><Tag no={no} /> {t("workshop.handTo")}</span>} onClose={() => setOpen(null)}>
          <div className="faces">
            {team.filter((p) => yes(p["active"])).map((p) => (
              <button
                key={String(p["id"])}
                type="button"
                className={idOf(p["id"]) === idOf(tech?.["id"]) ? "btn on" : "btn"}
                disabled={act.busy !== null}
                onClick={() => void act.run("hand", async () => { await giveJob(port, id, String(p["id"])); setOpen(null); changed(); })}
              >
                <Who person={p} size={34} name />
              </button>
            ))}
          </div>
          {tech !== null ? <Btn onClick={() => void act.run("hand", async () => { await giveJob(port, id, null); setOpen(null); changed(); })}>{t("workshop.nobodyYet")}</Btn> : null}
          {act.error !== null ? <Refused error={act.error} /> : null}
        </Sheet>
      ) : null}
      {open === "outcome" ? (
        <OutcomeSheet
          port={port}
          job={job}
          only={only}
          busy={act.busy}
          error={act.error}
          onPick={(o, told) => void end(o, told)}
          onClose={() => { act.clear(); setOpen(null); }}
        />
      ) : null}
    </Page>
  );
}

const sumOf = (rows: readonly Row[], column: string): number => Math.round(rows.reduce((sum, r) => sum + (num(r[column]) ?? 0), 0) * 100) / 100;
/** The one rate all lines share, or none to name. */
const oneRate = (rows: readonly Row[]): number | undefined => {
  const rates = new Set(rows.map((r) => num(r["tax_rate"])));
  return rates.size === 1 ? ([...rates][0] ?? undefined) : undefined;
};
const MoreRow = ({ icon, onClick, children }: { icon: IconName; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick}>
    <Icon name={icon} size={20} />
    {children}
  </button>
);
/** "6 are OK", and the way to see them. */
function Done({ checks, open, onOpen }: { checks: JobRead["checks"]; open: boolean; onOpen: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const words = okWords(i18n, checks);
  if (words === null) return null;
  return (
    <div className="ws-okays">
      <Icon name="circle-check" size={19} />
      <span className="grow">{words}</span>
      <button type="button" className="ws-act" style={{ margin: 0 }} aria-expanded={open} onClick={onOpen}>{t(open ? "workshop.hide" : "workshop.show")}</button>
    </div>
  );
}
function Parts({ port, read, writes }: { port: StaffPort; read: JobRead; writes: boolean }) {
  const { t } = useI18n();
  const f = useFormat();
  const act = useAct();
  const id = String(read.job["id"]);
  const parts = read.parts.filter((p) => p["state"] !== "given_back");
  return (
    <Card title={t("workshop.parts")} right={writes && mayOpen(port.me(), "parts") ? <Go className="ws-act" href={hrefOf("parts", id)} onGo={() => goStaff("parts", id)}><Icon name="plus" />{t("workshop.addPart")}</Go> : undefined}>
      {parts.length === 0 ? <p className="mut">{t("workshop.noPart")}</p> : null}
      <ul className="ws-lines">
        {parts.map((p) => {
          const [key, out] = [String(p["id"]), num(p["missing"]) === 1];
          const qty = num(p["qty"]) ?? 1;
          const [stock, soon] = [byStock(port, p), askedSoon(port, p)];
          const at = placeOf(p, todayAt(port), stock).at;
          const said = soon || at === "looking" ? t("estimates.place.looking") : at === "released" ? t("estimates.place.released") : !stock && (p["here"] ?? null) === null ? t("workshop.partUnseen") : out ? (dueOf(p) === null ? t("workshop.partNotHere") : t("workshop.partExpected", { day: f.day(dueOf(p)!) })) : t("workshop.partAside");
          return (
            <li key={key}>
              <span className="grow">
                {qty === 1 ? null : <><Mono>{qty}</Mono> × </>}{str(p["title"])}
                <span className="mut sm" style={{ display: "block" }}>{p["state"] === "fitted" ? null : said}</span>
              </span>
              {p["state"] === "fitted" ? <Chip tone="pos" icon="check">{t("workshop.fitted")}</Chip> : out || soon || !writes ? null : <Btn size="glove" icon="check" busy={act.busy === key} onClick={() => void act.run(key, async () => { await fitPart(port, key); changed(); })}>{t("workshop.fitted")}</Btn>}
            </li>
          );
        })}
      </ul>
      {act.error !== null ? <Refused error={act.error} /> : null}
    </Card>
  );
}

function Notes({ port, read, now }: { port: StaffPort; read: JobRead; now: number }) {
  const { t, comma } = useI18n();
  const { list } = useKept();
  const act = useAct();
  const [text, setText] = useState<string | null>(null);
  const id = String(read.job["id"]);
  const waiting = list.flatMap((p) => (p.jobId === id && p.act.do === "note" ? [{ id: p.id, body: p.act.body }] : []));
  return (
    <Card title={t("workshop.notes")} right={text === null && port.me().can("job_notes", "create") ? <button type="button" className="ws-act" onClick={() => setText("")}><Icon name="pencil" />{t("workshop.write")}</button> : undefined}>
      <div className="col">
        {text !== null ? (
          <>
            <TextArea label={t("workshop.note")} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
            {act.error !== null ? <Refused error={act.error} /> : null}
            <span className="row">
              <Btn kind="main" size="glove" busy={act.busy !== null} disabled={text.trim() === ""} onClick={() => void act.run("note", () => press(port, id, { do: "note", body: text.trim() })).then((ok) => ok && setText(null))}>{t("common.save")}</Btn>
              <Btn kind="quiet" onClick={() => setText(null)}>{t("common.cancel")}</Btn>
            </span>
          </>
        ) : null}
        {waiting.map((n) => <p key={n.id}><bdi>{n.body}</bdi><span className="mut sm" style={{ display: "block" }}>{t("workshop.notSentYet")}</span></p>)}
        {read.notes.map((n) => (
          <p key={String(n["id"])} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            <bdi>{str(n["body"])}</bdi>
            <span className="mut sm" style={{ display: "block" }}>{byName(str(n["by_name"]) ?? "")}{str(n["by_name"]) === null ? null : comma}<Since at={String(n["created_at"])} now={now} /></span>
          </p>
        ))}
        {read.notes.length + waiting.length === 0 && text === null ? <p className="mut">{t("workshop.noNotes")}</p> : null}
      </div>
    </Card>
  );
}

function Code({ port, job, now }: { port: StaffPort; job: Row; now: number }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const { value } = useRead(() => codeOf(port, job, locale), [port, job, locale]);
  const code: KeptCode | null = value;
  if (code === null || (code.state === "none" && !yes(job["code_refused"]))) return null;
  const id = String(job["id"]);
  return (
    <Card title={t("workshop.code")}>
      {code.state === "notKept" ? <p className="mut">{t("workshop.codeNotKept")}</p> : code.state === "none" ? <p className="mut">{t("workshop.noCodeGiven")}</p> : code.state === "deleted" ? <p className="mut">{t("workshop.codeDeleted", { day: f.day(code.deletedAt!) })}</p> : (
        <div className="col">
          <div>
            <p>{rich("workshop.codeFor", { reason: <b>{code.reason}</b> })}</p>
            <p className="mut sm" style={{ marginTop: 4 }}>{rich("workshop.codeGiven", { given: <Since at={code.givenAt!} now={now} />, until: <>{f.day(code.until!)}</> })}</p>
          </div>
          {mayOpen(port.me(), "code") ? <div><Btn size="glove" icon="key-round" onClick={() => goStaff("code", id)}>{t("workshop.showCode")}</Btn></div> : <p className="mut sm">{t("workshop.codeNotYou")}</p>}
        </div>
      )}
    </Card>
  );
}

const PAST_ICON: Record<Past["kind"], IconName> = { takenIn: "inbox", started: "wrench", ready: "circle-check", sent: "send", extra: "send", findings: "camera", answered: "check", asked: "message-square", callMe: "phone" };
function moments(read: JobRead, now: number): Moment[] {
  return pastOf(read).map((p, i) => ({ key: `${p.kind}-${String(i)}`, icon: PAST_ICON[p.kind], when: <Since at={p.at} now={now} />, what: <PastWords past={p} now={now} /> }));
}
function PastWords({ past: p, now }: { past: Past; now: number }) {
  const { t, rich } = useI18n();
  switch (p.kind) {
    case "sent": return <>{p.replaces === null ? t("workshop.past.sent", { n: p.version }) : t("workshop.past.sentAgain", { n: p.version, old: p.replaces })}</>;
    case "extra": return <>{t("workshop.past.extra", { n: p.n })}</>;
    case "findings": return <>{p.by === null ? t("workshop.past.findingsN", { n: p.n }) : t("workshop.past.findings", { n: p.n, by: byName(p.by) })}</>;
    case "answered":
      return (
        <>
          {t(`workshop.past.answered.${["link", "phone", "message"].includes(p.channel) ? (p.channel as "link") : "counter"}`, { a: p.yes, n: p.all })}
          {p.copiedBy !== null && p.copiedAt !== null ? <span className="mut sm" style={{ display: "block" }}>{rich("workshop.past.copied", { by: <>{byName(p.copiedBy)}</>, at: <Since at={p.copiedAt} now={now} /> })}</span> : null}
        </>
      );
    case "takenIn": return <>{p.by === null ? t("workshop.past.takenIn") : t("workshop.past.takenInBy", { by: p.by })}</>;
    default: return <>{t(`workshop.past.${p.kind}`)}</>;
  }
}
