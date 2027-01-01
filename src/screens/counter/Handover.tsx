/** Handing over: what goes back, who takes it, how it is paid. Three questions side by side, and one button. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Faces, Money, StateChip, Tag, type JobState } from "../../components/job.tsx";
import { ScanField } from "../../components/Scan.tsx";
import { Loading, NotRead, Offline } from "../../components/States.tsx";
import { Btn, classes, Empty, Icon, Mono, Pick, Say, TextArea, TextField, Tick, type IconName } from "../../components/ui.tsx";
import { idOf, byId, num, str, wordsIn, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { formatFor } from "../../i18n/format.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { NoTaxNumber } from "../../components/tax.tsx";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { cents, handOver, monthsOf, newProgress, openLines, owedBy, readHanding, receiptUsed, today, warrantyEnd, type HandPlan, type HandProgress, type Handing, type StaffPort, type Unsafe, type Way } from "../../staff/ports/counter.ts";
import { transferTo } from "../../staff/ports/setup.ts";
import { changed, goStaff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { useTheirWords } from "../estimates/shared.tsx";
import { Marks } from "../workshop/AsTaken.tsx";
import { LaterList } from "../workshop/Later.tsx";
import { InIts } from "../money/parts.tsx";
import { Strip } from "../workshop/parts.tsx";
import { Failed, ItemPicture, paintIn, scanned, SignaturePad, useSaving, type Written } from "./parts.tsx";

const WAYS = [["till_receipt", "receipt"], ["card", "credit-card"], ["bank_transfer", "landmark"], ["not", "minus"]] as const satisfies readonly (readonly [Way, IconName])[];
const PROOFS = [["slip", "scan-barcode"], ["known", "user-round"], ["id_seen", "scroll-text"]] as const satisfies readonly (readonly [HandPlan["proof"], IconName])[];
const OLD = ["given", "disposed", "none"] as const;

interface Done {
  at: string;
  jobs: readonly Row[];
  until: string | null;
  invoice: string | null;
  invoiceId: string | null;
  email: string | null;
}
export default function Handover({ port, rest }: ScreenProps) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const version = useStaff((s) => s.version);
  const [done, setDone] = useState<Done | null>(null);
  const read = useAsync(async () => {
    const h = rest === null ? null : await readHanding(port, rest);
    return { h, kinds: byId(await port.rows("kinds")) };
  }, [port, rest, version]);
  if (done !== null) return <Over port={port} done={done} />;
  if (read.status === "error") return <Page title={t("counter.handover.title")}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={t("counter.handover.title")}><Loading /></Page>;
  const { h, kinds } = read.value;
  if (h === null) return <Middle port={port} title={t("counter.handover.title")} sub={rest === null ? t("counter.hand.scanFirst") : t("refused.gone")} />;
  const no = String(h.job["number"]);
  if (h.handover !== null) {
    return <Middle port={port} job={h.job} title={t("counter.hand.already")} sub={rich("counter.hand.alreadySub", { t: f.when(String(h.handover["created_at"])), who: str(h.handover["by_name"]) ?? "–" })} />;
  }
  if (h.job["state"] !== "ready") {
    const promised = str(h.job["promised_at"]);
    const checks = num(h.job["open_checks"]) ?? 0;
    return (
      <Middle
        port={port}
        job={h.job}
        title={t("counter.hand.notReady", { no, state: t(`job.state.${h.job["state"] as JobState}`) })}
        sub={
          <>
            {promised === null ? null : rich("counter.hand.promised", { t: <b>{f.when(promised)}</b> })} {checks > 0 ? t("counter.hand.checks", { n: checks }) : null}
          </>
        }
        act={<Btn kind="main" size="big" onClick={() => goStaff("job", String(h.job["id"]))}>{t("counter.openJob")}</Btn>}
      />
    );
  }
  return <Hand key={String(h.job["id"])} port={port} h={h} kinds={kinds} onDone={setDone} />;
}

/** A page with one thing to say, and the field for the next label. */
function Middle({ port, job, title, sub, act }: { port: StaffPort; job?: Row; title: ReactNode; sub: ReactNode; act?: ReactNode }) {
  const { t, comma } = useI18n();
  const [text, setText] = useState("");
  return (
    <Page className="c-middle" title={title}>
      {job === undefined ? null : (
        <div className="row wrap c-which">
          <Tag no={String(job["number"])} big />
          <span>{str(job["public_title"])}{str(job["customer_short"]) === null ? null : <>{comma}<bdi>{str(job["customer_short"])}</bdi></>}</span>
          <StateChip state={job["state"] as JobState} />
        </div>
      )}
      <p className="c-say">{sub}</p>
      {act}
      <div className="c-next">
        <ScanField big label={t("counter.hand.scanAnother")} value={text} onChange={setText} onEnter={scanned(port, t)} />
      </div>
    </Page>
  );
}
/** It is done, in letters read from a step away, and the next label can be scanned at once. */
function Over({ port, done }: { port: StaffPort; done: Done }) {
  const { t, rich, list } = useI18n();
  const f = useFormat();
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector("input")?.focus(), []);
  return (
    <Page className="c-middle c-over" title={rich("counter.hand.done", { t: f.time(done.at) })}>
      <div className="row wrap c-which">
        {done.jobs.map((j) => <Tag key={String(j["id"])} no={String(j["number"])} big />)}
        <span>{list(done.jobs.map((j) => str(j["public_title"]) ?? ""))}</span>
      </div>
      <p className="c-say">
        {done.until === null ? null : rich("counter.hand.warranty", { d: <b>{f.date(done.until)}</b> })}{" "}
        {done.invoiceId === null ? null : <button type="button" className="c-link" onClick={() => goStaff("invoice", done.invoiceId!)}>{t("counter.hand.toInvoice")}</button>}{" "}
        {done.invoice === null ? null : done.email === null ? rich("counter.hand.invoiceMade", { n: done.invoice }) : rich("counter.hand.invoiceSent", { n: done.invoice, e: done.email })}
      </p>
      <div className="c-next" ref={box}>
        <span className="c-h2">{t("counter.hand.next")}</span>
        <ScanField big listen label={t("counter.hand.scanNext")} value={text} onChange={setText} onEnter={scanned(port, t)} />
      </div>
    </Page>
  );
}

