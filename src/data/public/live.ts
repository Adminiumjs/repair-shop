/** The customers' page on a live install: Adminium's public API with the shop's browser key. */
import type { PublicClient } from "@adminiumjs/public-client";

import type { PublicPort } from "./port.ts";

export async function livePublic(client: PublicClient): Promise<PublicPort> {
  const served = await client.config();
  const offset = served.now === undefined ? 0 : Date.parse(served.now) - Date.now();
  return { source: "live", now: () => Date.now() + offset, zone: () => served.timezone, currency: () => served.currency ?? "EUR" };
}
