/** A payment on an invoice, as it arrived; and money that goes back. Nothing here moves money but the shop's own provider. */
import { useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Timeline } from "../../components/job.tsx";
import { Failed, useEvery, useKept, useSaving } from "../../components/saving.tsx";
import { Loading, NotRead, Offline, wordsFor } from "../../components/States.tsx";
import { Btn, Card, Choose, Empty, Mono, Say, TextField, type IconName } from "../../components/ui.tsx";
import { byId, num, str, yes, type Row } from "../../data/rows.ts";
import { typed } from "../../i18n/format.ts";
import { listText, useI18n, type T } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf, type StaffPort } from "../../staff/port.ts";
import { cents, priceIn, receiptUsed, today } from "../../staff/ports/counter.ts";
import { deskOf, giveBack, isVoid, leftOf, mostBack, ratesLeft, newBack, newPress, openOf, readIssued, referenceUsed, takePayment, TestLink, toGiveBack, type BackPress, type HandWay, type Issued, type PayDesk, type PayLink, type PayPlan, type Press, type Underway } from "../../staff/ports/money.ts";
import { transferTo } from "../../staff/ports/setup.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { ForWhat, roomAt, WHOLE } from "./ForWhat.tsx";
import { InIts, Line, lineIcon, useHeld, wayIcon, wayOf, Which } from "./parts.tsx";

