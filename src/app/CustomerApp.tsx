/** The customers' side: Bench around the page on show. It carries no staff screen and no sample. */
import { FormatProvider } from "../i18n/useFormat.tsx";
import { useI18n } from "../i18n/index.tsx";
import SlotApp from "../screens/slot/SlotApp.tsx";
import { useCustomer } from "../state/customer.ts";
import { Caught } from "./Caught.tsx";

export function CustomerApp() {
  const { locale, dir } = useI18n();
  const { port, view, rest, theme } = useCustomer((s) => s);
  if (port === null) return null;
  return (
    <FormatProvider zone={port.zone()} currency={port.currency()}>
      <div className="rs customer" data-side="customer" data-theme={theme} dir={dir} lang={locale}>
        <Caught side="customer" at={`${view}/${rest ?? ""}`} page={(said) => <main className="s-main">{said}</main>}>
          <SlotApp port={port} view={view} rest={rest} />
        </Caught>
      </div>
    </FormatProvider>
  );
}
