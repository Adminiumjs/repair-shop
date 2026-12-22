/** How full the next ten days are, and who asked for a day. */
import { useState, type CSSProperties } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Failed, useEvery } from "../../components/saving.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Choose, classes, Empty, Icon, Mono, Say, TextField } from "../../components/ui.tsx";
import { iconOf } from "../../components/icons.ts";
import { str, wordsIn, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf, type StaffPort } from "../../staff/port.ts";
import { bookSlot, declineSlot, readLoad, roomOn, slotDay, type Load as Loaded, type LoadDay, type LoadKind } from "../../staff/ports/money.ts";
import { changed, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { useKept, useSavingHere, wordsFor } from "./parts.tsx";

export default function Load({ port }: ScreenProps) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const { shop, version } = useStaff((s) => s);
  const read = useKept(useAsync(() => readLoad(port, shop), [port, shop, version]));
  useEvery(60_000, read.reload);
  const title = t("money.load.title");
  if (read.status === "error") return <Page title={title}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={title}><Loading /></Page>;
  const load = read.value;
  const kinds = load.days[0]!.kinds;
  const over = load.days.flatMap((d) => d.kinds.filter((k) => full(k) === "over").map((k) => ({ d, k })));
  const unknown = kinds.filter((k) => k.usual === null).map((k) => wordsIn(k.kind["name"], locale));
  return (
    <Page className="mo-page" title={title} sub={t("money.load.sub")}>
      {over.map(({ d, k }) => <Say key={`${d.day}${String(k.kind["id"])}`} tone="warn" icon="triangle-alert" title={rich("money.load.over", { d: <>{f.day(d.day)}</>, k: <bdi>{wordsIn(k.kind["name"], locale)}</bdi>, a: hours(k.minutes, locale), b: hours(k.usual ?? 0, locale) })}>{t("money.load.overSub")}</Say>).slice(0, 2)}
      <div className="mo-cols load">
        <Card className="mo-main">
          <div className="mo-loadbox" style={{ "--kinds": kinds.length } as CSSProperties}>
            <table className="mo-load">
              <caption className="vh">{t("money.load.caption")}</caption>
              <thead><tr><th scope="col">{t("money.load.day")}</th>{kinds.map((k) => <th key={String(k.kind["id"])} scope="col">{wordsIn(k.kind["name"], locale)}</th>)}<th scope="col" className="end">{t("money.load.slots")}</th></tr></thead>
              <tbody>{load.days.map((d, i) => <Day key={d.day} d={d} first={i === 0} slots={load.slots} late={load.late} />)}</tbody>
            </table>
          </div>
          <p className="sm mut mo-gap">{t("money.load.how")} {unknown.length > 0 ? t("money.load.unknown", { k: unknown.join(", ") }) : null} {load.undated > 0 ? t(load.undated === 1 ? "money.load.undated1" : "money.load.undated", { n: load.undated }) : null}</p>
        </Card>
        <div className="col mo-side">
          <Card title={t("money.load.asked")} right={load.asked.length === 0 ? undefined : <span>{load.asked.length}</span>}>
            {load.asked.length === 0 ? <Empty>{t("money.load.none")}</Empty> : <ul>{load.asked.map((r) => <Request key={String(r["id"])} port={port} load={load} drop={r} />)}</ul>}
          </Card>
          {load.stranded.length === 0 ? null : <Card title={t("money.load.stranded")}><p className="sub">{t("money.load.strandedSub")}</p><ul>{load.stranded.map((r) => <Request key={String(r["id"])} port={port} load={load} drop={r} booked />)}</ul></Card>}
        </div>
      </div>
    </Page>
  );
}