export default function Payment({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const [, id, back, paymentId] = /^(\d+)(-back)?(?:-(\d+))?$/.exec(rest ?? "") ?? [];
  if (id === undefined) return <Page title={t("money.pay.title")}><Empty act={<Btn icon="search" onClick={() => goStaff("ready")}>{t("money.toList")}</Btn>}>{t("money.pay.none")}</Empty></Page>;
  return <Read key={rest} port={port} id={id} back={back !== undefined} paymentId={paymentId ?? null} />;
}
interface View {
  port: StaffPort;
  v: Issued;
  desk: PayDesk | null;
  /** What the provider has to do with it; null while there is no provider, or it does not answer. */
  now: Underway | null;
  onBack: () => void;
}
function Read({ port, id, back, paymentId }: { port: StaffPort; id: string; back: boolean; paymentId: string | null }) {
  const { t } = useI18n();
  const version = useStaff((s) => s.version);
  const desk = deskOf(port);
  const read = useKept(useAsync(async () => {
    const [v, now] = await Promise.all([readIssued(port, id), desk === null ? OFF : desk.look(id).catch(() => null)]);
    return { v, now };
  }, [port, id, version]));
  // What was paid with a link arrives while this page is open.
  useEvery(30_000, read.reload);
  const title = t(back ? "money.back.title" : "money.pay.title");
  const onBack = () => goStaff("invoice", id);
  if (read.status === "error") return <Page title={title} onBack={onBack}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={title} onBack={onBack}><Loading /></Page>;
  const { v, now } = read.value;
  if (v === null) return <Page title={title}><Empty>{t("refused.gone")}</Empty></Page>;
  const view: View = { port, v, desk, now, onBack };
  return <InIts invoice={v.invoice}>{back ? <Back {...view} paymentId={paymentId} /> : <Take {...view} />}</InIts>;
}

/** No payments through Adminium: nothing is under way, and no link can be made. */
const OFF: Underway = { on: false, reachable: false, paying: false, back: [] };

/** The left card: which item, whose, and how much it is about. */
function About({ port, v, label, sum, children }: { port: StaffPort; v: Issued; label: ReactNode; sum: number; children?: ReactNode }) {
  const f = useFormat();
  const [job] = v.jobs;
  const who = str(v.invoice["buyer_name"]) ?? str(job?.["customer_short"]) ?? "";
  return (
    <section className="card pad mo-about">
      {job === undefined ? <b><bdi>{who}</bdi></b> : <Which port={port} job={job} item={v.items.get(String(job["item_id"]))} kind={v.kinds.get(String(job["kind_id"]))} who={who} more={v.jobs.length - 1} />}
      <div className="mo-sum"><span className="mut">{label}</span><b><bdi>{f.money(sum)}</bdi></b></div>
      {children}
    </section>
  );
}

// ── a payment arrived ──
type Pick = HandWay | "link";
function Take({ port, v, desk, now, onBack }: View) {
  const { t, rich, locale, comma } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const { invoice } = v;
  const id = String(invoice["id"]);
  const no = String(invoice["number"]);
  const open = openOf(invoice);
  const day0 = today(port);
  const [way, setWay] = useState<Pick>(() => (transferTo(shop) !== null ? "bank_transfer" : yes(shop["till_receipts_on"] ?? true) ? "till_receipt" : "card"));
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState("");
  const [day, setDay] = useState(day0);
  const [amount, setAmount] = useState<string | null>(null);
  const [used, setUsed] = useState<{ column: "reference" | "receipt"; text: string; on: string } | null>(null);
  const [moved, setMoved] = useState(false);
  const saving = useSaving();
  const held = useHeld<{ plan: PayPlan; press: Press }>(saving);
  // Until somebody types one, the amount is what is open, also when that changes.
  const text = amount ?? typed(open, locale);
  const sum = priceIn(text);
  const [more, less] = [cents(sum) - cents(open), cents(open) - cents(sum)];
  const badDay = !/^\d{4}-\d{2}-\d{2}$/.test(day) || day > day0;
  const lacks = [
    ...(sum === null || sum <= 0 ? [t("money.pay.lackAmount")] : []), ...(badDay ? [t("money.pay.lackDay")] : []), ...(way === "till_receipt" && receipt.trim() === "" ? [t("money.pay.lackReceipt")] : []),
  ];
  // A transfer needs an account to go to: without one the shop names none on its invoices either.
  const list = [
    ...(transferTo(shop) === null ? [] : [{ value: "bank_transfer", label: t("money.way.bank_transfer"), icon: "landmark" } as const]), ...(yes(shop["till_receipts_on"] ?? true) ? [{ value: "till_receipt", label: t("money.way.till_receipt"), icon: "receipt" } as const] : []), { value: "card", label: t("money.way.card"), icon: "credit-card" }, { value: "link", label: t("money.way.link"), icon: "send" },
  ] as const satisfies readonly { value: Pick; label: string; icon: IconName }[];

  const go = () => {
    if (way === "link" || sum === null) return;
    void held.run(
      () => ({ plan: { way, amount: sum, reference, receipt, day }, press: newPress() }),
      async ({ plan, press }) => {
        if (!press.tried) {
          // Said before anything is sent: which invoice has this number already.
          const on = plan.way === "till_receipt" ? await receiptUsed(port, plan.receipt) : plan.way === "bank_transfer" && plan.reference.trim() !== "" ? await referenceUsed(port, plan.reference) : null;
          if (on !== null) return setUsed(plan.way === "till_receipt" ? { column: "receipt", text: plan.receipt.trim(), on } : { column: "reference", text: plan.reference.trim(), on });
        }
        const said = await takePayment(port, id, plan, press);
        changed();
        if ("open" in said) return setMoved(true);
        tell(t("money.pay.saved", { x: f.money(plan.amount), n: no }));
        goStaff("invoice", id);
      },
    );
  };
  const about = (
    <About port={port} v={v} label={t("money.still")} sum={open}>
      <ul>{v.lines.filter((l) => l["kind"] !== "note").map((l) => <Line key={String(l["id"])} icon={lineIcon(str(l["part_state"]) === null ? "work" : "part")} title={str(l["title"])} amount={<Mono>{f.money(num(l["gross"]) ?? 0)}</Mono>} />)}
        {cents(invoice["credited"]) > 0 ? <Line icon="minus" title={t("money.out.credited")} amount={<Mono>{f.money(-(num(invoice["credited"]) ?? 0))}</Mono>} /> : null}
        {v.payments.filter((p) => !yes(p["voided"])).map((p) => <Line key={`p${String(p["id"])}`} icon={wayIcon(wayOf(p))} title={`${t("money.pay.got")}${comma}${f.day(String(p["paid_at"]))}`} amount={<Mono>{f.money(-leftOf(p))}</Mono>} />)}
      </ul>
    </About>
  );
  if (open <= 0 && !held.frozen) {
    const [last] = v.payments.filter((p) => !yes(p["voided"]));
    return (
      <Page className="mo-page" title={t("money.pay.title")} sub={rich("money.pay.sub", { n: no })} onBack={onBack} act={<><span className="grow" /><Btn kind="main" size="big" className="mo-go" onClick={onBack}>{t("money.toInvoice")}</Btn></>}>
        <div className="mo-cols pay">
          {about}
          <Card>{isVoid(invoice) ? <Say tone="n" icon="ban" title={t("money.out.voidTitle")} /> : <Say tone="pos" icon="circle-check" title={t("money.pay.nothing")}>{last === undefined ? null : rich("money.pay.last", { x: f.money(num(last["amount"]) ?? 0), d: <>{f.day(String(last["paid_at"]))}</> })}</Say>}</Card>
        </div>
      </Page>
    );
  }
  const usedFor = (column: "reference" | "receipt", value: string) => (used?.column === column && used.text === value.trim() ? rich(used.on === "" ? "money.pay.usedPlain" : "money.pay.used", used.on === "" ? { a: used.text } : { a: used.text, n: used.on }) : undefined);
  const refused = refusalOf(saving.error);
  return (
    <Page
      className="mo-page"
      title={t("money.pay.title")}
      sub={rich("money.pay.sub", { n: no })}
      onBack={onBack}
      act={
        way === "link" ? undefined : (
          <>
            <span className="grow mo-foot" aria-live="polite">{lacks.length > 0 ? <span className="mut">{t("money.lacks", { x: listText(locale, lacks) })}</span> : rich(`money.pay.as.${way}`, { x: f.money(sum ?? 0), d: <>{f.day(day)}</> })}</span>
            <Btn kind="main" size="big" className="mo-go" busy={saving.busy} disabled={lacks.length > 0 || (more > 0 && !held.frozen)} onClick={go}>{t(held.frozen ? "common.tryAgain" : "money.pay.save")}</Btn>
          </>
        )
      }
    >
      {held.frozen ? <Offline onRetry={go} /> : <Failed saving={saving}>{refused?.column === "reference" ? t("money.pay.usedNow") : refused?.column === "till_receipt_no" ? t("money.pay.receiptNow") : undefined}</Failed>}
      {moved ? <Say tone="warn" icon="triangle-alert" title={t("money.pay.moved")}>{rich("money.pay.movedSub", { x: f.money(open) })}</Say> : null}
      {now?.paying === true ? <Say tone="info" icon="clock" title={t("money.pay.coming")}>{t("money.pay.comingSub")}</Say> : null}
      <div className="mo-cols pay">
        {about}
        <Card title={t("money.pay.how")}>
          <fieldset disabled={held.frozen} className="col mo-form">
            <div className="mo-ways"><Choose list={list} value={way} onPick={(w) => { setWay(w); saving.clear(); }} /></div>
            {way === "link" ? (
              <LinkPart port={port} v={v} desk={desk} now={now} />
            ) : (
              <>
                <div className="mo-refday">
                  {way === "bank_transfer" ? <TextField label={t("money.pay.reference")} hint={t("common.optional")} autoFocus autoComplete="off" maxLength={120} value={reference} error={usedFor("reference", reference)} onChange={(e) => setReference(e.target.value)} /> : null}
                  {way === "till_receipt" ? <TextField mono label={t("money.pay.receipt")} hint={t("money.pay.receiptHint")} autoFocus autoComplete="off" maxLength={40} value={receipt} error={usedFor("receipt", receipt)} onChange={(e) => setReceipt(e.target.value)} /> : null}
                  {way === "card" ? <p className="mut mo-cardsay">{t("money.pay.cardSub")}</p> : null}
                  <TextField type="date" label={t("money.pay.day")} max={day0} value={day} hint={day === day0 ? t("common.today") : undefined} error={day > day0 ? t("money.pay.future") : undefined} onChange={(e) => setDay(e.target.value)} />
                </div>
                <div className="mo-amount"><TextField mono inputMode="decimal" autoComplete="off" label={t("money.amount")} value={text} error={text.trim() !== "" && sum === null ? t("money.pay.notSum") : undefined} onChange={(e) => { setAmount(e.target.value); setMoved(false); }} /></div>
                {sum !== null && sum > 0 && less > 0 ? <Say tone="info" icon="info" title={rich("money.pay.part", { x: f.money(less / 100) })}>{t("money.pay.partSub")}</Say> : null}
                {more > 0 ? <Say tone="danger" icon="circle-x" title={rich("money.pay.more", { x: f.money(more / 100) })} act={<Btn onClick={() => setAmount(null)}>{rich("money.pay.down", { x: f.money(open) })}</Btn>}>{t("money.pay.moreSub")}</Say> : null}
              </>
            )}
          </fieldset>
        </Card>
      </div>
    </Page>
  );
}

const LINK_REASONS = ["no-customer-email", "email-off", "template-off", "no-pay-address", "not-payable"] as const;
const linkWords = (t: T, error: unknown): string | null => {
  if (error instanceof TestLink) return t("money.link.test");
  const r = refusalOf(error);
  const known = LINK_REASONS.find((x) => x === r?.reason);
  return r === null ? null : known === undefined ? wordsFor(t, r) : t(`money.link.${known}`);
};
/** A link to pay with. Offered only where a customer could really pay with it. */
function LinkPart({ port, v, desk, now }: Omit<View, "onBack">) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const version = useStaff((s) => s.version);
  const id = String(v.invoice["id"]);
  const may = port.me().can("invoices", "update");
  const email = str(v.invoice["buyer_email"]);
  const saving = useSaving();
  const [sent, setSent] = useState<{ link: PayLink; to: string } | null>(null);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const read = useAsync(async () => (desk === null || now?.on !== true || !may ? null : desk.link(id)), [desk, id, may, version, now?.on]);
  if (desk === null || now?.on === false) return <Say tone="n" icon="link" title={t("money.link.none")}>{t("money.link.noneSub")}</Say>;
  if (!may) return <Say tone="n" icon="link" title={t("money.link.manager")}>{t("money.link.managerSub")}</Say>;
  if (now === null) return <Say tone="warn" icon="link" title={t("money.link.unknown")}>{t("money.link.unknownSub")}</Say>;
  if (!now.reachable) return <Say tone="n" icon="link" title={t("money.link.unreachable")}>{t("money.link.noneSub")}</Say>;
  if (read.status === "loading") return <Loading />;
  if (read.status === "error") return <NotRead error={read.error} onRetry={read.reload} />;
  const link = sent?.link ?? read.value;
  const live = link !== null && !link.test && link.endsAt > port.now() ? link : null;
  const send = () => void saving.run(async () => setSent(await desk.send(id)));
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };
  const failed = saving.failed ? linkWords(t, saving.error) : null;
  return (
    <div className="col mo-form">
      {saving.failed ? (failed === null ? <Offline onRetry={send} /> : <Say tone="danger" icon="circle-x" title={failed} />) : null}
      {live === null ? (
        <>
          <p>{email === null ? t("money.link.no-customer-email") : rich("money.link.willGo", { a: email })}</p>
          <div className="row wrap"><Btn kind="main" size="glove" icon="send" busy={saving.busy} disabled={email === null} onClick={send}>{t("money.link.send")}</Btn></div>
        </>
      ) : (
        <Say tone="info" icon="send" title={t("money.link.notPaid")}>
          {sent !== null ? rich("money.link.sentTo", { a: sent.to, t: <>{f.time(new Date(port.now()).toISOString())}</> }) : rich("money.link.made", { t: <>{f.when(new Date(live.madeAt).toISOString())}</> })} {rich("money.link.ends", { d: <>{f.day(new Date(live.endsAt).toISOString())}</> })}
          <span className="row wrap mo-acts">
            <Btn icon="send" busy={saving.busy} disabled={email === null} onClick={send}>{t(sent === null ? "money.link.mail" : "money.link.again")}</Btn>
            <Btn icon="copy" onClick={() => void copy(live.url)}>{t("money.link.copy")}</Btn>
          </span>
        </Say>
      )}
      <span role="status" className="sm">{copied === "yes" ? t("money.link.copied") : copied === "no" && live !== null ? <>{t("money.link.byHand")} <Mono>{live.url}</Mono></> : null}</span>
      <p className="mut">{t("money.link.itself")}</p>
    </div>
  );
}

