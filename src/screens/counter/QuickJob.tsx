/** A quick job: they wait, no name needed. What was done, how it is paid, done. */
import { useRef, useState } from "react";

import { iconOf } from "../../components/icons.ts";
import { Loading, NotRead, Offline } from "../../components/States.tsx";
import { Btn, Card, Choose, classes, Icon, Pick, Say, TextField } from "../../components/ui.tsx";
import { num, str, type Row } from "../../data/rows.ts";
import { addDays, instantIn } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { NoTaxNumber } from "../../components/tax.tsx";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { doQuick, emptyItem, emptyPerson, isMail, newQuick, openOn, priceIn, readHours, readKinds, receiptUsed, today, type DraftPerson, type Package, type QuickProgress } from "../../staff/ports/counter.ts";
import { changed, goStaff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { Failed, useSaving } from "./parts.tsx";
import { from } from "./start.ts";

/** The tax that is in a price: the same way round as Adminium works a line out. */
export const taxIn = (gross: number, rate: number): number => Math.round((gross * 100 * rate) / (100 + rate)) / 100;
type Ready = "hour" | "afternoon" | "tomorrow";

export default function QuickJob({ port }: ScreenProps) {
  const { t, rich, locale, colon } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const kinds = useAsync(() => readKinds(port, locale), [port, locale]);
  const [pack, setPack] = useState<Package | null>(null);
  const [more, setMore] = useState(false);
  const [price, setPrice] = useState("");
  const [way, setWay] = useState<"till_receipt" | "card" | null>(null);
  const [receipt, setReceipt] = useState("");
  const [used, setUsed] = useState<string | null>(null);
  const [person, setPerson] = useState<DraftPerson | null>(null);
  const [stays, setStays] = useState(false);
  const [ready, setReady] = useState<Ready>("hour");
  const [tried, setTried] = useState(false);
  const [last, setLast] = useState<{ job: Row; sum: number } | null>(null);
  const progress = useRef<QuickProgress>(newQuick());
  const saving = useSaving();

  if (kinds.status === "error") return <Page title={t("counter.quick.title")}><NotRead error={kinds.error} onRetry={kinds.reload} /></Page>;
  if (kinds.status === "loading") return <Page title={t("counter.quick.title")}><Loading /></Page>;
  const all = kinds.value.flatMap((k) => k.packages.map((p) => ({ p, icon: iconOf(k.icon) })));
  const quick = all.filter(({ p }) => p.quick);
  const others = all.filter(({ p }) => !p.quick);
  const shown = [...(pack !== null && !pack.quick && !more ? all.filter(({ p }) => p.id === pack.id) : []), ...quick, ...(more ? others : [])];
  const asks = pack !== null && (pack.from || pack.price === null);
  const sum = pack === null ? null : asks ? priceIn(price) : pack.price;
  const low = pack?.from === true && pack.price !== null && sum !== null && sum < pack.price;
  const lacks = pack === null || sum === null || (!stays && (way === null || (way === "till_receipt" && (receipt.trim() === "" || used !== null)))) || (person !== null && (person.name.trim() === "" || (person.email !== "" && !isMail(person.email))));
  const half = saving.failed && progress.current.job !== undefined;
  const pick = (p: Package) => {
    setPack(p);
    setMore(false);
    setPrice("");
    setLast(null);
    if (!p.quick) setStays(false);
  };
  const done = () => {
    if (lacks || pack === null || sum === null || way === null) return setTried(true);
    void saving.run(async () => {
      if (way === "till_receipt" && progress.current.invoice === undefined) {
        const on = await receiptUsed(port, receipt);
        if (on !== null) return setUsed(on);
      }
      try {
        const job = await doQuick(port, { pack, item: (kinds.status === "ready" ? kinds.value : []).find((k) => k.id === pack.kindId)?.word || pack.name, price: sum, way, receipt, person, settings: shop }, progress.current);
        setLast({ job, sum });
      } catch (error) {
        if (refusalOf(error)?.column === "till_receipt_no") return setUsed((await receiptUsed(port, receipt)) ?? "");
        throw error;
      }
      progress.current = newQuick();
      setPack(null);
      setWay(null);
      setReceipt("");
      setPrice("");
      setPerson(null);
      setTried(false);
      changed();
    });
  };
  /** It stays after all: a drop-off like any other, with the package kept. */
  const staying = () =>
    void saving.run(async () => {
      if (pack === null) return setTried(true);
      const hours = await readHours(port);
      const day = today(port);
      const tomorrow = Array.from({ length: 14 }, (_, i) => addDays(day, i + 1)).find((d) => openOn(hours, d) !== null) ?? addDays(day, 1);
      const at = ready === "hour" ? new Date(port.now() + 3_600_000).toISOString() : instantIn(ready === "afternoon" ? day : tomorrow, ready === "afternoon" ? "16:00" : (openOn(hours, tomorrow)?.opens ?? "09:00"), port.zone());
      from.items = [emptyItem({ kindId: pack.kindId, first: "package", packageId: pack.id, price: asks ? price : "", fault: `${pack.name}.`, readyBy: at })];
      goStaff("dropoff");
    });
  const tile = ({ p, icon }: (typeof all)[number]) => (
    <button key={p.id} type="button" className={classes("btn", p.id === pack?.id && "on")} aria-pressed={p.id === pack?.id} onClick={() => pick(p)}>
      <span className="row"><Icon name={p.id === pack?.id ? "check" : icon} size={22} />{p.name}</span>
      <span className="c-price">{p.price === null ? t("counter.first.priceAsk") : p.from ? t("counter.from", { s: f.money(p.price) }) : f.money(p.price)}</span>
    </button>
  );
  const rate = num(shop["tax_rate"]) ?? 0;
  return (
    <Page
      className="c-quick"
      title={t("counter.quick.title")}
      sub={t("counter.quick.sub")}
      act={
        <>
          {sum !== null && last === null ? <span className="row wrap"><span className="c-sum"><bdi>{f.money(sum)}</bdi></span>{rate > 0 ? <span className="mut">{rich("counter.vatIn", { v: f.money(taxIn(sum, rate)) })}</span> : null}</span> : null}
          <span className="grow" />
          {stays ? <Btn kind="main" size="big" onClick={staying}>{t("counter.quick.who")}</Btn> : <Btn kind="main" size="big" icon={half ? "rotate-ccw" : "check"} className="c-done" busy={saving.busy} disabled={last !== null || pack === null || way === null} onClick={done}>{half ? t("common.tryAgain") : t("counter.promise.done")}</Btn>}
        </>
      }
    >
      {last !== null ? (
        <Say tone="pos" icon="circle-check" title={rich("counter.quick.done", { no: String(last.job["number"]), s: f.money(last.sum) })} act={<Btn icon="printer" onClick={() => window.print?.()}>{t("counter.quick.slip")}</Btn>}>
          {t("counter.quick.next")}
        </Say>
      ) : half ? (
        <Say tone="danger" icon="circle-x" title={t(progress.current.invoice === undefined ? "counter.quick.halfInvoice" : "counter.quick.halfPayment")}>{t("counter.quick.halfSub", { no: String(progress.current.job!["number"]) })}</Say>
      ) : saving.failed && refusalOf(saving.error) === null ? <Offline onRetry={done} /> : null}
      {saving.failed && refusalOf(saving.error) !== null ? <Failed saving={saving} /> : null}
      {stays ? null : <NoTaxNumber port={port} />}
      <div className="c-turned q">
        <Card title={t("counter.quick.what")}>
          <div className="c-packs">
            {shown.map(tile)}
            {others.length > 0 && !more ? <button type="button" className="btn" onClick={() => setMore(true)}><span className="row"><Icon name="ellipsis" size={22} />{t("counter.quick.another")}</span></button> : null}
          </div>
          {asks && pack !== null ? <div className="c-short c-gap"><TextField mono inputMode="decimal" autoFocus label={pack.price === null ? t("counter.first.price") : t("counter.quick.priceFrom", { s: f.money(pack.price) })} hint={low ? t("counter.quick.low") : undefined} value={price} error={tried && sum === null ? t("counter.first.noPrice") : undefined} onChange={(e) => setPrice(e.target.value)} /></div> : null}
        </Card>
        {stays ? (
          <Card title={t("counter.quick.stays")}>
            <div className="col">
              <Say tone="info" icon="inbox" title={t("counter.quick.normal")}>{pack === null ? t("counter.quick.pickFirst") : t("counter.quick.keptPack", { x: pack.name })}</Say>
              <Choose<Ready> label={t("counter.promise.ready")} value={ready} onPick={setReady} list={[{ value: "hour", label: t("counter.quick.hour") }, { value: "afternoon", label: t("counter.quick.afternoon") }, { value: "tomorrow", label: t("counter.quick.tomorrow") }]} />
            </div>
          </Card>
        ) : (
          <Card title={t("counter.hand.how")}>
            <div className="c-pair">
              <Pick size="big" icon="receipt" on={way === "till_receipt"} onPick={() => { setWay("till_receipt"); setLast(null); }}>{t("counter.way.till_receipt")}</Pick>
              <Pick size="big" icon="credit-card" on={way === "card"} onPick={() => { setWay("card"); setLast(null); }}>{t("counter.way.card")}</Pick>
            </div>
            {way === "till_receipt" ? (
              <div className="c-gap c-receipt">
                <TextField mono inputMode="numeric" autoFocus autoComplete="off" label={t("counter.receiptNo")} value={receipt} error={used !== null ? (used === "" ? t("counter.hand.usedPlain", { a: receipt }) : t("counter.hand.used", { a: receipt, b: used })) : tried && receipt.trim() === "" ? t("counter.quick.noReceipt") : undefined} onChange={(e) => { setReceipt(e.target.value); setUsed(null); }} onKeyDown={(e) => { if (e.key === "Enter") done(); }} />
              </div>
            ) : null}
          </Card>
        )}
      </div>
      {person !== null ? (
        <Card title={t("counter.quick.customer")} right={<Btn kind="quiet" onClick={() => setPerson(null)}>{t("counter.quick.noCustomer")}</Btn>}>
          <div className="c-pair wide">
            <TextField label={t("counter.new.name")} autoFocus autoComplete="off" value={person.name} error={tried && person.name.trim() === "" ? t("refused.required") : undefined} onChange={(e) => setPerson({ ...person, name: e.target.value })} />
            <TextField label={t("counter.mailAddress")} autoComplete="off" value={person.email} error={tried && person.email !== "" && !isMail(person.email) ? t("counter.new.badMail") : undefined} hint={t("common.optional")} onChange={(e) => setPerson({ ...person, email: e.target.value })} />
          </div>
        </Card>
      ) : null}
      <div className="row wrap">
        {person === null && !stays ? <Btn icon="user-plus" onClick={() => setPerson(emptyPerson({ language: locale }))}>{t("counter.quick.addCustomer")}</Btn> : null}
        {stays ? <Btn onClick={() => setStays(false)}>{t("counter.quick.goesNow")}</Btn> : <Btn icon="inbox" onClick={() => { setStays(true); setLast(null); }}>{t("counter.quick.itStays")}</Btn>}
      </div>
      {last !== null ? (
        <div className="c-print" aria-hidden="true">
          <article className="c-paper roll">
            <b className="shop">{str(shop["shop_name"])}</b>
            <div>{[str(shop["street"]), str(shop["city"])].filter((x) => x !== null).join(", ")}</div>
            <div className="no">{str(last.job["number"])}</div>
            <div>{f.when(new Date(port.now()).toISOString())}</div>
            <div>{str(last.job["public_title"])}{colon}<b>{f.money(last.sum)}</b></div>
            <p className="end">{t("counter.quick.keepSlip")}</p>
          </article>
        </div>
      ) : null}
    </Page>
  );
}
