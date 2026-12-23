/**
 * What is pressed at the bench while there is no connection: kept on this device under the person's own id, and sent in the
 * order it was pressed once Adminium answers again, with the time it was pressed at. Only what is theirs alone and harmless
 * to send late is kept: a check, a clock, a finding, a note. Never a move the customer hears of, and never a code.
 */
import { useEffect } from "react";

import { idOf } from "../../data/rows.ts";
import { newKey, refusalOf, type StaffPort } from "../../staff/port.ts";
import { addFinding, addNote, myClock, setCheck, startWork, stopClock, type Check, type Result, type Urgency } from "../../staff/ports/workshop.ts";
import { changed } from "../../staff/state.ts";
import { createStore, useStore } from "../../state/store.ts";

export type Act =
  | { do: "check"; itemId: string; when: Check["when"]; result: Result | null }
  | { do: "start"; clock: boolean; staffId: string | null }
  /** `timeId` is null for a clock that was started without a connection too. */
  | { do: "stop"; timeId: string | null }
  | { do: "note"; body: string }
  /** `form` is the form it was typed into: typed on there, it is still one finding. */
  | { do: "finding"; body: string; urgency: Urgency; form?: string };
export interface Press {
  id: string;
  at: string;
  jobId: string;
  act: Act;
}
interface Kept {
  who: string | null;
  list: readonly Press[];
  /** The last try found no connection. */
  offline: boolean;
  /** What Adminium did not take when it was sent late. */
  refused: readonly { press: Press; error: unknown }[];
  /** On their way for longer than a moment: Adminium has much to do. */
  slow: number;
}
export const kept = createStore<Kept>({ who: null, list: [], offline: false, refused: [], slow: 0 });
export const useKept = (): Kept => useStore(kept, (s) => s);

/**
 * On their way just now. What may safely go twice is kept on the device meanwhile, so a page left too early loses no tick:
 * a check says the same twice, and a clock that was stopped stays stopped.
 */
const flying = new Set<Press>();
const safeTwice = (p: Press): boolean => p.act.do === "check" || p.act.do === "stop";
const SLOW = 2_000;

const place = (who: string) => `repairs.bench.${who}`;
const load = (who: string): Press[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(place(who)) ?? "[]");
    return Array.isArray(list) ? (list as Press[]).filter((p) => typeof p?.id === "string" && typeof p.act?.do === "string") : [];
  } catch {
    return [];
  }
};
function keep(list: readonly Press[]): void {
  kept.set({ list });
  store();
}
function store(): void {
  const { who, list } = kept.get();
  if (who === null) return;
  try {
    const all = [...[...flying].filter(safeTwice), ...list];
    if (all.length === 0) localStorage.removeItem(place(who));
    else localStorage.setItem(place(who), JSON.stringify(all));
  } catch {
    // A device that keeps nothing still has it until the page is closed.
  }
}
/** The presses of whoever is signed in, and nobody else's on a shared tablet. */
export function openKept(port: StaffPort): void {
  const who = port.me().id;
  if (who !== null && who !== kept.get().who) kept.set({ who, list: load(who), refused: [], offline: false });
}

async function run(port: StaffPort, { jobId, act, at }: Press, late: boolean): Promise<void> {
  switch (act.do) {
    case "check": return setCheck(port, jobId, act.itemId, act.when, act.result);
    case "start": return startWork(port, jobId, { clock: act.clock, staffId: act.staffId, at });
    case "stop": {
      const mine = act.timeId === null ? await myClock(port) : null;
      const id = act.timeId ?? (idOf(mine?.["job_id"]) === jobId ? idOf(mine?.["id"]) : null);
      return id === null ? undefined : stopClock(port, id, at);
    }
    case "note": return void (await addNote(port, jobId, act.body, late ? at : null));
    case "finding": return void (await addFinding(port, jobId, { body: act.body, urgency: act.urgency }, late ? at : null));
  }
}
/** A press that takes the place of an earlier one still waiting: the last answer to a check is the one that counts. */
const replaces = (a: Press, b: Press): boolean => a.jobId === b.jobId && ((a.act.do === "check" && b.act.do === "check" && a.act.itemId === b.act.itemId) || (a.act.do === "finding" && b.act.do === "finding" && a.act.form !== undefined && a.act.form === b.act.form));

