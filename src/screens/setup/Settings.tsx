/**
 * The shop's settings, a page of them for each matter. What touches money or the law says beside the field what it changes
 * and from when. What is typed stays while one looks round the other pages, and is saved in one press.
 */
import { useEffect, useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Loading, NotRead } from "../../components/States.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, Card, Chip, Empty, Icon, Say, SelectField, type IconName } from "../../components/ui.tsx";
import { num, str, yes, type Row } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { nameOf, readSettings, saveSettings, transferTo, type StaffPort } from "../../staff/ports/setup.ts";
import { goStaff, tell } from "../../staff/state.ts";
import { PageSays } from "./CustomerPage.tsx";
import { keepTyped, typedBefore } from "./kept.ts";
import { MemberSheet } from "./Member.tsx";
import { onEnter, refresh, useShop, Wrong } from "./parts.tsx";
import { bankFields, isBank, ITEMS, readAll, SECTIONS, sectionOf, type Item, type Section, type SettingColumn, type Typed } from "./sections.ts";
import { faultWords, Setting, type Draft } from "./Setting.tsx";
import { TeamWishes, ThisIsMe } from "./SignIn.tsx";

const ICONS = { shop: "store", prices: "tag", invoices: "receipt-text", left: "archive", slots: "calendar-days", messages: "message-square", team: "users-round", points: "scale" } as const satisfies Record<Section, IconName>;
/** Where a page of settings begins a new matter, and the words over it. */
const HEADS: Partial<Record<SettingColumn, MessageKey>> = {
  invoice_prefix: "setup.group.numbers", transfer_holder: "setup.group.bank", check_fee: "setup.group.dropoff", approve_reminder_on: "setup.group.answers", till_receipts_on: "setup.group.paying", storage_fee_text: "setup.group.words", received_on: "setup.group.repair", invoice_sent_on: "setup.group.money", slot_requested_on: "setup.group.slots",
};
const POINTS = ["texts", "till", "ahead", "link", "types", "left", "warranty", "kept", "eu"] as const;

function Team({ port, team }: { port: StaffPort; team: readonly Row[] }) {
  const { t } = useI18n();
  const f = useFormat();
  const [open, setOpen] = useState<Row | "new" | null>(null);
  return (
    <Card title={t("setup.team.title")} right={<Btn icon="plus" onClick={() => setOpen("new")}>{t("setup.team.new")}</Btn>}>
      <p className="mut su-lead">{t("setup.team.sub")}</p>
      {team.length === 0 ? <Empty>{t("setup.team.none")}</Empty> : (
        <ul className="su-list">
          {team.map((p) => (
            <li key={String(p["id"])}>
              <span className="grow">
                <b>{str(p["name"])}</b> {yes(p["active"]) ? null : <Chip>{t("setup.team.left")}</Chip>}
                <span className="hint">{[str(p["role_note"]), yes(p["at_counter"]) ? t("setup.team.counterShort") : null, num(p["phone_answer_limit"]) === null ? null : t("setup.team.limitShort", { x: f.money(num(p["phone_answer_limit"])!) })].filter((x) => x !== null).join(" · ")}</span>
              </span>
              <Btn kind="quiet" icon="pencil" aria-label={t("setup.changeOf", { n: str(p["name"]) ?? "" })} onClick={() => setOpen(p)}>{t("setup.change")}</Btn>
            </li>
          ))}
        </ul>
      )}
      {open === null ? null : <MemberSheet port={port} row={open === "new" ? null : open} team={team} onClose={() => setOpen(null)} />}
    </Card>
  );
}

