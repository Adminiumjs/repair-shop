/**
 * The five kinds of item a shop starts from, as `seeds/kinds/<key>.json` has them: words, fields, questions, checks and
 * packages, without prices (a shop types its own). `rowsOf` makes the rows of one kind, for a save with its children.
 */
import appliance from "../../seeds/kinds/appliance.json" with { type: "json" };
import bike from "../../seeds/kinds/bike.json" with { type: "json" };
import garage from "../../seeds/kinds/garage.json" with { type: "json" };
import phone from "../../seeds/kinds/phone.json" with { type: "json" };
import tailor from "../../seeds/kinds/tailor.json" with { type: "json" };
import type { Row } from "../data/rows.ts";

/** One text in the languages it is written in. */
export type Words = { "en-US": string } & Record<string, string>;
interface Choice {
  key: string;
  label: Words;
}
export interface KindSeed {
  key: string;
  name: Words;
  item_word: Words;
  plural: Words;
  /** What the page for customers calls it, where `item_word` says too little to a stranger. */
  page_word?: Words;
  icon: string;
  position: number;
  /** The columns of the kind that are not as a new kind has them (`clock_on`, `code_possible` …). */
  flags: Record<string, boolean>;
  fields: { key: string; label: Words; type: string; on: string; choices?: Choice[] }[];
  questions: { key: string; text: Words; answer: string; choices?: Choice[]; online?: boolean; warn_on?: string; warning?: Words }[];
  checklists: { key: string; name: Words; when: string; items: { key: string; text: Words; safety?: boolean; needs_value?: boolean; needs_photo?: boolean }[] }[];
  /** Without a price, and without a warranty of their own: every line begins with the 24 months of the column. */
  packages: { key: string; name: Words; minutes: number; quick?: boolean; price_from?: boolean }[];
}
export const KIND_SEEDS: readonly KindSeed[] = [bike, phone, appliance, garage, tailor] as unknown as KindSeed[];

const placed = <T extends object>(list: readonly T[]): (T & { position: number })[] => list.map((one, i) => ({ ...one, position: i + 1 }));
/** A kind's own row, and the rows below it by their table; a checklist carries its items. */
export function rowsOf(seed: KindSeed): { kind: Row; fields: Row[]; questions: Row[]; checklists: { row: Row; items: Row[] }[]; packages: Row[] } {
  const { fields, questions, checklists, packages, flags, ...kind } = seed;
  return {
    kind: { ...kind, ...flags },
    fields: placed(fields),
    questions: placed(questions),
    checklists: checklists.map(({ items, ...row }) => ({ row, items: placed(items) })),
    packages: placed(packages),
  };
}
