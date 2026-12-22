/** Which of the app's roles somebody works in, of those they hold. Somebody with two has the menu of the first. */
import { APP_KEY } from "../surface-nav.ts";
import type { StaffRole } from "./port.ts";

const ORDER: readonly StaffRole[] = ["manager", "counter", "technician-prices", "technician", "set-up"];
/** The roles by the names Adminium gives them (`repairs-counter`), or by their keys. */
export function rolesOf(slugs: readonly string[], ownsShop: boolean): { role: StaffRole | null; codes: boolean } {
  const held = new Set(slugs.map((s) => (s.startsWith(`${APP_KEY}-`) ? s.slice(APP_KEY.length + 1) : s)));
  return { role: ORDER.find((r) => held.has(r)) ?? (ownsShop ? "owner" : null), codes: held.has("codes") };
}
