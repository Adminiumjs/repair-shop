/** Said to whoever makes an invoice while the shop has neither a tax number nor a VAT number. It does not hold them up. */
import { useI18n } from "../i18n/index.tsx";
import { mayOpen } from "../staff/nav.ts";
import type { StaffPort } from "../staff/port.ts";
import { INVOICES } from "../staff/ports/money.ts";
import { hasTaxNumber } from "../staff/ports/setup.ts";
import { goStaff, useStaff } from "../staff/state.ts";
import { Btn, Say } from "./ui.tsx";

export function NoTaxNumber({ port }: { port: StaffPort }) {
  const { t } = useI18n();
  const shop = useStaff((s) => s.shop);
  if (hasTaxNumber(shop)) return null;
  // The Invoices add-on prints its own settings' number: only what the app prints itself lacks one.
  const pdfs = port.addOns().includes(INVOICES);
  const may = mayOpen(port.me(), "settings");
  return (
    <Say tone="warn" icon="receipt-text" title={t(pdfs ? "tax.noneHere" : "tax.none")} act={may ? <Btn onClick={() => goStaff("settings", "invoices")}>{t("tax.type")}</Btn> : undefined}>
      {t(pdfs ? (may ? "tax.noneHereYou" : "tax.noneHereThey") : may ? "tax.noneYou" : "tax.noneThey")}
    </Say>
  );
}
