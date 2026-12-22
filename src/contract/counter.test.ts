/** What the counter do on a real Adminium, each as the person who does it: taking an item in, finding a job, saying what is ready, sending a message. `shopOn(engine, "counter", port)` opens the shop. */
import { describe, it } from "vitest";

import { why } from "../testing/shop.ts";

describe.skipIf(why !== null)("counter", () => {
  it.todo("is tried as the people who do it");
});
