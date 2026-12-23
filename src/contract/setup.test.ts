/**
 * Set-up on a real Adminium, each as the person who does it, through the very calls the pages make: the five kinds put in, taken
 * out and put back, the price list, the hours, the settings, the team. What a second press, a lost answer, a colleague at
 * the same moment or somebody else's role gets is tried here.
 */
import { parseStaffConfig } from "@adminiumjs/app-kit/staff";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { num, yes } from "../data/rows.ts";
import { KIND_SEEDS } from "../kinds/seeds.ts";
import { liveStaff } from "../staff/live.ts";
import { refusalOf } from "../staff/port.ts";
import { emptyItem, emptyPerson, newDraft, readKinds as readDesk, readProposals, saveDropOff, type Shop as Counter } from "../staff/ports/counter.ts";
import {
  agreedWith, Billed, chooseKinds, hoursOf, leaveKind, ownKey, putInOrder, putTexts, readKinds, readParts, readSettings, readShop, saveHours, saveMember, savePackage, savePart, savePrices, saveSettings, setActive, setCurrency, takeOut, takeUpKind, textsOf, typedNew, typedOf,
  type PackageTyped, type StaffPort,
} from "../staff/ports/setup.ts";
import { putMyself, readMyself, readWishes, sayYes, takeBack, wishFor, WishGone } from "../staff/ports/signin.ts";
import { pageOf } from "../staff/terms.ts";
import { Caller, ENGINES, ok, type Engine } from "../testing/contract-harness.ts";
import { PORT_BASE, shopOn, why, type StaffKey } from "../testing/shop.ts";

const n = (value: unknown) => Number(value ?? 0);
const refused = async (work: Promise<unknown>) => work.then(() => null, (error: unknown) => refusalOf(error));
const status = async (work: Promise<unknown>) => (await refused(work))?.status ?? 200;

