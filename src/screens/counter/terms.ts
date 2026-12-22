/**
 * The shop's terms as they stand today. They are kept in Adminium's legal texts, which the staff port does not read yet:
 * until it does, a live shop's page says nothing about terms rather than naming some nobody can open.
 */
import type { StaffPort } from "../../staff/port.ts";

export interface Terms {
  version: string;
  body: string;
}
const SAMPLE: Terms = { version: "sample-1", body: Array.from({ length: 7 }, (_, i) => `${String(i + 1)}. SAMPLE. The text of the shop stands here and scrolls. It is kept in the version you sign.`).join("\n\n") };
export const termsNow = async (port: StaffPort): Promise<Terms | null> => (port.source === "sample" ? SAMPLE : null);
