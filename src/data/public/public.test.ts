/** What the page works out from Adminium's answers: the days, the hours, what a refusal means, and what is sent. */
import { PublicApiError, type PublicClient } from "@adminiumjs/public-client";
import { describe, expect, it } from "vitest";

import { dayIn } from "../../i18n/format.ts";
import { buildManifest } from "../../manifest/build.ts";
import { KEPT_DAYS } from "../../screens/slot/Form.tsx";
import { baseOf } from "./base.ts";
import { livePublic, offerOf, refOf, shopOf, troubleOf } from "./live.ts";
import { AskError, type Ask, type Day } from "./port.ts";
import { hourRows, momentOf, shownDays, spanOf } from "./week.ts";

const HOURS = [...["mon", "tue", "wed", "thu", "fri"].map((weekday) => ({ weekday, opens: "09:00", closes: "18:00" })), { weekday: "sat", opens: "10:00", closes: "14:00" }];
const day = (d: string, state: Day["state"] = "free"): Day => ({ day: d, state, reason: null, at: state === "closed" ? null : `${d}T08:00:00.000Z` });

describe("the days", () => {
  it("are a request's by the shop's opening, whichever side of the clock change", () => {
    expect(momentOf(HOURS, "2027-03-11", "Europe/Berlin")).toMatch(/^2027-03-11T08:00/);
    expect(momentOf(HOURS, "2027-03-29", "Europe/Berlin")).toMatch(/^2027-03-29T07:00/);
    expect(momentOf(HOURS, "2027-03-14", "Europe/Berlin")).toBeNull();
    // West of Greenwich and far east of it, the shop's day is the shop's.
    for (const zone of ["America/Los_Angeles", "Pacific/Auckland"]) expect(dayIn(momentOf(HOURS, "2027-03-11", zone)!, zone)).toBe("2027-03-11");
  });
  it("are asked for 31 at a time", () => {
    expect(spanOf(42)).toEqual([{ from: 0, days: 31 }, { from: 31, days: 11 }]);
    expect(spanOf(7)).toEqual([{ from: 0, days: 7 }]);
  });
  it("start today only while today can still be asked for", () => {
    expect(shownDays([day("2027-03-09"), day("2027-03-10")], "2027-03-09").days[0]!.day).toBe("2027-03-09");
    expect(shownDays([day("2027-03-09", "closed"), day("2027-03-10")], "2027-03-09").days[0]!.day).toBe("2027-03-10");
  });
  it("say when the week is full, and when all of them are", () => {
    const week = ["10", "11", "12", "13"].map((d) => day(`2027-03-${d}`, "full"));
    const full = shownDays([...week, day("2027-03-14", "closed"), day("2027-03-15")], "2027-03-09");
    expect([full.note, full.first!.day]).toEqual(["week", "2027-03-15"]);
    expect(shownDays([...week.slice(1), day("2027-03-14", "closed")], "2027-03-09")).toMatchObject({ note: "none", first: null });
    expect(shownDays([day("2027-03-10", "full"), day("2027-03-11")], "2027-03-09").note).toBeNull();
    // Shut for a week is not full.
    expect(shownDays([day("2027-03-10", "closed"), day("2027-03-16")], "2027-03-09").note).toBeNull();
  });
});

it("writes opening hours in as few rows as they need", () => {
  expect(hourRows(HOURS)).toEqual([{ from: "mon", to: "fri", opens: "09:00", closes: "18:00" }, { from: "sat", to: "sat", opens: "10:00", closes: "14:00" }]);
  expect(hourRows(HOURS.filter((h) => h.weekday !== "wed")).map((r) => [r.from, r.to])).toEqual([["mon", "tue"], ["thu", "fri"], ["sat", "sat"]]);
});
it("knows where it is served", () => {
  expect(["/", "/legal/privacy", "/apps/repairs/customer/", "/apps/repairs/customer/legal/privacy/", "/shop/index.html", "/drop-off"].map(baseOf)).toEqual(["/", "/", "/apps/repairs/customer/", "/apps/repairs/customer/", "/shop/", "/drop-off/"]);
});
it("finds a table under the name Adminium gave it", () => {
  const r = (actions: string[]) => ({ actions }) as never;
  const refs = { repairs_kinds: r(["read"]), repairs_kind_questions: r(["read"]), repairs_drop_offs_2: r(["create"]), repairs_drop_offs_availability: { actions: ["read"], kind: "availability" } as never };
  expect(refOf(refs, "drop_offs", (x) => x.kind === "availability")).toBe("repairs_drop_offs_availability");
  expect([refOf(refs, "kinds", () => true), refOf(refs, "drop_offs", () => true), refOf(refs, "settings", () => true)]).toEqual(["repairs_kinds", "repairs_drop_offs_2", null]);
});
it("shows a kind by the item's word, and by its own name without one", () => {
  const kinds = [{ id: 2, position: 2, key: "b", name: { "en-US": "Lamps" }, item_word: null }, { id: 3, position: 3, key: "c", name: { "en-US": "Tailor" }, item_word: { "en-US": "Piece" }, page_word: { "en-US": "Clothes or shoes" } }, { id: 1, position: 1, key: "a", name: { "en-US": "Bikes" }, item_word: { "en-US": "Bike" } }];
  expect(offerOf(kinds, [], []).kinds.map((k) => k.name)).toEqual([{ "en-US": "Bike" }, { "en-US": "Lamps" }, { "en-US": "Clothes or shoes" }]);
  expect(shopOf(undefined)).toMatchObject({ open: false, look: "bench", weeks: 6 });
});
it("promises to forget when the shop's rule does", () => {
  const manifest = JSON.parse(JSON.stringify(buildManifest())) as { recordClasses?: { tables: string[]; keep: { n: number; unit: string; from: string[] }; empties?: string[] }[]; tables?: unknown };
  const text = JSON.stringify(manifest);
  const cls = JSON.parse(/\{"key":"drop-offs".*?"empties":\[[^\]]*\]\}/.exec(text)![0]) as { keep: { n: number; unit: string; from: string[] }; empties: string[] };
  expect(cls.keep).toEqual({ n: 60, unit: "days", from: ["keep_from"] });
  const days = JSON.parse(/"ref":"keep_from".*?"map":(\{[^}]*\})/.exec(text)![1]!) as Record<string, number>;
  expect(days["requested"]! + cls.keep.n).toBe(KEPT_DAYS);
  expect(days["declined"]! + cls.keep.n).toBe(KEPT_DAYS);
  expect(cls.empties).toEqual(expect.arrayContaining(["new_name", "new_email", "new_phone", "fault_words", "photos"]));
});