// ── money goes back ──
function Back({ port, v, desk, now, onBack, paymentId }: View & { paymentId: string | null }) {
  const { t, rich, locale, comma, list } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const { invoice } = v;
  const id = String(invoice["id"]);
  const no = String(invoice["number"]);
  const who = str(invoice["buyer_name"]) ?? "";
  const may = port.me().can("credits", "create");
  // Asked back at the provider and not there yet: it can't be given back a second time.
  const under = (p: Row) => (now?.back ?? []).filter((b) => b.state === "asked" && b.payment === String(p["id"])).reduce((n, b) => n + cents(b.amount), 0) / 100;
  const could = v.payments.filter((p) => leftOf(p) - under(p) > 0);
  const [chosen, setChosen] = useState(paymentId);
  const payment = could.find((p) => String(p["id"]) === chosen) ?? could[0] ?? null;
  const online = payment !== null && wayOf(payment) === "online";
  // By hand, in a shop that takes no payments through Adminium.
  const plain = now?.on === false;
  const waiting = toGiveBack(invoice);
  const most = payment === null ? 0 : Math.max(0, cents(mostBack(invoice, payment)) - cents(under(payment))) / 100;
  const toDo = Math.max(0, Math.min(cents(most), cents(waiting) - cents(v.payments.reduce((n, p) => n + under(p), 0)))) / 100;
  const [amount, setAmount] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [way, setWay] = useState<HandWay | null>(null);
  const [receipt, setReceipt] = useState("");
  const [target, setTarget] = useState(WHOLE);
  const saving = useSaving();
  const held = useHeld<{ what: Parameters<typeof giveBack>[2]; press: BackPress }>(saving);
  const [done, setDone] = useState<{ how: "asked" | "done"; amount: number; note: string | null; at: string } | null>(null);
  const text = amount ?? (toDo > 0 ? typed(toDo, locale) : "");
  const sum = priceIn(text);
  // What goes back beyond what was paid too much needs a credit note, and that says for what.
  const rates = ratesLeft(invoice, v.credits);
  const noted = Math.max(0, cents(sum ?? 0) - cents(waiting)) / 100;
  const { at, most: room } = roomAt(v.lines, rates, target);
  const tooMuch = sum !== null && (cents(sum) > cents(most) || cents(noted) > cents(room));
  const byHand: HandWay = way ?? (payment === null || online ? "bank_transfer" : (wayOf(payment) as HandWay));
  const lacks = [...(sum === null || sum <= 0 || tooMuch ? [t("money.pay.lackAmount")] : []), ...(reason.trim() === "" ? [t("money.back.lackReason")] : []), ...(!online && !plain && byHand === "till_receipt" && receipt.trim() === "" ? [t("money.pay.lackReceipt")] : [])];
  const go = () => {
    if (payment === null || sum === null) return;
    void held.run(
      () => ({ what: { invoiceId: id, payment, amount: sum, reason, way: byHand, receipt, at }, press: newBack() }),
      async ({ what, press }) => {
        const how = await giveBack(port, plain ? null : desk, what, press);
        setDone({ how, amount: what.amount, note: str(press.note?.["number"]), at: new Date(port.now()).toISOString() });
        changed();
      },
    );
  };
  const events = byId(v.events);
  const asked = (now?.back ?? []).filter((b) => b.state === "asked");
  const failed = (now?.back ?? []).find((b) => b.state === "failed") ?? null;
  const sub = rich("money.pay.sub", { n: no });
  const about = <About port={port} v={v} label={payment === null ? t("money.out.paidSum") : `${t(`money.back.was.${wayOf(payment)}`)}${comma}${f.day(String(payment["paid_at"]))}`} sum={payment === null ? (num(invoice["paid"]) ?? 0) : (num(payment["amount"]) ?? 0)} />;
  const past = (
    <Timeline
      moments={[
        ...asked.map((b, i) => ({ key: `a${String(i)}`, icon: "clock" as const, when: f.when(new Date(b.at).toISOString()), what: rich("money.back.asked", { x: f.money(b.amount) }) })),
        ...[...events.values()].map((e) => ({ key: `e${String(e["id"])}`, icon: "undo-2" as const, when: f.when(String(e["at"])), what: rich(e["kind"] === "refund" ? "money.back.went" : "money.back.other", { x: f.money(num(e["amount"]) ?? 0) }) })),
        ...v.credits.map((c) => ({ key: `c${String(c["id"])}`, icon: "file-text" as const, when: f.when(String(c["created_at"])), what: <>{rich("money.back.note", { n: String(c["number"]), x: f.money(num(c["amount"]) ?? 0) })}<br /><span className="mut">{str(c["reason"])}</span></> })),
      ]}
    />
  );
  const page = (inner: ReactNode, act?: ReactNode) => (
    <Page className="mo-page" title={t("money.back.title")} sub={sub} onBack={onBack} act={act}>
      <div className="mo-cols pay">
        {about}
        {inner}
      </div>
    </Page>
  );
  const toInvoice = <><span className="grow" /><Btn kind="main" size="big" className="mo-go" onClick={onBack}>{t("money.toInvoice")}</Btn></>;
  if (!may) return page(<Card><Say tone="n" icon="lock" title={t("money.back.manager")}>{t("money.back.managerSub")}</Say></Card>, toInvoice);
  if (done !== null) {
    return page(
      <Card>
        {done.how === "asked" ? <Say tone="info" icon="clock" title={rich("money.back.onWay", { x: f.money(done.amount) })}>{rich("money.back.onWaySub", { t: <>{f.when(done.at)}</> })}</Say> : <Say tone="pos" icon="circle-check" title={rich("money.back.done", { x: f.money(done.amount) })}>{done.note === null ? null : t("money.back.doneSub")}</Say>}
        <div className="mo-past">{past}</div>
      </Card>,
      toInvoice,
    );
  }
  if (payment === null) return page(<Card>{asked.length > 0 ? <Say tone="info" icon="clock" title={rich("money.back.onWay", { x: f.money(asked.reduce((n, b) => n + b.amount, 0)) })}>{rich("money.back.onWaySub", { t: <>{f.when(new Date(asked[0]!.at).toISOString())}</> })}</Say> : <Say tone="n" icon="info" title={t("money.back.nothing")}>{t("money.back.nothingSub")}</Say>}<div className="mo-past">{past}</div></Card>, toInvoice);
  if (now === null || (online && plain)) return page(<Card><Say tone="warn" icon="undo-2" title={t("money.back.none")}>{t(now === null ? "money.link.unknownSub" : "money.back.offSub")}</Say></Card>, toInvoice);
  return (
    <Page
      className="mo-page"
      title={t("money.back.title")}
      sub={sub}
      onBack={onBack}
      act={
        <>
          <span className="grow mo-foot" aria-live="polite">{lacks.length > 0 ? <span className="mut">{t("money.lacks", { x: list(lacks) })}</span> : rich("money.back.readback", { x: f.money(sum ?? 0), who: <bdi>{who}</bdi>, n: no })}</span>
          <Btn kind="main" size="big" className="mo-go" busy={saving.busy} disabled={lacks.length > 0} onClick={go}>{held.frozen ? t("common.tryAgain") : online ? (sum === null || sum <= 0 ? t("money.back.title") : rich("money.back.give", { x: f.money(sum) })) : t("money.back.write")}</Btn>
        </>
      }
    >
      {held.frozen ? <Offline onRetry={go} /> : <Failed saving={saving} />}
      {failed !== null && asked.length === 0 && waiting > 0 ? <Say tone="danger" icon="circle-x" title={rich("money.back.failed", { x: f.money(failed.amount) })}>{t("money.back.failedSub")}</Say> : null}
      {asked.length > 0 ? <Say tone="info" icon="clock" title={rich("money.back.onWay", { x: f.money(asked.reduce((n, b) => n + b.amount, 0)) })}>{rich("money.back.onWaySub", { t: <>{f.when(new Date(asked[0]!.at).toISOString())}</> })}</Say> : null}
      <div className="mo-cols pay">
        {about}
        <Card title={t("money.back.much")}>
          <fieldset disabled={held.frozen} className="col mo-form">
            {could.length > 1 ? <Choose stack label={t("money.back.which")} list={could.map((p) => ({ value: String(p["id"]), label: `${t(`money.way.${wayOf(p)}`)}${comma}${f.day(String(p["paid_at"]))}`, sub: f.money(num(p["amount"]) ?? 0), icon: wayIcon(wayOf(p)) }))} value={String(payment["id"])} onPick={(p) => { setChosen(p); setAmount(null); setWay(null); }} /> : null}
            <div className="mo-amount"><TextField mono inputMode="decimal" autoFocus autoComplete="off" label={t("money.amount")} value={text} hint={rich("money.upTo", { x: f.money(most) })} error={tooMuch ? rich("money.back.most", { x: f.money(Math.min(most, room + waiting)) }) : text.trim() !== "" && sum === null ? t("money.pay.notSum") : undefined} onChange={(e) => setAmount(e.target.value)} /></div>
            {rates.length > 1 && cents(most) > cents(waiting) ? <ForWhat lines={v.lines} value={target} disabled={held.frozen} onPick={(to, gross) => { setTarget(to); if (gross !== null) setAmount(typed(Math.min(gross + waiting, most), locale)); }} /> : null}
            <TextField label={t("money.reason")} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            {online || plain ? null : (
              <>
                <Choose label={t("money.back.way")} list={[{ value: "bank_transfer", label: t("money.way.bank_transfer"), icon: "landmark" }, ...(yes(shop["till_receipts_on"] ?? true) ? [{ value: "till_receipt", label: t("money.way.till_receipt"), icon: "receipt" } as const] : []), { value: "card", label: t("money.way.card"), icon: "credit-card" }] satisfies readonly { value: HandWay; label: string; icon: IconName }[]} value={byHand} onPick={setWay} />
                {byHand === "till_receipt" ? <TextField mono label={t("money.pay.receipt")} hint={t("money.back.receiptHint")} autoComplete="off" maxLength={40} value={receipt} onChange={(e) => setReceipt(e.target.value)} /> : null}
              </>
            )}
            <p className="mut">{t(online ? "money.back.sameWay" : "money.back.byHand")} {!plain && yes(shop["refund_on"] ?? true) && str(invoice["buyer_email"]) !== null ? rich("money.back.mail", { who: <bdi>{who}</bdi> }) : null}</p>
          </fieldset>
        </Card>
      </div>
      {v.events.length + v.credits.length > 0 ? <Card title={t("money.back.before")}>{past}</Card> : null}
    </Page>
  );
}
