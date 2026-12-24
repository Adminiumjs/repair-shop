/**
 * What a stranger may do on the shop's page for customers, with its browser key and nothing else: through the page's own
 * port, and past it, straight at the doors. And the people of the shop who answer what was asked.
 */
import { createPublicClient, newClientKey, PublicApiError, type PublicClient } from "@adminiumjs/public-client";
import { describe, expect, it } from "vitest";

import { AskError, type Ask, type PublicPort, type Trouble } from "../data/public/port.ts";
import { livePublic, refOf } from "../data/public/live.ts";
import { wordsIn } from "../data/rows.ts";
import { KEY } from "../manifest/build.ts";
import { Caller, ENGINES, ok, skinBundle, type Engine } from "../testing/contract-harness.ts";
import { ADMIN, DAY, HOUR, MINUTE, PORT_BASE, shopOn, why, type Row } from "../testing/shop.ts";

/** Adminium writes to no address on example.com. These go no further than the test's own mail sink. */
const MAILBOX = "customers.local";

interface Mail { subject: string; text: string; html: string; to: unknown }
interface Said { status: number; code: string | undefined; column: unknown; body: unknown }
/** A picture of one white dot. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==", "base64");
const blob = (bytes: Uint8Array | string, type = "image/png") => new Blob([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], { type });
/** Thursday, Friday, Sunday of the week the shop opens in, at the shop's opening. */
const [THURSDAY, FRIDAY, SUNDAY] = ["2027-03-11T08:00:00.000Z", "2027-03-12T08:00:00.000Z", "2027-03-14T08:00:00.000Z"];

