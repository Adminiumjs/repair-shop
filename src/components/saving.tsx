/** What every screen that saves or watches shares: one press at a time, reading again, and what was read last. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Refused } from "./States.tsx";

/** The one press that saves: a second one while it is on its way does nothing, and what went wrong stays to be read. */
export function useSaving(): { busy: boolean; error: unknown; failed: boolean; run: (work: () => Promise<void>) => Promise<boolean>; clear: () => void } {
  const [state, setState] = useState<{ busy: boolean; error: unknown; failed: boolean }>({ busy: false, error: null, failed: false });
  const on = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const run = useCallback(async (work: () => Promise<void>) => {
    if (on.current) return false;
    on.current = true;
    setState({ busy: true, error: null, failed: false });
    try {
      await work();
      if (here.current) setState({ busy: false, error: null, failed: false });
      return true;
    } catch (error) {
      if (import.meta.env.DEV) console.error(error);
      if (here.current) setState({ busy: false, error, failed: true });
      return false;
    } finally {
      on.current = false;
    }
  }, []);
  const clear = useCallback(() => setState({ busy: false, error: null, failed: false }), []);
  return { ...state, run, clear };
}
export const Failed = ({ saving, children, onRetry }: { saving: ReturnType<typeof useSaving>; children?: ReactNode; onRetry?: () => void }) => (saving.failed ? <Refused error={saving.error} onRetry={onRetry}>{children}</Refused> : null);

/** Read again every so often while somebody may look at it, and when they come back to it. */
export function useEvery(ms: number, again: () => void): void {
  const call = useRef(again);
  call.current = again;
  useEffect(() => {
    const go = () => document.visibilityState !== "hidden" && call.current();
    const id = setInterval(go, ms);
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", go);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", go);
      document.removeEventListener("visibilitychange", go);
    };
  }, [ms]);
}
/** The last thing that was read, so a page without a connection still shows it. */
export function useLast<V>(value: V | null): V | null {
  const last = useRef<V | null>(value);
  if (value !== null) last.current = value;
  return last.current;
}