const hours = (minutes: number, locale: string): string => new Intl.NumberFormat(locale.startsWith("ar") ? "ar-u-nu-latn" : locale, { maximumFractionDigits: 1 }).format(Math.round(minutes / 6) / 10);
/** Said only against what this shop is used to; nothing to go by, nothing said. */
const full = ({ minutes, usual }: LoadKind): "over" | "near" | "fits" => (usual === null || usual <= 0 ? "fits" : minutes > usual * 1.1 ? "over" : minutes >= usual * 0.9 ? "near" : "fits");

function Day({ d, first, slots, late }: { d: LoadDay; first: boolean; slots: number; late: number }) {
  const { t } = useI18n();
  const f = useFormat();
  const head = <th scope="row"><b>{f.day(d.day)}</b>{first ? <span className="sm mut mo-under">{t("common.today")}{late > 0 ? <>, {t(late === 1 ? "money.load.late1" : "money.load.late", { n: late })}</> : null}</span> : null}</th>;
  if (d.open === null) {
    const work = d.kinds.reduce((n, k) => n + k.jobs, 0);
    return (
      <tr>
        {head}
        <td colSpan={d.kinds.length + 1} className="mut">
          {d.closedFor === null ? t("money.load.closed") : <b className="mo-fg">{t("money.load.closedFor", { x: d.closedFor })}</b>} {d.booked.length === 0 ? null : t(d.booked.length === 1 ? "money.load.need1" : "money.load.need", { n: d.booked.length })} {work === 0 ? null : t(work === 1 ? "money.load.promised1" : "money.load.promised", { n: work })}
        </td>
      </tr>
    );
  }
  return (
    <tr>
      {head}
      {d.kinds.map((k) => <td key={String(k.kind["id"])}><Bar k={k} /></td>)}
      <td className={classes("end", slots > 0 && d.booked.length >= slots && "mo-bad")}>{t("money.load.of", { a: d.booked.length, b: slots })}</td>
    </tr>
  );
}
function Bar({ k }: { k: LoadKind }) {
  const { t, locale } = useI18n();
  const how = full(k);
  const known = k.usual !== null && k.usual > 0;
  return (
    <span className={`mo-bar ${how}`}>
      <Icon name={iconOf(k.kind["icon"])} />
      <span className="vh">{wordsIn(k.kind["name"], locale)}</span>
      {known ? <span className="mo-track" aria-hidden="true"><span style={{ width: `${String(Math.min(100, Math.round((k.minutes / k.usual!) * 100)))}%` }} /></span> : null}
      <span className="mo-hours">{known ? t("money.load.hours", { a: hours(k.minutes, locale), b: hours(k.usual!, locale) }) : t("money.load.only", { a: hours(k.minutes, locale) })}{how === "over" ? <span className="vh">, {t("money.load.overFull")}</span> : null}</span>
    </span>
  );
}

