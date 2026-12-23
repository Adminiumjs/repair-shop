/**
 * What a visitor can look at, from both sides: for each story whoever in the shop sees it best and on which screen, and the
 * customer it is about. Rows are found by their number, so the sample may grow around them.
 *
 * Demo build only (`card.ts` reads the ids for the website's card, so nothing here may touch the page).
 */
import type { StaffView } from "../surface-nav.ts";
import type { DemoShop } from "./shop.ts";

export type ShopPerson = "miriam" | "timo" | "aylin" | "henrik" | "katja";
export interface Story {
  id: string;
  icon: "bike" | "smartphone" | "hourglass" | "lock" | "shield-alert" | "file-text" | "users-round" | "repeat" | "receipt" | "archive" | "zap";
  as: ShopPerson;
  view: StaffView;
  /** The screen's own part of the address, and the customer, as the shop has them now. */
  rest: (shop: DemoShop) => string | null;
  customer: (shop: DemoShop) => string | null;
  /** The message that tells it best; the newest one when there is none. */
  mail?: string;
  /** Which job the customer's page is about; none when it is about all of them. */
  job?: (shop: DemoShop) => string;
}
const job = (no: string) => (shop: DemoShop) => String(shop.job(no)["id"]);
const whose = (no: string) => (shop: DemoShop) => String(shop.job(no)["person_id"]);
const till = (shop: DemoShop) => shop.lastAtTheTill();

export const STORIES: readonly Story[] = [
  { id: "extra", icon: "bike", as: "timo", view: "job", rest: job("R-1042"), customer: whose("R-1042"), job: job("R-1042"), mail: "approve" },
  { id: "part", icon: "hourglass", as: "miriam", view: "parts", rest: job("R-1036"), customer: whose("R-1036"), job: job("R-1036"), mail: "waiting" },
  { id: "phone", icon: "smartphone", as: "henrik", view: "job", rest: job("R-1044"), customer: whose("R-1044"), job: job("R-1044"), mail: "received" },
  { id: "code", icon: "lock", as: "henrik", view: "code", rest: job("R-1039"), customer: whose("R-1039"), job: job("R-1039"), mail: "received" },
  { id: "declined", icon: "shield-alert", as: "aylin", view: "job", rest: job("R-1031"), customer: whose("R-1031"), job: job("R-1031"), mail: "answer_receipt" },
  { id: "replaced", icon: "file-text", as: "miriam", view: "estimate", rest: job("R-1040"), customer: whose("R-1040"), job: job("R-1040"), mail: "approve" },
  { id: "family", icon: "users-round", as: "miriam", view: "slip", rest: (shop) => String(shop.dropOff("D-0418")["id"]), customer: (shop) => String(shop.dropOff("D-0418")["person_id"]), job: job("R-1045"), mail: "received" },
  { id: "comeback", icon: "repeat", as: "aylin", view: "job", rest: job("R-1043"), customer: whose("R-1043"), job: job("R-1043"), mail: "received" },
  { id: "till", icon: "receipt", as: "miriam", view: "invoice", rest: (shop) => String(till(shop)["invoice_id"]), customer: (shop) => String(till(shop)["person_id"]), mail: "payment_receipt" },
  { id: "left", icon: "archive", as: "katja", view: "notcollected", rest: () => null, customer: whose("R-0934"), job: job("R-0934"), mail: "left_notice" },
  { id: "quick", icon: "zap", as: "miriam", view: "quick", rest: () => null, customer: () => null, job: job("R-1048") },
];
export const storyOf = (id: string | null): Story | null => STORIES.find((s) => s.id === id) ?? null;
