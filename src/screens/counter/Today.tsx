/** Today: one field to scan into, two big buttons, and four short lists of what waits for the counter. */
import { useState, type ReactNode } from "react";

import { iconOf } from "../../components/icons.ts";
import { Money, Short, Tag } from "../../components/job.tsx";
import { ScanField } from "../../components/Scan.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { NotRead, Offline } from "../../components/States.tsx";
import { Btn, Chip, Icon, Mono, Say, TextArea } from "../../components/ui.tsx";
import { byId, num, str, yes, type Row } from "../../data/rows.ts";
import { addDays, instantIn, weekdayText } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { mayOpen } from "../../staff/nav.ts";
import { refusalOf } from "../../staff/port.ts";
import { called, type Call } from "../../staff/ports/calls.ts";
import { openOn, readHours, readToday, today as dayNow, type Need, type StaffPort } from "../../staff/ports/counter.ts";
import { answersTo, noteCalled, wordsAsked } from "../../staff/ports/estimates.ts";
import { makeReady } from "../../staff/ports/workshop.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { SignIns } from "../setup/SignIn.tsx";
import { startFrom } from "./start.ts";
import { daysSince, Failed, longDay, minutesSince, scanned, useEvery, useLast, useSaving } from "./parts.tsx";

const FEW = 5;
/** From here on an item has stood on the shelf for long. */
const LONG = 30;

function List({ id, title, n, rows, empty, foot }: { id: string; title: string; n: number | null; rows: readonly ReactNode[]; empty: string; foot?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="card c-list">
      <h2 id={id}>
        <span className="n">{n ?? "–"}</span> {title}
      </h2>
      {n === null ? (
        <ul aria-hidden="true">
          {[60, 45, 70].map((w) => (
            <li key={w}>
              <span className="sk" style={{ height: 18, width: `${String(w)}%` }} />
              <span className="sk" style={{ height: 14, width: `${String(w + 18)}%` }} />
            </li>
          ))}
        </ul>
      ) : rows.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul>{rows}</ul>
      )}
      {foot}
    </section>
  );
}

type Open = { kind: "answer" | "call"; need: Need } | { kind: "decline" | "move"; drop: Row } | null;

