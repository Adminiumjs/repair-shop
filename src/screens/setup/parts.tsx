/** What the pages of set-up share: the shop read and kept, the languages of a text, a kind as a card, the hours of a week. */
import { useState, type KeyboardEvent, type ReactNode } from "react";

import "./setup.css";

import { iconOf } from "../../components/icons.ts";
import { Refused } from "../../components/States.tsx";
import type { useSaving } from "../../components/saving.tsx";
import { classes, Icon, SelectField } from "../../components/ui.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { weekdayText } from "../../i18n/format.ts";
import { LANGUAGES, NATIVE, type Language } from "../../i18n/locale.ts";
import type { KindSeed } from "../../kinds/seeds.ts";
import { enter } from "../../staff/enter.ts";
import { refusalOf } from "../../staff/port.ts";
import { countOf, DAYS, faultOf, type Day, type DayHours, type StaffPort, type Texts } from "../../staff/ports/setup.ts";
import { changed, staff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { useKept } from "../money/parts.tsx";

/** A read that is asked again after every save, and stays on the page while it is. */
export function useShop<T>(read: () => Promise<T>) {
  const version = useStaff((s) => s.version);
  return useKept(useAsync(read, [version]));
}
/** Enter in a field is the press of the page's own button, as in any form. */
export const onEnter = (go: () => void) => (e: KeyboardEvent<HTMLElement>): void => {
  const el = e.target;
  if (e.key !== "Enter" || e.nativeEvent.isComposing || !(el instanceof HTMLInputElement) || el.type === "checkbox" || el.type === "date") return;
  e.preventDefault();
  go();
};
/** The shop's name, its settings and its team stand in the frame too: read again once they were changed. */
export async function refresh(port: StaffPort): Promise<void> {
  const { person } = staff.get();
  // What was saved is saved, whether or not the frame can be read again now.
  await enter(port).catch(() => undefined);
  if (person !== null && staff.get().team.some((p) => String(p["id"]) === person)) staff.set({ person });
  changed();
}
export function Wrong({ saving, onRetry, children }: { saving: ReturnType<typeof useSaving>; onRetry?: () => void; children?: ReactNode }) {
  const { t } = useI18n();
  if (!saving.failed) return null;
  const code = refusalOf(saving.error)?.code;
  return <Refused error={saving.error} onRetry={onRetry}>{children ?? (code === "ROW_CHANGED" ? t("setup.changed") : undefined)}</Refused>;
}

/** The language the texts on the page are written in, and how many of them it lacks. */
export function WordsIn({ value, onPick, missing }: { value: Language; onPick: (l: Language) => void; missing: (l: Language) => number }) {
  const { t } = useI18n();
  return (
    <div className="su-lang">
      <SelectField label={t("setup.lang")} value={value} onChange={(e) => onPick(e.target.value as Language)} options={LANGUAGES.map((l) => ({ value: l, label: missing(l) === 0 ? NATIVE[l] : t("setup.lang.missing", { l: NATIVE[l], n: missing(l) }) }))} />
    </div>
  );
}
export const lacks = (texts: readonly Texts[], language: string): number => texts.filter((x) => Object.keys(x).length > 0 && x[language] === undefined).length;

/** One of the kinds the app brings, to be ticked. */
export function KindCard({ seed, on, onPick }: { seed: KindSeed; on: boolean; onPick: () => void }) {
  const { t, locale } = useI18n();
  const { asked, packages } = countOf(seed);
  const note = seed.flags["keeps_items"] === false ? t("setup.start.notKept") : seed.key === "garage" ? t("setup.start.noCatalogue") : null;
  return (
    <button type="button" className={classes("card su-kind", on && "on")} aria-pressed={on} onClick={onPick}>
      <span className="row">
        <Icon name={iconOf(seed.icon)} size={40} className="grow su-glyph" />
        <span className={classes("box", on && "on")} aria-hidden="true">{on ? <Icon name="check" /> : null}</span>
      </span>
      <b>{(seed.name as Record<string, string>)[locale] ?? seed.name["en-US"]}</b>
      <span className="mut">
        {t("setup.start.asked", { q: asked })}
        <br />
        {t("setup.start.packages", { p: packages })}
        {note === null ? null : <><br />{note}</>}
      </span>
    </button>
  );
}

/** "Monday", in the page's language. */
export const dayName = (locale: string, day: Day, width: "short" | "long" = "long"): string => weekdayText(locale, `2024-01-0${String(DAYS.indexOf(day) + 1)}`, width);
const same = (a: DayHours, b: DayHours) => a.open === b.open && a.opens === b.opens && a.closes === b.closes;
/** The week as rows: the working days as one while they are alike, when `short`. */
export function HoursRows({ hours, onChange, short = false }: { hours: readonly DayHours[]; onChange: (hours: DayHours[]) => void; short?: boolean }) {
  const { t, locale } = useI18n();
  const [together] = useState(() => short && hours.slice(1, 5).every((d) => same(d, hours[0]!)));
  const groups: Day[][] = together ? [DAYS.slice(0, 5), ["sat"], ["sun"]] : DAYS.map((d) => [d]);
  return (
    <ul className="card su-hours">
      {groups.map((days) => {
        const d = hours.find((h) => h.day === days[0])!;
        const name = days.length > 1 ? t("setup.hours.monFri") : dayName(locale, d.day);
        const set = (patch: Partial<DayHours>) => onChange(hours.map((h) => (days.includes(h.day) ? { ...h, ...patch } : h)));
        const fault = faultOf(d);
        const id = `su-h-${d.day}`;
        return (
          <li key={d.day} role="group" aria-label={name}>
            <label className="tick grow">
              <input type="checkbox" className="vh" checked={d.open} onChange={(e) => set({ open: e.target.checked, ...(e.target.checked && d.opens === "" ? { opens: "09:00", closes: "18:00" } : {}) })} />
              <span className={classes("box", d.open && "on")} aria-hidden="true">{d.open ? <Icon name="check" /> : null}</span>
              <b>{name}</b>
            </label>
            {d.open ? (
              <span className="row su-times">
                {(["opens", "closes"] as const).map((k) => (
                  <span key={k} className="row">
                    {k === "closes" ? <span className="mut" aria-hidden="true">{t("setup.hours.to")}</span> : null}
                    <input inputMode="text" aria-label={`${name}, ${t(k === "opens" ? "setup.hours.from" : "setup.hours.to")}`} value={d[k]} maxLength={5} onChange={(e) => set({ [k]: e.target.value })} {...(fault === null ? {} : { "aria-invalid": true, "aria-describedby": id })} />
                  </span>
                ))}
              </span>
            ) : <span className="mut su-times">{t("setup.hours.closed")}</span>}
            {fault === null ? null : <span className="err" id={id}><Icon name="circle-alert" /><span>{t(fault === "time" ? "setup.hours.badTime" : "setup.hours.badOrder")}</span></span>}
          </li>
        );
      })}
    </ul>
  );
}