/** Do it now, or keep it: `kept` says so. A refusal is thrown, as it is for any save. */
export async function press(port: StaffPort, jobId: string, act: Act): Promise<"sent" | "kept"> {
  openKept(port);
  const made: Press = { id: newKey(), at: new Date(port.now()).toISOString(), jobId, act };
  const put = () => keep([...kept.get().list.filter((p) => !replaces(p, made)), made]);
  if (kept.get().list.length > 0) {
    put();
    await send(port);
    return kept.get().list.some((p) => p.id === made.id) ? "kept" : "sent";
  }
  flying.add(made);
  store();
  const timer = setTimeout(() => kept.set({ slow: flying.size }), SLOW);
  const landed = () => {
    clearTimeout(timer);
    flying.delete(made);
    store();
    if (kept.get().slow > 0) kept.set({ slow: flying.size });
  };
  try {
    await run(port, made, false);
    landed();
    kept.set({ offline: false });
    changed();
    return "sent";
  } catch (error) {
    landed();
    if (refusalOf(error) !== null) throw error;
    put();
    kept.set({ offline: true });
    return "kept";
  }
}
let sending: Promise<void> | null = null;
/** Send what waits, the oldest first. It stops at the first that finds no connection; one that is refused is set aside and said. */
export const send = (port: StaffPort): Promise<void> => (sending ??= sendAll(port).finally(() => (sending = null)));
async function sendAll(port: StaffPort): Promise<void> {
  let sent = false;
  for (let first = kept.get().list[0]; first !== undefined; first = kept.get().list[0]) {
    const one = first;
    try {
      await run(port, one, true);
    } catch (error) {
      if (refusalOf(error) === null) {
        kept.set({ offline: true });
        break;
      }
      kept.set((s) => ({ refused: [...s.refused, { press: one, error }] }));
    }
    keep(kept.get().list.filter((p) => p.id !== one.id));
    sent = true;
  }
  if (kept.get().list.length === 0) kept.set({ offline: false });
  if (sent) changed();
}
const AGAIN = 15_000;
/** On every bench screen: what waits is sent when the connection comes back, and tried now and then until it does. */
export function useSending(port: StaffPort): void {
  useEffect(() => {
    openKept(port);
    const go = () => {
      if (kept.get().list.length > 0) void send(port);
    };
    go();
    window.addEventListener("online", go);
    const timer = setInterval(go, AGAIN);
    return () => {
      window.removeEventListener("online", go);
      clearInterval(timer);
    };
  }, [port]);
}

/** The checks as pressed, with what still waits laid over what was read. */
export const withKept = (checks: readonly Check[], list: readonly Press[], jobId: string): Check[] =>
  checks.map((c) => {
    const last = list.filter((p) => p.jobId === jobId && p.act.do === "check" && p.act.itemId === String(c.item["id"])).at(-1);
    return last?.act.do === "check" ? { ...c, result: last.act.result } : c;
  });
/** Which clock this person has now: the one that was read, and what they pressed since. */
export function clockNow(read: { timeId: string; jobId: string; startedAt: string } | null, list: readonly Press[]): { timeId: string | null; jobId: string; startedAt: string } | null {
  let now: { timeId: string | null; jobId: string; startedAt: string } | null = read;
  for (const p of list) {
    if (p.act.do === "stop" && now?.jobId === p.jobId) now = null;
    else if (p.act.do === "start" && p.act.clock && now?.jobId !== p.jobId) now = { timeId: null, jobId: p.jobId, startedAt: p.at };
  }
  return now;
}
