/** The shop's texts: short, with the job's number and, last, the way to the customer's page where there is one. Adminium adds how to stop. */
import { LOCALES, type Labels, type Tag } from "../manifest/labels.ts";
import { LEADS, TEXT_KINDS, templateKey } from "../manifest/message-kinds.ts";
import { fill, LAYOUTS } from "./emails.ts";
import { MAIL_WORDS } from "./words.ts";

/** A text about an estimate says how to answer: the link, or, where there is none, to call. Any other only ends with the link. */
const said = (kind: string, words: Record<string, string | undefined>, marks: Record<string, string>, tag: Tag): string => {
  const text = words[`${kind}.text`]!;
  if (text.includes("{ANSWER}")) return fill(text, { ...marks, "{ANSWER}": `{{status_link|${words["page.byPhone"] ?? ""}}}` }, tag);
  return `${fill(text, marks, tag)}${LEADS.includes(kind) ? " {{status_link|}}" : ""}`;
};

export const textTemplates = (l: (label: string) => Labels) =>
  TEXT_KINDS.map(({ kind, name }) => {
    const layout = LAYOUTS[kind.replace(/_text$/, "")]!;
    const marks = { ...layout.marks, ...(layout.body === undefined ? {} : { "{WORDS}": layout.body }) };
    return {
      key: templateKey(kind),
      name: l(name),
      locales: Object.fromEntries(LOCALES.filter((tag) => MAIL_WORDS[tag][`${kind}.text`] !== undefined).map((tag) => [tag, { body: said(kind, MAIL_WORDS[tag], marks, tag) }])),
    };
  });
