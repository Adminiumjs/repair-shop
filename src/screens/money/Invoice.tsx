/** An invoice from a job: what is billed, to whom, and the sum. Once it is out it is only looked at, paid, or taken back whole. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { StateChip, SumBox, Tag, type JobState } from "../../components/job.tsx";
import { Failed, useEvery, useKept, useSaving } from "../../components/saving.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { Loading, NotRead, Offline, SaidList, mendOf } from "../../components/States.tsx";
import { Btn, Card, classes, Empty, Icon, IconBtn, Mono, Pick, Say, SelectField, TextArea, TextField, Tick } from "../../components/ui.tsx";
import { num, str, yes, type Row } from "../../data/rows.ts";
import { typed } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { NoTaxNumber } from "../../components/tax.tsx";
import { Page } from "../../staff/Frame.tsx";
import { newKey, refusalOf, type Checked, type Said, type StaffPort } from "../../staff/port.ts";
import { cents, priceIn } from "../../staff/ports/counter.ts";
import { buyerOf, checkBill, INVOICES, isVoid, keepBuyer, leftOf, mayTakeOff, moneyTill, newPress, openOf, ratesLeft, readBilling, readIssued, stillTied, takeBack, takeOff, taxIn, tickedAtFirst, toGiveBack, tooManyRates, townOf, undoPayment, type BillLine, type Billing, type Buyer, type Issued, type Press } from "../../staff/ports/money.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { useTheirWords } from "../estimates/shared.tsx";
import { countriesIn } from "../setup/sections.ts";
import { CreditPaper, Paper } from "./Paper.tsx";
import { ForWhat, roomAt, WHOLE } from "./ForWhat.tsx";
import { byRate, InIts, Line, lineIcon, Picture, rateOf, useHeld, wayIcon, wayOf } from "./parts.tsx";

export default function Invoice({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const job = /^job-(.+)$/.exec(rest ?? "")?.[1];
  if (rest === null) return <Page title={t("money.invoice.title")}><Empty act={<Btn icon="search" onClick={() => goStaff("ready")}>{t("money.toList")}</Btn>}>{t("money.inv.none")}</Empty></Page>;
  return job !== undefined ? <Drafted key={rest} port={port} jobId={job} /> : <Out key={rest} port={port} id={rest} />;
}

// ── before it is made ──
function Drafted({ port, jobId }: { port: StaffPort; jobId: string }) {
  const { t } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useKept(useAsync(() => readBilling(port, jobId), [port, jobId, version]));
  const back = () => goStaff("job", jobId);
  if (read.status === "error") return <Page title={t("money.invoice.title")} onBack={back}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={t("money.invoice.title")} onBack={back}><Loading /></Page>;
  return read.value === null ? <Page title={t("money.invoice.title")}><Empty>{t("refused.gone")}</Empty></Page> : <Draft port={port} b={read.value} onBack={back} />;
}

const LONGEST = 280;
const NOTHING: Checked = { reasons: [], hints: [] };
const sameSaid = (a: Said, b: Said) => a.code === b.code && JSON.stringify(a.text) === JSON.stringify(b.text);
/** Above so much, the buyer's address belongs on every invoice (euros, by the shop's country). */
const ADDRESS_ABOVE: Record<string, number> = { DE: 250, AT: 400 };
function Draft({ port, b, onBack }: { port: StaffPort; b: Billing; onBack: () => void }) {
  const { t, rich, comma, list, locale } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const home = str(shop["country"]) ?? "";
  const countries = useMemo(() => countriesIn(locale), [locale]);
  const several = b.jobs.length > 1;
  const [whole, setWhole] = useState(several);
  const [one, setOne] = useState(String(b.job["id"]));
  const [off, setOff] = useState<ReadonlySet<string>>(() => new Set(b.jobs.flatMap((j) => { const first = tickedAtFirst(j); return j.lines.filter((l) => !first.includes(l.id)).map((l) => l.id); })));
  const [buyer, setBuyer] = useState<Buyer>(() => buyerOf(b.person, undefined, home));
  // What the Invoices add-on said of it: what it lacks stops it, what is worth a look only until it was shown.
  const [said, setSaid] = useState<Checked>(NOTHING);
  const [editing, setEditing] = useState(false);
  const [keep, setKeep] = useState(false);
  const [why, setWhy] = useState("");
  const saving = useSaving();
  const held = useHeld<Parameters<typeof moneyTill.bill>[1]>(saving);
  // It is pressed at the foot of the page, and what stops it is said at the top: on a phone that is out of sight.
  const stopped = said.reasons.length + said.hints.length > 0 || saving.error !== null;
  useEffect(() => {
    if (stopped) window.scrollTo?.(0, 0);
  }, [stopped, said, saving.error]);

  const shown = whole ? b.jobs : b.jobs.filter((j) => String(j.job["id"]) === one);
  const picked = shown.map((j) => ({ ...j, lines: j.lines.filter((l) => l.on === null && !off.has(l.id)) })).filter((j) => j.lines.length > 0);
  const lines = picked.flatMap((j) => j.lines);
  const real = lines.flatMap((l) => (l.line === null ? [] : [l.line]));
  const fees = new Map(picked.flatMap((j) => j.lines.filter((l) => l.line === null).map((l) => [String(j.job["id"]), l.gross] as const)));
  const total = lines.reduce((n, l) => n + cents(l.gross), 0) / 100;
  // Adminium's own sums of each line, added up. A fee has no line yet: the VAT is in what the customer agreed to.
  const rate = num(shop["tax_rate"]) ?? 0;
  const counted: Row[] = [...real.map((l) => (l["source"] === "warranty" ? { ...l, net: 0, tax: 0 } : l)), ...[...fees.values()].map((x): Row => ({ tax_rate: rate, tax: taxIn(x, rate), net: (cents(x) - cents(taxIn(x, rate))) / 100 }))];
  const sum = (column: string) => counted.reduce((n, l) => n + cents(l[column]), 0) / 100;
  const theirs = useTheirWords(b.job);
  // An invoice for one job is held to that job's price, one for more to each job of the drop-off.
  const over = picked.length === 1 ? picked.filter((j) => yes(j.job["over_fixed"])) : picked.length > 1 ? b.jobs.filter((j) => yes(j.job["over_fixed"])) : [];
  const rough = picked.filter((j) => !yes(j.job["over_fixed"]) && cents(j.job["over"]) > 0 && cents(j.job["covered"]) > 0 && (num(j.job["over_pct"]) ?? 0) > (num(shop["overrun_pct"]) ?? 10));
  const ahead = picked.length > 0 && picked.some((j) => !["ready", "collected", "left_behind"].includes(String(j.job["state"])));
  const many = tooManyRates(counted);
  const partsOnly = ahead && real.every((l) => l["type"] === "part");
  const email = str(b.person?.["email"]);
  const mails = email !== null && yes(shop["invoice_sent_on"] ?? true);
  const who = str(b.person?.["name"]) ?? str(b.job["customer_short"]) ?? "";
  const first = who.split(" ")[0]!;
  const lacks = [
    ...(lines.length === 0 ? [t("money.inv.lackLine")] : []), ...(buyer.name.trim() === "" ? [t("money.inv.lackName")] : []), ...(buyer.business && (buyer.street.trim() === "" || townOf(buyer) === "") ? [t("money.inv.lackAddress")] : []), ...(rough.length > 0 && why.trim() === "" ? [t("money.inv.lackWhy")] : []),
  ];
  // Up to a sum an invoice may leave the buyer's address out.
  const small = ADDRESS_ABOVE[home];
  const nameless = small !== undefined && total > small && !buyer.business && (buyer.street.trim() === "" || townOf(buyer) === "");
  const locked = held.frozen || saving.busy;
  // The customer's details are typed on this page: they need no way to them.
  const mend = mendOf(said.reasons, shop);

  const go = () =>
    void held.run(
      () => ({ jobs: picked.map((j) => j.job), lines: real, fees, feeTitle: theirs.t("money.checkFee"), drop: b.drop, person: b.person, buyer, key: newKey(), notes: rough.length > 0 ? [why.trim()] : [] }),
      async (what) => {
        const heard = await checkBill(port, what);
        if (heard.reasons.length > 0 || !heard.hints.every((h) => said.hints.some((shown) => sameSaid(shown, h)))) return setSaid(heard);
        setSaid(NOTHING);
        const made = await moneyTill.bill(port, what);
        // The invoice is out: whether the address is kept as well is no reason to say it failed.
        if (keep && b.person !== null && what.buyer !== undefined) await keepBuyer(port, b.person, what.buyer).catch(() => tell(t("money.inv.notKept")));
        changed();
        goStaff("invoice", String(made["id"]));
      },
    );
  const flip = (id: string) => {
    if (locked) return;
    const next = new Set(off);
    if (!next.delete(id)) next.add(id);
    setOff(next);
  };
  const edit = (part: Partial<Buyer>) => {
    if (!locked) setBuyer({ ...buyer, ...part });
  };
  const formOpen = editing || buyer.business || buyer.name === "";

  const lineOf = (l: BillLine) => {
    const title = l.title ?? t("money.checkFee");
    if (l.on !== null) return <Line key={l.id} icon="receipt" title={<span className="mut">{title}</span>} sub={rich("money.inv.billed", { n: l.on.number, d: <>{f.day(l.on.day)}</> })} amount={<s className="mut"><Mono>{f.money(l.gross)}</Mono></s>} />;
    return (
      <li key={l.id} className="row mo-line">
        <div className="grow"><Tick on={!off.has(l.id)} disabled={locked} onChange={() => flip(l.id)} label={title} sub={l.line?.["source"] === "warranty" ? t("money.inv.warranty") : undefined} /></div>
        <Mono>{f.money(l.gross)}</Mono>
      </li>
    );
  };
  return (
    <Page
      className="mo-page"
      title={t("money.invoice.title")}
      onBack={onBack}
      sub={several && b.drop !== null ? rich("money.inv.subDrop", { no: String(b.drop["number"]), who: <bdi>{who}</bdi> }) : <>{str(b.job["public_title"])}{comma}<bdi>{who}</bdi></>}
      act={
        <>
          <b className="mo-big"><bdi>{f.money(total)}</bdi></b>
          <span className="grow mo-foot" aria-live="polite">
            {lacks.length > 0 ? <span>{t("money.lacks", { x: list(lacks) })}</span> : <span>{mails ? rich("money.inv.goesTo", { a: email }) : t(email === null ? "money.inv.noMail" : "money.inv.mailOff")}</span>}
            <br />
            <span className="mut">{t("money.inv.final")}</span>
          </span>
          <Btn kind="main" size="big" icon={mails ? "send" : "file-check"} className="mo-go" busy={saving.busy} disabled={lacks.length > 0 || over.length > 0 || many} onClick={go}>{t(held.frozen ? "common.tryAgain" : mails ? "money.inv.make" : "money.inv.makeOnly")}</Btn>
        </>
      }
    >
      {held.frozen ? <Offline onRetry={go} /> : <Failed saving={saving}>{refusalOf(saving.error)?.reason === "may_be_made" ? t("money.inv.refusedOver") : refusalOf(saving.error)?.column === "job_line_id" || refusalOf(saving.error)?.column === "fee_job_id" ? t("money.inv.refusedTwice") : undefined}</Failed>}
      {said.reasons.length > 0 ? <Say tone="danger" icon="circle-x" title={t("refused.heldBack")}><SaidList said={said.reasons} />{mend === null || mend === "refused.heldBackSub" ? null : t(mend)}</Say> : null}
      {said.hints.length > 0 ? <Say tone="warn" icon="triangle-alert" title={t("money.inv.look")}><SaidList said={said.hints} />{said.reasons.length > 0 ? null : t("money.inv.lookSub")}</Say> : null}
      <NoTaxNumber port={port} />
      {over.map(({ job }) => (
        <Say key={String(job["id"])} tone="danger" icon="circle-x" title={rich("money.inv.overJob", { no: String(job["number"]), x: f.money(num(job["over"]) ?? 0) })} act={<Btn onClick={() => goStaff("job", String(job["id"]))}>{t("money.toJob")}</Btn>}>
          {rich("money.inv.overJobSub", { who: <bdi>{first}</bdi> })}
        </Say>
      ))}
      {nameless ? <Say tone="warn" icon="triangle-alert" title={t("money.inv.noAddress")} act={formOpen ? undefined : <Btn onClick={() => setEditing(true)}>{t("money.inv.addAddress")}</Btn>}>{rich("money.inv.noAddressSub", { x: f.money(small) })}</Say> : null}
      {many ? <Say tone="danger" icon="circle-x" title={t("money.inv.manyRates")}>{t("money.inv.manyRatesSub")}</Say> : null}
      {rough.map(({ job }) => (
        <Say key={String(job["id"])} tone="warn" icon="triangle-alert" title={rich("money.inv.rough", { n: num(job["over_pct"]) ?? 0 })}>
          {rich("money.inv.roughSub", { a: f.money(num(job["covered"]) ?? 0), b: f.money(num(job["work_total"]) ?? 0), who: <bdi>{first}</bdi> })}
        </Say>
      ))}
      {ahead && over.length === 0 ? <Say tone="n" icon="package" title={t(partsOnly ? "money.inv.ahead" : "money.inv.early")}>{t(partsOnly ? "money.inv.aheadSub" : "money.inv.earlySub")}</Say> : null}
      <div className="mo-cols">
        <Card
          className="mo-main"
          title={t("money.inv.what")}
          right={several ? <div className="mo-pair" role="group" aria-label={t("money.inv.what")}><Pick on={whole} size="plain" onPick={() => { if (!locked) setWhole(true); }}>{t("money.inv.whole")}</Pick><Pick on={!whole} size="plain" onPick={() => { if (!locked) setWhole(false); }}>{t("money.inv.one")}</Pick></div> : undefined}
        >
          {several && !whole ? <div className="row wrap mo-pick" role="group" aria-label={t("money.inv.which")}>{b.jobs.map((j) => <Pick key={String(j.job["id"])} size="plain" on={one === String(j.job["id"])} onPick={() => { if (!locked) setOne(String(j.job["id"])); }}><Mono>{String(j.job["number"])}</Mono></Pick>)}</div> : null}
          {shown.map((j) => (
            <section key={String(j.job["id"])} className="mo-job">
              <div className="row wrap mo-jobhead"><Tag no={String(j.job["number"])} /><h3 className="grow">{str(j.job["public_title"])}</h3><StateChip state={j.job["state"] as JobState} /></div>
              {j.lines.length === 0 ? <p className="mut">{t("money.inv.nothing")}</p> : <ul>{j.lines.map(lineOf)}</ul>}
            </section>
          ))}
          {rough.length > 0 ? <TextArea label={t("money.inv.why")} hint={t("money.inv.whyHint")} maxLength={LONGEST} rows={2} value={why} readOnly={locked} onChange={(e) => setWhy(e.target.value)} /> : null}
        </Card>
        <div className="col mo-side">
          <Card title={t("money.inv.buyer")}>
            <div className="mo-half" role="group" aria-label={t("money.inv.buyer")}>
              <Pick on={!buyer.business} onPick={() => { if (!locked) setBuyer(buyerOf(b.person, false, home)); }}>{t("money.inv.private")}</Pick>
              <Pick on={buyer.business} onPick={() => { if (!locked) setBuyer({ ...buyerOf(b.person, true, home), name: str(b.person?.["company"]) ?? "" }); }}>{t("money.inv.business")}</Pick>
            </div>
            {formOpen ? (
              <div className="col mo-form">
                <TextField label={t(buyer.business ? "money.inv.company" : "money.inv.name")} maxLength={160} autoComplete="off" value={buyer.name} readOnly={locked} onChange={(e) => edit({ name: e.target.value })} />
                <TextField label={t("money.inv.street")} maxLength={160} autoComplete="off" value={buyer.street} readOnly={locked} onChange={(e) => edit({ street: e.target.value })} />
                <div className="mo-place">
                  <TextField label={t("money.inv.zip")} maxLength={20} autoComplete="off" value={buyer.zip} readOnly={locked} onChange={(e) => edit({ zip: e.target.value })} />
                  <TextField label={t("money.inv.city")} maxLength={120} autoComplete="off" value={buyer.city} readOnly={locked} onChange={(e) => edit({ city: e.target.value })} />
                </div>
                <SelectField label={t("money.inv.country")} value={buyer.country} disabled={locked} options={[...(buyer.country === "" ? [{ value: "", label: "–" }] : []), ...countries]} onChange={(e) => edit({ country: e.target.value })} />
                {buyer.business ? <TextField mono label={t("money.inv.taxId")} hint={t("common.optional")} maxLength={40} autoComplete="off" value={buyer.taxId} readOnly={locked} onChange={(e) => edit({ taxId: e.target.value })} /> : null}
                {buyer.business ? <TextField label={t("money.inv.order")} hint={t("common.optional")} maxLength={60} autoComplete="off" value={buyer.order} readOnly={locked} onChange={(e) => edit({ order: e.target.value })} /> : null}
                {buyer.business ? <TextField label={t("money.inv.reference")} hint={t("money.inv.referenceHint")} maxLength={100} autoComplete="off" value={buyer.reference} readOnly={locked} onChange={(e) => edit({ reference: e.target.value })} /> : null}
                {b.person !== null && port.me().can("people", "update") ? <Tick on={keep} disabled={locked} onChange={setKeep} label={t("money.inv.keep")} /> : null}
                {buyer.business && (home === "" || home === "DE") ? port.addOns().includes(INVOICES) ? <Say tone="n" icon="file-text" title={t("money.inv.byAddOn")} /> : <Say tone="warn" icon="file-text" title={t("money.inv.pdf")}>{t("money.inv.pdfSub")}</Say> : null}
              </div>
            ) : (
              <>
                <address className="mo-address"><b><bdi>{buyer.name}</bdi></b>{buyer.street === "" ? null : <><br /><bdi>{buyer.street}</bdi></>}{townOf(buyer) === "" ? null : <><br /><bdi>{townOf(buyer)}</bdi></>}</address>
                <Btn icon="pencil" onClick={() => setEditing(true)}>{t("money.change")}</Btn>
              </>
            )}
          </Card>
          <Card title={t("money.inv.sum")}>
            <SumBox row={{ net: sum("net"), tax: sum("tax"), total }} rate={rateOf(counted)} rates={byRate(counted)} />
          </Card>
        </div>
      </div>
    </Page>
  );
}

