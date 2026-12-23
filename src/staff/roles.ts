/** Which of the app's roles somebody works in, of those they hold. Somebody with two has the menu of the first. */
import { APP_KEY } from "../surface-nav.ts";
import type { StaffMe, StaffRole } from "./port.ts";

const ORDER: readonly StaffRole[] = ["manager", "counter", "technician-prices", "technician", "set-up"];
/** The roles by the names Adminium gives them (`repairs-counter`), or by their keys. */
export function rolesOf(slugs: readonly string[], ownsShop: boolean): { role: StaffRole | null; codes: boolean } {
  const held = new Set(slugs.map((s) => (s.startsWith(`${APP_KEY}-`) ? s.slice(APP_KEY.length + 1) : s)));
  return { role: ORDER.find((r) => held.has(r)) ?? (ownsShop ? "owner" : null), codes: held.has("codes") };
}
/** Every role they hold waits for a second factor: Adminium answers nothing. With another role beside it, that one's pages open. */
export const isShutOut = (me: Pick<StaffMe, "secondFactorNeeded" | "can">): boolean => me.secondFactorNeeded && !me.can("settings", "read");
/** The role they work in waits for it, whatever another one of theirs still opens; "May show codes" is asked for beside the code. */
export const asksSecondFactor = (me: Pick<StaffMe, "secondFactorNeeded" | "can" | "role">): boolean => isShutOut(me) || (me.secondFactorNeeded && (me.role === "manager" || me.role === "counter"));
