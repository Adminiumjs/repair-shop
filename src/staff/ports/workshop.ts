/**
 * What the bench reads and does, over the staff port: the board and its moves, the clock, checks and findings, photos, and
 * the way to an unlock code.
 *
 * Adminium keeps every rule here a second time and has the last word. A screen asks first so that it can say why not
 * before somebody has walked back to the bench.
 */
import type { JobState } from "../../components/job.tsx";
import { byId, dueOf, groupBy, idOf, num, str, yes, type Row } from "../../data/rows.ts";
import { addDays, dayIn, instantIn } from "../../i18n/format.ts";
import { SAMPLE } from "../../surface.ts";
import { refusalOf, type StaffPort } from "../port.ts";

export type { StaffPort } from "../port.ts";

/** The columns of the board, in the order a job walks them. */
export const STEPS = ["received", "checking", "waiting_approval", "waiting_parts", "to_do", "in_work", "ready"] as const satisfies readonly JobState[];
export type Step = (typeof STEPS)[number];
export const stateOf = (job: Row): JobState => job["state"] as JobState;
const n0 = (v: unknown): number => num(v) ?? 0;

// ── moments and time worked ──
/** Whole minutes of one stretch. It runs between instants, so midnight and a change of clocks count for what they were. */
export function minutesOf(time: Row, now: number): number {
  const from = Date.parse(String(time["started_at"]));
  const to = str(time["stopped_at"]) === null ? now : Date.parse(String(time["stopped_at"]));
  return Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, Math.floor((to - from) / 60_000)) : 0;
}
/** Everybody's time on a job together: two people for half an hour are an hour of work. */
export const workedMinutes = (times: readonly Row[], now: number): number => times.reduce((sum, t) => sum + (str(t["stopped_at"]) === null ? minutesOf(t, now) : (num(t["minutes"]) ?? minutesOf(t, now))), 0);
export const runs = (time: Row): boolean => str(time["stopped_at"]) === null;

const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/** When the shop closed on a day, or null on a day it was not open. */
export function closingOn(hours: readonly Row[], day: string, zone: string): string | null {
  const row = hours.find((h) => h["weekday"] === WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()]);
  const closes = str(row?.["closes"]);
  return row === undefined || !yes(row["open"]) || closes === null ? null : instantIn(day, closes, zone);
}
/** Past this, a clock of an earlier day was forgotten, and nobody is still at it. */
const LONG = 4 * 60;
export const forgotten = (time: Row, now: number, zone: string): boolean => runs(time) && dayIn(String(time["started_at"]), zone) < dayIn(new Date(now).toISOString(), zone) && minutesOf(time, now) >= LONG;
/** The end a forgotten clock most likely had: that day's closing, when it was started before it. */
export function likelyEnd(time: Row, hours: readonly Row[], zone: string): string | null {
  const started = String(time["started_at"]);
  const closed = closingOn(hours, dayIn(started, zone), zone);
  return closed !== null && Date.parse(closed) > Date.parse(started) ? closed : null;
}
/** A typed end, on the day the clock was started or the one after when it is earlier than the start; null when it lies ahead. */
export function endAt(time: Row, clock: string, now: number, zone: string): string | null {
  if (!/^\d{1,2}:\d{2}$/.test(clock)) return null;
  const day = dayIn(String(time["started_at"]), zone);
  const wall = clock.padStart(5, "0");
  const started = Date.parse(String(time["started_at"]));
  const same = instantIn(day, wall, zone);
  const end = Date.parse(same) > started ? same : instantIn(addDays(day, 1), wall, zone);
  return Date.parse(end) > started && Date.parse(end) <= now ? end : null;
}
/** Time is measured in this shop, and on this kind of item. */
export const measures = (shop: Row, kind: Row | undefined): boolean => yes(shop["clock_on"] ?? true) && yes(kind?.["clock_on"] ?? true);

