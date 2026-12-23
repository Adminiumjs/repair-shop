/**
 * Who is looking, and at what: somebody of the shop or one of its customers, over the one shop in `shop.ts`. Everything
 * goes through the ports the real app uses.
 *
 * Demo build only.
 */
import { idOf, str, type Row } from "../data/rows.ts";
import { SAMPLE_PEOPLE, SAMPLE_ZONE } from "../data/sample/index.ts";
import { formatFor } from "../i18n/format.ts";
import { languageStore } from "../i18n/locale.ts";
import { clearDrafts } from "../screens/counter/drafts.ts";
import { enter } from "../staff/enter.ts";
import type { StaffPort } from "../staff/port.ts";
import { sampleStaff } from "../staff/sample.ts";
import { changed, goStaff, staff } from "../staff/state.ts";
import { customer } from "../state/customer.ts";
import { createStore, useStore } from "../state/store.ts";
import type { StaffView } from "../surface-nav.ts";
import { DemoShop } from "./shop.ts";
import { marksOf, progressOf, type Marks, type Progress } from "./steps.ts";
import { storyOf, type Story } from "./stories.ts";
import { demoWord } from "./words.ts";

/** Whose eyes: the shop's, or a customer's. `site`: somebody on the page for customers; `nobody`: whoever gave no name. */
export type Eyes = { side: "shop"; id: string } | { side: "customer"; id: string } | { side: "site" } | { side: "nobody" };
export interface Stage {
  eyes: Eyes;
  story: string | null;
  /** The customer's message on show; null for the list, which a phone shows alone. */
  letter: string | null;
  /** The sheet on top of the page. */
  open: "who" | "stories" | null;
  steps: boolean;
  /** Moves on when a screen is to be drawn afresh. */
  turn: number;
}
const FIRST: Stage = { eyes: { side: "shop", id: "miriam" }, story: null, letter: null, open: null, steps: true, turn: 0 };
export const stage = createStore<Stage>(FIRST);
export const useStage = <T,>(pick: (s: Stage) => T): T => useStore(stage, pick);

let shop: DemoShop | null = null;
let marks: Marks = new Map();
let files = new Map<string, string>();
export const theShop = (): DemoShop => shop!;
export const progress = (): Progress => progressOf(theShop(), marks);

// ── the shop's side ──
export const personOf = (id: string) => SAMPLE_PEOPLE.find((p) => p.id === id)!;
/** The sample's port, with what several people at one shop need: a photo one of them took is seen by the others. */
function portOf(id: string): StaffPort {
  const port = sampleStaff(theShop(), personOf(id), { online: false });
  return {
    ...port,
    upload: async (table, column, file, name) => {
      const ref = await port.upload(table, column, file, name);
      const own = `${ref}#${String(files.size + 1)}`;
      files.set(own, port.fileUrl(ref) ?? "");
      return own;
    },
    fileUrl: (ref) => files.get(String(ref)) ?? port.fileUrl(ref),
    terms: async () => ({ version: "1", language: languageStore.get().language, body: demoWord(languageStore.get().language, "demo.terms") }),
    // Nobody signs in here: whoever leaves picks whose eyes come next.
    signOut: async () => stage.set({ open: "who" }),
  };
}
export async function asShop(id: string, view?: StaffView, rest: string | null = null): Promise<void> {
  const port = portOf(id);
  staff.set({ port, toast: null, menuOpen: false, find: "" });
  await enter(port);
  const bench = port.me().role === "technician" || port.me().role === "technician-prices";
  goStaff(view ?? (bench ? "myjobs" : "today"), rest);
  changed();
  stage.set((s) => ({ eyes: { side: "shop", id }, letter: null, open: null, turn: s.turn + 1 }));
}

// ── the customers' side ──
/** Somebody's messages, newest first; those of a request made on the page belong to whoever made it. */
export function messagesOf(eyes: Eyes): Row[] {
  const { rows } = theShop();
  const asked = new Set((rows.get("drop_offs") ?? []).filter((d) => d["source"] === "online" && Number(d["id"]) > (marks.get("drop_offs") ?? 0)).map((d) => String(d["id"])));
  const mine = (m: Row): boolean => (eyes.side === "customer" ? idOf(m["person_id"]) === eyes.id : eyes.side === "site" && asked.has(String(m["drop_off_id"])));
  return (rows.get("messages") ?? []).filter((m) => mine(m) && m["state"] === "sent").sort((a, b) => Date.parse(String(b["sent_at"])) - Date.parse(String(a["sent_at"])) || Number(b["id"]) - Number(a["id"]));
}
const onTop = (): void => {
  if (typeof window !== "undefined") window.scrollTo?.(0, 0);
};
export function asCustomer(id: string | null, { mail, job }: { mail?: string; job?: string } = {}): void {
  const eyes: Eyes = id === null ? { side: "nobody" } : { side: "customer", id };
  const list = messagesOf(eyes);
  const about = list.filter((m) => job === undefined || idOf(m["job_id"]) === job || (idOf(m["job_id"]) === null && String(theShop().rows.get("jobs")!.find((j) => String(j["id"]) === job)?.["drop_off_id"]) === String(m["drop_off_id"])));
  const letter = (mail === undefined ? undefined : about.find((m) => String(m["kind"]).replace(/_text$/, "") === mail)) ?? about[0] ?? list[0];
  stage.set((s) => ({ eyes, letter: letter === undefined ? null : String(letter["id"]), open: null, turn: s.turn + 1 }));
  onTop();
}
/** Whoever the visitor took in themselves, the latest first. */
export const newCustomers = (): string[] => theShop().rows.get("people")!.filter((p) => Number(p["id"]) > (marks.get("people") ?? 0)).map((p) => String(p["id"])).reverse();
/** The page for customers, over the same shop. */
export async function asSite(page: "ask" | "mail" = "ask"): Promise<void> {
  const [{ samplePublic }, { LEGAL_KINDS }] = await Promise.all([import("../data/public/sample.ts"), import("../data/public/port.ts")]);
  const port = samplePublic(theShop(), new URLSearchParams());
  const body = () => demoWord(languageStore.get().language, "demo.legal");
  customer.set({ port: { ...port, legal: async () => ({ version: null, publishedAt: null, texts: Object.fromEntries(LEGAL_KINDS.map((kind) => [kind, { body: body(), language: languageStore.get().language }])) }) }, view: "slot", rest: null, theme: themeNow() });
  stage.set((s) => ({ eyes: { side: "site" }, letter: page === "ask" ? null : String(messagesOf({ side: "site" })[0]?.["id"] ?? ""), open: null, turn: s.turn + 1 }));
  onTop();
}

