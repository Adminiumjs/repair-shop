/** Set-up: the first steps while the shop is empty; after that what is still missing, what each is for, and the ways in. */
import type { ScreenProps } from "../../app/staffScreens.ts";
import { hrefOf } from "../../app/address.ts";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Chip, Go, Icon, Say, type IconName } from "../../components/ui.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { Page } from "../../staff/Frame.tsx";
import { mayOpen } from "../../staff/nav.ts";
import { missingIn, nameOf, readShop, type Missing, type MissingKey, type ShopNow, type StaffPort } from "../../staff/ports/setup.ts";
import { goStaff } from "../../staff/state.ts";
import type { StaffView } from "../../surface-nav.ts";
import { ADMINIUM, PageAddress, pageWords } from "./CustomerPage.tsx";
import { typedStill } from "./kept.ts";
import { useShop } from "./parts.tsx";
import type { Section } from "./sections.ts";
import { isStep, Start } from "./Start.tsx";

const ICONS = { currency: "wallet", page: "globe", mails: "mail", bank: "landmark", kinds: "list-checks", name: "store", address: "map-pin", vat: "receipt", taxid: "receipt-text", prices: "tag", hours: "clock", reply: "reply", team: "users-round", terms: "scale", texts: "message-square" } as const satisfies Record<MissingKey, IconName>;
const LEADS: Partial<Record<MissingKey, StaffView>> = { kinds: "kinds", prices: "packages", hours: "hours" };
const SECTION: Partial<Record<MissingKey, Section>> = { name: "shop", address: "shop", vat: "prices", taxid: "invoices", bank: "invoices", reply: "shop", team: "team" };
/** Adminium's own page for the shop's legal texts. */
const LEGAL = "/studio/legal";

const toSettings = (section: Section): void => goStaff("settings", section);
/** What only Adminium itself can switch on is done there, by whoever may. */
const THERE: Partial<Record<MissingKey, string>> = { page: ADMINIUM.page, mails: ADMINIUM.mails, terms: LEGAL };
function Still({ m, shop }: { m: Missing; shop: ShopNow }) {
  const { t, locale } = useI18n();
  const list = new Intl.ListFormat(locale, { type: "unit", style: "short" }).format((m.texts ?? []).map((kind) => t(`setup.text.${kind}`)));
  const section = SECTION[m.key];
  const view = LEADS[m.key];
  const { page, money } = shop;
  const does = t(`setup.miss.${m.key === "texts" ? "terms" : m.key}.do`);
  const name = m.key === "page" && page.state === "unknown" ? t("setup.page.notAsked") : t(m.key === "prices" ? "nav.packages" : `setup.miss.${m.key}`);
  const owners = m.key === "page" || m.key === "mails" || m.key === "currency";
  const there = THERE[m.key];
  const act = m.key === "texts" || (owners && !money.mayChange) || (m.key === "page" && page.state === "unknown") ? null
    : there !== undefined ? <a className="btn" href={there} target="_top"><Icon name="external-link" /><span>{does}</span></a>
    : <Btn aria-label={`${does}: ${name}`} onClick={() => (section !== undefined ? toSettings(section) : m.key === "kinds" ? goStaff("setup", "kinds") : m.key === "currency" ? goStaff("setup", "country") : goStaff(view!))}>{does}</Btn>;
  return (
    <li>
      <Icon name={ICONS[m.key]} size={24} className="su-glyph" />
      <span className="grow">
        <b>{m.key === "prices" ? t("setup.miss.prices", { n: m.n ?? 0, m: m.of ?? 0 }) : name}</b> {m.check === true ? <Chip tone="warn">{t("setup.over.check")}</Chip> : null}
        <span className="hint">
          {m.key === "page" ? `${t("setup.miss.page.sub")} ${t(pageWords(page.state === "on" ? "unknown" : page.state))}` : t(`setup.miss.${m.key}.sub`, { list })}
          {owners && !money.mayChange && !(m.key === "page" && page.state === "unknown") ? ` ${t("setup.byOwner")}` : ""}
        </span>
        {m.key === "page" && page.url !== null ? <PageAddress on={false} url={page.url} /> : null}
      </span>
      {act}
    </li>
  );
}

