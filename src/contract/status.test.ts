/**
 * The customer's own page, opened by its link as a stranger's browser opens it: what it shows and what it never shows, an
 * answer line by line, a question, a wish for a call, what a link may not agree to, and when the link ends. Staff hand the
 * link over and note answers through the ports their screens use.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it } from "vitest";

import { liveStaff } from "../staff/live.ts";
import { refusalOf, type StaffPort } from "../staff/port.ts";
import { readToday } from "../staff/ports/counter.ts";
import { askedOf, beginDraft, copyDraft, draftOf, linesOf, noteAnswer, noteCalled, readEstimates, sendEstimate, wordsAsked, writeTo } from "../staff/ports/estimates.ts";
import { ENGINES, ok, type Engine } from "../testing/contract-harness.ts";
import { PORT_BASE, shopOn, why, type Row, type StaffKey } from "../testing/shop.ts";

const n = Number;
const HOME = "https://repairs.example.com";
interface Said { value: string; kind: string }
interface Card { state: "open" | "answered" | "expired"; proof: string; about: Said; version: Said; before: string | null; upTo: string | null; terms: string | null; show: { label: string; value: Said }[]; lines: { title: Said; note: Said | null; marks: Said[]; pictures: string[]; adds: { gross: string } | null }[]; said?: { channel: string; gross: string; lines: { title: string; chosen: boolean }[] } }
interface Page { language: string; status: { title: string; show: { label: string; value: Said }[]; lines: { labels: string[]; rows: (Said | null)[][]; steps: { label: string; state: string }[][] } }; asks: { cards: Card[]; about: { ref: string; label: Said }[]; say: string[] }; pay: { label: string; due: string; online: boolean }[] }

describe.skipIf(why !== null)(`the customer's page${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "status", PORT_BASE + 208 + i * 4);
      const as = (who: StaffKey) => shop.staff[who].caller;
      const ports = {} as Record<"counter" | "bench" | "manager", StaffPort>;
      const mine = async (table: string, jobId: unknown) => (await shop.rows(table)).filter((r) => String(r["job_id"]) === String(jobId));
      /** What a stranger's browser gets for a link, and nothing it is signed in with. */
      const door = async <T,>(path: string, body: object): Promise<{ status: number; body: T }> => {
        const res = await fetch(`${shop.base}/x/status/api/${path}`, { method: "POST", headers: { "content-type": "application/json", origin: HOME }, body: JSON.stringify(body) });
        return { status: res.status, body: (await res.json().catch(() => null)) as T };
      };
      const open = (token: string, language = "en-US") => door<Page>("open", { token, language });
      const page = async (token: string, language?: string): Promise<Page> => {
        const { status, body } = await open(token, language);
        expect(status, JSON.stringify(body)).toBe(200);
        return body;
      };
      const linkTo = async (drop: unknown, port = ports.counter, fresh = false): Promise<string> => {
        const { link } = await port.status.link(String(drop), fresh);
        expect(link.startsWith(`${HOME}/x/status#`)).toBe(true);
        return link.split("#")[1]!;
      };
      const answer = (token: string, card: Card, choices: boolean[], key: string = crypto.randomUUID()) =>
        door<{ ok: boolean; why: string | null; page: Page }>("answer", {
          token, language: "en-US", proof: card.proof, choices, key,
          gross: (card.lines.filter((l) => l.adds !== null).reduce((sum, l, at) => sum + (choices[at] === true ? Math.round(n(l.adds!.gross) * 100) : 0), 0) / 100).toFixed(2),
        });
      /** Somebody a mail really goes to: Adminium writes to no made-up address of example.com. */
      const somebody = (who: string) => shop.person(undefined, { email: `${who}.${engine}@customers.local` });
      /** What reached their mailbox: a mail Adminium calls sent is still on its way there for a moment. */
      const inbox = (who: string, many: number) =>
        shop.until(async () => {
          const got = ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Row[]).filter((m) => JSON.stringify(m["to"]).includes(`${who}.${engine}@`));
          return got.length >= many ? got : undefined;
        }, `${String(many)} mails for ${who}`, 60_000, 1_000);
      const TWO = [{ title: "Rear brake disc", price: 36, urgency: "safety" }, { title: "Chain", price: 42, note: "It has stretched." }];
      const card = (p: Page, at = 0): Card => p.asks.cards.filter((c) => c.state === "open")[at]!;

      beforeAll(async () => {
        await shop.set("settings", shop.at.settings["id"], { online_limit: 200, terms_url: `${HOME}/terms` });
        for (const who of ["counter", "bench", "manager"] as const) {
          const load = async () => parseStaffConfig(ok(await as(who).get("/apps/repairs/staff/surface-config.json")));
          ports[who] = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as(who).fetcher());
        }
      }, 120_000);

      it("a shop with no address on the internet still writes: received, and ready, with the way by phone and no link", async () => {
        ok(await shop.owner.put("/api/v1/settings/email", { publicOrigin: null }));
        const { dropOff, person, jobs } = await shop.dropOff(await somebody("offline"));
        const id = jobs[0]!["id"];
        expect(await ports.counter.status.open()).toBe(false);
        expect(refusalOf(await ports.counter.status.link(String(dropOff["id"])).catch((e: unknown) => e))?.status).toBe(409);
        const sent = (kind: string) => shop.until(async () => (await shop.rows("messages")).find((m) => m["kind"] === kind && String(m["person_id"]) === String(person["id"]) && m["state"] === "sent"), `the mail "${kind}"`, 150_000, 2_000);
        await shop.make("job_lines", { job_id: id, source: "agreed", type: "work", title: "Chain", quantity: 1, price: 42 }, undefined, as("counter"));
        await shop.set("drop_offs", dropOff["id"], { intake_done: true }, as("counter"));
        await sent("received");
        for (const state of ["to_do", "in_work"]) await shop.set("jobs", id, { state }, as("bench"));
        await shop.set("jobs", id, { state: "ready", outcome: "repaired" }, as("bench"));
        await sent("ready");
        const mails = await inbox("offline", 2);
        for (const mail of mails) {
          expect(JSON.stringify(mail)).toContain("0341 0000 42");
          expect(JSON.stringify(mail)).not.toMatch(/x\/status|status_link|\{\{/);
        }
      }, 400_000);

      it("is there once Adminium has an address on the internet, and its link is the counter's and the manager's to hand over", async () => {
        const { dropOff } = await shop.dropOff();
        ok(await shop.owner.put("/api/v1/settings/email", { publicOrigin: HOME }));
        // A page asks once: opened anew, it knows.
        const load = async () => parseStaffConfig(ok(await as("counter").get("/apps/repairs/staff/surface-config.json")));
        ports.counter = liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, as("counter").fetcher());
        expect(await ports.counter.status.open()).toBe(true);
        const token = await linkTo(dropOff["id"]);
        // The same link again: one a drop-off.
        expect(await linkTo(dropOff["id"], ports.manager)).toBe(token);
        expect(refusalOf(await ports.bench.status.link(String(dropOff["id"])).catch((e: unknown) => e))?.status).toBe(403);
        const fresh = await linkTo(dropOff["id"], ports.counter, true);
        expect([(await open(token)).status, (await open(fresh)).status, (await open("x".repeat(32))).status]).toEqual([404, 200, 404]);
      });

      it("says how far each item is and what is asked, in the customer's words, and never whose it is", async () => {
        const who = await shop.person(undefined, { name: "Wilma Nameless", email: `wilma.${engine}@example.com`, phone: "0341 0000 777" });
        const { dropOff, jobs } = await shop.dropOff(who, [{ title_theirs: "Rotes Fahrrad", public_title: "Red bike", check_fee_agreed: 19 }, { title_theirs: "Blaues Fahrrad", public_title: "Blue bike" }]);
        const out = await shop.estimate(jobs[0]!, TWO, { intro: "Bitte einmal ansehen." });
        await shop.set("jobs", jobs[0]!["id"], { state: "waiting_approval" }, as("counter"));
        const p = await page(await linkTo(dropOff["id"]), "de-DE");
        expect([p.language, p.status.title, p.status.show[0]!.value.value]).toEqual(["de-DE", "Ihre Reparatur", dropOff["number"]]);
        expect(p.status.lines.rows.map((r) => r[0]?.value)).toEqual(["Rotes Fahrrad", "Blaues Fahrrad"]);
        expect(p.status.lines.steps.map((s) => s.find((x) => x.state === "now")?.label)).toEqual(["Ihr Kostenvoranschlag", "Angenommen"]);
        const c = card(p);
        expect([c.about.value, c.lines.map((l) => [l.title.value, l.adds?.gross, l.marks.map((m) => m.value)]), c.lines[1]!.note?.value, c.terms]).toEqual(["Rotes Fahrrad", [["Rear brake disc", "36.00", ["Sicherheit"]], ["Chain", "42.00", []]], "It has stretched.", `${HOME}/terms`]);
        // The fee agreed at the drop-off, whatever anybody types; the second item has none, and extra work costs nothing to decline.
        expect(c.show.map((s) => [s.label, s.value.kind === "money" ? Number(s.value.value) : null])).toEqual([["Von der Werkstatt", null], ["Prüfgebühr, wenn Sie ablehnen", 19]]);
        const fees = async (job: Row) => (await shop.rows("estimates")).filter((e) => String(e["job_id"]) === String(job["id"])).map((e) => (e["check_fee"] === null ? null : Number(e["check_fee"])));
        await shop.estimate(jobs[1]!, TWO);
        expect(await fees(jobs[1]!)).toEqual([null]);
        ok(await shop.answer(out, [true, true]), 201);
        await shop.make("estimates", { job_id: jobs[0]!["id"], kind: "extra" }, { estimate_lines: [{ type: "work", title: "Grips", quantity: 1, price: 24, position: 1 }] }, as("counter"));
        expect(await fees(jobs[0]!)).toEqual([19, null]);
        expect([p.asks.say, p.asks.about.map((a) => a.label.value)]).toEqual([["call", "question"], ["Rotes Fahrrad", "Blaues Fahrrad"]]);
        expect(JSON.stringify(p)).not.toMatch(/Wilma|Nameless|0341 0000 777|wilma\.|Red bike|The brakes squeak/);
      });

      it("takes a yes to one line and a no to the other, once, and the shop has the work", async () => {
        const { dropOff, jobs } = await shop.dropOff(await somebody("receipt"));
        const id = jobs[0]!["id"];
        const out = await shop.estimate(jobs[0]!, TWO);
        await shop.set("jobs", id, { state: "waiting_approval" }, as("counter"));
        const token = await linkTo(dropOff["id"]);
        const c = card(await page(token));
        const key = crypto.randomUUID();
        const first = await answer(token, c, [true, false], key);
        expect([first.status, first.body.ok, first.body.why]).toEqual([200, true, null]);
        // The same press again is the same answer; another one is told that it was answered.
        expect((await answer(token, c, [true, false], key)).body.ok).toBe(true);
        expect((await answer(token, c, [true, true])).body).toMatchObject({ ok: false, why: "answered" });
        const [kept, ...more] = await mine("approvals", id);
        expect(more).toEqual([]);
        expect([kept!["channel"], n(kept!["gross"]), n(kept!["lines_yes"]), n(kept!["lines_no"]), kept!["copied_by"], kept!["noted_by"] ?? null, kept!["seal"]]).toEqual(["link", 36, 1, 1, shop.staff.counter.id, null, (await shop.row("estimates", out.estimate["id"]))["seal"]]);
        expect((await shop.row("estimates", out.estimate["id"]))["state"]).toBe("answered");
        expect(first.body.page.asks.cards.map((x) => [x.state, x.said?.gross, x.said?.lines.map((l) => l.chosen)])).toEqual([["answered", "36.00", [true, false]]]);
        const work = await shop.until(async () => { const made = await mine("job_lines", id); return made.length > 0 ? made : undefined; }, "the approved work", 150_000, 1_000);
        expect(work.map((l) => [l["title"], n(l["gross"]), l["source"]])).toEqual([["Rear brake disc", 36, "approved"]]);
        expect((await readToday(ports.counter)).answered).toMatchObject({ yes: 1, lines: 2 });
        const mail = await shop.until(async () => (await shop.rows("messages")).find((m) => m["kind"] === "answer_receipt" && String(m["job_id"]) === String(id) && m["state"] === "sent"), "the receipt of the answer", 150_000, 1_000);
        const [text] = await inbox("receipt", 1);
        expect(JSON.stringify(text)).toContain(`${HOME}/x/status#${token}`);
        expect(mail["error"] ?? null).toBeNull();
        // Nothing is offered to be paid there until the owner has switched payments on.
        const person = await shop.row("people", dropOff["person_id"]);
        ok(await shop.save(as("counter"), "invoices", { drop_off_id: dropOff["id"], person_id: person["id"], buyer_name: person["name"], buyer_address: "Beispielweg 4" }, { invoice_lines: [{ job_line_id: work[0]!["id"], title: work[0]!["title"], quantity: 1, price: 36, tax_rate: 19 }] }), 201);
        expect((await page(token)).pay).toEqual([]);
      }, 260_000);

      it("does not take an answer to an older version, nor agrees to more than the shop lets a link agree to", async () => {
        const { dropOff, jobs } = await shop.dropOff();
        const one = await shop.estimate(jobs[0]!, TWO);
        const token = await linkTo(dropOff["id"]);
        const old = card(await page(token));
        const next = await shop.estimate(jobs[0]!, [{ title: "New fork", price: 180 }, { title: "Fit the fork", price: 45 }], { replaces_id: one.estimate["id"] });
        const late = await answer(token, old, [true, true]);
        expect([late.body.ok, late.body.why, await mine("approvals", jobs[0]!["id"])]).toEqual([false, "newer", []]);
        const now = card(late.body.page);
        expect([now.version.value, now.upTo]).toEqual(["2", "200.00"]);
        expect((await answer(token, now, [true, true])).body).toMatchObject({ ok: false, why: "call" });
        // The counter may: the customer is there.
        const read = (await readEstimates(ports.counter, String(jobs[0]!["id"]), "en-US"))!;
        await noteAnswer(ports.counter, { estimate: askedOf(read)!, chosen: new Map(linesOf(read, askedOf(read)).map((l) => [String(l["id"]), true])), how: "counter", name: "Lena Krause", staffId: null, message: "", signature: null }, crypto.randomUUID());
        expect((await mine("approvals", jobs[0]!["id"])).map((a) => [a["channel"], n(a["gross"]), String(a["estimate_id"])])).toEqual([["counter", 225, String(next.estimate["id"])]]);
      });

      it("shows the photo beside its line, in the first version and in the next, to nobody without the link", async () => {
        const { dropOff, jobs } = await shop.dropOff();
        const id = String(jobs[0]!["id"]);
        const read = async () => (await readEstimates(ports.counter, id, "en-US"))!;
        const send = async () => { const r = await read(); await sendEstimate(ports.counter, { read: r, draft: draftOf(r)! }); };
        await beginDraft(ports.counter, await read(), [{ type: "work", title: "Brake disc", price: 36, position: 1 }, { type: "work", title: "Chain", price: 42, position: 2 }], crypto.randomUUID());
        const first = await read();
        const line = String(linesOf(first, draftOf(first))[0]!["id"]);
        const png = new Blob([Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"))], { type: "image/png" });
        await ports.counter.update("estimate_lines", line, { photos: [await ports.counter.upload("estimate_lines", "photos", png, "disc.png", line)] });
        await send();
        const token = await linkTo(dropOff["id"]);
        const photo = async (): Promise<[string, number]> => {
          const [disc, chain] = card(await page(token)).lines;
          expect([disc!.pictures.length, chain!.pictures.length]).toEqual([1, 0]);
          const got = await fetch(`${shop.base}/x/status/api/file`, { method: "POST", headers: { "content-type": "application/json", origin: HOME }, body: JSON.stringify({ token, handle: disc!.pictures[0] }) });
          expect(got.headers.get("content-type")).toMatch(/^image\//);
          return [disc!.pictures[0]!, got.status];
        };
        const [handle, status] = await photo();
        expect(status).toBe(200);
        const { dropOff: other } = await shop.dropOff();
        expect((await door("file", { token: await linkTo(other["id"]), handle })).status).toBe(404);
        const sent = await read();
        await copyDraft(ports.counter, sent, askedOf(sent)!, crypto.randomUUID(), async (url) => (await as("counter").fetcher()(url)).blob());
        await send();
        expect((await photo())[1]).toBe(200);
      });

      it("staff note an answer to the right one of two items that are alike in all a card shows", async () => {
        const { jobs } = await shop.dropOff(null, [{ title_theirs: "City bike" }, { title_theirs: "City bike" }]);
        for (const job of jobs) await shop.estimate(job, TWO);
        const second = jobs.map((j) => j["id"]).sort((a, b) => n(a) - n(b))[1];
        const read = (await readEstimates(ports.counter, String(second), "en-US"))!;
        await noteAnswer(ports.counter, { estimate: askedOf(read)!, chosen: new Map(linesOf(read, askedOf(read)).map((l, at) => [String(l["id"]), at === 0])), how: "phone", name: "Lena Krause", staffId: null, message: "", signature: null }, crypto.randomUUID());
        const answers = await Promise.all(jobs.map(async (j) => [String(j["id"]) === String(second), (await mine("approvals", j["id"])).length]));
        expect(answers.sort()).toEqual([[false, 0], [true, 1]]);
      });

      it("a question and a wish for a call come to the counter's day whatever the job does, and each is settled by its own word", async () => {
        const { dropOff, jobs } = await shop.dropOff();
        await shop.estimate(jobs[0]!, TWO);
        const token = await linkTo(dropOff["id"]);
        const about = (await page(token)).asks.about[0]!.ref;
        const id = String(jobs[0]!["id"]);
        const need = async () => (await readToday(ports.counter)).needs.find((x) => String(x.job["id"]) === id);
        expect((await door("say", { token, language: "en-US", about, kind: "call", key: crypto.randomUUID() })).status).toBe(200);
        expect((await need())?.kind).toBe("call");
        expect((await door("say", { token, language: "en-US", about, kind: "question", text: "Is it still safe?", key: crypto.randomUUID() })).status).toBe(200);
        const asks = (await need())!;
        expect([asks.kind, wordsAsked(asks.approval)]).toEqual(["question", "Is it still safe?"]);
        await writeTo(ports.counter, id, "Yes, for a week.", asks.approval);
        // The call is still wanted.
        const wish = (await need())!;
        expect([wish.kind, n((await shop.row("jobs", id))["questions_open"])]).toEqual(["call", 0]);
        await noteCalled(ports.counter, wish.approval, "Called back, as they asked.");
        expect([await need(), n((await shop.row("jobs", id))["wants_word"])]).toEqual([undefined, 0]);
        // Later they ask again: what was settled before hides nothing.
        // MySQL keeps a moment to the whole second, so "later" is a few seconds here, not the same one.
        await shop.later(shop.now() + 5_000);
        expect((await door("say", { token, language: "en-US", about, kind: "call", key: crypto.randomUUID() })).status).toBe(200);
        expect((await need())?.kind).toBe("call");
        expect((await shop.rows("estimates")).filter((e: Row) => String(e["job_id"]) === id).map((e) => e["state"])).toEqual(["sent"]);
      });

      it("says that a repair was cancelled, and ends thirty days after the last item left", async () => {
        const { dropOff, jobs } = await shop.dropOff();
        const token = await linkTo(dropOff["id"]);
        await shop.set("jobs", jobs[0]!["id"], { state: "voided", void_reason: "Written twice" }, as("manager"));
        await shop.until(async () => ((await shop.row("drop_offs", dropOff["id"]))["state"] === "closed" ? true : undefined), "the drop-off to close", 150_000, 2_000);
        const after = await page(token);
        // Their page is open for a while yet, and what they write there is on the counter's day.
        expect((await door("say", { token, language: "en-US", about: after.asks.about[0]!.ref, kind: "question", text: "Where is my bell?", key: crypto.randomUUID() })).status).toBe(200);
        expect((await readToday(ports.counter)).needs.map((x) => String(x.job["id"]))).toContain(String(jobs[0]!["id"]));
        expect(after.status.lines.steps[0]!.some((s) => s.state === "stopped" && s.label === "Repair cancelled")).toBe(true);
        await shop.later(shop.now() + 31 * 86_400_000);
        expect((await open(token)).status).toBe(404);
      }, 260_000);
    });
  });
});
