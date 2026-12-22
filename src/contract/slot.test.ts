/** What a stranger may do on the shop's page for customers, with its browser key and nothing else. `shopOn(engine, "slot", port)` opens the shop. */
import { describe, it } from "vitest";

import { why } from "../testing/shop.ts";

describe.skipIf(why !== null)("the page for customers", () => {
  it.todo("is tried as a stranger");
});