function Overview({ port, shop }: { port: StaffPort; shop: ShopNow }) {
  const { t } = useI18n();
  const missing = missingIn(shop);
  const open = missing.filter((m) => m.check !== true).length;
  const first = missing.filter((m) => m.first);
  const later = missing.filter((m) => !m.first);
  const begun = shop.kinds.some((k) => k.active);
  const takes = begun && mayOpen(port.me(), "dropoff");
  // Left half way: neither a name nor a price yet.
  const half = begun && nameOf(shop.settings) === null && missing.some((m) => m.key === "prices" && m.n === m.of);
  const inUse = shop.kinds.filter((k) => k.active);
  const list = (title: string, sub: string, items: readonly Missing[]) => (items.length === 0 ? null : <Card title={title} sub={sub}><ul className="su-still">{items.map((m) => <Still key={m.key} m={m} shop={shop} />)}</ul></Card>);
  const ways: { view: StaffView; icon: IconName; sub: string }[] = [
    { view: "kinds", icon: "list-checks", sub: inUse.length === 1 ? t("setup.over.kind1") : t("setup.over.kinds", { n: inUse.length }) },
    { view: "packages", icon: "tag", sub: t("setup.pack.sub") },
    { view: "hours", icon: "clock", sub: t("setup.over.hours") },
    { view: "settings", icon: "sliders-horizontal", sub: typedStill(port) ? t("setup.over.unsaved") : t("setup.over.settings") },
  ];
  return (
    <Page className="su" title={t("setup.setup.title")} sub={open === 0 ? t("setup.over.done") : open === 1 ? t("setup.over.open1") : t("setup.over.open", { n: open })} act={takes ? <><span className="grow" /><Btn size="big" kind="main" className="su-go" icon="inbox" onClick={() => goStaff("dropoff")}>{t("setup.over.take")}</Btn></> : undefined}>
      {half ? <Say tone="info" icon="info" title={t("setup.start.welcome")} act={<Btn kind="main" onClick={() => goStaff("setup", "name")}>{t("setup.start.go")}</Btn>}>{inUse.length === 1 ? t("setup.start.stillOne") : t("setup.start.still", { n: inUse.length })}</Say> : null}
      {!begun ? <Say tone="warn" icon="list-checks" title={t("setup.over.nothing")} /> : null}
      <div className="su-over">
        <div className="col">
          {list(t("setup.over.first"), t("setup.over.firstSub"), first)}
          {list(t("setup.over.later"), t("setup.over.laterSub"), later)}
          {missing.length === 0 ? <Say tone="pos" icon="circle-check" title={t("setup.over.all")}>{t("setup.over.doneSub")}</Say> : null}
        </div>
        <div className="col">
          <Card title={t("setup.over.change")}>
            <ul className="su-ways">
              {ways.map((w) => (
                <li key={w.view}>
                  <Go href={hrefOf(w.view)} onGo={() => (w.view === "settings" ? toSettings("shop") : goStaff(w.view))}>
                    <Icon name={w.icon} size={24} className="su-glyph" />
                    <span className="grow"><b>{t(`nav.${w.view}` as "nav.kinds")}</b><span className="hint">{w.sub}</span></span>
                    <Icon name="chevron-right" />
                  </Go>
                </li>
              ))}
            </ul>
          </Card>
          {shop.page.state === "on" && shop.page.url !== null ? <Card title={t("setup.page.title")}><p className="mut su-lead">{t("setup.page.onSub")}</p><PageAddress on url={shop.page.url} /></Card> : null}
          <Card title={t("setup.points.title")}>
            <p>{t("setup.points.short")}</p>
            <Btn kind="quiet" icon="scale" onClick={() => toSettings("points")}>{t("setup.points.read")}</Btn>
          </Card>
        </div>
      </div>
    </Page>
  );
}

export default function SetUp({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const read = useShop(() => readShop(port));
  if (read.status !== "ready") return <Page className="su" title={t("setup.setup.title")}>{read.status === "loading" ? <Loading /> : <NotRead error={read.error} onRetry={read.reload} />}</Page>;
  const step = isStep(rest) ? rest : rest === null && !read.value.kinds.some((k) => k.active) ? "country" : null;
  return step === null ? <Overview port={port} shop={read.value} /> : <Start step={step} port={port} shop={read.value} />;
}
