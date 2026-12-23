/**
 * The shop's legal texts for a staff screen. They are public and are read where a customer reads them: with the key of the
 * shop's own public pages, which stand beside the staff side (`/apps/repairs/staff/` and `/apps/repairs/customer/`).
 */
import { resolveCustomerConfig } from "@adminiumjs/public-client/config";

import { SHOP_TEXTS, type ShopText, type Terms } from "./port.ts";

const beside = (path: string): string => path.replace(/\/staff(\/|$)/, "/customer/");
async function legalOf(base: string, pathname: string, fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init)) {
  if (!base.endsWith("staff/")) return null;
  const config = await resolveCustomerConfig({ baked: { baseUrl: undefined, publishableKey: undefined }, hosted: true, base: beside(base), pathname: beside(pathname), fetch: fetchImpl }).catch(() => null);
  if (config === null || config === "closed") return null;
  const { createPublicClient } = await import("@adminiumjs/public-client");
  return (await createPublicClient({ baseUrl: config.baseUrl, publishableKey: config.publishableKey, fetch: fetchImpl })?.legal().catch(() => null)) ?? null;
}
export async function termsOf(...where: Parameters<typeof legalOf>): Promise<Terms | null> {
  const legal = await legalOf(...where);
  const text = legal?.texts["terms"];
  return legal === null || legal.version === null || text === undefined ? null : { version: String(legal.version), body: text.body, language: text.language ?? "en-US" };
}
/** Which of the shop's texts its customers can read today. */
export async function publishedOf(...where: Parameters<typeof legalOf>): Promise<ShopText[]> {
  const legal = await legalOf(...where);
  return legal === null || legal.version === null ? [] : SHOP_TEXTS.filter((kind) => (legal.texts[kind]?.body.trim() ?? "") !== "");
}
