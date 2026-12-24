/**
 * The demo as the website shows it: the build for the demo's own address, no server behind it. Each story is reached in two
 * presses from the start, from the shop's side and from the customer's, on a desk and on a phone; and nothing asks any other
 * machine.
 */
import { expect, test, type Page } from "@playwright/test";

import { drawn, holdClock, listen, sound, viewport } from "./look.ts";

const DEMO = `http://127.0.0.1:${String(Number(process.env["VISUAL_PORT"] ?? 5379) + 1)}/demo/repair-shop/app/`;
const start = async (page: Page, more = "") => {
  await holdClock(page);
  await page.goto(`${DEMO}?day=2027-01-12${more}`);
  await page.locator(".dm-bar").waitFor();
  await drawn(page);
};
const STORIES = ["extra", "part", "phone", "code", "declined", "replaced", "family", "comeback", "till", "left", "quick"];

for (const size of ["desk", "phone"] as const)
  STORIES.forEach((story, i) =>
    test.describe(() => {
      test.use({ locale: "en-US", viewport: viewport(size), colorScheme: i % 2 === 0 ? "light" : "dark" });
      test(`demo-${story}-${size}`, async ({ page }) => {
        const said = listen(page);
        await start(page);
        for (const side of [0, 1]) {
          await page.getByRole("button", { name: "Stories", exact: true }).click();
          const card = page.getByRole("dialog").locator("li").nth(i);
          await card.getByRole("button").nth(side).click();
          await expect(page.getByRole("dialog")).toHaveCount(0);
          await drawn(page);
          // Photographed once each: the shop's side as on its desk, the customer's as on their phone.
          if ((side === 0) === (size === "desk")) await expect.soft(page).toHaveScreenshot(`demo-${story}-${side === 0 ? "shop" : "customer"}-${size}.png`);
          await sound(page, said);
        }
      });
    }),
  );
for (const [name, size, colorScheme, locale] of [["start", "desk", "light", "en-US"], ["start", "phone", "dark", "de-DE"], ["start-arabic", "phone", "light", "ar-EG"], ["start-french", "phone", "light", "fr-FR"], ["start-danish", "phone", "light", "da-DK"], ["start-czech", "phone", "light", "cs-CZ"], ["start-simplified", "phone", "light", "zh-CN"], ["start-traditional", "phone", "light", "zh-TW"]] as const)
  test.describe(() => {
    test.use({ locale, colorScheme, viewport: viewport(size) });
    test(`demo-${name}-${size}`, async ({ page }) => {
      const said = listen(page);
      await start(page);
      await expect.soft(page).toHaveScreenshot(`demo-${name}-${size}.png`);
      await sound(page, said);
      for (const sheet of [".dm-who", ".dm-bar button:nth-last-of-type(2)"]) {
        await page.locator(sheet).first().click();
        await page.getByRole("dialog").waitFor();
        await sound(page, said);
        await page.keyboard.press("Escape");
      }
    });
  });
test.describe(() => {
  test.use({ locale: "en-US", viewport: viewport("phone") });
  test("demo-website", async ({ page }) => {
    const said = listen(page);
    await start(page);
    await page.locator(".dm-who").click();
    await page.getByRole("dialog").getByRole("button", { name: /website/ }).click();
    await page.locator(".rs.customer main h1").waitFor();
    await drawn(page);
    await expect.soft(page).toHaveScreenshot("demo-website-phone.png");
    await sound(page, said);
  });
});
