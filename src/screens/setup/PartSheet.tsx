/** A question, a field or a check of a kind, written and changed; and what happens to one that is in use already. */
import { useState } from "react";

import { Sheet } from "../../components/Sheet.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, IconBtn, Say, SelectField, TextField, Tick } from "../../components/ui.tsx";
import { wordsIn, type Row } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import type { Language } from "../../i18n/locale.ts";
import { refusalOf } from "../../staff/port.ts";
import { ownKey, savePart, setActive, takeOut, typedNew, typedOf, type Part, type StaffPort, type Typed } from "../../staff/ports/setup.ts";
import { changed, tell } from "../../staff/state.ts";
import { onEnter, Wrong } from "./parts.tsx";

export type Editing = { part: Part; usual?: true } & ({ row: Row } | { row: null; parent: string; position: number });

const TYPES: Record<Part, readonly string[]> = { kind_questions: ["yes_no", "text", "choice"], kind_fields: ["text", "number", "date", "choice", "yes_no"], checklist_items: [] };
export const typeWord = (type: string): MessageKey => `setup.type.${type}` as MessageKey;
/** Why it cannot be saved yet: nothing written, or a choice of fewer than two. */
export function wrongIn(typed: Typed): "text" | "choices" | null {
  if (typed.text.trim() === "") return "text";
  return typed.type === "choice" && typed.choices.filter((c) => Object.keys(c.label).length > 0).length < 2 ? "choices" : null;
}

export function PartForm({ part, typed, language, onChange, label, brief = false, usual = false, tried }: { part: Part; typed: Typed; language: Language; onChange: (typed: Typed) => void; label: string; brief?: boolean; usual?: boolean; tried: boolean }) {
  const { t } = useI18n();
  const set = (patch: Partial<Typed>) => onChange({ ...typed, ...patch });
  const wrong = tried ? wrongIn(typed) : null;
  const say = (i: number, text: string) => set({ choices: typed.choices.map((c, k) => (k !== i ? c : { ...c, label: text === "" ? Object.fromEntries(Object.entries(c.label).filter(([l]) => l !== language)) : { ...c.label, [language]: text } })) });
  const types = TYPES[part];
  const answers = typed.type === "yes_no" ? [{ value: "yes", label: t("common.yes") }, { value: "no", label: t("common.no") }] : typed.choices.filter((c) => Object.keys(c.label).length > 0).map((c) => ({ value: c.key, label: wordsIn(c.label, language) }));
  return (
    <>
      <TextField label={label} value={typed.text} autoFocus={brief} maxLength={200} lang={language} error={wrong === "text" ? t("setup.set.bad.required") : undefined} onChange={(e) => set({ text: e.target.value })} />
      {types.length === 0 || usual ? null : <SelectField label={t(part === "kind_fields" ? "setup.part.type" : "setup.part.answer")} value={typed.type} options={types.map((v) => ({ value: v, label: t(typeWord(v)) }))} onChange={(e) => set({ type: e.target.value, warnOn: "", choices: e.target.value === "choice" && typed.choices.length === 0 ? [{ key: ownKey(), label: {} }, { key: ownKey(), label: {} }] : typed.choices })} />}
      {typed.type !== "choice" || types.length === 0 ? null : (
        <fieldset className="su-choices">
          <legend className="lbl">{t(usual ? "setup.part.quick" : "setup.part.choices")}</legend>
          {typed.choices.map((c, i) => (
            <div key={c.key} className="row">
              <input aria-label={t("setup.part.choice", { n: i + 1 })} value={c.label[language] ?? ""} placeholder={wordsIn(c.label, language)} maxLength={80} lang={language} onChange={(e) => say(i, e.target.value)} />
              <IconBtn icon="x" quiet label={t("setup.part.choiceAway", { n: i + 1 })} onClick={() => set({ choices: typed.choices.filter((_, k) => k !== i), warnOn: typed.warnOn === c.key ? "" : typed.warnOn })} />
            </div>
          ))}
          {wrong === "choices" ? <p className="err">{t("setup.part.twoChoices")}</p> : null}
          <Btn icon="plus" onClick={() => set({ choices: [...typed.choices, { key: ownKey(), label: {} }] })}>{t("setup.part.moreChoice")}</Btn>
        </fieldset>
      )}
      {brief || usual ? null : part === "kind_questions" ? (
        <>
          {typed.type === "text" ? null : <SelectField label={t("setup.part.warnOn")} value={typed.warnOn} options={[{ value: "", label: t("setup.part.never") }, ...answers]} onChange={(e) => set({ warnOn: e.target.value })} />}
          {typed.warnOn === "" || typed.type === "text" ? null : <TextField label={t("setup.part.warning")} value={typed.warning} maxLength={200} lang={language} hint={t("setup.part.warningSub")} onChange={(e) => set({ warning: e.target.value })} />}
          <Tick on={typed.online} onChange={(online) => set({ online })} label={t("setup.part.online")} />
        </>
      ) : part === "kind_fields" ? (
        <>
          <SelectField label={t("setup.part.on")} value={typed.on} options={(["item", "job"] as const).map((v) => ({ value: v, label: t(`setup.part.on.${v}`) }))} onChange={(e) => set({ on: e.target.value === "job" ? "job" : "item" })} />
          <Tick on={typed.onSlip} onChange={(onSlip) => set({ onSlip })} label={t("setup.part.slip")} />
        </>
      ) : (
        <>
          <Tick on={typed.safety} onChange={(safety) => set({ safety })} label={t("setup.part.safety")} sub={t("setup.part.safetySub")} />
          <Tick on={typed.needsValue} onChange={(needsValue) => set({ needsValue })} label={t("setup.part.value")} />
          <Tick on={typed.needsPhoto} onChange={(needsPhoto) => set({ needsPhoto })} label={t("setup.part.photo")} />
        </>
      )}
    </>
  );
}

