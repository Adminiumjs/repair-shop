/** English and German have every word; a language still open has no word English lacks; none says what a shop must not. */
import { describe, expect, it } from "vitest";

import { EN } from "./en.ts";
import { fill, translator } from "./index.tsx";
import { LANGUAGES } from "./locale.ts";
import { MESSAGES, WORDS, wordsOf } from "./messages.ts";
import { PARTS, WRITTEN } from "./parts.ts";

const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
const stars = (s: string) => s.match(/\*/g)?.length ?? 0;

describe("the words", () => {
  for (const tag of LANGUAGES)
    it(`${tag}: no word English lacks, each with its holes and its bold marks${(WRITTEN as readonly string[]).includes(tag) ? ", and none missing" : ""}`, () => {
      for (const part of PARTS) {
        const en = WORDS["en-US"]![part];
        const words = WORDS[tag]![part];
        expect(Object.keys(words).filter((k) => !(k in en)), part).toEqual([]);
        expect(Object.entries(words).filter(([k, v]) => v.trim() === "" || holes(v) !== holes(en[k]!) || stars(v) !== stars(en[k]!)).map(([k]) => k), part).toEqual([]);
        if ((WRITTEN as readonly string[]).includes(tag)) expect(Object.keys(en).filter((k) => !(k in words)), part).toEqual([]);
      }
    });
  it.each(["mail", "manifest"] as const)("%s: each written language has every text, with its marks", (part) => {
    const marks = (s: string) => [...s.matchAll(/\{\{.*?\}\}|\{\w+\}/g)].map((m) => m[0]).sort().join();
    const en = wordsOf(part, "en-US");
    for (const tag of WRITTEN) {
      const words = wordsOf(part, tag);
      expect(Object.keys(en).filter((k) => !words[k]?.trim() || marks(words[k]) !== marks(en[k]!)), tag).toEqual([]);
      expect(Object.keys(words).filter((k) => !(k in en)), tag).toEqual([]);
    }
  });
  it("each key sits in one part", () => {
    const seen = new Map<string, string>();
    for (const part of PARTS)
      for (const key of Object.keys(WORDS["en-US"]![part])) {
        expect(seen.get(key), key).toBeUndefined();
        seen.set(key, part);
      }
  });
  it("never offers what the shop's own till does, and has no dash for a comma in English", () => {
    const banned = /\bcash\b|bargeld|espèces|kontant|hotovost|نقد[اًي]|现金|現金/i;
    for (const [tag, words] of Object.entries(MESSAGES)) for (const [k, v] of Object.entries(words)) expect(banned.test(v), `${tag} ${k}: ${v}`).toBe(false);
    for (const [k, v] of Object.entries(EN)) expect(/ — /.test(v), k).toBe(false);
  });
  it("a language with no words reads English, never a key", () => {
    expect(translator("pt-PT")("app.name")).toBe("Repair Shop");
    expect(fill("{a} {b}", { a: 1 })).toBe("1 {b}");
  });
});
