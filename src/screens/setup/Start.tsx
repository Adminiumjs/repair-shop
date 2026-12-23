/**
 * The first set-up, five short steps from an empty app to the first item: the country and its money, what is repaired, the
 * name and the hours, how customers pay, one price. Each step saves what it holds. All but the first can be left for later:
 * a price without a currency says nothing.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useSaving } from "../../components/saving.tsx";
import { Btn, classes, Go, Icon, Initials, Say, SelectField, TextField, Tick } from "../../components/ui.tsx";
import { hrefOf } from "../../app/address.ts";
import { countryOf, currenciesIn, currencyIn } from "../../data/countries.ts";
import { num, str, wordsIn, yes } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { browserLanguages } from "../../i18n/locale.ts";
import { KIND_SEEDS } from "../../kinds/seeds.ts";
import { logoOf } from "../../staff/Frame.tsx";
import { mayOpen } from "../../staff/nav.ts";
import { priceIn } from "../../staff/ports/counter.ts";
import { chooseKinds, faultOf, hoursInWords, hoursOf, nameOf, paysOnline, saveHours, saveSettings, setCurrency, type ShopNow, type StaffPort } from "../../staff/ports/setup.ts";
import { nameTiedTo, putMyself } from "../../staff/ports/signin.ts";
import { goStaff, staff } from "../../staff/state.ts";
import { typed } from "../../i18n/format.ts";
import { useAsync } from "../../state/useAsync.ts";
import { dayName, HoursRows, KindCard, onEnter, refresh, toFault, Wrong } from "./parts.tsx";
import { bankFields, countriesIn, readAll, type Typed } from "./sections.ts";
import { faultWords, Setting } from "./Setting.tsx";

export const STEPS = ["country", "kinds", "name", "pay", "price"] as const;
export type StepKey = (typeof STEPS)[number];
export const isStep = (rest: string | null): rest is StepKey => (STEPS as readonly (string | null)[]).includes(rest);

interface StepProps {
  port: StaffPort;
  shop: ShopNow;
}
/** The bar of the first set-up in place of the shop's menu, the step's own words, and what goes on from it at the bottom. */
function Step({ port, step, shop, title, sub, wide = false, saving, left, go, onGo, later = true, blocked = false, children }: StepProps & { step: StepKey; title: string; sub?: string; wide?: boolean; saving: ReturnType<typeof useSaving>; left?: ReactNode; go: string; onGo: () => void; later?: boolean; blocked?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const at = STEPS.indexOf(step);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) head.current?.focus();
  }, []);
  const next = STEPS[at + 1];
  const { name } = port.me();
  return (
    <main id="main" className="page su-start" tabIndex={-1}>
      <header className="su-bar">
        <span className="logo" aria-hidden="true"><bdi dir="ltr">{logoOf(nameOf(shop.settings) ?? t("app.name"))}</bdi></span>
        <b className="su-name">{t("setup.start.title")}</b>
        <span className="grow" />
        <ol className="su-steps" aria-label={t("common.steps")}>
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === at ? "step" : undefined}>
              <Go href={hrefOf("setup", s)} onGo={() => goStaff("setup", s)}>
                <span className={classes("su-no", i < at && "done")}>{i < at ? <Icon name="check" size={16} /> : i + 1}</span>
                <span>{t(`setup.step.${s}`)}</span>
              </Go>
            </li>
          ))}
        </ol>
        <button type="button" className="me" aria-label={`${t("common.menu")}: ${name}`} onClick={() => staff.set({ menuOpen: true })}><Initials name={name} size={34} /></button>
      </header>
      <div className={classes("p-body", !wide && "su-small")} onKeyDown={onEnter(() => { if (!blocked) onGo(); })}>
        <div className="su-head">
          <h1 ref={head} tabIndex={-1}>{title}</h1>
          {sub === undefined ? null : <p>{sub}</p>}
        </div>
        {children}
        <Wrong saving={saving} onRetry={onGo} />
      </div>
      <footer className="p-foot">
        {at > 0 ? <Btn size="big" kind="quiet" icon="arrow-left" onClick={() => goStaff("setup", STEPS[at - 1]!)}>{t("common.back")}</Btn> : null}
        {left}
        <span className="grow" />
        {later ? <Btn size="big" kind="quiet" className="su-later" onClick={() => (next === undefined ? goStaff("setup", "overview") : goStaff("setup", next))}>{t("setup.start.later")}</Btn> : null}
        <Btn size="big" kind="main" className="su-go" busy={saving.busy} disabled={blocked} onClick={onGo}>{go}</Btn>
      </footer>
    </main>
  );
}

