/** An invoice and its credit notes on paper: everything on them is what the rows hold. */
import type { ReactNode } from "react";

import { Mono, Pieces } from "../../components/ui.tsx";
import { num, str, yes, type Row, theirTitle } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import { commaIn, inTheirs, listText, type T } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { cents } from "../../staff/ports/counter.ts";
import { isVoid, openOf, type Issued } from "../../staff/ports/money.ts";
import { transferTo } from "../../staff/ports/setup.ts";
import { byRate, wayOf } from "./parts.tsx";

/** The customer's language, loaded by the page: a paper that asks for it as it is printed would come out in another. */
export interface Words { t: T; locale: string }

/** Only on paper, in the customer's language: everything on it is what the row holds. */
export function Paper({ v, shop, words: { t, locale } }: { v: Issued; shop: Row; words: Words }) {
  const { invoice } = v;
  const mine = useFormat();
  const f = formatFor(locale, mine.zone, str(invoice["currency"]) ?? "EUR");
  const day = (at: unknown) => (str(at) === null ? "–" : f.dayYear(String(at)));
  const money = (x: unknown) => <Mono>{f.money(num(x) ?? 0)}</Mono>;
  const rates = byRate(v.lines);
  const paid = v.payments.filter((p) => !yes(p["voided"]));
  const bank = transferTo(shop);
  return (
    <div className="mo-print" aria-hidden="true" {...inTheirs(locale)}>
      <Head invoice={invoice} shop={shop} t={t} />
      <h2>{t(isVoid(invoice) ? "money.paper.void" : "money.paper.title", { n: String(invoice["number"]) })}</h2>
      <p>{t(invoice["service_from"] === invoice["service_to"] ? "money.paper.day" : "money.paper.dates", { d: day(invoice["issued_on"]), a: day(invoice["service_from"]), b: day(invoice["service_to"]) })}{v.jobs.length > 0 ? <><br />{listText(locale, v.jobs.map((j) => `${String(j["number"])} ${theirTitle(j) ?? ""}`))}</> : null}</p>
      <table>
        <thead><tr><th>{t("money.paper.what")}</th><th>{t("money.paper.quantity")}</th><th>{t("money.net")}</th><th>{t("money.taxAll")}</th><th>{t("money.total")}</th></tr></thead>
        <tbody>
          {v.lines.map((l) => (
            <tr key={String(l["id"])}>
              <td colSpan={l["kind"] === "note" ? 5 : 1}>{str(l["title"])}</td>
              {l["kind"] === "note" ? null : <><td><Mono>{String(num(l["quantity"]) ?? 1)}</Mono></td><td>{money(l["net"])}</td><td><Mono>{`${String(num(l["tax_rate"]) ?? 0)}%`}</Mono></td><td>{money(l["gross"])}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="sum">
        <dt>{t("money.net")}</dt><dd>{money(invoice["net"])}</dd>
        {rates.map((r) => <Pair key={r.rate} k={rates.length === 1 ? t("money.tax", { rate: r.rate }) : t("money.taxOn", { rate: r.rate, x: f.money(r.net) })} v={money(r.tax)} />)}
        <dt className="all">{t("money.total")}</dt><dd className="all">{money(invoice["total"])}</dd>
        {v.credits.map((c) => <Pair key={`c${String(c["id"])}`} k={t("money.paper.credit", { n: String(c["number"]), x: str(c["reason"]) ?? "" })} v={<Mono>{f.money(-(num(c["amount"]) ?? 0))}</Mono>} />)}
        {paid.map((p) => <Pair key={`p${String(p["id"])}`} k={`${t(`money.way.${wayOf(p)}`)}${commaIn(locale)}${day(p["paid_at"])}`} v={money(p["amount"])} />)}
        {cents(invoice["refunded"]) > 0 ? <Pair k={t("money.out.refunded")} v={money(invoice["refunded"])} /> : null}
        {isVoid(invoice) ? null : <Pair k={t("money.still")} v={money(openOf(invoice))} />}
      </dl>
      {openOf(invoice) > 0 ? <p>{t("money.paper.due", { d: day(invoice["due_on"]), n: String(invoice["number"]) })}</p> : null}
      {openOf(invoice) > 0 && bank !== null ? (
        <dl className="sum">
          {(["holder", "iban", "bic", "account", "bankCode"] as const).map((k) => (bank[k] === null ? null : <Pair key={k} k={t(`money.paper.${k}`)} v={<Mono>{bank[k]}</Mono>} />))}
        </dl>
      ) : null}
    </div>
  );
}
/** Who sells and who bought, as the invoice holds them. */
const Head = ({ invoice, shop, t }: { invoice: Row; shop: Row; t: T }) => (
  <>
    <p><Pieces rows={[str(shop["shop_name"]), str(shop["street"]), str(shop["city"]), str(shop["phone"])]} /></p>
    {str(invoice["tax_number"]) === null && str(invoice["vat_id"]) === null ? null : (
      <p>{[["tax_number", "money.paper.taxNumber"], ["vat_id", "money.paper.vatId"]].filter(([c]) => str(invoice[c!]) !== null).map(([c, k]) => t(k as "money.paper.vatId", { n: str(invoice[c!])! })).join(" · ")}</p>
    )}
    <address>{[str(invoice["buyer_name"]), ...(str(invoice["buyer_address"])?.split(", ") ?? []), str(invoice["buyer_tax_id"])].filter((x) => x !== null && x !== "").map((x, i) => <span key={i}>{x}<br /></span>)}</address>
    {str(invoice["order_number"]) === null && str(invoice["buyer_reference"]) === null ? null : (
      <p>{[["order_number", "money.paper.order"], ["buyer_reference", "money.paper.reference"]].filter(([c]) => str(invoice[c!]) !== null).map(([c, k]) => t(k as "money.paper.order", { n: str(invoice[c!])! })).join(" · ")}</p>
    )}
  </>
);
/** A credit note names the invoice it corrects, and the VAT in what is taken off. */
export function CreditPaper({ v, credit, shop, words: { t, locale } }: { v: Issued; credit: Row; shop: Row; words: Words }) {
  const { invoice } = v;
  const mine = useFormat();
  const f = formatFor(locale, mine.zone, str(invoice["currency"]) ?? "EUR");
  const money = (x: unknown) => <Mono>{f.money(num(x) ?? 0)}</Mono>;
  // Only the rates something is taken off at, each with its own VAT.
  const rates = [1, 2, 3].flatMap((n) => ((num(credit[`part_${String(n)}`]) ?? 0) > 0 ? [{ rate: num(credit[`rate_${String(n)}`]) ?? 0, net: num(credit[`net_${String(n)}`]) ?? 0, tax: num(credit[`tax_${String(n)}`]) ?? 0 }] : []));
  return (
    <div className="mo-print" aria-hidden="true" {...inTheirs(locale)}>
      <Head invoice={invoice} shop={shop} t={t} />
      <h2>{t("money.paper.creditTitle", { n: String(credit["number"]) })}</h2>
      <p>{t("money.paper.creditFor", { d: f.dayYear(String(credit["created_at"])), n: String(invoice["number"]), i: f.dayYear(String(invoice["issued_on"])) })}<br />{str(credit["reason"])}</p>
      <dl className="sum">
        <dt>{t("money.net")}</dt><dd>{money(credit["net"])}</dd>
        {rates.map((r) => <Pair key={r.rate} k={rates.length === 1 ? t("money.tax", { rate: r.rate }) : t("money.taxOn", { rate: r.rate, x: f.money(r.net) })} v={money(r.tax)} />)}
        <dt className="all">{t("money.total")}</dt><dd className="all">{money(credit["amount"])}</dd>
      </dl>
    </div>
  );
}
const Pair = ({ k, v }: { k: string; v: ReactNode }) => <><dt>{k}</dt><dd>{v}</dd></>;
