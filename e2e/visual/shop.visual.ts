/**
 * The frame as somebody who works there sees it: each role's first screen on a counter's screen, a tablet and a phone, light
 * and dark, in English, German and Arabic, with the menus open. Axe looks at the whole page; the picture is of the
 * frame alone, so it stays the same while the screens inside it change.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const SIZES = { desk: [1366, 800], tablet: [1024, 768], phone: [390, 760] } as const;
interface Shot {
  name: string;
  path: string;
  size: keyof typeof SIZES;
  locale?: string;
  /** A page without the staff's frame: looked at, and not photographed here. */
  bare?: true;
  /** What is pressed before the picture. */
  then?: (page: Page) => Promise<void>;
}
const as = (who: string, path: string, more = "") => `${path}?side=staff&as=${who}${more}`;
const openMenu = async (page: Page) => {
  await page.locator("button.me:visible").first().click();
  await page.getByRole("dialog").waitFor();
};
const SHOTS: Shot[] = [
  { name: "counter-desk", path: as("miriam", "today"), size: "desk" },
  { name: "counter-tablet", path: as("miriam", "today"), size: "tablet", locale: "de-DE" },
  { name: "counter-phone", path: as("miriam", "today"), size: "phone" },
  { name: "counter-phone-menu", path: as("miriam", "today"), size: "phone", locale: "de-DE", then: openMenu },
  { name: "counter-arabic", path: as("miriam", "today"), size: "desk", locale: "ar-EG" },
  { name: "bench-desk", path: as("timo", "my-jobs"), size: "desk" },
  { name: "bench-phone", path: as("timo", "my-jobs"), size: "phone", locale: "de-DE" },
  { name: "bench-phone-arabic", path: as("timo", "my-jobs"), size: "phone", locale: "ar-EG", then: openMenu },
  { name: "manager-desk", path: as("katja", "today"), size: "desk", locale: "de-DE" },
  { name: "manager-office", path: as("katja", "today"), size: "desk", then: async (page) => page.locator(".office > button").click() },
  { name: "manager-tablet", path: as("katja", "today"), size: "tablet", locale: "de-DE" },
  { name: "second-factor", path: as("miriam", "today", "&factor"), size: "tablet" },
  { name: "slot-phone", path: "?side=customer", size: "phone", locale: "de-DE", bare: true },
];

for (const shot of SHOTS)
  for (const scheme of ["light", "dark"] as const)
    test.describe(() => {
      test.use({ locale: shot.locale ?? "en-US", colorScheme: scheme, viewport: { width: SIZES[shot.size][0], height: SIZES[shot.size][1] } });
      test(`${shot.name} (${scheme})`, async ({ page }) => {
        const said: string[] = [];
        page.on("console", (m) => m.type() === "error" && said.push(m.text()));
        page.on("pageerror", (e) => said.push(e.message));
        await page.goto(shot.path);
        await page.locator("main h1").waitFor();
        await shot.then?.(page);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "wider than the screen").toBeLessThanOrEqual(0);
        expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        // A finger in a glove: what is pressed in the frame is 44 px high, or stands in a line of words.
        const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("header button, header a, nav a, [role=dialog] button, [role=dialog] a")].filter((el) => el.offsetParent !== null && el.getBoundingClientRect().height < 43.5).map((el) => `${el.textContent ?? ""} ${String(Math.round(el.getBoundingClientRect().height))}`));
        expect(small, "too small for a finger").toEqual([]);
        expect(said).toEqual([]);
        if (shot.bare) return;
        await page.addStyleTag({ content: "main :not(.p-head, .p-head h1, .p-head .narrow, .p-head .narrow *) { visibility: hidden !important; }" });
        await expect(page).toHaveScreenshot(`${shot.name}-${scheme}.png`);
      });
    });