function CountryStep({ port, shop }: StepProps) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  const { money } = shop;
  const was = str(shop.settings?.["country"]);
  const [country, setCountry] = useState(() => was ?? countryOf([port.zone(), Intl.DateTimeFormat().resolvedOptions().timeZone], browserLanguages()) ?? "");
  const [picked, setPicked] = useState<string | null>(null);
  const currency = picked ?? money.currency ?? currencyIn(country) ?? "";
  const [countries, currencies] = useMemo(() => [countriesIn(locale), currenciesIn(locale)], [locale]);
  // Prices, estimates and invoices that are there were meant in the money they were typed in.
  const billed = useAsync(async () => money.mayChange && money.currency !== null && (await port.rows("invoices", { limit: 1 })).length > 0, [port, money.currency]);
  const fixed = billed.status !== "ready" || billed.value;
  const goOn = () => void saving.run(async () => {
    if (money.mayChange && currency !== money.currency) await setCurrency(port, currency);
    if (country !== "" && country !== was) await saveSettings(port, { country });
    await refresh(port);
    goStaff("setup", "kinds");
  });
  return (
    <Step port={port} shop={shop} step="country" title={t("setup.country.title")} saving={saving} go={t("setup.start.go")} onGo={goOn} later={false} blocked={money.mayChange && currency === ""}>
      <SelectField label={t("setup.set.country")} value={country} onChange={(e) => setCountry(e.target.value)} options={[{ value: "", label: t("setup.set.choose") }, ...countries]} />
      {!money.mayChange ? (
        money.currency === null ? <Say tone="warn" icon="circle-alert" title={t("setup.miss.currency")}>{t("setup.miss.currency.sub")} {t("setup.byOwner")}</Say> : <Say tone="n" icon="wallet" title={t("setup.country.is", { c: nameOfMoney(currencies, money.currency) })}>{t("setup.country.byOwner")}</Say>
      ) : fixed && money.currency !== null ? (
        <Say tone="n" icon="wallet" title={t("setup.country.is", { c: nameOfMoney(currencies, money.currency) })}>{billed.status === "ready" ? t("setup.country.fixed") : null}</Say>
      ) : (
        <SelectField label={t("setup.country.currency")} hint={t("setup.country.currencySub")} value={currency} onChange={(e) => setPicked(e.target.value)} options={[...(currency === "" ? [{ value: "", label: t("setup.set.choose") }] : []), ...currencies, ...(currency === "" || currencies.some((c) => c.value === currency) ? [] : [{ value: currency, label: currency }])]} />
      )}
    </Step>
  );
}
const nameOfMoney = (list: readonly { value: string; label: string }[], code: string): string => list.find((c) => c.value === code)?.label ?? code;

function KindsStep({ port, shop }: StepProps) {
  const { t } = useI18n();
  const saving = useSaving();
  const inUse = shop.kinds.filter((k) => k.active).map((k) => k.key);
  const [chosen, setChosen] = useState<readonly string[]>(inUse);
  const n = chosen.length;
  const goOn = () => void saving.run(async () => {
    await chooseKinds(port, chosen);
    await refresh(port);
    goStaff("setup", "name");
  });
  return (
    <Step port={port} shop={shop} step="kinds" wide title={t("setup.start.what")} sub={t("setup.start.whatSub")} saving={saving} go={t("setup.start.go")} onGo={goOn} blocked={n === 0} left={<span className="su-count" role="status">{n === 0 ? t("setup.start.none") : n === 1 ? t("setup.start.one") : t("setup.start.many", { n })}</span>}>
      {inUse.length > 0 ? <Say tone="info" icon="info" title={t("setup.start.welcome")}>{inUse.length === 1 ? t("setup.start.stillOne") : t("setup.start.still", { n: inUse.length })}</Say> : null}
      <div className="su-kinds" role="group" aria-label={t("setup.start.what")}>
        {KIND_SEEDS.map((s) => <KindCard key={s.key} seed={s} on={chosen.includes(s.key)} onPick={() => setChosen(chosen.includes(s.key) ? chosen.filter((k) => k !== s.key) : [...chosen, s.key])} />)}
      </div>
    </Step>
  );
}

