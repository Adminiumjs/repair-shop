/** What somebody typed into the settings and has not saved: kept while they look at another page, for them alone. */
import { carry } from "../../lib/pieces.tsx";
import type { StaffPort } from "../../staff/port.ts";
import type { Typed } from "./sections.ts";

let kept: { port: StaffPort; typed: Typed } | null = null;
/** From before the page was loaded anew, until whoever typed it looks again. */
let carried: { who: string | null; typed: Typed } | null = null;
carry<{ who: string | null; typed: Typed }>("settings", () => (kept === null ? undefined : { who: kept.port.me().id, typed: kept.typed }), (before) => {
  carried = before;
});
export const typedBefore = (port: StaffPort): Typed => {
  if (kept === null && carried !== null && carried.who === port.me().id) {
    kept = { port, typed: carried.typed };
    carried = null;
  }
  return kept?.port === port ? kept.typed : {};
};
export const typedStill = (port: StaffPort): boolean => Object.keys(typedBefore(port)).length > 0;
export const keepTyped = (port: StaffPort, typed: Typed): void => {
  kept = Object.keys(typed).length === 0 ? null : { port, typed };
};
