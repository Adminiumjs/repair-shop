// @vitest-environment happy-dom
/** "Copy the customer's link": there only when a customer could open the page, and a browser that copies nothing shows the address. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { SAMPLE_PEOPLE, sampleWorld } from "../data/sample/index.ts";
import { sampleStaff } from "../staff/sample.ts";
import { clean, control, draw, has, press, settle, textOf } from "../testing/render.tsx";
import { CopyPageLink } from "./PageLink.tsx";

const portOf = (id: string, online = true) => sampleStaff(sampleWorld(), SAMPLE_PEOPLE.find((p) => p.id === id)!, { online });
const COPY = "Copy the customer’s link";
function clipboard(works: boolean): string[] {
  const got: string[] = [];
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async (text: string) => (works ? void got.push(text) : Promise.reject(new Error("not allowed"))) } });
  return got;
}
afterEach(async () => {
  vi.unstubAllGlobals();
  await clean();
});

describe("the link to the customer's page", () => {
  it("is for whoever notes answers, and only when customers reach the page", async () => {
    expect(has(await draw(<CopyPageLink port={portOf("miriam")} dropOff="3" />), COPY)).toBe(true);
    expect(has(await draw(<CopyPageLink port={portOf("timo")} dropOff="3" />), COPY)).toBe(false);
    expect(has(await draw(<CopyPageLink port={portOf("miriam", false)} dropOff="3" />), COPY)).toBe(false);
    expect(has(await draw(<CopyPageLink port={portOf("miriam")} dropOff={null} />), COPY)).toBe(false);
  });
  it("is copied, or shown where nothing can be copied; asked for once", async () => {
    const got = clipboard(true);
    const port = portOf("miriam");
    const link = vi.spyOn(port.status, "link");
    const page = await draw(<CopyPageLink port={port} dropOff="3" />);
    await press(control(page, COPY));
    await settle();
    expect([got.length, textOf(page.querySelector("[role=status]"))]).toEqual([1, "Copied. Send it to nobody but the customer."]);
    clipboard(false);
    await press(control(page, COPY));
    await settle();
    expect([textOf(page.querySelector("code")), link.mock.calls.length]).toEqual([got[0], 1]);
  });
  it("says that twenty a day are enough, that the page is closed, and that nothing answered", async () => {
    const port = portOf("miriam");
    const page = await draw(<CopyPageLink port={port} dropOff="3" />);
    for (const [error, says] of [[Object.assign(new Error("x"), { status: 429, code: "RATE_LIMITED" }), /20 links today/], [Object.assign(new Error("x"), { status: 409, code: "CONFLICT" }), /page is closed/], [new TypeError("Failed to fetch"), /No answer/]] as const) {
      port.status.link = () => Promise.reject(error);
      await press(control(page, COPY));
      await settle();
      expect(textOf(page.querySelector("[role=status]"))).toMatch(says);
    }
  });
});