function NameStep({ port, shop }: StepProps) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  const [name, setName] = useState(nameOf(shop.settings) ?? "");
  const [phone, setPhone] = useState(str(shop.settings?.["phone"]) ?? "");
  const [hours, setHours] = useState(() => hoursOf(shop.hours));
  const me = port.me();
  const known = me.id === null || nameTiedTo(shop.team, me.id) !== null;
  // Whoever only sets the shop up does not stand on its jobs, unless they say so.
  const [mine, setMine] = useState(me.role !== "set-up");
  const [own, setOwn] = useState(me.name);
  const bad = hours.some((d) => faultOf(d) !== null);
  const goOn = () => void saving.run(async () => {
    const patch = {
      ...(name.trim() !== "" && name.trim() !== nameOf(shop.settings) ? { shop_name: name.trim() } : {}),
      ...(phone.trim() !== (str(shop.settings?.["phone"]) ?? "") ? { phone: str(phone) } : {}),
      ...(str(shop.settings?.["hours_text"]) === null ? { hours_text: str(hoursInWords(hours, (d) => dayName(locale, d, "short"))) } : {}),
    };
    if (Object.keys(patch).length > 0) await saveSettings(port, patch);
    await saveHours(port, hours);
    if (!known && mine) await putMyself(port, own);
    await refresh(port);
    goStaff("setup", "pay");
  });
  return (
    <Step port={port} shop={shop} step="name" title={t("setup.step.name")} saving={saving} go={t("setup.start.go")} onGo={goOn} blocked={bad}>
      <TextField label={t("setup.start.name")} value={name} maxLength={120} autoComplete="organization" onChange={(e) => setName(e.target.value)} />
      <TextField label={t("setup.start.phone")} value={phone} type="tel" maxLength={40} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />
      {known ? null : (
        <div className="col su-self">
          <Tick on={mine} onChange={setMine} label={t("setup.start.self")} sub={t("setup.start.selfSub")} />
          {mine ? <TextField label={t("setup.who.own")} value={own} maxLength={120} autoComplete="name" onChange={(e) => setOwn(e.target.value)} /> : null}
        </div>
      )}
      <h2>{t("setup.start.open")}</h2>
      <HoursRows hours={hours} onChange={setHours} short />
    </Step>
  );
}

function PayStep({ port, shop }: StepProps) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  const was = yes(shop.settings?.["till_receipts_on"] ?? true);
  const [till, setTill] = useState(was);
  const online = paysOnline(port);
  const [bank, setBank] = useState<Typed>({});
  const [tried, setTried] = useState(false);
  const { patch, faults } = readAll(bank, shop.settings, locale);
  const goOn = () => {
    setTried(true);
    if (Object.keys(faults).length > 0) return toFault();
    void saving.run(async () => {
      if (till !== was) patch["till_receipts_on"] = till;
      if (Object.keys(patch).length > 0) {
        await saveSettings(port, patch);
        await refresh(port);
      }
      goStaff("setup", "price");
    });
  };
  return (
    <Step port={port} shop={shop} step="pay" title={t("setup.pay.title")} saving={saving} go={t("setup.start.go")} onGo={goOn}>
      <ul className="su-pay">
        <li className="card"><Tick on={till} onChange={setTill} label={<b>{t("setup.pay.till")}</b>} sub={t("setup.pay.tillSub")} /></li>
        <li className="card">
          <div className="row"><Icon name="landmark" size={26} className="su-glyph" /><span><b>{t("setup.pay.transfer")}</b><span className="hint">{t("setup.pay.transferSub")}</span></span></div>
          <div className="su-form su-gap">
            {bankFields(shop.settings).map((i) => <Setting key={i.column} i={i} draft={{ shop: shop.settings, typed: bank, faults: tried ? faultWords(faults) : {}, put: (column, said) => setBank((b) => ({ ...b, [column]: said })) }} />)}
          </div>
        </li>
        <li className="card row"><Icon name={online ? "circle-check" : "send"} size={26} className="su-glyph" /><span><b>{t("setup.pay.online")}</b><span className="hint">{t(online ? "setup.pay.onlineOn" : "setup.pay.onlineSub")}</span></span></li>
      </ul>
    </Step>
  );
}

