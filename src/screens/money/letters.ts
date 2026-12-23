/** What is written to somebody whose item waits: in their own language, with the days and the sum as they stand today. */
import { str, type Row, theirTitle } from "../../data/rows.ts";
import { addDays, formatFor } from "../../i18n/format.ts";
import type { T } from "../../i18n/index.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { cents, today } from "../../staff/ports/counter.ts";
import { DEADLINE_DAYS, type LeftCase } from "../../staff/ports/money.ts";

interface Theirs {
  t: T;
  locale: string;
}
type Case = Pick<LeftCase, "job" | "owed">;
const parts = ({ job, owed }: Case, { t, locale }: Theirs, port: StaffPort) => {
  const f = formatFor(locale, port.zone(), port.currency());
  return { f, a: f.dayYear(String(job["ready_at"])), item: `${theirTitle(job) ?? ""} (${String(job["number"])})`, owes: cents(owed) > 0 ? ` ${t("money.letter.owes", { x: f.money(owed) })}` : "" };
};
export function reminderFor(c: Case, shop: Row, theirs: Theirs, port: StaffPort): string {
  const { a, item, owes } = parts(c, theirs, port);
  const phone = str(shop["phone"]);
  return theirs.t("money.letter.reminder", { item, a }) + owes + (phone === null ? "" : ` ${theirs.t("money.letter.phone", { p: phone })}`);
}
export type LetterKind = "deadline" | "warning_of_sale";
export const deadlineFrom = (port: StaffPort): string => addDays(today(port), DEADLINE_DAYS);
/** `holder`: to whoever brought an item that is not theirs; `owner`: to the firm it belongs to, which owes nothing here. */
export function letterFor(c: Case, kind: LetterKind | "holder" | "owner", shop: Row, theirs: Theirs, port: StaffPort): string {
  const { f, a, item, owes } = parts(c, theirs, port);
  if (kind === "owner" || kind === "holder") return theirs.t(`money.letter.${kind}`, { item, a });
  const fee = kind === "deadline" && str(shop["storage_fee_text"]) !== null ? ` ${str(shop["storage_fee_text"])!}` : "";
  if (kind === "deadline") return theirs.t("money.letter.deadline", { item, a, b: f.dayYear(deadlineFrom(port)) }) + owes + fee;
  return theirs.t("money.letter.sale", { item, a, x: f.money(c.owed) });
}
