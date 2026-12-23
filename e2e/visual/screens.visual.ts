/**
 * Every screen of the shop on its made-up week, as whoever works on it: each one at a desk and on a phone, light and dark,
 * and once in Arabic. All are asked the same questions (`look.ts`); the main ones are photographed too.
 */
import { expect, test, type Page } from "@playwright/test";

import { drawn, holdClock, listen, sound, viewport, type Size } from "./look.ts";

/** A row by what people call it: its table, the column that names it, the name; and which column the address takes. */
type Of = readonly [table: string, column: string, is: string, take?: string];
const job = (no: string): Of => ["jobs", "number", no];
interface Screen {
  name: string;
  as: "miriam" | "timo" | "aylin" | "henrik" | "sofia" | "katja";
  path: string;
  of?: Of;
  /** After the row's id. */
  tail?: string;
  /** Photographed: at a desk and on a phone, light and dark. */
  main?: true;
  then?: (page: Page) => Promise<void>;
}
const press = (name: string | RegExp) => async (page: Page) => page.locator("#main").getByRole("button", { name }).first().click();
const SCREENS: readonly Screen[] = [
  // counter
  { name: "today", as: "miriam", path: "today", main: true },
  { name: "drop-off", as: "miriam", path: "drop-off", main: true, then: async (page) => {
    await page.locator("#main input").first().fill("Lena");
    await page.locator("#main").getByText("Lena Krause").first().waitFor();
  } },
  { name: "photos", as: "miriam", path: "drop-off/photos" },
  { name: "slip", as: "miriam", path: "drop-off/slip", of: ["drop_offs", "number", "D-0418"], main: true },
  { name: "jobs", as: "miriam", path: "jobs" },
  { name: "handover", as: "miriam", path: "handover", of: job("R-1033"), main: true },
  { name: "quick-job", as: "miriam", path: "quick-job", main: true },
  { name: "comeback", as: "miriam", path: "comeback", of: job("R-0987") },
  { name: "items", as: "miriam", path: "items" },
  { name: "item", as: "miriam", path: "items", of: ["jobs", "number", "R-1042", "item_id"] },
  { name: "customers", as: "miriam", path: "customers" },
  { name: "customer", as: "miriam", path: "customers", of: ["jobs", "number", "R-1042", "person_id"] },
  { name: "messages", as: "miriam", path: "messages", main: true },
  // workshop
  { name: "board", as: "timo", path: "board", main: true },
  { name: "my-jobs", as: "timo", path: "my-jobs", main: true },
  { name: "job", as: "timo", path: "jobs", of: job("R-1042"), main: true },
  { name: "checks", as: "timo", path: "checks", of: job("R-1042") },
  { name: "code", as: "henrik", path: "code", of: job("R-1039") },
  { name: "find", as: "timo", path: "jobs" },
  // estimates and parts
  { name: "findings", as: "timo", path: "findings", of: job("R-1042") },
  { name: "findings-priced", as: "sofia", path: "findings", of: job("R-1044") },
  { name: "estimate", as: "miriam", path: "estimates", of: job("R-1040"), main: true },
  { name: "answer", as: "miriam", path: "answer", of: job("R-1042"), main: true },
  { name: "parts", as: "miriam", path: "parts", of: job("R-1036"), main: true },
  { name: "waiting", as: "miriam", path: "waiting", main: true },
  { name: "eu-form", as: "miriam", path: "eu-form", of: job("R-1042") },
  // money and the shelf
  { name: "ready", as: "miriam", path: "ready", main: true },
  { name: "invoice", as: "miriam", path: "invoice", of: ["invoices", "number", "SP-2027-0210"], main: true },
  { name: "payment", as: "miriam", path: "payment", of: ["invoices", "number", "SP-2027-0212"] },
  { name: "money-back", as: "katja", path: "payment", of: ["invoices", "number", "SP-2027-0210"], tail: "-back" },
  { name: "not-collected", as: "katja", path: "not-collected", main: true },
  { name: "left-item", as: "katja", path: "not-collected", of: job("R-0934") },
  { name: "load", as: "miriam", path: "load", main: true },
  { name: "figures", as: "katja", path: "figures", main: true },
  // set-up
  { name: "set-up", as: "katja", path: "set-up", main: true },
  ...(["kinds", "name", "pay", "price"] as const).map((step): Screen => ({ name: `first-steps-${step}`, as: "katja", path: `set-up/${step}` })),
  { name: "kinds", as: "katja", path: "kinds" },
  { name: "kind", as: "katja", path: "kinds", of: ["jobs", "number", "R-1042", "kind_id"] },
  { name: "packages", as: "katja", path: "packages" },
  { name: "opening-hours", as: "katja", path: "opening-hours" },
  ...(["shop", "prices", "invoices", "left", "slots", "messages", "team", "points"] as const).map((part): Screen => ({ name: `settings-${part}`, as: "katja", path: `settings/${part}`, ...(part === "shop" ? { main: true as const } : {}) })),
];
const LOOKS: readonly (readonly [Size, "light" | "dark", string])[] = [["desk", "light", "en-US"], ["desk", "dark", "en-US"], ["phone", "light", "en-US"], ["phone", "dark", "en-US"], ["phone", "light", "ar-EG"]];
/** Read from right to left, and photographed so. */
const ARABIC = ["today", "job"];

async function open(page: Page, s: Screen): Promise<void> {
  const who = `?side=staff&as=${s.as}`;
  let rest = "";
  if (s.of !== undefined) {
    await page.goto(`today${who}`);
    await page.waitForFunction(() => "world" in window);
    rest = await page.evaluate(([table, column, is, take]) => {
      const { world } = window as unknown as { world: { rows: Map<string, Record<string, unknown>[]> } };
      return String(world.rows.get(table)!.find((r) => r[column] === is)?.[take ?? "id"] ?? "");
    }, s.of);
    expect(rest, `${s.name}: no such row`).not.toBe("");
    rest = `/${rest}${s.tail ?? ""}`;
  }
  await page.goto(`${s.path}${rest}${who}`);
  await page.locator("main h1").first().waitFor();
  await drawn(page);
  await s.then?.(page);
  await drawn(page);
}

for (const s of SCREENS)
  for (const [size, colorScheme, locale] of LOOKS)
    test.describe(() => {
      test.use({ locale, colorScheme, viewport: viewport(size) });
      const arabic = locale === "ar-EG";
      const name = `${s.name}-${size}-${arabic ? "ar" : colorScheme}`;
      test(name, async ({ page }) => {
        const said = listen(page);
        await holdClock(page);
        await open(page, s);
        if (arabic ? ARABIC.includes(s.name) : s.main) await expect.soft(page).toHaveScreenshot(`${name}.png`);
        await sound(page, said);
      });
    });

/** An intake as it is typed: from a new customer to the promise. */
for (const [size, colorScheme] of [["tablet", "light"], ["phone", "dark"]] as const)
  test.describe(() => {
    test.use({ locale: "en-US", colorScheme, viewport: viewport(size) });
    test(`intake-${size}`, async ({ page }) => {
      const said = listen(page);
      await holdClock(page);
      await page.goto("drop-off?side=staff&as=miriam");
      await page.locator("#main input").first().fill("Robin Test");
      await press(/New customer/)(page);
      await page.getByLabel("Phone or mail").fill("robin@example.com");
      await page.getByRole("button", { name: /^Next/ }).click();
      await page.locator("#main").getByRole("button", { name: "Bike", exact: true }).click();
      await drawn(page);
      await expect.soft(page).toHaveScreenshot(`intake-${size}-${colorScheme}.png`);
      await sound(page, said);
    });
  });
