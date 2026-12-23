/**
 * The page for customers in the shop's three looks and in a skin of its own, light and dark, and on the days a customer may
 * find: a full week, a shop that takes no requests, no opening hours, too many requests, sent; in a frame on another page.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { drawn, holdClock, listen, sound, viewport, type Scheme, type Size } from "./look.ts";

const SKIN = join(import.meta.dirname, "..", "..", "skins", "harbour");
const TYPES: Record<string, string> = { json: "application/json", css: "text/css" };
interface State {
  name: string;
  ask: string;
  path?: string;
  looks: readonly (readonly [Size, Scheme])[];
  locale?: string;
  then?: (page: Page) => Promise<void>;
}
const BOTH = [["desk", "light"], ["desk", "dark"], ["phone", "light"], ["phone", "dark"]] as const;
const PHONE = [["phone", "light"]] as const;
async function fill(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Bike/ }).or(page.getByRole("radio", { name: /^Bike/ })).first().click();
  await page.locator("textarea").first().fill("The brakes squeak.");
  await page.getByText("Thu 11 Mar").click();
  await page.getByLabel(/name/i).first().fill("Alex Test");
  await page.getByLabel(/mail/i).first().fill("alex@example.com");
  await page.getByRole("button", { name: /^(Ask|Send)/ }).last().click();
  // Sent, or told why not: never still asking for something.
  await expect(page.getByText(/We have your request|Too many tries/).first()).toBeVisible();
}
const STATES: readonly State[] = [
  { name: "bench", ask: "", looks: BOTH },
  { name: "poster", ask: "&look=poster", looks: BOTH },
  { name: "editorial", ask: "&look=editorial", looks: BOTH },
  { name: "skin", ask: "&wear=/_skin/harbour/", looks: BOTH },
  { name: "arabic", ask: "", looks: PHONE, locale: "ar-EG" },
  { name: "full-week", ask: "&page=full", looks: PHONE },
  { name: "closed-day", ask: "&page=closed", looks: PHONE },
  { name: "no-hours", ask: "&page=hours", looks: PHONE },
  { name: "off", ask: "&page=off", looks: BOTH },
  { name: "sent", ask: "", looks: PHONE, then: fill },
  { name: "too-many", ask: "&page=many", looks: PHONE, then: fill },
  { name: "legal", ask: "", path: "legal/privacy", looks: BOTH },
];
async function dress(page: Page): Promise<void> {
  await page.route((url) => url.pathname.startsWith("/_skin/harbour/"), (route) => {
    const file = new URL(route.request().url()).pathname.replace("/_skin/harbour/", "");
    return route.fulfill({ body: readFileSync(join(SKIN, file)), contentType: TYPES[file.split(".").at(-1)!] ?? "text/plain" });
  });
}
for (const s of STATES)
  for (const [size, colorScheme] of s.looks)
    test.describe(() => {
      test.use({ locale: s.locale ?? "en-US", colorScheme, viewport: viewport(size) });
      const name = `page-${s.name}-${size}-${colorScheme}`;
      test(name, async ({ page }) => {
        const said = listen(page);
        await holdClock(page);
        await dress(page);
        await page.goto(`${s.path ?? ""}?side=customer${s.ask}`);
        await page.locator("main h1").first().waitFor();
        await drawn(page);
        await s.then?.(page);
        await drawn(page);
        await expect.soft(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
        await sound(page, said);
      });
    });

test.describe(() => {
  test.use({ locale: "en-US", viewport: viewport("phone") });
  test("page-in-a-frame", async ({ page, baseURL }) => {
    const said = listen(page);
    await holdClock(page);
    await page.route("**/a-shops-own-site", (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><title>A shop</title><main><h1>A shop</h1><iframe title="Ask for a time" src="${baseURL!}?side=customer&frame=1" style="width:100%;height:560px;border:0"></iframe></main></html>` }));
    await page.goto("a-shops-own-site");
    const frame = page.frameLocator("iframe");
    await frame.locator("main h1").first().waitFor();
    await drawn(page);
    expect(await frame.locator("html").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await expect.soft(page).toHaveScreenshot("page-in-a-frame.png");
    expect(said).toEqual([]);
  });
});
