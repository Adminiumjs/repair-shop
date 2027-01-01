/** The points to check: whole in every language, about places there are, in the shape Adminium takes. */
import { describe, expect, it } from "vitest";

import { LANGUAGES } from "../i18n/languages.ts";
import { buildManifest } from "../manifest/build.ts";
import { LEAST_WARRANTY } from "../data/warranty.ts";
import { RECORD_CLASSES } from "../manifest/record-classes.ts";
import { POINTS_TO_CHECK } from "./points-to-check.ts";

const { list, repository, country } = POINTS_TO_CHECK;
const TEXTS = ["title", "does", "why", "choice"] as const;
const manifest = buildManifest() as unknown as {
  points: unknown;
  legal: { kinds: string[] };
  emailTemplates: { key: string }[];
  requiredSchema: { tables: { ref: string; columns: { ref: string; default?: unknown }[] }[] };
};
const column = (name: string) => {
  const [table, ref] = name.split(".");
  return manifest.requiredSchema.tables.find((t) => t.ref === table)?.columns.find((c) => c.ref === ref);
};

/** No fright, and no promise: not what it costs to be wrong, nor that somebody checked it or nobody need to. */
const NEVER = /\bpenalt|\bfines?\b|strafe|\bbu(ß|ss)geld|pénalit|\bamende|\bbøde|\bpokut|غرامة|罚款|罰款|(no|without an?) (lawyer|tax advis|accountant)|(keinen|ohne) (Anwalt|Steuerberat)|guarantee that|legally (safe|compliant)|rechtssicher|—/i;

describe("the points to check", () => {
  it("are each named once, with who to ask, and nothing Adminium does not take", () => {
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(100);
    expect(new Set(list.map((p) => p.key)).size).toBe(list.length);
    for (const p of list) {
      expect(p.key).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      expect(Number.isInteger(p.rev) && p.rev >= 1, p.key).toBe(true);
      expect(["lawyer", "tax"], p.key).toContain(p.ask);
      for (const code of p.countries ?? []) expect(code, p.key).toMatch(/^[A-Z]{2}$/);
      expect(Object.keys(p).filter((k) => !["key", "rev", "ask", "countries", "where", ...TEXTS].includes(k)), p.key).toEqual([]);
    }
  });

  it("are written in the eight languages, within the length Adminium takes, with no fright and no promise", () => {
    for (const p of list) {
      for (const field of TEXTS) {
        expect(Object.keys(p[field]).sort(), `${p.key} ${field}`).toEqual([...LANGUAGES].sort());
        for (const tag of LANGUAGES) {
          const text = p[field][tag];
          const at = `${p.key} ${field} ${tag}`;
          expect(text.trim(), at).toBe(text);
          expect(text.length, at).toBeGreaterThan(0);
          expect(text.length, at).toBeLessThanOrEqual(field === "title" ? 120 : 1000);
          expect(text, at).not.toMatch(NEVER);
          if (tag !== "en-US") expect(text, at).not.toBe(p[field]["en-US"]);
        }
      }
    }
  });

  it("are about a text, an e-mail or a setting there is", () => {
    for (const p of list) {
      expect((p.where ?? []).length, p.key).toBeLessThanOrEqual(6);
      for (const where of p.where ?? []) {
        const [kind, name = ""] = where.split(":");
        if (kind === "legal") expect(manifest.legal.kinds, where).toContain(name);
        else if (kind === "email") expect(manifest.emailTemplates.map((t) => t.key), where).toContain(name);
        else {
          // The package has no folder of words Adminium reads, so no point names any.
          expect(kind, where).toBe("setting");
          expect(column(name), where).toBeDefined();
        }
      }
    }
  });

  it("are in the manifest, suggested to this app's repository", () => {
    expect(manifest.points).toEqual(POINTS_TO_CHECK);
    expect(repository).toBe("https://github.com/Adminiumjs/repair-shop");
    expect(column(`${country.table}.${country.column}`)).toBeDefined();
  });

  it("say what the app does", () => {
    const does = (key: string) => list.find((p) => p.key === key)!.does["en-US"];
    const settings = (ref: string) => column(`settings.${ref}`)!.default;
    expect(does("warranty")).toContain(`${String(LEAST_WARRANTY)} months`);
    expect(does("over-estimate")).toContain(`${String(settings("overrun_pct"))} %`);
    expect([settings("tax_rate"), settings("clock_on"), settings("split_by_technician"), settings("eu_form_on")]).toEqual([0, true, false, false]);
    const kept = Object.fromEntries(RECORD_CLASSES.map((c) => [c.key, `${String(c.keep.n)} ${c.keep.unit}`]));
    expect([kept["accounting"], kept["answers"], kept["work"]]).toEqual(["9 years", "7 years", "30 months"]);
    expect(does("records")).toMatch(/^Nine years .* seven years .* 30 months\.$/);
  });
});
