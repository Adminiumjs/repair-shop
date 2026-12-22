/** Each screen as somebody who works there sees it: a picture, light and dark, and axe. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SCREENS = [
  { name: "today", as: "miriam", path: "today" },
  { name: "my-jobs", as: "timo", path: "my-jobs", width: 390 },
] as const;

for (const s of SCREENS)
  for (const scheme of ["light", "dark"] as const)
    test(`${s.name} (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width: "width" in s ? s.width : 1366, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`${s.path}?side=staff&as=${s.as}`);
      await page.locator("main h1").waitFor();
      await page.evaluate(() => document.fonts.ready);
      expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
      await expect(page).toHaveScreenshot(`${s.name}-${scheme}.png`);
    });
