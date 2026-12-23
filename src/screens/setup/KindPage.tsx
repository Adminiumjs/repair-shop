/**
 * One kind of item: its words, its steps, what is asked at the drop-off, the fields of the item and the checks, with the
 * drop-off beside it as it will look. What was ever answered stays: a question in use is hidden, never thrown away.
 */
import { useState, useSyncExternalStore, type DragEvent, type KeyboardEvent } from "react";

import { iconOf } from "../../components/icons.ts";
import { useSaving } from "../../components/saving.tsx";
import { Btn, Card, Chip, Icon, IconBtn, Pick, Say, TextField, Tick } from "../../components/ui.tsx";
import { wordsIn, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { NATIVE, type Language } from "../../i18n/locale.ts";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { choicesOf, lastPlace, moved, putInOrder, putTexts, savePart, setActive, textsOf, typedNew, type KindRow, type StaffPort, type Typed } from "../../staff/ports/setup.ts";
import { changed, goStaff, tell } from "../../staff/state.ts";
import { PartForm, PartSheet, typeWord, wrongIn, type Editing } from "./PartSheet.tsx";
import { lacks, WordsIn, Wrong } from "./parts.tsx";

/** The most fields a kind may have. */
const MOST = 12;
const STEPS = [["has_check_step", "check"], ["has_approval_step", "approval"], ["has_parts_step", "parts"], ["keeps_items", "keep"]] as const;
const ASKS = [["asks_reach", "reach"], ["code_possible", "code"], ["clock_on", "clock"]] as const;

const NARROW = "(max-width: 1199px)";
const watch = (tell: () => void) => {
  const query = matchMedia(NARROW);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};
const useNarrow = (): boolean => useSyncExternalStore(watch, () => matchMedia(NARROW).matches, () => false);

/** Every text of a kind that the shop writes. */
function textsOfKind(k: KindRow) {
  const on = (rows: readonly Row[]) => rows.filter((r) => yes(r["active"]));
  return [
    ...["name", "item_word", "plural", "page_word"].map((c) => k.row[c]), ...on(k.fields).map((r) => r["label"]), ...on([...k.questions, ...(k.usual === null ? [] : [k.usual])]).flatMap((r) => [r["text"], r["warning"]]),
    ...on([...k.fields, ...k.questions, ...(k.usual === null ? [] : [k.usual])]).flatMap((r) => choicesOf(r["choices"]).map((c) => c.label)), ...k.lists.flatMap((l) => on(l.items).map((r) => r["text"])), ...on(k.packages).map((r) => r["name"]),
  ].map(textsOf);
}

function Words({ port, kind, language }: { port: StaffPort; kind: KindRow; language: Language }) {
  const { t } = useI18n();
  const saving = useSaving();
  const [said, setSaid] = useState<Record<string, string>>({});
  const now = (column: string) => said[column] ?? textsOf(kind.row[column])[language] ?? "";
  const dirty = Object.keys(said).filter((c) => said[c]!.trim() !== (textsOf(kind.row[c])[language] ?? ""));
  const one = (column: string, label: string, hint?: string) => <TextField label={label} hint={hint} value={now(column)} maxLength={80} placeholder={wordsIn(kind.row[column], language)} lang={language} onChange={(e) => setSaid({ ...said, [column]: e.target.value })} />;
  const save = () => void saving.run(async () => {
    await putTexts(port, "kinds", kind.id, Object.fromEntries(dirty.map((c) => [c, said[c]!])), language);
    setSaid({});
    changed();
    tell(t("setup.saved"));
  });
  return (
    <Card title={t("setup.kind.words")}>
      <div className="su-pair">{one("item_word", t("setup.kind.one"))}{one("plural", t("setup.kind.many"))}</div>
      <div className="su-pair su-gap">{one("name", t("setup.kind.name"))}{one("page_word", t("setup.kind.page"), t("setup.kind.pageHint"))}</div>
      {dirty.length === 0 ? null : <div className="su-gap"><Btn kind="main" busy={saving.busy} onClick={save}>{t("setup.kind.saveWords")}</Btn></div>}
      <Wrong saving={saving} onRetry={save} />
    </Card>
  );
}

function Steps({ port, kind }: { port: StaffPort; kind: KindRow }) {
  const { t } = useI18n();
  const saving = useSaving();
  const put = (column: string, on: boolean) => void saving.run(async () => {
    await port.update("kinds", kind.id, { [column]: on });
    changed();
  });
  const keeps = yes(kind.row["keeps_items"] ?? true);
  return (
    <Card title={t("setup.kind.steps")}>
      <ul className="su-ticks">
        {STEPS.map(([column, word]) => <li key={column}><Tick on={yes(kind.row[column])} disabled={saving.busy} onChange={(on) => put(column, on)} label={t(`setup.kind.step.${word}`)} sub={column === "keeps_items" && !keeps ? t("setup.kind.notKept") : undefined} /></li>)}
      </ul>
      <h3>{t("setup.kind.also")}</h3>
      <ul className="su-ticks">
        {ASKS.map(([column, word]) => <li key={column}><Tick on={yes(kind.row[column])} disabled={saving.busy} onChange={(on) => put(column, on)} label={t(`setup.kind.asks.${word}`)} /></li>)}
      </ul>
      <p className="hint su-gap">{t("setup.kind.stepsSub")}</p>
      <Wrong saving={saving} />
    </Card>
  );
}

/** A list whose rows are put in another order: dragged, or moved with the arrow keys on the handle. */
function useOrder(port: StaffPort, table: string, rows: readonly Row[]) {
  const { t } = useI18n();
  const saving = useSaving();
  const [held, setHeld] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= rows.length) return;
    void saving.run(async () => {
      await putInOrder(port, table, moved(rows, from, to));
      changed();
    });
  };
  const handle = (i: number, name: string) => (
    <IconBtn
      icon="grip-vertical" quiet className="su-grip" label={t("setup.move", { n: name })} title={t("setup.moveHint")}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        move(i, i + (e.key === "ArrowUp" ? -1 : 1));
      }}
    />
  );
  const drag = (i: number) => ({
    draggable: true,
    onDragStart: () => setHeld(i),
    onDragEnd: () => setHeld(null),
    onDragOver: (e: DragEvent) => held !== null && e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (held !== null) move(held, i);
      setHeld(null);
    },
  });
  return { saving, handle, drag, move };
}

