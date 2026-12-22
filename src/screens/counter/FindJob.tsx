import type { ScreenProps } from "../../app/staffScreens.ts";
import { Empty } from "../../components/ui.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { Page } from "../../staff/Frame.tsx";

export default function FindJob(_: ScreenProps) {
  const { t } = useI18n();
  return (
    <Page title={t("counter.jobs.title")}>
      <Empty>{t("staff.notBuilt")}</Empty>
    </Page>
  );
}
