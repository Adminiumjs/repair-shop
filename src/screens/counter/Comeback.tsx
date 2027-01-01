/** It is back: what was done then, what is wrong again, and who pays. The old job stays as it is. */
import { useRef, useState } from "react";

import { Money, StateChip, Tag, type JobState } from "../../components/job.tsx";
import { Loading, NotRead, Offline } from "../../components/States.tsx";
import { Btn, Card, Choose, Empty, Mono, Pick, Say, TextArea, TextField, Tick } from "../../components/ui.tsx";
import { byId, str } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { cents, emptyItem, monthsOf, newDraft, personOf, readKinds, readPast, saveDropOff, sumOf, today, warrantyEnd, type Kind, type Past, type StaffPort } from "../../staff/ports/counter.ts";
import { changed, goStaff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { InIts } from "../money/parts.tsx";
import { Failed, ItemPicture, paintIn, saveWordsFor, shortMonth, useSaving } from "./parts.tsx";
import { again as typed, begin } from "./start.ts";

export default function Comeback({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const read = useAsync(async () => (rest === null ? null : Promise.all([readPast(port, rest), readKinds(port, locale), port.rows("kinds")])), [port, rest, locale]);
  if (read.status === "error") return <Page title={t("counter.comeback.title")}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={t("counter.comeback.title")}><Loading /></Page>;
  const past = read.value?.[0] ?? null;
  if (past === null) return <Page title={t("counter.comeback.title")}><Empty act={<Btn kind="main" icon="search" onClick={() => goStaff("jobs")}>{t("counter.jobs.title")}</Btn>}>{t("counter.back.find")}</Empty></Page>;
  if (past.job["state"] !== "collected") return <Page title={t("counter.comeback.title")} sub={<Mono>{str(past.job["number"])}</Mono>}><Empty act={<Btn kind="main" onClick={() => goStaff("job", String(past.job["id"]))}>{t("counter.openJob")}</Btn>}>{t("counter.back.stillHere")}</Empty></Page>;
  return <Back port={port} past={past} kinds={read.value![1]} icon={str(byId(read.value![2]).get(String(past.job["kind_id"]))?.["icon"])} />;
}

function Back({ port, past, kinds, icon }: { port: StaffPort; past: Past; kinds: Kind[]; icon: string | null }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const { shop, team } = useStaff((s) => s);
  const { job, person, item, lines, handover, invoice, technician } = past;
  const day = today(port);
  const collected = str(handover?.["collected_on"]) ?? (str(job["collected_at"]) === null ? null : f.dayOf(String(job["collected_at"])));
  const ends = new Map(lines.map((l) => [String(l["id"]), warrantyEnd(collected, monthsOf(l))]));
  const runs = (id: string) => (ends.get(id) ?? "") >= day;
  const [again, setAgain] = useState<readonly string[]>([]);
  const [free, setFree] = useState<boolean | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [fault, setFault] = useState(() => (typed.jobId === String(job["id"]) ? typed.fault : ""));
  const [tech, setTech] = useState<string | null>(technician !== null && (technician["active"] === true || technician["active"] === 1) ? String(technician["id"]) : null);
  const [others, setOthers] = useState(false);
  const [tried, setTried] = useState(false);
  const saving = useSaving();
  const other = again.length === 0;
  const covered = !other && again.some(runs);
  const isFree = free ?? covered;
  const until = again.map((id) => ends.get(id) ?? null).filter((x): x is string => x !== null).sort().at(-1) ?? [...ends.values()].filter((x): x is string => x !== null).sort().at(-1) ?? null;
  const why = reason ?? (covered ? "" : until === null ? t("counter.back.noWarranty") : t("counter.back.ended", { d: f.date(until) }));
  const known = person === null ? null : personOf(person, 1);
  const base = () => emptyItem({ itemId: item === null ? null : String(item["id"]), title: str(job["public_title"]) ?? str(item?.["public_name"]), titleTheirs: str(job["title_theirs"]), kindId: String(job["kind_id"]), fault: fault.trim() });
  // The draft of this press: a second try after a broken line is the same drop-off.
  const draft = useRef<ReturnType<typeof newDraft> | null>(null);
  const take = () => {
    if (known === null) return;
    if (other) return void begin(port, known, [base()]);
    if (fault.trim() === "" || (!isFree && why.trim() === "")) return setTried(true);
    void saving.run(async () => {
      draft.current ??= newDraft(port, known, [{ ...base(), comebackOf: String(job["id"]), warranty: isFree, ...(isFree ? {} : { notCovered: why.trim() }), technicianId: tech, again: lines.filter((l) => again.includes(String(l["id"]))).map((l) => String(l["title"])) }]);
      const saved = await saveDropOff(port, draft.current, { kinds, settings: shop, words: await saveWordsFor(port, t, locale, known.language) }, (d) => (draft.current = d));
      changed();
      goStaff("photos", saved.id);
    });
  };
  const open = cents(invoice?.["balance"]) > 0;
  const month = collected === null ? "" : shortMonth(locale, collected);
  const offline = saving.failed && refusalOf(saving.error) === null;
  return (
    <Page
      className="c-back"
      title={str(job["public_title"]) ?? t("counter.comeback.title")}
      sub={<>{person === null ? null : <><bdi>{str(person["name"])}</bdi>, </>}{collected === null ? null : t("counter.collected", { d: f.date(collected) })}</>}
      actions={
        <span className="row wrap c-headline">
          <ItemPicture src={port.fileUrl(item?.["photo"])} icon={icon ?? undefined} colour={paintIn(t, job["public_title"])} w={110} h={82} />
          <Tag no={String(job["number"])} big />
          <StateChip state={job["state"] as JobState} />
        </span>
      }
      act={
        <>
          <span className="grow" />
          <Btn kind="main" size="big" icon={other ? undefined : "rotate-ccw"} busy={saving.busy} disabled={known === null} onClick={take}>{t(other ? "counter.back.normal" : "counter.back.take")}</Btn>
        </>
      }
    >
      {offline ? <Offline onRetry={take} /> : <Failed saving={saving} />}
      {known === null ? <Say tone="info" icon="info" title={t("counter.back.noName")}>{t("counter.back.noNameSub")} <button type="button" className="c-link" onClick={() => goStaff("dropoff")}>{t("counter.today.newDropOff")}</button></Say> : null}
      {open ? <Say tone="warn" icon="receipt" title={rich("counter.back.unpaid", { n: String(invoice!["number"]), s: <InIts invoice={invoice!}><Money of={invoice!["balance"]} /></InIts> })}>{t("counter.back.unpaidSub")}</Say> : null}
      <div className="c-turned">
        <div className="col">
          <Card title={month === "" ? t("counter.back.then") : t("counter.back.thenIn", { m: month })} sub={t("counter.back.tick")}>
            <ul className="c-lines">
              {lines.map((l) => {
                const id = String(l["id"]);
                const end = ends.get(id) ?? null;
                return (
                  <li key={id} className="row">
                    <div className="grow">
                      <Tick
                        on={again.includes(id)}
                        onChange={(on) => { setAgain(on ? [...again, id] : again.filter((x) => x !== id)); setFree(null); }}
                        label={<b className="who">{str(l["title"])}</b>}
                        sub={<span className={end !== null && end < day ? "c-warn" : undefined}>{end === null ? t("counter.back.noWarrantyLine") : t(end < day ? "counter.back.endedOn" : "counter.back.until", { d: f.date(end) })}</span>}
                      />
                    </div>
                    <InIts invoice={invoice ?? {}}><Money of={l["gross"]} /></InIts>
                  </li>
                );
              })}
            </ul>
            <div className="c-total">
              <span className="grow mut">{invoice === null ? t("counter.back.noInvoice") : rich(open ? "counter.back.invoiceOpen" : "counter.back.invoicePaid", { n: String(invoice["number"]) })}</span>
              <InIts invoice={invoice ?? {}}><Money of={sumOf(lines, "gross")} /></InIts>
            </div>
          </Card>
        </div>
        <div className="col">
          <Card><TextArea label={t("counter.back.now")} rows={2} value={fault} error={tried && fault.trim() === "" ? t("counter.intake.noFault") : undefined} onChange={(e) => setFault(e.target.value)} /></Card>
          {other ? (
            <Say tone="info" icon="arrow-right" title={t("counter.back.newFault")}>{t("counter.back.newFaultSub")}</Say>
          ) : (
            <>
              <Card title={t("counter.back.pays")}>
                <div className="col">
                  <div className="stack col tight_">
                    <Pick size="big" on={isFree} onPick={() => setFree(true)}>{t("counter.back.free", { s: f.money(0) })}</Pick>
                    <Pick size="big" on={!isFree} onPick={() => setFree(false)}>{t("counter.back.notFree")}</Pick>
                  </div>
                  {isFree ? null : <TextField label={t("counter.back.reason")} hint={t("counter.back.reasonSub")} value={why} error={tried && why.trim() === "" ? t("refused.required") : undefined} onChange={(e) => setReason(e.target.value)} />}
                </div>
              </Card>
              <Card title={t("counter.back.who")}>
                {others ? (
                  <div className="row wrap">{team.filter((p) => p["active"] === true || p["active"] === 1).map((p) => <Pick key={String(p["id"])} on={tech === String(p["id"])} onPick={() => setTech(String(p["id"]))}>{String(p["name"]).split(" ")[0]}</Pick>)}</div>
                ) : (
                  <Choose
                    value={tech === null ? "other" : "same"}
                    onPick={(v) => { if (v === "other") { setTech(null); setOthers(true); } else setTech(String(technician!["id"])); }}
                    list={[...(technician === null ? [] : [{ value: "same", label: String(technician["name"]).split(" ")[0], icon: "wrench" as const, sub: t("counter.back.didIt") }]), { value: "other", label: t("counter.back.somebody"), icon: "users-round" as const, sub: t("counter.back.anyone") }]}
                  />
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
