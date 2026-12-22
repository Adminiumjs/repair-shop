/**
 * Every word the manifest shows a person.
 *
 * The manifest is written in English (`tables/`, `pages.ts` …) and each English label is looked up in `translations/manifest`,
 * one file a language, keyed by the English label. English and German are written with every change, and the write stops
 * without them. The other six may stay open while the app is built (`translations/open.json` says which parts are): an open
 * label is left out, and Adminium shows the English one.
 */
import ar from "../../translations/manifest/ar-EG.json" with { type: "json" };
import cs from "../../translations/manifest/cs-CZ.json" with { type: "json" };
import da from "../../translations/manifest/da-DK.json" with { type: "json" };
import de from "../../translations/manifest/de-DE.json" with { type: "json" };
import en from "../../translations/manifest/en-US.json" with { type: "json" };
import fr from "../../translations/manifest/fr-FR.json" with { type: "json" };
import zhCn from "../../translations/manifest/zh-CN.json" with { type: "json" };
import zhTw from "../../translations/manifest/zh-TW.json" with { type: "json" };

export const LOCALES = ["en-US", "de-DE", "fr-FR", "da-DK", "cs-CZ", "ar-EG", "zh-CN", "zh-TW"] as const;
export type Tag = (typeof LOCALES)[number];
/** English always, the others as far as they are written. */
export type Labels = { "en-US": string } & Partial<Record<Tag, string>>;
/** The languages that are written with every change. */
export const WRITTEN = ["en-US", "de-DE"] as const;

type Words = Readonly<Record<string, string>>;
const WORDS: Readonly<Record<Tag, Words>> = { "en-US": en, "de-DE": de, "fr-FR": fr, "da-DK": da, "cs-CZ": cs, "ar-EG": ar, "zh-CN": zhCn, "zh-TW": zhTw };

/** Labels asked for while writing with no English or no German, so a missing one is reported with all the others. */
const missing = new Set<string>();

export function l(label: string): Labels {
  const out: Labels = { "en-US": label };
  // Only values and marks, such as a number: the same in every language.
  if (!/\p{L}/u.test(label.replace(/\{\{.*?\}\}/g, ""))) return out;
  for (const tag of LOCALES) {
    const word = WORDS[tag][label];
    if (word !== undefined) out[tag] = word;
    else if ((WRITTEN as readonly string[]).includes(tag)) missing.add(label);
  }
  return out;
}
/** A page's titles beside the English one, as `titles` wants them. */
export function titles(label: string): Partial<Record<Exclude<Tag, "en-US">, string>> {
  const { "en-US": _en, ...rest } = l(label);
  return rest;
}
/** Every label with no English or no German yet: empty before `manifest.json` may be written. */
export const unwritten = (): string[] => [...missing].sort();
