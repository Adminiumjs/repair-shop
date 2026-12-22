/** What the bench do on a real Adminium, each as the person who does it: my jobs, the board, a job with its checks and its clock, a code, the load. `shopOn(engine, "workshop", port)` opens the shop. */
import { describe, it } from "vitest";

import { why } from "../testing/shop.ts";

describe.skipIf(why !== null)("workshop", () => {
  it.todo("is tried as the people who do it");
});
