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

/** What was sent, and the answers of the pages that draw papers, one after the other. */
const papers = (answers: (() => Response)[]) => {
  const sent: unknown[] = [];
  let at = 0;
  const fetchImpl = vi.fn((url: unknown, init?: RequestInit) => {
    sent.push([String(url), init?.body === undefined ? null : JSON.parse(String(init.body))]);
    return Promise.resolve(answers[Math.min(at++, answers.length - 1)]!());
  });
  return { staff: liveStaff({ ...config, tables: { jobs: "repairs_jobs", invoices: "repairs_invoices" } } as unknown as StaffConfig, () => Promise.resolve("t"), fetchImpl as unknown as typeof fetch), sent };
};
const drawn = (original: object | null = { format: "zugferd", profile: "en16931", madeAt: 1 }) => ({ printUrl: "/api/v1/documents/d1/print", document: { original } });
it("asks what an invoice nobody has saved would lack, with its lines", async () => {
  const lacks = { code: "customer-city", about: "customer", text: { "en-US": "The town is missing." } };
  const { staff, sent } = papers([() => answer(200, { reasons: [lacks], hints: [] })]);
  expect(await staff.check("invoice", "invoices", { buyer_name: "Muster GmbH" }, { invoice_lines: [{ title: "Service" }] })).toEqual({ reasons: [lacks], hints: [] });
  expect(sent).toEqual([["/api/v1/apps/repairs/documents/check", { kind: "invoice", ref: "invoices", values: { buyer_name: "Muster GmbH" }, children: { invoice_lines: [{ values: { title: "Service" } }] } }]]);
});
it("waits for an original that is being made, and has none where a paper is only drawn", async () => {
  const being = () => refused(409, "DOCUMENT_BEING_MADE");
  const { staff } = papers([being, () => answer(200, drawn())]);
  const got = staff.original("invoice", "invoices", "7");
  await vi.advanceTimersByTimeAsync(1_500);
  expect(await got).toBe("/api/v1/documents/d1/print");
  expect(await papers([() => answer(200, drawn(null))]).staff.original("invoice", "invoices", "7")).toBeNull();
  expect(await papers([() => refused(409, "FEATURE_OFF")]).staff.original("invoice", "invoices", "7")).toBeNull();
  expect(await papers([() => refused(422, "DOCUMENT_NOT_DRAWN")]).staff.original("invoice", "invoices", "7")).toBeNull();
  const held = papers([() => answer(422, { error: { code: "DOCUMENT_NOT_DRAWN", message: "No.", details: { reasons: [{ code: "x", text: { "en-US": "x" } }] } } })]);
  await expect(held.staff.original("invoice", "invoices", "7")).rejects.toMatchObject({ code: "DOCUMENT_NOT_DRAWN" });
});
