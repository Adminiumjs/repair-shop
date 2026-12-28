/**
 * The add-ons the app works with. An invoice is the app's own paper and its own mail: a drawn one would take the shop's
 * name, address and currency from settings the shop never sees. None is required: a quick job can be paid at the till.
 *
 *   Stripe, PayPal,   an invoice paid online, on the shop's own account.
 *   Square
 *   Inventory         a job's part that is an item of the stock is set aside there, ordered when it is missing, and leaves
 *                     the shelf when it is fitted. Without it a part is a typed line, and staff tick when it is here.
 *
 * The public holidays of the shop's country come with the app (`src/data/holidays.ts`).
 */
import { l } from "./labels.ts";

export const RANGE = "^1.0.57";

/** The first Inventory that sets stock aside for a job and says what became of it. */
export const STOCK_RANGE = "^1.0.63";
/** What stops without Inventory: nothing but the asking. */
export const PARTS_STOCK = "parts-stock";

export const ADD_ONS = {
  suggests: [
    { key: "payments-stripe", range: RANGE, checked: false, reason: l("Invoices paid online by card") },
    { key: "payments-paypal", range: RANGE, checked: false, reason: l("Invoices paid online through PayPal") },
    { key: "payments-square", range: RANGE, checked: false, reason: l("Invoices paid online through Square") },
    { key: "inventory", range: STOCK_RANGE, checked: false, reason: l("Parts are set aside for a job, ordered when missing, and off the shelf when fitted") },
  ],
  features: [{ id: PARTS_STOCK, label: l("Parts from your stock"), requires: ["inventory"] }],
};
