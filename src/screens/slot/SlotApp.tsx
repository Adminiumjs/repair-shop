/** The page for customers: asking for a drop-off slot, and the shop's legal pages. */
import type { PublicPort } from "../../data/public/port.ts";
import { useI18n } from "../../i18n/index.tsx";
import type { CustomerView } from "../../surface-nav.ts";

export default function SlotApp({ view }: { port: PublicPort; view: CustomerView; rest: string | null }) {
  const { t } = useI18n();
  return (
    <main id="main" className="s-main">
      <h1>{t(view === "legal" ? "legal.title" : "slot.title")}</h1>
      <p className="mut">{t("staff.notBuilt")}</p>
    </main>
  );
}
