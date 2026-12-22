/** Somebody comes in on the staff side: the shop's settings and its team, for the frame around the screens. */
import { idOf, yes } from "../data/rows.ts";
import type { StaffPort } from "./port.ts";
import { staff } from "./state.ts";

/** Without them the frame stands and says less. */
export async function enter(port: StaffPort): Promise<void> {
  const [settings, team, texts] = await Promise.all([port.rows("settings").catch(() => []), port.rows("staff", { order: "name.asc" }).catch(() => []), port.texts()]);
  const active = team.filter((p) => yes(p["active"]));
  staff.set({ texts, shop: settings[0] ?? {}, team: active, person: idOf(active.find((p) => idOf(p["user_id"]) === port.me().id)?.["id"]) });
}