function Hand({ port, h, kinds, onDone }: { port: StaffPort; h: Handing; kinds: Map<string, Row>; onDone: (done: Done) => void }) {
  const { t, rich, locale, list } = useI18n();
  const f = useFormat();
  const { team, person, shop } = useStaff((s) => s);
  const many = h.jobs.length > 1;
  const [ticked, setTicked] = useState<readonly string[]>(() => h.jobs.map((j) => String(j["id"])));
  const [other, setOther] = useState(false);
  const [name, setName] = useState("");
  const [proof, setProof] = useState<HandPlan["proof"]>("slip");
  const [old, setOld] = useState<HandPlan["oldParts"] | null>(null);
  const [way, setWay] = useState<Way | null>(null);
  const [receipt, setReceipt] = useState("");
  const [words, setWords] = useState<Record<string, string>>({});
  const [used, setUsed] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [who, setWho] = useState<string | null>(person);
  const [back, setBack] = useState<Record<string, boolean>>({});
  const [signing, setSigning] = useState(false);
  const [written, setWritten] = useState(false);
  const pad = useRef<Written | null>(null);
  const hold = useCallback((p: Written) => {
    pad.current = p;
  }, []);
  const progress = useRef<HandProgress>(newProgress());
  const saving = useSaving();

  const theirs = useTheirWords(h.job);
  const jobs = h.jobs.filter((j) => ticked.includes(String(j["id"])));
  const lines = jobs.flatMap((j) => openLines(h.lines.get(String(j["id"]))).map((line) => ({ line, job: j })));
  const fees = jobs.flatMap((j) => (h.fees.has(String(j["id"])) ? [h.fees.get(String(j["id"]))!] : []));
  const total = owedBy(jobs, h.drop, h.fees);
  const already = h.invoices.filter((i) => cents(i["balance"]) > 0);
  const tax = (lines.reduce((n, l) => n + cents(l.line["tax"]), 0) + already.reduce((n, i) => n + (cents(i["balance"]) === cents(i["total"]) ? cents(i["tax"]) : 0), 0)) / 100;
  const declined = jobs.length > 0 && jobs.every((j) => j["outcome"] === "declined" || j["outcome"] === "returned_as_is" || j["outcome"] === "not_repairable");
  const nothing = total <= 0;
  const paid = nothing && h.paid !== null && h.invoices.length > 0;
  // With nothing new to bill, what is open or paid is in the currency its invoice was made in.
  const itsCurrency = lines.length + fees.length > 0 ? null : str((already[0] ?? h.invoices[0])?.["currency"]);
  const due = itsCurrency === null ? f : formatFor(locale, f.zone, itsCurrency);
  const buyer = str(h.person?.["name"]) ?? str(h.job["customer_short"]) ?? "";
  const email = str(h.person?.["email"]);
  const all = jobs.flatMap((j) => (h.stays.get(String(j["id"])) ?? []).filter((a) => str(a["given_back_at"]) === null));

  // How it came in: somebody who says a scratch is new is shown the picture.
  const later = jobs.flatMap((j) => h.later.get(String(j["id"])) ?? []);
  const asTaken = jobs.flatMap((j) => h.photos.get(String(j["id"])) ?? []).map((p) => port.fileUrl(p)).filter((u) => u !== null);
  const marks = jobs.flatMap((j) => h.marks.get(String(j["id"])) ?? []);

  // The words begin with what the bench wrote; whoever hands it over may say more.
  const wordsOf = (u: Unsafe): string => words[u.id] ?? t(u.note === null ? "counter.hand.unsafe" : "counter.hand.unsafeNote", { x: wordsIn(u.what, locale), note: u.note ?? "" });
  const unsafe = jobs.flatMap((j) => h.unsafe.get(String(j["id"])) ?? []);
  const toldOf = (j: Row): string[] => (h.unsafe.get(String(j["id"])) ?? []).map((u) => wordsOf(u).trim());
  const loose = all.filter((a) => back[String(a["id"])] !== false);

  const lacks: string[] = [];
  if (jobs.length === 0) lacks.push(t("counter.hand.lackItem"));
  if (unsafe.some((u) => wordsOf(u).trim() === "")) lacks.push(t("counter.hand.lackSafety"));
  if (other && name.trim() === "") lacks.push(t("counter.hand.lackName"));
  if (!declined && old === null) lacks.push(t("counter.hand.lackOld"));
  if (!nothing && way === null) lacks.push(t("counter.hand.lackWay"));
  if (!nothing && way === "till_receipt" && (receipt.trim() === "" || used !== null)) lacks.push(t("counter.hand.lackReceipt"));
  if (!nothing && way === "not" && reason.trim() === "") lacks.push(t("counter.hand.lackReason"));
  if (!nothing && way === "not" && who === null) lacks.push(t("counter.hand.lackWho"));

  const go = () => {
    if (lacks.length > 0) return;
    void saving.run(async () => {
      if (!nothing && way === "till_receipt" && progress.current.invoice === undefined) {
        const on = await receiptUsed(port, receipt);
        if (on !== null) return setUsed(on);
      }
      const plan: HandPlan = {
        jobs, way: nothing ? null : way, receipt, reason: way === "bank_transfer" ? t("counter.hand.byTransfer") : reason, staffId: who, isCustomer: !other, collectedBy: name, proof, oldParts: old ?? "none",
        signature: signing && written ? ((await pad.current?.picture()) ?? null) : null, feeTitle: theirs.t("money.checkFee"), back: loose.map((a) => String(a["id"])), told: new Map(jobs.map((j) => [String(j["id"]), toldOf(j)])),
      };
      let made: Row[];
      try {
        made = await handOver(port, h, plan, progress.current);
      } catch (error) {
        // The receipt went onto another invoice while this page was open.
        if (progress.current.step === "payment" && refusalOf(error)?.column === "till_receipt_no") return setUsed((await receiptUsed(port, receipt)) ?? "");
        // Another device was quicker: that is what they read, not which value Adminium refused.
        const gone = refusalOf(error) !== null && (await Promise.all(jobs.map((j) => port.row("jobs", String(j["id"]))))).some((j) => j?.["state"] !== "ready");
        throw gone ? Object.assign(new Error("handed over meanwhile"), { status: 409, code: "STATE_MOVED", details: null }) : error;
      }
      const day = today(port);
      const until = made.length === 0 ? null : jobs.flatMap((j) => (h.lines.get(String(j["id"])) ?? []).map((l) => warrantyEnd(day, monthsOf(l)))).filter((x): x is string => x !== null && x > day).sort().at(-1) ?? null;
      onDone({ at: new Date(port.now()).toISOString(), jobs, until: declined ? null : until, invoice: str(progress.current.invoice?.["number"]) ?? (paid ? str(h.invoices[0]!["number"]) : null), invoiceId: idOf(progress.current.invoice?.["id"]) ?? (paid ? idOf(h.invoices[0]!["id"]) : null), email: h.mails === false ? null : email });
      changed();
    });
  };
  const offline = saving.failed && refusalOf(saving.error) === null;
  const step = progress.current.step;
  const half = saving.failed && (progress.current.invoice !== undefined || (progress.current.paid?.length ?? 0) > 0);

  const picture = (j: Row, w: number | string, ht: number) => <ItemPicture src={port.fileUrl(h.items.get(String(j["item_id"]))?.["photo"])} icon={str(kinds.get(String(j["kind_id"]))?.["icon"]) ?? undefined} colour={paintIn(t, j["public_title"])} label={str(j["public_title"]) ?? ""} w={w} h={ht} />;
  const goes = (
    <section className="card c-q1">
      <h2>{t("counter.hand.goes")}</h2>
      {many ? (
        <ul className="c-lines">
          {h.jobs.map((j) => {
            const id = String(j["id"]);
            return (
              <li key={id} className="row">
                <div className="grow"><Tick on={ticked.includes(id)} onChange={(on) => setTicked(on ? [...ticked, id] : ticked.filter((x) => x !== id))} label={<><b className="who">{str(j["public_title"])}</b><Tag no={String(j["number"])} /></>} /></div>
                {picture(j, 68, 52)}
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          {picture(h.job, "100%", 180)}
          <div className="row wrap c-gap">
            <b className="who grow">{str(h.job["public_title"])}</b>
            <Tag no={String(h.job["number"])} />
          </div>
        </>
      )}
      {asTaken.length + marks.length === 0 ? null : (
        <div className="c-gap col tight_">
          <span className="lbl">{t("workshop.taken")}</span>
          {asTaken.length === 0 ? null : <Strip urls={asTaken} mine={[]} />}
          {marks.length === 0 ? null : <Marks marks={marks} />}
        </div>
      )}
      {later.length === 0 ? null : <div className="c-gap col tight_"><span className="lbl">{t("workshop.later")}</span><LaterList port={port} rows={later} /></div>}
      {all.map((a) => <Tick key={String(a["id"])} on={back[String(a["id"])] !== false} onChange={(on) => setBack({ ...back, [String(a["id"])]: on })} label={str(a["what"])} sub={t("counter.hand.giveBack")} />)}
      {unsafe.map((u) => (
        <div key={u.id} className="c-gap col tight_">
          <Say tone="warn" icon="shield-alert" title={t("counter.hand.unsafeTitle", { x: wordsIn(u.what, locale) })}>{t("counter.hand.unsafeSub")}</Say>
          <TextArea label={t("counter.hand.unsafeSay")} maxLength={300} value={wordsOf(u)} onChange={(e) => setWords({ ...words, [u.id]: e.target.value })} />
        </div>
      ))}
      {declined ? (
        <div className="c-gap"><Say tone="n" icon="undo-2" title={t("counter.hand.notRepaired")}>{jobs.some((j) => j["outcome"] === "declined") ? t("counter.hand.allDeclined") : null}</Say></div>
      ) : (
        <fieldset className="c-gap">
          <legend className="lbl">{t("counter.hand.old")}</legend>
          <div className="c-olds">{OLD.map((o) => <Pick key={o} on={old === o} onPick={() => setOld(o)}>{t(`counter.hand.old.${o}`)}</Pick>)}</div>
        </fieldset>
      )}
    </section>
  );
  const takes = (
    <section className="card c-q2">
      <h2>{t("counter.hand.takes")}</h2>
      <div className="stack col tight_" role="group" aria-label={t("counter.hand.takes")}>
        <Pick on={!other} icon="user-round" onPick={() => setOther(false)}><bdi>{buyer === "" ? t("counter.hand.customer") : buyer}</bdi></Pick>
        <Pick on={other} icon="users-round" onPick={() => setOther(true)}>{t("counter.hand.other")}</Pick>
      </div>
      {other ? <div className="c-gap"><TextField label={t("counter.new.name")} autoFocus autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></div> : null}
      <fieldset className="c-gap">
        <legend className="lbl">{t("counter.hand.know")}</legend>
        <div className="stack col tight_">{PROOFS.map(([p, icon]) => <Pick key={p} on={proof === p} icon={icon} onPick={() => setProof(p)}>{t(`counter.hand.proof.${p}`)}</Pick>)}</div>
      </fieldset>
      <div className="c-gap">
        {signing ? <SignaturePad height={130} onWritten={setWritten} hold={hold} /> : <Btn kind="quiet" icon="signature" onClick={() => setSigning(true)}>{t("counter.hand.sign")}</Btn>}
      </div>
    </section>
  );
  const sums = (
    <>
      <ul>
        {lines.map(({ line, job }) => (
          <li key={String(line["id"])} className="row c-line">
            <span className="grow">{str(line["title"])} {many ? <span className="sub sm"><Mono>{str(job["number"])}</Mono></span> : null}</span>
            <Mono>{f.money(num(line["gross"]) ?? 0)}</Mono>
          </li>
        ))}
        {fees.map((s, i) => <li key={i} className="row c-line"><span className="grow">{t("counter.hand.checkFee")}</span><Mono>{f.money(s)}</Mono></li>)}
        {already.map((i) => <li key={String(i["id"])} className="row c-line"><button type="button" className="c-link grow" onClick={() => goStaff("invoice", String(i["id"]))}>{rich("counter.hand.openInvoice", { n: String(i["number"]) })}</button><InIts invoice={i}><Money of={i["balance"]} /></InIts></li>)}
        {paid ? jobs.flatMap((j) => (h.lines.get(String(j["id"])) ?? []).filter((l) => yes(l["billed"])).map((l) => <li key={String(l["id"])} className="row c-line"><span className="grow">{str(l["title"])}</span><Mono>{due.money(num(l["gross"]) ?? 0)}</Mono></li>)) : null}
      </ul>
      <div className="c-total">
        <span className="grow mut sm">{tax > 0 ? rich("counter.vatIn", { v: due.money(tax) }) : null}</span>
        <span className="c-sum"><bdi>{due.money(paid ? (num(h.invoices[0]!["total"]) ?? 0) : total)}</bdi></span>
      </div>
    </>
  );
  const money = (
    <section className="card c-q3">
      <h2>{t(nothing ? "counter.hand.money" : "counter.hand.how")}</h2>
      {nothing && !paid ? (
        <div className="col">
          <span className="c-sum"><bdi>{f.money(0)}</bdi></span>
          <p>{t(declined ? "counter.hand.noFee" : "counter.hand.nothing")}</p>
        </div>
      ) : (
        sums
      )}
      {paid ? <div className="c-gap"><Say tone="pos" icon="circle-check" title={rich(h.paid!["way"] === "online" ? "counter.hand.paidLink" : "counter.hand.paidAt", { t: f.when(String(h.paid!["paid_at"])) })}>{rich("counter.hand.nothingMore", { n: String(h.invoices[0]!["number"]) })}</Say></div> : null}
      {lines.length + fees.length > 0 ? <NoTaxNumber port={port} /> : null}
      {nothing ? null : (
        <>
          <div className="c-ways" role="group" aria-label={t("counter.hand.how")}>
            {WAYS.filter(([w]) => w !== "bank_transfer" || transferTo(shop) !== null).map(([w, icon]) => <Pick key={w} on={way === w} icon={icon} onPick={() => { setWay(w); saving.clear(); }}>{t(`counter.way.${w}`)}</Pick>)}
          </div>
          {way === "till_receipt" ? (
            <div className="c-gap c-receipt">
              <TextField mono inputMode="numeric" autoFocus autoComplete="off" label={t("counter.receiptNo")} value={receipt} error={used === null ? undefined : used === "" ? t("counter.hand.usedPlain", { a: receipt }) : t("counter.hand.used", { a: receipt, b: used })} onChange={(e) => { setReceipt(e.target.value); setUsed(null); }} onKeyDown={(e) => { if (e.key === "Enter") go(); }} />
            </div>
          ) : null}
          {way === "not" ? (
            <div className="col c-gap">
              <TextField label={t("counter.hand.why")} value={reason} autoFocus onChange={(e) => setReason(e.target.value)} />
              <Faces counter team={team} value={who} onPick={setWho} />
              <Say tone="warn" icon="triangle-alert">{t("counter.hand.lien")}</Say>
            </div>
          ) : way === "bank_transfer" ? <div className="c-gap"><Say tone="n" icon="landmark">{t("counter.hand.transferSub")}</Say></div> : null}
          <p className="sm mut row c-gap"><Icon name="file-text" /><span>{email === null ? t("counter.hand.invoiceNoMail") : h.mails === false ? t("counter.hand.invoiceNoServer") : rich("counter.hand.invoiceWill", { e: email })}</span></p>
        </>
      )}
    </section>
  );
  const wayWords = nothing ? (paid ? t("counter.hand.isPaid") : t("counter.today.nothingToPay")) : way === null ? "" : t(`counter.way.${way}`);
  return (
    <Page
      className="c-hand"
      title={many ? t("counter.hand.titleMany", { no: str(h.drop?.["number"]) ?? "" }) : t("counter.handover.title")}
      sub={many ? t("counter.hand.ticked", { a: jobs.length, n: h.jobs.length }) : undefined}
      act={
        <>
          <span className={classes("grow c-readback", lacks.length > 0 && "mut")} aria-live="polite">
            {lacks.length > 0 ? t("counter.hand.open", { x: list(lacks) }) : (
              <>
                <b><bdi>{other ? name : buyer}</bdi></b>
                <br />
                {[jobs.length > 1 ? t("counter.intake.items", { n: jobs.length }) : list([str(jobs[0]?.["public_title"]), ...loose.map((a) => str(a["what"]))].filter((x): x is string => x !== null)), nothing ? null : due.money(total), wayWords].filter((x) => x !== null && x !== "").join(" · ")}
              </>
            )}
          </span>
          <Btn kind="main" size="big" icon={half ? "rotate-ccw" : "handshake"} className="c-done" busy={saving.busy} disabled={lacks.length > 0} onClick={go}>{half ? t("common.tryAgain") : jobs.length > 1 ? t("counter.hand.goMany", { n: jobs.length }) : t("counter.hand.go")}</Btn>
        </>
      }
    >
      {half ? (
        <Say tone="danger" icon="circle-x" title={t(step === "payment" ? "counter.hand.halfPayment" : "counter.hand.halfItem")}>{t(offline ? "counter.hand.halfOffline" : "counter.hand.halfSub", { n: str(progress.current.invoice?.["number"]) ?? "" })}</Say>
      ) : offline ? <Offline onRetry={go} /> : null}
      {offline ? null : <Failed saving={saving} />}
      {h.jobs.length === 0 ? <Empty>{t("refused.gone")}</Empty> : (
        <div className="c-hands">
          {goes}
          {takes}
          {money}
        </div>
      )}
    </Page>
  );
}
