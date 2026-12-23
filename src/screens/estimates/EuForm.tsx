/**
 * The European repair information form, filled in from the estimate. The shop decides whether to offer it, in Settings; the
 * app says on the page that nobody has checked its words yet, and prints it for the customer.
 */
import { useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Failed, useLast, useSaving } from "../../components/saving.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Pieces, Btn, Card, Empty, Say, TextArea, TextField, YesNo } from "../../components/ui.tsx";
import { num, str, yes, type Row, theirTitle } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import { inTheirs, useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { besideOf, draftOf, euUntil, linesOf, maySend, readEstimates, sumOf, todayAt, type EstimateRead } from "../../staff/ports/estimates.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { amountIn, amountText, itemOf, JobTitle, nameOf, useTheirWords } from "./shared.tsx";

export default function EuForm({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useAsync(() => readEstimates(port, rest, locale), [port, rest, version, locale]);
  const last = useLast(read.status === "ready" ? read.value : null);
  const back = () => goStaff("estimate", rest);
  if (last === null) {
    return (
      <Page title={t("estimates.euform.title")} onBack={back}>
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "ready" ? <Empty>{t("estimates.noJob")}</Empty> : <Loading />}
      </Page>
    );
  }
  const draft = draftOf(last);
  const estimate = draft?.["price_type"] === "eu_form" ? draft : besideOf(last, null);
  const title = <JobTitle job={last.job}>{t("estimates.euform.title")}</JobTitle>;
  if (estimate === null) {
    return (
      <Page className="es-page" title={title} onBack={back}>
        <Card><Empty act={<Btn size="big" icon="arrow-right" onClick={back}>{t("estimates.answer.toEstimate")}</Btn>}>{t(yes(last.shop["eu_form_on"]) ? "estimates.euform.none" : "estimates.euform.off")}</Empty></Card>
      </Page>
    );
  }
  return <Form key={String(estimate["id"])} port={port} read={last} estimate={estimate} trouble={read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null} />;
}

function Form({ port, read, estimate, trouble }: { port: StaffPort; read: EstimateRead; estimate: Row; trouble: ReactNode }) {
  const { t, rich, locale, list } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const { job, shop } = read;
  const id = String(job["id"]);
  const writes = maySend(port) && estimate["state"] === "draft";
  const lines = linesOf(read, estimate).filter((l) => l["type"] !== "note");
  const total = sumOf(lines).total;
  const [max, setMax] = useState(amountText(num(estimate["max_price"]) ?? total, locale));
  const [days, setDays] = useState(num(estimate["days"]) === null ? "" : String(num(estimate["days"])));
  const [loan, setLoan] = useState(yes(estimate["loan_item"]));
  const [loanCost, setLoanCost] = useState(amountText(num(estimate["loan_cost"]), locale));
  const [extras, setExtras] = useState(str(estimate["extras_text"]) ?? "");
  const [info, setInfo] = useState(str(estimate["info_text"]) ?? "");
  const [tried, setTried] = useState(false);
  const maxPrice = amountIn(max);
  const badMax = maxPrice === null ? t("refused.value") : maxPrice < total ? t("estimates.lacks.max") : undefined;
  const badDays = days === "" || Number(days) > 365 ? t("estimates.euform.daysMissing") : undefined;
  const cost = loanCost.trim() === "" ? 0 : amountIn(loanCost);
  const until = euUntil(estimate, todayAt(port));
  const values: Row = { max_price: maxPrice, days: days === "" ? null : Number(days), loan_item: loan, loan_cost: loan ? cost : null, extras_text: extras.trim() || null, info_text: info.trim() || null };
  /** What is handed out on paper is what is kept: a form still being filled in is saved before it is printed. */
  const save = (print = false) => {
    setTried(true);
    if (badMax !== undefined || badDays !== undefined || cost === null) return;
    void saving.run(async () => {
      await port.update("estimates", String(estimate["id"]), values);
      if (print) {
        changed();
        window.print?.();
        return;
      }
      tell(t("estimates.euform.saved"));
      changed();
      goStaff("estimate", id);
    });
  };
  const contact = [str(shop["phone"]), str(shop["reply_to"])].filter((x) => x !== null).join(" · ");
  const address = [str(shop["street"]), str(shop["city"]), str(shop["country"])].filter((x) => x !== null).join(", ");
  return (
    <Page
      className="es-page"
      title={<JobTitle job={job}>{t("estimates.euform.title")}</JobTitle>}
      sub={<bdi>{nameOf(job, read.person)}</bdi>}
      onBack={() => goStaff("estimate", id)}
      act={
        <>
          <span className="grow" />
          <Btn size="big" icon="printer" onClick={() => (writes ? save(true) : window.print?.())}>{t("estimates.given.print")}</Btn>
          {writes ? <Btn kind="main" size="big" icon="check" className="es-act" busy={saving.busy} onClick={() => save()}>{t("common.save")}</Btn> : null}
        </>
      }
    >
      {trouble}
      <Say tone="warn" icon="scale" title={t("estimates.eu.uncheckedTitle")}>{t("estimates.eu.unchecked")}</Say>
      <Failed saving={saving} />
      <div className="es-cols eu">
        <Card title={t("estimates.euform.shop")}>
          <dl className="es-facts">
            {([["name", str(shop["shop_name"])], ["address", address], ["contact", contact], ["item", itemOf(job)], ["fault", str(job["fault"])], ["work", list(lines.map((l) => str(l["title"]) ?? ""))]] as const).map(([k, v]) => <div key={k}><dt>{t(`estimates.euform.${k}`)}</dt><dd>{v === null || v === "" ? "–" : v}</dd></div>)}
            <div><dt>{t("estimates.euform.price")}</dt><dd>{f.money(total)}</dd></div>
            <div><dt>{t("estimates.euform.until")}</dt><dd>{rich("estimates.euform.untilBinds", { day: <span className="d">{f.date(until)}</span> })}</dd></div>
          </dl>
        </Card>
        <Card title={t("estimates.euform.yours")}>
          <fieldset className="col" disabled={!writes}>
            <div className="es-pair">
              <TextField label={t("estimates.euform.max")} hint={t("estimates.euform.maxHint")} inputMode="decimal" mono value={max} onChange={(e) => setMax(e.target.value)} error={tried ? badMax : undefined} />
              <TextField label={t("estimates.euform.days")} hint={t("estimates.euform.daysHint")} inputMode="numeric" mono value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 3))} error={tried ? badDays : undefined} />
            </div>
            <YesNo question={t("estimates.euform.loan")} value={loan} onAnswer={setLoan}>
              {loan ? <TextField label={t("estimates.euform.loanCost")} hint={t("estimates.euform.loanHint")} inputMode="decimal" mono value={loanCost} onChange={(e) => setLoanCost(e.target.value)} error={cost === null ? t("refused.value") : undefined} /> : null}
            </YesNo>
            <TextArea label={t("estimates.euform.extras")} hint={t("estimates.euform.extrasHint")} maxLength={1000} value={extras} onChange={(e) => setExtras(e.target.value)} />
            <TextArea label={t("estimates.euform.info")} maxLength={1000} value={info} onChange={(e) => setInfo(e.target.value)} />
          </fieldset>
        </Card>
      </div>
      <Paper port={port} read={read} values={values} total={total} until={until} facts={{ address, contact, work: lines.map((l) => str(l["title"]) ?? "") }} />
    </Page>
  );
}

