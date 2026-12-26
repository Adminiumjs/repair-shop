/**
 * The add-ons the app works with. An invoice is the app's own paper and its own mail: a drawn one would take the shop's
 * name, address and currency from settings the shop never sees. None is required: a quick job can be paid at the till.
 *
 *   Stripe, PayPal,   an invoice paid online, on the shop's own account.
 *   Square
 *   Inventory         counts parts beside the app. A part of a job is a typed line, and staff tick when it is here: jobs do
 *                     not take from the shelf yet (`pending.ts`), so it is not ticked and no feature asks for it.
 *
 * The public holidays of the shop's country come with the app (`src/data/holidays.ts`).
 */
import { l } from "./labels.ts";

export const RANGE = "^1.0.57";

export const ADD_ONS = {
  suggests: [
    { key: "payments-stripe", range: RANGE, checked: false, reason: l("Invoices paid online by card") },
    { key: "payments-paypal", range: RANGE, checked: false, reason: l("Invoices paid online through PayPal") },
    { key: "payments-square", range: RANGE, checked: false, reason: l("Invoices paid online through Square") },
    { key: "inventory", range: RANGE, checked: false, reason: l("Counts your parts on its own. Jobs don't take from it yet") },
  ],
};
