/**
 * The shop's settings, a page of them for each matter. What touches money or the law says beside the field what it changes
 * and from when. What is typed stays while one looks round the other pages, and is saved in one press.
 */
import { useMemo, useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Loading, NotRead } from "../../components/States.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, Card, Chip, Empty, Icon, Say, SelectField, TextArea, TextField, Tick, type IconName } from "../../components/ui.tsx";
import { num, str, yes, type Row } from "../../data/rows.ts";
import { EN, type MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { nameOf, readSettings, saveSettings, type StaffPort } from "../../staff/ports/setup.ts";
import { goStaff, tell } from "../../staff/state.ts";
import { MemberSheet } from "./Member.tsx";
import { onEnter, refresh, useShop, Wrong } from "./parts.tsx";
import { countriesIn, ITEMS, readAll, SECTIONS, sectionOf, shownOf, type Item, type Section, type SettingColumn, type Typed } from "./sections.ts";

const ICONS = { shop: "store", prices: "tag", invoices: "receipt-text", left: "archive", slots: "calendar-days", messages: "message-square", team: "users-round", points: "scale" } as const satisfies Record<Section, IconName>;
/** Where a page of settings begins a new matter, and the words over it. */
const HEADS: Partial<Record<SettingColumn, MessageKey>> = {
  invoice_prefix: "setup.group.numbers", check_fee: "setup.group.dropoff", approve_reminder_on: "setup.group.answers", till_receipts_on: "setup.group.paying", storage_fee_text: "setup.group.words", received_on: "setup.group.repair", invoice_sent_on: "setup.group.money", slot_requested_on: "setup.group.slots",
};
const POINTS = ["texts", "till", "ahead", "link", "types", "left", "warranty", "kept", "eu"] as const;

interface Draft {
  shop: Row | null;
  typed: Typed;
  faults: Partial<Record<SettingColumn, MessageKey>>;
  put: (column: SettingColumn, said: string | boolean) => void;
}
function Setting({ i, draft }: { i: Item<SettingColumn>; draft: Draft }) {
  const { t, locale } = useI18n();
  const countries = useMemo(() => (i.as === "country" ? countriesIn(locale) : []), [i.as, locale]);
  const key = `setup.set.${i.column}` as const;
  const label = t(key);
  const more = `${key}.sub`;
  const hint = more in EN ? t(more as MessageKey) : undefined;
  const said = draft.typed[i.column] ?? shownOf(i, draft.shop, locale);
  const fault = draft.faults[i.column];
  const error = fault === undefined ? undefined : t(fault, { min: i.min ?? 0, max: i.max ?? 0 });
  if (typeof said === "boolean") return <Tick on={said} onChange={(on) => draft.put(i.column, on)} label={label} sub={hint} />;
  const shared = { label, hint, error };
  const set = (e: { target: { value: string } }) => draft.put(i.column, e.target.value);
  switch (i.as) {
    case "area": return <TextArea {...shared} value={said} maxLength={i.max} onChange={set} />;
    case "country": return <SelectField {...shared} value={said} onChange={set} options={[{ value: "", label: t("setup.set.choose") }, ...countries]} />;
    // The EU repair form is no usual price while its official words are not confirmed; a shop that has it keeps it.
    case "pageLook": return <SelectField {...shared} value={said} onChange={set} options={(["bench", "poster", "editorial"] as const).map((v) => ({ value: v, label: t(`setup.look.${v}`) }))} />;
    case "priceType": return <SelectField {...shared} value={said} onChange={set} options={(["rough", "fixed", "list", "eu_form"] as const).filter((v) => v !== "eu_form" || said === v).map((v) => ({ value: v, label: t(`setup.type.${v}`) }))} />;
    case "price":
    case "percent": return <TextField {...shared} className="su-short" mono inputMode="decimal" value={said} onChange={set} />;
    case "whole": return <TextField {...shared} className="su-short" mono inputMode="numeric" value={said} onChange={set} />;
    case "time": return <TextField {...shared} className="su-short" mono value={said} maxLength={5} onChange={set} />;
    default: return <TextField {...shared} type={i.as === "text" ? undefined : i.as} value={said} maxLength={i.max} onChange={set} />;
  }
}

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
  const [typed, setTyped] = useState<Typed>({});
  const [tried, setTried] = useState(false);
  const read = useShop(async () => {
    const [shop, team] = await Promise.all([readSettings(port), port.rows("staff", { order: "name.asc" })]);
    return { shop, team };
  });
  const title = t("setup.settings.title");
  if (read.status !== "ready") return <Page className="su" title={title} onBack={() => goStaff("setup", "overview")}>{read.status === "loading" ? <Loading /> : <NotRead error={read.error} onRetry={read.reload} />}</Page>;
  const { shop, team } = read.value;
  const { patch, faults } = readAll(typed, shop, locale);
  const wrong = Object.keys(faults) as SettingColumn[];
  const n = Object.keys(patch).length + wrong.filter((c) => !(c in patch)).length;
  const shownFaults = tried ? (Object.fromEntries(wrong.map((c) => [c, `setup.set.bad.${faults[c]!}`])) as Draft["faults"]) : {};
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
  const items = ITEMS[section] as readonly Item<SettingColumn>[];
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
          {section === "team" ? <Team port={port} team={team} /> : null}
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
          {section === "shop" ? <Say tone="n" icon="clock" act={<Btn onClick={() => goStaff("hours")}>{t("nav.hours")}</Btn>}>{t("setup.set.hours")}</Say> : null}
          {section === "shop" ? <Say tone="n" icon="scale" act={<a className="btn" href="/studio/legal" target="_top">{t("setup.miss.terms.do")}</a>}>{t("setup.set.terms")}</Say> : null}
        </div>
      </div>
    </Page>
  );
}
const refused = (error: unknown): boolean => typeof (error as { status?: unknown } | null)?.status === "number";
