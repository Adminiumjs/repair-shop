/** What money and the shelf do on a real Adminium, each as the person who does it: an invoice, a payment, handing over, what nobody came for, the figures. `shopOn(engine, "money", port)` opens the shop. */
import { describe, it } from "vitest";

import { why } from "../testing/shop.ts";

describe.skipIf(why !== null)("money", () => {
  it.todo("is tried as the people who do it");
});
