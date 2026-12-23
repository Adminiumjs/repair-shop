/** One item nobody came for: what happened, what may be done next, and the letters. The app itself never sells or disposes of anything. */
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Tag, Timeline, type Moment } from "../../components/job.tsx";
import { Failed, useKept, useSaving } from "../../components/saving.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Pieces, Btn, Card, Choose, Empty, Icon, Mono, Pick, Say, TextArea, TextField, Tick } from "../../components/ui.tsx";
import { byId, str, yes, type Row, theirTitle } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import { inTheirs, commaIn, useI18n } from "../../i18n/index.tsx";
import { matchLanguage } from "../../i18n/locale.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { today } from "../../staff/ports/counter.ts";
import { closeCase, deadlineOf, letterOf, reachOf, readLeft, runsShop, saleDay, standOf, writeNotice, type Ending, type LeftCase, type Notice } from "../../staff/ports/money.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { daysSince } from "../counter/parts.tsx";
import { deadlineFrom, letterFor, reminderFor, type LetterKind } from "./letters.ts";
import { Picture, useHeld, wordsFor } from "./parts.tsx";

type One = LeftCase & { notes: Row[] };
export default function LeftItem({ port, rest }: ScreenProps) {
  return <Read key={rest} port={port} rest={rest} />;
}
function Read({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const { shop, version } = useStaff((s) => s);
  const read = useKept(useAsync(async () => {
    const [c, kinds] = await Promise.all([rest === null ? null : readLeft(port, shop, rest), port.rows("kinds")]);
    return { c, kinds: byId(kinds) };
  }, [port, shop, rest, version]));
  const title = t("money.leftitem.title");
  const back = () => goStaff("notcollected");
  if (read.status === "error") return <Page title={title} onBack={back}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={title} onBack={back}><Loading /></Page>;
  const { c, kinds } = read.value;
  if (c === null) return <Page title={title} onBack={back}><Empty>{t("refused.gone")}</Empty></Page>;
  return <Item key={String(c.left["id"])} port={port} c={c} kind={kinds.get(String(c.job["kind_id"]))} onBack={back} />;
}

/** A letter as it is printed: to whom, and what it says. */
interface Letter {
  to: string[];
  body: string;
  kind: Notice["kind"];
}
const OWNERS = ["own", "leased", "someone_else"] as const;
function Item({ port, c, kind, onBack }: { port: StaffPort; c: One; kind: Row | undefined; onBack: () => void }) {
  const { t, rich, locale, comma } = useI18n();
  const f = useFormat();
  const { shop, team, person: me } = useStaff((s) => s);
  const { left, job, person } = c;
  const id = String(left["id"]);
  const day = today(port);
  const stand = standOf(c, shop);
  const over = stand === "settled";
  const manager = runsShop(port);
  const mayWrite = port.me().can("left_items", "update") && !over;
  const who = str(person?.["name"]) ?? str(job["customer_short"]) ?? "";
  const first = who.split(" ")[0]!;
  const reach = reachOf(person);
  const saving = useSaving();
  const [printing, setPrinting] = useState<Letter | null>(null);
  const [asked, setAsked] = useState<Letter | null>(null);
  const [ending, setEnding] = useState(false);
  const save = (work: () => Promise<unknown>, words?: string) => void saving.run(async () => { await work(); if (words !== undefined) tell(words); changed(); });
  const set = (patch: Row) => save(() => port.update("left_items", id, patch));

  const reminders = c.notices.filter((n) => n.kind === "reminder");
  const letters = c.notices.filter((n) => n.way === "letter" && n.row !== null);
  const deadline = letterOf(c, "deadline");
  const warning = letterOf(c, "warning_of_sale");
  const until = deadlineOf(c);
  const passed = until !== null && until < day;
  const sale = saleDay(c, shop);
  const remindedToday = reminders.some((n) => n.way === "mail" && n.at.slice(0, 10) === day);

  const print = (letter: Letter) => {
    setAsked(null);
    setPrinting(letter);
  };
  // Printed once it stands on the page; asked after, whether it went to the post.
  const printed = useRef<Letter | null>(null);
  useEffect(() => {
    if (printing === null || printed.current === printing) return;
    printed.current = printing;
    window.print?.();
  }, [printing]);

  const ofNotice = (n: Notice): string => t(n.kind === "deadline" ? "money.left.was.deadline" : n.kind === "warning_of_sale" ? "money.left.was.warning" : n.way === "letter" ? "money.left.was.letter" : n.way === "text" ? "money.left.was.text" : n.row === null ? "money.left.was.auto" : "money.left.was.mail");
  const closed = str(left["closed_how"]);
  const past: (Moment & { at: string })[] = [
    ...(job["state"] === "collected" ? [{ at: String(job["collected_at"] ?? job["ended_at"]), key: "home", icon: "house" as const, when: f.when(String(job["collected_at"] ?? job["ended_at"])), what: <b>{t("money.left.was.collected")}</b> }] : []),
    ...(closed !== null ? [{ at: String(left["closed_at"]), key: "closed", icon: "archive" as const, when: f.when(String(left["closed_at"])), what: <><b>{t(`money.end.${ENDINGS.find((e) => e === closed) ?? "other"}`)}</b>{str(left["closed_note"]) === null ? null : <><br /><bdi>{str(left["closed_note"])}</bdi></>}</> }] : []),
    ...c.notes.map((n) => ({ at: String(n["created_at"]), key: `n${String(n["id"])}`, icon: "message-square" as const, when: f.when(String(n["created_at"])), what: <><bdi>{str(n["body"])}</bdi><br /><span className="mut">{rich("money.left.notedBy", { who: <bdi>{str(n["by_name"]) ?? "–"}</bdi> })}</span></> })),
    ...c.notices.map((n, i) => ({ at: n.at, key: `s${String(i)}`, icon: n.way === "letter" ? ("file-text" as const) : n.way === "text" ? ("message-square" as const) : ("mail" as const), when: f.day(n.at), what: <>{ofNotice(n)}{n.row?.["result"] === "returned" ? <span className="mo-warn">{comma}{t("money.left.cameBack")}</span> : n.row?.["result"] === "delivered" ? `${comma}${t("money.left.delivered")}` : null}</> })),
    { at: String(job["ready_at"]), key: "ready", icon: "circle-check" as const, when: f.day(String(job["ready_at"])), what: t("money.left.was.ready") },
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const step = (n: number, done: boolean, now: boolean, title: ReactNode, sub: ReactNode) => (
    <li key={n} className="row mo-step" aria-current={now ? "step" : undefined}>
      <span className="mo-dot">{done ? <Icon name="check" size={16} /> : n}</span>
      <span className="grow"><b>{title}</b>{done ? <span className="vh"> {t("money.step.done")}</span> : null}<br /><span className="sub">{sub}</span></span>
    </li>
  );
  const [lastReminder] = reminders;
  const steps = [
    step(1, reminders.length > 0, reminders.length === 0, t("money.step.remind"), lastReminder === undefined ? t("money.step.remindSub") : rich("money.step.times", { n: reminders.length, d: <>{f.day(lastReminder.at)}</> })),
    ...(stand === "not_theirs" ? [] : [step(2, deadline !== null, deadline === null && reminders.length > 0, t("money.step.deadline"), deadline === null ? t("money.step.deadlineSub") : rich(passed ? "money.step.deadlineWas" : "money.step.deadlineIs", { d: <>{f.day(until!)}</> }))]),
    ...(stand === "own" ? [
      step(3, warning !== null, passed && warning === null, t("money.step.warn"), rich("money.step.warnSub", { x: f.money(c.owed) })),
      step(4, sale !== null && sale <= day, warning !== null && (sale === null || sale > day), t("money.step.wait"), sale === null ? t("money.step.waitSub") : rich("money.step.waitIs", { d: <>{f.day(sale)}</> })),
    ] : []),
  ];
  const stops: ReactNode = stand === "data" ? <><b>{t("money.stop.data")}</b> {t("money.stop.dataSub")}</> : stand === "not_theirs" ? <><b>{t(left["owner_is"] === "leased" ? "money.stop.leased" : "money.stop.other")}</b> {t("money.stop.notTheirs")}</> : stand === "nothing_owed" ? <><b>{t("money.stop.nothing")}</b> {t("money.stop.nothingSub")}</> : stand === "abroad" ? <><b>{t("money.stop.abroad")}</b> {t("money.stop.abroadSub")}</> : null;

  const letterKind: LetterKind | null = over || stand === "disputed" ? null : stand === "own" && passed && warning === null ? "warning_of_sale" : deadline === null ? "deadline" : null;
  return (
    <Page
      className="mo-page mo-one"
      onBack={onBack}
      title={<span className="mo-title"><Picture port={port} job={job} item={c.item} kind={kind} w={96} h={72} /><Tag no={String(job["number"])} big /><span>{str(job["public_title"])}</span></span>}
      sub={<><bdi>{who}</bdi> · {rich("money.since", { d: <>{f.day(String(job["ready_at"]))}</> })}{comma}{f.count(daysSince(f.dayOf(String(job["ready_at"])), day), "day")}</>}
      actions={<div className="mo-owes"><span className="sub">{t("money.left.owed")}</span><b><bdi>{f.money(over && job["state"] === "collected" ? 0 : c.owed)}</bdi></b></div>}
    >
      <Failed saving={saving} />
      {asked !== null ? (
        <Say tone="info" icon="mail" title={t("money.letter.posted")} act={<span className="row wrap"><Btn onClick={() => setAsked(null)}>{t("money.letter.postedNo")}</Btn><Btn kind="main" busy={saving.busy} onClick={() => save(async () => { await writeNotice(port, id, { kind: asked.kind, way: "letter", body: asked.body, owed: c.owed }); setAsked(null); }, t("money.letter.kept"))}>{t("money.letter.postedYes")}</Btn></span>}>{t("money.letter.postedSub")}</Say>
      ) : null}
      <div className="mo-three">
        <Card className="mo-past" title={t("money.left.past")}>
          <Timeline moments={past} />
        </Card>
        <div className="col mo-steps">
          {over ? (
            <Card>
              <div className="row mo-home"><Icon name={job["state"] === "collected" ? "house" : "archive"} size={34} /><p><b>{t(job["state"] === "collected" ? "money.left.home" : "money.left.ended")}</b><br /><span className="mut">{t("money.left.homeSub")}</span></p></div>
            </Card>
          ) : (
            <Card title={t("money.left.steps")}>
              {stand === "disputed" ? <Say tone="warn" icon="scale" title={rich("money.left.disagrees", { who: <bdi>{first}</bdi> })}>{t("money.left.disagreesSub")}</Say> : <ol className="mo-stepsl">{steps}</ol>}
              {stops === null ? null : <p className="mo-stop">{stops}</p>}
              {str(shop["left_steps"]) === null ? null : <p className="mo-stop mo-own">{str(shop["left_steps"])}</p>}
              {stand === "disputed" ? null : (
                <div className="row wrap mo-acts">
                  {reach === "mail" ? <Btn icon={remindedToday ? "check" : "bell"} disabled={remindedToday} busy={saving.busy} onClick={() => save(async () => writeNotice(port, id, { kind: "reminder", way: "mail", body: reminderFor(c, shop, await wordsFor(job, locale), port), owed: c.owed }), t("money.left.reminded", { who }))}>{t(remindedToday ? "money.left.done" : "money.left.remind")}</Btn> : null}
                  {str(person?.["phone"]) === null ? null : <a className="btn" href={`tel:${str(person!["phone"])!.replace(/[^\d+]/g, "")}`}><Icon name="phone" /><Mono>{str(person!["phone"])!}</Mono></a>}
                </div>
              )}
              {reach === "none" ? <p className="mo-warn"><Icon name="phone-off" /> {t("money.left.noContact")} {t("money.left.noContactSub")}</p> : null}
            </Card>
          )}
          {over ? null : (
            <Card title={t("money.left.theirs")}>
              <Choose stack list={OWNERS.map((o) => ({ value: o, label: t(`money.owner.${o}`) }))} value={OWNERS.find((o) => o === left["owner_is"]) ?? "own"} onPick={(o) => { if (mayWrite && !saving.busy) set({ owner_is: o }); }} />
              <div className="mo-gap"><Tick on={yes(left["has_data"])} disabled={!mayWrite || saving.busy} onChange={(on) => set({ has_data: on })} label={t("money.left.data")} sub={t("money.left.dataSub")} /></div>
              <Shelf key={str(left["shelf"]) ?? ""} at={str(left["shelf"]) ?? ""} busy={saving.busy} may={mayWrite} onSave={(shelf) => set({ shelf })} />
            </Card>
          )}
        </div>
        <div className="col mo-letters">
          {stand === "disputed" ? <Notes port={port} job={job} may={mayWrite} onSettled={() => set({ disputed: false })} /> : null}
          {stand === "not_theirs" ? <Write key="r" port={port} c={c} kind={null} who={who} may onPrint={print} /> : letterKind === null ? null : <Write key={letterKind} port={port} c={c} kind={letterKind} who={who} may={manager} onPrint={print} />}
          {letters.length === 0 ? null : (
            <Card title={t("money.left.letters")}>
              <ul>
                {letters.map((n) => {
                  const row = n.row!;
                  return (
                    <li key={String(row["id"])} className="mo-line mo-paid">
                      <div className="row">
                        <span className="mo-ic"><Icon name="file-text" /></span>
                        <span className="grow">{ofNotice(n)}<span className="sm sub mo-under">{f.day(n.at)}{row["result"] === "returned" ? `${comma}${t("money.left.cameBack")}` : row["result"] === "delivered" ? `${comma}${t("money.left.delivered")}` : ""}</span></span>
                        <Btn icon="printer" onClick={() => setPrinting({ to: addressOf(person, who), body: str(row["body"]) ?? "", kind: n.kind })}>{t("money.print")}</Btn>
                      </div>
                      {mayWrite && row["result"] !== "returned" && row["result"] !== "delivered" ? <div className="row wrap mo-acts"><Btn kind="quiet" onClick={() => save(() => port.update("left_notices", String(row["id"]), { result: "delivered" }))}>{t("money.left.itArrived")}</Btn><Btn kind="quiet" onClick={() => save(() => port.update("left_notices", String(row["id"]), { result: "returned" }))}>{t("money.left.itCameBack")}</Btn></div> : null}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {over ? null : (
            <Card>
              <div className="col mo-fix">
                <Btn wide icon="handshake" onClick={() => goStaff("handover", String(job["id"]))}>{t("money.handOver")}</Btn>
                {stand !== "disputed" && mayWrite ? <Btn wide icon="scale" busy={saving.busy} onClick={() => set({ disputed: true })}>{rich("money.left.sayDisagrees", { who: <bdi>{first}</bdi> })}</Btn> : null}
                {manager ? <Btn wide icon="archive" onClick={() => setEnding(true)}>{t("money.end.title")}</Btn> : null}
              </div>
            </Card>
          )}
        </div>
      </div>
      {printing === null ? null : <OnPaper port={port} shop={shop} letter={printing} job={job} by={str(team.find((p) => String(p["id"]) === me)?.["name"]) ?? port.me().name} onAsk={printing.body !== "" && !letters.some((n) => str(n.row!["body"]) === printing.body) ? () => setAsked(printing) : null} />}
      {ending ? <End port={port} c={c} sale={sale !== null && sale <= day && stand === "own"} onClose={() => setEnding(false)} /> : null}
      {over ? null : <p className="sm mut mo-law">{t("money.left.law")}</p>}
    </Page>
  );
}
const addressOf = (person: Row | null, who: string): string[] => [who, str(person?.["street"]), [str(person?.["zip"]), str(person?.["city"])].filter((x) => x !== null).join(" ")].filter((x): x is string => x !== null && x !== "");

function Shelf({ at, busy, may, onSave }: { at: string; busy: boolean; may: boolean; onSave: (shelf: string | null) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(at);
  return (
    <form className="row mo-shelfat" onSubmit={(e) => { e.preventDefault(); if (text.trim() !== at) onSave(text.trim() === "" ? null : text.trim()); }}>
      <div className="grow"><TextField label={t("money.left.shelf")} maxLength={40} autoComplete="off" readOnly={!may} value={text} onChange={(e) => setText(e.target.value)} /></div>
      {text.trim() === at ? null : <Btn type="submit" size="glove" busy={busy}>{t("common.save")}</Btn>}
    </form>
  );
}

/** The next letter, ready to be printed; what it says can be changed first. */
function Write({ port, c, kind, who, may, onPrint }: { port: StaffPort; c: One; kind: LetterKind | null; who: string; may: boolean; onPrint: (letter: Letter) => void }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const [to, setTo] = useState<"holder" | "owner">("holder");
  const [address, setAddress] = useState("");
  const [mine, setMine] = useState<string | null>(null);
  const read = useAsync(async () => letterFor(c, kind ?? to, shop, await wordsFor(c.job, locale), port), [c, kind, to, shop, locale, port]);
  const text = mine ?? (read.status === "ready" ? read.value : "");
  const lines = to === "owner" && kind === null ? address.split("\n").map((l) => l.trim()).filter((l) => l !== "") : addressOf(c.person, who);
  const title = t(kind === null ? "money.letter.title" : kind === "deadline" ? "money.letter.deadlineTitle" : "money.letter.saleTitle");
  if (!may) return <Card title={title}><Say tone="n" icon="lock" title={t("money.letter.manager")}>{t("money.letter.managerSub")}</Say></Card>;
  return (
    <Card title={title}>
      <div className="col mo-form">
        {kind !== null ? null : <div className="mo-half" role="group" aria-label={t("money.letter.to")}><Pick on={to === "holder"} onPick={() => { setTo("holder"); setMine(null); }}>{rich("money.letter.toWho", { who: <bdi>{who}</bdi> })}</Pick><Pick on={to === "owner"} onPick={() => { setTo("owner"); setMine(null); }}>{t(c.left["owner_is"] === "leased" ? "money.letter.toFirm" : "money.letter.toOwner")}</Pick></div>}
        {to === "owner" && kind === null ? <TextArea label={t("money.letter.address")} rows={3} value={address} onChange={(e) => setAddress(e.target.value)} /> : null}
        {kind === "deadline" ? <p><b>{t("money.letter.until")}</b><br /><Mono>{f.dayYear(deadlineFrom(port))}</Mono> <span className="sub">{t("money.letter.weeks")}</span></p> : null}
        <TextArea {...inTheirs(matchLanguage(str(c.job["language"])) ?? locale)} label={t("money.letter.text")} rows={6} maxLength={4000} value={text} onChange={(e) => setMine(e.target.value)} />
        {lines.length < 2 ? <p className="mo-warn">{t("money.letter.noAddress")}</p> : null}
        <Btn kind="main" size="big" wide icon="printer" disabled={text.trim() === "" || lines.length === 0} onClick={() => onPrint({ to: lines, body: text.trim(), kind: kind ?? "reminder" })}>{t("money.letter.print")}</Btn>
        <p className="sm mut">{t("money.letter.after")}</p>
      </div>
    </Card>
  );
}
/** Only on paper. After the first print of a letter it is asked whether it was posted. */
function OnPaper({ port, shop, letter, job, by, onAsk }: { port: StaffPort; shop: Row; letter: Letter; job: Row; by: string; onAsk: (() => void) | null }) {
  const { locale } = useI18n();
  const [theirs, setTheirs] = useState<Awaited<ReturnType<typeof wordsFor>> | null>(null);
  const ask = useRef(onAsk);
  useEffect(() => {
    ask.current?.();
  }, [letter]);
  useEffect(() => {
    let on = true;
    void wordsFor(job, locale).then((w) => on && setTheirs(w), () => undefined);
    return () => {
      on = false;
    };
  }, [job, locale]);
  const f = theirs === null ? null : formatFor(theirs.locale, port.zone(), port.currency());
  const city = str(shop["city"])?.replace(/^\S*\d\S*\s+/, "") ?? "";
  return (
    <div className="mo-print" aria-hidden="true" {...(theirs === null ? {} : inTheirs(theirs.locale))}>
      <p><Pieces rows={[str(shop["shop_name"]), str(shop["street"]), str(shop["city"]), str(shop["phone"])]} /></p>
      <address>{letter.to.map((l, i) => <span key={i}>{l}<br /></span>)}</address>
      <p className="mo-right">{[city, (f ?? formatFor(locale, port.zone(), port.currency())).dayYear(new Date(port.now()).toISOString())].filter((x) => x !== "").join(commaIn(theirs?.locale ?? locale))}</p>
      <h2><bdi>{String(job["number"])}</bdi>{commaIn(theirs?.locale ?? locale)}<bdi>{theirTitle(job)}</bdi></h2>
      <p className="mo-body">{letter.body}</p>
      <p className="mo-body">{by}<br />{str(shop["shop_name"])}</p>
    </div>
  );
}

function Notes({ port, job, may, onSettled }: { port: StaffPort; job: Row; may: boolean; onSettled: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const saving = useSaving();
  const held = useHeld<string>(saving);
  const go = () =>
    void held.run(() => text.trim(), async (body) => {
      // A note takes no key: after a broken line, look whether it is there already.
      const [last] = await port.rows("job_notes", { where: [{ column: "job_id", op: "eq", value: job["id"] }], order: "id.desc", limit: 1 });
      if (str(last?.["body"]) !== body) await port.save("job_notes", { job_id: job["id"], body });
      setText("");
      changed();
    });
  return (
    <Card title={t("money.left.agreed")}>
      <div className="col mo-form">
        <TextArea label={t("money.left.note")} rows={4} maxLength={2000} value={text} readOnly={held.frozen} onChange={(e) => setText(e.target.value)} />
        <Failed saving={saving} onRetry={go} />
        <div className="row wrap"><Btn kind="main" size="glove" busy={saving.busy} disabled={text.trim() === ""} onClick={go}>{t("money.left.saveNote")}</Btn>{may ? <Btn size="glove" icon="check" disabled={text.trim() !== ""} onClick={onSettled}>{t("money.left.settled")}</Btn> : null}</div>
      </div>
    </Card>
  );
}

const ENDINGS = ["given_to_owner", "disposed_agreed", "sold_by_auction", "other"] as const satisfies readonly Ending[];
/** Written down by the manager, when it did not end at the counter. */
function End({ port, c, sale, onClose }: { port: StaffPort; c: One; sale: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [how, setHow] = useState<Ending | null>(null);
  const [note, setNote] = useState("");
  const saving = useSaving();
  const go = () => how !== null && void saving.run(async () => { await closeCase(port, c, how, note); changed(); onClose(); });
  return (
    <Sheet title={t("money.end.title")} onClose={onClose} foot={<div className="row mo-end"><Btn onClick={onClose}>{t("common.cancel")}</Btn><Btn kind="main" busy={saving.busy} disabled={how === null || note.trim() === ""} onClick={go}>{t("money.end.save")}</Btn></div>}>
      <p>{t("money.end.sub")}</p>
      <Choose stack list={ENDINGS.filter((e) => e !== "sold_by_auction" || sale).map((e) => ({ value: e, label: t(`money.end.${e}`) }))} value={how} onPick={setHow} />
      <TextArea label={t("money.end.note")} hint={t("money.end.noteHint")} rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      <Failed saving={saving} onRetry={go} />
    </Sheet>
  );
}
