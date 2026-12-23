/** Somebody comes in on the staff side: the shop's settings and its team, for the frame around the screens. */
import { idOf, yes } from "../data/rows.ts";
import type { StaffPort } from "./port.ts";
import { changed, staff } from "./state.ts";

/** Without them the frame stands and says less. */
export async function enter(port: StaffPort): Promise<void> {
  const [settings, team, texts] = await Promise.all([port.rows("settings").catch(() => []), port.rows("staff", { order: "name.asc" }).catch(() => []), port.texts()]);
  const active = team.filter((p) => yes(p["active"]));
  staff.set({ texts, shop: settings[0] ?? {}, team: active, person: idOf(active.find((p) => idOf(p["user_id"]) === port.me().id)?.["id"]) });
}
/** What stands in the frame was changed: read again. Whoever stands at this device stays the one. */
export async function refresh(port: StaffPort): Promise<void> {
  const { person } = staff.get();
  // What was saved is saved, whether or not the frame can be read again now.
  await enter(port).catch(() => undefined);
  if (person !== null && staff.get().team.some((p) => String(p["id"]) === person)) staff.set({ person });
  changed();
}
