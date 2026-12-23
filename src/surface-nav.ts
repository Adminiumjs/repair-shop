/**
 * The app's screens as data: the one list the builds and the pages read. The kit keeps the address in step with it, and
 * a staff build writes it down for Adminium's sidebar.
 *
 * Icons are lucide names: the Vite config reads this module, so nothing here may touch the page.
 */
import type { SurfaceNavEntry, SurfaceParamEntry } from "@adminiumjs/app-kit/url";

import type { MessageKey } from "./i18n/en.ts";

/** The `/apps/<key>/` part of an address: the manifest's key. */
export const APP_KEY = "repairs";
export const APP_LABEL_KEY: MessageKey = "app.name";

export type StaffView =
  // the counter
  | "today" | "dropoff" | "intake" | "photos" | "promise" | "slip" | "jobs" | "handover" | "quick" | "comeback" | "items" | "messages" | "people"
  // the workshop
  | "board" | "myjobs" | "job" | "checks" | "code"
  // estimates and parts
  | "answer" | "findings" | "parts" | "estimate" | "waiting" | "euform"
  // money and the shelf
  | "ready" | "payment" | "invoice" | "notcollected" | "leftitem" | "load" | "figures"
  // set-up
  | "setup" | "kinds" | "packages" | "hours" | "settings";
export type CustomerView = "slot" | "legal";
export type View = CustomerView | StaffView;

type Entry = SurfaceNavEntry<View> & { labelKey: MessageKey };

const FRONT = "table:@handovers:create";
const OFFICE = "table:@credits:create";
const SHOP = "table:@kinds:update";

export const SURFACE_NAV = [
  // ── the page for customers: asking for a drop-off slot takes the empty path, so a shop's own domain opens on it ──
  { id: "slot", path: "", view: "slot", side: "customer", labelKey: "nav.slot" },
  // ── the staff side: a row is offered in Adminium's sidebar to whoever holds its `requires` ──
  { id: "today", path: "today", view: "today", side: "staff", icon: "house", labelKey: "nav.today", requires: FRONT },
  { id: "dropoff", path: "drop-off", view: "dropoff", side: "staff", icon: "inbox", labelKey: "nav.dropoff", requires: FRONT },
  { id: "photos", path: "drop-off/photos", view: "photos", side: "staff", icon: "camera", labelKey: "nav.photos", requires: FRONT },
  { id: "quick", path: "quick-job", view: "quick", side: "staff", icon: "zap", labelKey: "nav.quick", requires: FRONT },
  { id: "myjobs", path: "my-jobs", view: "myjobs", side: "staff", icon: "wrench", labelKey: "nav.myjobs", requires: "table:@times:create" },
  { id: "board", path: "board", view: "board", side: "staff", icon: "columns-3", labelKey: "nav.board", requires: "table:@times:create" },
  { id: "jobs", path: "jobs", view: "jobs", side: "staff", icon: "search", labelKey: "nav.jobs", requires: "table:@times:create" },
  { id: "waiting", path: "waiting", view: "waiting", side: "staff", icon: "hourglass", labelKey: "nav.waiting", requires: FRONT },
  { id: "ready", path: "ready", view: "ready", side: "staff", icon: "circle-check", labelKey: "nav.ready", requires: FRONT },
  { id: "messages", path: "messages", view: "messages", side: "staff", icon: "message-square", labelKey: "nav.messages", requires: FRONT },
  { id: "people", path: "customers", view: "people", side: "staff", icon: "users-round", labelKey: "nav.people", requires: FRONT },
  { id: "items", path: "items", view: "items", side: "staff", icon: "package", labelKey: "nav.items", requires: FRONT },
  { id: "load", path: "load", view: "load", side: "staff", icon: "calendar-range", labelKey: "nav.load", requires: FRONT },
  { id: "notcollected", path: "not-collected", view: "notcollected", side: "staff", icon: "archive", labelKey: "nav.notcollected", requires: FRONT },
  { id: "figures", path: "figures", view: "figures", side: "staff", icon: "chart-column", labelKey: "nav.figures", requires: OFFICE },
  { id: "setup", path: "set-up", view: "setup", side: "staff", icon: "settings", labelKey: "nav.setup", requires: SHOP },
  { id: "kinds", path: "kinds", view: "kinds", side: "staff", icon: "list-checks", labelKey: "nav.kinds", requires: SHOP },
  { id: "packages", path: "packages", view: "packages", side: "staff", icon: "tag", labelKey: "nav.packages", requires: SHOP },
  { id: "hours", path: "opening-hours", view: "hours", side: "staff", icon: "clock", labelKey: "nav.hours", requires: SHOP },
  { id: "settings", path: "settings", view: "settings", side: "staff", icon: "sliders-horizontal", labelKey: "nav.settings", requires: SHOP },
] as const satisfies readonly Entry[];

/** A row's id, a job's number, or a draft's own key, as it stands in an address. */
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const staff = <V extends StaffView>(view: V, path: string) => ({ id: `${view}-of`, path, view, side: "staff" as const, rest: ID });

/** The screens an address with one more part reaches: the part is the row's id. Never in a menu. */
export const SURFACE_PARAMS = [
  { id: "legal", path: "legal", view: "legal", side: "customer", rest: ID },
  // A drop-off on its way in; the part is its draft's key, and the drop-off's id once it is saved.
  staff("intake", "drop-off/item"), staff("photos", "drop-off/photos"), staff("promise", "drop-off/promise"), staff("slip", "drop-off/slip"),
  staff("job", "jobs"), staff("checks", "checks"), staff("code", "code"),
  staff("handover", "handover"), staff("comeback", "comeback"), staff("items", "items"), staff("people", "customers"),
  staff("findings", "findings"), staff("estimate", "estimates"), staff("answer", "answer"), staff("parts", "parts"), staff("euform", "eu-form"),
  staff("invoice", "invoice"), staff("payment", "payment"), staff("leftitem", "not-collected"),
  staff("setup", "set-up"), staff("kinds", "kinds"), staff("packages", "packages"), staff("settings", "settings"),
] as const satisfies readonly SurfaceParamEntry<View>[];
