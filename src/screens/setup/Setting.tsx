/** One setting as its field: what it is called, what it changes and from when, and what is wrong with what was typed. */
import { useMemo } from "react";

import { SelectField, TextArea, TextField, Tick } from "../../components/ui.tsx";
import type { Row } from "../../data/rows.ts";
import { EN, type MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { countriesIn, shownOf, type Fault, type Item, type SettingColumn, type Typed } from "./sections.ts";

export interface Draft {
  shop: Row | null;
  typed: Typed;
  faults: Partial<Record<SettingColumn, MessageKey>>;
  put: (column: SettingColumn, said: string | boolean) => void;
}
export function Setting({ i, draft }: { i: Item<SettingColumn>; draft: Draft }) {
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
    case "iban":
    case "bic": return <TextField {...shared} mono spellCheck={false} autoCapitalize="characters" autoComplete="off" value={said} maxLength={i.max} onChange={set} />;
    case "account":
    case "bankCode": return <TextField {...shared} className="su-short" mono inputMode="numeric" autoComplete="off" value={said} maxLength={i.max} onChange={set} />;
    case "url": return <TextField {...shared} type="url" spellCheck={false} autoCapitalize="none" value={said} maxLength={i.max} onChange={set} />;
    default: return <TextField {...shared} type={i.as === "text" ? undefined : i.as} value={said} maxLength={i.max} onChange={set} />;
  }
}
/** The faults as the words beside their fields. */
export const faultWords = (faults: Partial<Record<SettingColumn, Fault>>): Draft["faults"] => Object.fromEntries(Object.entries(faults).map(([column, fault]) => [column, `setup.set.bad.${fault}`]));
