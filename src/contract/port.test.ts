/**
 * The staff screens' own port on a real Adminium, as the people who use it: a screen is built on the sample, so what the port
 * sends must be what Adminium takes.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadStaffConfig } from "@adminiumjs/app-kit/staff";

import { checksByKind } from "../kinds/checks.ts";
import { handOver, newProgress, readHanding } from "../staff/ports/counter.ts";
import { enter } from "../staff/enter.ts";
import { liveStaff } from "../staff/live.ts";
import { refusalOf, type StaffPort } from "../staff/port.ts";
import { staff } from "../staff/state.ts";
import { publishedOf, termsOf } from "../staff/terms.ts";
import { ENGINES, ok, type Engine } from "../testing/contract-harness.ts";
import { PORT_BASE, shopOn, why, type StaffKey } from "../testing/shop.ts";

const refusal = (what: Promise<unknown>) => what.then(() => null, (error: unknown) => refusalOf(error)?.code ?? String(error));

describe.skipIf(why !== null)(`the port of the screens${why === null ? "" : `, skipped: ${why}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "port", PORT_BASE + 144 + i * 4);
      const portOf = async (who: StaffKey): Promise<StaffPort> => {
        const fetchImpl = shop.staff[who].caller.fetcher();
        const load = () => loadStaffConfig({ hosted: true, base: "/apps/repairs/staff/", pathname: "/apps/repairs/staff/", fetch: fetchImpl });
        const config = await load();
        if (config === null) throw new Error("no staff config");
        return liveStaff(config, async () => (await load())?.csrfToken ?? null, fetchImpl);
      };
      afterEach(() => vi.unstubAllGlobals());

      it("knows the team by name as soon as somebody comes in", async () => {
        await enter(await portOf("bench"));
        expect(staff.get().team).toHaveLength(5);
        expect(staff.get().person).toBe(String(shop.staff.bench.row["id"]));
      });
      it("takes a job once: whoever is second is told", async () => {
        const { jobs } = await shop.dropOff();
        const id = String(jobs[0]!["id"]);
        const [one, two] = [await portOf("bench"), await portOf("priced")];
        const free = { technician_id: null };
        const both = await Promise.all([refusal(one.update("jobs", id, { technician_id: shop.staff.bench.row["id"] }, undefined, free)), refusal(two.update("jobs", id, { technician_id: shop.staff.priced.row["id"] }, undefined, free))]);
        expect(both.filter((r) => r === null)).toHaveLength(1);
        expect(both.filter((r) => r !== null)).toEqual(["ROW_CHANGED"]);
      });
      it("takes a job back from Ready at the counter, saying what it takes back", async () => {
        const { jobs } = await shop.dropOff();
        const id = String(jobs[0]!["id"]);
        const counter = await portOf("counter");
        const ready = await counter.update("jobs", id, { state: "ready", outcome: "not_repairable" });
        expect(ready["state"]).toBe("ready");
        expect(await refusal(counter.update("jobs", id, { state: "in_work" }))).not.toBe(null);
        expect((await counter.update("jobs", id, { state: "in_work" }, ready))["state"]).toBe("in_work");
      });
      it("saves a job with its checks, and Repaired waits for them", async () => {
        const list = await shop.make("checklists", { kind_id: shop.at.phone["id"], key: "after", name: { "en-US": "After" }, when: "after" }, { checklist_items: [{ key: "screen", text: { "en-US": "Screen" } }] });
        expect(list["id"]).toBeDefined();
        const counter = await portOf("counter");
        const checks = (await checksByKind(counter))(String(shop.at.phone["id"]));
        expect(checks).toHaveLength(1);
        const someone = await shop.person();
        const taken = await counter.save("drop_offs", { person_id: someone["id"], state: "arrived", source: "counter" }, { children: { jobs: [{ kind_id: shop.at.phone["id"], fault: "It is dark", public_title: "Phone", children: { job_checks: checks } }] }, clientKey: crypto.randomUUID() });
        expect(taken["taken_in_by"]).toBe("Counter person");
        const [job] = await counter.rows("jobs", { where: [{ column: "drop_off_id", op: "eq", value: taken["id"] }] });
        expect(Number(job!["open_checks"])).toBe(1);
        const bench = await portOf("bench");
        await bench.update("jobs", String(job!["id"]), { state: "in_work" }).catch(() => undefined);
        expect(await refusal(bench.update("jobs", String(job!["id"]), { state: "ready", outcome: "repaired" }))).toBe("STATE_MOVE_REFUSED");
        const [check] = await bench.rows("job_checks", { where: [{ column: "job_id", op: "eq", value: job!["id"] }] });
        await bench.update("job_checks", String(check!["id"]), { result: "ok" });
        const now = (await bench.row("jobs", String(job!["id"])))!;
        expect(Number(now["open_checks"])).toBe(0);
        expect((await bench.update("jobs", String(job!["id"]), { state: "ready", outcome: "repaired" }))["state"]).toBe("ready");
      });
      it("a job with a safety check that is not all right is Repaired only once the customer is told, and is handed over with those words", async () => {
        const kind = shop.at.bike["id"];
        const list = await shop.make("checklists", { kind_id: kind, key: "after", name: { "en-US": "After" }, when: "after" }, { checklist_items: [{ key: "brakes", text: { "en-US": "Brake test" }, safety: true }] });
        const [item] = (await shop.rows("checklist_items")).filter((i) => String(i["checklist_id"]) === String(list["id"]));
        const { jobs } = await shop.dropOff(null, [{ children: { job_checks: [{ checklist_item_id: item!["id"], when: "after" }] } }]);
        const id = String(jobs[0]!["id"]);
        const bench = await portOf("bench");
        await bench.update("jobs", id, { state: "checking" });
        const [check] = await bench.rows("job_checks", { where: [{ column: "job_id", op: "eq", value: id }] });
        await bench.update("job_checks", String(check!["id"]), { result: "not_ok" });
        const ready = () => bench.update("jobs", id, { state: "ready", outcome: "repaired" });
        expect(await refusal(ready())).toBe("STATE_MOVE_REFUSED");
        await bench.update("job_checks", String(check!["id"]), { told: true, note: "Told by phone, wants it back as it is" });
        const said = (await bench.rows("job_checks", { where: [{ column: "id", op: "eq", value: check!["id"] }] }))[0]!;
        expect(said["told_at"]).toBeTruthy();
        expect(said["told_by"]).toBeTruthy();
        // Looked at again and still not all right: the customer hears of it again.
        await bench.update("job_checks", String(check!["id"]), { result: "not_ok", told: false });
        expect(await refusal(ready())).toBe("STATE_MOVE_REFUSED");
        await bench.update("job_checks", String(check!["id"]), { told: true });
        expect((await ready())["state"]).toBe("ready");
        // The counter does not hand it over in silence, and the technician's words are there to be read.
        const counter = await portOf("counter");
        const h = (await readHanding(counter, id))!;
        expect(h.unsafe.get(id)).toMatchObject([{ note: "Told by phone, wants it back as it is" }]);
        expect(await refusal(counter.save("handovers", { job_id: id, proof: "slip", old_parts: "none" }))).toBeTruthy();
        const words = "Not safe: Brake test";
        await handOver(counter, h, { jobs: h.jobs, way: null, receipt: "", reason: "", staffId: null, isCustomer: true, collectedBy: "", proof: "slip", oldParts: "none", signature: null, feeTitle: "", back: [], told: new Map([[id, [words]]]) }, newProgress());
        expect((await readHanding(counter, id))!.handover).toMatchObject({ safety_note: words });
      });
      it("an item that goes back as it came asks for the checks on arrival too, however it ended", async () => {
        const [item] = (await shop.rows("checklist_items")).filter((i) => i["key"] === "brakes");
        const { jobs } = await shop.dropOff(null, [{ children: { job_checks: [{ checklist_item_id: item!["id"], when: "before" }] } }]);
        const id = String(jobs[0]!["id"]);
        const bench = await portOf("bench");
        await bench.update("jobs", id, { state: "checking" });
        const [check] = await bench.rows("job_checks", { where: [{ column: "job_id", op: "eq", value: id }] });
        await bench.update("job_checks", String(check!["id"]), { result: "not_ok" });
        for (const outcome of ["declined", "not_repairable", "returned_as_is"]) expect(await refusal(bench.update("jobs", id, { state: "ready", outcome })), outcome).toBe("STATE_MOVE_REFUSED");
        await bench.update("job_checks", String(check!["id"]), { told: true, note: "By phone" });
        expect((await bench.update("jobs", id, { state: "ready", outcome: "declined" }))["state"]).toBe("ready");
        const counter = await portOf("counter");
        expect((await readHanding(counter, id))!.unsafe.get(id)).toMatchObject([{ note: "By phone" }]);
        expect(await refusal(counter.save("handovers", { job_id: id, proof: "slip", old_parts: "none" }))).toBeTruthy();
      });
      it("the same press sent again makes one customer and one item", async () => {
        const counter = await portOf("counter");
        const key = crypto.randomUUID();
        const send = () => counter.save("people", { name: "Twice Pressed", email: `twice.${engine}@example.com` }, { clientKey: key });
        const [first, second] = [await send(), await send()];
        expect(second["id"]).toBe(first["id"]);
        const itemKey = crypto.randomUUID();
        const item = () => counter.save("items", { person_id: first["id"], kind_id: shop.at.bike["id"], public_name: "Bike" }, { clientKey: itemKey });
        expect((await item())["id"]).toBe((await item())["id"]);
      });
      it("reads the shop's terms as its customers do, and notes their version on a drop-off", async () => {
        const fetchImpl = shop.staff.counter.caller.fetcher();
        vi.stubGlobal("location", { origin: shop.base, pathname: "/apps/repairs/staff/today" });
        const read = () => termsOf("/apps/repairs/staff/", "/apps/repairs/staff/today", fetchImpl);
        const published = () => publishedOf("/apps/repairs/staff/", "/apps/repairs/staff/today", fetchImpl);
        expect(await read()).toBeNull();
        expect(await published()).toEqual([]);
        ok(await shop.owner.put("/api/v1/legal/apps/repairs/drafts/terms", { body: "SAMPLE terms of the shop.", language: "en-US" }));
        const { data } = ok(await shop.owner.post<{ data: { number: number } }>("/api/v1/legal/apps/repairs/publish"));
        expect(await read()).toEqual({ version: String(data.number), body: "SAMPLE terms of the shop.", language: "en-US" });
        expect(await published()).toEqual(["terms"]);
        ok(await shop.owner.put("/api/v1/legal/apps/repairs/drafts/legal_notice", { body: "SAMPLE imprint.", language: "en-US" }));
        expect(await published()).toEqual(["terms"]);
        ok(await shop.owner.post("/api/v1/legal/apps/repairs/publish"));
        expect(await published()).toEqual(["terms", "legal_notice"]);
        const { dropOff } = await shop.dropOff();
        expect((await shop.row("drop_offs", dropOff["id"]))["terms_version"]).toBeTruthy();
      });
    });
  });
});