// ── moves ──
/** Why a job does not go to a column: a word of ours, and how many it is about. */
export interface Why {
  key: "back" | "checked" | "noStep" | "noEstimate" | "noWork" | "noneMissing" | "missing" | "checks" | "first" | "isReady";
  n?: number;
}
export interface Way {
  to: Step;
  /** Null when the job may go there. */
  why: Why | null;
}
const NEXT: Record<Step, readonly Step[]> = {
  received: ["checking", "to_do", "waiting_approval", "waiting_parts", "ready"],
  checking: ["to_do", "waiting_approval", "waiting_parts", "ready"],
  waiting_approval: ["to_do", "checking", "waiting_parts", "ready"],
  waiting_parts: ["to_do", "in_work", "waiting_approval", "ready"],
  to_do: ["waiting_parts", "in_work", "waiting_approval", "ready"],
  in_work: ["to_do", "waiting_parts", "waiting_approval", "ready"],
  ready: ["in_work"],
};
const HAS: Partial<Record<Step, string>> = { checking: "has_check_step", waiting_approval: "has_approval_step", waiting_parts: "has_parts_step" };
/** Where a job may go from where it is, and what keeps it from the rest. `undo`: this person may take Ready back. */
export function waysOf(job: Row, undo: boolean): Way[] {
  const from = stateOf(job) as Step;
  const missing = n0(job["parts_missing"]);
  const why = (to: Step): Why | null => {
    if (from === "ready") return to === "in_work" && undo ? null : { key: "isReady" };
    if (to === "received") return { key: "back" };
    if (HAS[to] !== undefined && !yes(job[HAS[to]] ?? true)) return { key: "noStep" };
    if (to === "checking") return NEXT[from].includes(to) ? null : { key: "checked" };
    if (to === "waiting_approval") return n0(job["open_estimates"]) >= 1 ? null : { key: "noEstimate" };
    if (to === "waiting_parts") return missing >= 1 ? null : { key: "noneMissing" };
    if (to === "ready") return missing >= 1 ? { key: "missing", n: missing } : n0(job["open_checks"]) >= 1 ? { key: "checks", n: n0(job["open_checks"]) } : null;
    if (to === "to_do" && from === "waiting_parts") return missing >= 1 ? { key: "missing", n: missing } : null;
    if (NEXT[from].includes(to)) return to === "to_do" && from !== "in_work" && n0(job["live_lines"]) < 1 ? { key: "noWork" } : null;
    return n0(job["live_lines"]) < 1 ? { key: "noWork" } : { key: "first" };
  };
  return STEPS.filter((to) => to !== from).map((to) => ({ to, why: why(to) }));
}

// ── the board ──
export type Mark = { kind: "late"; day: string } | { kind: "answer" } | { kind: "extra" } | { kind: "part"; day: string | null } | { kind: "comeback" };
export interface BoardCard {
  id: string;
  no: string;
  step: Step;
  row: Row;
  mark: Mark | null;
  /** Since when it stands there, on a card that waits or is ready. */
  since: string | null;
  /** The first part it waits for. */
  part: { title: string; due: string | null } | null;
}
export interface BoardRead {
  cards: BoardCard[];
  kinds: Map<string, Row>;
  team: Map<string, Row>;
}
const SINCE: Partial<Record<Step, string>> = { waiting_approval: "asked_at", waiting_parts: "parts_waited_at", ready: "ready_at" };
const RANK: Record<Mark["kind"], number> = { late: 0, answer: 1, extra: 2, part: 3, comeback: 3 };
export const isLate = (job: Row, now: number): boolean => stateOf(job) !== "ready" && !yes(job["ended"]) && str(job["promised_at"]) !== null && Date.parse(String(job["promised_at"])) < now;

/** The one thing worth a strip on the card. The first that is true wins: a late job says that it is late, and no more. */
export function markOf(job: Row, part: BoardCard["part"], now: number, zone: string): Mark | null {
  if (isLate(job, now)) return { kind: "late", day: dayIn(String(job["promised_at"]), zone) };
  const step = stateOf(job);
  if (step === "waiting_approval" && n0(job["answers_count"]) >= 1 && n0(job["open_estimates"]) < 1) return { kind: "answer" };
  if ((step === "to_do" || step === "in_work") && n0(job["open_estimates"]) >= 1) return { kind: "extra" };
  if (step === "waiting_parts" && n0(job["parts_missing"]) >= 1) return { kind: "part", day: part?.due ?? null };
  if (idOf(job["comeback_of"]) !== null && step !== "ready") return { kind: "comeback" };
  return null;
}
const OPEN_JOBS = { where: [{ column: "state", op: "in" as const, value: [...STEPS] }] };
const partOf = (rows: readonly Row[] = []): BoardCard["part"] => {
  const [first] = [...rows].sort((a, b) => (dueOf(a) ?? "9").localeCompare(dueOf(b) ?? "9"));
  return first === undefined ? null : { title: str(first["title"]) ?? "", due: dueOf(first) };
};
export async function readBoard(port: StaffPort): Promise<BoardRead> {
  const [jobs, kinds, team, missing] = await Promise.all([port.rows("jobs", OPEN_JOBS), port.rows("kinds"), port.rows("staff"), port.rows("job_parts", { where: [{ column: "missing", op: "eq", value: 1 }] })]);
  const parts = groupBy(missing, "job_id");
  const now = port.now();
  const cards = jobs.map((row): BoardCard => {
    const step = stateOf(row) as Step;
    const part = partOf(parts.get(String(row["id"])));
    return { id: String(row["id"]), no: str(row["number"]) ?? "", step, row, part, mark: markOf(row, part, now, port.zone()), since: SINCE[step] === undefined ? null : str(row[SINCE[step]]) };
  });
  const when = (c: BoardCard) => c.since ?? str(c.row["promised_at"]) ?? "9";
  const rank = (c: BoardCard) => (c.mark === null ? 3 : RANK[c.mark.kind]);
  cards.sort((a, b) => rank(a) - rank(b) || when(a).localeCompare(when(b)) || a.no.localeCompare(b.no));
  return { cards, kinds: byId(kinds), team: byId(team) };
}

