/** The small parts of the page for customers: the shop's own card, what went wrong, and the language. */
import type { ReactNode } from "react";

import { Btn, Card, Icon, Mono, Say } from "../../components/ui.tsx";
import { hourRows, dayNamed } from "../../data/public/week.ts";
import type { Offer, Shop, Trouble } from "../../data/public/port.ts";
import { wordsIn } from "../../data/rows.ts";
import { weekdayText } from "../../i18n/format.ts";
import { useI18n, type T } from "../../i18n/index.tsx";
import { LANGUAGES, matchLanguage, NATIVE, setLanguage, type Language } from "../../i18n/locale.ts";

export const Phone = ({ number }: { number: string }) => (
  <a href={`tel:${number.replace(/[^\d+]/g, "")}`}>
    <bdi dir="ltr">{number}</bdi>
  </a>
);

/** Opening hours as the shop wrote them, else read out of its week: "Mon to Fri 09:00–18:00, Sat 10:00–14:00". */
export function hoursLine(shop: Shop, offer: Offer, locale: string, t: T): string {
  const own = wordsIn(shop.hours, locale);
  if (own !== "") return own;
  const name = (weekday: string) => weekdayText(locale, dayNamed(weekday));
  return hourRows(offer.hours)
    .map((r) => t("slot.hours", { days: r.from === r.to ? name(r.from) : t("slot.hoursSpan", { from: name(r.from), to: name(r.to) }), times: `${r.opens}–${r.closes}` }))
    // A day and its times stay on one line.
    .map((row) => row.replace(/ (?=\d)/, "\u00a0"))
    .join(locale.startsWith("ar") ? "، " : ", ");
}
/** A line with its times in the figures' face. */
const Timed = ({ line }: { line: string }) => <>{line.split(/(\d{1,2}[:.]\d{2}\s?[–-]\s?\d{1,2}[:.]\d{2})/).map((part, i) => (i % 2 === 1 ? <Mono key={i}>{part}</Mono> : part))}</>;

export function ShopCard({ shop, offer }: { shop: Shop; offer: Offer }) {
  const { t, locale } = useI18n();
  const where = [shop.street, shop.city].filter((x) => x !== null).join(", ");
  const hours = hoursLine(shop, offer, locale, t);
  if (where === "" && shop.phone === null && hours === "") return null;
  return (
    <Card title={t("slot.shop")} className="sl-shop">
      <address>
        {where === "" ? null : <span><bdi>{where}</bdi></span>}
        {shop.phone === null ? null : <span><Phone number={shop.phone} /></span>}
        {hours === "" ? null : <span className="mut" dir="auto"><Timed line={hours} /></span>}
      </address>
    </Card>
  );
}

/** "10 minutes", "2 hours": how long to wait, rounded up. */
export function waitText(locale: string, seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const [n, unit] = minutes < 90 ? [minutes, "minute"] : [Math.ceil(minutes / 60), "hour"];
  return new Intl.NumberFormat(locale.startsWith("ar") ? `${locale}-u-nu-latn` : locale, { style: "unit", unit, unitDisplay: "long" }).format(n);
}

/** Why nothing was sent, or read, and what to do now. */
export function SendTrouble({ trouble, phone, reading = false, onRetry }: { trouble: Trouble; phone: string | null; reading?: boolean; onRetry?: () => void }) {
  const { t, rich, locale } = useI18n();
  const again = onRetry === undefined ? undefined : <Btn icon="refresh-cw" onClick={onRetry}>{t("slot.retry")}</Btn>;
  const call = phone === null ? null : <Phone number={phone} />;
  if (trouble.why === "many") {
    const time = trouble.seconds === null ? null : waitText(locale, trouble.seconds);
    return (
      <Say tone="danger" icon="circle-x" title={t("slot.many")} act={reading ? again : undefined}>
        {time === null ? (call === null ? t("slot.manyLater") : rich("slot.manyLaterCall", { phone: call })) : call === null ? t("slot.manyIn", { time }) : rich("slot.manyInCall", { time: <span>{time}</span>, phone: call })}
      </Say>
    );
  }
  if (trouble.why === "offline") return <Say tone="warn" icon="wifi-off" title={t("slot.offline")} act={again}>{reading ? undefined : t("slot.offlineSub")}</Say>;
  return <Say tone="danger" icon="circle-x" act={again}>{reading ? t("slot.notRead") : call === null ? t("slot.notTaken") : rich("slot.notTakenCall", { phone: call })}</Say>;
}

export function OnItsWay() {
  const { t } = useI18n();
  return (
    <div className="row mut sl-wait" role="status">
      <Icon name="loader-circle" size={22} className="spin" />
      <span>{t("common.loading")}</span>
    </div>
  );
}

/** A problem said under what it is about. */
export const Problem = ({ id, children }: { id?: string; children: ReactNode }) => (
  <p className="err" role="alert" id={id}>
    <Icon name="circle-alert" size={19} />
    <span>{children}</span>
  </p>
);

/** The page's language, each in its own words. */
export function LanguagePicker() {
  const { t, locale } = useI18n();
  return (
    <span className="sl-lang">
      <select aria-label={t("slot.language")} value={matchLanguage(locale) ?? "en-US"} onChange={(e) => void setLanguage(e.target.value as Language, true)}>
        {LANGUAGES.map((l) => (
          <option key={l} value={l} lang={l}>{NATIVE[l]}</option>
        ))}
      </select>
      <Icon name="chevron-down" size={16} />
    </span>
  );
}
