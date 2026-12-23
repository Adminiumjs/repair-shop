/**
 * Whose sign-in belongs to which name of the team. Somebody without a name says which one is theirs, and that is a wish and
 * no more: it counts once whoever runs the shop has said yes. Adminium itself notes who wished it, so nobody wishes in
 * another's name, and one sign-in stands for one name at most.
 */
import { idOf, str, yes, type Row } from "../../data/rows.ts";
import { refusalOf, type StaffPort } from "../port.ts";

const WISHES = "sign_in_wishes";
const mine = (port: StaffPort) => async (): Promise<Row | null> => (await port.rows(WISHES, { where: [{ column: "user_id", op: "eq", value: port.me().id }], limit: 1 }))[0] ?? null;

/** The names nobody's sign-in is tied to yet. */
export const freeNames = (team: readonly Row[]): Row[] => team.filter((p) => yes(p["active"]) && idOf(p["user_id"]) === null);
export const nameTiedTo = (team: readonly Row[], userId: string | null): Row | null => (userId === null ? null : (team.find((p) => idOf(p["user_id"]) === userId) ?? null));

export interface Myself {
  /** The team as it is now, not as the frame read it. */
  team: Row[];
  wish: Row | null;
}
export async function readMyself(port: StaffPort): Promise<Myself> {
  const [team, wish] = await Promise.all([port.rows("staff", { order: "name.asc" }), mine(port)()]);
  return { team, wish };
}
/** "This is me": one wish a person, so another name takes the place of the first. */
export async function wishFor(port: StaffPort, staffId: string): Promise<void> {
  const before = await mine(port)();
  if (idOf(before?.["staff_id"]) === staffId) return;
  if (before !== null) await port.remove(WISHES, String(before["id"]));
  try {
    await port.save(WISHES, { staff_id: staffId, ...(port.me().email === "" ? {} : { user_mail: port.me().email }) });
  } catch (error) {
    // The first press got through and its answer was lost.
    if (refusalOf(error) === null || idOf((await mine(port)())?.["staff_id"]) !== staffId) throw error;
  }
}
const gone = async (port: StaffPort, id: unknown): Promise<void> => {
  try {
    await port.remove(WISHES, String(id));
  } catch (error) {
    if (refusalOf(error)?.status !== 404) throw error;
  }
};
export const takeBack = (port: StaffPort, wish: Row): Promise<void> => gone(port, wish["id"]);

export interface Wish {
  row: Row;
  /** Whom Adminium knows them as. */
  who: string;
  /** The address they sign in with: Adminium's own word for whoever may see the accounts, else what their page sent. */
  mail: string | null;
  /** The name they say is theirs. */
  name: string;
  /** Tied to somebody in the meantime: there is nothing left to say yes to. */
  taken: boolean;
}
/** Who waits for a yes. Asked by whoever may tie a name: everybody else reads no wish but their own. */
export async function readWishes(port: StaffPort): Promise<Wish[]> {
  const { can } = port.me();
  if (!can(WISHES, "read") || !can("staff", "update")) return [];
  const wishes = await port.rows(WISHES);
  if (wishes.length === 0) return [];
  const [team, accounts] = await Promise.all([port.rows("staff"), port.addresses().catch(() => null)]);
  return wishes.flatMap((row) => {
    const member = team.find((p) => idOf(p["id"]) === idOf(row["staff_id"]));
    return member === undefined ? [] : [{ row, who: str(row["user_name"]) ?? "?", mail: accounts?.get(String(row["user_id"])) ?? str(row["user_mail"]), name: str(member["name"]) ?? "?", taken: idOf(member["user_id"]) !== null || nameTiedTo(team, idOf(row["user_id"])) !== null }];
  });
}
/** Yes: the name is theirs from now on. Refused when it became somebody's since the page was read; the other wishes for it are over. */
export async function sayYes(port: StaffPort, wish: Row): Promise<void> {
  const [id, userId] = [String(wish["staff_id"]), idOf(wish["user_id"])];
  // The wish as it stands: another name may have taken its place meanwhile.
  const now = await port.row(WISHES, String(wish["id"]));
  const member = await port.row("staff", id);
  if (idOf(member?.["user_id"]) !== userId) {
    if (now === null || idOf(now["staff_id"]) !== id) throw new WishGone();
    await port.update("staff", id, { user_id: userId }, undefined, { user_id: null });
  }
  for (const row of await port.rows(WISHES, { where: [{ column: "staff_id", op: "eq", value: id }] })) await gone(port, row["id"]);
}
/** Taken back, or another name wished for, while the page still showed it. */
export class WishGone extends Error {}
export const sayNo = (port: StaffPort, wish: Row): Promise<void> => gone(port, wish["id"]);

/** Whoever says yes to the others ties their own sign-in themselves. Refused when the name became somebody's meanwhile. */
export const tieMe = async (port: StaffPort, staffId: string): Promise<void> => void (await port.update("staff", staffId, { user_id: port.me().id }, undefined, { user_id: null }));
/** Whoever sets the shop up and works there: their own name, tied to the sign-in they use. Pressed twice it is one name. */
export async function putMyself(port: StaffPort, name: string): Promise<void> {
  const { id } = port.me();
  const typed = name.trim();
  if (id === null || typed === "") return;
  const team = await port.rows("staff");
  if (nameTiedTo(team, id) !== null) return;
  const same = freeNames(team).find((p) => str(p["name"])?.toLowerCase() === typed.toLowerCase());
  if (same !== undefined) return tieMe(port, String(same["id"]));
  try {
    await port.save("staff", { name: typed, user_id: id, active: true, at_counter: true });
  } catch (error) {
    if (nameTiedTo(await port.rows("staff").catch(() => []), id) === null) throw error;
  }
}