function Hidden({ port, table, rows, text }: { port: StaffPort; table: string; rows: readonly Row[]; text: "text" | "label" }) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  if (rows.length === 0) return null;
  return (
    <div className="su-hidden">
      <h3>{t("setup.kind.hidden")}</h3>
      <ul className="su-list">
        {rows.map((r) => (
          <li key={String(r["id"])}>
            <span className="grow mut">{wordsIn(r[text], locale)}</span>
            <Btn kind="quiet" icon="eye" disabled={saving.busy} aria-label={t("setup.kind.showOf", { n: wordsIn(r[text], locale) })} onClick={() => void saving.run(async () => { await setActive(port, table, String(r["id"]), true); changed(); })}>{t("setup.kind.show")}</Btn>
          </li>
        ))}
      </ul>
      <Wrong saving={saving}>{refusalOf(saving.error)?.code === "BALANCE_EXCEEDED" ? t("setup.kind.full") : undefined}</Wrong>
    </div>
  );
}

function Preview({ kind, language, extra }: { kind: KindRow; language: Language; extra: Typed | null }) {
  const { t } = useI18n();
  const on = kind.questions.filter((q) => yes(q["active"]));
  const usual = kind.usual !== null && yes(kind.usual["active"]) ? kind.usual : null;
  const row = (key: string, text: string, answer: string, choices: string[]) => (
    <div key={key} className="su-ask">
      <span className="grow">{text}</span>
      {answer === "yes_no" ? <><Pick on={false} size="plain" className="yn n" onPick={() => undefined}>{t("common.yes")}</Pick><Pick on={false} size="plain" className="yn n" onPick={() => undefined}>{t("common.no")}</Pick></> : answer === "choice" ? <span className="row wrap">{choices.map((c) => <span key={c} className="btn">{c}</span>)}</span> : <span className="su-blank" />}
    </div>
  );
  return (
    <section className="su-look" aria-label={t("setup.kind.look")}>
      <h2>{t("setup.kind.look")}</h2>
      <div className="card su-dash" inert>
        <div className="row su-item-word"><Icon name={iconOf(kind.row["icon"])} size={28} className="su-glyph" /><b>{wordsIn(kind.row["item_word"], language)}</b></div>
        {usual === null ? null : <><p className="lbl">{wordsIn(usual["text"], language)}</p><div className="row wrap su-usual">{choicesOf(usual["choices"]).map((c) => <span key={c.key} className="btn">{wordsIn(c.label, language)}</span>)}</div></>}
        {on.map((q) => row(String(q["id"]), wordsIn(q["text"], language), String(q["answer"]), choicesOf(q["choices"]).map((c) => wordsIn(c.label, language))))}
        {extra === null || extra.text.trim() === "" ? null : row("new", extra.text, extra.type, extra.choices.map((c) => c.label[language] ?? "").filter((c) => c !== ""))}
        {usual === null && on.length === 0 && (extra === null || extra.text.trim() === "") ? <p className="mut">{t("setup.kind.nothingAsked")}</p> : null}
      </div>
    </section>
  );
}

