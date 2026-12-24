// @vitest-environment happy-dom
/** The page for customers as a stranger uses it: asking, what is missing, a day that fills meanwhile, a line that breaks. */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CustomerApp } from "../../app/CustomerApp.tsx";
import { sampleWorld } from "../../data/sample/index.ts";
import { AskError, type Ask, type Day, type PublicPort, type Trouble } from "../../data/public/port.ts";
import { samplePublic } from "../../data/public/sample.ts";
import { customer } from "../../state/customer.ts";
import { clean, control, draw, field, has, press, settle, textOf, type } from "../../testing/render.tsx";
import { contactOf } from "./contact.ts";
import { faultOf, pressed } from "./Form.tsx";
import { signOf } from "../../skin/own.tsx";
import { fitted, MOST_BYTES, nameOf, PhotoError, readied } from "./photo.ts";
import { hoursLine, waitText } from "./parts.tsx";

const picture = (size = 10): Blob => new Blob([new Uint8Array(size)], { type: "image/jpeg" });
beforeEach(() => {
  vi.stubGlobal("createImageBitmap", async (file: File) => {
    if (/heic|pdf/.test(file.name)) throw new Error("not read here");
    return { width: 4000, height: 3000, close: () => undefined };
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect: () => undefined, drawImage: () => undefined } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(picture()));
  vi.spyOn(HTMLImageElement.prototype, "decode").mockRejectedValue(new Error("no"));
});
afterEach(async () => {
  await clean();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const world = () => sampleWorld();
async function open(change: Partial<PublicPort> = {}, { query = "", locale = "en-US", view = "slot" as "slot" | "legal", rest = null as string | null } = {}) {
  const sent: Ask[] = [];
  const base = samplePublic(world(), new URLSearchParams(query));
  const port: PublicPort = { ...base, send: async (a) => void sent.push(a), ...change };
  customer.set({ port, view, rest, theme: "light" });
  const page = await draw(<CustomerApp />, locale);
  return { page, sent, port };
}
const main = () => document.querySelector("main")!;
const send = () => press(control(main(), /Ask for this day/));
const pickDay = (name: string) => press([...main().querySelectorAll<HTMLElement>(".sl-days button")].find((b) => textOf(b).startsWith(name))!);
async function fill({ contact = "amira@example.com", day = "Thu 11 Mar" } = {}) {
  await press(control(main(), "Bike"));
  await type(main().querySelector("textarea"), "Brakes squeak.");
  if (day !== "") await pickDay(day);
  await type(field(main(), "Name"), "Amira Said");
  await type(field(main(), "Mail or phone"), contact);
}
const failing = (trouble: Trouble) => ({ send: () => Promise.reject(new AskError(trouble)) });

describe("asking", () => {
  it("takes six presses, and says that nothing is booked before and after", async () => {
    const { sent } = await open();
    expect(textOf(main())).toContain("Nothing is booked until we confirm. It costs nothing to ask.");
    await fill();
    expect(textOf(main())).toContain("Bike, Thu 11 Mar");
    await send();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ fault: "Brakes squeak.", name: "Amira Said", email: "amira@example.com", phone: null, photos: [], language: "en-US", at: "2027-03-11T08:00:00.000Z" });
    expect(textOf(main())).toContain("We have your request");
    expect(textOf(main())).toContain("We’ll confirm by mail. Nothing is booked yet.");
    expect(document.activeElement).toBe(main().querySelector("h1"));
    expect(textOf(main())).not.toMatch(/€|price|order/i);
  });
  it("calls whoever left a number, and says so", async () => {
    const { sent } = await open();
    await fill({ contact: "0341 5550 17" });
    await send();
    expect(sent[0]).toMatchObject({ email: null, phone: "0341 5550 17" });
    expect(textOf(main())).not.toContain("by mail");
  });
  it("says what is missing beside each field, and goes to the first", async () => {
    const { sent } = await open();
    await send();
    expect(sent).toHaveLength(0);
    expect(document.activeElement).toBe(control(main(), "Bike"));
    const errors = [...main().querySelectorAll("[aria-describedby]")].map((el) => textOf(document.getElementById(el.getAttribute("aria-describedby")!)));
    expect(errors).toHaveLength(5);
    expect(errors.every((e) => e !== "")).toBe(true);
    await press(control(main(), "Bike"));
    await send();
    expect(document.activeElement).toBe(main().querySelector("textarea"));
  });
  it("sends the answers to the shop's own questions with the text, each as it was asked", async () => {
    const { sent } = await open();
    await fill();
    await press(control(main(), "Flat tyre"));
    await press(control(main(), "Yes"));
    await send();
    expect(sent[0]!.fault).toBe("Brakes squeak. Flat tyre.\nE-bike? Yes");
  });
  it("tells nobody to write a code down beside a phone, and asks for none", async () => {
    await open();
    expect(textOf(main())).not.toMatch(/password/i);
    await press(control(main(), "Phone"));
    expect(textOf(main())).toMatch(/PIN|password/i);
    expect([...main().querySelectorAll("input, textarea")].map((el) => el.getAttribute("type")).includes("password")).toBe(false);
  });
  it("is one request however often it is pressed, and another once it was changed", async () => {
    const keys: string[] = [];
    await open({ send: async (a) => { keys.push(a.key); throw new AskError({ why: "offline" }); } });
    await fill();
    await act(async () => { control(main(), /Ask for this day/).click(); control(main(), /Ask for this day|Sending/).click(); });
    await settle();
    expect(keys).toHaveLength(1);
    await send();
    expect(keys[1]).toBe(keys[0]);
    await type(main().querySelector("textarea"), "Brakes squeak badly.");
    await send();
    expect(keys[2]).not.toBe(keys[0]);
    expect(field(main(), "Name").value).toBe("Amira Said");
  });
  it("keeps what was typed while somebody reads the privacy notice", async () => {
    await open();
    await fill();
    await press(control(main(), "Privacy notice"));
    expect(textOf(main().querySelector("h1"))).toBe("Privacy notice");
    expect(main().querySelector<HTMLElement>(".sl-page")!.hidden).toBe(true);
    await press(control(main(), "Back to the drop-off page"));
    expect(main().querySelector("textarea")!.value).toBe("Brakes squeak.");
  });
});

