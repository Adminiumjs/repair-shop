/**
 * The staff side's frame, and `Page`: each screen's title, a line under it, what is done from it, and its main act at the
 * bottom. On a phone the bar on top is the page's own, and the menu is behind the face.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import "./staff.css";

import { ScanField } from "../components/Scan.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { Choose, classes, Go, Icon, IconBtn, Initials, SelectField } from "../components/ui.tsx";
import { str } from "../data/rows.ts";
import { useI18n } from "../i18n/index.tsx";
import { LANGUAGES, NATIVE, setLanguage, type Language } from "../i18n/locale.ts";
import { hrefOf } from "../app/address.ts";
import { leadsTo } from "./find.ts";
import { menuOf, mayOpen, underOf, type StaffItem } from "./nav.ts";
import type { StaffMe } from "./port.ts";
import { asksSecondFactor } from "./roles.ts";
import { goStaff, staff, useStaff } from "./state.ts";

/** "Speiche & Platine" is "S&P" where there is little room. */
export function logoOf(name: string): string {
  const words = name.split(/\s+/).filter((w) => w !== "" && !/^(gmbh|ug|e\.k\.|ltd|llc)$/i.test(w));
  return words.slice(0, 3).map((w) => (/^[&+]$/.test(w) ? w : w[0]!.toUpperCase())).join("") || "R";
}
function Logo() {
  const { t } = useI18n();
  const name = str(useStaff((s) => s.shop)["shop_name"]) ?? t("app.name");
  return (
    <span className="logo" role="img" aria-label={name}>
      <bdi dir="ltr">{logoOf(name)}</bdi>
    </span>
  );
}
const Entry = ({ item, here, icon = false }: { item: StaffItem; here: boolean; icon?: boolean }) => {
  const { t } = useI18n();
  return (
    <Go href={hrefOf(item.view)} onGo={() => goStaff(item.view)} aria-current={here ? "page" : undefined}>
      {icon ? <Icon name={item.icon} size={20} /> : null}
      {t(item.label)}
    </Go>
  );
};
function Office({ items, at }: { items: readonly StaffItem[]; at: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: KeyboardEvent | MouseEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(ref.current?.contains(e.target as Node) ?? false)) setOpen(false);
    };
    document.addEventListener("keydown", away);
    document.addEventListener("mousedown", away);
    return () => {
      document.removeEventListener("keydown", away);
      document.removeEventListener("mousedown", away);
    };
  }, [open]);
  useEffect(() => setOpen(false), [at]);
  return (
    <div className="office" ref={ref}>
      <button type="button" aria-expanded={open} aria-current={items.some((i) => i.view === at) ? "true" : undefined} onClick={() => setOpen(!open)}>
        {t("nav.office")}
        <Icon name="chevron-down" />
      </button>
      {open ? (
        <div className="card menu">
          {items.map((i) => (
            <Entry key={i.view} item={i} here={i.view === at} icon />
          ))}
        </div>
      ) : null}
    </div>
  );
}
/** A scan in the top bar opens what it names; anything else is looked for on the page that finds jobs. */
async function lookUp(text: string, nothing: string): Promise<void> {
  const { port } = staff.get();
  if (port === null) return;
  const me = port.me();
  const found = await leadsTo(port, text, (view) => mayOpen(me, view)).catch(() => null);
  if (found !== null) goStaff(found.view, found.rest);
  else if (mayOpen(me, "jobs")) goStaff("jobs");
  else staff.set({ toast: nothing });
}

function Menu({ me, onClose }: { me: StaffMe; onClose: () => void }) {
  const { t, locale } = useI18n();
  const { port, view, theme, embedded } = useStaff((s) => s);
  const menu = me.role === null || embedded ? { bar: [], office: [] } : menuOf(me.role);
  const at = underOf(me.role, view);
  return (
    <Sheet title={me.name === "" ? t("common.menu") : me.name} onClose={onClose}>
      {me.role !== null ? <p className="mut">{t(`role.${me.role}`)}</p> : null}
      <nav className="menu" aria-label={t("common.menu")}>
        {me.role !== null && !embedded && mayOpen(me, "photos") ? (
          <Go className="tablet" href={hrefOf("photos")} onGo={() => goStaff("photos")} aria-current={view === "photos" ? "page" : undefined}>
            <Icon name="camera" size={20} />
            {t("nav.photos")}
          </Go>
        ) : null}
        {[...menu.bar, ...menu.office].map((i) => (
          <Entry key={i.view} item={i} here={i.view === at} icon />
        ))}
      </nav>
      <SelectField label={t("staff.language")} value={locale} options={LANGUAGES.map((l) => ({ value: l, label: NATIVE[l] }))} onChange={(e) => void setLanguage(e.target.value as Language, true)} />
      <Choose label={t("staff.look")} value={theme} onPick={(next) => staff.set({ theme: next })} list={[{ value: "light", label: t("staff.light"), icon: "sun" }, { value: "dark", label: t("staff.dark"), icon: "moon" }]} />
      <div className="menu">
        <button type="button" onClick={() => void port?.signOut()}>
          <Icon name="log-out" size={20} />
          {t("staff.signOut")}
        </button>
      </div>
    </Sheet>
  );
}

