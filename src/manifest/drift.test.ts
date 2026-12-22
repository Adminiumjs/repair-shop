/** `manifest.json` is what the modules beside this file say: `npm run manifest` writes it. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { manifestText } from "./build.ts";
import { MAIL_WORDS } from "../manifest-words/words.ts";
import { OUTBOX } from "./outbox.ts";
import { ROLES } from "./roles.ts";
import { TABLES } from "./tables.ts";

const manifest = JSON.parse(manifestText()) as Record<string, unknown>;

describe("the manifest", () => {
  it("is up to date", () => {
    expect(readFileSync(join(import.meta.dirname, "..", "..", "manifest.json"), "utf8")).toBe(manifestText());
  });
  it("keeps to what Adminium takes at once: 8 issues, 96 producers, 32 rules", () => {
    expect((manifest["issues"] as unknown[]).length).toBeLessThanOrEqual(8);
    expect(OUTBOX.producers.length).toBeLessThanOrEqual(96);
    expect((manifest["automations"] as unknown[]).length).toBeLessThanOrEqual(32);
  });
  it("says every mail and text in English and German", () => {
    expect(Object.keys(MAIL_WORDS["en-US"]).filter((key) => MAIL_WORDS["de-DE"][key] === undefined)).toEqual([]);
  });
  it("shows a technician without prices no column of money, whatever table is added", () => {
    const limits = ROLES.find((r) => r.key === "technician")!.limits as unknown as Record<string, { readable?: string[] }>;
    const reads = new Set(ROLES.find((r) => r.key === "technician")!.permissions);
    let found = 0;
    for (const table of TABLES) {
      if (!reads.has(`table:@${table.ref}:read`)) continue;
      const money = table.columns.filter((c) => c.type === "money").map((c) => c.ref);
      found += money.length;
      const readable = limits[table.ref]?.readable;
      for (const column of money) expect(readable !== undefined && !readable.includes(column), `${table.ref}.${column}`).toBe(true);
    }
    expect(found).toBeGreaterThan(40);
  });
});
