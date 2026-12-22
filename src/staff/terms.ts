/**
 * The shop's terms for a staff screen. They are public and are read where a customer reads them: with the key of the
 * shop's own public pages, which stand beside the staff side (`/apps/repairs/staff/` and `/apps/repairs/customer/`).
 */
import { resolveCustomerConfig } from "@adminiumjs/public-client/config";

import type { Terms } from "./port.ts";

const beside = (path: string): string => path.replace(/\/staff(\/|$)/, "/customer/");
export async function termsOf(base: string, pathname: string, fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init)): Promise<Terms | null> {
  if (!base.endsWith("staff/")) return null;
  const config = await resolveCustomerConfig({ baked: { baseUrl: undefined, publishableKey: undefined }, hosted: true, base: beside(base), pathname: beside(pathname), fetch: fetchImpl }).catch(() => null);
  if (config === null || config === "closed") return null;
  const { createPublicClient } = await import("@adminiumjs/public-client");
  const legal = await createPublicClient({ baseUrl: config.baseUrl, publishableKey: config.publishableKey, fetch: fetchImpl })?.legal().catch(() => null);
  const text = legal?.texts["terms"];
  return legal == null || legal.version === null || text === undefined ? null : { version: String(legal.version), body: text.body, language: text.language ?? "en-US" };
}
