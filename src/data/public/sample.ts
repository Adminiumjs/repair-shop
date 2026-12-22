/** The customers' page on the made-up shop. */
import type { World } from "../world.ts";
import type { PublicPort } from "./port.ts";

export const samplePublic = (world: World): PublicPort => ({ source: "sample", now: () => world.now(), zone: () => world.zone, currency: () => "EUR" });