export default function Today({ port }: ScreenProps) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const version = useStaff((s) => s.version);
  const read = useAsync(() => readToday(port), [port, version]);
  const hours = useAsync(() => readHours(port), [port]);
  const kinds = useAsync(async () => byId(await port.rows("kinds")), [port]);
  // A new shop has nothing it repairs yet, so nothing can be taken in.
  const bare = kinds.status === "ready" && ![...kinds.value.values()].some((k) => yes(k["active"] ?? true));
  const [find, setFind] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const [all, setAll] = useState(false);
  const [full, setFull] = useState<readonly string[]>([]);
  const saving = useSaving();
  const [on, setOn] = useState<string | null>(null);
  useEvery(30_000, read.reload);
  const lists = useLast(read.status === "ready" ? read.value : null);

  const now = new Date(port.now()).toISOString();
  const day = dayNow(port);
  const open_ = hours.status === "ready" ? openOn(hours.value, day) : null;
  const time = f.time(now);
  const early = open_ !== null && time < open_.opens;
  const iconFor = (row: Row) => iconOf(kinds.status === "ready" ? kinds.value.get(String(row["kind_id"]))?.["icon"] : null);

  const act = (key: string, work: () => Promise<void>, full_?: string) => {
    setOn(key);
    void saving.run(async () => {
      try {
        await work();
      } catch (error) {
        if (full_ === undefined || refusalOf(error)?.code.startsWith("CAPACITY") !== true) throw error;
        setFull((list) => [...list, full_]);
        return;
      }
      changed();
    });
  };
  /** Declined in full: it goes back as it came. Something not safe is said to the customer first, on the job's own page. */
  const setReady = async (id: string) => {
    try {
      await makeReady(port, id, "declined");
    } catch (error) {
      if (refusalOf(error)?.reason !== "customer_told") throw error;
      goStaff("job", id);
    }
  };
  const failed = (key: string) => (on === key ? <Failed saving={saving} /> : null);
  const pair = (a: ReactNode, b: ReactNode) => <div className="c-pair">{a}{b}</div>;

  const coming = lists?.coming.map((b) => (
    <li key={String(b["id"])}>
      <button type="button" className="c-row" onClick={() => void startFrom(port, b)}>
        <Icon name={iconFor(b)} size={24} />
        <span className="grow">
          <b className="who">
            <Short name={b["new_name"]} />
          </b>
          <span className="mut">{[str(b["item_words"]), str(b["fault_words"])].filter((x) => x !== null).join(": ")}</span>
        </span>
        <Icon name="chevron-right" size={20} />
      </button>
    </li>
  ));
  const needs = lists?.needs.map((n) => {
    const id = String(n.job["id"]);
    const call = <Btn wide onClick={() => setOpen({ kind: "call", need: n })}>{t("counter.today.call")}</Btn>;
    return (
      <li key={id}>
        <div className="row">
          <b className="who grow">
            <bdi>{str(n.job["customer_short"])}</bdi>
          </b>
          <Tag no={String(n.job["number"])} />
        </div>
        <p>
          <Icon name={n.kind === "question" ? "message-square" : n.kind === "call" ? "phone-call" : "circle-x"} size={16} className="c-in" style={{ display: "inline-block" }} /> {n.kind === "question" ? wordsAsked(n.approval) : rich(n.kind === "call" ? "counter.today.callAsked" : "counter.today.allDeclined", { t: f.time(n.at) })}
        </p>
        {failed(`ready-${id}`)}
        {n.kind === "question" ? (
          <Btn wide onClick={() => setOpen({ kind: "answer", need: n })}>{t("counter.today.answer")}</Btn>
        ) : n.kind === "call" ? (
          call
        ) : (
          pair(call, <Btn wide busy={saving.busy && on === `ready-${id}`} onClick={() => act(`ready-${id}`, () => setReady(id))}>{t("counter.today.setReady")}</Btn>)
        )}
      </li>
    );
  });
  const drafts = (lists?.drafts ?? []).filter((d) => !(lists?.needs ?? []).some((n) => String(n.job["id"]) === String(d.job["id"]))).map(({ job }) => (
    <li key={`d${String(job["id"])}`}>
      <div className="row">
        <b className="who grow"><bdi>{str(job["customer_short"])}</bdi></b>
        <Tag no={String(job["number"])} />
      </div>
      <p><Icon name="file-text" size={16} className="c-in" style={{ display: "inline-block" }} /> {t("counter.today.draft")}</p>
      <Btn wide onClick={() => goStaff("estimate", String(job["id"]))}>{t("counter.today.toDraft")}</Btn>
    </li>
  ));
  const todo = needs === undefined ? undefined : [...needs, ...drafts];
  const readyAll = lists?.ready ?? [];
  const ready = (all ? readyAll : readyAll.slice(0, FEW)).map(({ job, toPay }) => {
    const at = str(job["ready_at"]);
    const days = at === null ? 0 : daysSince(f.dayOf(at), day);
    return (
      <li key={String(job["id"])}>
        <button type="button" className="c-row stackd" onClick={() => goStaff("handover", String(job["id"]))}>
          <span className="row">
            <b className="who grow">
              <bdi>{str(job["customer_short"])}</bdi>
            </b>
            <Tag no={String(job["number"])} />
          </span>
          <span className="mut">{str(job["public_title"])}</span>
          <span className="row wrap between">
            <span>{toPay > 0 ? rich("counter.today.toPay", { sum: <b><Money of={toPay} /></b> }) : t("counter.today.nothingToPay")}</span>
            {days > LONG ? <Chip tone="warn" icon="clock">{t("counter.today.daysHere", { n: days })}</Chip> : at === null ? null : <span className="sm sub">{rich("counter.today.since", { t: `${weekdayText(locale, f.dayOf(at))} ${f.time(at)}` })}</span>}
          </span>
        </button>
      </li>
    );
  });
  const slots = lists?.requests.map((r) => {
    const id = String(r["id"]);
    const slot = str(r["slot_at"]);
    const decline = <Btn wide onClick={() => setOpen({ kind: "decline", drop: r })}>{t("counter.today.decline")}</Btn>;
    return (
      <li key={id}>
        <div className="row">
          <b className="who grow">
            <Short name={r["new_name"]} />
          </b>
          {slot === null ? null : <b className="sm">{f.day(slot)}</b>}
        </div>
        <div className="mut">{[str(r["item_words"]), str(r["fault_words"])].filter((x) => x !== null).join(": ")}</div>
        {full.includes(id) && slot !== null ? (
          <>
            <Say tone="danger" icon="calendar-x" title={t("counter.today.dayFull", { d: f.day(slot) })}>
              {t("counter.today.offerDay")}
            </Say>
            {pair(<Btn wide onClick={() => setOpen({ kind: "move", drop: r })}>{t("counter.today.anotherDay")}</Btn>, decline)}
          </>
        ) : (
          <>
            {failed(`slot-${id}`)}
            {pair(<Btn wide busy={saving.busy && on === `slot-${id}`} onClick={() => act(`slot-${id}`, async () => void (await port.update("drop_offs", id, { state: "booked" })), id)}>{t("counter.today.confirm")}</Btn>, decline)}
          </>
        )}
      </li>
    );
  });

  const answered = lists?.answered ?? null;
  return (
    <Page
      scans
      className="c-today"
      title={t("counter.today.title")}
      sub={
        <>
          <span className="c-h1">{longDay(locale, day)}</span> <Mono>{time}</Mono>
        </>
      }
      actions={hours.status !== "ready" || early ? undefined : <span className="mut c-hours">{open_ !== null && time < open_.closes ? rich("counter.today.openUntil", { t: open_.closes }) : t("counter.today.closed")}</span>}
    >
      {read.status === "error" ? refusalOf(read.error) === null ? <Offline onRetry={read.reload} /> : <NotRead error={read.error} onRetry={read.reload} /> : null}
      <SignIns port={port} />
      <div className="c-start">
        <Btn kind="main" icon="plus" className="c-huge" onClick={() => goStaff("dropoff")}>{t("counter.today.newDropOff")}</Btn>
        <Btn className="c-huge second" onClick={() => goStaff("quick")}>{t("counter.today.quick")}</Btn>
        <ScanField big listen value={find} onChange={setFind} onEnter={scanned(port, t)} />
      </div>
      {early && lists !== null ? (
        <Say tone="n" icon="house" title={rich("counter.today.opensAt", { t: open_.opens })}>
          {t(lists.coming.length === 1 ? "counter.today.bookedOne" : "counter.today.bookedMany", { n: lists.coming.length })}
        </Say>
      ) : answered !== null ? (
        <button type="button" className="say info c-strip" onClick={() => goStaff("job", String(answered.job["id"]))}>
          <Icon name="bell" size={20} />
          <span className="grow">{rich(minutesSince(port, answered.at) === 1 ? "counter.today.answeredOne" : "counter.today.answered", { who: <b><bdi>{str(answered.job["customer_short"])}</bdi></b>, m: minutesSince(port, answered.at), n: answered.yes, all: answered.lines })}</span>
          <Tag no={String(answered.job["number"])} />
          <Icon name="chevron-right" size={20} />
        </button>
      ) : null}
      {!bare ? null : mayOpen(port.me(), "setup") ? (
        <Say tone="info" icon="settings" title={t("counter.today.bare")} act={<Btn kind="main" onClick={() => goStaff("setup")}>{t("counter.today.setUp")}</Btn>}>{t("counter.today.bareYou")}</Say>
      ) : (
        <Say tone="info" icon="settings" title={t("counter.today.bare")}>{t("counter.today.bareThey")}</Say>
      )}
      {lists === null || lists.calls.length === 0 ? null : (
        <section aria-labelledby="t-p" className="card c-list c-calls">
          <h2 id="t-p"><span className="n">{lists.calls.length}</span> {t("counter.call.title")}</h2>
          <p className="mut">{t("counter.call.sub")}</p>
          <ul>
            {lists.calls.map((c) => (
              <CallRow key={c.key} call={c} failed={failed(`call-${c.key}`)} busy={saving.busy && on === `call-${c.key}`} onCalled={() => act(`call-${c.key}`, () => called(port, c))} />
            ))}
          </ul>
        </section>
      )}
      <div className="c-four" aria-busy={lists === null ? true : undefined}>
        <List id="t-c" title={t("counter.today.coming")} n={coming?.length ?? null} rows={coming ?? []} empty={t("counter.today.noneComing")} />
        <List id="t-n" title={t("counter.today.needs")} n={todo?.length ?? null} rows={todo ?? []} empty={t("counter.today.noneNeeds")} />
        <List id="t-r" title={t("counter.today.ready")} n={lists === null ? null : readyAll.length} rows={ready} empty={t("counter.today.noneReady")} foot={readyAll.length > FEW && !all ? <div className="c-foot"><Btn wide onClick={() => setAll(true)}>{t("counter.today.showAll", { n: readyAll.length })}</Btn></div> : undefined} />
        <List id="t-s" title={t("counter.today.slots")} n={slots?.length ?? null} rows={slots ?? []} empty={t("counter.today.noneSlots")} />
      </div>
      {open?.kind === "answer" ? <AnswerSheet port={port} need={open.need} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "call" ? <CallSheet port={port} need={open.need} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "decline" ? <DeclineSheet port={port} drop={open.drop} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "move" ? <MoveSheet port={port} drop={open.drop} onClose={() => setOpen(null)} /> : null}
    </Page>
  );
}