// ── once it is out ──
function Out({ port, id }: { port: StaffPort; id: string }) {
  const { t } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useKept(useAsync(() => readIssued(port, id), [port, id, version]));
  useEvery(60_000, read.reload);
  const back = () => goStaff("ready");
  if (read.status === "error") return <Page title={t("money.invoice.title")} onBack={back}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={t("money.invoice.title")} onBack={back}><Loading /></Page>;
  return read.value === null ? <Page title={t("money.invoice.title")} onBack={back}><Empty>{t("refused.gone")}</Empty></Page> : (
    <InIts invoice={read.value.invoice}><There port={port} v={read.value} onBack={back} /></InIts>
  );
}

/** Whether the customer has it: "sent" stands here only once it is. */
function Mailed({ v, on }: { v: Issued; on: boolean }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const to = str(v.mail?.["to_address"]) ?? str(v.invoice["buyer_email"]) ?? str(v.person?.["email"]);
  if (to === null) return <p className="sm mut">{t("money.out.noMail")}</p>;
  const state = v.mail?.["state"];
  if (state === "sent") return <p className="sm mut">{rich("money.out.sent", { a: <bdi>{to}</bdi>, t: <>{f.when(String(v.mail!["sent_at"]))}</> })}</p>;
  if (state === "failed" || state === "skipped") return <Say tone="warn" icon="mail" title={t("money.out.notSent")}>{t("money.out.notSentSub")}</Say>;
  return <p className="sm mut">{on ? rich("money.out.mailed", { a: <bdi>{to}</bdi> }) : t("money.inv.mailOff")}</p>;
}

