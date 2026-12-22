import type { ScreenProps } from "../../app/staffScreens.ts";
import { Empty } from "../../components/ui.tsx";
import { useI18n } from "../../i18n/index.tsx";
import { Page } from "../../staff/Frame.tsx";

export default function NotCollected(_: ScreenProps) {
  const { t } = useI18n();
  return (
    <Page title={t("money.notcollected.title")}>
      <Empty>{t("staff.notBuilt")}</Empty>
    </Page>
  );
}
