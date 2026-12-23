/** An invoice on paper: Invoices & Receipts draws it from the row; without that add-on this page prints it itself. */
import { useState, type ReactNode } from "react";

import { Mono } from "../../components/ui.tsx";
import { num, str, yes, type Row } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import { matchLanguage } from "../../i18n/locale.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { cents } from "../../staff/ports/counter.ts";
import { isVoid, openOf, paperOf, type Issued } from "../../staff/ports/money.ts";
import { useTheirWords } from "../estimates/shared.tsx";
import { rateOf, wayOf } from "./parts.tsx";

export interface Printing {
  busy: boolean;
  /** The add-on did not answer: the page prints its own. */
  failed: unknown;
  /** Whether this page's own paper is the one that prints. */
  own: boolean;
  print: () => void;
}
export function usePaper(port: StaffPort, v: Issued): Printing {
  const draw = paperOf(port);
  const [state, setState] = useState<{ busy: boolean; failed: unknown }>({ busy: false, failed: null });
  const own = draw === null || state.failed !== null;
  const print = () => {
    if (draw === null || state.failed !== null) return window.print?.();
    // Opened with the press itself: a browser stops a window that opens by itself later.
    const page = window.open("", "_blank");
    setState({ busy: true, failed: null });
    draw("invoice", "invoices", String(v.invoice["id"]), matchLanguage(str(v.jobs[0]?.["language"])) ?? "en-US").then(
      (url) => {
        setState({ busy: false, failed: null });
        if (page !== null) page.location.href = url;
        else window.location.assign(url);
      },
      (error: unknown) => {
        page?.close();
        setState({ busy: false, failed: error });
      },
    );
  };
  return { ...state, own, print };
}

/** Only on paper, in the customer's language: everything on it is what the row holds. */
export function Paper({ v, shop }: { v: Issued; shop: Row }) {
  const { invoice } = v;
  const mine = useFormat();
  const { t, locale } = useTheirWords(v.jobs[0] ?? null);
  const f = formatFor(locale, mine.zone, str(invoice["currency"]) ?? "EUR");
  const day = (at: unknown) => (str(at) === null ? "–" : f.dayYear(String(at)));
  const money = (x: unknown) => <Mono>{f.money(num(x) ?? 0)}</Mono>;
  const rate = rateOf(v.lines.filter((l) => l["kind"] !== "note"));
  const paid = v.payments.filter((p) => !yes(p["voided"]));
  return (
    <div className="mo-print" aria-hidden="true">
      <p>{[str(shop["shop_name"]), str(shop["street"]), str(shop["city"]), str(shop["phone"])].filter((x) => x !== null).join(" · ")}</p>
      {str(invoice["tax_number"]) === null && str(invoice["vat_id"]) === null ? null : (
        <p>{[["tax_number", "money.paper.taxNumber"], ["vat_id", "money.paper.vatId"]].filter(([c]) => str(invoice[c!]) !== null).map(([c, k]) => t(k as "money.paper.vatId", { n: str(invoice[c!])! })).join(" · ")}</p>
      )}
      <address>{[str(invoice["buyer_name"]), ...(str(invoice["buyer_address"])?.split(", ") ?? []), str(invoice["buyer_tax_id"])].filter((x) => x !== null && x !== "").map((x, i) => <span key={i}>{x}<br /></span>)}</address>
      <h2>{t(isVoid(invoice) ? "money.paper.void" : "money.paper.title", { n: String(invoice["number"]) })}</h2>
      <p>{t("money.paper.dates", { d: day(invoice["issued_on"]), a: day(invoice["service_from"]), b: day(invoice["service_to"]) })}{v.jobs.length > 0 ? <><br />{v.jobs.map((j) => `${String(j["number"])} ${str(j["public_title"]) ?? ""}`).join(", ")}</> : null}</p>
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
        <dt>{rate === undefined ? t("money.taxAll") : t("money.tax", { rate })}</dt><dd>{money(invoice["tax"])}</dd>
        <dt className="all">{t("money.total")}</dt><dd className="all">{money(invoice["total"])}</dd>
        {v.credits.map((c) => <Pair key={`c${String(c["id"])}`} k={t("money.paper.credit", { n: String(c["number"]), x: str(c["reason"]) ?? "" })} v={<Mono>{`−${f.money(num(c["amount"]) ?? 0)}`}</Mono>} />)}
        {paid.map((p) => <Pair key={`p${String(p["id"])}`} k={`${t(`money.way.${wayOf(p)}`)}, ${day(p["paid_at"])}`} v={money(p["amount"])} />)}
        {cents(invoice["refunded"]) > 0 ? <Pair k={t("money.out.refunded")} v={money(invoice["refunded"])} /> : null}
        {isVoid(invoice) ? null : <Pair k={t("money.still")} v={money(openOf(invoice))} />}
      </dl>
      {openOf(invoice) > 0 ? <p>{t("money.paper.due", { d: day(invoice["due_on"]), n: String(invoice["number"]) })}</p> : null}
    </div>
  );
}
const Pair = ({ k, v }: { k: string; v: ReactNode }) => <><dt>{k}</dt><dd>{v}</dd></>;
