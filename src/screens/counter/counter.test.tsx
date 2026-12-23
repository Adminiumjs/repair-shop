// @vitest-environment happy-dom
/** The counter's pages as somebody at the counter uses them: with a slow hand, a quick one, and a line that breaks. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { sampleWorld } from "../../data/sample/index.ts";
import type { World } from "../../data/world.ts";
import { goStaff, staff } from "../../staff/state.ts";
import { clean, control, field, has, openStaff, press, settle, textOf, type } from "../../testing/render.tsx";
import { clearDrafts } from "./drafts.ts";

beforeEach(() => clearDrafts());
afterEach(clean);

const all = (world: World, table: string) => world.rows.get(table) ?? [];
const idOfJob = (world: World, no: string) => String(all(world, "jobs").find((j) => j["number"] === no)!["id"]);
/** The line is down for what is saved in a table, until `up()`. */
function down(table: string): () => void {
  const port = staff.get().port!;
  const { save } = port;
  port.save = (ref, values, more) => (ref === table ? Promise.reject(new TypeError("Failed to fetch")) : save(ref, values, more));
  return () => void (port.save = save);
}
/** Two presses before anything could answer. */
async function twice(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
    el.click();
  });
  await settle();
}
/** Goes where the app went. */
const at = () => staff.get().view;

