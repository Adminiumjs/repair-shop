/**
 * The board: every open job in the column of its state, for a wall, a desk and a tablet at the bench. A card is moved by
 * holding it over a column, which says whether it takes it, or by its "Move to" button in two presses.
 */
import { Fragment, useEffect, useRef, useState, type PointerEvent as Pressed, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { hrefOf } from "../../app/address.ts";
import { JOB_STATE, Tag } from "../../components/job.tsx";
import { NotRead, wordsFor } from "../../components/States.tsx";
import { Btn, classes, Go, Icon, IconBtn, initialsOf, Say, Segments, type IconName, type Tone } from "../../components/ui.tsx";
import { idOf, num, str, wordsIn } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { makeReady, moveJob, readBoard, STEPS, waysOf, type BoardCard, type Mark, type Outcome, type Step, type Telling, type Way } from "../../staff/ports/workshop.ts";
import { changed, goStaff, tell } from "../../staff/state.ts";
import { useSending } from "./kept.ts";
import { customerOf, firstName, KeptBar, MoveSheet, OutcomeSheet, Promised, Since, titleOf, useDayWord, Who, whyWords } from "./parts.tsx";
import { useAct, useAgain, useNow, useRead } from "./use.ts";

const MARK: Record<Mark["kind"], { tone: Tone; icon: IconName }> = { late: { tone: "danger", icon: "clock-alert" }, answer: { tone: "info", icon: "message-square" }, extra: { tone: "info", icon: "circle-plus" }, part: { tone: "n", icon: "package" }, comeback: { tone: "warn", icon: "rotate-ccw" } };
/** A column longer than this shows its first six, and how many more there are. */
const FEW = 6;
/** Ready for longer than this, the days here say more than the date. */
const LONG_HERE = 30;
const HOLD = 260;
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

interface Drag {
  card: BoardCard;
  x: number;
  y: number;
  dx: number;
  dy: number;
  width: number;
  over: Step | null;
}
interface Told {
  id: string;
  what: ReactNode;
}

/** Follow a card with a finger or a mouse. A mouse lifts it by moving; a finger holds it first, so the page still scrolls. */
function useDrag(onDrop: (card: BoardCard, to: Step) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const now = useRef<Drag | null>(null);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  const end = useRef<(() => void) | null>(null);
  /** The press that ends a drag is no press on the card. */
  const moved = useRef(false);
  useEffect(() => () => end.current?.(), []);
  const down = (card: BoardCard, box: HTMLElement | null, e: Pressed) => {
    if (e.button !== 0 || box === null || (e.target as Element).closest("button") !== null) return;
    moved.current = false;
    const rect = box.getBoundingClientRect();
    const touch = e.pointerType !== "mouse";
    const start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    const cols = box.closest<HTMLElement>(".ws-cols");
    let frame = 0;
    const put = (d: Drag | null) => {
      now.current = d;
      setDrag(d);
    };
    const under = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-step]")?.dataset["step"] as Step | undefined) ?? null;
    const edge = () => {
      const d = now.current;
      if (d === null || cols === null) return;
      const by = d.x < 48 ? -10 : d.x > window.innerWidth - 48 ? 10 : 0;
      if (by !== 0) cols.scrollLeft += by;
      frame = requestAnimationFrame(edge);
    };
    const lift = (x: number, y: number) => {
      moved.current = true;
      put({ card, x, y, dx: start.x - rect.left, dy: start.y - rect.top, width: rect.width, over: null });
      frame = requestAnimationFrame(edge);
      if (touch) navigator.vibrate?.(12);
    };
    const timer = touch ? setTimeout(() => lift(start.x, start.y), HOLD) : null;
    const move = (p: PointerEvent) => {
      if (p.pointerId !== start.id) return;
      const far = Math.hypot(p.clientX - start.x, p.clientY - start.y);
      if (now.current === null) {
        if (touch) {
          if (far > 10) stop();
          return;
        }
        if (far < 6) return;
        lift(p.clientX, p.clientY);
      }
      put({ ...now.current!, x: p.clientX, y: p.clientY, over: under(p.clientX, p.clientY) });
    };
    const still = (t: Event) => {
      if (now.current !== null) t.preventDefault();
    };
    const up = (p: PointerEvent) => {
      if (p.pointerId !== start.id) return;
      const d = now.current;
      stop();
      if (d !== null && p.type === "pointerup" && d.over !== null && d.over !== card.step) drop.current(card, d.over);
    };
    const key = (k: KeyboardEvent) => {
      if (k.key === "Escape") stop();
    };
    const stop = () => {
      if (timer !== null) clearTimeout(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      document.removeEventListener("touchmove", still);
      document.removeEventListener("contextmenu", still);
      document.removeEventListener("keydown", key);
      end.current = null;
      put(null);
    };
    end.current?.();
    end.current = stop;
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
    document.addEventListener("touchmove", still, { passive: false });
    document.addEventListener("contextmenu", still);
    document.addEventListener("keydown", key);
  };
  return { drag, down, moved };
}

export default function Board({ port }: ScreenProps) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const { value, error, reload } = useRead(() => readBoard(port), [port]);
  const now = useNow(port, 30_000);
  const dayWord = useDayWord(now);
  const act = useAct();
  useAgain(reload);
  useSending(port);
  const [kind, setKind] = useState("all");
  const [person, setPerson] = useState("all");
  const [more, setMore] = useState<ReadonlySet<Step>>(new Set());
  const [moving, setMoving] = useState<string | null>(null);
  const [ending, setEnding] = useState<string | null>(null);
  const [notMoved, setNotMoved] = useState<Told | null>(null);
  const [byItself, setByItself] = useState<Told | null>(null);
  const [sheetSays, setSheetSays] = useState<ReactNode>(null);

  const role = port.me().role;
  const undo = role === "owner" || role === "manager" || role === "counter";
  const cards = value?.cards ?? [];
  const waysFor = (card: BoardCard) => waysOf(card.row, undo);

  // A job that went on without anybody's hand: its last part came, or its answer.
  const before = useRef<Map<string, Step> | null>(null);
  const mine = useRef(new Set<string>());
  useEffect(() => {
    if (value === null) return;
    const had = before.current;
    before.current = new Map(value.cards.map((c) => [c.id, c.step]));
    const gone = had === null ? undefined : value.cards.find((c) => had.has(c.id) && had.get(c.id) !== c.step && !mine.current.has(c.id));
    mine.current.clear();
    if (gone === undefined) return;
    const why = had!.get(gone.id) === "waiting_parts" && gone.step === "to_do" ? "workshop.movedPart" : had!.get(gone.id) === "waiting_approval" && gone.step === "to_do" ? "workshop.movedYes" : "workshop.moved";
    setByItself({ id: gone.id, what: rich(why, { no: gone.no, state: <>{t(`job.state.${gone.step}`)}</> }) });
  }, [value, rich, t]);

  const refuse = (card: BoardCard, way: Way) => {
    const said = way.why?.key === "missing" && way.why.n === 1 && card.part !== null ? (card.part.due === null ? rich("workshop.missingPart", { part: <b>{card.part.title}</b> }) : rich("workshop.missingPartDue", { part: <b>{card.part.title}</b>, day: <>{f.day(card.part.due)}</> })) : way.why === null ? null : `${whyWords(t, way.why)}.`;
    setNotMoved({ id: card.id, what: said });
  };
  const move = async (card: BoardCard, way: Way): Promise<void> => {
    setNotMoved(null);
    setByItself(null);
    setSheetSays(null);
    if (way.why !== null) return refuse(card, way);
    if (way.to === "ready") {
      setMoving(null);
      setEnding(card.id);
      return;
    }
    await act.run("move", async () => {
      mine.current.add(card.id);
      try {
        await moveJob(port, card.row, way.to);
        setMoving(null);
        tell(rich("workshop.moved", { no: card.no, state: <>{t(`job.state.${way.to}`)}</> }));
      } catch (e) {
        mine.current.delete(card.id);
        const r = refusalOf(e);
        const said = r === null ? t("workshop.noConnection") : wordsFor(t, r);
        setNotMoved({ id: card.id, what: said });
        setSheetSays(<Say tone="danger" icon="circle-x" title={t("workshop.notMoved")}>{said}</Say>);
      }
      changed();
    });
  };
  const end = (card: BoardCard, outcome: Outcome, told: Telling[]) =>
    act.run(outcome, async () => {
      mine.current.add(card.id);
      try {
        await makeReady(port, card.id, outcome, told);
        setEnding(null);
        tell(rich("workshop.moved", { no: card.no, state: <>{t("job.state.ready")}</> }));
      } finally {
        changed();
      }
    });
  const { drag, down, moved } = useDrag((card, to) => {
    const way = waysFor(card).find((w) => w.to === to);
    if (way !== undefined) void move(card, way);
  });
  const ways = drag === null ? null : new Map(waysFor(drag.card).map((w) => [w.to, w.why]));

  // A narrow screen opens where the bench works, not at what has just come in.
  const cols = useRef<HTMLDivElement>(null);
  const ready = value !== null;
  useEffect(() => {
    const el = cols.current;
    if (!ready || el === null || el.scrollWidth <= el.clientWidth) return;
    const first = el.querySelector<HTMLElement>('[data-step="to_do"]');
    const by = window.innerWidth < 900 && first !== null ? first.getBoundingClientRect().left - el.getBoundingClientRect().left - 14 : el.scrollWidth;
    el.scrollLeft += document.dir === "rtl" || getComputedStyle(el).direction === "rtl" ? -Math.abs(by) : by;
  }, [ready]);

  const kinds = [...(value?.kinds.values() ?? [])].filter((k) => cards.some((c) => idOf(c.row["kind_id"]) === idOf(k["id"])));
  const team = [...(value?.team.values() ?? [])].filter((p) => cards.some((c) => idOf(c.row["technician_id"]) === idOf(p["id"])));
  const shown = cards.filter((c) => (kind === "all" || idOf(c.row["kind_id"]) === kind) && (person === "all" || idOf(c.row["technician_id"]) === person));
  const cardAt = (id: string | null) => (id === null ? null : (cards.find((c) => c.id === id) ?? null));
  const [toMove, toEnd] = [cardAt(moving), cardAt(ending)];

  const face = (card: BoardCard): ReactNode => {
    const days = card.step === "ready" && card.since !== null ? daysBetween(f.dayOf(card.since), f.dayOf(new Date(now).toISOString())) : 0;
    const mark = card.mark;
    return (
      <>
        <span className="hd h3" style={{ display: "block", marginBottom: 4 }}>{titleOf(card.row)}</span>
        <span className="ws-line">
          <span>
            {customerOf(card.row)}
            <br />
            {days > LONG_HERE ? t("workshop.daysHere", { n: days }) : card.since !== null ? rich("workshop.since", { when: <Since at={card.since} now={now} /> }) : <Promised at={card.row["promised_at"]} now={now} time={false} />}
          </span>
          <Who person={value?.team.get(String(card.row["technician_id"]))} />
        </span>
        {mark !== null ? <span className="vh">. {markWords(mark)}</span> : null}
      </>
    );
  };
  const markWords = (mark: Mark): string =>
    mark.kind === "late" ? t("workshop.mark.late", { day: dayWord(mark.day) }) : mark.kind === "part" ? (mark.day === null ? t("workshop.mark.partMissing") : t("workshop.mark.part", { day: dayWord(mark.day) })) : t(`workshop.mark.${mark.kind}`);
  const strip = (mark: Mark | null) =>
    mark === null ? null : (
      <span className={`ws-mark t-${MARK[mark.kind].tone}`} aria-hidden="true">
        <Icon name={MARK[mark.kind].icon} size={16} />
        {markWords(mark)}
      </span>
    );
  const draw = (card: BoardCard) => (
    <Fragment key={card.id}>
      <article
        className={classes("card hang ws-card", drag?.card.id === card.id && "lifted", (notMoved?.id === card.id || byItself?.id === card.id) && "marked")}
        data-job={card.no}
        onPointerDown={(e) => down(card, e.currentTarget, e)}
        onClickCapture={(e) => {
          if (!moved.current) return;
          moved.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="ws-top">
          <Tag no={card.no} />
          <IconBtn icon="arrow-right-left" quiet size={18} label={t("workshop.moveJob", { no: card.no })} onClick={() => { setSheetSays(null); setMoving(card.id); }} />
        </div>
        <Go className="ws-in" href={hrefOf("job", card.id)} draggable={false} onGo={() => goStaff("job", card.id)}>
          {face(card)}
        </Go>
        {strip(card.mark)}
      </article>
      {notMoved?.id === card.id ? (
        <Say tone="danger" icon="circle-x" title={t("workshop.notMoved")}>
          {notMoved.what}
        </Say>
      ) : null}
    </Fragment>
  );

  if (value === null && error !== null) return <Page title={t("workshop.board.title")} className="ws-board"><NotRead error={error} onRetry={reload} /></Page>;
  const wide = <>{value === null ? "–" : shown.length} {t(shown.length === 1 && value !== null ? "workshop.openJob" : "workshop.openJobs")}</>;
  return (
    <Page
      className="ws-board"
      title={<><span className="ws-wide">{wide}</span><span className="ws-slim">{t("workshop.board.title")}</span></>}
      actions={
        <div className="ws-filters">
          {kinds.length > 1 ? (
            <span>
              {t("workshop.bench")}
              <Segments label={t("workshop.bench")} value={kind} onPick={setKind} list={[{ value: "all", label: t("workshop.all") }, ...kinds.map((k) => ({ value: String(k["id"]), label: wordsIn(k["plural"], locale) }))]} />
            </span>
          ) : null}
          {team.length > 0 ? (
            <span>
              {t("workshop.person")}
              <Segments
                label={t("workshop.person")}
                value={person}
                onPick={setPerson}
                list={[{ value: "all", label: t("workshop.everyone") }, ...team.map((p) => ({ value: String(p["id"]), label: <><span className="ws-first">{firstName(p)}</span><span className="ws-ini" aria-hidden="true">{initialsOf(str(p["name"]) ?? "")}</span></> }))]}
              />
            </span>
          ) : null}
        </div>
      }
    >
      <KeptBar port={port} />
      {byItself !== null ? <Say tone="pos" icon="package-check" act={<IconBtn icon="x" quiet label={t("common.close")} onClick={() => setByItself(null)} />}>{byItself.what}</Say> : null}
      <div className="ws-cols" ref={cols} aria-busy={value === null}>
        {STEPS.map((step) => {
          const list = shown.filter((c) => c.step === step);
          const all = more.has(step) || drag !== null || list.length <= FEW;
          const home = drag?.card.step === step;
          const why = ways?.get(step) ?? null;
          const takes = drag !== null && !home && why === null;
          return (
            <section key={step} className={classes("ws-col", takes && "takes", drag !== null && !takes && "shut", drag?.over === step && "over")} data-step={step} aria-label={t(`job.state.${step}`)}>
              <h2>
                <b>{value === null ? "–" : list.length}</b> {t(`job.state.${step}`)}
              </h2>
              {drag === null ? null : home ? (
                <div className="ws-home" />
              ) : (
                <div className="ws-says">
                  <Icon name={takes ? JOB_STATE[step].icon : "ban"} size={26} />
                  {takes ? t(step === "in_work" ? "workshop.dropStart" : "workshop.dropHere") : whyWords(t, why!)}
                </div>
              )}
              {value === null ? (
                [0, 1, 2].map((i) => (
                  <div key={i} className="card pad" style={{ display: "grid", gap: 10 }}>
                    <span className="sk" style={{ width: 78, height: 24 }} />
                    <span className="sk" style={{ height: 16 }} />
                    <span className="sk" style={{ width: "60%", height: 14 }} />
                  </div>
                ))
              ) : list.length === 0 && drag === null ? (
                <p className="mut" style={{ padding: "0 4px" }}>{t(step === "waiting_parts" ? "workshop.noParts" : "workshop.nothing")}</p>
              ) : (
                (all ? list : list.slice(0, FEW)).map(draw)
              )}
              {!all ? <Btn icon="chevron-down" onClick={() => setMore(new Set([...more, step]))}>{t("workshop.more", { n: list.length - FEW })}</Btn> : null}
            </section>
          );
        })}
      </div>
      {drag !== null ? (
        <div className="card hang ws-card ws-ghost" aria-hidden="true" style={{ width: drag.width, transform: `translate(${String(drag.x - drag.dx)}px, ${String(drag.y - drag.dy)}px)` }}>
          <div className="ws-top"><Tag no={drag.card.no} /></div>
          <div className="ws-in">{face(drag.card)}</div>
          {strip(drag.card.mark)}
        </div>
      ) : null}
      {toMove !== null ? <MoveSheet job={toMove.row} ways={waysFor(toMove)} busy={act.busy !== null} error={sheetSays} onMove={(way) => void move(toMove, way)} onClose={() => setMoving(null)} /> : null}
      {toEnd !== null ? <OutcomeSheet port={port} job={toEnd.row} busy={act.busy} error={act.error} warn={(num(toEnd.row["open_checks"]) ?? 0) > 0 ? <Say tone="warn" icon="clipboard-check">{whyWords(t, { key: "checks", n: num(toEnd.row["open_checks"])! })}</Say> : null} onPick={(o, told) => void end(toEnd, o, told)} onClose={() => { act.clear(); setEnding(null); }} /> : null}
    </Page>
  );
}