export function KindPage({ port, kind }: { port: StaffPort; kind: KindRow }) {
  const { t, locale } = useI18n();
  const [language, setLanguage] = useState<Language>(locale as Language);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [adding, setAdding] = useState<Typed | null>(null);
  const [tried, setTried] = useState(false);
  const saving = useSaving();
  const on = (rows: readonly Row[]) => rows.filter((r) => yes(r["active"]));
  const off = (rows: readonly Row[]) => rows.filter((r) => !yes(r["active"]));
  const questions = on(kind.questions);
  const order = useOrder(port, "kind_questions", questions);
  const texts = textsOfKind(kind);
  const missing = lacks(texts, language);
  // Three columns where there is room, two on a tablet, where the questions come first.
  const narrow = useNarrow();
  const full = on(kind.fields).length >= MOST;
  const say = (r: Row, column: "text" | "label") => wordsIn(r[column], language);
  const add = () => {
    setTried(true);
    if (adding === null || wrongIn(adding) !== null) return;
    void saving.run(async () => {
      await savePart(port, "kind_questions", adding, language, { parent: kind.id, position: lastPlace([...kind.questions, ...(kind.usual === null ? [] : [kind.usual])]) });
      setAdding(null);
      setTried(false);
      changed();
      tell(t("setup.kind.questionSaved"));
    });
  };
  const name = wordsIn(kind.row["name"], language);
  const words = <Words key={language} port={port} kind={kind} language={language} />;
  const steps = <Steps port={port} kind={kind} />;
  const asked = (
    <Card title={t("setup.kind.questions")} right={<span className="m">{questions.length}</span>}>
      {questions.length === 0 ? <Empty0 text={t("setup.kind.noQuestions")} /> : null}
      <ul className="su-rows">
        {questions.map((q, i) => (
          <li key={String(q["id"])} {...order.drag(i)}>
            {order.handle(i, say(q, "text"))}
            <b className="grow">{say(q, "text")}{textsOf(q["text"])[language] === undefined ? <span className="hint">{t("setup.lang.is", { l: NATIVE[language] })}</span> : null}</b>
            <span className="mut">{t(typeWord(String(q["answer"])))}</span>
            <IconBtn icon="pencil" quiet label={t("setup.changeOf", { n: say(q, "text") })} onClick={() => setEditing({ part: "kind_questions", row: q })} />
          </li>
        ))}
      </ul>
      <Wrong saving={order.saving} />
      {adding === null ? <div className="su-gap"><Btn icon="plus" onClick={() => setAdding(typedNew())}>{t("setup.kind.newQuestion")}</Btn></div> : (
        <form className="su-new" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <PartForm part="kind_questions" typed={adding} language={language} onChange={setAdding} label={t("setup.kind.newQuestion")} brief tried={tried} />
          <div className="row wrap">
            <Btn type="submit" kind="main" busy={saving.busy}>{t("setup.kind.saveQuestion")}</Btn>
            <Btn onClick={() => { setAdding(null); setTried(false); saving.clear(); }}>{t("setup.kind.leaveIt")}</Btn>
          </div>
          <Wrong saving={saving} onRetry={add} />
        </form>
      )}
      {kind.usual === null ? null : (
        <div className="su-quick">
          <div className="row"><h3 className="grow">{say(kind.usual, "text")}</h3><Btn kind="quiet" icon="pencil" aria-label={t("setup.changeOf", { n: say(kind.usual, "text") })} onClick={() => setEditing({ part: "kind_questions", row: kind.usual!, usual: true })}>{t("setup.change")}</Btn></div>
          <p className="mut">{yes(kind.usual["active"]) ? choicesOf(kind.usual["choices"]).map((c) => wordsIn(c.label, language)).join(" · ") : t("setup.kind.hidden")}</p>
        </div>
      )}
      <Hidden port={port} table="kind_questions" rows={off(kind.questions)} text="text" />
    </Card>
  );
  const fields = (
    <Card title={t("setup.kind.fields")} right={<span>{t("setup.kind.of", { a: on(kind.fields).length, b: MOST })}</span>}>
      {on(kind.fields).length === 0 ? <Empty0 text={t("setup.kind.noFields")} /> : null}
      <ul className="su-grid">
        {on(kind.fields).map((r) => (
          <li key={String(r["id"])}>
            <button type="button" onClick={() => setEditing({ part: "kind_fields", row: r })} aria-label={t("setup.changeOf", { n: say(r, "label") })}>
              <b className="grow">{say(r, "label")}</b>
              <span className="mut">{t(typeWord(String(r["type"])))}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="row wrap su-gap">
        <Btn icon="plus" disabled={full} onClick={() => setEditing({ part: "kind_fields", row: null, parent: kind.id, position: lastPlace(kind.fields) })}>{t("setup.kind.newField")}</Btn>
        {full ? <span className="mut">{t("setup.kind.full")}</span> : null}
      </div>
      <Hidden port={port} table="kind_fields" rows={off(kind.fields)} text="label" />
    </Card>
  );
  const checks = <Checks port={port} kind={kind} language={language} onEdit={setEditing} />;
  const look = <Preview kind={kind} language={language} extra={adding} />;
  return (
    <Page
      title={name} onBack={() => goStaff("kinds")} className="su su-kindpage"
      actions={<>{missing > 0 ? <Chip tone="warn" icon="languages">{t("setup.lang.is", { l: NATIVE[language] })}</Chip> : null}<WordsIn value={language} onPick={setLanguage} missing={(l) => lacks(texts, l)} /></>}
    >
      {kind.active ? null : <Say tone="warn" icon="eye-off" title={t("setup.kinds.notInUse")} act={<Btn onClick={() => void saving.run(async () => { await setActive(port, "kinds", kind.id, true); changed(); })}>{t("setup.kinds.back")}</Btn>}>{t("setup.kind.outSub")}</Say>}
      <div className="su-three">
        {narrow ? <><div className="col">{asked}{fields}{checks}</div><div className="col">{look}{words}{steps}</div></> : <><div className="col">{words}{steps}{checks}</div><div className="col">{asked}{fields}</div><div className="col">{look}</div></>}
      </div>
      {editing === null ? null : <PartSheet port={port} editing={editing} language={language} onClose={() => setEditing(null)} />}
    </Page>
  );
}
const Empty0 = ({ text }: { text: string }) => <p className="mut su-none">{text}</p>;

function Checks({ port, kind, language, onEdit }: { port: StaffPort; kind: KindRow; language: Language; onEdit: (e: Editing) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Card title={t("setup.kind.checks")} right={<Btn icon={open ? "check" : "pencil"} aria-expanded={open} aria-label={open ? undefined : t("setup.changeOf", { n: t("setup.kind.checks") })} onClick={() => setOpen(!open)}>{t(open ? "setup.kind.ready" : "setup.change")}</Btn>}>
      <div className={open ? "col" : "su-pair"}>
        {(["before", "after"] as const).map((when) => {
          const lists = kind.lists.filter((l) => l.row["when"] === when && yes(l.row["active"]));
          return (
            <div key={when}>
              <h3>{t(`setup.kind.${when}`)}</h3>
              {lists.map((l) => <CheckList key={String(l.row["id"])} port={port} items={l.items} list={String(l.row["id"])} open={open} language={language} onEdit={onEdit} />)}
            </div>
          );
        })}
      </div>
      {open ? <p className="hint su-gap">{t("setup.kind.checksSub")}</p> : null}
    </Card>
  );
}
function CheckList({ port, items, list, open, language, onEdit }: { port: StaffPort; items: readonly Row[]; list: string; open: boolean; language: Language; onEdit: (e: Editing) => void }) {
  const { t } = useI18n();
  const live = items.filter((r) => yes(r["active"]));
  const order = useOrder(port, "checklist_items", live);
  if (!open)
    return live.length === 0 ? <Empty0 text={t("setup.kind.noChecks")} /> : <ul className="su-plain">{live.map((c) => <li key={String(c["id"])}><Icon name={yes(c["safety"]) ? "shield-check" : "check"} size={17} /><span>{wordsIn(c["text"], language)}{yes(c["safety"]) ? <span className="vh"> ({t("setup.part.safety")})</span> : null}</span></li>)}</ul>;
  return (
    <>
      <ul className="su-rows">
        {live.map((c, i) => (
          <li key={String(c["id"])} {...order.drag(i)}>
            {order.handle(i, wordsIn(c["text"], language))}
            <b className="grow">{wordsIn(c["text"], language)}</b>
            {yes(c["safety"]) ? <Chip tone="info" icon="shield-check">{t("setup.part.safety")}</Chip> : null}
            <IconBtn icon="pencil" quiet label={t("setup.changeOf", { n: wordsIn(c["text"], language) })} onClick={() => onEdit({ part: "checklist_items", row: c })} />
          </li>
        ))}
      </ul>
      <Wrong saving={order.saving} />
      <div className="su-gap"><Btn icon="plus" onClick={() => onEdit({ part: "checklist_items", row: null, parent: list, position: lastPlace(items) })}>{t("setup.kind.newCheck")}</Btn></div>
      <Hidden port={port} table="checklist_items" rows={items.filter((r) => !yes(r["active"]))} text="text" />
    </>
  );
}