export function PartSheet({ port, editing, language, onClose }: { port: StaffPort; editing: Editing; language: Language; onClose: () => void }) {
  const { t } = useI18n();
  const saving = useSaving();
  const { part, row, usual } = editing;
  const column = part === "kind_fields" ? "label" : "text";
  const [typed, setTyped] = useState<Typed>(() => (row === null ? typedNew({ type: part === "kind_fields" ? "text" : "yes_no" }) : typedOf(row, language, column)));
  const [tried, setTried] = useState(false);
  const [kept, setKept] = useState<{ used: number | null } | null>(null);
  const word = part === "kind_questions" ? "Question" : part === "kind_fields" ? "Field" : "Check";
  const name = row === null ? "" : wordsIn(row[column], language);
  const done = (said: string) => {
    changed();
    tell(said);
    onClose();
  };
  const save = () => {
    setTried(true);
    // A text this language lacks may stay missing: the others have it.
    if (wrongIn(row !== null && name !== "" && typed.text.trim() === "" ? { ...typed, text: name } : typed) !== null) return;
    void saving.run(async () => {
      await savePart(port, part, typed, language, row === null ? { parent: editing.parent, position: editing.position } : { id: String(row["id"]) });
      done(t("setup.saved"));
    });
  };
  const away = () => void saving.run(async () => {
    const got = await takeOut(port, part, String(row!["id"]));
    if (got.gone) done(t("setup.part.gone", { n: name }));
    else setKept(got);
  });
  const hide = () => void saving.run(async () => {
    await setActive(port, part, String(row!["id"]), false);
    done(t("setup.part.hidden", { n: name }));
  });
  const full = refusalOf(saving.error)?.code.startsWith("CAPACITY") === true;
  return (
    <div className="su-enter" onKeyDown={onEnter(save)}><Sheet
      title={row === null ? t(`setup.kind.new${word}`) : name} onClose={onClose}
      foot={
        <div className="row wrap">
          <Btn kind="main" size="big" busy={saving.busy} onClick={save}>{t("common.save")}</Btn>
          <span className="grow" />
          {row === null || usual === true || kept !== null ? null : <><Btn kind="quiet" icon="eye-off" disabled={saving.busy} onClick={hide}>{t("setup.part.hide")}</Btn><Btn kind="quiet" icon="trash-2" disabled={saving.busy} onClick={away}>{t("setup.part.away")}</Btn></>}
        </div>
      }
    >
      <PartForm part={part} typed={typed} language={language} onChange={setTyped} label={t(part === "kind_questions" ? "setup.part.question" : part === "kind_fields" ? "setup.part.label" : "setup.part.check")} usual={usual} tried={tried} />
      {usual === true ? <p className="hint">{t("setup.part.quickSub")}</p> : null}
      {kept === null ? null : (
        <Say tone="warn" icon="lock" title={t("setup.part.cannotGo", { n: name })} act={<Btn icon="eye-off" onClick={hide}>{t("setup.part.hide")}</Btn>}>
          {kept.used === null ? t("setup.part.used") : kept.used === 1 ? t("setup.part.used1") : t("setup.part.usedBy", { n: kept.used })} {t("setup.part.canHide")}
        </Say>
      )}
      <Wrong saving={saving} onRetry={save}>{full ? t("setup.kind.full") : undefined}</Wrong>
    </Sheet></div>
  );
}
