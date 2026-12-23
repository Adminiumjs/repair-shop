// @vitest-environment happy-dom
/** What the app says when a screen does not come, and what it carries to the page that is loaded anew. */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LanguageRoot } from "../i18n/index.tsx";
import { setLanguage } from "../i18n/locale.ts";
import { pack } from "../lib/pieces.tsx";
import type { StaffPort } from "../staff/port.ts";
import { Caught } from "./Caught.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const Bad = (): never => { throw new Error("x"); };
const said = async (side: "staff" | "customer") => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  await act(async () => root.render(<LanguageRoot><Caught side={side} at="a" page={(words) => <main>{words}</main>}><Bad /></Caught></LanguageRoot>));
  const text = box.querySelector("main")!.textContent;
  await act(async () => root.unmount());
  return text;
};
afterEach(async () => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  await setLanguage("en-US");
});

describe("a screen that failed", () => {
  it("says so on its page and offers to load it again", async () => {
    expect(await said("staff")).toBe("Something went wrong on this page. What you saved is safe.Load again");
    expect(await said("customer")).toContain("call the shop");
  });
  it("says du to the team and Sie to customers", async () => {
    await setLanguage("de-DE");
    expect(await said("staff")).toContain("Was du gespeichert hast");
    expect(await said("customer")).toContain("Bitte laden Sie");
  });
});
describe("typed settings", () => {
  const port = (id: string) => ({ me: () => ({ id }) }) as unknown as StaffPort;
  it("are back on the new page, for whoever typed them alone", async () => {
    const old = await import("../screens/setup/kept.ts");
    old.keepTyped(port("7"), { name: "Half a na" } as never);
    expect(pack()).toBe(true);
    vi.resetModules();
    const fresh = await import("../screens/setup/kept.ts");
    expect(fresh.typedBefore(port("8"))).toEqual({});
    const mine = port("7");
    expect([fresh.typedBefore(mine), fresh.typedStill(mine)]).toEqual([{ name: "Half a na" }, true]);
  });
});