export function Frame({ me, children }: { me: StaffMe; children: ReactNode }) {
  const { t, locale, dir } = useI18n();
  const { view, embedded, theme, menuOpen, find } = useStaff((s) => s);
  const menu = me.role === null ? null : menuOf(me.role);
  const at = underOf(me.role, view);
  const finds = mayOpen(me, "job");
  const tablet = mayOpen(me, "photos");
  return (
    <div className="rs staff" data-side="staff" data-role={me.role ?? undefined} data-theme={theme} data-embedded={embedded} dir={dir} lang={locale}>
      {embedded && !finds ? null : (
        <header className="top">
          <Logo />
          {menu !== null ? (
            <nav aria-label={t("common.menu")}>
              {tablet ? (
                <Go className="tablet" href={hrefOf("photos")} onGo={() => goStaff("photos")} aria-label={t("nav.photos")} aria-current={view === "photos" ? "page" : undefined}>
                  <Icon name="camera" size={24} />
                </Go>
              ) : null}
              {menu.bar.map((i) => (
                <Entry key={i.view} item={i} here={i.view === at} />
              ))}
              {menu.office.length > 0 ? <Office items={menu.office} at={at} /> : null}
            </nav>
          ) : null}
          <span className="grow" />
          {finds ? <ScanField value={find} onChange={(text) => staff.set({ find: text })} onEnter={(text) => void lookUp(text, t("staff.nothingFound"))} listen={view !== "today" && view !== "jobs"} /> : null}
          <button type="button" className="me" aria-label={`${t("common.menu")}: ${me.name}`} aria-expanded={menuOpen} onClick={() => staff.set({ menuOpen: true })}>
            <Initials name={me.name} size={36} />
            <span>{me.name.split(" ")[0]}</span>
          </button>
        </header>
      )}
      {asksSecondFactor(me) ? (
        <div className="say warn" role="alert">
          <Icon name="shield-check" size={20} />
          <div>
            {t("staff.secondFactor")}{" "}
            <a href="/account/security" target="_top">
              {t("staff.secondFactorDo")}
            </a>
          </div>
        </div>
      ) : null}
      {children}
      {menuOpen ? <Menu me={me} onClose={() => staff.set({ menuOpen: false })} /> : null}
    </div>
  );
}

/** The page somebody lands on takes no focus; the ones they go on to do, where the button they pressed is gone. */
let landed: string | null = null;
/** Where the heading was given the focus: a page that puts its loaded self in place of "Loading" gives it again. */
let placed: string | null = null;
export interface PageProps {
  title: ReactNode;
  sub?: ReactNode;
  /** What is done from the head of the page. */
  actions?: ReactNode;
  /** Where the arrow leads; on a page of the menu there is none. */
  onBack?: () => void;
  /** The main act, always at hand at the bottom. */
  act?: ReactNode;
  /** The page of a tablet that lies on the counter: under 1200 pixels nothing of the shop's menu is on it. */
  whole?: boolean;
  /** The page has a scan field of its own, so the top bar shows none. */
  scans?: boolean;
  className?: string;
  children: ReactNode;
}
export function Page({ title, sub, actions, onBack, act, whole = false, scans = false, className, children }: PageProps) {
  const { t } = useI18n();
  const { port, view, rest } = useStaff((s) => s);
  const head = useRef<HTMLHeadingElement>(null);
  const name = port?.me().name ?? "";
  useEffect(() => {
    const here = `${view}/${rest ?? ""}`;
    if (landed !== null && (landed !== here || placed === here) && document.activeElement === document.body) {
      head.current?.focus();
      placed = here;
    }
    landed = here;
  }, [view, rest]);
  return (
    <main id="main" className={classes("page", whole && "whole", scans && "scans", className)} tabIndex={-1}>
      <header className="p-head">
        {onBack !== undefined ? <IconBtn icon="arrow-left" size={24} quiet label={t("common.back")} onClick={onBack} /> : <span className="narrow"><Logo /></span>}
        <h1 ref={head} tabIndex={-1}>
          {title}
        </h1>
        {sub !== undefined ? <span className="sub-line">{sub}</span> : null}
        <span className="grow" style={{ flexBasis: 0 }} />
        {actions}
        <button type="button" className="me narrow" aria-label={`${t("common.menu")}: ${name}`} onClick={() => staff.set({ menuOpen: true })}>
          <Initials name={name} size={34} />
        </button>
      </header>
      <div className="p-body">{children}</div>
      {act !== undefined ? <footer className="p-foot">{act}</footer> : null}
    </main>
  );
}