describe("the days", () => {
  it("cannot be pressed when full or closed, and say why", async () => {
    await open({}, { query: "page=closed" });
    const shut = [...main().querySelectorAll<HTMLElement>('.sl-days button[aria-disabled="true"]')];
    expect(shut.map(textOf)).toEqual(["Fri 12 MarInventory day", "Sun 14 Marclosed"]);
    await press(shut[0]!);
    expect(shut[0]!.getAttribute("aria-pressed")).toBe("false");
  });
  it("say that the week is full, with the next free day chosen", async () => {
    await open({}, { query: "page=full" });
    expect(textOf(main())).toContain("This week is full. The next free day is Mon 15 Mar.");
    expect(textOf(main().querySelector('.sl-days [aria-pressed="true"]'))).toContain("Mon 15 Mar");
  });
  it("tell somebody whose day filled meanwhile, and send nothing", async () => {
    const base = samplePublic(world(), new URLSearchParams());
    let full = false;
    const { sent } = await open({ days: async (): Promise<Day[]> => (await base.days()).map((d) => (full && d.day === "2027-03-11" ? { ...d, state: "full" } : d)) });
    await fill();
    full = true;
    await send();
    expect(sent).toHaveLength(0);
    expect(textOf(main())).toContain("Thu 11 Mar is no longer free. Choose another day.");
    await pickDay("Fri 12 Mar");
    await send();
    expect(sent.map((a) => a.at)).toEqual(["2027-03-12T08:00:00.000Z"]);
  });
  it("offer a call when none is free at all", async () => {
    const base = samplePublic(world(), new URLSearchParams());
    await open({ days: async () => (await base.days()).map((d) => ({ ...d, state: d.state === "free" ? "full" : d.state })) });
    expect(textOf(main())).toContain("0341 0000 42");
    expect(control(main(), /Ask for this day/).hasAttribute("disabled")).toBe(true);
  });
  it("show more on a press", async () => {
    await open();
    const shown = () => main().querySelectorAll(".sl-days button").length;
    const before = shown();
    await press(control(main(), "Show more days"));
    expect(shown()).toBeGreaterThan(before);
  });
});

