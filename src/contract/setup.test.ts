/** What set-up do on a real Adminium, each as the person who does it: the kinds, their packages, the hours, the settings. `shopOn(engine, "setup", port)` opens the shop. */
import { describe, it } from "vitest";

import { why } from "../testing/shop.ts";

describe.skipIf(why !== null)("setup", () => {
  it.todo("is tried as the people who do it");
});
