/** The checks of one job, on a phone at the bench: one press a check. What is not OK becomes a finding on the spot. */
import { useEffect, useRef, useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Tag } from "../../components/job.tsx";
import { Loading, NotRead, Refused } from "../../components/States.tsx";
import { Btn, Card, Choose, Empty, Icon, Say, TextField } from "../../components/ui.tsx";
import { str, yes } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { Page } from "../../staff/Frame.tsx";
import { newKey, refusalOf, type StaffPort } from "../../staff/port.ts";
import { addFinding, changeFinding, codeOf, firstOpen, makeReady, openChecks, readJob, sendPhoto, setValue, stateOf, type Check, type JobRead, type Outcome, type Result, type Urgency } from "../../staff/ports/workshop.ts";
import { changed, goStaff, tell } from "../../staff/state.ts";
import { press, useKept, useSending, withKept } from "./kept.ts";
import { CheckBtn, isDevice, KeptBar, NeverScreen, okWords, OutcomeSheet, PhotoButton, PhotosSent, sayRefused, Strip, textOfCheck, titleOf, usePhotos } from "./parts.tsx";
import { jobIdOf, jump, useAct, useRead } from "./use.ts";

export default function Checks({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const { value, error, reload } = useRead(async () => {
    const id = await jobIdOf(port, rest);
    const read = id === null ? null : await readJob(port, id);
    return { read, code: read === null || !isDevice(read.kind) ? null : (await codeOf(port, read.job, locale)).state };
  }, [port, rest, locale]);
  useSending(port);
  if (value === null || value.read === null)
    return (
      <Page title={t("workshop.checks.title")} className="ws-narrow" onBack={() => goStaff("myjobs")}>
        {value !== null ? <Empty>{t("workshop.noJob")}</Empty> : error !== null ? <NotRead error={error} onRetry={reload} /> : <Loading />}
      </Page>
    );
  return <TheChecks port={port} read={value.read} noCode={value.code === "none"} />;
}

/** A finding as it is typed. It is saved as soon as there is something to save, and its later words go onto the same row. */
interface Draft {
  form: string;
  body: string;
  urgency: Urgency | null;
  id: string | null;
  kept: boolean;
}
function TheChecks({ port, read, noCode }: { port: StaffPort; read: JobRead; noCode: boolean }) {
  const { t, rich, locale } = useI18n();
  const { job, kind } = read;
  const id = String(job["id"]);
  const { list: waiting } = useKept();
  const act = useAct();
  const checks = withKept(read.checks, waiting, id);
  const over = yes(job["ended"]);
  const jumped = useRef(jump.get().jobId === id ? jump.get() : null);
  useEffect(() => jump.set({ jobId: null, itemId: null, finding: false }), []);
  const [finding, setFinding] = useState<string | null>(jumped.current?.finding === true ? jumped.current.itemId : null);
  const [held, setHeld] = useState(false);
  const [ending, setEnding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [refused, setRefused] = useState<unknown>(null);

  // ── what is not OK ──
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const latest = useRef(drafts);
  latest.current = drafts;
  const saves = useRef<Promise<void>>(Promise.resolve());
  const itemOf = (item: string) => checks.find((c) => String(c.item["id"]) === item);
  const draftOf = (item: string): Draft => latest.current[item] ?? { form: newKey(), body: "", urgency: itemOf(item)?.safety === true ? "safety" : null, id: null, kept: false };
  const put = (item: string, patch: Partial<Draft>) => {
    latest.current = { ...latest.current, [item]: { ...draftOf(item), ...patch } };
    setDrafts(latest.current);
  };
  /** One save after the other, so the second finds the row the first one made. */
  const saveFinding = (item: string, needed = false): Promise<void> =>
    (saves.current = saves.current.catch(() => undefined).then(async () => {
      const d = draftOf(item);
      const values = { body: d.body.trim() !== "" ? d.body.trim() : textOfCheck(itemOf(item)!, locale), urgency: d.urgency ?? ("notice" as const) };
      try {
        if (d.id !== null) await changeFinding(port, d.id, values);
        else put(item, { id: String((await addFinding(port, id, values))["id"]) });
        setRefused(null);
      } catch (e) {
        if (needed) throw e;
        if (refusalOf(e) !== null) setRefused(e);
        else if (d.id === null) {
          await press(port, id, { do: "finding", ...values, form: d.form });
          put(item, { kept: true });
        }
      }
    }));
  const photos = usePhotos(async (file, name, to) => {
    if (to === null) await sendPhoto(port, id, file, name, { body: t("workshop.photoBody") });
    else {
      if (draftOf(to).id === null) await saveFinding(to, true);
      await sendPhoto(port, id, file, name, { findingId: draftOf(to).id! });
    }
    changed();
  });

  const answer = (check: Check, result: Result) => {
    const item = String(check.item["id"]);
    const again = check.result === result;
    setHeld(false);
    if (result === "not_ok" && !again) {
      if (latest.current[item] === undefined) put(item, {});
      setFinding(item);
    } else if (finding === item) setFinding(null);
    void press(port, id, { do: "check", itemId: item, when: check.when, result: again ? null : result }).catch((e: unknown) => sayRefused(t, e));
  };
  const buttons = (check: Check, apply = true) => (
    <span className="ws-btns" role="group" aria-label={textOfCheck(check, locale)}>
      <CheckBtn on={check.result === "ok"} disabled={over} onPress={() => answer(check, "ok")}>{t("workshop.ok")}</CheckBtn>
      <CheckBtn on={check.result === "not_ok"} disabled={over} onPress={() => answer(check, "not_ok")}>{t("workshop.notOk")}</CheckBtn>
      {apply ? <CheckBtn on={check.result === "not_applicable"} disabled={over} onPress={() => answer(check, "not_applicable")}>{t("workshop.na")}</CheckBtn> : null}
    </span>
  );
  const row = (check: Check, mine = false) => (
    <div key={String(check.item["id"])} className={mine ? "ws-three ws-mine" : "ws-three"}>
      <div className="row">
        <span className="grow">{textOfCheck(check, locale)}</span>
        {check.safety ? <span className="ws-late"><Icon name="shield-alert" size={17} />{t("job.urgency.safety")}</span> : null}
      </div>
      {buttons(check)}
      {yes(check.item["needs_value"]) && check.row !== null ? <Measured port={port} check={check} disabled={over} /> : null}
      {yes(check.item["needs_photo"]) ? <p className="mut sm" style={{ marginTop: 8 }}>{t("workshop.needsPhoto")}</p> : null}
    </div>
  );

  // ── which of them now ──
  const state = stateOf(job);
  const early = state === "received" || state === "checking";
  const before = checks.filter((c) => c.when === "before");
  const now = early && before.length > 0 ? before : checks;
  const later = early && before.length > 0 ? checks.filter((c) => c.when === "after") : [];
  const after = checks.filter((c) => c.when === "after");
  const pairs = !early && isDevice(kind) && !noCode && before.length > 0 && openChecks(before).length === 0 ? after.map((c) => ({ after: c, before: before.find((b) => b.item["key"] === c.item["key"]) ?? null })) : null;
  // A phone's six stay where they are; a bike's nine fold away as they are done.
  const whole = isDevice(kind);
  const isDone = (c: Check) => c.result === "ok" || c.result === "not_applicable";
  const listed = now.filter((c) => (whole || !isDone(c)) && String(c.item["id"]) !== finding);
  const done = now.filter(isDone);
  const left = openChecks(checks);
  const first = firstOpen(checks);
  const all = left.length === 0 && checks.length > 0 && !checks.some((c) => c.result === "not_ok");
  const canEnd = !over && state === "in_work" && left.length === 0;
  const found = finding === null ? undefined : itemOf(finding);

  const end = (outcome: Outcome) =>
    act.run(outcome, async () => {
      try {
        await makeReady(port, id, outcome);
        setEnding(false);
        tell(rich("workshop.moved", { no: str(job["number"]) ?? "", state: <>{t("job.state.ready")}</> }));
        goStaff("job", id);
      } catch (e) {
        if (refusalOf(e)?.reason !== "may_be_ready") throw e;
        setEnding(false);
        setHeld(true);
      } finally {
        changed();
      }
    });
  const fold =
    !whole && okWords(t, now) !== null ? (
      <button type="button" className="ws-fold" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
        <Icon name="circle-check" size={22} />
        {okWords(t, now)}
        <Icon name={showDone ? "chevron-up" : "chevron-down"} size={22} />
      </button>
    ) : null;
  const doneList = showDone && !whole ? <Card>{done.map((c) => row(c))}</Card> : null;
  const theRest = listed.length > 0 && pairs === null ? (
    <Card title={t("workshop.checksOf", { a: done.length, b: now.length })}>{listed.map((c) => row(c, held && first !== null && c.item["id"] === first.item["id"]))}</Card>
  ) : null;

  return (
    <Page
      className="ws-narrow"
      onBack={() => goStaff("job", id)}
      title={<span className="ws-bar-title"><Tag no={str(job["number"]) ?? ""} /> <span>{titleOf(job)}</span></span>}
      act={over ? undefined : canEnd ? <Btn kind="main" size="big" icon="circle-check" className="ws-foot" onClick={() => { act.clear(); setEnding(true); }}>{t("job.state.ready")}</Btn> : <PhotoButton big className="ws-foot" onPhoto={(file) => photos.add(file, finding)}>{t("workshop.takePhoto")}</PhotoButton>}
    >
      <KeptBar port={port} />
      {act.error !== null && !ending ? <Refused error={act.error} /> : null}
      {held && first !== null ? <Say tone="danger" icon="circle-x" title={t("workshop.notReady")}>{t("workshop.notTicked", { check: textOfCheck(first, locale) })}</Say> : null}
      {noCode && isDevice(kind) ? <Say tone="n" icon="key-round" title={t("workshop.noFullTest")}>{t("workshop.noFullTestSub")}</Say> : null}
      {checks.length === 0 ? <Empty>{t("workshop.noChecks")}</Empty> : null}
      {found !== undefined ? (
        <section className="card pad ws-find" style={{ border: "2px solid var(--accent)" }} aria-label={textOfCheck(found, locale)}>
          <span className="row" style={{ fontSize: 17 }}>
            <span className="grow">{textOfCheck(found, locale)}</span>
            {found.safety ? <span className="ws-late"><Icon name="shield-alert" size={17} />{t("job.urgency.safety")}</span> : null}
          </span>
          <div className="ws-three" style={{ padding: 0, border: 0 }}>{buttons(found)}</div>
          <TextField label={t("workshop.whatFound")} maxLength={1000} value={draftOf(finding!).body} onChange={(e) => put(finding!, { body: e.target.value })} onBlur={() => { if (draftOf(finding!).body.trim() !== "") void saveFinding(finding!); }} />
          <Choose
            value={draftOf(finding!).urgency}
            onPick={(urgency) => { put(finding!, { urgency }); void saveFinding(finding!).then(changed); }}
            list={[{ value: "safety", label: t("job.urgency.safety"), icon: "shield-alert" }, { value: "soon", label: t("job.urgency.soon"), icon: "clock" }, { value: "notice", label: t("job.urgency.notice"), icon: "info" }]}
          />
          <Strip urls={read.findings.filter((x) => String(x["id"]) === draftOf(finding!).id).flatMap((x) => (Array.isArray(x["photos"]) ? (x["photos"] as string[]) : [])).map((p) => port.fileUrl(p)).filter((u) => u !== null)} mine={[]}>
            <PhotoButton onPhoto={(file) => photos.add(file, finding)}>{t("workshop.add")}</PhotoButton>
          </Strip>
          {refused !== null ? <Refused error={refused} /> : draftOf(finding!).id !== null ? <p role="status">{t("workshop.keptFinding")} <span className="mut">{t("workshop.keptFindingSub")}</span></p> : draftOf(finding!).kept ? <p role="status">{t("workshop.notSentYet")}</p> : null}
        </section>
      ) : null}
      {held ? <>{theRest}{fold}{doneList}</> : <>{fold}{doneList}{theRest}</>}
      {pairs !== null ? (
        <Card title={t("workshop.beforeAfter")}>
          <table className="ws-ba">
            <thead><tr><td /><th scope="col">{t("workshop.before")}</th><th scope="col">{t("workshop.after")}</th></tr></thead>
            <tbody>
              {pairs.map((p) => (
                <tr key={String(p.after.item["id"])}>
                  <th scope="row">{textOfCheck(p.after, locale)}</th>
                  <td><Said result={p.before?.result ?? null} /></td>
                  <td>{buttons(p.after, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
      {later.length > 0 ? (
        <>
          <button type="button" className="ws-fold" style={{ color: "var(--fg)" }} aria-expanded={showLater} onClick={() => setShowLater(!showLater)}>
            <Icon name="clipboard-check" size={22} />
            {t("workshop.afterWork", { n: later.length })}
            <Icon name={showLater ? "chevron-up" : "chevron-down"} size={22} />
          </button>
          {showLater ? <Card>{later.map((c) => row(c))}</Card> : null}
        </>
      ) : null}
      {all && read.photos.length === 0 && photos.list.length === 0 ? null : (
        <Card title={t("workshop.photos")}>
          <div className="col">
            {isDevice(kind) ? <NeverScreen /> : null}
            <PhotosSent list={photos.list} />
            {read.photos.length + photos.list.length > 0 ? <Strip urls={read.photos.map((p) => port.fileUrl(p)).filter((u) => u !== null)} mine={photos.list} /> : <p className="mut">{t("workshop.noPhotos")}</p>}
            {canEnd ? <PhotoButton onPhoto={(file) => photos.add(file)}>{t("workshop.takePhoto")}</PhotoButton> : null}
          </div>
        </Card>
      )}
      {ending ? (
        <OutcomeSheet
          job={job}
          busy={act.busy}
          error={act.error}
          warn={checks.some((c) => c.safety && c.result === "not_ok") ? <Say tone="danger" icon="shield-alert" title={t("workshop.safetyNotOk", { check: textOfCheck(checks.find((c) => c.safety && c.result === "not_ok")!, locale) })} /> : null}
          onPick={(o) => void end(o)}
          onClose={() => setEnding(false)}
        />
      ) : null}
    </Page>
  );
}
function Said({ result }: { result: Result | null }) {
  const { t } = useI18n();
  if (result === null) return <span className="mut">–</span>;
  return (
    <span className="ws-said" style={{ color: result === "ok" ? "var(--pos)" : result === "not_ok" ? "var(--danger)" : "var(--fg-muted)" }}>
      <Icon name={result === "ok" ? "check" : result === "not_ok" ? "x" : "minus"} size={17} />
      {t(result === "ok" ? "workshop.ok" : result === "not_ok" ? "workshop.notOk" : "workshop.naShort")}
    </span>
  );
}
/** What was measured: saved when the field is left. */
function Measured({ port, check, disabled }: { port: StaffPort; check: Check; disabled: boolean }) {
  const { t } = useI18n();
  const had = str(check.row?.["value"]) ?? "";
  const [value, put] = useState(had);
  return <TextField label={t("workshop.measured")} maxLength={60} disabled={disabled} value={value} onChange={(e) => put(e.target.value)} onBlur={() => { if (value.trim() !== had) void setValue(port, check.row!, value).then(changed, (e: unknown) => sayRefused(t, e)); }} />;
}
