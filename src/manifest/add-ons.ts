/**
 * The add-ons the app works with. An invoice is the app's own paper and its own mail: a drawn one would take the shop's
 * name, address and currency from settings the shop never sees. None is required: a tailor needs no stock, and a quick job can be paid at the till.
 *
 *   Inventory         parts on the shelf, suppliers and orders. Without it a part is a typed line, and staff tick when it is here.
 *   Stripe, PayPal,   an invoice paid online, on the shop's own account.
 *   Square
 *   Public holidays   days to close on.
 */
import { l } from "./labels.ts";

export const RANGE = "^1.0.57";
export const PARTS_STOCK = "parts-stock";

export const ADD_ONS = {
  suggests: [
    { key: "inventory", range: RANGE, checked: true, reason: l("Parts on the shelf, set aside and ordered") },
    { key: "payments-stripe", range: RANGE, checked: false, reason: l("Invoices paid online by card") },
    { key: "payments-paypal", range: RANGE, checked: false, reason: l("Invoices paid online through PayPal") },
    { key: "payments-square", range: RANGE, checked: false, reason: l("Invoices paid online through Square") },
    { key: "holiday-calendars", range: RANGE, checked: false, reason: l("Public holidays to close on") },
  ],
  features: [
    { id: PARTS_STOCK, label: l("Parts from stock"), requires: ["inventory"] },
  ],
};
