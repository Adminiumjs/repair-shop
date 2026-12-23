/** What is ready and waits to be fetched, and what is still to be paid. */
import { useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Tag } from "../../components/job.tsx";
import { useEvery, useKept } from "../../components/saving.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Chip, Empty, Go, Icon, Mono, TextField } from "../../components/ui.tsx";
import { byId, num, str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { today } from "../../staff/ports/counter.ts";
import { findInvoices, isVoid, openOf, readReady, toGiveBack } from "../../staff/ports/money.ts";
import { goStaff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { daysSince } from "../counter/parts.tsx";
import { Picture } from "./parts.tsx";

export default function Ready({ port }: ScreenProps) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const version = useStaff((s) => s.version);
  const read = useKept(useAsync(async () => {
    const [lists, kinds] = await Promise.all([readReady(port), port.rows("kinds")]);
    return { ...lists, kinds: byId(kinds) };
  }, [port, version]));
  useEvery(60_000, read.reload);
  const title = t("money.ready.title");
  if (read.status === "error") return <Page title={title}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={title}><Loading /></Page>;
  const { ready, unpaid, back, kinds } = read.value;
  const day = today(port);
  const late = ready.filter((r) => r.left !== null).length;
  return (
    <Page className="mo-page" title={title} sub={ready.length === 0 ? undefined : t(ready.length === 1 ? "money.ready.count1" : "money.ready.count", { n: ready.length })} actions={late === 0 ? undefined : <Btn icon="archive" className="mo-late" onClick={() => goStaff("notcollected")}>{t("money.ready.late", { n: late })}</Btn>}>
      {ready.length === 0 ? <Card><Empty>{t("money.ready.none")}</Empty></Card> : (
        <ul className="mo-shelf">
          {ready.map((r) => {
            const [first] = r.jobs as [Row];
            const waits = daysSince(f.dayOf(r.since), day);
            return (
              <li key={r.key} className="card mo-ready">
                <Picture port={port} job={first} item={r.items.get(String(first["item_id"]))} kind={kinds.get(String(first["kind_id"]))} w={88} h={66} />
                <div className="mo-what">
                  {r.jobs.map((j) => <div key={String(j["id"])} className="row wrap"><Tag no={String(j["number"])} /><b>{str(j["public_title"])}</b></div>)}
                  <span className="sub"><bdi>{str(r.person?.["name"]) ?? str(first["customer_short"]) ?? ""}</bdi>, {rich("money.since", { d: <>{f.day(r.since)}</> })}{waits > 0 ? <>, {f.count(waits, "day")}</> : null}</span>
                  {r.others > 0 ? <Chip tone="warn" icon="clock">{t(r.others === 1 ? "money.ready.others1" : "money.ready.others", { n: r.others })}</Chip> : null}
                </div>
                <div className="mo-owed">
                  {r.toBill > 0 ? <><span className="sm sub">{t("money.ready.toBill")}</span><Mono>{f.money(r.toBill)}</Mono></> : null}
                  {r.open > 0 ? <><span className="sm sub">{t("money.still")}</span><Mono>{f.money(r.open)}</Mono></> : null}
                  {r.toBill <= 0 && r.open <= 0 ? <span className="sub">{t("money.ready.nothing")}</span> : null}
                </div>
                <div className="row wrap mo-doing">
                  {r.toBill > 0 ? <Btn onClick={() => goStaff("invoice", `job-${String(first["id"])}`)}>{t("money.invoice.title")}</Btn> : r.invoice !== null ? <Btn onClick={() => goStaff("payment", String(r.invoice!["id"]))}>{t("money.payment.title")}</Btn> : null}
                  <Btn kind="main" icon="handshake" onClick={() => goStaff("handover", String(first["id"]))}>{t("money.handOver")}</Btn>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mo-cols even">
        <Card title={t("money.ready.unpaid")} right={unpaid.length === 0 ? undefined : <span className="mut">{unpaid.length}</span>}>
          {unpaid.length === 0 ? <p className="mut">{t("money.ready.allPaid")}</p> : <ul>{unpaid.map((i) => <Bill key={String(i["id"])} i={i} day={day} />)}</ul>}
          {back.length === 0 ? null : <><h3 className="mo-h3">{t("money.ready.back")}</h3><ul>{back.map((i) => <Bill key={String(i["id"])} i={i} day={day} />)}</ul></>}
        </Card>
        <Find port={port} day={day} />
      </div>
    </Page>
  );
}
/** One invoice on a list: its number, whose, and what is open on it. */
function Bill({ i, day }: { i: Row; day: string }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const id = String(i["id"]);
  const due = str(i["due_on"])?.slice(0, 10) ?? null;
  const [open, back] = [openOf(i), toGiveBack(i)];
  const late = open > 0 && due !== null && due < day;
  return (
    <li>
      <Go className="row mo-bill" href={`invoice/${id}`} onGo={() => goStaff("invoice", id)}>
        <span className="grow"><Mono>{String(i["number"])}</Mono> <bdi>{str(i["buyer_name"]) ?? t("money.ready.noName")}</bdi><span className={late ? "sm mo-under mo-bad" : "sm sub mo-under"}>{isVoid(i) ? t("money.ready.void") : open > 0 ? (due === null ? null : rich(late ? "money.out.late" : "money.out.due", { d: <>{f.day(due)}</> })) : t(back > 0 ? "money.ready.goesBack" : "money.out.paid")}</span></span>
        <Mono>{f.money(open > 0 ? open : back > 0 ? back : (num(i["total"]) ?? 0))}</Mono>
        <Icon name="chevron-right" />
      </Go>
    </li>
  );
}
function Find({ port, day }: { port: StaffPort; day: string }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const read = useAsync(() => findInvoices(port, text), [port, text]);
  const asked = text.trim().length >= 2;
  return (
    <Card title={t("money.find.title")}>
      <TextField label={t("money.find.label")} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
      {!asked ? null : read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "loading" ? null : read.value.length === 0 ? <p className="mut mo-gap" role="status">{t("money.find.none")}</p> : <ul className="mo-gap">{read.value.map((i) => <Bill key={String(i["id"])} i={i} day={day} />)}</ul>}
    </Card>
  );
}