/** The form on paper, in the customer's language, its points in the order of the form. */
function Paper({ port, read, values, total, until, facts }: { port: StaffPort; read: EstimateRead; values: Row; total: number; until: string; facts: { address: string; contact: string; work: readonly string[] } }) {
  const { t, locale, list, comma } = useTheirWords(read.job);
  const f = formatFor(locale, port.zone(), port.currency());
  const { job, shop } = read;
  const rows: [string, ReactNode][] = [
    [t("estimates.euform.name"), str(shop["shop_name"]) ?? "–"],
    [`${t("estimates.euform.address")}${comma}${t("estimates.euform.contact")}`, <Pieces rows={[facts.address, str(shop["phone"]), str(shop["reply_to"])]} />],
    [t("estimates.euform.item"), theirTitle(job) ?? itemOf(job)],
    [`${t("estimates.euform.fault")}${comma}${t("estimates.euform.work")}`, [str(job["fault"])?.replace(/[.\s]+$/, ""), list(facts.work)].filter((x) => x != null && x !== "").join(". ")],
    [`${t("estimates.euform.price")}${comma}${t("estimates.euform.max")}`, `${f.money(total)}${comma}${t("estimates.euform.atMost", { sum: f.money(num(values["max_price"]) ?? total) })}`],
    [t("estimates.euform.days"), num(values["days"]) === null ? "–" : f.count(num(values["days"])!, "day")],
    [t("estimates.euform.loan"), yes(values["loan_item"]) ? `${t("common.yes")}${comma}${f.money(num(values["loan_cost"]) ?? 0)}` : t("common.no")],
    [t("estimates.euform.where"), facts.address],
    [t("estimates.euform.extras"), str(values["extras_text"]) ?? "–"],
    [t("estimates.euform.until"), t("estimates.euform.untilBinds", { day: f.date(until) })],
    [t("estimates.euform.info"), str(values["info_text"]) ?? "–"],
  ];
  return (
    <div className="es-print" aria-hidden="true" {...inTheirs(locale)}>
      <h2>{t("estimates.euform.paperTitle")}</h2>
      <p>{str(job["number"])}</p>
      <ol className="es-form">{rows.map(([k, v]) => <li key={k}><b>{k}</b><span dir="auto">{v}</span></li>)}</ol>
    </div>
  );
}
