/** What somebody typed into the settings and has not saved: kept while they look at another page, for them alone. */
import type { StaffPort } from "../../staff/port.ts";
import type { Typed } from "./sections.ts";

let kept: { port: StaffPort; typed: Typed } | null = null;
export const typedBefore = (port: StaffPort): Typed => (kept?.port === port ? kept.typed : {});
export const typedStill = (port: StaffPort): boolean => Object.keys(typedBefore(port)).length > 0;
export const keepTyped = (port: StaffPort, typed: Typed): void => {
  kept = Object.keys(typed).length === 0 ? null : { port, typed };
};
