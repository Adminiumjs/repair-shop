/** What a week, a month or a quarter came to. Each figure says what it counts, and is left out where it would mislead. */
import { useMemo, useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Money } from "../../components/job.tsx";
import { NotRead } from "../../components/States.tsx";
import { Btn, Card, Empty, Icon, IconBtn, Mono, Say, Segments, Table } from "../../components/ui.tsx";
import { str, wordsIn } from "../../data/rows.ts";
import { monthText } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { cents, today } from "../../staff/ports/counter.ts";
import { ENOUGH, owedOnShelf, periodOf, readFigures, stepOf, type Figures as Counted, type Period } from "../../staff/ports/money.ts";
import { useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import "./money.css";

const SPANS = ["week", "month", "quarter"] as const;
export default function Figures({ port }: ScreenProps) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const { shop, version } = useStaff((s) => s);
  const day = today(port);
  const [period, go] = useState<Period>(() => periodOf("month", day));
  const before = useMemo(() => stepOf(period, -1), [period]);
  const now = period.from <= day && period.to >= day;
  const ahead = period.from > day;
  const read = useAsync(async () => {
    const [here, last, owed] = await Promise.all([readFigures(port, shop, period), readFigures(port, shop, before), now ? owedOnShelf(port, shop) : null]);
    return { of: period, here, last, owed };
  }, [port, shop, period, before, now, version]);
  const nameOf = (p: Period): string => (p.span === "month" ? monthText(locale, p.from) : p.span === "quarter" ? t("money.fig.quarterOf", { q: Math.floor(Number(p.from.slice(5, 7)) / 3) + 1, y: p.from.slice(0, 4) }) : `${f.date(p.from)} – ${f.dayYear(p.to)}`);
  const head = (
    <div className="row wrap mo-when">
      <Segments label={t("money.fig.span")} list={SPANS.map((s) => ({ value: s, label: t(`money.fig.${s}`) }))} value={period.span} onPick={(s) => go(periodOf(s, now ? day : period.from))} />
      <div className="row mo-step2">
        <IconBtn icon="chevron-left" label={t("money.fig.before")} onClick={() => go(before)} />
        <b aria-live="polite">{nameOf(period)}</b>
        <IconBtn icon="chevron-right" label={t("money.fig.after")} disabled={now || ahead} onClick={() => go(stepOf(period, 1))} />
      </div>
    </div>
  );
  const page = (inner: ReactNode) => <Page className="mo-page" title={t("money.figures.title")} actions={head}>{inner}</Page>;
  if (read.status === "error") return page(<NotRead error={read.error} onRetry={read.reload} />);
  if (read.status === "loading" || read.value.of !== period) return page(<><Say tone="n" icon="loader-circle">{t("money.fig.loading")}</Say><div className="mo-tiles" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <div key={i} className="card pad mo-tile"><span className="sk" style={{ height: 16, width: "50%" }} /><span className="sk" style={{ height: 38, width: "60%" }} /><span className="sk" style={{ height: 16, width: "80%" }} /></div>)}</div></>);
  const { here, last, owed } = read.value;
  if (here.finished + here.cameIn + here.wentOut === 0 && cents(here.billed) === 0) {
    const first = periodOf(period.span, day);
    return page(<Card><Empty act={<Btn icon="undo-2" onClick={() => go(last.finished > 0 ? before : first)}>{t("money.fig.goBack", { p: nameOf(last.finished > 0 ? before : first) })}</Btn>}>{t(now || ahead ? "money.fig.nothingYet" : "money.fig.nothing")}</Empty></Card>);
  }
  return page(<Counts here={here} last={last} owed={owed} now={now} lastName={before.span === "month" ? monthText(locale, before.from).replace(/\s*\d{4}\D*$/, "") : t(`money.fig.last.${before.span}`)} until={day} />);
}