describe("a refusal", () => {
  const said = (code: string, params: Record<string, unknown> = {}, wait: number | null = null) => troubleOf(new PublicApiError(code as never, 400, "no", wait ?? undefined, params), "p1");
  it("is told in the page's own terms", () => {
    expect(said("PUBLIC_RATE_LIMITED", {}, 600)).toEqual({ why: "many", seconds: 600 });
    expect(said("PUBLIC_LIMIT_REACHED")).toEqual({ why: "many", seconds: null });
    expect(said("PUBLIC_NETWORK_UNAVAILABLE")).toEqual({ why: "offline" });
    expect(said("PUBLIC_SWITCHED_OFF")).toEqual({ why: "off" });
    expect(said("PUBLIC_UPLOAD_REFUSED", { reason: "too-big" })).toEqual({ why: "photo", id: "p1", problem: "big" });
    expect(said("PUBLIC_UPLOAD_REFUSED", { reason: "cap" })).toEqual({ why: "many", seconds: null });
    expect(said("PUBLIC_WRITE_REFUSED", { column: "new_name" })).toEqual({ why: "value", what: "name" });
    expect(said("PUBLIC_WRITE_REFUSED", { column: "new_email" })).toEqual({ why: "value", what: "contact" });
    expect(said("WHAT_IS_THIS")).toEqual({ why: "other" });
    expect(troubleOf(new Error("x"))).toEqual({ why: "other" });
  });
});

describe("what is sent", () => {
  const REFS = { repairs_drop_offs: { actions: ["create"], limit: 1 }, repairs_settings: { actions: ["read"], limit: 1 } };
  const client = (more: Partial<Record<keyof PublicClient, unknown>>, legal?: unknown) =>
    ({ config: async () => ({ refs: REFS, timezone: "Europe/Berlin", ...(legal === undefined ? {} : { legal }) }), legal: async () => ({ version: 3, publishedAt: null, texts: {} }), ...more }) as unknown as PublicClient;
  const ask: Ask = { key: "k1", kind: "1", fault: "Brakes squeak.", photos: [{ id: "a", blob: new Blob(["x"]), name: "photo-1.jpg" }, { id: "b", blob: new Blob(["y"]), name: "photo-2.jpg" }], at: "2027-03-11T08:00:00.000Z", name: "Amira Said", email: null, phone: "0341 5550 17", language: "en-US" };
  it("is what was typed and nothing more; a photo goes over once", async () => {
    const [ups, rows]: [string[], unknown[]] = [[], []];
    let broken = true;
    const port = await livePublic(client({ upload: async (_r: string, _c: string, _f: Blob, name: string) => (ups.push(name), { id: `id-${name}` }), create: async (_r: string, v: unknown) => {
      if (broken) throw new PublicApiError("PUBLIC_NETWORK_UNAVAILABLE", 0, "gone");
      rows.push(v);
      return { id: 1 };
    } }));
    await expect(port.send(ask)).rejects.toMatchObject({ trouble: { why: "offline" } });
    broken = false;
    await port.send(ask);
    expect(ups).toEqual(["photo-1.jpg", "photo-2.jpg"]);
    expect(rows).toEqual([{ kind_id: "1", fault_words: "Brakes squeak.", slot_at: ask.at, new_name: "Amira Said", language: "en-US", client_key: "k1", new_phone: "0341 5550 17", photos: ["id-photo-1.jpg", "id-photo-2.jpg"] }]);
  });
  it("names the texts that stand now when the shop published new ones meanwhile", async () => {
    const sent: unknown[] = [];
    let version = 3;
    const port = await livePublic(client({ legal: async () => ({ version, publishedAt: null, texts: {} }), create: async (_r: string, v: { terms_version: string }) => {
      sent.push(v.terms_version);
      if (v.terms_version === "3") { version = 4; throw new PublicApiError("LEGAL_VERSION_MOVED", 409, "moved"); }
      return { id: 1 };
    } }, { legalVersion: { repairs_drop_offs: "terms_version" } }));
    await port.send({ ...ask, photos: [] });
    expect(sent).toEqual(["3", "4"]);
  });
  it("stops at a photo that is not taken, and says which", async () => {
    const port = await livePublic(client({ upload: async () => { throw new PublicApiError("PUBLIC_UPLOAD_REFUSED", 422, "no", undefined, { reason: "kind" }); }, create: async () => { throw new Error("never"); } }));
    const failed = await port.send(ask).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(AskError);
    expect((failed as AskError).trouble).toEqual({ why: "photo", id: "a", problem: "kind" });
  });
});
