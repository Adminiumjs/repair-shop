/** Noting an answer through Adminium's own door: the right card, the exact sum, and a second try that is no second answer. */
import { describe, expect, it } from "vitest";

import { cardOf, statusDoor, type Noted, type StatusWays } from "./status.ts";

const SAID: Noted = { dropOff: "7", about: "City bike", version: 1, estimate: "4", lines: [{ id: "a", title: "Chain", gross: 42.1, yes: true }, { id: "b", title: "Grips", gross: 24.2, yes: true }, { id: "c", title: "Bell", gross: 9, yes: false }], channel: "phone", name: "Lena Krause", key: "0123456789abcdef" };
const card = (more: object = {}) => ({ state: "open", proof: "p1", about: { value: "City bike" }, version: { value: "1" }, lines: [{ title: { value: "Chain" }, adds: { gross: "42.10" } }, { title: { value: "Only a note" }, adds: null }, { title: { value: "Grips" }, adds: { gross: "24.20" } }, { title: { value: "Bell" }, adds: { gross: "9.00" } }], ...more });
function door(cards: object[], more: Partial<StatusWays> = {}) {
  const sent: { path: string; body: Record<string, unknown> }[] = [];
  const ways: StatusWays = {
    get: async <T,>() => ({ status: 200, body: { data: { cards } } as T }),
    post: async <T,>(path: string, body: unknown) => (sent.push({ path, body: body as Record<string, unknown> }), { data: { link: "https://x/x/status#t", endsAt: null } } as T),
    where: async () => ({ connection: "c", table: "drop_offs" }),
    before: async () => 0,
    standing: async () => null,
    me: "u1",
    ...more,
  };
  return { sent, door: statusDoor(ways) };
}
const why = (work: Promise<unknown>) => work.then(() => null, (e: { status?: number; details?: { why?: string } }) => [e.status, e.details?.why]);

describe("the card that shows an estimate", () => {
  it("is known by its item, its version and its lines, and never one that was answered", () => {
    expect(cardOf([card()], SAID)).not.toBeNull();
    for (const other of [card({ state: "answered" }), card({ about: { value: "Road bike" } }), card({ version: { value: "2" } }), card({ lines: card().lines.slice(0, 3) }), card({ proof: undefined })]) expect(cardOf([other], SAID)).toBeNull();
    const dearer = card();
    dearer.lines[0]!.adds!.gross = "43.10";
    expect(cardOf([dearer], SAID)).toBeNull();
  });
  it("of two alike is the one in the order of their jobs", () => {
    expect(cardOf([card(), card({ proof: "p2" })], SAID, 1)).toMatchObject({ proof: "p2" });
    expect(cardOf([card()], SAID, 1)).toBeNull();
  });
});

describe("noting an answer", () => {
  it("sends the choices and the sum of the lines agreed to, without cents lost on the way", async () => {
    const { sent, door: d } = door([card()]);
    await d.note(SAID);
    expect(sent).toEqual([{ path: "/api/v1/status-answers", body: { connection: "c", table: "drop_offs", row: "7", proof: "p1", choices: [true, true, false], gross: "66.300000", key: SAID.key, channel: "phone", name: "Lena Krause" } }]);
  });
  it("again after a lost answer is that answer; other words, or somebody else's, are refused", async () => {
    const chosen = new Map([["a", true], ["b", true], ["c", false]]);
    const standing = (row: object, said = chosen) => ({ standing: async () => ({ row: { noted_by: "u1", channel: "phone", ...row }, chosen: said }) });
    const mine = door([], standing({}));
    await mine.door.note(SAID);
    expect(mine.sent).toEqual([]);
    expect(await why(door([], standing({ noted_by: "u2" })).door.note(SAID))).toEqual([409, "answered"]);
    expect(await why(door([], standing({ channel: "link" })).door.note(SAID))).toEqual([409, "answered"]);
    expect(await why(door([], standing({}, new Map([["a", true], ["b", false], ["c", false]]))).door.note(SAID))).toEqual([409, "answered"]);
    expect(await why(door([]).door.note(SAID))).toEqual([409, "changed"]);
  });
  it("tells a refusal from a line that is down", async () => {
    const none = (status: number) => door([], { get: async () => ({ status, body: null }) }).door.note(SAID);
    expect([(await why(none(403)))?.[0], (await why(none(0)))?.[0], (await why(none(502)))?.[0]]).toEqual([403, undefined, undefined]);
  });
});

describe("whether customers reach their page", () => {
  it("is asked once, and again only when nothing answered", async () => {
    const answers = [0, 404, 200];
    let asked = 0;
    const { door: d } = door([], { get: async () => ({ status: answers[asked++]!, body: null }) });
    expect([await d.open(), await d.open(), await d.open(), asked]).toEqual([false, false, false, 2]);
  });
});