/** Somebody no message reached: what to say, the number, and one press when it is said. */
function CallRow({ call, failed, busy, onCalled }: { call: Call; failed: ReactNode; busy: boolean; onCalled: () => void }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const { job, drop, phone, says } = call;
  const slot = str(drop?.["slot_at"]);
  const day = str(job?.["promised_at"]);
  return (
    <li>
      <span className="row wrap">
        <b className="who grow"><bdi>{call.name}</bdi></b>
        {job === null ? null : <button type="button" className="c-link" aria-label={t("counter.openJob")} onClick={() => goStaff("job", String(job["id"]))}><Tag no={String(job["number"])} /></button>}
      </span>
      <span className="c-tell">
        {says.map(({ what, words }) => (
          <span key={`${what}${words ?? ""}`}>
            {what === "slot" ? (slot === null ? null : rich("counter.call.slot", { d: <b>{f.when(slot)}</b> })) : what === "day" ? (day === null ? t("counter.call.noDay") : rich("counter.call.day", { d: <b>{f.when(day)}</b> })) : what === "words" ? <>{t("counter.call.words")} <bdi>“{words}”</bdi></> : t(`counter.call.${what}`)}
          </span>
        ))}
        {failed}
      </span>
      <span className="c-ring">
        {phone === null ? <span className="c-warn">{t("counter.today.noPhone")}</span> : <a className="btn" href={`tel:${phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={20} /><Mono>{phone}</Mono></a>}
        {job !== null && says.some((s) => s.what === "answer") ? <Btn onClick={() => goStaff("answer", String(job["id"]))}>{t("counter.today.noteAnswer")}</Btn> : null}
        <Btn icon="check" busy={busy} onClick={onCalled}>{t("counter.call.done")}</Btn>
      </span>
    </li>
  );
}

interface SheetProps {
  port: StaffPort;
  onClose: () => void;
}
function AnswerSheet({ port, need, onClose }: SheetProps & { need: Need }) {
  const { t } = useI18n();
  const [body, setBody] = useState("");
  const saving = useSaving();
  const send = () =>
    void saving.run(async () => {
      await port.save("job_notes", { job_id: need.job["id"], body: body.trim(), to_customer: true, ...answersTo(need.approval) });
      tell(t("counter.today.answerSent"));
      changed();
      onClose();
    });
  return (
    <Sheet title={t("counter.today.answerTitle", { who: str(need.job["customer_short"]) ?? "" })} onClose={onClose} foot={<Btn kind="main" size="big" icon="send" busy={saving.busy} disabled={body.trim() === ""} onClick={send}>{t("counter.today.send")}</Btn>}>
      <div className="row">
        <Tag no={String(need.job["number"])} />
        <span>{str(need.job["public_title"])}</span>
      </div>
      <blockquote className="c-quote">{wordsAsked(need.approval)}</blockquote>
      <TextArea label={t("counter.today.yourAnswer")} value={body} onChange={(e) => setBody(e.target.value)} autoFocus />
      <Failed saving={saving} />
    </Sheet>
  );
}
function CallSheet({ port, need, onClose }: SheetProps & { need: Need }) {
  const { t } = useI18n();
  const id = str(need.job["person_id"]);
  const person = useAsync(async () => (id === null ? null : port.row("people", id)), [port, id]);
  const phone = person.status === "ready" ? str(person.value?.["phone"]) : null;
  const saving = useSaving();
  const met = () =>
    void saving.run(async () => {
      await noteCalled(port, need.approval, t("counter.today.talkedNote"));
      changed();
      onClose();
    });
  return (
    <Sheet title={person.status === "ready" ? (str(person.value?.["name"]) ?? String(need.job["customer_short"])) : String(need.job["customer_short"])} onClose={onClose}>
      <div className="row">
        <Tag no={String(need.job["number"])} />
        <span>{str(need.job["public_title"])}</span>
      </div>
      {person.status === "error" ? <NotRead error={person.error} onRetry={person.reload} /> : phone === null ? (person.status === "ready" ? <p>{t("counter.today.noPhone")}</p> : null) : (
        <a className="c-phone" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
          <Icon name="phone" size={26} />
          <Mono>{phone}</Mono>
        </a>
      )}
      <div className="c-pair">
        {(num(need.job["open_estimates"]) ?? 0) > 0 ? <Btn wide size="glove" onClick={() => goStaff("answer", String(need.job["id"]))}>{t("counter.today.noteAnswer")}</Btn> : null}
        <Btn wide size="glove" onClick={() => goStaff("job", String(need.job["id"]))}>{t("counter.openJob")}</Btn>
        {need.kind === "call" ? <Btn wide size="glove" icon="check" busy={saving.busy} onClick={met}>{t("counter.today.talked")}</Btn> : null}
      </div>
      <Failed saving={saving} />
    </Sheet>
  );
}
function DeclineSheet({ port, drop, onClose }: SheetProps & { drop: Row }) {
  const { t } = useI18n();
  const [reason, setReason] = useState("");
  const saving = useSaving();
  const send = () =>
    void saving.run(async () => {
      await port.update("drop_offs", String(drop["id"]), { state: "declined", reason: reason.trim() });
      changed();
      onClose();
    });
  return (
    <Sheet title={t("counter.today.declineTitle", { who: str(drop["new_name"]) ?? "" })} onClose={onClose} foot={<Btn kind="main" size="big" busy={saving.busy} disabled={reason.trim() === ""} onClick={send}>{t("counter.today.decline")}</Btn>}>
      <TextArea label={t("counter.today.reason")} hint={t("counter.today.reasonHint")} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      <div className="row wrap">
        {(["counter.today.reasonFull", "counter.today.reasonKind"] as const).map((key) => (
          <Btn key={key} onClick={() => setReason(t(key))}>{t(key)}</Btn>
        ))}
      </div>
      <Failed saving={saving} />
    </Sheet>
  );
}
function MoveSheet({ port, drop, onClose }: SheetProps & { drop: Row }) {
  const { t } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const saving = useSaving();
  const [busy, setBusy] = useState("");
  const days = useAsync(async () => {
    const [hours, booked] = await Promise.all([readHours(port), port.rows("drop_offs", { where: [{ column: "state", op: "eq", value: "booked" }, { column: "slot_at", op: "gte", value: new Date(port.now()).toISOString() }] })]);
    const slots = num(shop["slots_a_day"]) ?? 4;
    const first = dayNow(port);
    return Array.from({ length: 21 }, (_, i) => addDays(first, i + 1)).flatMap((day) => {
      const open = openOn(hours, day);
      const taken = booked.filter((b) => f.dayOf(String(b["slot_at"])) === day).length;
      return open === null || taken >= slots ? [] : [{ day, at: instantIn(day, open.opens, port.zone()), left: slots - taken }];
    }).slice(0, 6);
  }, [port]);
  const pick = (at: string) => {
    setBusy(at);
    void saving.run(async () => {
      await port.update("drop_offs", String(drop["id"]), { slot_at: at, state: "booked" });
      changed();
      onClose();
    });
  };
  return (
    <Sheet title={t("counter.today.moveTitle", { who: str(drop["new_name"]) ?? "" })} onClose={onClose}>
      <p className="mut">{t("counter.today.moveHint")}</p>
      <div className="choices" style={{ "--cols": 2 } as Record<string, number>}>
        {days.status === "ready" ? days.value.map((d) => (
          <Btn key={d.day} size="big" busy={saving.busy && busy === d.at} disabled={saving.busy} onClick={() => pick(d.at)}>
            {f.day(d.day)}
            <span className="c-under">{t(d.left === 1 ? "counter.today.slotLeft" : "counter.today.slotsLeft", { n: d.left })}</span>
          </Btn>
        )) : null}
      </div>
      {days.status === "error" ? <NotRead error={days.error} onRetry={days.reload} /> : null}
      <Failed saving={saving} />
    </Sheet>
  );
}
