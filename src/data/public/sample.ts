/**
 * The customers' page on the made-up shop: the same answers a real Adminium gives a stranger, worked out from the shop in
 * memory. `?look=poster`, `?page=off|full|closed|hours|many` and `?wear=/_skin/harbour/`
 * show it in another look or on another day.
 */
import { dayIn, addDays } from "../../i18n/format.ts";
import { num, str, wordsIn, yes, type Row } from "../rows.ts";
import type { World } from "../world.ts";
import { joinSite } from "./frame.ts";
import { hoursOf, offerOf, shopOf } from "./live.ts";
import { AskError, LEGAL_KINDS, lookOf, type Ask, type Day, type Legal, type PublicPort } from "./port.ts";
import { momentOf } from "./week.ts";

/** Whoever owns the made-up Adminium: the page's own rules say what a stranger may ask of it. */
const HOUSE = { id: "page", name: "The page", roles: [] };
const SAMPLE_TEXT = "This shop is made up, and so is this page.\n\nA real shop shows its own text here: it writes it in Adminium, under Legal texts, and it changes here the moment it is published.";

export function samplePublic(world: World, ask: URLSearchParams = new URLSearchParams(typeof location === "undefined" ? "" : location.search)): PublicPort {
  const shown = ask.get("page");
  const read = (table: string, keep: (row: Row) => boolean = () => true) => world.read(HOUSE, table).filter(keep);
  const settings = () => read("settings")[0];
  const active = (row: Row) => yes(row["active"]);
  const today = () => dayIn(new Date(world.now()).toISOString(), world.zone);
  const open = () => (shown === "hours" ? [] : hoursOf(read("opening_hours")));
  const days = (): Day[] => {
    const hours = open();
    const shut = read("closures", active);
    const most = num(settings()?.["slots_a_day"]) ?? 0;
    const booked = read("drop_offs", (d) => d["state"] === "booked" && str(d["slot_at"]) !== null).map((d) => dayIn(String(d["slot_at"]), world.zone));
    return Array.from({ length: shopOf(settings()).weeks * 7 }, (_, i): Day => {
      const day = addDays(today(), i);
      const at = momentOf(hours, day, world.zone);
      const closure = shut.find((c) => String(c["from_on"]) <= day && day <= String(c["to_on"]));
      if (shown === "closed" && i === 3) return { day, state: "closed", reason: { "en-US": "Inventory day", "de-DE": "Inventur" }, at };
      if (at === null || closure !== undefined || Date.parse(at) <= world.now()) return { day, state: "closed", reason: closure?.["reason"] ?? null, at };
      return { day, state: (shown === "full" && i < 6) || booked.filter((d) => d === day).length >= most ? "full" : "free", reason: null, at };
    });
  };
  return {
    source: "sample",
    frame: joinSite(typeof location === "undefined" ? [] : [location.origin]),
    now: () => world.now(),
    zone: () => world.zone,
    currency: () => "EUR",
    shop: async () => {
      const wear = ask.get("wear");
      if (wear !== null) await (await import("../../skin/sample.ts")).wearSample(wear);
      return { ...shopOf(settings()), ...(shown === "off" ? { open: false } : {}), ...(ask.has("look") ? { look: lookOf(ask.get("look")) } : {}), ...(ask.has("name") ? { name: ask.get("name")! } : {}) };
    },
    offer: () => Promise.resolve({ ...offerOf(read("kinds", active), read("kind_questions", (q) => active(q) && yes(q["online"])), []), hours: open() }),
    days: () => Promise.resolve(days()),
    legal: (): Promise<Legal> => Promise.resolve({ version: null, publishedAt: null, texts: Object.fromEntries(LEGAL_KINDS.map((kind) => [kind, { body: SAMPLE_TEXT, language: "en-US" }])) }),
    send: (a: Ask) => {
      if (shown === "many") return Promise.reject(new AskError({ why: "many", seconds: 600 }));
      const kind = read("kinds").find((k) => String(k["id"]) === a.kind);
      world.save(HOUSE, "drop_offs", { source: "online", state: "requested", channel: "mail", kind_id: a.kind, item_words: wordsIn(kind?.["item_word"], a.language), fault_words: a.fault, slot_at: a.at, new_name: a.name, new_email: a.email, new_phone: a.phone, language: a.language }, {}, a.key);
      return Promise.resolve();
    },
  };
}