function PriceStep({ port, shop }: StepProps) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  const kind = shop.kinds.find((k) => k.active && k.packages.some((p) => yes(p["active"])));
  // A service says more about a shop than a flat tyre does.
  const packs = (kind?.packages ?? []).filter((p) => yes(p["active"]));
  const pack = packs.find((p) => p["key"] === "small") ?? packs.find((p) => !yes(p["quick"])) ?? packs[0];
  const was = num(pack?.["price"]);
  const rate = num(shop.settings?.["tax_rate"]) ?? 0;
  const [price, setPrice] = useState(was === null ? "" : typed(was, locale));
  const [vat, setVat] = useState(rate === 0 ? "" : String(rate).replace(".", locale.startsWith("en") ? "." : ","));
  const [tried, setTried] = useState(false);
  const first = mayOpen(port.me(), "dropoff");
  const withTax = yes(shop.settings?.["prices_with_tax"] ?? true);
  const [cost, percent] = [priceIn(price), priceIn(vat)];
  const badPrice = price.trim() !== "" && cost === null;
  const badVat = vat.trim() !== "" && (percent === null || percent > 100);
  const goOn = () => {
    setTried(true);
    if (badPrice || badVat) return;
    void saving.run(async () => {
      if (percent !== null && percent !== rate) await saveSettings(port, { tax_rate: percent });
      if (pack !== undefined && cost !== null && cost !== was) await port.update("packages", String(pack["id"]), { price: cost });
      await refresh(port);
      if (first) goStaff("dropoff");
      else goStaff("setup", "overview");
    });
  };
  if (kind === undefined || pack === undefined)
    return (
      <Step port={port} shop={shop} step="price" title={t("setup.price.title")} saving={saving} go={t("setup.miss.kinds.do")} onGo={() => goStaff("setup", "kinds")}>
        <p>{t("setup.price.noKind")}</p>
      </Step>
    );
  return (
    <Step port={port} shop={shop} step="price" title={t("setup.price.title")} sub={t("setup.price.sub")} saving={saving} go={t(first ? "setup.price.first" : "setup.price.save")} onGo={goOn}>
      <div className="card pad su-first">
        <Icon name="tag" size={28} className="su-glyph" />
        <span className="grow"><b>{wordsIn(pack["name"], locale)}</b><span className="mut">{wordsIn(kind.row["name"], locale)} · {t("setup.price.minutes", { n: num(pack["minutes"]) ?? 0 })}</span></span>
        <TextField label={t(withTax ? "setup.pack.priceWith" : "setup.pack.priceNet")} mono inputMode="decimal" value={price} placeholder={typed(0, locale)} error={tried && badPrice ? t("setup.pack.badPrice") : undefined} onChange={(e) => setPrice(e.target.value)} />
      </div>
      <TextField label={t("setup.price.vat")} mono inputMode="decimal" className="su-short" value={vat} hint={t("setup.price.vatSub")} error={tried && badVat ? t("setup.set.bad.percent") : undefined} onChange={(e) => setVat(e.target.value)} />
    </Step>
  );
}

const SHOWN = { country: CountryStep, kinds: KindsStep, name: NameStep, pay: PayStep, price: PriceStep };
export function Start({ step, ...props }: StepProps & { step: StepKey }) {
  const Shown = SHOWN[step];
  return <Shown {...props} />;
}
