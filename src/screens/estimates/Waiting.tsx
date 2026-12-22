/** Waiting: who has not answered yet and which part is not here, oldest first, each with what can be done about it now. */
import { useRef, useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { hrefOf } from "../../app/address.ts";
import { Tag } from "../../components/job.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, classes, Empty, Go, Icon, Mono, Say, TextArea, type IconName, type Tone } from "../../components/ui.tsx";
import { num, str, type Row } from "../../data/rows.ts";
import { formatFor } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { newKey, type StaffPort } from "../../staff/port.ts";
import { addNote, copyDraft, draftOf, giveBack, readEstimates, readWaiting, writeTo, type Asking, type Lacking } from "../../staff/ports/estimates.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { Failed, useEvery, useLast, useSaving } from "../counter/parts.tsx";
import { daysAgo, inside, itemOf, JobCell, LaterSheet, nameOf, onThePhone, reaches, Since, useTheirWords, WriteSheet } from "./shared.tsx";

/** From here on a list is set tight. */
const MANY = 12;
type Open = { do: "call" | "answer"; row: Asking } | { do: "later"; row: Lacking } | null;

export default function Waiting({ port }: ScreenProps) {
  const { t } = useI18n();
  const f = useFormat();
  const { version, shop } = useStaff((s) => s);
  const read = useAsync(() => readWaiting(port), [port, version]);
  useEvery(60_000, read.reload);
  const last = useLast(read.status === "ready" ? read.value : null);
  const [open, setOpen] = useState<Open>(null);
  const now = port.now();
  const today = f.dayOf(new Date(now).toISOString());
  if (last === null) return <Page title={t("estimates.waiting.title")}>{read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : <Loading />}</Page>;
  const nothing = last.answers.length + last.parts.length + last.drafts.length === 0;
  const tight = last.answers.length > MANY;
  return (
    <Page title={t("estimates.waiting.title")}>
      {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null}
      {nothing ? (
        <Card>
          <Empty act={<Btn size="big" icon="arrow-right" onClick={() => goStaff("ready")}>{t("estimates.waiting.goReady")}</Btn>}>
            <b className="es-big">{t("estimates.waiting.nothing")}</b>
            <br />
            {t("estimates.waiting.nothingSub")}
          </Empty>
        </Card>
      ) : (
        <div className="es-cols waiting">
          <div className="col es-stack">
            {last.drafts.length > 0 ? (
              <Card title={t("estimates.waiting.drafts")} sub={t("estimates.waiting.draftsSub")}>
                <ul className="es-wait two">
                  {last.drafts.map((d) => (
                    <li key={String(d.estimate["id"])}>
                      <ToEstimate row={d} />
                      <span className="said">{t(num(d.estimate["unpriced"]) === 0 ? "estimates.waiting.draftReady" : num(d.estimate["unpriced"]) === 1 ? "estimates.waiting.draftOne" : "estimates.waiting.draftMany", { n: num(d.estimate["unpriced"]) ?? 0 })}</span>
                      <span className="acts"><Btn icon="pencil" onClick={() => goStaff("estimate", String(d.job["id"]))}>{t("estimates.waiting.open")}</Btn></span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
            <Card title={t("estimates.waiting.answers")} sub={last.answers.length > 0 ? t("estimates.waiting.oldest") : undefined}>
              {last.answers.length === 0 ? <Empty>{t("estimates.waiting.noAnswers")}</Empty> : (
                <>
                  <div className="es-wait-heads" aria-hidden="true"><span>{t("estimates.waiting.job")}</span><span>{t("estimates.waiting.sent")}</span><span>{t("estimates.waiting.answer")}</span></div>
                  <ul className={classes("es-wait", tight && "tight")}>
                    {last.answers.map((a) => <Asked key={String(a.estimate["id"])} port={port} row={a} today={today} now={now} tight={tight} onOpen={(what) => setOpen({ do: what, row: a })} />)}
                  </ul>
                </>
              )}
            </Card>
          </div>
          <Card title={t("estimates.waiting.parts")} sub={last.parts.length > 0 ? t("estimates.waiting.oldest") : undefined}>
            {last.parts.length === 0 ? <Empty>{t("estimates.waiting.noParts")}</Empty> : (
              <>
                <div className="es-wait-heads parts" aria-hidden="true"><span>{t("estimates.waiting.job")}</span><span>{t("estimates.waiting.part")}</span><span>{t("estimates.waiting.expected")}</span></div>
                <ul className="es-wait parts">
                  {last.parts.map((p) => <Short key={String(p.part["id"])} row={p} today={today} onLater={() => setOpen({ do: "later", row: p })} />)}
                </ul>
              </>
            )}
          </Card>
        </div>
      )}
      {open?.do === "call" ? <CallSheet port={port} row={open.row} onClose={() => setOpen(null)} /> : null}
      {open?.do === "answer" ? <WriteSheet port={port} job={open.row.job} title={t("estimates.waiting.answerTo", { who: nameOf(open.row.job, open.row.person) })} start="" quote={str(open.row.approval?.["question"])} answers={open.row.approval?.["id"]} done={t("estimates.sent")} onClose={() => setOpen(null)} /> : null}
      {open?.do === "later" ? <LaterSheet port={port} job={open.row.job} person={open.row.person} reach={reaches(open.row.job, open.row.person, shop["day_moved_on"])} due={str(open.row.part["part_due"])?.slice(0, 10) ?? null} onClose={() => setOpen(null)} /> : null}
    </Page>
  );
}

const ToEstimate = ({ row, tight }: { row: Asking; tight?: boolean }) => (
  <Go href={hrefOf("estimate", String(row.job["id"]))} onGo={() => goStaff("estimate", String(row.job["id"]))} className="job"><JobCell job={row.job} person={row.person} tight={tight} /></Go>
);
const Said = ({ tone, icon, children }: { tone?: Tone; icon: IconName; children: ReactNode }) => (
  <span className={classes("es-said", tone)}>
    <Icon name={icon} size={18} />
    <span>{children}</span>
  </span>
);

function Asked({ port, row, today, now, tight, onOpen }: { port: StaffPort; row: Asking; today: string; now: number; tight: boolean; onOpen: (what: "call" | "answer") => void }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const saving = useSaving();
  const key = useRef(newKey());
  const theirs = useTheirWords(row.job);
  const { job, person, estimate } = row;
  const ago = daysAgo(f.dayOf(row.at), today);
  const until = str(estimate["valid_until"])?.slice(0, 10) ?? null;
  const reach = reaches(job, person, shop["shop_writes_on"]);
  const remind = () =>
    void saving.run(async () => {
      await writeTo(port, job["id"], theirs.t("estimates.remindWords", { item: inside(itemOf(job), theirs.locale), phone: str(shop["phone"]) ?? "", until: until === null ? "–" : formatFor(theirs.locale, f.zone, port.currency()).day(until) }));
      tell(t("estimates.waiting.reminded"));
      changed();
    });
  const again = () =>
    void saving.run(async () => {
      const read = await readEstimates(port, String(job["id"]), locale);
      if (read !== null && draftOf(read) === null) await copyDraft(port, read, estimate, key.current);
      changed();
      goStaff("estimate", String(job["id"]));
    });
  const ready = () =>
    void saving.run(async () => {
      await giveBack(port, job);
      tell(t("estimates.waiting.readyDone"));
      changed();
    });
  const status =
    row.stand === "declined" ? <Said tone="danger" icon="circle-x">{t("estimates.declinedAll")}</Said>
    : row.stand === "expired" ? <Said tone="warn" icon="calendar-x">{until === null ? t("estimates.answer.ranOut") : daysAgo(until, today) <= 1 ? t("estimates.ranOutYesterday") : rich("estimates.ranOutOn", { day: <span className="d">{f.day(until)}</span> })}</Said>
    : row.asks === "question" ? <Said tone="info" icon="message-square">{t("estimates.waiting.question")}</Said>
    : row.asks === "call" ? <Said tone="info" icon="phone">{t("estimates.waiting.call")}</Said>
    : row.reminded !== null ? <Said icon="bell">{rich(row.reminded.own ? "estimates.waiting.remindedAt" : "estimates.waiting.wroteAt", { at: f.time(row.reminded.at) })}</Said>
    : <span className="mut">{t("estimates.waiting.none")}</span>;
  const second =
    row.stand === "declined" ? <Btn icon="circle-check" busy={saving.busy} onClick={ready}>{t("job.state.ready")}</Btn>
    : row.stand === "expired" ? <Btn kind="main" icon="send" busy={saving.busy} onClick={again}>{t("estimates.sendAgain")}</Btn>
    : row.asks === "question" ? <Btn icon="reply" onClick={() => onOpen("answer")}>{t("estimates.waiting.reply")}</Btn>
    : <Btn icon="bell" busy={saving.busy} disabled={row.reminded !== null || !reach} title={reach ? undefined : t("estimates.noReach")} onClick={remind}>{t("estimates.waiting.remind")}</Btn>;
  return (
    <li>
      <ToEstimate row={row} tight={tight} />
      <span className="since">
        <Since at={row.at} now={now} />
        {tight ? null : <span className="mut sm">{ago === 0 ? t("common.today") : f.count(ago, "day")}</span>}
      </span>
      <span className="said">
        {status}
        {row.note !== null && !tight ? <span className="mut sm es-note"><Mono>{f.dayOf(String(row.note["created_at"])) === today ? f.time(String(row.note["created_at"])) : f.day(String(row.note["created_at"]))}</Mono> <bdi>{plain(row.note)}</bdi></span> : null}
        {row.stand === "open" && row.asks === null && row.reminded === null && !reach ? <span className="mut sm">{t("estimates.noReach")}</span> : null}
      </span>
      <span className="acts">
        <Btn kind={row.asks === "call" ? "main" : "plain"} icon="phone" onClick={() => onOpen("call")}>{t("estimates.waiting.callBtn")}</Btn>
        {second}
      </span>
      {saving.failed ? <div className="wide"><Failed saving={saving} /></div> : null}
    </li>
  );
}
/** A colleague named in a note reads as their name. */
const plain = (note: Row): string => (str(note["body"]) ?? "").replace(/@\[([^\]]+)\]\([^)]+\)/g, "$1");

function Short({ row: { job, person, part }, today, onLater }: { row: Lacking; today: string; onLater: () => void }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const due = str(part["part_due"])?.slice(0, 10) ?? null;
  const promised = str(job["promised_at"]);
  const day = promised === null ? null : f.dayOf(promised);
  // Late for the customer: the part comes after the day they were promised, or that day is over without it.
  const late = day !== null && ((due !== null && due > day) || day < today);
  const id = String(job["id"]);
  return (
    <li>
      <Go href={hrefOf("parts", id)} onGo={() => goStaff("parts", id)} className="job"><JobCell job={job} person={person} /></Go>
      <span className="part"><b>{str(part["title"])}</b>{(num(part["qty"]) ?? 1) === 1 ? null : <span className="mut"> {t("estimates.pieces", { n: num(part["qty"]) ?? 1 })}</span>}</span>
      <span className="due">
        {due === null ? <span className="mut">{t("estimates.waiting.noDay")}</span> : <span className="d">{f.day(due)}</span>}
        {late ? (
          <>
            <Said tone="danger" icon="clock-alert">{rich("estimates.waiting.promised", { day: <span className="d">{f.day(day)}</span> })}</Said>
            <Btn icon="message-square" onClick={onLater}>{t("estimates.waiting.tell")}</Btn>
          </>
        ) : null}
      </span>
    </li>
  );
}

/** After a call: one press writes down how it went, with the time and the name. */
function CallSheet({ port, row, onClose }: { port: StaffPort; row: Asking; onClose: () => void }) {
  const { t } = useI18n();
  const saving = useSaving();
  const [writing, setWriting] = useState(false);
  const [body, setBody] = useState("");
  const phone = str(row.person?.["phone"]);
  const id = String(row.job["id"]);
  const open = row.stand === "open";
  const note = (text: string) =>
    void saving.run(async () => {
      await addNote(port, row.job["id"], text);
      tell(t("estimates.call.noted"));
      changed();
      onClose();
    });
  return (
    <Sheet title={t("estimates.call.title")} onClose={onClose} foot={writing ? <Btn kind="main" size="big" icon="check" busy={saving.busy} disabled={body.trim() === ""} onClick={() => note(body.trim())}>{t("common.save")}</Btn> : undefined}>
      <div className="es-call">
        <span className="es-job"><Tag no={str(row.job["number"]) ?? ""} /><span><b>{itemOf(row.job)}</b> · <bdi>{nameOf(row.job, row.person)}</bdi></span></span>
        {phone === null ? <Say tone="warn" icon="phone">{t("counter.today.noPhone")}</Say> : <a className="es-phone" href={`tel:${phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={24} /><Mono>{phone}</Mono></a>}
      </div>
      {writing ? <TextArea label={t("estimates.call.note")} value={body} onChange={(e) => setBody(e.target.value)} autoFocus /> : (
        <div className="choices" style={{ "--cols": 2 } as Record<string, number>}>
          <Btn size="big" icon="phone" disabled={saving.busy} onClick={() => note(t("estimates.call.notReachedNote"))}>{t("estimates.call.notReached")}</Btn>
          <Btn size="big" icon="clock" disabled={saving.busy} onClick={() => note(t("estimates.call.laterNote"))}>{t("estimates.call.later")}</Btn>
          {open ? <Btn size="big" icon="check" disabled={saving.busy} onClick={() => { onThePhone.job = id; goStaff("answer", id); }}>{t("estimates.call.gave")}</Btn> : null}
          <Btn size="big" icon="pencil" disabled={saving.busy} onClick={() => setWriting(true)}>{t("estimates.call.write")}</Btn>
        </div>
      )}
      <Failed saving={saving} />
      <p className="mut sm">{t("estimates.call.sub")}</p>
    </Sheet>
  );
}
