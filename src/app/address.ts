/** The address of a staff screen, for real links: opened in a new tab, copied, or read out as where it goes. */
import { pathForParam, pathForView } from "@adminiumjs/app-kit/url";
import type { SurfaceNavEntry, SurfaceParamEntry } from "@adminiumjs/app-kit/url";

import { SURFACE_NAV, SURFACE_PARAMS, type CustomerView, type StaffView } from "../surface-nav.ts";

const nav = <V extends string>(side: "staff" | "customer") => (SURFACE_NAV as readonly { side: string }[]).filter((e) => e.side === side) as unknown as readonly SurfaceNavEntry<V>[];
const params = <V extends string>(side: "staff" | "customer") => (SURFACE_PARAMS as readonly { side: string }[]).filter((e) => e.side === side) as unknown as readonly SurfaceParamEntry<V>[];
export const STAFF_NAV = nav<StaffView>("staff");
export const STAFF_PARAMS = params<StaffView>("staff");
export const CUSTOMER_NAV = nav<CustomerView>("customer");
export const CUSTOMER_PARAMS = params<CustomerView>("customer");

let base = "/";
/** Where this page is served, once the address is kept in step. */
export const setBase = (at: string): void => {
  base = at;
};
export const hrefOf = (view: StaffView, rest: string | null = null): string => `${base}${(rest === null ? null : pathForParam(STAFF_PARAMS, view, rest)) ?? pathForView(STAFF_NAV, view) ?? ""}`;