// ── the clock ──
/** The press on its way: the same one again, before it has answered, is that press and not a second. */
const underWay = new WeakMap<StaffPort, Map<string, Promise<unknown>>>();
function once<T>(port: StaffPort, press: string, run: () => Promise<T>): Promise<T> {
  const presses = underWay.get(port) ?? new Map<string, Promise<unknown>>();
  underWay.set(port, presses);
  const same = presses.get(press) as Promise<T> | undefined;
  if (same !== undefined) return same;
  const made = run().finally(() => presses.delete(press));
  presses.set(press, made);
  return made;
}
export interface Clock {
  row: Row;
  job: Row | null;
}
/** The clock this person has running, or null: there is one a person. */
export async function myClock(port: StaffPort): Promise<Row | null> {
  const me = port.me().id;
  if (me === null) return null;
  return (await port.rows("times", { where: [{ column: "user_id", op: "eq", value: me }, { column: "stopped_at", op: "is_null" }], limit: 1 }))[0] ?? null;
}
const isoNow = (port: StaffPort): string => new Date(port.now()).toISOString();
/** Stop a clock. One somebody stopped already keeps the time it was stopped at. */
export async function stopClock(port: StaffPort, id: string, at: string = isoNow(port)): Promise<void> {
  const row = await port.row("times", id);
  if (row === null || !runs(row)) return;
  await port.update("times", id, { stopped_at: Date.parse(at) < Date.parse(String(row["started_at"])) ? row["started_at"] : at });
}
/**
 * Start on a job: it moves to In work (or to Checking, when it has just come in), whoever starts it becomes its technician when it has none, the clock they had
 * running elsewhere stops, and one starts here. Pressed twice it is started once.
 */
export const startWork = (port: StaffPort, jobId: string, how: { clock: boolean; staffId: string | null; at?: string }): Promise<void> => once(port, `start ${jobId}`, () => start(port, jobId, how));
async function start(port: StaffPort, jobId: string, { clock, staffId, at = isoNow(port) }: { clock: boolean; staffId: string | null; at?: string }): Promise<void> {
  const job = await port.row("jobs", jobId);
  if (job === null) return;
  const mine = idOf(job["technician_id"]) === null && staffId !== null ? { technician_id: staffId } : {};
  const step = stateOf(job);
  // What has just come in is looked at first, where its kind is.
  const to = step === "to_do" || step === "waiting_parts" ? "in_work" : step === "received" && yes(job["has_check_step"] ?? true) ? "checking" : null;
  if (to !== null) {
    try {
      await port.update("jobs", jobId, { state: to, ...mine });
    } catch (error) {
      // Somebody else started it a moment ago: the clock still starts beside theirs.
      const again = refusalOf(error)?.status === 409 ? await port.row("jobs", jobId) : null;
      if (again === null || stateOf(again) !== to) throw error;
    }
  } else if ("technician_id" in mine) await port.update("jobs", jobId, mine);
  if (!clock) return;
  const running = await myClock(port);
  if (running !== null && idOf(running["job_id"]) === jobId) return;
  if (running !== null) await stopClock(port, String(running["id"]), at);
  try {
    await port.save("times", { job_id: jobId, started_at: at });
  } catch (error) {
    if (refusalOf(error) === null) throw error;
    const now = await myClock(port);
    if (idOf(now?.["job_id"]) !== jobId) throw error;
  }
}
/** Take a job nobody has. Whose it is by now is read first: the name of whoever was quicker, or null when it is yours. */
export async function takeJob(port: StaffPort, jobId: string, staffId: string): Promise<string | null> {
  const job = await port.row("jobs", jobId);
  const has = idOf(job?.["technician_id"]);
  if (has !== null && has !== staffId) return str((await port.row("staff", has))?.["name"]) ?? "";
  if (has !== null) return null;
  try {
    await port.update("jobs", jobId, { technician_id: staffId }, undefined, { technician_id: null });
    return null;
  } catch (error) {
    if (refusalOf(error)?.code !== "ROW_CHANGED") throw error;
  }
  // Somebody was quicker by a moment.
  const now = idOf((await port.row("jobs", jobId))?.["technician_id"]);
  return now === null || now === staffId ? null : (str((await port.row("staff", now))?.["name"]) ?? "");
}
export const giveJob = (port: StaffPort, jobId: string, staffId: string | null): Promise<Row> => port.update("jobs", jobId, { technician_id: staffId });

