/** What a technician sees first, on a phone with a glove: the job in hand and its clock, what is next, and what nobody has. */
import { useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { hrefOf } from "../../app/address.ts";
import { StateChip, Tag } from "../../components/job.tsx";
import { Loading, NotRead, Refused } from "../../components/States.tsx";
import { Btn, Card, Chip, Empty, Go, Icon, Rows, Say } from "../../components/ui.tsx";
import { idOf, num, str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { Page } from "../../staff/Frame.tsx";
import { forgotten, isLate, measures, readMine, stateOf, stopClock, takeJob, workedMinutes } from "../../staff/ports/workshop.ts";
import { changed, goStaff, useStaff } from "../../staff/state.ts";
import { clockNow, press, useKept, useSending } from "./kept.ts";
import { customerOf, firstName, KeptBar, OwnBtn, planned, Promised, ScanSheet, Since, Timer, titleOf, WhenStopped } from "./parts.tsx";
import { useAct, useAgain, useNow, useRead } from "./use.ts";

const [NEXT, FREE] = [3, 2];

export default function MyJobs({ port }: ScreenProps) {
  const { t, rich } = useI18n();
  const shop = useStaff((s) => s.shop);
  const { value, error, reload } = useRead(() => readMine(port), [port]);
  const { list: waiting } = useKept();
  const now = useNow(port);
  const act = useAct();
  useSending(port);
  useAgain(reload);
  const [scanning, setScanning] = useState(false);
  const [all, setAll] = useState({ next: false, free: false });
  const [late, setLate] = useState<string | null>(null);
  /** A clock of yesterday its owner says is right. */
  const [stillAtIt, setStillAtIt] = useState<string | null>(null);

  const foot = <Btn size="big" icon="scan-barcode" wide className="ws-foot" onClick={() => setScanning(true)}>{t("workshop.scan")}</Btn>;
  const page = (body: ReactNode) => (
    <Page title={t("workshop.myjobs.title")} className="ws-narrow" act={foot}>
      <KeptBar port={port} />
      {body}
      {scanning ? <ScanSheet port={port} onClose={() => setScanning(false)} /> : null}
    </Page>
  );
  if (value === null) return page(error !== null ? <NotRead error={error} onRetry={reload} /> : <Loading />);

  const { me, clock, kinds, team, hours, running, back } = value;
  const measured = (job: Row) => measures(shop, kinds.get(String(job["kind_id"])));
  const staffId = idOf(me?.["id"]);
  // The clock as it is after what was pressed without a connection.
  const read = clock === null ? null : { timeId: String(clock.row["id"]), jobId: String(clock.row["job_id"]), startedAt: String(clock.row["started_at"]) };
  const on = clockNow(read, waiting);
  const known = [clock?.job ?? null, value.now, ...value.next, ...value.free, back?.job ?? null].filter((j) => j !== null);
  const inHand = on !== null ? (known.find((j) => idOf(j["id"]) === on.jobId) ?? null) : read !== null ? null : value.now;
  const same = on !== null && on.jobId === read?.jobId;
  const minutes = on === null ? 0 : same ? workedMinutes(value.times, now) : (num(inHand?.["minutes_done"]) ?? 0) + workedMinutes([{ started_at: on.startedAt, stopped_at: null }], now);
  const old = clock !== null && same && forgotten(clock.row, now, port.zone()) && stillAtIt !== idOf(clock.row["id"]) ? clock : null;
  const next = [...(on === null && clock?.job != null ? [clock.job] : []), ...value.next].filter((j) => idOf(j["id"]) !== idOf(inHand?.["id"]));

  const open = (job: Row) => goStaff("job", String(job["id"]));
  const start = (job: Row) =>
    act.run(`start ${String(job["id"])}`, async () => {
      setLate(null);
      await press(port, String(job["id"]), { do: "start", clock: measured(job), staffId });
    });
  const stop = (at?: string) =>
    act.run("stop", async () => {
      if (on === null) return;
      if (at === undefined) await press(port, on.jobId, { do: "stop", timeId: on.timeId });
      else await stopClock(port, on.timeId!, at).then(changed);
    });
  const take = (job: Row) =>
    act.run(`take ${String(job["id"])}`, async () => {
      const who = await takeJob(port, String(job["id"]), staffId!);
      setLate(who === null ? null : t("workshop.takenBy", { name: who, no: str(job["number"]) ?? "" }));
      changed();
    });

  const line = (job: Row, button: ReactNode, others: Row[] = []) => (
    <div className="ws-item">
      <div className="grow">
        <span className="row wrap" style={{ gap: 10 }}>
          <Tag no={str(job["number"]) ?? ""} />
          {idOf(job["comeback_of"]) !== null ? <Chip icon="rotate-ccw">{t("workshop.mark.comeback")}</Chip> : null}
        </span>
        <h3>
          <Go className="ws-link" href={hrefOf("job", String(job["id"]))} onGo={() => open(job)}>{titleOf(job)}</Go>
        </h3>
        {others.length > 0 ? (
          <span className="ws-late" style={{ color: "var(--warn)" }}>
            <Icon name="timer" size={17} />
            <span>{rich("workshop.worksOnIt", { name: <>{others.map((o) => firstName(team.find((p) => idOf(p["user_id"]) === idOf(o["user_id"])))).filter((n) => n !== "").join(", ") || t("workshop.somebody")}</>, since: <Since at={String(others[0]!["started_at"])} now={now} /> })}</span>
          </span>
        ) : isLate(job, now) ? (
          <span className="ws-late">
            <Icon name="clock-alert" size={17} />
            <span><Promised at={job["promised_at"]} now={now} late /></span>
          </span>
        ) : (
          <span className="mut"><Promised at={job["promised_at"]} now={now} /></span>
        )}
      </div>
      {button}
    </div>
  );
  const startButton = (job: Row) => {
    const others = (running.get(String(job["id"])) ?? []).filter((r) => idOf(r["user_id"]) !== port.me().id);
    const key = `start ${String(job["id"])}`;
    if (old !== null) return line(job, <Btn size="glove" onClick={() => open(job)}>{t("workshop.open")}</Btn>, others);
    if (!measured(job) && stateOf(job) !== "to_do") return line(job, <Btn size="glove" icon="play" onClick={() => open(job)}>{t("workshop.goOn")}</Btn>, others);
    if (others.length > 0) return line(job, <OwnBtn own="users" size="glove" busy={act.busy === key} onClick={() => void start(job)}>{t("workshop.joinIn")}</OwnBtn>, others);
    return line(job, <Btn size="glove" icon="play" busy={act.busy === key} onClick={() => void start(job)}>{t(stateOf(job) === "to_do" ? "workshop.start" : "workshop.goOn")}</Btn>);
  };
  const free = value.free.filter((j) => idOf(j["id"]) !== idOf(inHand?.["id"]));
  const none = inHand === null && next.length === 0 && back === null;

  return page(
    <>
      {late !== null ? <Say tone="danger" icon="circle-x" title={late} /> : null}
      {act.error !== null ? <Refused error={act.error} /> : null}
      {back !== null && idOf(back.job["id"]) !== idOf(inHand?.["id"]) ? (
        <Say tone="pos" icon="package-check" title={back.part === null ? t("workshop.allHere") : t("workshop.partHere", { part: back.part })}>
          <br />
          {rich("workshop.canGoOn", { no: str(back.job["number"]) ?? "", title: <>{titleOf(back.job)}</> })}
          <br />
          <Btn size="glove" icon="play" style={{ marginTop: 8 }} busy={act.busy === `start ${String(back.job["id"])}`} onClick={() => void start(back.job)}>
            {t("workshop.startNo", { no: str(back.job["number"]) ?? "" })}
          </Btn>
        </Say>
      ) : null}
      {old !== null ? (
        <WhenStopped time={old.row} no={str(old.job?.["number"]) ?? ""} hours={hours} now={now} busy={act.busy !== null} onStop={(at) => void stop(at)} onGoOn={() => setStillAtIt(idOf(old.row["id"]))} />
      ) : inHand !== null ? (
        <section className="card pad ws-now" aria-label={t("workshop.inHand")}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <Tag no={str(inHand["number"]) ?? ""} big />
            <StateChip state={on !== null && !same ? "in_work" : stateOf(inHand)} />
          </div>
          <h2>
            <Go className="ws-link" href={hrefOf("job", String(inHand["id"]))} onGo={() => open(inHand)}>{titleOf(inHand)}</Go>
          </h2>
          <p style={{ fontSize: 16 }}>
            {customerOf(inHand)} · {isLate(inHand, now) ? <span className="ws-late"><Promised at={inHand["promised_at"]} now={now} late /></span> : <Promised at={inHand["promised_at"]} now={now} />}
          </p>
          {on !== null ? (
            <>
              <Timer minutes={minutes} planned={planned(inHand)} />
              <OwnBtn own="square" kind="main" size="big" wide busy={act.busy === "stop"} onClick={() => void stop()}>{t("workshop.stop")}</OwnBtn>
            </>
          ) : (
            <Btn kind="main" size="big" wide className="ws-open" onClick={() => open(inHand)}>{t("workshop.openJobCard")}</Btn>
          )}
        </section>
      ) : on !== null ? (
        <section className="card pad ws-now">
          <Timer minutes={minutes} planned={0} />
          <OwnBtn own="square" kind="main" size="big" wide busy={act.busy === "stop"} onClick={() => void stop()}>{t("workshop.stop")}</OwnBtn>
        </section>
      ) : null}
      {none ? (
        <Card>
          <h3>{t("workshop.allDone")}</h3>
          <p className="mut" style={{ marginTop: 12 }}>{free.length === 0 ? t("workshop.noneFree") : t(free.length === 1 ? "workshop.oneFree" : "workshop.nFree", { n: free.length })}</p>
        </Card>
      ) : null}
      {next.length > 0 ? (
        <Card title={t("workshop.next")} right={next.length > NEXT && !all.next ? <button type="button" className="ws-text" onClick={() => setAll({ ...all, next: true })}>{t("workshop.allN", { n: next.length })}</button> : undefined}>
          <Rows>{(all.next ? next : next.slice(0, NEXT)).map(startButton)}</Rows>
        </Card>
      ) : null}
      {free.length > 0 && staffId !== null ? (
        <Card title={t("workshop.notMine")} right={free.length > (none ? NEXT : FREE) && !all.free ? <button type="button" className="ws-text" onClick={() => setAll({ ...all, free: true })}>{t("workshop.allN", { n: free.length })}</button> : undefined}>
          <Rows>
            {(all.free ? free : free.slice(0, none ? NEXT : FREE)).map((job) =>
              line(job, <OwnBtn own="hand" size="glove" busy={act.busy === `take ${String(job["id"])}`} aria-label={t("workshop.takeNo", { no: str(job["number"]) ?? "" })} onClick={() => void take(job)}>{t("workshop.take")}</OwnBtn>),
            )}
          </Rows>
        </Card>
      ) : null}
      {staffId === null ? <Empty>{t("workshop.notInTeam")}</Empty> : null}
    </>,
  );
}