describe("photos", () => {
  const choose = async (...names: string[]) => {
    const input = main().querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", { configurable: true, value: names.map((name) => new File(["x"], name, { type: "image/jpeg" })) });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await settle();
  };
  it("are four at most, can go again, and leave under a name that says nothing", async () => {
    const { sent } = await open();
    await fill();
    await choose("IMG_20270309_Leipzig.jpg", "b.jpg", "c.jpg", "d.jpg", "e.jpg");
    expect(main().querySelectorAll(".sl-shot")).toHaveLength(4);
    expect(has(main(), /Add a photo/)).toBe(false);
    await press(control(main(), "Take photo 2 away"));
    await send();
    expect(sent[0]!.photos.map((p) => p.name)).toEqual(["photo-1.jpg", "photo-2.jpg", "photo-3.jpg"]);
  });
  it("say it when this browser cannot read one", async () => {
    await open();
    await choose("a.heic");
    expect(main().querySelectorAll(".sl-shot")).toHaveLength(0);
    expect(textOf(main())).toMatch(/JPG|JPEG/);
  });
  it("shrink to what a screen needs, and are refused when still too large", async () => {
    expect([fitted(4000, 3000), fitted(3000, 4000), fitted(800, 600), fitted(9000, 1)]).toEqual([[2000, 1500], [1500, 2000], [800, 600], [2000, 1]]);
    const decode = async () => ({ width: 10, height: 10, source: null as never, done: () => undefined });
    const big = { size: MOST_BYTES + 1, type: "image/jpeg" } as Blob;
    await expect(readied(big, { decode, draw: async () => big })).rejects.toEqual(new PhotoError("big"));
    await expect(readied(big, { decode, draw: async () => null })).rejects.toMatchObject({ problem: "big" });
    const heic = { size: 10, type: "image/heic" } as Blob;
    await expect(readied(heic, { decode, draw: async () => null })).rejects.toMatchObject({ problem: "kind" });
    expect(nameOf(1, new Blob([], { type: "image/png" }))).toBe("photo-1.png");
  });
});

describe("when it does not go", () => {
  it("says how long to wait after too many tries, and leaves everything typed", async () => {
    await open(failing({ why: "many", seconds: 600 }));
    await fill();
    await send();
    expect(textOf(main())).toContain("Too many tries. Try again in 10 minutes, or call us: 0341 0000 42");
    expect(control(main(), /Ask for this day/).hasAttribute("disabled")).toBe(true);
    expect(field(main(), "Name").value).toBe("Amira Said");
  });
  it("shows a refused field where it stands", async () => {
    await open(failing({ why: "value", what: "name" }));
    await fill();
    await send();
    expect(field(main(), "Name").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field(main(), "Name"));
  });
  it.each([["offline", { why: "offline" }], ["another answer", { why: "other" }]] as const)("says so: %s", async (_name, trouble) => {
    await open(failing(trouble));
    await fill();
    await send();
    expect(textOf(main())).not.toContain("We have your request");
    expect(main().querySelector(".sl-send .say")).not.toBeNull();
    expect(control(main(), /Ask for this day/).hasAttribute("disabled")).toBe(false);
  });
  it("turns into “Please call us” when the shop switches it off meanwhile", async () => {
    await open(failing({ why: "off" }));
    await fill();
    await send();
    expect(textOf(main())).toContain("Please call us");
  });
  it("tries again when the shop could not be read", async () => {
    let broken = true;
    const base = samplePublic(world(), new URLSearchParams());
    await open({ shop: () => (broken ? Promise.reject(new AskError({ why: "offline" })) : base.shop()) });
    expect(main().querySelector("form")).toBeNull();
    broken = false;
    await press(control(main(), /again/i));
    expect(main().querySelector("form")).not.toBeNull();
  });
});

describe("a shop that takes none", () => {
  it.each(["off", "hours"])("says to call, with the number (%s)", async (page) => {
    await open({}, { query: `page=${page}` });
    expect(textOf(main())).toContain("Please call us");
    expect(main().querySelector('a[href="tel:0341000042"]')).not.toBeNull();
    expect(main().querySelector("form")).toBeNull();
  });
  it("switched off, it says when somebody answers, or nothing where that can't be read", async () => {
    await open({}, { query: "page=off" });
    expect(textOf(main())).toContain("Mon to Fri 09:00–18:00");
    await open({ offer: () => Promise.reject(new AskError({ why: "other" })) }, { query: "page=off" });
    expect(textOf(main())).toContain("Please call us");
    expect(textOf(main())).not.toContain("09:00");
  });
  it("without a number names no call", async () => {
    const base = samplePublic(world(), new URLSearchParams("page=off"));
    await open({ shop: async () => ({ ...(await base.shop()), phone: null }) });
    expect(textOf(main())).not.toMatch(/call/i);
    expect(main().querySelector('a[href^="tel:"]')).toBeNull();
  });
});