export const OUTCOMES = ["repaired", "not_repairable", "returned_as_is", "declined"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export async function moveJob(port: StaffPort, job: Row, to: Step): Promise<Row> {
  const from = stateOf(job);
  return port.update("jobs", String(job["id"]), { state: to }, from === "ready" ? { state: from } : undefined);
}
/** Ready is held back; the same refusal Adminium gives. `customer_told`: something is not safe, and nobody has said so to the customer. */
class NotReady extends Error {
  readonly status = 409;
  readonly code = "STATE_MOVE_REFUSED";
  readonly details: { requires: string };
  constructor(requires: "may_be_ready" | "customer_told") {
    super(requires);
    this.details = { requires };
  }
}
/** The job is done: how it ended, then every clock still running on it stops. A repaired one waits for each of its checks, and nothing goes back unsafe untold. */
export const makeReady = (port: StaffPort, jobId: string, outcome: Outcome, told: readonly Telling[] = []): Promise<void> => once(port, `ready ${jobId}`, () => ready(port, jobId, outcome, told));
async function ready(port: StaffPort, jobId: string, outcome: Outcome, told: readonly Telling[]): Promise<void> {
  if (outcome === "repaired") {
    await writeChecks(port, jobId);
    const job = await port.row("jobs", jobId);
    // Asked before the press goes out: Adminium says no by the same two numbers.
    if (job !== null && (n0(job["open_checks"]) > 0 || n0(job["parts_missing"]) > 0)) throw new NotReady("may_be_ready");
  }
  const checks = await checksOfJob(port, jobId);
  const said = (c: Check) => told.find((x) => x.itemId === String(c.item["id"]) && x.words.trim() !== "");
  const open = untold(checks, outcome);
  if (open.some((c) => said(c) === undefined)) throw new NotReady("customer_told");
  // Only of a check that is still not OK.
  for (const c of open) await port.update("job_checks", String(c.row!["id"]), { told: true, note: said(c)!.words.trim() }, undefined, { result: "not_ok" });
  await port.update("jobs", jobId, { state: "ready", outcome });
  const running = await port.rows("times", { where: [{ column: "job_id", op: "eq", value: jobId }, { column: "stopped_at", op: "is_null" }] });
  for (const time of running) await stopClock(port, String(time["id"]));
}

// ── my jobs ──
export interface MineRead {
  me: Row | null;
  clock: Clock | null;
  /** On the bench now, where no time is measured. */
  now: Row | null;
  next: Row[];
  free: Row[];
  /** A job of mine that waited for a part until today. */
  back: { job: Row; part: string | null } | null;
  /** Everybody's clocks that run, by job. */
  running: Map<string, Row[]>;
  /** Minutes worked on the job in hand, by everybody. */
  times: Row[];
  kinds: Map<string, Row>;
  team: Row[];
  hours: Row[];
}
const byPromise = (a: Row, b: Row) => (str(a["promised_at"]) ?? "9").localeCompare(str(b["promised_at"]) ?? "9") || String(a["number"]).localeCompare(String(b["number"]));
/** A part that was waited for: here since later than it was noted. */
const cameLater = (part: Row): boolean => str(part["arrived_at"]) !== null && Date.parse(String(part["arrived_at"])) - Date.parse(String(part["created_at"])) > 60_000;
export async function readMine(port: StaffPort): Promise<MineRead> {
  const [jobs, kindRows, team, running, hours] = await Promise.all([port.rows("jobs", OPEN_JOBS), port.rows("kinds"), port.rows("staff"), port.rows("times", { where: [{ column: "stopped_at", op: "is_null" }] }), port.rows("opening_hours")]);
  const kinds = byId(kindRows);
  const user = port.me().id;
  const me = team.find((p) => idOf(p["user_id"]) === user) ?? null;
  const mine = jobs.filter((j) => me !== null && idOf(j["technician_id"]) === idOf(me["id"])).sort(byPromise);
  const row = running.find((t) => idOf(t["user_id"]) === user) ?? null;
  const onClock = row === null ? null : (jobs.find((j) => idOf(j["id"]) === idOf(row["job_id"])) ?? (await port.row("jobs", String(row["job_id"]))));
  const now = row === null ? (mine.find((j) => stateOf(j) === "in_work") ?? null) : null;
  const inHand = idOf((onClock ?? now)?.["id"]);
  const today = dayIn(isoNow(port), port.zone());
  const wokeToday = mine.filter((j) => stateOf(j) === "to_do" && idOf(j["id"]) !== inHand && str(j["parts_waited_at"]) !== null && str(j["to_do_at"]) !== null && String(j["to_do_at"]) > String(j["parts_waited_at"]) && dayIn(String(j["to_do_at"]), port.zone()) === today && n0(j["parts_missing"]) < 1);
  const job = wokeToday.sort((a, b) => String(b["to_do_at"]).localeCompare(String(a["to_do_at"])))[0];
  const arrived = job === undefined ? [] : (await port.rows("job_parts", { where: [{ column: "job_id", op: "eq", value: String(job["id"]) }] })).filter(cameLater).sort((a, b) => String(b["arrived_at"]).localeCompare(String(a["arrived_at"])));
  const bench = new Set(mine.map((j) => idOf(j["kind_id"])));
  const anybodys = jobs.filter((j) => idOf(j["technician_id"]) === null && ["received", "checking", "to_do"].includes(stateOf(j))).sort(byPromise);
  const theirs = anybodys.filter((j) => bench.has(idOf(j["kind_id"])));
  // Their own bench first; the others after it, so nothing that is free is hidden.
  const free = [...theirs, ...anybodys.filter((j) => !theirs.includes(j))];
  return {
    me,
    clock: row === null ? null : { row, job: onClock },
    now,
    next: mine.filter((j) => ["received", "to_do", "checking", "in_work"].includes(stateOf(j)) && idOf(j["id"]) !== inHand && j !== job),
    free,
    back: job === undefined ? null : { job, part: str(arrived[0]?.["title"]) },
    running: groupBy(running, "job_id"),
    times: inHand === null ? [] : await port.rows("times", { where: [{ column: "job_id", op: "eq", value: inHand }] }),
    kinds,
    team,
    hours,
  };
}

// ── checks ──
export type Result = "ok" | "not_ok" | "not_applicable";
export interface Check {
  /** The check as the shop wrote it, and its row on this job, when it has one. */
  item: Row;
  row: Row | null;
  when: "before" | "after";
  result: Result | null;
  safety: boolean;
}
const flagged = (r: Row) => yes(r["active"] ?? true);
const inOrder = (a: Row, b: Row) => n0(a["position"]) - n0(b["position"]) || n0(a["id"]) - n0(b["id"]);
/**
 * What a job is checked for: every check of its kind the shop uses today, and those it was already asked. One nobody has
 * looked at counts as open whether or not its row is written yet.
 */
export function checksOf(kindId: string | null, lists: readonly Row[], items: readonly Row[], rows: readonly Row[]): Check[] {
  const done = new Map(rows.map((r) => [idOf(r["checklist_item_id"]), r]));
  const listOf = byId(lists);
  const order = (list: Row) => (list["when"] === "before" ? 0 : 1);
  return items
    .flatMap((item) => {
      const list = listOf.get(String(item["checklist_id"]));
      const row = done.get(idOf(item["id"])) ?? null;
      if (list === undefined || (row === null && !(idOf(list["kind_id"]) === kindId && flagged(list) && flagged(item)))) return [];
      return [{ list, check: { item, row, when: (row?.["when"] ?? list["when"]) === "before" ? "before" : "after", result: (str(row?.["result"]) as Result | null) ?? null, safety: yes(item["safety"]) } satisfies Check }];
    })
    .sort((a, b) => order(a.list) - order(b.list) || n0(a.list["id"]) - n0(b.list["id"]) || inOrder(a.check.item, b.check.item))
    .map((x) => x.check);
}
export const openChecks = (checks: readonly Check[]): Check[] => checks.filter((c) => c.result === null);
/** A check nobody has to come back to. Before the work any answer is one; after it, what is not OK is not done. */
export const isDone = (check: Check): boolean => check.result !== null && (check.when === "before" || check.result !== "not_ok");
/**
 * What goes back not safe. After a repair it is what did not pass at the end; ended without one, nothing was mended, so what
 * was not OK on arrival counts too.
 */
export const unsafe = (checks: readonly Check[], outcome: Outcome): Check[] => checks.filter((c) => c.safety && c.result === "not_ok" && (outcome !== "repaired" || c.when === "after"));
/** What the customer was told about a check that is not OK: it stands on the check itself, with who said so and when, and the handover finds it there. */
export const toldOf = (check: Check): string | null => (check.result === "not_ok" && yes(check.row?.["told"]) ? (str(check.row?.["note"]) ?? "") : null);
/** Of these the customer does not know yet: no Ready without it. */
export const untold = (checks: readonly Check[], outcome: Outcome): Check[] => unsafe(checks, outcome).filter((c) => toldOf(c) === null);
/** The customer is told that something is not safe. */
export interface Telling {
  itemId: string;
  /** What was said, and to whom. */
  words: string;
}
/** The checks that are due now: those before the work until something is agreed, and all of them from then on. */
export function phaseOf(state: JobState, checks: readonly Check[]): { now: Check[]; later: Check[] } {
  const before = checks.filter((c) => c.when === "before");
  const early = ["received", "checking", "waiting_approval", "waiting_parts"].includes(state) && before.length > 0;
  return early ? { now: before, later: checks.filter((c) => c.when === "after") } : { now: [...checks], later: [] };
}
/** The same thing is looked at before and after: its row says which of the two it is. */
export const twice = (checks: readonly Check[], check: Check): boolean => checks.some((c) => c !== check && c.when !== check.when && c.item["key"] === check.item["key"]);
/** The check to do first when Ready waits: a safety one before any other. */
export const firstOpen = (checks: readonly Check[]): Check | null => openChecks(checks).find((c) => c.safety) ?? openChecks(checks)[0] ?? null;
async function readChecks(port: StaffPort, job: Row): Promise<Check[]> {
  const kind = idOf(job["kind_id"]);
  const [lists, items, rows] = await Promise.all([port.rows("checklists"), port.rows("checklist_items"), port.rows("job_checks", { where: [{ column: "job_id", op: "eq", value: String(job["id"]) }] })]);
  return checksOf(kind, lists, items, rows);
}
/** The checks of one job, without the rest of its card. */
export async function checksOfJob(port: StaffPort, jobId: string): Promise<Check[]> {
  const job = await port.row("jobs", jobId);
  return job === null ? [] : readChecks(port, job);
}
const taken = (error: unknown): boolean => {
  const r = refusalOf(error);
  return r !== null && (r.reason === "taken" || r.status === 409 || r.code === "UNIQUE_VIOLATION");
};
/** Every check of a job gets its row, so Adminium holds Ready back for one nobody has looked at. */
export async function writeChecks(port: StaffPort, jobId: string): Promise<void> {
  const job = await port.row("jobs", jobId);
  if (job === null) return;
  for (const open of (await readChecks(port, job)).filter((c) => c.row === null))
    await port.save("job_checks", { job_id: jobId, checklist_item_id: open.item["id"], when: open.when }).catch((error: unknown) => {
      if (!taken(error)) throw error;
    });
}
/** What came out of one check; null takes a press back. */
export const setCheck = (port: StaffPort, jobId: string, itemId: string, when: Check["when"], result: Result | null): Promise<void> => once(port, `check ${jobId} ${itemId} ${String(result)}`, () => check(port, jobId, itemId, when, result));
async function check(port: StaffPort, jobId: string, itemId: string, when: Check["when"], result: Result | null): Promise<void> {
  const find = async () => (await port.rows("job_checks", { where: [{ column: "job_id", op: "eq", value: jobId }, { column: "checklist_item_id", op: "eq", value: itemId }], limit: 1 }))[0];
  const row = await find();
  if (row === undefined) {
    if (result === null) return;
    try {
      await port.save("job_checks", { job_id: jobId, checklist_item_id: itemId, when, result });
      return;
    } catch (error) {
      if (!taken(error)) throw error;
    }
  }
  const now = row ?? (await find());
  if (now !== undefined && (str(now["result"]) ?? null) !== result)
    // What the customer was told was about the answer before.
    await port.update("job_checks", String(now["id"]), { result, told: false, note: null });
}

/** What was measured, on a check that asks for it. */
export const setValue = async (port: StaffPort, row: Row, value: string): Promise<void> => void (await port.update("job_checks", String(row["id"]), { value: value.trim() === "" ? null : value.trim() }));

// ── findings, notes, parts, photos ──
export type Urgency = "safety" | "soon" | "notice";
export interface Finding {
  body: string;
  urgency: Urgency;
}
/** A row saved with no key of its own, sent again after an answer that never came: the first one is found by its words. */
async function sentBefore(port: StaffPort, table: string, jobId: string, body: string, since: string): Promise<Row | null> {
  const rows = await port.rows(table, { where: [{ column: "job_id", op: "eq", value: jobId }], order: "id.desc", limit: 20 });
  return rows.find((r) => r["body"] === body && Date.parse(String(r["created_at"])) >= Date.parse(since) - 120_000) ?? null;
}
export async function addFinding(port: StaffPort, jobId: string, finding: Finding, again: string | null = null): Promise<Row> {
  return (again === null ? null : await sentBefore(port, "findings", jobId, finding.body, again)) ?? (await port.save("findings", { job_id: jobId, ...finding }));
}
export const changeFinding = (port: StaffPort, id: string, patch: Partial<Finding>): Promise<Row> => port.update("findings", id, { ...patch });
export async function addNote(port: StaffPort, jobId: string, body: string, again: string | null = null): Promise<Row> {
  return (again === null ? null : await sentBefore(port, "job_notes", jobId, body, again)) ?? (await port.save("job_notes", { job_id: jobId, body }));
}
export const fitPart = (port: StaffPort, id: string): Promise<Row> => port.update("job_parts", id, { state: "fitted" });

/** What a column of photos holds: a list, or its text on a database that keeps it as one. */
export function refsIn(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string" && x !== "");
  const text = str(v);
  if (text === null) return [];
  if (!text.trimStart().startsWith("[")) return [text];
  try {
    return refsIn(JSON.parse(text));
  } catch {
    return [];
  }
}
/** Photos a finding may hold. */
export const PER_FINDING = 6;
/** Send one photo and put it on a finding: the one it was taken for, or the job's own collection called `body`. */
export async function sendPhoto(port: StaffPort, jobId: string, file: Blob, name: string, on: { findingId: string } | { body: string }): Promise<void> {
  const row = "findingId" in on ? await port.row("findings", on.findingId) : ((await port.rows("findings", { where: [{ column: "job_id", op: "eq", value: jobId }, { column: "body", op: "eq", value: on.body }] })).find((f) => refsIn(f["photos"]).length < PER_FINDING) ?? null);
  const ref = await port.upload("findings", "photos", file, name, idOf(row?.["id"]) ?? undefined);
  if (row === null) await port.save("findings", { job_id: jobId, body: "body" in on ? on.body : name, urgency: "notice", photos: [ref] });
  else await port.update("findings", String(row["id"]), { photos: [...refsIn(row["photos"]), ref] });
}

// ── one job ──
export interface JobRead {
  job: Row;
  kind: Row | undefined;
  tech: Row | null;
  team: Row[];
  hours: Row[];
  checks: Check[];
  lines: Row[];
  estimates: Row[];
  estimateLines: Row[];
  approvals: Row[];
  /** Questions and wishes for a call that staff wrote down. */
  spoken: Row[];
  declined: { line: Row; approval: Row }[];
  parts: Row[];
  /** The kind's own fields of a job, and what is filled in. */
  fields: Row[];
  values: Row[];
  /** What the counter asked at the drop-off, and what was said. */
  asked: { question: Row; answer: string }[];
  findings: Row[];
  notes: Row[];
  times: Row[];
  /** Photos of the item, in the order they were taken. */
  photos: string[];
  comebackOf: Row | null;
  /** Photos taken at the drop-off, and the marks and accessories written down there. */
  asTaken: string[];
  marks: Row[];
  /** Damage seen after the customer signed: entries of their own. */
  later: Row[];
  stays: Row[];
  /** Whose it is, for whoever may know. */
  person: Row | null;
  /** The drop-off it came in with: who took it in. */
  takenIn: Row | null;
}
/** Everything a job card says. Null when there is no such job, or this person may not see it. */
export async function readJob(port: StaffPort, id: string): Promise<JobRead | null> {
  const job = await port.row("jobs", id);
  if (job === null) return null;
  const ofJob = (table: string, order?: string) => port.rows(table, { where: [{ column: "job_id", op: "eq", value: id }], ...(order === undefined ? {} : { order }) });
  const listed = (table: string) => port.rows(table, { where: [{ column: "job_id", op: "eq", value: id }, { column: "state", op: "eq", value: "written" }], order: "id.asc" });
  const back = idOf(job["comeback_of"]);
  const [checks, kind, team, hours, lines, estimates, estimateLines, approvals, spoken, approvalLines, parts, found, marks, notes, times, fields, values, comebackOf, takenIn, stays, answers, questions, person] = await Promise.all([
    readChecks(port, job), port.row("kinds", String(job["kind_id"])), port.rows("staff"), port.rows("opening_hours"), ofJob("job_lines"), ofJob("estimates"), ofJob("estimate_lines"), ofJob("approvals"), port.me().can("spoken", "read") ? ofJob("spoken") : [],
    ofJob("approval_lines"), ofJob("job_parts"), ofJob("findings"), listed("marks"), ofJob("job_notes", "created_at.desc"), ofJob("times", "started_at.asc"),
    port.rows("kind_fields", { where: [{ column: "kind_id", op: "eq", value: String(job["kind_id"]) }, { column: "active", op: "eq", value: true }] }), ofJob("item_values"), back === null ? null : port.row("jobs", back), idOf(job["drop_off_id"]) === null ? null : port.row("drop_offs", String(job["drop_off_id"])),
    listed("accessories"), ofJob("job_answers", "id.asc"), port.rows("kind_questions", { where: [{ column: "kind_id", op: "eq", value: String(job["kind_id"]) }], order: "position.asc" }), idOf(job["person_id"]) === null || !port.me().can("people", "read") ? null : port.row("people", String(job["person_id"])),
  ]);
  const [pictures, findings] = [await listed("job_photos"), found.filter((x) => !yes(x["seen_later"]))];
  const [lineOf, answerOf] = [byId(estimateLines), byId(approvals)];
  // Asked twice, the last answer to a line of the same words counts.
  const agreed = new Set(lines.map((l) => l["title"]));
  const declined = approvalLines
    .filter((l) => !yes(l["chosen"]) && !agreed.has(l["title"] ?? lineOf.get(String(l["estimate_line_id"]))?.["title"]))
    .flatMap((l) => {
      const line = lineOf.get(String(l["estimate_line_id"]));
      const approval = answerOf.get(String(l["approval_id"]));
      return line === undefined || approval === undefined ? [] : [{ line, approval }];
    });
  return {
    job, kind: kind ?? undefined, tech: team.find((p) => idOf(p["id"]) === idOf(job["technician_id"])) ?? null, team, hours, checks, lines: lines.filter((l) => num(l["live"]) === 1), estimates, estimateLines, approvals, spoken: spoken.filter((s) => s["kind"] !== "answer"), declined, parts, fields, values, findings, notes, times, comebackOf, takenIn, person, stays, marks,
    asTaken: pictures.flatMap((p) => str(p["photo"]) ?? []), later: found.filter((x) => yes(x["seen_later"])),
    asked: questions.flatMap((question) => { const said = str(answers.find((a) => idOf(a["question_id"]) === idOf(question["id"]))?.["answer"]); return said === null ? [] : [{ question, answer: said }]; }),
    photos: [...marks, ...checks.map((c) => c.row ?? {}), ...findings].flatMap((r) => [...refsIn(r["photo"]), ...refsIn(r["photos"])]),
  };
}

export type Past = { at: string } & (
  | { kind: "takenIn"; by: string | null }
  | { kind: "started" | "ready" }
  | { kind: "sent"; version: number; replaces: number | null }
  | { kind: "extra"; n: number }
  | { kind: "findings"; n: number; by: string | null }
  | { kind: "answered"; channel: string; yes: number; all: number; copiedBy: string | null; copiedAt: string | null }
  | { kind: "asked" | "callMe" }
);
/** What happened to a job, the last thing first. */
export function pastOf(read: Pick<JobRead, "job" | "estimates" | "estimateLines" | "approvals" | "findings" | "times" | "team"> & Partial<Pick<JobRead, "takenIn" | "spoken">>): Past[] {
  const { job, estimates, estimateLines, approvals, findings, times, team } = read;
  const versions = new Map(estimates.map((e) => [String(e["id"]), n0(e["version"])]));
  const linesOf = groupBy(estimateLines, "estimate_id");
  const past: (Past | null)[] = [];
  const when = (v: unknown, make: (at: string) => Past) => past.push(str(v) === null ? null : make(String(v)));
  when(job["received_at"], (at) => ({ kind: "takenIn", at, by: str(read.takenIn?.["taken_in_by"]) }));
  when(times.map((t) => String(t["started_at"])).sort()[0] ?? job["in_work_at"], (at) => ({ kind: "started", at }));
  when(job["ready_at"], (at) => ({ kind: "ready", at }));
  for (const e of estimates) when(e["sent_at"], (at) => (e["kind"] === "extra" ? { kind: "extra", at, n: linesOf.get(String(e["id"]))?.length ?? 0 } : { kind: "sent", at, version: n0(e["version"]), replaces: versions.get(String(e["replaces_id"])) ?? null }));
  for (const a of [...approvals, ...(read.spoken ?? [])])
    when(a["said_at"] ?? a["created_at"], (at) =>
      a["kind"] === "question" ? { kind: "asked", at } : a["kind"] === "call" ? { kind: "callMe", at } : { kind: "answered", at, channel: str(a["channel"]) ?? "counter", yes: n0(a["lines_yes"]), all: n0(a["lines_yes"]) + n0(a["lines_no"]), copiedBy: str(team.find((p) => idOf(p["user_id"]) === idOf(a["copied_by"]))?.["name"]), copiedAt: str(a["copied_at"]) },
    );
  const found = new Map<string, { at: string; n: number; by: string | null }>();
  for (const f of findings) {
    const at = str(f["created_at"]);
    if (at === null) continue;
    const by = str(f["by_name"]);
    const key = `${at.slice(0, 15)}|${by ?? ""}`;
    const had = found.get(key);
    found.set(key, { at: had === undefined || at < had.at ? at : had.at, n: (had?.n ?? 0) + 1, by });
  }
  for (const f of found.values()) past.push({ kind: "findings", ...f });
  return past.filter((p): p is Past => p !== null).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ── an unlock code ──
/** A look at a code, by whom and when. */
export interface Look {
  name: string;
  at: string;
}
export interface KeptCode {
  /** `notKept`: this Adminium cannot keep one yet. */
  state: "notKept" | "none" | "kept" | "deleted";
  reason?: string;
  givenAt?: string;
  until?: string;
  deletedAt?: string;
  /** For whoever runs the shop. */
  looks?: Look[];
}
/** What is known of a job's code, never the code. */
export async function codeOf(port: StaffPort, job: Row, locale: string): Promise<KeptCode> {
  if (SAMPLE && port.source === "sample") return (await import("../../data/sample/workshop.ts")).sampleCode(job, locale, port.now());
  return { state: yes(job["code_refused"]) ? "none" : "notKept" };
}
/** Show a code once. The look is written down with the name before the code is given, and nothing here keeps it. */
export async function showCode(port: StaffPort, job: Row, by: string): Promise<{ code: string; at: string } | null> {
  if (SAMPLE && port.source === "sample") return (await import("../../data/sample/workshop.ts")).sampleLook(job, by, port.now());
  return null;
}