type Asking = { what: "void" } | { what: "off" } | { what: "undo"; payment: Row };
function There({ port, v, onBack }: { port: StaffPort; v: Issued; onBack: () => void }) {
  const { t, rich, comma } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const [ask, setAsk] = useState<Asking | null>(null);
  const saving = useSaving();
  // What prints: the invoice, or one of its credit notes. It is on the page before the browser is asked.
  const words = useTheirWords(v.jobs[0] ?? null);
  const [note, setNote] = useState<Row | null>(null);
  const { invoice } = v;
  const id = String(invoice["id"]);
  const drawn = port.addOns().includes(INVOICES);
  /** The original made as it was issued, where there is one; else the app's own paper says the same. */
  const print = (kind: "invoice" | "credit-note", credit: Row | null) =>
    void saving.run(async () => {
      const original = !drawn ? null : credit === null ? await port.original(kind, "invoices", id) : await port.original(kind, "credits", String(credit["id"]));
      if (original !== null) {
        const page = window.open(original, "_blank");
        // A browser that opens no new page shows it in this one.
        if (page === null) window.location.assign(original);
        else page.opener = null;
        return;
      }
      // No cancellation was made of it, as where e-invoices were off: the invoice itself says that it is void.
      if (kind === "credit-note" && credit === null) return tell(t("money.out.noVoidPaper"));
      flushSync(() => setNote(credit));
      window.print?.();
    });
  const no = String(invoice["number"]);
  const [open, back, gone] = [openOf(invoice), toGiveBack(invoice), isVoid(invoice)];
  const paid = cents(invoice["paid"]) - cents(invoice["refunded"]);
  const manager = port.me().can("invoices", "update");
  const credits = port.me().can("credits", "create");
  const pays = port.me().can("payments", "create");
  const lines = v.lines;
  const address = str(invoice["buyer_address"])?.split(", ") ?? [];
  const who = str(invoice["buyer_name"]) ?? str(v.jobs[0]?.["customer_short"]) ?? "";
  const stand: ReactNode = gone ? rich("money.out.void", { d: <>{f.day(String(invoice["voided_at"]))}</> }) : open > 0 ? (paid > 0 ? rich("money.out.part", { x: f.money(open) }) : rich("money.out.open", { d: <>{f.day(String(invoice["issued_on"]))}</> })) : t("money.out.paid");
  const due = str(invoice["due_on"]);
  const late = open > 0 && due !== null && due.slice(0, 10) < f.dayOf(new Date(port.now()).toISOString());
  return (
    <Page
      className="mo-page"
      title={<>{t("money.invoice.title")} <Mono>{no}</Mono></>}
      sub={stand}
      onBack={onBack}
      act={
        <>
          <b className="mo-big"><bdi>{f.money(gone ? 0 : open)}</bdi></b>
          <span className="grow mo-foot">{t(gone ? "money.out.nothing" : open > 0 ? "money.still" : "money.out.allPaid")}{due !== null && open > 0 ? <><br /><span className={late ? "mo-bad" : "mut"}>{rich(late ? "money.out.late" : "money.out.due", { d: <>{f.day(due)}</> })}</span></> : null}</span>
          <Btn size="big" icon="printer" busy={saving.busy} onClick={() => print("invoice", null)}>{t("money.print")}</Btn>
          {gone && drawn ? <Btn size="big" icon="ban" busy={saving.busy} onClick={() => print("credit-note", null)}>{t("money.out.printVoid")}</Btn> : null}
          {open > 0 && pays ? <Btn kind="main" size="big" className="mo-go" onClick={() => goStaff("payment", id)}>{t("money.payment.title")}</Btn> : null}
        </>
      }
    >
      <Failed saving={saving} />
      {gone ? <Say tone="n" icon="ban" title={t("money.out.voidTitle")}>{rich("money.out.voidWhy", { x: <bdi>{str(invoice["void_reason"])}</bdi>, who: <bdi>{str(invoice["by_name"]) ?? "–"}</bdi> })}</Say> : null}
      {stillTied(v) && port.me().can("invoice_lines", "update") ? (
        <Say tone="warn" icon="triangle-alert" title={t("money.out.tied")} act={<Btn busy={saving.busy} onClick={() => void saving.run(async () => { await takeBack(port, id, ""); changed(); })}>{t("money.out.untie")}</Btn>}>{t("money.out.tiedSub")}</Say>
      ) : null}
      {back > 0 ? <Say tone="info" icon="undo-2" title={rich("money.out.back", { x: f.money(back) })} act={credits ? <Btn onClick={() => goStaff("payment", `${id}-back`)}>{t("money.out.look")}</Btn> : undefined}>{credits ? null : t("money.back.manager")}</Say> : null}
      <div className="mo-cols">
        <div className="col mo-main">
          <Card title={t("money.inv.what")}>
            {v.jobs.map((j) => (
              <div key={String(j["id"])} className="row wrap mo-jobhead">
                <Picture port={port} job={j} item={v.items.get(String(j["item_id"]))} kind={v.kinds.get(String(j["kind_id"]))} w={56} h={42} />
                <Tag no={String(j["number"])} /><h3 className="grow">{str(j["public_title"])}</h3>
                <Btn kind="quiet" icon="arrow-right" onClick={() => goStaff("job", String(j["id"]))}>{t("money.toJob")}</Btn>
              </div>
            ))}
            <ul>
              {lines.map((l) => <Line key={String(l["id"])} icon={l["kind"] === "note" ? "sticky-note" : lineIcon(l["type"] ?? (l["part_state"] === null || l["part_state"] === undefined ? "work" : "part"))} title={str(l["title"])} sub={(num(l["quantity"]) ?? 1) === 1 || l["kind"] === "note" ? undefined : rich("money.out.times", { n: String(num(l["quantity"])), x: f.money(num(l["price"]) ?? 0) })} amount={l["kind"] === "note" ? null : <Mono>{f.money(num(l["gross"]) ?? 0)}</Mono>} />)}
            </ul>
          </Card>
          <Card title={t("money.out.payments")}>
            {v.payments.length === 0 && v.credits.length === 0 ? <p className="mut">{t("money.out.noPayments")}</p> : null}
            <ul>
              {v.payments.map((p) => {
                const way = wayOf(p);
                const dead = yes(p["voided"]);
                const gaveBack = cents(p["given_back"]) / 100;
                return (
                  <li key={`p${String(p["id"])}`} className="mo-line mo-paid">
                    <div className="row">
                      <span className="mo-ic"><Icon name={wayIcon(way)} /></span>
                      <span className={classes("grow", dead && "mut")}>
                        {dead ? <s>{t(`money.way.${way}`)}</s> : t(`money.way.${way}`)}{comma}{f.day(String(p["paid_at"]))}
                        <span className="sm sub mo-under">
                          {dead ? rich("money.out.undone", { x: <bdi>{str(p["void_reason"])}</bdi> }) : [str(p["transfer_reference"]), str(p["till_receipt_no"]) === null ? null : t("money.out.receipt", { n: str(p["till_receipt_no"])! }), str(p["last4"]) === null ? null : `•••• ${str(p["last4"])!}`, wayOf(p) === "online" ? null : str(p["by_name"])].filter((x) => x !== null).join(" · ")}
                          {gaveBack > 0 && !dead ? <><br />{rich("money.out.gaveBack", { x: f.money(gaveBack) })}</> : null}
                        </span>
                      </span>
                      {dead ? <s className="mut"><Mono>{f.money(num(p["amount"]) ?? 0)}</Mono></s> : <Mono>{f.money(num(p["amount"]) ?? 0)}</Mono>}
                    </div>
                    {dead || !credits ? null : (
                      <div className="row wrap mo-acts">
                        {leftOf(p) > 0 && !gone ? <Btn icon="undo-2" onClick={() => goStaff("payment", `${id}-back-${String(p["id"])}`)}>{t("money.back.title")}</Btn> : null}
                        {way !== "online" && gaveBack === 0 && port.me().can("payments", "update") ? <Btn kind="quiet" onClick={() => setAsk({ what: "undo", payment: p })}>{t("money.out.mistake")}</Btn> : null}
                      </div>
                    )}
                  </li>
                );
              })}
              {v.credits.map((c) => <Line key={`c${String(c["id"])}`} icon="file-text" title={rich("money.out.credit", { n: String(c["number"]), d: <>{f.day(String(c["created_at"]))}</> })} sub={str(c["reason"])} amount={<span className="row"><Mono>{f.money(-(num(c["amount"]) ?? 0))}</Mono><IconBtn quiet icon="printer" label={t("money.out.printCredit", { n: String(c["number"]) })} onClick={() => print("credit-note", c)} /></span>} />)}
            </ul>
          </Card>
        </div>
        <div className="col mo-side">
          <Card title={t("money.inv.buyer")}>
            <address className="mo-address"><b><bdi>{who}</bdi></b>{address.map((a) => <span key={a}><br /><bdi>{a}</bdi></span>)}{str(invoice["buyer_tax_id"]) === null ? null : <><br /><Mono>{str(invoice["buyer_tax_id"])}</Mono></>}</address>
            {gone ? null : <Mailed v={v} on={yes(shop["invoice_sent_on"] ?? true)} />}
          </Card>
          <Card title={t("money.inv.sum")}>
            <SumBox row={invoice} rate={rateOf(lines.filter((l) => l["kind"] !== "note"))} rates={byRate(lines)} />
            {gone ? null : (
              <dl className="sum mo-more">
                {cents(invoice["credited"]) > 0 ? <><dt>{t("money.out.credited")}</dt><dd><Mono>{f.money(-(num(invoice["credited"]) ?? 0))}</Mono></dd></> : null}
                <dt>{t("money.out.paidSum")}</dt><dd><Mono>{f.money(num(invoice["paid"]) ?? 0)}</Mono></dd>
                {cents(invoice["refunded"]) > 0 ? <><dt>{t("money.out.refunded")}</dt><dd><Mono>{f.money(num(invoice["refunded"]) ?? 0)}</Mono></dd></> : null}
                <dt className="all">{t("money.still")}</dt><dd className="all"><Mono>{f.money(open)}</Mono></dd>
              </dl>
            )}
          </Card>
          {gone || !(manager || credits) ? null : (
            <Card title={t("money.out.fix")}>
              <p className="sm mut">{t("money.out.fixSub")}</p>
              <div className="col mo-fix">
                {credits && open > 0 && mayTakeOff(invoice) > 0 ? <Btn wide icon="minus" onClick={() => setAsk({ what: "off" })}>{t("money.off.title")}</Btn> : null}
                {manager && paid <= 0 && cents(invoice["credited"]) === 0 ? <Btn wide icon="undo-2" onClick={() => setAsk({ what: "void" })}>{t("money.void.do")}</Btn> : <p className="sm mut">{t(paid > 0 ? "money.void.paid" : "money.void.credited")}</p>}
              </div>
            </Card>
          )}
        </div>
      </div>
      {note === null ? <Paper v={v} shop={shop} words={words} /> : <CreditPaper v={v} credit={note} shop={shop} words={words} />}
      {ask === null ? null : <Ask port={port} v={v} ask={ask} who={who} onClose={() => setAsk(null)} />}
    </Page>
  );
}

