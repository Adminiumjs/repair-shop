/** What every bench screen does alike: read and keep what it had, press once, look at the time. */
import { useCallback, useEffect, useRef, useState } from "react";

import { idOf } from "../../data/rows.ts";
import { jobOf } from "../../staff/find.ts";
import { refusalOf, type StaffPort } from "../../staff/port.ts";
import { useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { createStore } from "../../state/store.ts";
import { kept } from "./kept.ts";

export interface Read<T> {
  /** The last answer. It stays on the page when the next one does not come. */
  value: T | null;
  error: unknown;
  reload: () => void;
}
export function useRead<T>(read: () => Promise<T>, deps: readonly unknown[]): Read<T> {
  const version = useStaff((s) => s.version);
  const last = useRef<T | null>(null);
  const got = useAsync(read, [...deps, version]);
  if (got.status === "ready") last.current = got.value;
  const error = got.status === "error" ? got.error : null;
  const none = error !== null && refusalOf(error) === null;
  useEffect(() => {
    if (none) kept.set({ offline: true });
    else if (got.status === "ready" && kept.get().list.length === 0) kept.set({ offline: false });
  }, [none, got.status]);
  return { value: last.current, error, reload: got.reload };
}

/** One press at a time: a second one before the first has answered does nothing. */
export function useAct(): { busy: string | null; error: unknown; clear: () => void; run: (key: string, what: () => Promise<unknown>) => Promise<boolean> } {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const on = useRef(false);
  const run = useCallback(async (key: string, what: () => Promise<unknown>) => {
    if (on.current) return false;
    on.current = true;
    setBusy(key);
    setError(null);
    try {
      await what();
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      on.current = false;
      setBusy(null);
    }
  }, []);
  return { busy, error, clear: useCallback(() => setError(null), []), run };
}

/** Now by the shop's server, moved on as it passes. */
export function useNow(port: StaffPort, every = 10_000): number {
  const [now, setNow] = useState(() => port.now());
  useEffect(() => {
    setNow(port.now());
    const id = setInterval(() => setNow(port.now()), every);
    return () => clearInterval(id);
  }, [port, every]);
  return now;
}
/** Read again now and then while somebody can see the page: others write here too. */
export function useAgain(reload: () => void, every = 30_000): void {
  useEffect(() => {
    const go = () => {
      if (document.visibilityState !== "hidden") reload();
    };
    const id = setInterval(go, every);
    document.addEventListener("visibilitychange", go);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", go);
    };
  }, [reload, every]);
}
/** The check the list of checks opens at, when somebody was sent there for one. */
export const jump = createStore<{ jobId: string | null; itemId: string | null; finding: boolean }>({ jobId: null, itemId: null, finding: false });
/** A screen's address holds a job's id, or its number as it stands on the label. */
export async function jobIdOf(port: StaffPort, rest: string | null): Promise<string | null> {
  return rest === null ? null : /^R-\d+$/i.test(rest) ? idOf((await jobOf(port, rest))?.["id"]) : rest;
}