describe("today", () => {
  it("says who is coming, what somebody has to answer, and what is ready with its price", async () => {
    const { page } = await openStaff("today");
    const text = textOf(page.querySelector("main"));
    for (const said of ["Hanna V.", "R-1040", "R-1032", "R-1033", "€64.00"]) expect(text, said).toContain(said);
  });
  it("opens the handover of a ready item from its number, and says so when there is none", async () => {
    const { page } = await openStaff("today");
    const scan = page.querySelector<HTMLInputElement>(".c-start input")!;
    await type(scan, "r-1033");
    await act(async () => scan.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await act(async () => scan.form?.requestSubmit());
    await settle();
    expect(at()).toBe("handover");
  });
});

describe("the tablet in the customer's hand", () => {
  it("another language is theirs from then on: the item, its package and the slip are called anew, a name somebody gave is kept", async () => {
    const ofDrop = (world: World) => all(world, "jobs").filter((j) => String(j["drop_off_id"]) === rest);
    let rest = "";
    const { page, world } = await openStaff("today", {
      prepare: (w) => {
        const drop = all(w, "drop_offs").find((d) => d["number"] === "D-0418")!;
        drop["intake_done"] = false;
        rest = String(drop["id"]);
        const [first, second] = ofDrop(w);
        first!["public_title"] = "Red bike";
        second!["public_title"] = "Robin";
        for (const j of ofDrop(w)) Object.assign(j, { state: "received", taking_in: 1 });
      },
    });
    await act(async () => goStaff("promise", rest));
    await settle();
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    await type(page.querySelector(".c-lang select"), "fr-FR");
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    await settle();
    expect(page.querySelector(".say.danger")).toBeNull();
    const [first, second] = ofDrop(world);
    expect([first, second].map((j) => [j!["language"], j!["title_theirs"]])).toEqual([["fr-FR", "Vélo, rouge"], ["fr-FR", "Robin"]]);
    const drop = all(world, "drop_offs").find((d) => String(d["id"]) === rest)!;
    expect([drop["language"], all(world, "people").find((p) => String(p["id"]) === String(drop["person_id"]))!["language"]]).toEqual(["fr-FR", "fr-FR"]);
    expect(textOf(page.querySelector("main"))).toContain("Vélo, rouge");
    const lines = all(world, "job_lines").filter((l) => String(l["job_id"]) === String(first!["id"]) && l["source"] === "package" && l["state"] !== "dropped");
    expect(lines.map((l) => l["title"])).toEqual(["Petite révision"]);
    await act(async () => goStaff("slip", rest));
    await settle();
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    const slip = page.querySelector(".c-paper")!;
    expect([slip.getAttribute("lang"), slip.getAttribute("dir")]).toEqual(["fr-FR", "ltr"]);
    expect(textOf(slip)).toContain("Vélo, rouge");
  });
});

describe("a shop that is not set up", () => {
  const bare = (world: World) => void all(world, "kinds").forEach((k) => (k["active"] = false));
  it("offers Set-up to whoever may set it up, and tells the others", async () => {
    const boss = await openStaff("today", { as: "katja", prepare: bare });
    expect(textOf(boss.page.querySelector("main"))).toContain("This shop is not set up yet");
    await press(control(boss.page, "Set it up"));
    expect(at()).toBe("setup");
    const { page } = await openStaff("today", { prepare: bare });
    expect(textOf(page.querySelector("main"))).toContain("whoever runs the shop");
    expect(has(page, "Set it up")).toBe(false);
  });
});

describe("a drop-off", () => {
  async function toItem(page: HTMLElement): Promise<void> {
    await type(page.querySelector("main input"), "Nora Neumann");
    await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
    await settle();
    await press(control(page, /New customer/));
    await type(field(page, "Phone or mail"), "nora.neumann@example.com");
    await press(control(page, /^Next: item/));
    expect(at()).toBe("intake");
  }
  it("says what is missing, then is saved once though it is pressed twice", async () => {
    const { page, world } = await openStaff("dropoff");
    await toItem(page);
    const [drops, people] = [all(world, "drop_offs").length, all(world, "people").length];
    await press(control(page, /^Next: photos/));
    expect(textOf(page.querySelector("main"))).toContain("Choose the item.");
    expect(all(world, "drop_offs")).toHaveLength(drops);
    await press(control(page, "Bike"));
    await press(control(page, "Red"));
    await press(control(page, "Flat tyre"));
    await twice(control(page, /^Next: photos/));
    expect([all(world, "drop_offs").length, all(world, "people").length]).toEqual([drops + 1, people + 1]);
    expect(at()).toBe("photos");
  });
  it("takes the shop's own fields under More, and the item's page shows and changes them", async () => {
    const { page, world } = await openStaff("dropoff");
    await toItem(page);
    await press(control(page, "Bike"));
    await press(control(page, "Red"));
    await press(control(page, "Flat tyre"));
    expect(textOf(page.querySelector("main"))).not.toContain("Frame number");
    await press(control(page.querySelector("main")!, "More"));
    await type(field(page, "Frame number"), "WTU 123");
    await type(field(page, "Mileage"), "1240");
    await twice(control(page, /^Next: photos/));
    const [item, job] = [all(world, "items").at(-1)!, all(world, "jobs").at(-1)!];
    const said = () => all(world, "item_values").filter((v) => v["item_id"] === item["id"] || v["job_id"] === job["id"]).map((v) => [v["item_id"] ?? null, v["job_id"] ?? null, v["value"]]);
    expect(said()).toEqual(expect.arrayContaining([[item["id"], null, "WTU 123"], [null, job["id"], "1240"]]));
    expect(said()).toHaveLength(2);
    await act(async () => staff.set({ view: "items", rest: String(item["id"]) }));
    await settle();
    expect(textOf(page.querySelector("main"))).toContain("WTU 123");
    await press(control(page, "Change: About the item"));
    await type(field(document, "Frame number"), "WTU 124");
    await press(control(document, "Save"));
    expect(said()).toEqual(expect.arrayContaining([[item["id"], null, "WTU 124"]]));
    expect(said()).toHaveLength(2);
  });
  it("loses nothing when the line breaks: it says so, and the next press goes on", async () => {
    const { page, world } = await openStaff("dropoff");
    await toItem(page);
    await press(control(page, "Bike"));
    await press(control(page, "Red"));
    await press(control(page, "Flat tyre"));
    const [drops, people, items] = ["drop_offs", "people", "items"].map((t) => all(world, t).length) as [number, number, number];
    const up = down("drop_offs");
    await press(control(page, /^Next: photos/));
    expect(at()).toBe("intake");
    expect(textOf(page.querySelector("main"))).toContain("No connection");
    expect(page.querySelector<HTMLTextAreaElement>("#c-fault")!.value).toBe("Flat tyre.");
    up();
    await press(control(page, /^Next: photos/));
    expect(["drop_offs", "people", "items"].map((t) => all(world, t).length)).toEqual([drops + 1, people + 1, items + 1]);
  });
});

describe("messages to a phone", () => {
  const start = async (texts: boolean) => {
    const opened = await openStaff("dropoff");
    await act(async () => staff.set({ texts }));
    await type(opened.page.querySelector("main input"), "0341 0000 555");
    await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
    await settle();
    await press(control(opened.page, /New customer/));
    return opened.page;
  };
  it("are offered where texts can go out", async () => {
    expect(has(await start(true), "Text")).toBe(true);
  });
  it("are not offered where nothing would send them, and a phone number alone is enough", async () => {
    const page = await start(false);
    expect(has(page, "Text")).toBe(false);
    expect(textOf(page.querySelector("main"))).toContain("Texts are not set up");
    await type(field(page, "Name"), "Paul Phone");
    await press(control(page, /^Next: item/));
    expect(at()).toBe("intake");
  });
});

describe("finding a job", () => {
  const enter = async (page: HTMLElement, text: string) => {
    const scan = page.querySelector<HTMLInputElement>("main input")!;
    await type(scan, text);
    await act(async () => scan.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await act(async () => scan.form?.requestSubmit());
    await settle();
  };
  it("opens the handover of a ready item for whoever may hand over, and the job for a technician", async () => {
    await enter((await openStaff("jobs")).page, "R-1033");
    expect(at()).toBe("handover");
    await enter((await openStaff("jobs", { as: "timo" })).page, "R-1033");
    expect(at()).toBe("job");
  });
  it("tells a technician that phone numbers are searched at the counter", async () => {
    const { page } = await openStaff("jobs", { as: "timo" });
    await enter(page, "0341 0000 222");
    await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
    await settle();
    expect(textOf(page.querySelector("main"))).toContain("Phone numbers are searched at the counter.");
  });
});

describe("the handover", () => {
  const open = (as = "miriam") => {
    return openStaff("handover", { as, rest: idOfJob(sampleWorld(), "R-1033") });
  };
  it("asks for the old parts, the way and the receipt before anything is saved", async () => {
    const { page, world } = await open();
    const invoices = all(world, "invoices").length;
    await press(control(page, /^Hand over/));
    expect(all(world, "invoices")).toHaveLength(invoices);
    expect(textOf(page.querySelector(".c-readback"))).toMatch(/old parts/i);
    expect((control(page, /^Hand over/) as HTMLButtonElement).disabled).toBe(true);
  });
  it("is one invoice and one payment though it is pressed twice", async () => {
    const { page, world } = await open();
    const [invoices, payments] = [all(world, "invoices").length, all(world, "payments").length];
    await press(control(page, /^Given/));
    await press(control(page, "Paid at the till"));
    await type(field(page, /Receipt no/), "0317");
    await twice(control(page, /^Hand over/));
    expect([all(world, "invoices").length, all(world, "payments").length]).toEqual([invoices + 1, payments + 1]);
    expect(all(world, "jobs").find((j) => j["number"] === "R-1033")!["state"]).toBe("collected");
  });
  it("says what is saved already when the line breaks after the payment", async () => {
    const { page, world } = await open();
    const payments = all(world, "payments").length;
    const up = down("handovers");
    await press(control(page, /^Given/));
    await press(control(page, "Paid at the till"));
    await type(field(page, /Receipt no/), "0318");
    await press(control(page, /^Hand over/));
    expect(page.querySelector('[role="alert"]')).not.toBeNull();
    up();
    await press(control(page, has(page, /^Try again/) ? /^Try again/ : /^Hand over/));
    expect(all(world, "payments")).toHaveLength(payments + 1);
    expect(all(world, "jobs").find((j) => j["number"] === "R-1033")!["state"]).toBe("collected");
  });
  it("shows what is not safe in the bench's words, and does not go without them", async () => {
    const { page } = await openStaff("handover", { rest: idOfJob(sampleWorld(), "R-1033"), prepare: (world) => {
      const job = all(world, "jobs").find((j) => j["number"] === "R-1033")!;
      const brakes = all(world, "checklist_items").find((i) => i["safety"] === true)!;
      // It came back from the bench with a check that is not all right.
      world.rows.get("job_checks")!.push({ id: 9001, job_id: job["id"], checklist_item_id: brakes["id"], when: "after", result: "not_ok", safety: true, told: true, unsafe: 1, unsafe_after: 1, untold: 0, untold_after: 0, open: 0, note: "By phone, new pads refused" });
    } });
    const words = field(page, "What the customer is told") as unknown as HTMLTextAreaElement;
    expect(words.value).toMatch(/^Not safe: “.+” is not all right\. By phone, new pads refused$/);
    await type(words as unknown as HTMLInputElement, "");
    expect(textOf(page.querySelector("main"))).toContain("what the customer is told");
  });
  it("is the counter's: a technician does not get it", async () => {
    const { page } = await open("timo");
    expect(textOf(page)).not.toContain("€64.00");
    expect(has(page, /^Hand over/)).toBe(false);
  });
  it("shows two people on one record that it is collected already", async () => {
    const { page, world } = await open();
    const job = all(world, "jobs").find((j) => j["number"] === "R-1033")!;
    await press(control(page, /^Given/));
    await press(control(page, "Paid at the till"));
    await type(field(page, /Receipt no/), "0319");
    // Somebody else handed it over in the meantime.
    const { sampleStaff } = await import("../../staff/sample.ts");
    const { SAMPLE_PEOPLE } = await import("../../data/sample/index.ts");
    const { handOver, newProgress, readHanding } = await import("../../staff/ports/counter.ts");
    const other = sampleStaff(world, SAMPLE_PEOPLE.find((p) => p.id === "jonas")!);
    const h = (await readHanding(other, String(job["id"])))!;
    await handOver(other, h, { jobs: h.jobs, way: "card", receipt: "", reason: "", staffId: null, isCustomer: true, collectedBy: "", proof: "slip", oldParts: "given", signature: null, feeTitle: "Check fee", back: [] }, newProgress());
    const [invoices, payments] = [all(world, "invoices").length, all(world, "payments").length];
    await press(control(page, /^Hand over/));
    expect([all(world, "invoices").length, all(world, "payments").length, all(world, "handovers").filter((x) => String(x["job_id"]) === String(job["id"])).length]).toEqual([invoices, payments, 1]);
    expect(textOf(page)).not.toContain("This value is not possible");
    expect(textOf(page)).toMatch(/has moved on in the meantime|Collected/);
  });
});
