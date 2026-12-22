/** The staff side: the frame and the screen on show. A screen a person's role does not open sends them to their first one. */
import { Suspense, useEffect } from "react";

import { Loading } from "../components/States.tsx";
import { Empty } from "../components/ui.tsx";
import { useI18n } from "../i18n/index.tsx";
import { FormatProvider } from "../i18n/useFormat.tsx";
import { Frame, Page } from "../staff/Frame.tsx";
import { mayOpen, menuOf } from "../staff/nav.ts";
import { goStaff, staff, useStaff } from "../staff/state.ts";
import { STAFF_SCREENS } from "./staffScreens.ts";

export function StaffApp() {
  const { t } = useI18n();
  const { port, view, rest, toast } = useStaff((s) => s);
  const me = port?.me() ?? null;
  const allowed = me !== null && mayOpen(me, view);
  const first = me?.role == null ? undefined : menuOf(me.role).bar[0]?.view;
  useEffect(() => {
    if (!allowed && first !== undefined && first !== view) goStaff(first);
  }, [allowed, first, view]);
  useEffect(() => {
    if (toast === null) return;
    const id = setTimeout(() => staff.set({ toast: null }), 5000);
    return () => clearTimeout(id);
  }, [toast]);
  if (port === null || me === null) return null;
  const Screen = STAFF_SCREENS[view];
  return (
    <FormatProvider zone={port.zone()} currency={port.currency()}>
      <Frame me={me}>
        {allowed ? (
          <Suspense fallback={<Loading />}>
            <Screen key={`${view}/${rest ?? ""}`} port={port} rest={rest} />
          </Suspense>
        ) : me.role === null ? (
          <Page title={t("app.name")}>
            <Empty>
              <b>{t("staff.noRole")}</b> {t("staff.noRoleSub")}
            </Empty>
          </Page>
        ) : null}
        <div role="status" aria-live="polite">
          {toast !== null ? <div className="toast">{toast}</div> : null}
        </div>
      </Frame>
    </FormatProvider>
  );
}