// ── stories ──
export async function tellStory(id: string, side: "shop" | "customer" = "shop"): Promise<void> {
  const story = storyOf(id);
  if (story === null) return;
  stage.set({ story: id });
  if (side === "shop") await asShop(story.as, story.view, story.rest(theShop()));
  else asCustomer(story.customer(theShop()), { ...(story.mail === undefined ? {} : { mail: story.mail }), ...(story.job === undefined ? {} : { job: story.job(theShop()) }) });
}
export const sideOf = (eyes: Eyes): "shop" | "customer" => (eyes.side === "shop" ? "shop" : "customer");
export const nameOf = (eyes: Eyes): string | null => (eyes.side === "shop" ? personOf(eyes.id).name : eyes.side === "customer" ? str(theShop().rows.get("people")!.find((p) => String(p["id"]) === eyes.id)?.["name"]) : null);
/** The customer a story is about, by name: null for whoever gave none. */
export const customerOf = (story: Story): string | null => {
  const id = story.customer(theShop());
  return id === null ? null : nameOf({ side: "customer", id });
};

// ── the five steps ──
export async function takeStep(): Promise<void> {
  const { next, job } = progress();
  stage.set({ story: null });
  const id = job === null ? null : String(job["id"]);
  if (next === null) return;
  if (next === "take" || id === null) await asShop("miriam", "dropoff");
  else if (next === "ask") await asShop("miriam", "estimate", id);
  else if (next === "answer") {
    if (idOf(job!["person_id"]) === null) await asShop("miriam", "answer", id);
    else asCustomer(idOf(job!["person_id"]), { mail: "approve", job: id });
  } else if (next === "work") {
    const own = idOf(job!["technician_id"]);
    const known = own === null ? undefined : SAMPLE_PEOPLE.find((p) => p.id === idOf(theShop().rows.get("staff")!.find((s) => String(s["id"]) === own)?.["user_id"]));
    const kind = theShop().rows.get("kinds")!.find((k) => String(k["id"]) === String(job!["kind_id"]));
    const bench = kind?.["icon"] === "smartphone" ? "henrik" : "timo";
    await asShop(known?.id ?? bench, "job", id);
  } else await asShop("miriam", "handover", id);
}

// ── the light, the clock, a new start ──
export const themeNow = (): "light" | "dark" => staff.get().theme;
export function setTheme(theme: "light" | "dark"): void {
  staff.set({ theme });
  customer.set({ theme });
}
export const clockLabel = (): string => formatFor(languageStore.get().language, SAMPLE_ZONE, "EUR").when(new Date(theShop().now()).toISOString());

/** What a visitor typed goes with the shop they typed it into: nothing of it stays on the device but the language. */
async function forget(): Promise<void> {
  clearDrafts();
  try {
    for (const key of Object.keys(localStorage)) if (key === "repairs-slip" || key.startsWith("repairs.bench.")) localStorage.removeItem(key);
  } catch {
    // No storage: nothing was kept.
  }
  for (const url of files.values()) if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  files = new Map();
  const [{ kept }, { from }] = await Promise.all([import("../screens/workshop/kept.ts"), import("../screens/counter/start.ts")]);
  kept.set({ who: null, list: [], offline: false, refused: [] });
  Object.assign(from, { booking: null, items: null });
}
/** The day the page was asked to play; none for today. */
let asked: string | undefined;
/** The first state again. The language and the light stay. */
export async function startOver(today = asked): Promise<void> {
  asked = today;
  await forget();
  shop = new DemoShop(languageStore.get().language, today);
  marks = marksOf(shop);
  (window as unknown as { world?: DemoShop }).world = shop;
  stage.set({ story: null, letter: null, steps: true });
  await asShop("miriam", "today");
}
/** The shop's own words follow the page's language. */
export async function speak(): Promise<void> {
  if (shop === null) return;
  shop.speak(languageStore.get().language);
  const { port } = staff.get();
  if (port !== null) await enter(port);
  changed();
  stage.set((s) => ({ turn: s.turn + (s.eyes.side === "site" ? 1 : 0) }));
}
/** An estimate the customer may still answer. */
export const waitsForAnswer = (estimateId: unknown): boolean => theShop().rows.get("estimates")!.some((e) => String(e["id"]) === String(estimateId) && e["state"] === "sent");