const WHYS = ["full", "kind", "other"] as const;
/** One who asked for a day, or who has one on which the shop is closed. */
function Request({ port, load, drop, booked = false }: { port: StaffPort; load: Loaded; drop: Row; booked?: boolean }) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const zone = port.zone();
  const [open, setOpen] = useState<"day" | "no" | null>(null);
  const [why, setWhy] = useState<(typeof WHYS)[number]>("full");
  const [other, setOther] = useState("");
  const saving = useSavingHere();
  const day = slotDay(drop, zone);
  const there = load.days.find((d) => d.day === day);
  const kind = there?.kinds.find((k) => String(k.kind["id"]) === String(drop["kind_id"]));
  const icon = load.days[0]!.kinds.find((k) => String(k.kind["id"]) === String(drop["kind_id"]))?.kind["icon"];
  const room = roomOn(load, day) || (day !== null && !load.days.some((d) => d.day === day));
  const name = str(drop["new_name"]) ?? str(drop["number"]) ?? "";
  const over = kind !== undefined && full(kind) === "over";
  const phone = str(drop["new_phone"]);
  const refused = refusalOf(saving.error);
  const book = (to: string | null) => void saving.run(async () => {
    await bookSlot(port, drop, to);
    tell(t(booked ? "money.load.moved" : "money.load.confirmed", { who: name, d: f.day(to ?? day ?? "") }));
    setOpen(null);
    changed();
  });
  const decline = () => void saving.run(async () => {
    const theirs = await wordsFor(drop, locale);
    await declineSlot(port, drop, why === "other" ? other : theirs.t(`money.load.why.${why}`));
    tell(t("money.load.declined", { who: name }));
    changed();
  });
  return (
    <li className="mo-ask">
      <div className="row mo-askhead">
        <Icon name={iconOf(icon)} size={22} />
        <span className="grow"><b><bdi>{name}</bdi></b><br />{str(drop["item_words"])}{str(drop["fault_words"]) === null ? null : <><br /><span className="sub">{str(drop["fault_words"])}</span></>}</span>
        <b>{day === null ? "–" : f.day(day)}</b>
      </div>
      {booked ? phone === null ? null : <p><Icon name="phone" /> <Mono>{phone}</Mono></p> : (
        <p className={classes(!room || over ? "mo-bad" : "mut")}>
          {!room ? t("money.load.noSlot") : <>{kind === undefined ? null : <>{kind.usual === null ? t("money.load.only", { a: hours(kind.minutes, locale) }) : t("money.load.hours", { a: hours(kind.minutes, locale), b: hours(kind.usual, locale) })}{over ? `, ${t("money.load.overFull")}` : ""} · </>}{there === undefined ? null : t("money.load.slotsOf", { a: there.booked.length, b: load.slots })}</>}
        </p>
      )}
      <Failed saving={saving}>{refused?.code.startsWith("CAPACITY") === true ? t("money.load.tookLast") : refused?.code === "ROW_CHANGED" ? t("money.load.answered") : undefined}</Failed>
      {open === "day" ? (
        <div className="col mo-form">
          <span className="lbl">{t(booked ? "money.load.moveTo" : "money.load.which")}</span>
          {load.free.length === 0 ? <p className="mut">{t("money.load.noFree")}</p> : <div className="row wrap">{load.free.filter((d) => d !== day).map((d) => <Btn key={d} busy={saving.busy} onClick={() => book(d)}>{f.day(d)}</Btn>)}</div>}
          {booked ? <p className="sm mut">{t("money.load.callThem")}</p> : null}
          <div className="row"><Btn kind="quiet" onClick={() => setOpen(null)}>{t("common.back")}</Btn></div>
        </div>
      ) : open === "no" ? (
        <div className="col mo-form">
          <Choose label={t("money.load.why")} list={WHYS.map((w) => ({ value: w, label: t(`money.load.why.${w}`) }))} value={why} onPick={setWhy} stack />
          {why === "other" ? <TextField label={t("money.load.reason")} hint={t("money.load.reasonHint")} maxLength={300} autoFocus value={other} onChange={(e) => setOther(e.target.value)} /> : null}
          <div className="row wrap"><Btn kind="main" busy={saving.busy} disabled={why === "other" && other.trim() === ""} onClick={decline}>{t("money.load.declineSend")}</Btn><Btn onClick={() => setOpen(null)}>{t("common.back")}</Btn></div>
        </div>
      ) : (
        <div className="row wrap">
          {booked ? null : <Btn kind={room ? "main" : "plain"} busy={saving.busy} disabled={!room} aria-label={t("money.load.confirmWho", { who: name })} onClick={() => book(null)}>{t("money.load.confirm")}</Btn>}
          <Btn aria-label={t("money.load.anotherWho", { who: name })} onClick={() => { saving.clear(); setOpen("day"); }}>{t("money.load.another")}</Btn>
          {booked ? null : <Btn aria-label={t("money.load.declineWho", { who: name })} onClick={() => { saving.clear(); setOpen("no"); }}>{t("money.load.decline")}</Btn>}
        </div>
      )}
    </li>
  );
}
