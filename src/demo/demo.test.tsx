// @vitest-environment happy-dom
/** The demo: its days, its eleven stories from both sides, the five steps, the website's card, and a new start. */
import { demoJsonIssues } from "@adminiumjs/app-kit/demo";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { str, type Row } from "../data/rows.ts";
import { addDays, dayIn, timeIn } from "../i18n/format.ts";
import { languageStore } from "../i18n/locale.ts";
import { changed, staff } from "../staff/state.ts";
import { clean, control, dialog, draw, field, has, press, settle, textOf, type } from "../testing/render.tsx";
import { DemoRoot } from "./boot.tsx";
import { answer, shownPersona, shownScreen } from "./bridge.ts";
import { easterOf, holidayOn, tuesdayFor } from "./calendar.ts";
import { CARD_MESSAGES, DEMO_CARD, DEMO_DIR, PERSONAS } from "./card.ts";
import { letterOf } from "./letter.ts";
import { DemoShop } from "./shop.ts";
import { STORIES } from "./stories.ts";
import { asCustomer, asShop, customerOf, messagesOf, personOf, progress, stage, startOver, theShop } from "./stage.ts";
import { DEMO_WORDS, demoWord } from "./words.ts";

const TODAY = "2027-06-16";
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const out = vi.fn(() => Promise.reject(new Error("the demo asked another machine")));
beforeEach(async () => {
  vi.stubGlobal("fetch", out);
  localStorage.clear();
  languageStore.set({ language: "en-US" });
  await startOver(TODAY);
});
afterEach(async () => {
  await clean();
  vi.unstubAllGlobals();
  expect(out).not.toHaveBeenCalled();
});

describe("its days", () => {
  it("knows when Easter is", () => {
    expect([2024, 2025, 2026, 2027, 2038].map(easterOf)).toEqual(["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2038-04-25"]);
  });
  it("plays on a Tuesday near today, in a week without a holiday, whichever day it is opened", () => {
    for (let day = "2026-12-20", i = 0; i < 1500; i += 1, day = addDays(day, 1)) {
      const tuesday = tuesdayFor(day);
      const off = (Date.parse(day) - Date.parse(tuesday)) / 86_400_000;
      expect(weekday(tuesday), day).toBe(2);
      expect(off, day).toBeGreaterThanOrEqual(-3);
      expect(off, day).toBeLessThanOrEqual(31);
      for (let n = -1; n <= 4; n += 1) expect(holidayOn(addDays(tuesday, n)), day).toBeNull();
    }
  });
  it("promises and books nothing for a closed day, and has no moment of the past ahead of it", () => {
    for (const today of ["2026-12-20", "2027-01-04", "2027-03-16", "2027-04-27", "2027-05-11", "2027-09-28", "2028-02-29"]) {
      const shop = new DemoShop("en-US", today);
      const ahead = (at: unknown) => str(at) !== null && Date.parse(String(at)) > shop.opened;
      const days = [...shop.rows.get("jobs")!.map((j) => j["promised_at"]), ...shop.rows.get("drop_offs")!.map((d) => d["slot_at"])].filter(ahead).map((at) => dayIn(String(at), shop.zone));
      expect(days.length).toBeGreaterThan(10);
      for (const day of days) expect([weekday(day) !== 0, holidayOn(day)], `${today}: ${day}`).toEqual([true, null]);
      for (const [ref, column] of [["drop_offs", "created_at"], ["jobs", "received_at"], ["jobs", "ready_at"], ["estimates", "sent_at"], ["approvals", "said_at"], ["payments", "paid_at"], ["handovers", "created_at"], ["times", "started_at"]] as const)
        for (const row of shop.rows.get(ref)!) if (str(row[column]) !== null) expect(Date.parse(String(row[column])), `${today}: ${ref}.${column} ${String(row["id"])}`).toBeLessThanOrEqual(shop.opened);
      for (const invoice of shop.rows.get("invoices")!) if (invoice["number"] !== null) expect(invoice["number"]).toMatch(/^SP-\d{4}$/);
      expect(timeIn(new Date(shop.opened).toISOString(), shop.zone)).toBe("10:20");
      for (const closed of shop.rows.get("closures")!) expect(holidayOn(String(closed["from_on"]))).not.toBeNull();
    }
  });
});

