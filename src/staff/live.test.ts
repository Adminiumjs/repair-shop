import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StaffConfig } from "@adminiumjs/app-kit/staff";
import { liveStaff } from "./live.ts";

const config = {
  connectionId: "c1", installId: "i1", csrfToken: "t", timezone: "UTC", timezoneSource: "operator", serverTimezone: "UTC", currency: "EUR", now: null, user: null, secondFactorNeeded: false,
  tables: { jobs: "repairs_jobs" },
} as unknown as StaffConfig;
const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const refused = (status: number, code: string, headers: Record<string, string> = {}) => answer(status, { error: { code, message: "No." } }, headers);
/** A server that answers saves with these, one after the other. */
const port = (answers: (() => Response)[]) => {
  let saves = 0;
  const fetchImpl = vi.fn((_url: unknown, init?: RequestInit) => Promise.resolve((init?.method ?? "GET") === "GET" ? answer(200, { data: [] }) : answers[Math.min(saves++, answers.length - 1)]!()));
  return { staff: liveStaff(config, () => Promise.resolve("t"), fetchImpl as unknown as typeof fetch), saves: () => saves };
};
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("a save on a busy minute waits as long as Adminium asks and is sent again", async () => {
  const { staff, saves } = port([() => refused(429, "RATE_LIMITED", { "retry-after": "20" }), () => answer(200, { data: { id: 7, state: "sent" } })]);
  const made = staff.update("jobs", "7", { state: "sent" });
  await vi.advanceTimersByTimeAsync(19_000);
  expect(saves()).toBe(1);
  await vi.advanceTimersByTimeAsync(2_000);
  expect((await made)["id"]).toBe("7");
  expect(saves()).toBe(2);
});
it("two saves at one moment: the one the database took back is sent again", async () => {
  const { staff, saves } = port([() => answer(409, { error: { code: "WRITE_CONFLICT", message: "Try again.", details: { retry: true } } }), () => answer(200, { data: { id: 7, state: "sent" } })]);
  const made = staff.update("jobs", "7", { state: "sent" });
  await vi.advanceTimersByTimeAsync(400);
  expect([(await made)["id"], saves()]).toEqual(["7", 2]);
  // What somebody else changed meanwhile is not sent over their words.
  const no = port([() => refused(409, "WRITE_CONFLICT")]);
  await expect(no.staff.update("jobs", "7", { state: "sent" })).rejects.toMatchObject({ code: "WRITE_CONFLICT" });
  expect(no.saves()).toBe(1);
});
it("gives up after the third time, and never repeats a save refused for another reason", async () => {
  const busy = port([() => refused(429, "RATE_LIMITED", { "retry-after": "1" })]);
  const one = expect(busy.staff.update("jobs", "7", { state: "sent" })).rejects.toMatchObject({ status: 429 });
  await vi.advanceTimersByTimeAsync(5_000);
  await one;
  expect(busy.saves()).toBe(3);
  const no = port([() => refused(409, "STATE_MOVE_REFUSED")]);
  await expect(no.staff.update("jobs", "7", { state: "sent" })).rejects.toMatchObject({ code: "STATE_MOVE_REFUSED" });
  expect(no.saves()).toBe(1);
});
