/**
 * From what was found to an estimate: each finding is ticked with the part and the work it needs. The bench writes no price
 * unless it sees prices; the counter prices the rest, reads it once more and sends it.
 */
import { useRef, useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Failed, useLast, useSaving } from "../../components/saving.tsx";
import { Money, StateChip, SumBox, UrgencyChip, type JobState } from "../../components/job.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, classes, Empty, Icon, Pieces, Say, SelectField, TextField, Tick } from "../../components/ui.tsx";
import { num, shortName, str, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { Page } from "../../staff/Frame.tsx";
import { newKey, refusalOf } from "../../staff/port.ts";
import { addNote, draftOf, linesFor, linesOf, maySend, putOnEstimate, readFindings, sumTyped, titleFrom, type FindingsRead, type Need } from "../../staff/ports/estimates.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { amountIn, firstOf, itemOf, JobTitle, Picture, Since } from "./shared.tsx";

interface Ticked {
  title: string;
  part: boolean;
  price: string;
  work: "none" | "words" | `p${string}`;
  words: string;
}
const start = (finding: Row): Ticked => ({ title: titleFrom(str(finding["body"]) ?? ""), part: true, price: "", work: "none", words: "" });

export default function Findings({ port, rest }: ScreenProps) {
  const { t, rich, locale } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useAsync(() => readFindings(port, rest, locale), [port, rest, version, locale]);
  const last = useLast(read.status === "ready" ? read.value : null);
  const [ticked, setTicked] = useState<ReadonlyMap<string, Ticked>>(new Map());
  const [tried, setTried] = useState(false);
  const press = useRef<{ words: string; key: string } | null>(null);
  const saving = useSaving();
  const toJob = () => goStaff("job", rest);
  if (last === null) {
    return (
      <Page title={t("estimates.findings.title")} onBack={toJob}>
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "ready" ? <Empty>{t("estimates.noJob")}</Empty> : <Loading />}
      </Page>
    );
  }
  const { job, prices } = last;
  const id = String(job["id"]);
  const over = yes(job["ended"]) || job["state"] === "ready";
  const free = last.findings.filter((x) => !last.on.has(String(x["id"])));
  const needs: Need[] = free.flatMap((finding) => {
    const mine = ticked.get(String(finding["id"]));
    return mine === undefined ? [] : [{ finding, title: mine.title.trim(), part: mine.part, price: amountIn(mine.price), packageId: mine.work.startsWith("p") ? mine.work.slice(1) : null, work: mine.work === "words" ? mine.words : "" }];
  });
  const draft = draftOf(last);
  const held = linesOf(last, draft);
  const coming = needs.flatMap((n) => linesFor(n, last.packages, 0, prices));
  const withTax = yes(draft?.["with_tax"] ?? last.shop["prices_with_tax"] ?? true);
  const sum = prices ? sumTyped([...held, ...coming].map((l) => ({ quantity: l.quantity ?? 1, price: l.price, tax_rate: (l as Row)["tax_rate"] ?? last.shop["tax_rate"] })), withTax) : null;
  const nameless = needs.some((n) => n.title === "");
  // "Other work" with no words for it would leave no line, and nobody would hear of it.
  const wordless = free.some((finding) => {
    const mine = ticked.get(String(finding["id"]));
    return mine?.work === "words" && mine.words.trim() === "";
  });
  const sends = maySend(port);
  const counter = last.takenInBy === null ? null : firstOf(last.takenInBy);
  const none = last.findings.length === 0;
  // Nothing is left to give: every finding went out with a version that was sent.
  const allOn = !none && free.length === 0 && held.length === 0;
  const set = (finding: Row, patch: Partial<Ticked> | null) => {
    const key = String(finding["id"]);
    const next = new Map(ticked);
    if (patch === null) next.delete(key);
    else next.set(key, { ...(next.get(key) ?? start(finding)), ...patch });
    setTicked(next);
  };
  const give = () => {
    setTried(true);
    if (nameless || wordless || (needs.length === 0 && held.length === 0)) return;
    void saving.run(async () => {
      if (needs.length > 0) {
        const words = JSON.stringify(needs.map((n) => [n.finding["id"], n.title, n.part, n.price, n.packageId, n.work]));
        if (press.current?.words !== words) press.current = { words, key: newKey() };
        try {
          const { photosLost } = await putOnEstimate(port, last, needs, press.current.key);
          if (photosLost) tell(t("estimates.findings.noPhotos"));
          else tell(t(sends ? "estimates.findings.onDraft" : "estimates.findings.given"));
        } catch (error) {
          if (refusalOf(error) !== null) changed();
          throw error;
        }
      }
      if (!sends) await addNote(port, job["id"], t("estimates.findings.noteDone", { n: held.length + coming.length }));
      if (needs.length === 0) tell(t("estimates.findings.given"));
      setTicked(new Map());
      changed();
      goStaff(sends ? "estimate" : "job", id);
    });
  };
  const giveBtn = (className?: string) => <Btn kind="main" size="big" icon="send" className={classes("es-act", className)} busy={saving.busy} disabled={needs.length === 0 && held.length === 0} onClick={give}>{t(sends ? "estimates.findings.toEstimate" : "estimates.findings.give")}</Btn>;
  const who = sends ? null : counter === null ? t("estimates.findings.counterSends") : rich("estimates.findings.sends", { who: <bdi>{counter}</bdi> });
  return (
    <Page
      className="es-page es-findings"
      title={<JobTitle job={job}><span className="es-narrow">{t("estimates.findings.title")}</span><span className="es-wide">{t("estimates.findings.long")}</span></JobTitle>}
      sub={<span className="es-wide"><Pieces rows={[itemOf(job), shortName(str(job["customer_short"]) ?? "")]} /> <StateChip state={job["state"] as JobState} /></span>}
      onBack={toJob}
      act={
        over ? undefined : none ? (
          <>
            <Btn kind="main" size="big" icon="circle-check" onClick={toJob}>{t("job.state.ready")}</Btn>
            <Btn size="big" onClick={() => goStaff("checks", id)}>{t("estimates.findings.toChecks")}</Btn>
          </>
        ) : allOn ? (
          <Btn kind="main" size="big" icon="camera" onClick={() => goStaff("checks", id)}>{t("estimates.findings.another")}</Btn>
        ) : (
          <>
            {tried && (nameless || wordless) ? <span className="err" role="alert"><Icon name="circle-alert" />{t(nameless ? "estimates.lacks.title" : "estimates.findings.noWords")}</span> : who === null || prices ? null : <span className="mut es-center">{who}</span>}
            {giveBtn(prices ? "es-narrow" : undefined)}
          </>
        )
      }
    >
      {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null}
      <Failed saving={saving} />
      {none ? <Card><Empty><b className="es-big">{t("estimates.findings.none")}</b><br />{t("estimates.findings.noneSub")}</Empty></Card> : (
        <div className={classes("es-cols", prices && !allOn && "findings")}>
          <div className="col es-stack">
            {last.findings.map((x) => <Finding key={String(x["id"])} read={last} finding={x} ticked={ticked.get(String(x["id"])) ?? null} tried={tried} over={over} port={port} onSet={(patch) => set(x, patch)} />)}
          </div>
          {prices && !allOn && !over && sum !== null ? (
            <Card title={t("estimates.estimateNo", { n: num(draft?.["version"]) ?? Math.max(0, ...last.estimates.map((e) => num(e["version"]) ?? 0)) + 1 })} className="es-sum">
              <div className="col">
                <SumBox row={{ net: sum.net, tax: sum.tax, total: sum.total }} rate={num(last.shop["tax_rate"]) ?? 0} label={t("estimates.total")} />
                {coming.some((l) => l.price == null) ? <Say tone="n" icon="info">{t("estimates.findings.openPrices")}</Say> : null}
                <p className="sm mut">{t("estimates.findings.readsOnce")}</p>
                {giveBtn("es-wide")}
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </Page>
  );
}

function Finding({ port, read, finding, ticked, tried, over, onSet }: { port: ScreenProps["port"]; read: FindingsRead; finding: Row; ticked: Ticked | null; tried: boolean; over: boolean; onSet: (patch: Partial<Ticked> | null) => void }) {
  const { t, rich } = useI18n();
  const body = str(finding["body"]) ?? "";
  const on = read.on.get(String(finding["id"]));
  const title = on !== undefined ? String(on.line["title"]) : (ticked?.title.trim() ?? "") || titleFrom(body);
  const pack = ticked?.work.startsWith("p") === true ? read.packages.find((p) => `p${p.id}` === ticked.work) : undefined;
  let foot: ReactNode;
  if (on !== undefined) {
    const at = str(on.estimate["sent_at"]);
    foot = <span className="es-said"><Icon name={at === null ? "pencil" : "send"} /><span>{at === null ? t("estimates.findings.onDraftNo", { n: num(on.estimate["version"]) ?? 1 }) : rich("estimates.findings.on", { n: num(on.estimate["version"]) ?? 1, at: <Since at={at} now={port.now()} /> })}</span></span>;
  } else if (ticked === null) {
    foot = over ? null : <Btn size="glove" wide icon="plus" onClick={() => onSet({})}>{t("estimates.findings.put")}</Btn>;
  } else {
    foot = (
      <div className="es-need">
        <TextField label={t("estimates.findings.name")} value={ticked.title} maxLength={200} onChange={(e) => onSet({ title: e.target.value })} error={tried && ticked.title.trim() === "" ? t("estimates.lacks.title") : undefined} />
        <Tick on={ticked.part} onChange={(part) => onSet({ part })} label={rich("estimates.findings.part", { part: <bdi>{title}</bdi> })} sub={t("estimates.partState.new")} />
        {read.prices && (ticked.part || (pack === undefined)) ? <TextField label={t(yes(read.shop["prices_with_tax"] ?? true) ? "estimates.priceWith" : "estimates.priceWithout")} hint={t("estimates.findings.priceHint")} inputMode="decimal" mono value={ticked.price} onChange={(e) => onSet({ price: e.target.value })} error={ticked.price.trim() !== "" && amountIn(ticked.price) === null ? t("refused.value") : undefined} /> : null}
        <SelectField
          label={t("estimates.type.work")}
          value={ticked.work}
          onChange={(e) => onSet({ work: e.target.value as Ticked["work"] })}
          options={[{ value: "none", label: t("estimates.findings.noWork") }, ...read.packages.map((p) => ({ value: `p${p.id}`, label: p.name })), { value: "words", label: t("estimates.findings.otherWork") }]}
          hint={pack === undefined ? undefined : read.prices && pack.price !== null ? rich("estimates.findings.fromPackage", { sum: <Money of={pack.price} /> }) : t("estimates.findings.fromPackages")}
        />
        {ticked.work === "words" ? <TextField label={t("estimates.findings.whichWork")} value={ticked.words} maxLength={200} onChange={(e) => onSet({ words: e.target.value })} error={tried && ticked.words.trim() === "" ? t("estimates.findings.noWords") : undefined} /> : null}
        <Btn kind="quiet" icon="undo-2" onClick={() => onSet(null)}>{t("estimates.findings.off")}</Btn>
      </div>
    );
  }
  return (
    <section className={classes("card es-finding", ticked !== null && "on")}>
      <div className="about_">
        <Picture port={port} photos={finding["photos"]} type="check" label={title} className="big" />
        <div className="grow col">
          <div className="row wrap between"><b className="name">{title}</b>{str(finding["urgency"]) !== null ? <UrgencyChip urgency={finding["urgency"] as "safety"} /> : null}</div>
          {body.trim() === title ? null : <span className="mut">{body}</span>}
        </div>
      </div>
      {foot}
    </section>
  );
}
