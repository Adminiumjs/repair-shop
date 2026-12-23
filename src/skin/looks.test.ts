/** Every pair of colours that meets on the page in the two other looks, light and dark: 4.5 for words, 3 for a control's edge. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { contrast } from "@adminiumjs/skin-kit";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "looks.css"), "utf8");
const tokensOf = (selector: string): Record<string, string> => {
  const from = css.indexOf(`${selector} {\n  --bg:`);
  expect(from, selector).toBeGreaterThan(-1);
  return Object.fromEntries([...css.slice(from, css.indexOf("}", from)).matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
};
/** A share of one colour over another, as `color-mix` makes the ground of a chosen button or a note. */
const mix = (a: string, b: string, share: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;

for (const look of ["poster", "editorial"])
  for (const theme of ["light", "dark"])
    describe(`${look}, ${theme}`, () => {
      const c = tokensOf(theme === "light" ? `.rs .sl[data-look="${look}"]` : `.rs[data-theme="dark"] .sl[data-look="${look}"]`);
      it("words on every ground", () => {
        for (const ink of ["fg", "fg-muted", "fg-subtle", "accent", "danger", "pos"]) for (const ground of ["bg", "surface", "surface-2"]) expect(contrast(c[ink]!, c[ground]!), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
        for (const ink of ["fg", "fg-muted"]) expect(contrast(c[ink]!, c["surface-3"]!), `${ink} on surface-3`).toBeGreaterThanOrEqual(4.5);
      });
      it("words on a button, a chosen one, a note and one that cannot be pressed", () => {
        expect(contrast(c["accent-fg"]!, c["accent"]!)).toBeGreaterThanOrEqual(4.5);
        for (const tone of ["accent", "warn", "danger"]) for (const ink of ["fg", tone]) expect(contrast(c[ink]!, mix(c[tone]!, c["surface"]!, 0.12)), `${ink} on ${tone}`).toBeGreaterThanOrEqual(4.5);
        if (c["off-fg"] !== undefined) expect(contrast(c["off-fg"], c["off-bg"]!)).toBeGreaterThanOrEqual(4.5);
      });
      it("a control's edge stands out", () => {
        for (const ground of ["surface", "bg"]) expect(contrast(c["border-control"]!, c[ground]!), ground).toBeGreaterThanOrEqual(3);
      });
    });

it("names only faces that are in the box, each with its licence", () => {
  for (const [, file] of css.matchAll(/url\("\.\/(fonts\/[^"]+)"\)/g)) expect(readFileSync(join(import.meta.dirname, file!)).byteLength, file).toBeGreaterThan(1000);
  for (const face of ["BricolageGrotesque", "DMSans", "Changa", "Fraunces", "LibreFranklin", "MarkaziText", "JetBrainsMono"]) expect(readFileSync(join(import.meta.dirname, "fonts", `OFL-${face}.txt`), "utf8"), face).toContain("SIL OPEN FONT LICENSE");
});
