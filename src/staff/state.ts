/** The staff side's state: the port, the screen on show, the shop and its team, whether Adminium frames the page, a toast. */
import type { ReactNode } from "react";

import type { Row } from "../data/rows.ts";
import { createStore, useStore } from "../state/store.ts";
import type { StaffView } from "../surface-nav.ts";
import type { StaffPort } from "./port.ts";

export interface StaffState {
  port: StaffPort | null;
  view: StaffView;
  /** The screen's own part of the address (a job's id, a draft's key), or null. */
  rest: string | null;
  /** The shop's settings row; empty until somebody set it up. */
  shop: Row;
  /** The people who work here, and which of them stands at this device: whoever signed in, or the face pressed last. */
  team: readonly Row[];
  person: string | null;
  /** A text can go out: only then is one offered. */
  texts: boolean;
  /** What was scanned or typed into the top bar, for the page that finds jobs. */
  find: string;
  /** Adminium's sidebar holds the menu, so the app draws none. */
  embedded: boolean;
  theme: "light" | "dark";
  toast: ReactNode | null;
  menuOpen: boolean;
  /** Moves on after each write, so every read on the page is asked again. */
  version: number;
}
export const staff = createStore<StaffState>({ port: null, view: "today", rest: null, shop: {}, team: [], person: null, texts: false, find: "", embedded: false, theme: "light", toast: null, menuOpen: false, version: 0 });
export const useStaff = <T,>(pick: (s: StaffState) => T): T => useStore(staff, pick);

export const goStaff = (view: StaffView, rest: string | null = null): void => {
  staff.set({ view, rest, menuOpen: false });
  if (typeof window !== "undefined") window.scrollTo?.(0, 0);
};
export const tell = (toast: ReactNode): void => staff.set({ toast });
/** Something was written: every read on the page is asked again. */
export const changed = (): void => staff.set((s) => ({ version: s.version + 1 }));