describe.skipIf(why !== null)(`set-up${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "setup", PORT_BASE + 96 + i * 4);
      const as = (who: StaffKey): Caller => shop.staff[who].caller;
      const ports = {} as Record<StaffKey, StaffPort>;
      const portFor = async (caller: Caller): Promise<StaffPort> => {
        const load = async () => parseStaffConfig(ok(await caller.get("/apps/repairs/staff/surface-config.json")));
        return liveStaff((await load())!, async () => (await load())?.csrfToken ?? null, caller.fetcher());
      };
      const portOf = (who: StaffKey) => portFor(as(who));
      const kind = async (key: string, port = ports.setup) => (await readKinds(port)).find((k) => k.key === key)!;
      const seed = (key: string) => KIND_SEEDS.find((s) => s.key === key)!;

      beforeAll(async () => {
        // The shop these tests open has two bare kinds; set-up begins without them.
        for (const [key, row] of [["old_bike", shop.at.bike], ["old_phone", shop.at.phone]] as const) await shop.set("kinds", row["id"], { key, active: false });
        for (const who of ["counter", "bench", "priced", "manager", "setup"] as const) ports[who] = await portOf(who);
      }, 120_000);

      describe("the kinds", () => {
        it("are put in once, with all their content, by two people who press twice at once", async () => {
          await Promise.all([takeUpKind(ports.setup, seed("bike")), takeUpKind(ports.setup, seed("bike")), takeUpKind(ports.manager, seed("bike"))]);
          await chooseKinds(ports.setup, KIND_SEEDS.map((s) => s.key));
          await chooseKinds(ports.setup, KIND_SEEDS.map((s) => s.key));
          const kinds = await readKinds(ports.setup);
          expect(kinds.filter((k) => k.active).map((k) => k.key).sort()).toEqual(KIND_SEEDS.map((s) => s.key).sort());
          for (const s of KIND_SEEDS) {
            const k = kinds.filter((one) => one.key === s.key);
            expect(k, s.key).toHaveLength(1);
            const { questions, usual, fields, lists, packages, row } = k[0]!;
            expect([...(usual === null ? [] : [usual]), ...questions].map((q) => q["key"]).sort(), s.key).toEqual(s.questions.map((q) => q.key).sort());
            expect(fields.map((f) => f["key"]), s.key).toEqual(s.fields.map((f) => f.key));
            for (const list of s.checklists) expect(lists.find((l) => l.row["key"] === list.key)!.items.map((c) => [c["key"], yes(c["safety"])]), s.key).toEqual(list.items.map((c) => [c.key, c.safety === true]));
            expect(packages.map((p) => [p["key"], num(p["price"]), n(p["warranty_months"]), n(p["minutes"])]), s.key).toEqual(s.packages.map((p) => [p.key, null, 24, p.minutes]));
            expect(textsOf(row["name"])).toEqual(s.name);
            for (const [flag, on] of Object.entries(s.flags)) expect(yes(row[flag]), `${s.key}.${flag}`).toBe(on);
          }
        });
        it("come back as the shop left them", async () => {
          const { id, questions } = await kind("tailor");
          await putTexts(ports.setup, "kinds", id, { item_word: "Garment" }, "en-US");
          await setActive(ports.setup, "kind_questions", String(questions[0]!["id"]), false);
          await leaveKind(ports.setup, id);
          expect((await kind("tailor")).active).toBe(false);
          expect(await takeUpKind(ports.manager, seed("tailor"))).toBe(id);
          const back = await kind("tailor");
          expect([back.active, textsOf(back.row["item_word"])["en-US"], textsOf(back.row["item_word"])["de-DE"], yes(back.questions[0]!["active"])]).toEqual([true, "Garment", seed("tailor").item_word["de-DE"], false]);
        });
        it("a question sent twice is one question, and moves to its new place", async () => {
          const { id, questions } = await kind("garage");
          const typed = typedNew({ text: "Is it leased?", warnOn: "yes", warning: "Ask the leasing company first." });
          const at = { parent: id, position: questions.length + 1 };
          const [a, b] = await Promise.all([savePart(ports.setup, "kind_questions", typed, "en-US", at), savePart(ports.setup, "kind_questions", typed, "en-US", at)]);
          expect(a["id"]).toBe(b["id"]);
          await savePart(ports.setup, "kind_questions", { ...typedOf(a, "de-DE", "text"), text: "Ist es geleast?", warning: "Erst fragen." }, "de-DE", { id: String(a["id"]) });
          const row = (await ports.setup.row("kind_questions", String(a["id"])))!;
          expect([textsOf(row["text"]), textsOf(row["warning"])]).toEqual([{ "en-US": "Is it leased?", "de-DE": "Ist es geleast?" }, { "en-US": "Ask the leasing company first.", "de-DE": "Erst fragen." }]);
          await putInOrder(ports.setup, "kind_questions", [row, ...questions]);
          expect((await kind("garage")).questions[0]!["id"]).toBe(a["id"]);
          expect(await takeOut(ports.setup, "kind_questions", String(a["id"]))).toEqual({ gone: true });
          expect(await takeOut(ports.setup, "kind_questions", String(a["id"]))).toEqual({ gone: true });
        });
        it("a choice is written with its choices, and a check with what it asks for", async () => {
          const { id, lists } = await kind("appliance");
          const field = await savePart(ports.setup, "kind_fields", typedNew({ text: "Colour", type: "choice", choices: [{ key: "white", label: { "en-US": "White" } }, { key: "none", label: {} }] }), "en-US", { parent: id, position: 90 });
          expect(typedOf((await ports.setup.row("kind_fields", String(field["id"])))!, "en-US", "label").choices).toEqual([{ key: "white", label: { "en-US": "White" } }]);
          const check = await savePart(ports.setup, "checklist_items", typedNew({ text: "Plug", safety: true, needsPhoto: true }), "en-US", { parent: String(lists[0]!.row["id"]), position: 90 });
          expect(typedOf((await ports.setup.row("checklist_items", String(check["id"])))!, "en-US", "text")).toMatchObject({ text: "Plug", safety: true, needsPhoto: true, needsValue: false });
        });
        it("no kind takes a thirteenth field", async () => {
          const { id, fields } = await kind("phone");
          for (let at = fields.length + 1; at <= 12; at += 1) await savePart(ports.setup, "kind_fields", typedNew({ text: `Own ${String(at)}`, type: "text" }), "en-US", { parent: id, position: at });
          expect(await status(savePart(ports.setup, "kind_fields", typedNew({ text: "One more", type: "text" }), "en-US", { parent: id, position: 13 }))).toBeGreaterThanOrEqual(400);
          expect((await kind("phone")).fields).toHaveLength(12);
        });
        it("a hidden field takes no place, and comes back only while there is one", async () => {
          const { id, fields } = await kind("phone");
          const [first] = fields;
          await setActive(ports.setup, "kind_fields", String(first!["id"]), false);
          await savePart(ports.setup, "kind_fields", typedNew({ text: "In its place", type: "text" }), "en-US", { parent: id, position: 13 });
          expect(await refused(setActive(ports.setup, "kind_fields", String(first!["id"]), true))).toMatchObject({ status: 409, code: "BALANCE_EXCEEDED" });
          expect(await refused(savePart(ports.manager, "kind_fields", typedNew({ text: "And more", type: "text" }), "en-US", { parent: id, position: 14 }))).toMatchObject({ code: "BALANCE_EXCEEDED" });
          const now = await kind("phone");
          expect([now.fields.length, now.fields.filter((f) => yes(f["active"])).length, n(now.row["fields_used"])]).toEqual([13, 12, 12]);
        });
      });

      describe("the first item", () => {
        it("is taken in with what set-up put in, and what it used can only be hidden", async () => {
          const bikes = await kind("bike");
          const pack = bikes.packages.find((p) => p["key"] === "small")!;
          await savePrices(ports.setup, [{ id: String(pack["id"]), was: pack, patch: { price: 35 } }], () => undefined);
          const [kinds, [settings]] = await Promise.all([readDesk(ports.counter, "en-US"), ports.counter.rows("settings")]);
          expect(kinds.map((k) => k.key).sort()).toEqual(KIND_SEEDS.map((s) => s.key).sort());
          const desk: Counter = { kinds, settings: settings!, words: { titleOf: (one, k) => `${one.colour ?? ""} ${k.word}`.trim(), battery: "Battery", key: "Key" } };
          const mine = kinds.find((k) => k.key === "bike")!;
          const asked = mine.questions[0]!;
          const draft = await saveDropOff(ports.counter, newDraft(ports.counter, emptyPerson({ name: "Nora Setup", email: "nora.setup@example.com", language: "en-US" }), [emptyItem({ kindId: mine.id, colour: "Red", fault: "It squeaks.", answers: { [asked.id]: "yes" }, first: "package", packageId: String(pack["id"]) })]), desk);
          expect(draft.items[0]!.jobNo).toMatch(/^R-/);
          // Set-up reads no job: Adminium refuses. The manager is told how often.
          expect(await takeOut(ports.setup, "kind_questions", asked.id)).toEqual({ gone: false, used: null });
          expect(await takeOut(ports.manager, "kind_questions", asked.id)).toEqual({ gone: false, used: 1 });
          await setActive(ports.setup, "kind_questions", asked.id, false);
          expect((await shop.rows("job_answers")).filter((a) => String(a["question_id"]) === asked.id)).toHaveLength(1);
          expect((await readDesk(ports.counter, "en-US")).find((k) => k.key === "bike")!.questions.map((q) => q.id)).not.toContain(asked.id);
          expect((await readProposals(ports.counter, settings!)).length).toBeGreaterThan(0);
        });
        it("keeps its price, its steps and its checks when the shop changes them", async () => {
          const job = (await shop.rows("jobs")).at(-1)!;
          const lines = async () => (await shop.rows("job_lines")).filter((l) => l["job_id"] === job["id"]).map((l) => [n(l["price"]), n(l["tax_rate"]), n(l["warranty_months"]), n(l["gross"])]);
          const [before, was] = [await lines(), await shop.row("jobs", job["id"])];
          expect(before.length).toBeGreaterThan(0);
          const bikes = await kind("bike");
          const pack = bikes.packages.find((p) => p["key"] === "small")!;
          expect([await agreedWith(ports.manager, pack), await agreedWith(ports.setup, pack)]).toEqual([1, null]);
          await savePrices(ports.manager, [{ id: String(pack["id"]), was: pack, patch: { price: 45 } }], () => undefined);
          await ports.setup.update("kinds", bikes.id, { has_approval_step: false });
          await saveSettings(ports.setup, { tax_rate: 7 });
          // The job is worked on after that, too.
          await shop.set("jobs", job["id"], { planned_minutes: 45 }, as("bench"));
          const now = await shop.row("jobs", job["id"]);
          expect(await lines()).toEqual(before);
          expect([yes(was["has_approval_step"]), yes(now["has_approval_step"])]).toEqual([true, true]);
          await ports.setup.update("kinds", bikes.id, { has_approval_step: true });
          await saveSettings(ports.setup, { tax_rate: 19 });
        });
      });

      describe("the price list", () => {
        const typed = async (over: Partial<PackageTyped> = {}): Promise<PackageTyped> => ({ key: ownKey(), kindId: (await kind("bike")).id, names: { "en-US": "Wheel true" }, price: 25, from: false, minutes: 20, months: 24, quick: false, part: { title: "Spoke", itemId: null }, ...over });
        it("a package sent twice is one, with its part; changed, it has one part still", async () => {
          const one = await typed();
          const [a, b] = await Promise.all([savePackage(ports.setup, one, "en-US", { position: 50 }), savePackage(ports.setup, one, "en-US", { position: 50 })]);
          expect(a["id"]).toBe(b["id"]);
          const id = String(a["id"]);
          const parts = async () => (await readParts(ports.setup)).get(id) ?? [];
          expect((await parts()).map((p) => textsOf(p["title"])["en-US"])).toEqual(["Spoke"]);
          await savePackage(ports.setup, { ...one, names: { "en-US": "Wheel true", "de-DE": "Laufrad zentrieren" }, months: 36, part: { title: "Speiche", itemId: null } }, "de-DE", { id, parts: await parts() });
          expect((await parts()).map((p) => textsOf(p["title"]))).toEqual([{ "en-US": "Spoke", "de-DE": "Speiche" }]);
          const row = (await ports.setup.row("packages", id))!;
          expect([n(row["price"]), n(row["warranty_months"]), textsOf(row["name"])["de-DE"]]).toEqual([25, 36, "Laufrad zentrieren"]);
          await savePackage(ports.setup, { ...one, part: null }, "en-US", { id, parts: await parts() });
          expect(await parts()).toEqual([]);
        });
        it("no warranty is shorter than 24 months, whoever types it", async () => {
          const id = String((await kind("bike")).packages[0]!["id"]);
          for (const who of [shop.owner, as("manager"), as("setup")]) for (const months of [0, 12, 23]) expect((await shop.change(who, "packages", id, { warranty_months: months })).status).toBe(422);
          expect(n((await ports.setup.row("packages", id))!["warranty_months"])).toBe(24);
        });
        it("a price a colleague changed meanwhile is not written over", async () => {
          const pack = (await kind("bike")).packages.find((p) => p["key"] === "large")!;
          const id = String(pack["id"]);
          await savePrices(ports.manager, [{ id, was: pack, patch: { price: 92 } }], () => undefined);
          const done: string[] = [];
          expect(await refused(savePrices(ports.setup, [{ id, was: pack, patch: { price: 95 } }], (one) => done.push(one)))).toMatchObject({ status: 409, code: "ROW_CHANGED" });
          expect([n((await ports.setup.row("packages", id))!["price"]), done]).toEqual([92, []]);
          await savePrices(ports.setup, [{ id, was: { price: 92 }, patch: { price: 95 } }], (one) => done.push(one));
          expect([n((await ports.setup.row("packages", id))!["price"]), done]).toEqual([95, [id]]);
        });
      });

      describe("the shop", () => {
        it("starts without hours and settings: both are there once after two devices save them", async () => {
          for (const row of await shop.rows("opening_hours")) expect((await shop.owner.delete(`${shop.url("opening_hours")}/${String(row["id"])}`)).status).toBeLessThan(300);
          expect((await shop.owner.delete(`${shop.url("settings")}/${String(shop.at.settings["id"])}`)).status).toBeLessThan(300);
          expect(await readSettings(ports.setup)).toBeNull();
          const week = hoursOf([]).map((d) => (d.day === "mon" ? { ...d, opens: "8.30", closes: "17" } : d));
          await Promise.all([saveHours(ports.setup, week), saveHours(ports.manager, week)]);
          const rows = await ports.setup.rows("opening_hours");
          expect(rows).toHaveLength(7);
          expect(hoursOf(rows).map((d) => [d.day, d.open, d.opens, d.closes])).toEqual([["mon", true, "08:30", "17:00"], ...["tue", "wed", "thu", "fri"].map((d) => [d, true, "09:00", "18:00"]), ["sat", true, "10:00", "14:00"], ["sun", false, "", ""]]);
          await Promise.all([saveSettings(ports.setup, { street: "Musterstraße 12" }), saveSettings(ports.manager, { phone: "0341 0" })]);
          expect((await ports.setup.rows("settings")).map((s) => [s["street"], s["phone"]])).toEqual([["Musterstraße 12", "0341 0"]]);
          expect((await shop.save(shop.owner, "settings", { shop_name: "A second shop" })).status).toBe(409);
          expect((await shop.save(as("manager"), "settings", { shop_name: "A second shop", only: 2 })).status).toBeGreaterThanOrEqual(400);
          await saveSettings(ports.setup, { shop_name: "Speiche & Platine", city: "04229 Leipzig", country: "DE", tax_rate: 19 });
          const settings = await ports.setup.rows("settings");
          expect(settings).toHaveLength(1);
          expect(settings[0]).toMatchObject({ shop_name: "Speiche & Platine", street: "Musterstraße 12" });
          expect(n(settings[0]!["tax_rate"])).toBe(19);
        });
        it("a setting a colleague changed meanwhile is not written over, and another one is no matter", async () => {
          const shown = await readSettings(ports.setup);
          await saveSettings(ports.manager, { phone: "0341 1" }, shown);
          expect(await refused(saveSettings(ports.setup, { phone: "0341 2" }, shown))).toMatchObject({ status: 409, code: "ROW_CHANGED" });
          await saveSettings(ports.setup, { reply_to: "shop@example.com" }, shown);
          expect(await readSettings(ports.setup)).toMatchObject({ phone: "0341 1", reply_to: "shop@example.com" });
        });
        it("somebody new is in the team, and only once after a lost answer", async () => {
          const typed = { name: "Ada Novak", note: "Workshop", atCounter: true, limit: 200, active: true, userId: null };
          const made = await saveMember(ports.setup, typed, null);
          expect((await saveMember(ports.setup, typed, null, true))["id"]).toBe(made["id"]);
          await saveMember(ports.setup, { ...typed, limit: null, active: false }, String(made["id"]));
          expect(await ports.setup.row("staff", String(made["id"]))).toMatchObject({ name: "Ada Novak", phone_answer_limit: null });
        });
        it("is read in one go by whoever sets it up", async () => {
          const now = await readShop(ports.setup);
          expect([now.kinds.filter((k) => k.active).length, now.hours.length, now.team.length > 0, now.settings !== null]).toEqual([5, 7, true, true]);
        });
      });

      describe("whose sign-in is whose name", () => {
        /** Somebody new, with a role and nothing else: no name in the team is theirs. */
        const joins = async (name: string, role: string) => {
          const { roles } = ok(await shop.owner.get<{ roles: { id: string; name: string }[] }>("/api/v1/roles"));
          const email = `${name.toLowerCase().replace(/ /g, ".")}.${engine}@example.com`;
          const { invite, user } = ok(await shop.owner.post<{ invite: { token: string }; user: { id: string } }>("/api/v1/users", { email, name, roleIds: [roles.find((r) => r.name === role)!.id] }), 201);
          const password = `${crypto.randomUUID()}Aa1!`;
          ok(await new Caller(shop.base, { origin: shop.base }).post("/api/v1/auth/password/reset", { token: invite.token, newPassword: password }));
          const caller = new Caller(shop.base, { origin: shop.base });
          await caller.signInToScreens(email, password, "repairs");
          return { id: user.id, caller, port: await portFor(caller) };
        };
        const named = async (name: string) => String((await shop.make("staff", { name, active: true }))["id"]);
        const tied = async (id: string) => (await shop.row("staff", id))["user_id"] ?? null;
        let nora: Awaited<ReturnType<typeof joins>>;
        let otto: Awaited<ReturnType<typeof joins>>;
        let [ada, ben] = ["", ""];
        beforeAll(async () => {
          [nora, otto] = [await joins("Nora New", "Technician"), await joins("Otto Other", "Technician with prices")];
          [ada, ben] = [await named("Ada Free"), await named("Ben Free")];
        }, 120_000);

        it("somebody new wishes for a name, and is tied to nothing by it", async () => {
          expect((await readMyself(nora.port)).team.map((p) => p["name"])).toEqual(expect.arrayContaining(["Ada Free", "Ben Free"]));
          await wishFor(nora.port, ada);
          await wishFor(nora.port, ada);
          expect([await tied(ada), (await shop.rows("sign_in_wishes")).length]).toEqual([null, 1]);
          expect((await shop.rows("sign_in_wishes"))[0]).toMatchObject({ user_id: nora.id, user_name: "Nora New" });
        });
        it("nobody ties themselves, writes a wish in another's name, or changes one", async () => {
          for (const { port, id } of [nora, otto]) {
            expect(await status(port.update("staff", ada, { user_id: id }))).toBe(403);
            expect(await status(port.save("staff", { name: "Me", user_id: id, active: true }))).toBe(403);
          }
          // Sent past the app's own pages: what it says about the sender is refused or not taken.
          const sent = await shop.save(otto.caller, "sign_in_wishes", { staff_id: ben, user_id: nora.id, user_name: "Nora New" });
          const own = (await shop.rows("sign_in_wishes")).filter((w) => String(w["staff_id"]) === ben);
          if (sent.status === 201) expect(own).toMatchObject([{ user_id: otto.id, user_name: "Otto Other" }]);
          else expect([sent.status, own.length]).toEqual([403, 0]);
          for (const w of own) await shop.owner.delete(`${shop.url("sign_in_wishes")}/${String(w["id"])}`);
          const hers = (await shop.rows("sign_in_wishes"))[0]!;
          for (const { caller } of [nora, otto]) expect((await shop.change(caller, "sign_in_wishes", hers["id"], { staff_id: ben })).status).toBe(403);
          expect((await shop.save(nora.caller, "sign_in_wishes", { staff_id: ben })).status, "a second wish").toBe(409);
        });
        it("a wish is read and taken away by its own person and by whoever runs the shop, and by nobody else", async () => {
          const hers = (await shop.rows("sign_in_wishes"))[0]!;
          for (const port of [otto.port, ports.counter, ports.bench]) {
            expect(await port.rows("sign_in_wishes")).toEqual([]);
            expect(await status(port.remove("sign_in_wishes", String(hers["id"])))).toBeGreaterThanOrEqual(400);
          }
          for (const port of [ports.manager, ports.setup]) expect((await readWishes(port)).map((w) => [w.who, w.name, w.taken])).toEqual([["Nora New", "Ada Free", false]]);
          expect(await readWishes(ports.counter)).toEqual([]);
          await wishFor(nora.port, ben);
          await takeBack(nora.port, (await readMyself(nora.port)).wish!);
          expect(await shop.rows("sign_in_wishes")).toEqual([]);
        });
        it("counts with the manager's yes, for one person and one name only", async () => {
          await wishFor(nora.port, ada);
          await wishFor(otto.port, ada);
          const waiting = await readWishes(ports.manager);
          const [hers, his] = [waiting.find((w) => w.who === "Nora New")!, waiting.find((w) => w.who === "Otto Other")!];
          await sayYes(ports.manager, hers.row);
          expect([await tied(ada), (await shop.rows("sign_in_wishes")).length]).toEqual([nora.id, 0]);
          await expect(sayYes(ports.manager, his.row)).rejects.toBeInstanceOf(WishGone);
          // Not by hand either: a sign-in stands behind one name.
          expect(await status(ports.manager.update("staff", ben, { user_id: nora.id }))).toBe(409);
          await wishFor(otto.port, ada).catch(() => undefined);
          const late = (await shop.rows("sign_in_wishes"))[0];
          if (late !== undefined) await expect(sayYes(ports.manager, late)).rejects.toBeDefined();
          expect(await tied(ada)).toBe(nora.id);
        });
        it("and from then on they take a job in their own name", async () => {
          const { jobs } = await shop.dropOff();
          const job = String(jobs[0]!["id"]);
          await nora.port.update("jobs", job, { technician_id: ada });
          expect(String((await shop.row("jobs", job))["technician_id"])).toBe(ada);
        });
        it("the owner ties their own name while setting up, and they and the manager choose among those who sign in", async () => {
          const port = await portFor(shop.owner);
          await putMyself(port, "Olga Owner");
          await putMyself(port, "Olga Owner");
          const mine = (await shop.rows("staff")).filter((p) => p["name"] === "Olga Owner");
          expect(mine.map((p) => p["user_id"])).toEqual([port.me().id]);
          for (const who of [port, ports.manager, ports.setup]) expect((await who.signIns())!.map((p) => p.id)).toEqual(expect.arrayContaining([nora.id, otto.id]));
          await saveMember(ports.manager, { name: "Ben Free", note: "", atCounter: false, limit: null, active: true, userId: otto.id }, ben);
          expect(await tied(ben)).toBe(otto.id);
        });
      });

      describe("what Adminium has set", () => {
        const connection = (values: Record<string, unknown>) => shop.owner.patch(`/api/v1/connections/${shop.connection()}`, values);
        it("the currency is the owner's to set, and nobody else's", async () => {
          ok(await connection({ currency: null }));
          const mine = await portFor(shop.owner);
          expect(await mine.money()).toEqual({ currency: null, mayChange: true });
          const theirs = await portOf("setup");
          expect(await theirs.money()).toEqual({ currency: null, mayChange: false });
          expect((await as("manager").patch(`/api/v1/connections/${shop.connection()}`, { currency: "CHF" })).status).toBeGreaterThanOrEqual(400);
          await setCurrency(mine, "CHF");
          expect([mine.currency(), (await portOf("counter")).currency()]).toEqual(["CHF", "CHF"]);
          await setCurrency(mine, "EUR");
          const { jobs } = await shop.dropOff();
          await shop.make("invoices", { drop_off_id: jobs[0]!["drop_off_id"], buyer_name: "Hanna Vogt" }, { invoice_lines: [{ title: "Chain", quantity: 1, price: 42, tax_rate: 19, with_tax: true }] }, as("counter"));
          await expect(setCurrency(mine, "CHF")).rejects.toBeInstanceOf(Billed);
          expect((await (await portFor(shop.owner)).money()).currency).toBe("EUR");
        });
        it("the page for customers is said to be on only while it answers", async () => {
          // Where the browser stands; Node has no such thing.
          vi.stubGlobal("location", new URL(`${shop.base}/apps/repairs/staff/`));
          const now = async (who: Caller = as("manager")) => pageOf("/apps/repairs/staff/", "/apps/repairs/staff/", shop.base, who.fetcher());
          expect(await now()).toEqual({ state: "on", url: `${shop.base}/apps/repairs/customer/` });
          ok(await shop.owner.put("/api/v1/public-api", { enabled: false }));
          expect((await now()).state).toBe("off");
          ok(await shop.owner.put("/api/v1/public-api", { enabled: true }));
          expect((await now()).state).toBe("on");
          vi.unstubAllGlobals();
        });
        it("everybody hears whether a mail can go out at all", async () => {
          for (const port of [ports.setup, ports.manager]) expect(typeof (await port.mails())).toBe("boolean");
          ok(await as("manager").get("/api/v1/me/notification-prefs"));
        });
        it("the bank account is the shop's and is not told to the bench; the EU form is nobody's to switch here", async () => {
          await saveSettings(ports.manager, { transfer_holder: "Speiche & Platine", transfer_iban: "DE89370400440532013000", transfer_bic: "COBADEFFXXX" });
          expect(await readSettings(ports.setup)).toMatchObject({ transfer_iban: "DE89370400440532013000" });
          expect(Object.keys((await readSettings(ports.bench)) ?? {})).not.toContain("transfer_iban");
          const id = String((await readSettings(ports.setup))!["id"]);
          for (const who of ["manager", "setup"] as const) expect((await shop.change(as(who), "settings", id, { eu_form_on: true })).status, who).toBe(403);
        });
      });

      describe("the roles", () => {
        it("the counter and the bench change none of it", async () => {
          const bikes = await kind("bike");
          const pack = String(bikes.packages[0]!["id"]);
          const settings = String((await readSettings(ports.setup))!["id"]);
          const day = String((await ports.setup.rows("opening_hours"))[0]!["id"]);
          for (const who of ["counter", "bench", "priced"] as const) {
            const port = ports[who];
            const tries: [string, () => Promise<unknown>][] = [
              ["price", () => port.update("packages", pack, { price: 1 })], ["new package", () => port.save("packages", { key: ownKey(), kind_id: bikes.id, name: { "en-US": "Mine" } })], ["kind", () => port.update("kinds", bikes.id, { active: false })],
              ["question", () => port.save("kind_questions", { key: ownKey(), kind_id: bikes.id, text: { "en-US": "Mine?" }, answer: "yes_no" })], ["question gone", () => port.remove("kind_questions", String(bikes.questions[0]!["id"]))],
              ["check", () => port.update("checklist_items", String(bikes.lists[0]!.items[0]!["id"]), { safety: false })], ["settings", () => port.update("settings", settings, { tax_rate: 0 })], ["hours", () => port.update("opening_hours", day, { open: false })],
              ["closed", () => port.save("closures", { from_on: "2027-08-02", to_on: "2027-08-13" })], ["team", () => port.save("staff", { name: "Me", active: true })],
            ];
            for (const [what, work] of tries) expect(await status(work()), `${who}: ${what}`).toBe(403);
          }
          expect([n((await readSettings(ports.setup))!["tax_rate"]), (await kind("bike")).active]).toEqual([19, true]);
        });
        it("whoever only sets up sees no customer, no job and no money", async () => {
          for (const table of ["people", "items", "jobs", "drop_offs", "estimates", "payments", "invoices"]) {
            expect(ports.setup.me().can(table, "read"), table).toBe(false);
            expect((await as("setup").get(`${shop.url(table)}?limit=1`)).status, table).toBe(403);
          }
        });
      });
    });
  });
});