function Counts({ here, last, owed, now, lastName, until }: { here: Counted; last: Counted; owed: number | null; now: boolean; lastName: string; until: string }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const one = new Intl.NumberFormat(locale.startsWith("ar") ? "ar-u-nu-latn" : locale, { maximumFractionDigits: 1 });
  const share = new Intl.NumberFormat(locale.startsWith("ar") ? "ar-u-nu-latn" : locale, { style: "percent", maximumFractionDigits: 0 });
  const few = here.finished < ENOUGH;
  const weak = last.finished < ENOUGH;
  /** What it was before, underneath; a period with too few jobs is no measure for another. */
  const was = (v: ReactNode | null) => <span className="mut mo-was">{weak ? t("money.fig.noMeasure", { m: lastName }) : v === null ? t("money.fig.wasNone", { m: lastName }) : <>{lastName}: {v}</>}</span>;
  const tooFew = <span className="mo-few">{t("money.fig.few", { n: ENOUGH })}</span>;
  const days = (n: number) => t(one.format(n) === "1" ? "money.fig.day1" : "money.fig.days", { n: one.format(n) });
  const tile = (title: string, value: ReactNode, sub: ReactNode, foot: ReactNode) => (
    <section className="card pad mo-tile"><h2>{title}</h2>{value}{sub === null ? null : <span className="sm mut">{sub}</span>}{foot}</section>
  );
  const seg = here.time === null ? [] : ([["customer", here.time.customer, last.time?.customer], ["parts", here.time.parts, last.time?.parts], ["bench", here.time.bench, last.time?.bench]] as const);
  const sum = seg.reduce((n, [, v]) => n + v, 0);
  const pct = (a: Counted["approved"]) => (a === null || a.of <= 0 ? null : share.format(a.got / a.of));
  return (
    <>
      {now ? <Say tone="n" icon="calendar-days">{t("money.fig.soFar", { d: f.day(until) })}</Say> : null}
      {few ? <Say tone="info" icon="info" title={t(here.finished === 1 ? "money.fig.early1" : "money.fig.early", { n: here.finished })}>{t("money.fig.earlySub", { n: ENOUGH })}</Say> : null}
      <div className="mo-tiles">
        {tile(t("money.fig.inOut"), <span className="mo-fig"><b>{here.cameIn}</b> {t("money.fig.in")} <b>{here.wentOut}</b> {t("money.fig.out")}</span>, t("money.fig.inOutSub"), was(`${String(last.cameIn)} / ${String(last.wentOut)}`))}
        {tile(t("money.fig.untilReady"), here.days === null ? tooFew : <span className="mo-fig"><b>{one.format(here.days)}</b></span>, t("money.fig.middle"), was(last.days === null ? null : one.format(last.days)))}
        {tile(t("money.fig.late"), here.late === null ? tooFew : <span className="mo-fig"><b>{here.late.n}</b> {t("money.fig.ofJobs", { n: here.late.of })}</span>, t("money.fig.lateSub"), was(last.late === null ? null : t("money.fig.of", { a: last.late.n, b: last.late.of })))}
        {tile(t("money.fig.approved"), here.approved === null ? <span className="mo-few">{t("money.fig.noAnswers")}</span> : <span className="mo-fig"><b>{pct(here.approved)}</b></span>, here.approved === null ? null : rich("money.fig.of", { a: f.money(here.approved.got), b: f.money(here.approved.of) }), was(pct(last.approved)))}
        {tile(t("money.fig.time"), here.time === null ? tooFew : (
          <>
            <span className="mo-segs" aria-hidden="true">{seg.map(([k, v]) => (v <= 0 ? null : <span key={k} className={k} style={{ width: `${String((v / (sum || 1)) * 100)}%` }} />))}</span>
            <ul className="mo-segl">{seg.map(([k, v, b]) => <li key={k} className="row"><span aria-hidden="true" className={`mo-dotc ${k}`} /><span className="grow">{t(`money.fig.time.${k}`)}</span><b>{days(v)}</b>{b === undefined || weak ? null : <span className="mut mo-prev">{one.format(b)}</span>}</li>)}</ul>
          </>
        ), t("money.fig.timeSub"), here.time === null || weak || last.time === null ? null : <span className="mut mo-was">{t("money.fig.right", { m: lastName })}</span>)}
        {tile(t("money.fig.comebacks"), <span className="mo-fig"><b>{here.comebacks}</b></span>, t("money.fig.comebacksSub"), was(String(last.comebacks)))}
        {tile(t("money.fig.billed"), <span className="mo-fig money"><b>{f.money(here.billed)}</b></span>, <>{t("money.fig.paid")} <b className="mo-fg"><Mono>{f.money(here.paid)}</Mono></b><br />{t("money.fig.open")} <Mono>{f.money(here.open)}</Mono><br />{here.toGive > 0 ? <>{t("money.ready.goesBack")}: <Mono>{f.money(here.toGive)}</Mono><br /></> : null}{t("money.fig.billedSub")}</>, was(f.money(last.billed)))}
        {tile(t("money.fig.shelf"), <span className="mo-fig"><b>{here.shelf}</b> {t("money.fig.notCollected")}</span>, owed === null ? t("money.fig.shelfSub") : <>{t("money.left.owed")}: <b className="mo-fg"><Mono>{f.money(owed)}</Mono></b><br />{t("money.fig.shelfNow")}</>, <span className="mut mo-was">{lastName}: {last.shelf}</span>)}
      </div>
      <div className="mo-cols even">
        <div className="col">
          <Card title={t("money.fig.byKind")}>
            <div className="mo-scroll" tabIndex={0} role="group" aria-label={t("money.fig.byKind")}><Table label={t("money.fig.byKind")} heads={[{ label: t("money.fig.kind") }, { label: t("money.fig.in1"), end: true }, { label: t("money.fig.out1"), end: true }, { label: t("money.fig.daysHead"), end: true }, { label: t("money.fig.late"), end: true }, { label: t("money.fig.billedHead"), end: true }]} rows={[...here.kinds.map((k) => ({ key: String(k.kind["id"]), cells: [<b key="n">{wordsIn(k.kind["name"], locale)}</b>, k.cameIn, k.wentOut, k.days === null ? "–" : one.format(k.days), k.late === null ? "–" : k.late.n, <Money key="m" of={k.billed} />] })), ...(cents(here.restBilled) === 0 ? [] : [{ key: "rest", cells: [t("money.fig.rest"), "", "", "", "", <Money key="m" of={here.restBilled} />] }])]} /></div>
            {here.kinds.some((k) => k.days === null) ? <p className="sm mut mo-gap">{t("money.fig.dash", { n: ENOUGH })}</p> : null}
          </Card>
          <Card title={t("money.fig.byPerson")}>
            {here.people === null ? <div className="row mo-off"><Icon name="users" size={24} /><p><b>{t("money.fig.off")}</b> {t("money.fig.offSub")}</p></div> : here.people.length === 0 ? <p className="mut">{t("money.fig.noPeople")}</p> : (
              <><Table label={t("money.fig.byPerson")} heads={[{ label: t("money.fig.person") }, { label: t("money.fig.jobs"), end: true }, { label: t("money.fig.comebacks"), end: true }]} rows={here.people.map((p) => ({ key: String(p.person["id"]), cells: [<bdi key="n">{str(p.person["name"])}</bdi>, p.jobs, p.comebacks === 0 ? "–" : p.comebacks] }))} /><p className="sm mut mo-gap">{t("money.fig.personSub")}</p></>
            )}
          </Card>
        </div>
        <Card title={t("money.fig.byPackage")}>
          {here.packages.length === 0 ? <p className="mut">{t("money.fig.noPackages")}</p> : <><p className="sm mut mo-sub">{t("money.fig.packageSub")}</p><div className="mo-scroll" tabIndex={0} role="group" aria-label={t("money.fig.byKind")}><Table label={t("money.fig.byPackage")} heads={[{ label: t("money.fig.package") }, { label: t("money.fig.jobs"), end: true }, { label: t("money.fig.comebacks"), end: true }, { label: t("money.fig.billedHead"), end: true }]} rows={here.packages.map((p) => ({ key: String(p.pack["id"]), cells: [wordsIn(p.pack["name"], locale), p.jobs, p.comebacks === 0 ? "–" : p.comebacks, <Money key="m" of={p.billed} />] }))} /></div></>}
        </Card>
      </div>
    </>
  );
}
