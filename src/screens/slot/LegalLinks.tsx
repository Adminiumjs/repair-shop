/** The shop's own legal pages, the ones it has published. The page draws them itself under every look and every skin. */
import { Go } from "../../components/ui.tsx";
import { LEGAL_KINDS, type Legal, type LegalKind } from "../../data/public/port.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { goLegal, legalHref } from "./links.ts";

export const LEGAL_WORD: Record<LegalKind, MessageKey> = { notice: "legal.notice", privacy: "legal.privacy", terms: "legal.terms", accessibility: "legal.accessibility" };

export function LegalLinks({ legal }: { legal: Legal }) {
  const { t } = useI18n();
  const kinds = LEGAL_KINDS.filter((kind) => legal.texts[kind] !== undefined);
  if (kinds.length === 0) return null;
  return (
    <nav className="sl-legal" data-kit-band="" aria-label={t("legal.title")}>
      {kinds.map((kind) => (
        <Go key={kind} href={legalHref(kind)} onGo={() => goLegal(kind)}>
          {t(LEGAL_WORD[kind])}
        </Go>
      ))}
    </nav>
  );
}