describe("the looks", () => {
  it("have the same fields, order and words", async () => {
    const seen: string[] = [];
    for (const look of ["bench", "poster", "editorial"]) {
      const { page } = await open({}, { query: `look=${look}` });
      expect(page.querySelector(".sl")!.getAttribute("data-look")).toBe(look);
      seen.push(page.querySelector(".sl")!.innerHTML.replace(/_r_\w+_|«\w+»|:r\w+:/g, "#"));
    }
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).toBe(seen[0]);
  });
});

describe("a legal page", () => {
  it("shows the shop's own text as text, whatever is in it", async () => {
    const base = samplePublic(world(), new URLSearchParams());
    const legal = async () => ({ ...(await base.legal()), version: 2, publishedAt: "2027-03-01T09:00:00Z", texts: { privacy: { body: "## Daten\n\n<img src=x onerror=alert(1)>\n\n- eins\n- zwei", language: "de-DE" } } });
    const { page } = await open({ legal }, { view: "legal", rest: "privacy" });
    expect(main().querySelector("img, script")).toBeNull();
    expect([...main().querySelectorAll("li")].map(textOf)).toEqual(["eins", "zwei"]);
    expect(textOf(main())).toContain("German");
    expect(main().querySelector(".sl-body")!.getAttribute("lang")).toBe("de-DE");
    // Only what the shop published has a link.
    expect([...page.querySelectorAll(".sl-legal a")].map(textOf)).toEqual(["Privacy notice"]);
  });
  it("that the shop has not published says so, and leads back", async () => {
    await open({ legal: async () => ({ version: null, publishedAt: null, texts: {} }) }, { view: "legal", rest: "terms" });
    expect(has(main(), "Back to the drop-off page")).toBe(true);
    expect(document.querySelector(".sl-foot")).toBeNull();
  });
});

describe("small things", () => {
  it("a mail address or a phone number, and nothing else", () => {
    expect(["amira@example.com", " a+b@x.co ", "0341 5550 17", "+49 (341) 5550-17"].map((x) => contactOf(x) !== null)).toEqual([true, true, true, true]);
    expect(["amira", "amira@", "a@b", "12345", "call me", "a b@x.com", "1".repeat(16)].map(contactOf)).toEqual(Array(7).fill(null));
  });
  it("a usual answer goes in and out of the text", () => {
    expect(pressed("", "Flat tyre", "en-US")).toBe("Flat tyre.");
    expect(pressed("Hello Flat tyre. there", "Flat tyre", "en-US")).toBe("Hello there");
    expect(pressed("", "爆胎", "zh-CN")).toBe("爆胎。");
  });
  it("the text never grows past what the shop keeps", () => {
    expect(faultOf("x".repeat(990), [{ id: "1", text: { "en-US": "Which size?" }, answer: "text", choices: [], usual: false }], { 1: "large" }, "en-US")).toHaveLength(1000);
  });
  it("a sign for a shop without a logo", () => {
    expect(["Speiche & Platine", "Radhaus Hansen", "Velo", "", "éclair"].map(signOf)).toEqual(["S&P", "RH", "V", "", "É"]);
  });
  it("how long to wait, rounded up", () => {
    expect([waitText("en-US", 1), waitText("en-US", 600), waitText("en-US", 86_400), waitText("de-DE", 61)]).toEqual(["1 minute", "10 minutes", "24 hours", "2 Minuten"]);
  });
  it("the shop's hours in its own words first", async () => {
    const shop = await samplePublic(world(), new URLSearchParams()).shop();
    expect(hoursLine({ ...shop, hours: "By appointment" }, { kinds: [], hours: [] }, "en-US", ((k: string) => k) as never)).toBe("By appointment");
  });
});
