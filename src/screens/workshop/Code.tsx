/**
 * An unlock code, shown for a minute to whoever may see one, after their name was written down. It lives in this page's
 * memory for that minute alone: no store, no address, no log, and it goes the moment the page is left or hidden.
 */
import { useEffect, useRef, useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Faces, Tag } from "../../components/job.tsx";
import { Loading, NotRead, Refused } from "../../components/States.tsx";
import { Btn, Card, Empty, Initials, Rows, Say } from "../../components/ui.tsx";
import { idOf, str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { codeOf, showCode, type KeptCode } from "../../staff/ports/workshop.ts";
import { changed, goStaff, staff, useStaff } from "../../staff/state.ts";
import { byName, Since, titleOf } from "./parts.tsx";
import { jobIdOf, useAct, useNow, useRead } from "./use.ts";

export const SECONDS = 60;

export default function Code({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const { value, error, reload } = useRead(async () => {
    const id = await jobIdOf(port, rest);
    const job = id === null ? null : await port.row("jobs", id);
    return { job, code: job === null ? null : await codeOf(port, job, locale), team: await port.rows("staff") };
  }, [port, rest, locale]);
  if (value?.job == null || value.code === null)
    return (
      <Page title={t("workshop.code.title")} className="ws-narrow" onBack={() => goStaff("myjobs")}>
        {value !== null ? <Empty>{t("workshop.noJob")}</Empty> : error !== null ? <NotRead error={error} onRetry={reload} /> : <Loading />}
      </Page>
    );
  return <TheCode port={port} job={value.job} code={value.code} team={value.team} />;
}

function TheCode({ port, job, code, team }: { port: StaffPort; job: Row; code: KeptCode; team: Row[] }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const me = port.me();
  const now = useNow(port, 1000);
  const act = useAct();
  const person = useStaff((s) => s.person);
  const [shown, setShown] = useState<{ code: string; at: string; by: string } | null>(null);
  const [hidden, setHidden] = useState<{ at: string; by: string } | null>(null);
  const mine = idOf(team.find((p) => idOf(p["user_id"]) === me.id)?.["id"]);
  const who = team.find((p) => idOf(p["id"]) === (person ?? mine)) ?? null;
  const faces = [...team].sort((a, b) => Number(idOf(b["id"]) === mine) - Number(idOf(a["id"]) === mine));

  const gone = useRef<() => void>(() => undefined);
  gone.current = () => {
    if (shown !== null) setHidden({ at: shown.at, by: shown.by });
    setShown(null);
  };
  useEffect(() => {
    if (shown === null) return;
    const hide = () => gone.current();
    const away = () => document.visibilityState === "hidden" && hide();
    const timer = setTimeout(hide, SECONDS * 1000);
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", hide);
    };
  }, [shown]);

  const show = () =>
    act.run("show", async () => {
      const by = str(who?.["name"]) ?? me.name;
      const got = await showCode(port, job, by);
      setHidden(null);
      if (got !== null) setShown({ ...got, by });
      changed();
    });
  const allowed = me.codes || me.role === "owner";
  const second = me.secondFactorNeeded;
  const foot =
    code.state !== "kept" ? undefined
    : shown !== null ? <Btn size="big" icon="eye-off" className="ws-foot" onClick={() => gone.current()}>{t("workshop.hideCode")}</Btn>
    : !allowed ? undefined
    : second ? <Btn kind="main" size="big" icon="shield-check" className="ws-foot" onClick={() => (window.top ?? window).location.assign("/account/security")}>{t("workshop.setUp")}</Btn>
    : <Btn kind="main" size="big" icon="eye" className="ws-foot" busy={act.busy !== null} disabled={who === null} onClick={() => void show()}>{t("workshop.showFor", { n: SECONDS })}</Btn>;
  return (
    <Page className="ws-narrow" onBack={() => goStaff("job", String(job["id"]))} title={<span className="ws-bar-title"><Tag no={str(job["number"]) ?? ""} /> <span>{titleOf(job)}</span></span>} act={foot}>
      {hidden !== null ? <Say tone="n" icon="eye-off" title={t("workshop.hiddenAgain")}>{rich("workshop.seenBy", { by: <>{byName(hidden.by)}</>, at: f.time(hidden.at) })}</Say> : null}
      {act.error !== null ? <Refused error={act.error} /> : null}
      <Card title={t("workshop.code")}>
        {code.state === "notKept" ? (
          <><p className="h3">{t("workshop.codeNotKept")}</p><p className="mut" style={{ marginTop: 8 }}>{t("workshop.codeNotKeptSub")}</p></>
        ) : code.state === "none" ? (
          <><p className="h3">{t("workshop.noCode")}</p><p className="mut" style={{ marginTop: 8 }}>{t("workshop.noCodeSub")}</p></>
        ) : code.state === "deleted" ? (
          <><p className="h3">{t("workshop.codeDeletedAt", { day: f.day(code.deletedAt!) })}</p><p className="mut" style={{ marginTop: 8 }}>{t("workshop.codeDeletedSub")}</p></>
        ) : shown !== null ? (
          <div className="col">
            <p style={{ fontSize: 17 }}>{rich("workshop.codeFor", { reason: <b>{code.reason}</b> })}</p>
            <bdi dir="ltr" className="ws-code">{shown.code}</bdi>
            <p>{rich("workshop.hiddenAt", { time: f.time(new Date(Date.parse(shown.at) + SECONDS * 1000).toISOString()) })} <span className="mut">({t("workshop.secondsLeft", { n: Math.max(0, SECONDS - Math.floor((now - Date.parse(shown.at)) / 1000)) })})</span></p>
            <p className="mut">{rich("workshop.seenBy", { by: <>{byName(shown.by)}</>, at: f.time(shown.at) })}</p>
          </div>
        ) : (
          <div className="col">
            <p style={{ fontSize: 17 }}>{rich("workshop.codeFor", { reason: <b>{code.reason}</b> })}</p>
            <p>{t("workshop.everyLook")}</p>
            {!allowed ? <Say tone="danger" icon="circle-x" title={t("workshop.codeNotYou")}>{t("workshop.codeAsk")}</Say> : second ? <Say tone="warn" icon="shield-check" title={t("workshop.secondFirst")}>{t("workshop.secondFirstSub")}</Say> : <Faces team={faces} value={idOf(who?.["id"])} onPick={(id) => staff.set({ person: id })} />}
          </div>
        )}
      </Card>
      {(me.role === "manager" || me.role === "owner") && code.looks !== undefined && code.looks.length > 0 ? (
        <Card title={t("workshop.whoLooked")} sub={t("workshop.managersOnly")}>
          <Rows>
            {code.looks.map((l, i) => (
              <span key={i} className="row"><Initials name={l.name} size={34} /><span className="grow">{l.name}</span><span className="mut"><Since at={l.at} now={now} /></span></span>
            ))}
          </Rows>
        </Card>
      ) : null}
      <span className="vh" aria-live="polite">{hidden !== null ? t("workshop.hiddenAgain") : ""}</span>
    </Page>
  );
}
