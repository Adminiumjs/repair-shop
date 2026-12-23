/** The page for customers: whether it answers, what is missing until it does and who does it, and its address to pass on. */
import { useState } from "react";

import { Btn, Say } from "../../components/ui.tsx";
import { useI18n } from "../../i18n/index.tsx";
import type { CustomerPage as Page, PageState } from "../../staff/port.ts";

/** Adminium's own pages for what only it can switch on. */
export const ADMINIUM = { page: "/studio/settings", mails: "/studio/settings" } as const;
/** An address only this computer or this house can open. */
export const isAtHome = (url: string): boolean => /^(localhost|.*\.(local|localhost|test)|127\..*|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|\[.*\])$/.test(new URL(url).hostname);

export function PageAddress({ url, on }: { url: string; on: boolean }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => void Promise.resolve().then(() => navigator.clipboard.writeText(url)).then(() => setCopied(true), () => setCopied(false));
  return (
    <div className="su-address">
      <code dir="ltr">{url}</code>
      <span className="row wrap">
        <Btn icon={copied === true ? "check" : "copy"} onClick={copy}>{t("setup.page.copy")}</Btn>
        {on ? <a className="btn q" href={url} target="_blank" rel="noopener noreferrer">{t("setup.page.open")}</a> : null}
      </span>
      <span role="status" className="hint">{copied === null ? "" : t(copied ? "setup.page.copied" : "setup.page.notCopied")}</span>
      {isAtHome(url) ? <span className="hint">{t("setup.page.atHome")}</span> : null}
    </div>
  );
}
export const pageWords = (state: Exclude<PageState, "on">) => `setup.page.${state}` as const;
/** Beside the switch for slots: the switch says what the shop wants, this says whether a customer gets there. */
export function PageSays({ page, mayChange }: { page: Page; mayChange: boolean }) {
  const { t } = useI18n();
  if (page.state === "on") return <Say tone="pos" icon="circle-check" title={t("setup.page.on")}>{page.url === null ? null : <PageAddress on url={page.url} />}</Say>;
  return (
    <Say tone="warn" icon="circle-alert" title={t(page.state === "unknown" ? "setup.page.notAsked" : "setup.page.isOff")} act={mayChange && page.state !== "unknown" ? <a className="btn" href={ADMINIUM.page} target="_top">{t("setup.page.do")}</a> : undefined}>
      {t(pageWords(page.state))}{mayChange || page.state === "unknown" ? null : <> {t("setup.byOwner")}</>}
      {page.url === null ? null : <PageAddress on={false} url={page.url} />}
    </Say>
  );
}
