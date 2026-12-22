/**
 * Every word in every language, for the build (Adminium's sidebar labels) and the tests, read from `translations/`. A page
 * never imports this file: it loads the one language it speaks (`load.ts`). A word is changed in the folder, never here.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { LANGUAGES } from "./languages.ts";
import { PARTS, type Part } from "./parts.ts";

type Words = Record<string, string>;
const FOLDER = join(import.meta.dirname, "..", "..", "translations");
export const wordsOf = (part: Part | "demo" | "manifest" | "mail", tag: string): Words => JSON.parse(readFileSync(join(FOLDER, part, `${tag}.json`), "utf8")) as Words;

/** Each part in each language, as far as it is written. */
export const WORDS: Record<string, Record<Part, Words>> = Object.fromEntries(LANGUAGES.map((tag) => [tag, Object.fromEntries(PARTS.map((part) => [part, wordsOf(part, tag)])) as Record<Part, Words>]));
const all = (tag: string): Words => Object.assign({}, ...PARTS.map((part) => WORDS[tag]![part])) as Words;
/** Every language's words, flattened, a word that is still open in English. */
export const MESSAGES: Record<string, Words> = Object.fromEntries(LANGUAGES.map((tag) => [tag, { ...all("en-US"), ...all(tag) }]));
