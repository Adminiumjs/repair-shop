/**
 * The shop's own legal pages, drawn from Adminium's small Markdown as text and never as HTML. A text is shown in the
 * language it was written in, and the page says so when that is not the reader's: nobody translates a legal text for them.
 */
import { parse, type Block, type Inline } from "@adminiumjs/legal-kit";

import { Go, Say } from "../components/ui.tsx";
import type { Legal } from "../data/public/port.ts";
import { useI18n } from "../i18n/index.tsx";
import { useFormat } from "../i18n/useFormat.tsx";
import { LEGAL_WORD } from "../screens/slot/LegalLinks.tsx";
import { goSlot, legalKindOf, slotHref } from "../screens/slot/links.ts";

const base = (tag: string) => tag.toLowerCase().split("-")[0]!;
const Words = ({ line }: { line: Inline[] }) => (
  <>{line.map((x, i) => (x.kind === "link" ? <a key={i} href={x.href} rel="noopener noreferrer">{x.text}</a> : <span key={i}>{x.text}</span>))}</>
);
function BlockOf({ b }: { b: Block }) {
  if (b.kind === "heading") return <h2 className="h3">{b.text}</h2>;
  if (b.kind === "para") return <p><Words line={b.text} /></p>;
  const items = b.items.map((it, i) => <li key={i}><Words line={it} /></li>);
  return b.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
}

export default function LegalPage({ legal, rest }: { legal: Legal; rest: string | null }) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const kind = legalKindOf(rest);
  const text = kind === null ? undefined : legal.texts[kind];
  const back = <p><Go href={slotHref()} onGo={goSlot}>{t("legal.back")}</Go></p>;
  if (kind === null || text === undefined)
    return (
      <>
        <h1>{t("legal.none")}</h1>
        <p className="sl-lead">{t("legal.noneSub")}</p>
        {back}
      </>
    );
  const foreign = text.language !== null && base(text.language) !== base(locale);
  return (
    <article className="sl-text">
      <h1>{t(LEGAL_WORD[kind])}</h1>
      {legal.version !== null && legal.publishedAt !== null ? <p className="sm mut">{t("legal.version", { n: legal.version, day: f.date(legal.publishedAt) })}</p> : null}
      {foreign ? <Say tone="info" icon="languages">{t("legal.notTranslated", { language: new Intl.DisplayNames([locale], { type: "language" }).of(base(text.language!)) ?? text.language! })}</Say> : null}
      <div className="sl-body" lang={text.language ?? undefined} dir="auto">
        {parse(text.body).map((b, i) => <BlockOf key={i} b={b} />)}
      </div>
      {back}
    </article>
  );
}