describe("the post", () => {
  it("fills every message it wrote, in both written languages, and leaves no mark in it", () => {
    for (const locale of ["en-US", "de-DE"]) {
      const shop = new DemoShop(locale, TODAY);
      const list = shop.rows.get("messages")!;
      expect(new Set(list.map((m) => m["kind"])).size).toBeGreaterThan(9);
      for (const m of list) {
        const letter = letterOf(shop, m, locale)!;
        const text = JSON.stringify(letter);
        expect(text, String(m["kind"])).not.toMatch(/\{\{|\{[A-Z]+\}|undefined|NaN/);
        expect(text).not.toMatch(/bank_transfer|till_receipt|cannot_repair/);
        // No line that names something and says nothing of it.
        expect(letter.by === "mail" ? letter.parts.flatMap((p) => (p.is === "facts" ? p.lines.filter((l) => l.value.trim() === "").map((l) => l.label) : [])) : [], String(m["kind"])).toEqual([]);
      }
    }
  });
  it("writes what a step asks for, once, and never at night", async () => {
    const shop = theShop();
    const miriam = personOf("miriam");
    const job = shop.job("R-1033");
    const of = (kind: string) => shop.rows.get("messages")!.filter((m) => m["kind"] === kind && String(m["job_id"]) === String(job["id"]));
    expect(of("ready")).toHaveLength(1);
    shop.setNow(shop.opened + 12 * 3_600_000);
    shop.save(miriam, "job_notes", { job_id: job["id"], body: "The light has a new cable.", to_customer: true });
    const [mail] = of("shop_writes");
    expect(mail).toMatchObject({ state: "queued" });
    expect(timeIn(String(mail!["due_at"]), shop.zone)).toBe("08:00");
    shop.setNow(shop.opened + 24 * 3_600_000);
    shop.tick();
    expect(mail).toMatchObject({ state: "sent" });
  });
  it("speaks the language of whoever looks, and keeps what they typed", () => {
    const shop = theShop();
    shop.update(personOf("miriam"), "jobs", String(shop.job("R-1044")["id"]), { public_title: "Typed by a visitor." });
    shop.speak("de-DE");
    expect(shop.job("R-1042")["public_title"]).toBe("Graues E-Bike");
    expect(shop.job("R-1044")["public_title"]).toBe("Typed by a visitor.");
    expect(shop.rows.get("messages")!.every((m) => m["language"] === "de-DE")).toBe(true);
    shop.speak("en-US");
    expect(shop.job("R-1042")["public_title"]).toBe("Grey e-bike");
  });
});

const page = () => document.querySelector<HTMLElement>(".demo")!;
const main = () => textOf(document.querySelector("#main"));
const bar = () => textOf(document.querySelector(".dm-bar"));
/** From the start to one side of a story: the button "Stories", then whose eyes. */
async function open(id: string, side: "shop" | "customer"): Promise<number> {
  const story = STORIES.find((s) => s.id === id)!;
  const customer = customerOf(story);
  const who = side === "shop" ? `As ${personOf(story.as).name}` : customer === null ? "As the customer" : `As ${customer}`;
  await press(control(page(), "Stories"));
  await press(control(dialog(), `${demoWord("en-US", `demo.${id}.title` as "demo.extra.title")}: ${who}`));
  return 2;
}
/** What each side must show, and then what a visitor can do there. */
const SEEN: Record<string, { shop: RegExp[]; customer: RegExp[] }> = {
  extra: { shop: [/R-1042/, /Rear brake disc/, /no answer yet/], customer: [/Please approve: estimate for R-1042/, /Rear brake disc.*€36\.00/, /What Lena can do now/] },
  part: { shop: [/Motor cable/, /Waiting for parts/], customer: [/R-1036 is waiting for a part/] },
  phone: { shop: [/R-1044/, /Black phone/], customer: [/We have your item/, /Black phone/] },
  code: { shop: [/A code is kept for: Function test/, /Every look is written down/], customer: [/We have your item/, /Blue phone/] },
  declined: { shop: [/Front brake pads declined by the customer/], customer: [/Your answer to the estimate for R-1031/, /Front brake pads.*No/] },
  replaced: { shop: [/1 replaced/, /Display, refurbished/], customer: [/Display, refurbished.*€129\.00/] },
  family: { shop: [/R-1045/, /R-1046/, /R-1047/, /3 labels/], customer: [/R-1045.*R-1046.*R-1047/] },
  comeback: { shop: [/Comeback of R-0987/, /Under warranty/], customer: [/We have your item/, /Red city bike/] },
  till: { shop: [/Till receipt/, /Receipt 0\d{3}/], customer: [/Payment received/, /we received your payment/] },
  left: { shop: [/R-0921/, /Leased/, /R-0934/, /Holds data/], customer: [/About your item R-0934/] },
  quick: { shop: [/They wait, no name needed/, /Flat tyre/], customer: [/The till's receipt0309/, /R-1048/, /ItemBike/, /no mail/] },
};
describe("the eleven stories", () => {
  for (const story of STORIES)
    it(`${story.id}: from both sides, in two presses`, async () => {
      await draw(<DemoRoot />);
      for (const side of ["shop", "customer"] as const) {
        expect(await open(story.id, side)).toBeLessThanOrEqual(2);
        for (const words of SEEN[story.id]![side]) expect(main(), side).toMatch(words);
        expect(bar()).toContain(side === "shop" ? personOf(story.as).name : (customerOf(story) ?? "A customer without a name"));
        expect(textOf(document.querySelector(".dm-strip"))).toContain(demoWord("en-US", `demo.${story.id}.title` as "demo.extra.title"));
      }
      // The strip leads back to the other side in one.
      await press(control(page(), new RegExp(`^See it as ${personOf(story.as).name.split(" ")[0]!}$`)));
      for (const words of SEEN[story.id]!.shop) expect(main()).toMatch(words);
    });
  it("there are eleven, and each is told in both written languages", () => {
    expect(STORIES).toHaveLength(11);
    expect(Object.keys(SEEN)).toEqual(STORIES.map((s) => s.id));
    for (const tag of ["en-US", "de-DE"]) for (const s of STORIES) for (const part of ["title", "shop", "customer"]) expect(DEMO_WORDS[tag]![`demo.${s.id}.${part}` as "demo.extra.title"], `${tag} ${s.id}`).toBeTruthy();
    expect(Object.keys(DEMO_WORDS["de-DE"]!)).toEqual(Object.keys(DEMO_WORDS["en-US"]!));
  });
});

describe("what one does, the others see", () => {
  it("Lena answers two of three, and Timo has them on his job", async () => {
    await draw(<DemoRoot />);
    await open("extra", "customer");
    await press(control(page(), "Call the shop and answer"));
    const yes = [...document.querySelectorAll<HTMLElement>("#main button")].filter((b) => textOf(b) === "Yes");
    const no = [...document.querySelectorAll<HTMLElement>("#main button")].filter((b) => textOf(b) === "No");
    await press(yes[0]!);
    await press(yes[1]!);
    await press(no[2]!);
    await press(control(page(), "On the phone"));
    await press(control(page(), "Write down the answer"));
    const job = String(theShop().job("R-1042")["id"]);
    expect(theShop().rows.get("job_lines")!.filter((l) => String(l["job_id"]) === job).map((l) => l["title"])).toEqual(expect.arrayContaining(["Rear brake disc", "Chain"]));
    await open("extra", "shop");
    expect(main()).toMatch(/Grips\s*Declined/);
    await act(async () => asCustomer(String(theShop().job("R-1042")["person_id"]), { mail: "answer_receipt", job }));
    await settle();
    expect(main()).toMatch(/Your answer to the estimate for R-1042.*Grips.*No/);
  });
  it("the part is here, and Daniel's job is back on the bench", async () => {
    await draw(<DemoRoot />);
    await open("part", "shop");
    await press(control(page(), "Is here"));
    expect(theShop().job("R-1036")["state"]).toBe("to_do");
  });
  it("a request on the page for customers is on the counter's day, and its answer in the visitor's mail", async () => {
    const shop = theShop();
    const { samplePublic } = await import("../data/public/sample.ts");
    const port = samplePublic(shop, new URLSearchParams());
    const day = (await port.days()).find((d) => d.state === "free")!;
    const kind = (await port.offer()).kinds[0]!;
    await port.send({ kind: String(kind.id), language: "en-US", fault: "The bell is gone.", at: day.at!, name: "Alex Test", email: "alex@example.com", phone: "", answers: [], photos: [] } as never);
    expect(messagesOf({ side: "site" }).map((m) => m["kind"])).toEqual(["slot_requested"]);
    const asked = shop.rows.get("drop_offs")!.at(-1)!;
    shop.update(personOf("miriam"), "drop_offs", String(asked["id"]), { state: "booked" });
    expect(messagesOf({ side: "site" }).map((m) => m["kind"])).toContain("slot_booked");
  });
  it("what the shop refuses, the demo refuses", () => {
    const shop = theShop();
    const [timo, miriam] = [personOf("timo"), personOf("miriam")];
    expect(() => shop.update(timo, "settings", "1", { shop_name: "Mine" })).toThrow();
    expect(() => shop.update(miriam, "invoices", String(shop.rows.get("invoices")![0]!["id"]), { state: "void" })).toThrow();
    expect(() => shop.update(timo, "jobs", String(shop.job("R-1031")["id"]), { state: "collected" })).toThrow();
    expect(shop.changes).toBe(0);
    expect(() => shop.read(timo, "people")).toThrow();
  });
});

describe("the bar", () => {
  it("says whose view it is, and changes it", async () => {
    await draw(<DemoRoot />);
    expect(bar()).toMatch(/Miriam Roth\s*Counter/);
    for (const [name, said] of [["Katja Vogel", /Katja Vogel\s*Shop manager/], ["Timo Brandt", /Timo Brandt\s*Technician/], ["Lena Krause", /Lena Krause\s*Customer/], ["Somebody on the shop's website", /On the shop's website/]] as const) {
      await press(document.querySelector<HTMLElement>(".dm-who")!);
      await press(control(dialog(), new RegExp(`${name}`)));
      expect(bar()).toMatch(said);
    }
    expect(document.querySelector(".rs.customer")).not.toBeNull();
  });
  it("whoever signs out picks whose eyes come next", async () => {
    await draw(<DemoRoot />);
    await act(async () => { await staff.get().port!.signOut(); });
    expect(textOf(dialog())).toContain("Whose eyes?");
  });
  it("a new start brings the first shop back and keeps nothing that was typed", async () => {
    await draw(<DemoRoot />);
    const before = JSON.stringify([...theShop().rows].map(([ref, rows]) => [ref, rows.length]));
    await press(control(page(), "Open the drop-off"));
    await type(document.querySelector("#main input"), "Robin Test");
    await act(async () => { await new Promise((done) => setTimeout(done, 250)); });
    await settle();
    await press(control(page(), "New customer “Robin Test”"));
    await type(field(document.querySelector("#main")!, "Phone or mail"), "robin@example.com");
    await press(control(page(), "Next: item and fault"));
    expect(localStorage.getItem("repairs-drafts")).toContain("Robin Test");
    theShop().update(personOf("miriam"), "jobs", String(theShop().job("R-1044")["id"]), { public_title: "changed" });
    await press(control(page(), "Start over"));
    expect(JSON.stringify({ ...localStorage })).not.toContain("Robin");
    expect(theShop().job("R-1044")["public_title"]).not.toBe("changed");
    expect(JSON.stringify([...theShop().rows].map(([ref, rows]) => [ref, rows.length]))).toBe(before);
    expect(bar()).toMatch(/Miriam Roth/);
  });
});

describe("the five steps", () => {
  it("are read from the shop: taken in, asked, answered, repaired, handed over", async () => {
    await draw(<DemoRoot />);
    const shop = theShop();
    const miriam = personOf("miriam");
    const row = (ref: string, id: unknown): Row => shop.rows.get(ref)!.find((r) => String(r["id"]) === String(id))!;
    expect(progress()).toMatchObject({ done: 0, next: "take", job: null });
    const person = shop.save(miriam, "people", { name: "Robin Test", email: "robin@example.com", language: "de-DE", channel: "mail" });
    expect(row("people", person["id"])["language"]).toBe("en-US");
    const bike = shop.job("R-1042")["kind_id"];
    const drop = shop.save(miriam, "drop_offs", { source: "counter", state: "arrived", person_id: person["id"], channel: "mail", kind_id: bike }, { jobs: [{ kind_id: bike, fault: "Squeaks.", public_title: "Blue bike" }] });
    expect(progress().done).toBe(0);
    shop.update(miriam, "drop_offs", String(drop["id"]), { intake_done: true });
    expect(progress()).toMatchObject({ done: 1, next: "ask" });
    const job = progress().job!;
    const estimate = shop.save(miriam, "estimates", { job_id: job["id"], state: "draft" }, { estimate_lines: [{ type: "work", title: "Brake pads", quantity: 1, price: 39 }] });
    expect(progress().done).toBe(1);
    shop.update(miriam, "estimates", String(estimate["id"]), { state: "sent" });
    expect(progress()).toMatchObject({ done: 2, next: "answer" });
    await act(async () => changed());
    await press(control(page(), "Open the mail"));
    expect(main()).toMatch(/Robin Test's mail.*Brake pads.*€39\.00/);
    await press(control(page(), "Call the shop and answer"));
    const inMain = (words: string | RegExp) => control(document.querySelector("#main")!, words);
    await press(inMain("Yes"));
    await press(inMain("On the phone"));
    await press(inMain("Write down the answer"));
    expect(progress()).toMatchObject({ done: 3, next: "work" });
    await press(control(page(), "Open the job"));
    expect(bar()).toContain("Timo Brandt");
    await press(inMain("Start work"));
    expect(progress().done).toBe(3);
    for (let i = 0; i < 20 && has(document.querySelector("#main")!, /: OK$|^OK/); i += 1) await press(inMain(/: OK$|^OK/));
    await press(inMain("Ready"));
    await press(control(dialog(), "Repaired"));
    expect(row("jobs", job["id"])["state"]).toBe("ready");
    expect(progress()).toMatchObject({ done: 4, next: "hand" });
    await press(control(page(), "Open the handover"));
    expect(bar()).toContain("Miriam Roth");
    await press(inMain(/^Given/));
    await press(inMain("Paid at the till"));
    await type(field(document.querySelector("#main")!, /Receipt no/), "0317");
    await press(inMain(/^Hand over/));
    expect(progress()).toMatchObject({ done: 5, next: null });
    expect(textOf(document.querySelector(".dm-steps"))).toContain("You have seen it all once");
    // And the customer has read all of it.
    const kinds = messagesOf({ side: "customer", id: String(person["id"]) }).map((m) => m["kind"]);
    expect(kinds).toEqual(expect.arrayContaining(["received", "approve", "answer_receipt", "ready", "invoice_sent", "payment_receipt"]));
  });
});

describe("the website's card", () => {
  const document_ = () => {
    const labels = (key: string) => Object.fromEntries(Object.entries(CARD_MESSAGES).map(([tag, words]) => [tag, words[key]]));
    const { screens, personas, clock } = DEMO_CARD;
    return {
      v: 1, appKey: DEMO_CARD.appKey, base: `/demo/${DEMO_DIR}/app/`, frames: DEMO_CARD.frames,
      screens: screens.map(({ labelKey, shortcuts, ...s }) => ({ ...s, labels: labels(labelKey), ...(shortcuts === undefined ? {} : { shortcuts: shortcuts.map((c) => ({ id: c.id, icon: c.icon, labels: labels(c.labelKey) })) }) })),
      personas: personas.map((p) => ({ id: p.id, icon: p.icon, labels: labels(p.labelKey) })), clock: { advance: [], reset: { labels: labels(clock.reset.labelKey) } },
    };
  };
  it("is one the website can show", () => {
    expect(demoJsonIssues(document_(), { appKey: "repairs", dir: DEMO_DIR })).toEqual([]);
  });
  it("opens each of its screens and stories, and says what is on show", async () => {
    await draw(<DemoRoot />);
    for (const screen of DEMO_CARD.screens) {
      await act(() => answer({ type: "adminium:demo:go", dv: 1, screen: screen.id }));
      await settle();
      expect([shownScreen(), shownPersona()]).toEqual([screen.id, screen.persona]);
      for (const shortcut of screen.shortcuts ?? []) {
        await act(() => answer({ type: "adminium:demo:do", dv: 1, shortcut: shortcut.id }));
        expect(stage.get().story).toBe(shortcut.id.split("-")[0]);
      }
    }
    for (const persona of Object.keys(PERSONAS)) {
      await act(() => answer({ type: "adminium:demo:set", dv: 1, persona }));
      expect(shownPersona()).toBe(persona);
    }
    await act(() => answer({ type: "adminium:demo:set", dv: 1, theme: "dark" }));
    expect(staff.get().theme).toBe("dark");
    await act(() => answer({ type: "adminium:demo:reset", dv: 1 }));
    expect([shownScreen(), stage.get().story]).toEqual(["today", null]);
    expect(has(page(), "Open the drop-off")).toBe(true);
  });
});

describe("what the counter agrees", () => {
  it("is told in one mail: the day in it is not told again as a new one", () => {
    const shop = theShop();
    const miriam = personOf("miriam");
    const kind = shop.job("R-1042")["kind_id"];
    const person = shop.save(miriam, "people", { name: "Robin Test", email: "robin@example.com", language: "en-US", channel: "mail" });
    const drop = shop.save(miriam, "drop_offs", { source: "counter", state: "arrived", person_id: person["id"], channel: "mail", kind_id: kind }, { jobs: [{ kind_id: kind, fault: "Squeaks.", public_title: "Blue bike" }] });
    const job = shop.rows.get("jobs")!.at(-1)!;
    const told = () => messagesOf({ side: "customer", id: String(person["id"]) }).map((m) => m["kind"]).filter((k) => k !== "booked");
    const day = (n: number) => new Date(shop.opened + n * 86_400_000).toISOString();
    shop.update(miriam, "jobs", String(job["id"]), { promised_at: day(2) });
    shop.update(miriam, "drop_offs", String(drop["id"]), { intake_done: true });
    expect(told()).toEqual(["received"]);
    shop.update(miriam, "jobs", String(job["id"]), { promised_at: day(3) });
    expect(told()).toEqual(["day_moved", "received"]);
  });
  it("is on the job for whoever repairs it", async () => {
    await draw(<DemoRoot />);
    await open("phone", "shop");
    expect(main()).toMatch(/Repair mode[^.]*Yes/i);
  });
  it("a code's days go with the week, and a new start forgets who looked", async () => {
    await draw(<DemoRoot />);
    const { sampleCode, sampleLook } = await import("../data/sample/workshop.ts");
    const shop = theShop();
    const job = shop.job("R-1039");
    sampleLook(job, "Henrik Lund", shop.now());
    const code = sampleCode(job, "en-US", shop.now()) as { givenAt: string; until: string; looks: unknown[] };
    expect([dayIn(code.givenAt, shop.zone), code.looks.length]).toEqual([dayIn(String(job["received_at"]), shop.zone), 2]);
    expect(code.until).toBe(addDays(dayIn(code.givenAt, shop.zone), 30));
    await act(async () => { await startOver(); });
    expect((sampleCode(theShop().job("R-1039"), "en-US", theShop().now()) as { looks: unknown[] }).looks).toHaveLength(1);
  });
});

describe("an invoice that waits for a transfer", () => {
  const INVOICE = "R-0962";
  const sentFor = (shop: DemoShop) => {
    const invoice = shop.invoiceOf(shop.job(INVOICE)["id"])!;
    const mail = shop.rows.get("messages")!.find((m) => m["kind"] === "invoice_sent" && String(m["invoice_id"]) === String(invoice["id"]))!;
    return { invoice, said: (tag: string) => JSON.stringify(letterOf(shop, { ...mail, language: tag }, tag)) };
  };
  it("names what is open, by when and to which account, and nothing that is empty", () => {
    const { invoice, said } = sentFor(theShop());
    const words = said("en-US");
    expect(words).toContain(`Please pay €89.00 by`);
    expect(words).toContain(`give the number ${String(invoice["number"])}`);
    expect(words).toMatch(/Account holder.*Speiche & Platine.*IBAN.*DE0{20}/);
    expect(words).toMatch(/VAT 19%.*€14\.21/);
    expect(words).not.toMatch(/Tax number|BIC|Nothing is left|"value":""|"lines":\[\]|Net, VAT "/);
    expect(said("de-DE")).toMatch(/Bitte zahlen Sie 89,00.€ bis/);
  });
  it("is paid by the counter, and the mail that asked still says what it asked", async () => {
    const shop = theShop();
    const { invoice, said } = sentFor(shop);
    const before = said("en-US");
    shop.save(personOf("miriam"), "payments", { invoice_id: invoice["id"], amount: 89, way: "bank_transfer", paid_at: new Date(shop.now()).toISOString() });
    expect(Number(shop.invoiceOf(shop.job(INVOICE)["id"])!["balance"])).toBe(0);
    expect(said("en-US")).toBe(before);
  });
  it("offers the transfer on its payment", async () => {
    await draw(<DemoRoot />);
    await act(async () => { await asShop("miriam", "payment", String(sentFor(theShop()).invoice["id"])); });
    await settle();
    expect(main()).toMatch(/Bank transfer/);
  });
});
