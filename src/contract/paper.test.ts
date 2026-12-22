/** The paper the counter prints says what the screen says: Invoices & Receipts draws the sums the shop's own rows hold. */
import { describe, expect, it } from "vitest";

import { ENGINES, missingAddOns, ok, type Engine } from "../testing/contract-harness.ts";
import { PORT_BASE, shopOn, why } from "../testing/shop.ts";

const cannot = why ?? missingAddOns("invoices");
if (cannot !== null && process.env["ADMINIUM_REQUIRE_CONTRACT"] === "1") throw new Error(`the contract must run here, and cannot: ${cannot}`);

describe.skipIf(cannot !== null)(`paper${cannot === null ? "" : `, skipped: ${cannot}`}`, () => {
  ENGINES.forEach(([engine, available], i) => {
    describe.skipIf(!available)(`on ${engine}`, () => {
      const shop = shopOn(engine as Engine, "paper", PORT_BASE + 128 + i * 4, { addOns: ["invoices"] });

      it("VAT is rounded a line at a time and added up, on the row and on the paper: 117.00 is 98.31 and 18.69", async () => {
        const counter = shop.staff.counter.caller;
        const { jobs, person } = await shop.dropOff();
        const line = (title: string, price: number) => ({ title, quantity: 1, price, tax_rate: 19, with_tax: true });
        // The three jobs of one drop-off in the sample.
        const invoice = await shop.make("invoices", { drop_off_id: jobs[0]!["drop_off_id"], person_id: person["id"], buyer_name: "Hanna Vogt" }, { invoice_lines: [line("Small service", 35), line("Small service", 35), line("Flat tyre", 12), line("Small service", 35)] }, counter);
        const row = await shop.row("invoices", invoice["id"], counter);
        expect([row["net"], row["tax"], row["total"]].map(Number)).toEqual([98.31, 18.69, 117]);

        const drawn = ok(await counter.post<{ contentUrl: string; printUrl: string }>("/api/v1/apps/repairs/documents/render", { kind: "invoice", ref: "invoices", pk: { id: invoice["id"] }, locale: "en-US" }), 201);
        const page = await counter.get<string>(drawn.printUrl);
        const text = (typeof page.body === "string" ? page.body : JSON.stringify(page.body)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
        for (const sum of ["98.31", "18.69", "117.00"]) expect(text, sum).toContain(sum);
      }, 120_000);
    });
  });
});
