/** One package: a name for a piece of work with its price, its time and its warranty. */
import { useState } from "react";

import { Sheet } from "../../components/Sheet.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, SelectField, TextField, Tick } from "../../components/ui.tsx";
import { idOf, num, str, wordsIn, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import type { Language } from "../../i18n/locale.ts";
import { priceIn } from "../../staff/ports/counter.ts";
import { lastPlace, ownKey, savePackage, textsOf, WARRANTY_MONTHS, type KindRow, type StaffPort } from "../../staff/ports/setup.ts";
import { changed, tell } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { typed } from "../../i18n/format.ts";
import { onEnter, WordsIn, Wrong } from "./parts.tsx";

const whole = (text: string): number | null => (/^\d{1,5}$/.test(text.trim()) ? Number(text) : null);
export function PackageSheet({ port, row, kinds, parts, withTax, onClose, onSaved }: { port: StaffPort; row: Row | null; kinds: readonly KindRow[]; parts: readonly Row[]; withTax: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  const [key] = useState(ownKey);
  const [language, setLanguage] = useState<Language>(locale as Language);
  const texts = textsOf(row?.["name"]);
  const [names, setNames] = useState<Record<string, string>>({});
  const name = names[language] ?? texts[language] ?? "";
  const [kindId, setKindId] = useState(row === null ? (kinds[0]?.id ?? "") : String(row["kind_id"]));
  const [price, setPrice] = useState(num(row?.["price"]) === null ? "" : typed(num(row?.["price"])!, locale));
  const [from, setFrom] = useState(yes(row?.["price_from"]));
  const [minutes, setMinutes] = useState(String(num(row?.["minutes"]) ?? 30));
  const months0 = num(row?.["warranty_months"]) ?? WARRANTY_MONTHS;
  const [months, setMonths] = useState(String(months0));
  const [quick, setQuick] = useState(yes(row?.["quick"]));
  const [part, setPart] = useState(wordsIn(parts[0]?.["title"], locale));
  const [itemId, setItemId] = useState(idOf(parts[0]?.["inventory_item_id"]));
  const [tried, setTried] = useState(false);
  // What is in stock can be picked where Inventory is there and this person may read it; else the part is typed.
  const stock = useAsync(async () => (port.addOns().includes("inventory") ? port.rows("inventory/items").catch(() => []) : []), []);
  const items = stock.status === "ready" ? stock.value : [];
  const cost = priceIn(price);
  const [mins, warranty] = [whole(minutes), whole(months)];
  const bad = {
    name: Object.keys(textsOf({ ...texts, ...names })).length === 0,
    price: price.trim() !== "" && cost === null,
    minutes: mins === null,
    months: warranty === null || warranty > 120 || (warranty !== months0 && warranty < WARRANTY_MONTHS),
  };
  const save = () => {
    setTried(true);
    if (Object.values(bad).some(Boolean)) return;
    void saving.run(async () => {
      const at = row === null ? { position: lastPlace(kinds.find((k) => k.id === kindId)?.packages ?? []) } : { id: String(row["id"]), parts };
      const made = await savePackage(port, { key, kindId, names, price: cost, from, minutes: mins!, months: warranty!, quick, part: part.trim() === "" ? null : { title: part.trim(), itemId } }, language, at);
      onSaved(String(made["id"]));
      changed();
      tell(t("setup.saved"));
      onClose();
    });
  };
  const away = () => void saving.run(async () => {
    await port.update("packages", String(row!["id"]), { active: false });
    changed();
    tell(t("setup.pack.isOff", { n: wordsIn(row!["name"], locale) }));
    onClose();
  });
  return (
    <div className="su-enter" onKeyDown={onEnter(save)}><Sheet
      title={row === null ? t("setup.pack.new") : wordsIn(row["name"], locale)} onClose={onClose}
      foot={<div className="row wrap"><Btn kind="main" size="big" busy={saving.busy} onClick={save}>{t("common.save")}</Btn><span className="grow" />{row === null ? null : <Btn kind="quiet" icon="eye-off" disabled={saving.busy} onClick={away}>{t("setup.pack.away")}</Btn>}</div>}
    >
      {row !== null || kinds.length < 2 ? null : <SelectField label={t("setup.pack.kind")} value={kindId} options={kinds.map((k) => ({ value: k.id, label: wordsIn(k.row["name"], locale) }))} onChange={(e) => setKindId(e.target.value)} />}
      <TextField label={t("setup.pack.name")} value={name} placeholder={wordsIn(row?.["name"], locale)} lang={language} maxLength={120} error={tried && bad.name ? t("setup.set.bad.required") : undefined} onChange={(e) => setNames({ ...names, [language]: e.target.value })} />
      {row === null ? null : <WordsIn value={language} onPick={setLanguage} missing={(l) => (texts[l] === undefined ? 1 : 0)} />}
      <div className="su-pair">
        <TextField label={t(withTax ? "setup.pack.priceWith" : "setup.pack.priceNet")} mono inputMode="decimal" value={price} placeholder={typed(0, locale)} error={tried && bad.price ? t("setup.pack.badPrice") : undefined} onChange={(e) => setPrice(e.target.value)} />
        <TextField label={t("setup.pack.minutes")} mono inputMode="numeric" value={minutes} error={tried && bad.minutes ? t("setup.pack.badNumber") : undefined} onChange={(e) => setMinutes(e.target.value)} />
      </div>
      <Tick on={from} onChange={setFrom} label={t("setup.pack.isFrom")} sub={t("setup.pack.isFromSub")} />
      <TextField label={t("setup.pack.months")} mono className="su-short" inputMode="numeric" value={months} hint={t("setup.pack.monthsSub", { n: WARRANTY_MONTHS })} error={tried && bad.months ? t("setup.pack.badMonths", { n: WARRANTY_MONTHS }) : undefined} onChange={(e) => setMonths(e.target.value)} />
      <Tick on={quick} onChange={setQuick} label={t("setup.pack.quick")} sub={t("setup.pack.quickSub")} />
      {items.length === 0 ? <TextField label={t("setup.pack.partName")} value={part} maxLength={200} hint={t("setup.pack.partSub")} onChange={(e) => { setPart(e.target.value); setItemId(null); }} /> : (
        <SelectField
          label={t("setup.pack.part")} hint={t("setup.pack.partSub")} value={itemId ?? ""}
          options={[{ value: "", label: t("setup.pack.noPart") }, ...items.map((i) => ({ value: String(i["id"]), label: str(i["name"]) ?? String(i["id"]) }))]}
          onChange={(e) => { setItemId(e.target.value === "" ? null : e.target.value); setPart(e.target.value === "" ? "" : (str(items.find((i) => String(i["id"]) === e.target.value)?.["name"]) ?? "")); }}
        />
      )}
      <Wrong saving={saving} onRetry={save} />
    </Sheet></div>
  );
}