describe.skipIf(why !== null)(`the page for customers${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "slot", PORT_BASE + 112 + i * 4);
      const door = async <T = Record<string, unknown>>(query = "") => ok(await new Caller(shop.base).get<T>(`/apps/${KEY}/customer/surface-config.json${query}`));
      let key = "";
      const stranger = async (): Promise<PublicClient> => {
        key ||= (await door<{ publishableKey: string }>()).publishableKey;
        return createPublicClient({ baseUrl: shop.base, publishableKey: key, humanCheck: { claim: true }, fetch: ((url: string, init: RequestInit = {}) => { const headers = new Headers(init.headers); headers.set("origin", shop.base); return fetch(url, { ...init, headers }); }) as typeof fetch })!;
      };
      const page = async (): Promise<PublicPort> => livePublic(await stranger());
      /** One visitor may ask five times an hour: the next hour begins. */
      const nextHour = () => shop.later(shop.now() + HOUR + MINUTE);
      const raw = async (method: string, path: string, body?: unknown, more: Record<string, string> = {}): Promise<Said> => {
        await stranger();
        const res = await fetch(`${shop.base}/api/v1/public/${path}`, { method, headers: { authorization: `Bearer ${key}`, origin: shop.base, ...(body === undefined ? {} : { "content-type": "application/json" }), ...more }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        const text = await res.text();
        const parsed = (() => { try { return JSON.parse(text) as { error?: { code?: string; details?: Row; params?: Row } }; } catch { return text; } })();
        const error = typeof parsed === "string" ? undefined : parsed.error;
        return { status: res.status, code: error?.code, column: (error?.details ?? error?.params)?.["column"], body: parsed };
      };
      const refs = async () => (await (await stranger()).config()).refs;
      const createRef = async () => refOf(await refs(), "drop_offs", (r) => r.actions.includes("create"))!;
      let n = 0;
      const values = (more: Row = {}): Row => {
        n += 1;
        return { kind_id: String(shop.at.bike["id"]), fault_words: "Brakes squeak.", slot_at: THURSDAY, new_name: "Amira Said", new_email: `amira.${String(n)}.${engine}@${MAILBOX}`, language: "en-US", client_key: newClientKey(), ...more };
      };
      /** Asks at the door itself, with the human check done. */
      const at = async (row: Row): Promise<{ id: unknown } | { code: string; column: unknown }> => {
        try {
          return (await (await stranger()).create(await createRef(), row)) as { id: unknown };
        } catch (error) {
          if (error instanceof PublicApiError) return { code: error.code, column: error.params["column"] };
          throw error;
        }
      };
      const ask = (more: Partial<Ask> = {}): Ask => {
        n += 1;
        return { key: newClientKey(), kind: String(shop.at.bike["id"]), fault: "Brakes squeak.", photos: [], at: THURSDAY, name: "Amira Said", email: `amira.${String(n)}.${engine}@${MAILBOX}`, phone: null, language: "en-US", ...more };
      };
      const trouble = (what: Promise<unknown>): Promise<Trouble | null> => what.then(() => null, (error: unknown) => { if (error instanceof AskError) return error.trouble; throw error; });
      const requests = () => shop.rows("drop_offs");
      const latest = async (): Promise<Row> => (await requests()).sort((a, b) => Number(b["id"]) - Number(a["id"]))[0]!;
      const mails = async (to: string): Promise<Mail[]> => ((await (await fetch(`${shop.server().sink}/messages`)).json()) as Mail[]).filter((m) => JSON.stringify(m.to).toLowerCase().includes(to.toLowerCase()));
      /** Waits until so many mails have come, and says what became of the messages when they do not. */
      const arrived = async (to: string, count: number): Promise<Mail[]> => {
        try {
          return await shop.until(async () => { const got = await mails(to); return got.length >= count ? got : undefined; }, `${String(count)} mail(s) to ${to}`, 60_000, 500);
        } catch (error) {
          const rows = (await shop.rows("messages")).map((m) => [m["kind"], m["to_address"], m["state"], m["due_at"], m["skip_reason"], m["error"]]);
          throw new Error(`${String(error)}: ${JSON.stringify(rows.slice(-8))}`, { cause: error });
        }
      };

      it("opens these doors to a stranger, and no other", async () => {
        const all = Object.entries(await refs()).map(([ref, r]) => [ref.replace(/^repairs_/, "").replace(/_\d+$/, "").replace("_availability", ""), r.kind === "availability" ? "days" : [...r.actions].sort().join("+")].join(": ")).sort();
        expect(all).toEqual(["closures: read", "drop_offs: create", "drop_offs: days", "kind_questions: read", "kinds: read", "opening_hours: read", "settings: read"]);
        const names = Object.keys(await refs());
        for (const table of Object.keys(shop.ids())) {
          for (const ref of [table, `repairs_${table}`]) {
            if (names.includes(ref)) continue;
            const said = await raw("GET", `records/${encodeURIComponent(ref)}`);
            expect([403, 404], ref).toContain(said.status);
          }
        }
        const create = await createRef();
        const { id } = (await at(values())) as { id: unknown };
        expect(id).toBeDefined();
        for (const path of [`records/${create}`, `records/${create}/${String(id)}`, `records/${create}?limit=1&select=new_name`, `files/${create}/${String(id)}/photos`]) expect([400, 403, 404, 405], path).toContain((await raw("GET", path)).status);
        for (const method of ["PATCH", "PUT", "DELETE"]) expect([400, 403, 404, 405], method).toContain((await raw(method, `records/${create}/${String(id)}`, { values: { state: "booked" } })).status);
        expect(await shop.row("drop_offs", id)).toMatchObject({ state: "requested", new_name: "Amira Said" });
        // The staff's own doors know no browser key.
        for (const path of [shop.url("drop_offs"), shop.url("people"), "/api/v1/bootstrap"]) expect((await fetch(`${shop.base}${path}`, { headers: { authorization: `Bearer ${key}` } })).status, path).toBe(401);
      }, 180_000);

      it("reads only what the page shows, however it is asked", async () => {
        await shop.set("settings", shop.at.settings["id"], { hours_text: "Mon to Fri 9:00–18:00" });
        const settings = refOf(await refs(), "settings", (r) => r.actions.includes("read"))!;
        const [row] = (await (await stranger()).list<Row>(settings)).data;
        expect(Object.keys(row!).sort()).toEqual(["city", "hours_text", "id", "page_look", "phone", "reply_to", "shop_name", "slots_online", "street", "weeks_ahead"]);
        for (const query of ["select=tax_rate", "select=*", "tax_rate=19", "filter=tax_rate:eq:19", "filter[tax_rate]=19", "where[tax_rate][eq]=19", "sort=slots_a_day", "order=-slots_a_day", "search=209", "include=staff", "expand=jobs"]) {
          const said = await raw("GET", `records/${settings}?${query}`);
          expect(JSON.stringify(said.body), query).not.toMatch(/tax_rate"|slots_a_day"|invoice_first|"209"|209/);
        }
        await shop.make("closures", { from_on: "2027-03-16", to_on: "2027-03-16", reason: "Inventory day", active: true });
        await shop.make("closures", { from_on: "2027-03-17", to_on: "2027-03-17", reason: "Not said yet", active: false });
        await shop.make("closures", { from_on: "2027-01-04", to_on: "2027-01-08", reason: "Long over", active: true });
        const closures = refOf(await refs(), "closures", (r) => r.actions.includes("read"))!;
        const shut = (await (await stranger()).list<Row>(closures)).data;
        expect(shut.map((c) => c["reason"])).toEqual(["Inventory day"]);
        expect(Object.keys(shut[0]!).sort()).toEqual(["from_on", "reason", "to_on"]);
        const [gone, hidden] = [await shop.make("kinds", { key: "lamp", name: { "en-US": "Lamps" }, item_word: { "en-US": "Lamp" }, plural: { "en-US": "Lamps" }, active: false }), await shop.make("kind_questions", { kind_id: shop.at.bike["id"], key: "inside", text: { "en-US": "For the bench only" }, answer: "text", online: false, active: true })];
        await shop.make("kind_questions", { kind_id: shop.at.bike["id"], key: "ebike", text: { "en-US": "E-bike?" }, answer: "yes_no", online: true, active: true });
        const offer = await (await page()).offer();
        expect(offer.kinds.map((k) => k.key)).toEqual(["bike", "phone"]);
        expect(offer.kinds[0]!.questions.map((q) => wordsIn(q.text, "en-US"))).toEqual(["E-bike?"]);
        const kinds = refOf(await refs(), "kinds", (r) => r.actions.includes("read"))!;
        const questions = refOf(await refs(), "kind_questions", (r) => r.actions.includes("read"))!;
        for (const [ref, id] of [[kinds, gone["id"]], [questions, hidden["id"]]] as const) expect((await raw("GET", `records/${ref}/${String(id)}`)).status).toBe(404);
      }, 180_000);

      it("says of each day whether it is free, full or closed, and never how many places are left", async () => {
        for (let k = 0; k < 6; k += 1) await shop.make("drop_offs", { person_id: (await shop.person())["id"], state: "booked", source: "phone", slot_at: FRIDAY }, undefined, shop.staff.counter.caller);
        const days = await (await page()).days();
        expect(days).toHaveLength(42);
        const of = (day: string) => days.find((d) => d.day === day)!;
        expect(["2027-03-11", "2027-03-12", "2027-03-14", "2027-03-16", "2027-03-17"].map((d) => [of(d).state, of(d).reason])).toEqual([["free", null], ["full", null], ["closed", null], ["closed", "Inventory day"], ["free", null]]);
        expect([of("2027-03-11").at, of("2027-03-13").at, of("2027-03-14").at].map((x) => x && new Date(x).toISOString())).toEqual([THURSDAY, "2027-03-13T09:00:00.000Z", null]);
        // The day the clocks change is a Sunday; the Monday after opens an hour earlier by the sun.
        expect(new Date(of("2027-03-29").at!).toISOString()).toBe("2027-03-29T07:00:00.000Z");
        const ref = refOf(await refs(), "drop_offs", (r) => r.kind === "availability")!;
        const told = await raw("GET", `availability/${ref}?from=2027-03-10&days=7`);
        expect(told.status).toBe(200);
        expect(JSON.stringify(told.body)).not.toMatch(/left|remaining|capacity|count|taken|used|"\d"|person|Customer|staff/i);
        expect([400, 422]).toContain((await raw("GET", `availability/${ref}?from=2027-03-10&days=400`)).status);
      }, 180_000);

      it("takes a request as a request, answers with nothing about it, and writes to them once", async () => {
        await nextHour();
        const a = ask({ email: `once.${engine}@${MAILBOX}`, photos: [{ id: "one", blob: blob(PNG), name: "photo-1.png" }] });
        const port = await page();
        await port.send(a);
        const row = await latest();
        expect(row).toMatchObject({ state: "requested", source: "online", channel: "mail", new_name: "Amira Said", new_email: `once.${engine}@${MAILBOX}`, new_phone: null, fault_words: "Brakes squeak.", person_id: null, language: "en-US" });
        expect(new Date(String(row["slot_at"])).toISOString()).toBe(THURSDAY);
        expect(JSON.stringify(row["photos"])).toMatch(/file_\w{20}/);
        // Pressed again after the line broke: the same request, not a second one, and no second mail.
        const before = (await requests()).length;
        await port.send(a);
        expect((await requests()).length).toBe(before);
        const [mail] = await arrived(`once.${engine}@`, 1);
        expect(mail!.text).toContain("Thursday, March 11, 2027");
        expect(mail!.text).not.toMatch(/Amira|Brakes/);
        expect(mail!.text).not.toMatch(/€|\bEUR\b/);
        expect(mail!.text).toMatch(/not a booking/i);
        await new Promise((r) => setTimeout(r, 2_000));
        expect(await mails(`once.${engine}@`)).toHaveLength(1);
        // Only what the page may know comes back.
        expect(Object.keys((await at(values())) as object)).toEqual(["id"]);
      }, 180_000);

      it("writes to nobody who left a phone number", async () => {
        await (await page()).send(ask({ email: null, phone: "0341 5550 17" }));
        expect(await latest()).toMatchObject({ new_phone: "0341 5550 17", new_email: null, state: "requested" });
        await new Promise((r) => setTimeout(r, 3_000));
        const { id } = await latest();
        const written = (await shop.rows("messages")).filter((m) => m["drop_off_id"] === id);
        expect(written.filter((m) => m["to_address"] !== null || m["state"] === "sent"), JSON.stringify(written)).toEqual([]);
      }, 120_000);

      it("takes nothing from a sender but the form's own fields", async () => {
        await nextHour();
        const before = (await requests()).length;
        const person = await shop.person();
        const more: Row[] = [
          { state: "booked" }, { state: "arrived" }, { source: "counter" }, { person_id: String(person["id"]) }, { number: "D-0001" }, { channel: "sms" }, { signed_name: "Amira" },
          { reach_email: "other@example.com" }, { created_at: "2020-01-01T00:00:00Z" }, { keep_from: "2099-01-01" }, { slot_remind_at: THURSDAY }, { may_start: 1 }, { id: "1" }, { no_such_column: "x" },
        ];
        for (const extra of more) {
          const said = await at(values(extra));
          expect("code" in said ? said.code : "taken", JSON.stringify(extra)).toMatch(/^PUBLIC_(WRITE|COLUMN|FIELD|VALUE)/);
        }
        const create = await createRef();
        const withRows = await raw("POST", `records/${create}`, { values: values(), children: { jobs: [{ values: { fault: "x" } }] } });
        expect(withRows.status).toBeGreaterThanOrEqual(400);
        expect((await requests()).length).toBe(before);
      }, 180_000);

      it("needs the kind, the fault, a day and a name", async () => {
        await nextHour();
        const before = (await requests()).length;
        for (const [column, said] of [["kind_id", "kind_id"], ["fault_words", "fault_words"], ["slot_at", "slot_at"], ["new_name", "new_name"]] as const) {
          for (const empty of [undefined, null, ""]) expect(await at(values({ [column]: empty })), `${column} ${String(empty)}`).toMatchObject({ column: said });
        }
        // Neither a mail address nor a phone number: nobody could answer it.
        for (const none of [undefined, null, ""]) for (const phone of [undefined, null, ""]) expect(await at(values({ new_email: none, new_phone: phone })), `${String(none)} ${String(phone)}`).toMatchObject({ column: "new_email" });
        await nextHour();
        const port = await page();
        expect(await trouble(port.send(ask({ name: "Win at www.example.com" })))).toEqual({ why: "value", what: "name" });
        expect(await at(values({ new_name: "Call 0900 123456" }))).toMatchObject({ column: "new_name" });
        // A kind that is not there, and one the shop took off its page.
        for (const id of ["999999", String((await shop.rows("kinds")).find((k) => k["key"] === "lamp")!["id"])]) expect(await at(values({ kind_id: id })), id).toEqual({ code: "PUBLIC_WRITE_REFUSED", column: "kind_id" });
        // Longer than the form lets anybody type, and what is no address or no day.
        for (const [column, value] of [["fault_words", "x".repeat(1001)], ["item_words", "x".repeat(161)], ["new_name", "x".repeat(161)], ["new_phone", "1".repeat(41)], ["new_email", "not a mail address"]] as const) {
          expect(await at(values({ [column]: value })), column).toMatchObject({ column });
        }
        expect(await at(values({ slot_at: "whenever" }))).toMatchObject({ code: "PUBLIC_WRITE_REFUSED" });
        expect((await requests()).length).toBe(before);
      }, 180_000);

      it("asks a person's browser for a small sum first, and stops a flood", async () => {
        await nextHour();
        const create = await createRef();
        expect(await raw("POST", `records/${create}`, { values: values() })).toMatchObject({ status: 403, code: "PUBLIC_PROOF_REQUIRED" });
        expect(await raw("POST", `records/${create}`, { values: values() }, { "x-adminium-proof": "made.up" })).toMatchObject({ status: 403 });
        const port = await page();
        // One person: twice a day, however they spell their address.
        const same = `flood.${engine}@${MAILBOX}`;
        await port.send(ask({ email: same }));
        await port.send(ask({ email: `Flood.${engine}+two@${MAILBOX}` }));
        expect(await trouble(port.send(ask({ email: `flood.${engine}+three@${MAILBOX}` })))).toMatchObject({ why: "many" });
        // One visitor: five times an hour, whoever they say they are.
        for (let k = 0; k < 3; k += 1) await port.send(ask());
        const sixth = await trouble(port.send(ask()));
        expect(sixth).toMatchObject({ why: "many" });
        await nextHour();
        await port.send(ask());
      }, 180_000);

      it("takes four photos, as pictures, of ten megabytes", async () => {
        await nextHour();
        const [client, create] = [await stranger(), await createRef()];
        const up = (what: Blob, name: string) => client.upload(create, "photos", what, name).then((r) => r.id, (error: unknown) => { if (error instanceof PublicApiError) return { code: error.code, reason: error.params["reason"], status: error.status }; throw error; });
        expect(await up(blob("<script>alert(1)</script>", "image/png"), "x.png")).toMatchObject({ code: "PUBLIC_UPLOAD_REFUSED", reason: "kind" });
        expect(await up(blob('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', "image/svg+xml"), "x.svg")).toMatchObject({ reason: "kind" });
        expect(await up(blob("%PDF-1.4 not a picture", "application/pdf"), "x.pdf")).toMatchObject({ reason: "kind" });
        // Refused by its length before it is read: a sender still sending may only see the line cut.
        const big = await up(blob(Buffer.concat([PNG, Buffer.alloc(10_485_761)])), "big.png");
        expect(["PUBLIC_UPLOAD_REFUSED", "PUBLIC_NETWORK_UNAVAILABLE"], JSON.stringify(big)).toContain((big as { code: string }).code);
        expect(await trouble((await page()).send(ask({ photos: [{ id: "bad", blob: blob("no picture"), name: "photo-1.png" }] })))).toMatchObject({ why: "photo", id: "bad", problem: "kind" });
        const ids: string[] = [];
        for (let k = 0; k < 5; k += 1) ids.push((await up(blob(PNG), `photo-${String(k + 1)}.png`)) as string);
        expect(ids.every((id) => typeof id === "string"), JSON.stringify(ids)).toBe(true);
        expect(await at(values({ photos: ids }))).toHaveProperty("code");
        expect(await at(values({ photos: ids.slice(0, 4) }))).toHaveProperty("id");
        // A file belongs to one request; one of somebody else's, or none at all, is not taken.
        expect(await at(values({ photos: [ids[0]!] }))).toHaveProperty("code");
        expect(await at(values({ photos: ["a-file-of-nobody"] }))).toHaveProperty("code");
        const doc = await up(blob(PNG), "photo-9.png");
        expect([401, 403, 404]).toContain((await fetch(`${shop.base}/api/v1/files/${String(doc)}`)).status);
        await expect(client.upload(create, "signature", blob(PNG), "s.png")).rejects.toMatchObject({ code: "PUBLIC_UPLOAD_REFUSED" });
        const proofless = await fetch(`${shop.base}/api/v1/public/uploads?ref=${create}&column=photos&name=x.png`, { method: "POST", headers: { authorization: `Bearer ${key}`, origin: shop.base, "content-type": "image/png" }, body: new Uint8Array(PNG) });
        expect(proofless.status).toBe(403);
      }, 240_000);

      it("lets two ask for the last place, and the counter gives it once", async () => {
        await nextHour();
        const day = "2027-03-18T08:00:00.000Z";
        for (let k = 0; k < 5; k += 1) await shop.make("drop_offs", { person_id: (await shop.person())["id"], state: "booked", source: "phone", slot_at: day }, undefined, shop.staff.counter.caller);
        const [one, two] = [await page(), await page()];
        const pair = [ask({ at: day }), ask({ at: day })];
        await Promise.all([one.send(pair[0]!), two.send(pair[1]!)]);
        const rows = (await requests()).filter((r) => pair.some((a) => a.email === r["new_email"]));
        expect(rows.map((r) => r["state"])).toEqual(["requested", "requested"]);
        // Neither holds it: the day still says free.
        expect((await one.days()).find((d) => d.day === "2027-03-18")!.state).toBe("free");
        const counter = shop.staff.counter.caller;
        const confirmed = await Promise.all(rows.map((r) => shop.change(counter, "drop_offs", r["id"], { state: "booked" })));
        expect(confirmed.map((r) => r.status).sort()).toEqual([200, 409]);
        expect((await one.days()).find((d) => d.day === "2027-03-18")!.state).toBe("full");
        const lost = rows[confirmed.findIndex((r) => r.status === 409)]!;
        ok(await shop.change(counter, "drop_offs", lost["id"], { state: "declined", reason: "That day is full by now." }));
        // Declined, they hear it; their place never counted.
        const told = await arrived(String(lost["new_email"]), 2);
        expect(told.some((m) => m.text.includes("That day is full by now.")), JSON.stringify(told.map((m) => m.text))).toBe(true);
      }, 180_000);

      it("keeps a wish for a full, a closed or a past day a wish: it books nothing", async () => {
        await nextHour();
        const counter = shop.staff.counter.caller;
        for (const [name, day] of [["full", FRIDAY], ["closed", SUNDAY], ["past", "2027-03-02T08:00:00.000Z"]] as const) {
          const said = await at(values({ slot_at: day }));
          expect(said, name).toHaveProperty("id");
          const id = (said as { id: unknown }).id;
          expect((await shop.row("drop_offs", id))["state"], name).toBe("requested");
          // The counter may still let somebody come on a day the shop is shut, but never one too many.
          if (name === "full") expect((await shop.change(counter, "drop_offs", id, { state: "booked" })).status).toBe(409);
        }
      }, 180_000);

      it("is answered by the counter and the manager; the bench sees no way to reach anybody", async () => {
        await nextHour();
        const { counter, manager, bench, priced, setup } = shop.staff;
        const made: unknown[] = [];
        for (let k = 0; k < 3; k += 1) made.push(((await at(values({ slot_at: "2027-03-19T08:00:00.000Z" }))) as { id: unknown }).id);
        for (const who of [bench, priced]) {
          const seen = await shop.row("drop_offs", made[0], who.caller);
          expect(Object.keys(seen).filter((c) => /new_|needs_mail|reach_|owner|signature|signed_name/.test(c))).toEqual([]);
          expect((await shop.change(who.caller, "drop_offs", made[0], { state: "booked" })).status).toBe(403);
        }
        expect((await setup.caller.get(`${shop.url("drop_offs")}?limit=1`)).status).toBe(403);
        expect((await shop.change(counter.caller, "drop_offs", made[0], { state: "booked" })).status).toBe(200);
        expect((await shop.change(manager.caller, "drop_offs", made[1], { state: "declined", reason: "We are full that day." })).status).toBe(200);
        // Without a word why, nobody is turned away.
        expect((await shop.change(counter.caller, "drop_offs", made[2], { state: "declined" })).status).toBeGreaterThanOrEqual(400);
      }, 180_000);

      it("takes nothing while the shop keeps the page off, and says where to call", async () => {
        await nextHour();
        const [create, reads] = [await createRef(), await refs()];
        await shop.set("settings", shop.at.settings["id"], { slots_online: false });
        // Adminium looks at a shop's switch again after a moment.
        await shop.later(shop.now() + MINUTE);
        try {
          // What the shop says of itself can still be read; nothing of anybody is among it.
          for (const [ref, r] of Object.entries(reads)) {
            const said = await raw("GET", r.kind === "availability" ? `availability/${ref}?from=2027-03-10&days=7` : `records/${ref}`);
            expect(JSON.stringify(said.body), ref).not.toMatch(/new_|person|Amira|@customers/);
          }
          const count = (await requests()).length;
          expect(await at(values())).toMatchObject({ code: "PUBLIC_SWITCHED_OFF" });
          const client = await stranger();
          await expect(client.upload(create, "photos", blob(PNG), "x.png")).rejects.toBeInstanceOf(PublicApiError);
          const port = await page();
          expect(await port.shop()).toMatchObject({ open: false, name: "Speiche & Platine", phone: "0341 0000 42" });
          // When somebody answers the phone is on the page still.
          expect((await port.offer()).hours.length).toBeGreaterThan(4);
          expect(await trouble(port.send(ask()))).toEqual({ why: "off" });
          expect((await requests()).length).toBe(count);
        } finally {
          await shop.set("settings", shop.at.settings["id"], { slots_online: true });
          await shop.later(shop.now() + MINUTE);
        }
        expect(await (await page()).shop()).toMatchObject({ open: true });
      }, 180_000);

      it("shows the shop's own legal texts, and each request says which stood then", async () => {
        const at2 = `?connectionId=${shop.connection()}`;
        const port = await page();
        expect((await port.legal()).texts).toEqual({});
        for (const [kind, body] of [["privacy", "What we keep.\n\n- Your name"], ["legal_notice", "Speiche & Platine"]]) ok(await shop.owner.put(`/api/v1/legal/apps/${KEY}/drafts/${kind}${at2}`, { body }));
        const published = await shop.owner.post(`/api/v1/legal/apps/${KEY}/publish${at2}`, {});
        expect(published.status, JSON.stringify(published.body).slice(0, 600)).toBe(200);
        // A page that was open meanwhile sends all the same.
        await nextHour();
        await port.send(ask());
        const legal = await (await page()).legal();
        expect(legal.version).toBe(1);
        expect(Object.keys(legal.texts).sort()).toEqual(["notice", "privacy"]);
        expect(legal.texts.privacy!.body).toContain("What we keep.");
        await (await page()).send(ask());
        expect(String((await latest())["terms_version"])).toMatch(/1/);
      }, 180_000);

      it("stands in a frame on the shop's own website only", async () => {
        const site = "https://radhaus.example";
        ok(await shop.owner.post("/api/v1/privacy/websites", { lines: [site] }));
        const policy = async (path: string) => {
          const res = await fetch(`${shop.base}/apps/${KEY}/customer${path}`);
          return { status: res.status, csp: res.headers.get("content-security-policy") ?? "", old: res.headers.get("x-frame-options") };
        };
        const framed = await policy("/?frame=1");
        expect(framed.status).toBe(200);
        expect(framed.csp).toContain(site);
        expect(framed.old).toBeNull();
        for (const path of ["/", "/legal/privacy?frame=1", "/legal/privacy"]) expect((await policy(path)).csp, path).not.toContain(site);
        expect((await door<{ frameOrigins?: string[] }>("?frame=1")).frameOrigins).toEqual([site]);
        expect((await door<{ frameOrigins?: string[] }>()).frameOrigins).toBeUndefined();
      }, 120_000);

      it("wears the shop's own skin, never one that breaks what a skin may do", async () => {
        const wear = async (skin: ReturnType<typeof skinBundle>) => {
          const kept = await shop.owner.post(`/api/v1/add-ons/upload?expectedSha512=${encodeURIComponent(skin.integrity)}`, skin.buffer);
          expect([200, 201], JSON.stringify(kept.body).slice(0, 800)).toContain(kept.status);
          ok(await shop.owner.post("/api/v1/add-ons", { key: skin.key, version: skin.version, attachTo: [KEY], connectionId: shop.connection() }));
          return (await door<{ skin?: { key: string; base: string } }>()).skin;
        };
        const worn = await wear(skinBundle());
        expect(worn?.key).toBe("local-harbour-skin");
        const after = await wear(skinBundle({ key: "local-broken-skin", edit: (s) => s.slots["footer"]!.c.push({ t: "link", to: "javascript:alert(1)", text: "{phoneText}" }) }));
        expect(after?.key).toBe("local-harbour-skin");
      }, 180_000);

      it("forgets who asked when they say so, and by itself when nothing came of it", async () => {
        await nextHour();
        const [leaving, staying] = [`leaving.${engine}@${MAILBOX}`, `staying.${engine}@${MAILBOX}`];
        const ids: unknown[] = [];
        for (const email of [leaving, staying]) ids.push(((await at(values({ new_email: email }))) as { id: unknown }).id);
        ok(await shop.owner.post("/api/v1/privacy/erase", { address: leaving, confirm: leaving }));
        const gone = await shop.row("drop_offs", ids[0]);
        expect([gone["new_name"], gone["new_email"]]).toEqual([null, null]);
        expect(JSON.stringify(await requests())).not.toContain(leaving);
        // What is left of it can still be answered, though nobody is reached any more.
        expect(await shop.set("drop_offs", ids[0], { state: "declined", reason: "Erased" }, shop.staff.counter.caller)).toMatchObject({ state: "declined", new_email: null });
        // The night after the ninetieth day.
        const made = Date.parse(String((await shop.row("drop_offs", ids[1]))["created_at"]));
        const night = new Date(made + 91 * DAY).toISOString().slice(0, 10);
        await shop.later(Date.parse(`${night}T02:59:30Z`));
        // Ninety days on, the owner signs in again.
        await shop.owner.signIn(ADMIN.email, ADMIN.password);
        expect((await shop.row("drop_offs", ids[1]))["new_email"]).toBe(staying);
        await shop.until(async () => ((await shop.row("drop_offs", ids[1]))["new_email"] === null ? true : undefined), "the night's clearing", 150_000, 2_000);
        const empty = await shop.row("drop_offs", ids[1]);
        expect(["new_name", "new_email", "new_phone", "item_words", "fault_words"].map((c) => empty[c] ?? null)).toEqual([null, null, null, null, null]);
      }, 300_000);
    });
  });
});
