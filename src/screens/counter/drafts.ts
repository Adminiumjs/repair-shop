/**
 * Drop-offs that are being written, kept on this device until Adminium has them: a page left, a device gone to sleep or a
 * line that broke loses nothing. One that is finished, or was not touched for two days, is let go.
 */
import type { Draft } from "../../staff/ports/counter.ts";
import { createStore, useStore } from "../../state/store.ts";

const KEPT = "repairs-drafts";
const TWO_DAYS = 2 * 86_400_000;
type Drafts = Record<string, Draft & { touched: number }>;

function read(): Drafts {
  try {
    const all = JSON.parse(globalThis.localStorage?.getItem(KEPT) ?? "{}") as Drafts;
    return Object.fromEntries(Object.entries(all).filter(([, d]) => Date.now() - d.touched < TWO_DAYS));
  } catch {
    return {};
  }
}
const store = createStore<{ all: Drafts }>({ all: read() });
function write(all: Drafts): void {
  store.set({ all });
  try {
    globalThis.localStorage?.setItem(KEPT, JSON.stringify(all));
  } catch {
    // No storage: it is kept as long as the page is open.
  }
}
export function keepDraft(draft: Draft): void {
  write({ ...store.get().all, [draft.key]: { ...draft, touched: Date.now() } });
}
export function dropDraft(key: string): void {
  write(Object.fromEntries(Object.entries(store.get().all).filter(([k, d]) => k !== key && d.id !== key)));
}
/** By its key, or by the drop-off's id once it has one. */
export const draftAt = (at: string | null): Draft | null => (at === null ? null : (store.get().all[at] ?? Object.values(store.get().all).find((d) => d.id === at) ?? null));
export const useDraft = (at: string | null): Draft | null => useStore(store, (s) => (at === null ? null : (s.all[at] ?? Object.values(s.all).find((d) => d.id === at) ?? null)));
/** Those that never reached Adminium. */
export const useUnsent = (): readonly Draft[] => useStore(store, (s) => s.all) && Object.values(store.get().all).filter((d) => d.id === null && d.person.name !== "");
export const clearDrafts = (): void => write({});
