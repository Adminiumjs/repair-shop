/** What a customer reads: the item, the lines with their price and picture, and the sum. In their own language, on paper too. */
import { Chip, Icon, type IconName, type Tone } from "../../components/ui.tsx";
import { num, str, type Row, theirTitle } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import type { StaffPort } from "../../staff/port.ts";
import { answersOnline, type EstimateRead, type Sum } from "../../staff/ports/estimates.ts";
import { countText, itemOf, partWord, Picture, useTheirWords } from "./shared.tsx";

const URGENT = { safety: { icon: "shield-alert", tone: "danger" }, soon: { icon: "clock", tone: "warn" }, notice: { icon: "info", tone: "info" } } as const satisfies Record<string, { icon: IconName; tone: Tone }>;
export interface Shown {
  port: StaffPort;
  read: EstimateRead;
  estimate: Row | null;
  lines: readonly Row[];
  sum: Sum | null;
  grossOf: (line: Row) => number;
}
export function Preview({ port, read, estimate, lines, sum, grossOf, paper = false }: Shown & { paper?: boolean }) {
  const { t, locale } = useTheirWords(read.job);
  const f = formatFor(locale, port.zone(), port.currency());
  const until = str(estimate?.["valid_until"])?.slice(0, 10) ?? null;
  const phone = str(read.shop["phone"]) ?? "";
  const kind = str(estimate?.["price_type"]) ?? str(read.job["price_type"]) ?? "rough";
  // Nothing to say about a line: its title stands beside its price.
  const bare = (l: Row): boolean => (str(l["urgency"]) === null || paper === true) && l["type"] !== "part" && (num(l["quantity"]) ?? 1) === 1;
  return (
    <div className={paper ? "es-paper" : "es-xp"} lang={locale} dir={locale.startsWith("ar") ? "rtl" : "ltr"}>
      <p className="shop"><b>{str(read.shop["shop_name"])}</b>{paper ? <span> {[read.shop["street"], read.shop["city"], read.shop["phone"]].map(str).filter((x) => x !== null).join(" · ")}</span> : null}</p>
      <div className="in">
        <p><bdi className="no">{str(read.job["number"])}</bdi></p>
        <h3>{paper ? t("estimates.paper.estimate", { item: theirTitle(read.job) ?? "" }) : (theirTitle(read.job) ?? itemOf(read.job))}</h3>
        <p>{str(estimate?.["intro"]) ?? t("estimates.preview.intro")}</p>
        <ol>
          {lines.map((l, i) => (
            <li key={str(l["id"]) ?? String(i)}>
              <div className="about_">
                {str(l["urgency"]) !== null && !paper ? <Chip {...URGENT[l["urgency"] as "safety"]}>{t(`job.urgency.${l["urgency"] as "safety"}`)}</Chip> : null}
                {l["type"] === "part" ? <span className="mut">{partWord(t, l["part_state"])}</span> : null}
                {(num(l["quantity"]) ?? 1) === 1 ? null : <span className="mut">{t("estimates.pieces", { n: countText(num(l["quantity"]) ?? 1, locale) })}</span>}
                {bare(l) ? <b className="grow">{str(l["title"])}</b> : <span className="grow" />}
                {l["type"] === "note" || sum === null || num(l["price"]) === null ? null : <bdi dir="ltr" className="m">{f.money(grossOf(l))}</bdi>}
              </div>
              <div className="mid">
                <div>
                  {bare(l) ? null : <b>{str(l["title"])}</b>}
                  {str(l["note"]) !== null ? <p className="mut">{str(l["note"])}</p> : null}
                </div>
                {str(l["photos"]) !== null || (Array.isArray(l["photos"]) && l["photos"].length > 0) ? <Picture port={port} photos={l["photos"]} type={String(l["type"])} label="" /> : null}
              </div>
              {answersOnline() && !paper && l["type"] !== "note" ? <div className="yn"><span>{t("common.yes")}</span><span>{t("common.no")}</span></div> : null}
            </li>
          ))}
        </ol>
        {sum === null ? null : (
          <div className="sums">
            <p><b>{t("estimates.preview.all")}</b><bdi dir="ltr" className="m">{f.money(sum.total)}</bdi></p>
            <p className="mut">{t("estimates.vatIn", { sum: f.money(sum.tax) })}</p>
          </div>
        )}
        <p className="mut">{t(kind === "rough" ? "estimates.preview.rough" : kind === "eu_form" ? "estimates.preview.eu" : "estimates.preview.fixed")}{until === null ? "" : ` ${t("estimates.preview.until", { day: f.day(until) })}`}</p>
        {answersOnline() ? null : <p className="tell"><Icon name="phone" size={20} /><span>{t("estimates.preview.tell", { phone })}</span></p>}
      </div>
    </div>
  );
}
