/** The fields a shop gave a kind, filled in at the drop-off and changed on the page of the item or the job. */
import { useState } from "react";

import { str, type Row } from "../data/rows.ts";
import { useI18n } from "../i18n/index.tsx";
import { useFormat } from "../i18n/useFormat.tsx";
import { fieldsIn, saveValues, valuesIn, type Field, type Owner, type Values } from "../staff/ports/fields.ts";
import type { StaffPort } from "../staff/port.ts";
import { changed, tell } from "../staff/state.ts";
import { Failed, useSaving } from "./saving.tsx";
import { Sheet } from "./Sheet.tsx";
import { Btn, classes, Pick, SelectField, TextField } from "./ui.tsx";

const LONGEST = 300;
export function FieldInputs({ fields, values, onChange }: { fields: readonly Field[]; values: Values; onChange: (id: string, value: string) => void }) {
  const { t } = useI18n();
  return (
    <>
      {fields.map((f) => {
        const value = values[f.id] ?? "";
        if (f.type === "yes_no")
          return (
            <div key={f.id} role="group" aria-label={f.label}>
              <div className="lbl">{f.label}</div>
              <div className="row">{(["yes", "no"] as const).map((v) => <Pick key={v} size="plain" on={value === v} onPick={() => onChange(f.id, value === v ? "" : v)}>{t(`common.${v}`)}</Pick>)}</div>
            </div>
          );
        if (f.type === "choice") {
          // A choice the shop took out since stays as it was said, until somebody picks another.
          const gone = value !== "" && !f.choices.some((c) => c.key === value);
          return <SelectField key={f.id} label={f.label} value={value} options={[{ value: "", label: t("common.notSaid") }, ...(gone ? [{ value, label: value }] : []), ...f.choices.map((c) => ({ value: c.key, label: c.label }))]} onChange={(e) => onChange(f.id, e.target.value)} />;
        }
        return <TextField key={f.id} label={f.label} type={f.type === "date" ? "date" : undefined} inputMode={f.type === "number" ? "decimal" : undefined} mono={f.type === "number"} maxLength={LONGEST} autoComplete="off" value={value} onChange={(e) => onChange(f.id, e.target.value)} />;
      })}
    </>
  );
}

/** What is filled in, and the way to change it. Nothing at all where the kind has no such fields. */
export function Facts({ port, fields: rows, values: stored, owner, title, writes, card = false }: { port: StaffPort; fields: readonly Row[]; values: readonly Row[]; owner: Owner; title: string; writes: boolean; card?: boolean }) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const [typed, setTyped] = useState<Values | null>(null);
  const saving = useSaving();
  const fields = fieldsIn(rows, locale).filter((one) => one.on === ("item_id" in owner ? "item" : "job"));
  const values = valuesIn(stored);
  const filled = fields.filter((one) => values[one.id] !== undefined);
  if (fields.length === 0 || (filled.length === 0 && !writes)) return null;
  const said = (one: Field): string => {
    const v = str(values[one.id]) ?? "";
    if (one.type === "yes_no") return v === "yes" || v === "no" ? t(`common.${v}`) : v;
    if (one.type === "choice") return one.choices.find((c) => c.key === v)?.label ?? v;
    return one.type === "date" && /^\d{4}-\d\d-\d\d$/.test(v) ? f.dayYear(v) : v;
  };
  const close = () => {
    setTyped(null);
    saving.clear();
  };
  const save = () =>
    void saving.run(async () => {
      await saveValues(port, owner, fields, typed ?? {});
      setTyped(null);
      changed();
      tell(t("fields.saved"));
    });
  return (
    <section className={classes("facts", card && "card pad")} aria-label={title}>
      <div className="row">
        <h2 className="h3 grow">{title}</h2>
        {writes ? <Btn kind="quiet" icon="pencil" aria-label={`${t("fields.change")}: ${title}`} onClick={() => setTyped({})}>{t("fields.change")}</Btn> : null}
      </div>
      {filled.length === 0 ? <p className="mut">{t("fields.none")}</p> : <dl>{filled.map((one) => <div key={one.id}><dt>{one.label}</dt><dd><bdi>{said(one)}</bdi></dd></div>)}</dl>}
      {typed === null ? null : (
        <Sheet title={title} onClose={close} foot={<Btn kind="main" size="big" busy={saving.busy} onClick={save}>{t("common.save")}</Btn>}>
          <FieldInputs fields={fields} values={{ ...values, ...typed }} onChange={(id, value) => setTyped({ ...typed, [id]: value })} />
          <Failed saving={saving} />
        </Sheet>
      )}
    </section>
  );
}
