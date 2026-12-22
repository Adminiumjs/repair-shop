/** The state of the customers' page: its port, the page on show, the look. */
import type { PublicPort } from "../data/public/port.ts";
import type { CustomerView } from "../surface-nav.ts";
import { createStore, useStore } from "./store.ts";

export interface CustomerState {
  port: PublicPort | null;
  view: CustomerView;
  /** Which legal page is on show; null elsewhere. */
  rest: string | null;
  theme: "light" | "dark";
}
export const customer = createStore<CustomerState>({ port: null, view: "slot", rest: null, theme: "light" });
export const useCustomer = <T,>(pick: (s: CustomerState) => T): T => useStore(customer, pick);
export const goCustomer = (view: CustomerView, rest: string | null = null): void => {
  customer.set({ view, rest });
  if (typeof window !== "undefined") window.scrollTo?.(0, 0);
};
