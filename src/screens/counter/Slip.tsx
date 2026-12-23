/** Drop-off, the last page: the slip for the customer and a label for each item, printed together with one press. */
import { useEffect, useRef, useState } from "react";

import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Choose, Empty, Mono, Say, Segments, TextField } from "../../components/ui.tsx";
import { num, str, theirTitle, yes, type Row } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import { CopyPageLink } from "../../components/PageLink.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { isMail, isPhone, readTaken, type StaffPort, type Taken } from "../../staff/ports/counter.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { useTheirWords } from "../estimates/shared.tsx";
import { DropSteps, Failed, useLast, useSaving } from "./parts.tsx";
import { OFFERED, type Damage } from "./Photos.tsx";
import { Qr } from "./Qr.tsx";

type Size = "a5" | "roll";
const KEPT = "repairs-slip";
const keptSize = (): Size => {
  try {
    return globalThis.localStorage?.getItem(KEPT) === "roll" ? "roll" : "a5";
  } catch {
    return "a5";
  }
};

export default function Slip({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const read = useAsync(() => (rest === null ? Promise.resolve(null) : readTaken(port, rest)), [port, rest]);
  const taken = useLast(read.status === "ready" ? read.value : null);
  if (taken !== null && taken.jobs.length > 0) return <Papers port={port} taken={taken} reload={read.reload} />;
  return <Page title={t("counter.slip.title")}>{read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "loading" ? <Loading /> : <Empty act={<Btn onClick={() => goStaff("photos")}>{t("counter.photos.all")}</Btn>}>{t("refused.gone")}</Empty>}</Page>;
}

function Papers({ port, taken, reload }: { port: StaffPort; taken: Taken; reload: () => void }) {
  const { t } = useI18n();
  const { shop, texts } = useStaff((s) => s);
  const [size, setSize] = useState<Size>(keptSize);
  const [what, setWhat] = useState<"both" | "label">("both");
  const [mail, setMail] = useState(false);
  const [printed, setPrinted] = useState(false);
  const email = str(taken.person?.["email"]) ?? "";
  const phone = str(taken.person?.["phone"]) ?? "";
  const [way, setWay] = useState<"mail" | "text">(texts && taken.drop["channel"] === "text" ? "text" : "mail");
  const [to, setTo] = useState(way === "mail" ? email : phone);
  const [tried, setTried] = useState(false);
  const saving = useSaving();
  const press = useRef(0);
  const [turn, setTurn] = useState(0);
  const id = String(taken.drop["id"]);
  const many = taken.jobs.length > 1;
  // Only once the right papers are on the page.
  useEffect(() => {
    if (turn === 0 || press.current === turn) return;
    press.current = turn;
    window.print?.();
    setPrinted(true);
  }, [turn]);
  const print = (which: "both" | "label") => {
    setWhat(which);
    setTurn((n) => n + 1);
    if (which === "both") void saving.run(async () => void (await port.update("drop_offs", id, { slip_printed_at: new Date(port.now()).toISOString() })));
  };
  const bad = way === "mail" ? !isMail(to) : !isPhone(to);
  const send = () => {
    if (bad) return setTried(true);
    void saving.run(async () => {
      const person = str(taken.person?.["id"]);
      const column = way === "mail" ? "email" : "phone";
      if (person !== null && to.trim() !== (way === "mail" ? email : phone)) await port.update("people", person, { [column]: to.trim(), ...(way === "text" ? { text_ok: true } : {}) });
      await port.update("drop_offs", id, { channel: way });
      const [first] = taken.jobs;
      if (first!["channel"] !== way) await port.update("jobs", String(first!["id"]), { channel: way });
      // The same mail as after every drop-off, with the link to the page.
      await port.update("jobs", String(first!["id"]), { link_again_at: new Date(port.now()).toISOString() });
      tell(t("counter.slip.sent", { to: to.trim() }));
      reload();
      print("label");
    });
  };
  const finish = () => {
    changed();
    goStaff("today");
  };
  const labels = taken.jobs.map((j) => <Label key={String(j["id"])} job={j} />);
  const slip = <SlipPaper taken={taken} shop={shop} size={size} currency={port.currency()} />;
  return (
    <Page
      className="c-flow c-slip"
      title={<bdi>{str(taken.person?.["name"]) ?? str(taken.jobs[0]!["customer_short"])}</bdi>}
      sub={<Mono>{str(taken.drop["number"])}</Mono>}
      actions={<DropSteps at={4} />}
      act={
        mail ? (
          <>
            <Btn size="big" icon="printer" onClick={() => setMail(false)}>{t("counter.slip.afterAll")}</Btn>
            <span className="grow" />
            <Btn kind={printed ? "main" : "quiet"} size="big" onClick={finish}>{t(printed ? "counter.slip.finish" : "counter.slip.without")}</Btn>
            {printed ? null : <Btn kind="main" size="big" icon="send" busy={saving.busy} onClick={send}>{t("counter.slip.send")}</Btn>}
          </>
        ) : (
          <>
            <Btn size="big" icon="mail" onClick={() => { setMail(true); setPrinted(false); }}>{t(texts ? "counter.slip.byMail" : "counter.slip.mailOnly")}</Btn>
            <span className="grow" />
            <Btn kind={printed ? "plain" : "quiet"} size="big" onClick={printed ? () => print("both") : finish}>{t(printed ? "counter.slip.again" : "counter.slip.without")}</Btn>
            <Btn kind="main" size="big" className="c-wide" icon={printed ? "check" : "printer"} onClick={printed ? finish : () => print("both")}>{printed ? t("counter.slip.finish") : many ? t("counter.slip.printMany", { n: taken.jobs.length }) : t("counter.slip.print")}</Btn>
          </>
        )
      }
    >
      <Failed saving={saving} />
      <div className="c-papers">
        <div className={mail ? "c-desk off" : "c-desk"}>
          <Segments<Size>
            label={t("counter.slip.size")}
            value={size}
            list={[{ value: "a5", label: "A5" }, { value: "roll", label: "80 mm" }]}
            onPick={(next) => {
              setSize(next);
              try {
                globalThis.localStorage?.setItem(KEPT, next);
              } catch {
                // no storage: for this page
              }
            }}
          />
          {slip}
        </div>
        <div className="col">
          <Card title={many ? t("counter.slip.labels", { n: labels.length }) : t("counter.slip.label")}>
            <div className="col">
              <div className={many ? "c-labels many" : "c-labels"}>{labels}</div>
              <p className="sm mut">{t("counter.slip.labelSub")}</p>
            </div>
          </Card>
          {mail ? (
            <Card title={t("counter.slip.noPaper")}>
              <div className="col">
                <p>{t(way === "mail" ? "counter.slip.noPaperSub" : "counter.slip.noPaperText")}</p>
                {texts ? <Choose list={[{ value: "mail", label: t("counter.mail"), icon: "mail" }, { value: "text", label: t("counter.text"), icon: "message-square" }]} value={way} onPick={(v) => { setWay(v); setTo(v === "mail" ? email : phone); }} /> : null}
                <TextField label={t(way === "mail" ? "counter.mailAddress" : "counter.phone")} value={to} error={tried && bad ? t(way === "mail" ? "counter.new.badMail" : "counter.new.short") : undefined} onChange={(e) => setTo(e.target.value)} />
                {way === "text" ? <p className="sm mut">{t("counter.new.ask")}</p> : null}
                <p className="sm mut">{t("counter.slip.labelStill")}</p>
              </div>
            </Card>
          ) : null}
          <CopyPageLink port={port} dropOff={id} />
          {printed ? <Say tone="n" icon="printer" title={t("counter.slip.nothing")}>{t("counter.slip.nothingSub")}</Say> : null}
        </div>
      </div>
      <div className="c-print" aria-hidden="true">
        {what === "both" ? slip : null}
        {labels}
      </div>
    </Page>
  );
}

/** What goes home with the customer. Black on white in either look: it is paper. */
export function SlipPaper({ taken, shop, size, currency }: { taken: Taken; shop: Row; size: Size; currency: string }) {
  // In the customer's language, whatever this page speaks.
  const { t, rich, locale } = useTheirWords(taken.jobs[0] ?? null);
  const mine = useI18n();
  // Tapped in the shop's language, read by the customer in theirs; what somebody typed stands as it is.
  const theirs = (word: unknown): string => { const key = OFFERED.find((k) => mine.t(k) === word); return key === undefined ? String(word) : t(key); };
  const { zone } = useFormat();
  const f = formatFor(locale, zone, currency);
  const list = (rows: readonly string[]) => new Intl.ListFormat(locale, { type: "unit", style: "short" }).format(rows);
  const { jobs, drop, signed } = taken;
  const of = <V,>(map: Map<string, V[]>, j: Row): V[] => map.get(String(j["id"])) ?? [];
  const marks = jobs.flatMap((j) => of(taken.marks, j).map((m) => `${t(`counter.damage.${m["what"] as Damage}`)} · ${theirs(m["place"])}`));
  const stays = jobs.flatMap((j) => of(taken.stays, j).map((s) => theirs(s["what"])));
  const faults = [...new Set(jobs.map((j) => str(j["fault"])).filter((x): x is string => x !== null))];
  const [first] = jobs;
  const by = str(first?.["promised_at"]);
  const limit = num(first?.["limit_amount"]);
  const fee = num(first?.["check_fee_agreed"]);
  const lines = jobs.flatMap((j) => of(taken.lines, j));
  const number = str(drop["number"]) ?? "";
  return (
    <article className={size === "a5" ? "c-paper a5" : "c-paper roll"}>
      <header>
        <div>
          <b className="shop">{str(shop["shop_name"])}</b>
          <div>{[str(shop["street"]), str(shop["city"])].filter((x) => x !== null).join(", ")}</div>
          <div className="m">{str(shop["phone"])}</div>
          <div className="no">{number}</div>
          <div>{rich("counter.slip.taken", { d: `${f.day(String(drop["created_at"]))}, ${f.time(String(drop["created_at"]))}` })}</div>
        </div>
        <Qr text={number} size={size === "a5" ? 132 : 150} />
      </header>
      <h2>{t("counter.slip.items")}</h2>
      {jobs.map((j) => <div key={String(j["id"])}><span className="m">{str(j["number"])}</span> {theirTitle(j)}</div>)}
      {faults.map((x) => <div key={x}>{t("counter.slip.told")}: <q>{x}</q></div>)}
      <h2>{t("counter.slip.damage")}</h2>
      <div>{marks.length === 0 ? t("counter.slip.none") : list(marks)}</div>
      <h2>{t("counter.slip.stays")}</h2>
      <div>{stays.length === 0 ? t("counter.slip.onlyItem") : list(stays)}</div>
      <h2>{t("counter.slip.agreed")}</h2>
      {by === null ? null : <div>{rich("counter.slip.ready", { d: <b>{f.when(by)}</b> })}</div>}
      {limit === null ? null : <div>{rich("counter.slip.limit", { s: <b>{f.money(limit)}</b> })}</div>}
      {fee === null ? null : <div>{rich("counter.slip.fee", { s: <b>{f.money(fee)}</b> })}</div>}
      {lines.map((l) => <div key={String(l["id"])}>{str(l["title"])}: <b>{f.money(num(l["gross"]) ?? num(l["price"]) ?? 0)}</b></div>)}
      {jobs.some((j) => yes(j["code_refused"])) ? <div>{t("counter.slip.noCode")}</div> : null}
      {str(signed?.["signed_terms"]) === null ? null : <div>{t("counter.slip.terms", { v: str(signed!["signed_terms"])! })}</div>}
      <p className="end">{t("counter.slip.bring")}</p>
    </article>
  );
}
/** 62 × 29 mm: the job's number, what it is, and its day. No name: it hangs where others read it. */
export function Label({ job }: { job: Row }) {
  const f = useFormat();
  const by = str(job["promised_at"]);
  const no = str(job["number"]) ?? "";
  return (
    <article className="c-label">
      <Qr text={no} size="var(--qr)" />
      <div>
        <div className="no">{no}</div>
        <b>{str(job["public_title"])}</b>
        {by === null ? null : <div>{f.day(by)}</div>}
      </div>
    </article>
  );
}