export default function Settings({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const section = sectionOf(rest);
  const saving = useSaving();
  const [typed, setTyped] = useState<Typed>(() => typedBefore(port));
  useEffect(() => keepTyped(port, typed), [port, typed]);
  const [tried, setTried] = useState(false);
  const read = useShop(async () => {
    const [shop, team, page, money] = await Promise.all([readSettings(port), port.rows("staff", { order: "name.asc" }), port.customerPage().catch(() => null), port.money()]);
    return { shop, team, page, money };
  });
  const left = Object.keys(typed).length > 0;
  useEffect(() => {
    if (!left) return undefined;
    // Another page of the shop keeps what is typed; closing the window would not.
    const leaving = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", leaving);
    return () => window.removeEventListener("beforeunload", leaving);
  }, [left]);
  const title = t("setup.settings.title");
  if (read.status !== "ready") return <Page className="su" title={title} onBack={() => goStaff("setup", "overview")}>{read.status === "loading" ? <Loading /> : <NotRead error={read.error} onRetry={read.reload} />}</Page>;
  const { shop, team, page, money } = read.value;
  const { patch, faults } = readAll(typed, shop, locale);
  const wrong = Object.keys(faults) as SettingColumn[];
  const n = Object.keys(patch).length + wrong.filter((c) => !(c in patch)).length;
  const shownFaults = tried ? faultWords(faults) : {};
  const draft: Draft = {
    shop, typed, faults: shownFaults,
    put: (column, said) => {
      saving.clear();
      setTyped((was) => ({ ...was, [column]: said }));
    },
  };
  const go = (to: Section) => goStaff("settings", to);
  const save = () => {
    setTried(true);
    if (wrong.length > 0) {
      // What is wrong may stand on a page that is not open.
      const there = SECTIONS.find((s) => (ITEMS[s] as readonly Item<SettingColumn>[]).some((i) => wrong.includes(i.column)));
      if (there !== undefined && !(ITEMS[section] as readonly Item<SettingColumn>[]).some((i) => wrong.includes(i.column))) go(there);
      return;
    }
    void saving.run(async () => {
      await saveSettings(port, patch, shop);
      await refresh(port);
      setTyped({});
      setTried(false);
      tell(t("setup.set.saved"));
    });
  };
  const again = () => void refresh(port);
  // How a bank account is written goes by the country, also by one just typed.
  const bank = bankFields({ ...shop, ...patch }).map((i) => i.column);
  const items = (ITEMS[section] as readonly Item<SettingColumn>[]).filter((i) => !isBank(i.column) || bank.includes(i.column));
  const act = n === 0 && !saving.failed ? undefined : (
    <>
      <span role="status"><b>{n === 1 ? t("setup.set.one") : t("setup.set.many", { n })}</b>{tried && wrong.length > 0 ? <span className="err"><Icon name="circle-alert" /><span>{t("setup.set.look")}</span></span> : null}</span>
      <span className="grow" />
      <Btn size="big" kind="quiet" onClick={() => { setTyped({}); setTried(false); saving.clear(); }}>{t("setup.set.leave")}</Btn>
      <Btn size="big" kind="main" className="su-go" busy={saving.busy} disabled={n === 0} onClick={save}>{t("setup.set.save")}</Btn>
    </>
  );
  return (
    <Page className="su" title={title} sub={nameOf(shop) ?? undefined} onBack={() => goStaff("setup", "overview")} act={act}>
      <div className="su-set">
        <nav aria-label={title} className="su-nav">
          {SECTIONS.map((s) => (
            <button key={s} type="button" aria-current={s === section ? "page" : undefined} onClick={() => go(s)}>
              <Icon name={ICONS[s]} size={20} />
              {t(`setup.section.${s}`)}
            </button>
          ))}
        </nav>
        <div className="su-pick"><SelectField label={t("setup.section")} value={section} onChange={(e) => go(e.target.value as Section)} options={SECTIONS.map((s) => ({ value: s, label: t(`setup.section.${s}`) }))} /></div>
        <div className="col su-page">
          <Wrong saving={saving} onRetry={refused(saving.error) ? again : save} />
          {section === "team" ? <><TeamWishes port={port} /><ThisIsMe port={port} /><Team port={port} team={team} /></> : null}
          {section === "slots" && page !== null ? <PageSays page={page} mayChange={money.mayChange} /> : null}
          {section === "points" ? (
            <Card title={t("setup.points.title")}>
              <p className="su-lead">{t("setup.points.sub")}</p>
              <ul className="su-points">{POINTS.map((p) => <li key={p}><h3>{t(`setup.points.${p}`)}</h3><p>{t(`setup.points.${p}.sub`)}</p></li>)}</ul>
            </Card>
          ) : (
            <Card title={section === "team" ? t("setup.team.work") : t(`setup.section.${section}`)}>
              {section === "left" ? <p className="mut su-lead">{t("setup.left.when")}</p> : section === "messages" ? <p className="mut su-lead">{t("setup.messages.sub")}</p> : null}
              <div className="su-form" onKeyDown={onEnter(() => { if (n > 0) save(); })}>
                {items.map((i) => (
                  <div key={i.column} className="su-item">
                    {HEADS[i.column] === undefined ? null : <h3>{t(HEADS[i.column]!)}</h3>}
                    <Setting i={i} draft={draft} />
                  </div>
                ))}
              </div>
            </Card>
          )}
          {section === "prices" ? <Say tone={money.currency === null ? "warn" : "n"} icon="wallet" act={<Btn onClick={() => goStaff("setup", "country")}>{t("setup.miss.currency.do")}</Btn>}>{money.currency === null ? t("setup.miss.currency") : t("setup.country.is", { c: money.currency })}</Say> : null}
          {section === "invoices" && transferTo(shop) === null ? <Say tone="info" icon="landmark">{t("setup.miss.bank.sub")}</Say> : null}
          {section === "shop" ? <Say tone="n" icon="clock" act={<Btn onClick={() => goStaff("hours")}>{t("nav.hours")}</Btn>}>{t("setup.set.hours")}</Say> : null}
          {section === "shop" ? <Say tone="n" icon="scale" act={<a className="btn" href="/studio/legal" target="_top">{t("setup.miss.terms.do")}</a>}>{t("setup.set.terms")}</Say> : null}
        </div>
      </div>
    </Page>
  );
}
const refused = (error: unknown): boolean => typeof (error as { status?: unknown } | null)?.status === "number";
