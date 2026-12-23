/**
 * THE PAGE INSIDE THE SHOP'S OWN WEBSITE. The shop's site holds it in a frame as tall as its content; Adminium only lets
 * the sites the shop listed do that. Only the form and its answer show there: a legal page opens in a tab of its own.
 */
import { readFrame, startFrame, type FrameLink } from "@adminiumjs/public-client/frame";

import { baseOf } from "./base.ts";

/** What a frame shows, by name. */
export const FRAMED_SCREENS = ["slot", "done"] as const;

/** Joined to the site this page stands in, or null on an address of its own. `origins`: the sites the shop listed. */
export function joinSite(origins: readonly string[]): FrameLink | null {
  if (typeof window === "undefined" || readFrame() === null) return null;
  const root = document.getElementById("root") ?? undefined;
  return startFrame({ origins, screens: FRAMED_SCREENS, base: baseOf(location.pathname), ...(root === undefined ? {} : { root }) });
}