function Ask({ port, v, ask, who, onClose }: { port: StaffPort; v: Issued; ask: Asking; who: string; onClose: () => void }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const id = String(v.invoice["id"]);
  const no = String(v.invoice["number"]);
  const rates = ratesLeft(v.invoice, v.credits);
  const [target, setTarget] = useState(WHOLE);
  const { at, most: room } = roomAt(v.lines, rates, target);
  const most = Math.min(openOf(v.invoice), mayTakeOff(v.invoice), room);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const saving = useSaving();
  const held = useHeld<{ amount: number; reason: string; at: number | null; press: Press }>(saving);
  const sum = priceIn(amount);
  const wrong = ask.what === "off" && amount.trim() !== "" && (sum === null || sum <= 0 || cents(sum) > cents(most));
  const ready = reason.trim() !== "" && (ask.what !== "off" || (sum !== null && !wrong));
  const go = () =>
    void held.run(
      () => ({ amount: sum ?? 0, reason, at, press: newPress() }),
      async (what) => {
        if (ask.what === "void") await takeBack(port, id, what.reason);
        else if (ask.what === "undo") await undoPayment(port, ask.payment, what.reason);
        else await takeOff(port, id, what.amount, what.reason, what.press, what.at);
        changed();
        onClose();
      },
    );
  const texts = {
    void: { title: rich("money.void.title", { n: no }), sub: rich("money.void.sub", { who: <bdi>{who}</bdi> }), yes: t("money.void.yes"), no: t("money.void.no") },
    off: { title: t("money.off.title"), sub: rich(str(v.person?.["email"]) === null ? "money.off.subNoMail" : "money.off.sub", { n: no }), yes: t("money.off.yes"), no: t("common.cancel") },
    undo: { title: t("money.undo.title"), sub: rich("money.undo.sub", { x: ask.what === "undo" ? f.money(num(ask.payment["amount"]) ?? 0) : "" }), yes: t("money.undo.yes"), no: t("common.cancel") },
  }[ask.what];
  return (
    <Sheet title={texts.title} onClose={onClose} foot={<div className="row mo-end"><Btn onClick={onClose}>{texts.no}</Btn><Btn kind="main" busy={saving.busy} disabled={!ready} onClick={go}>{held.frozen ? t("common.tryAgain") : texts.yes}</Btn></div>}>
      <p>{texts.sub}</p>
      {ask.what === "off" && rates.length > 1 ? <ForWhat lines={v.lines} value={target} disabled={held.frozen} onPick={(to, gross) => { setTarget(to); setAmount(gross === null ? "" : typed(Math.min(gross, openOf(v.invoice)), locale)); }} /> : null}
      {ask.what === "off" ? <TextField mono inputMode="decimal" autoFocus label={t("money.amount")} hint={rich("money.upTo", { x: f.money(most) })} error={wrong ? rich("money.back.most", { x: f.money(most) }) : undefined} value={amount} readOnly={held.frozen} onChange={(e) => setAmount(e.target.value)} /> : null}
      <TextField label={t("money.reason")} hint={ask.what === "off" ? t("money.off.reasonHint") : undefined} maxLength={300} autoFocus={ask.what !== "off"} value={reason} readOnly={held.frozen} onChange={(e) => setReason(e.target.value)} />
      <Failed saving={saving} onRetry={go} />
    </Sheet>
  );
}
