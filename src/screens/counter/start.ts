/** Where a drop-off begins: with a booking of today, with a person, or with what another page knows already. */
import { idOf, str, type Row } from "../../data/rows.ts";
import { carry } from "../../lib/pieces.tsx";
import { emptyItem, emptyPerson, newDraft, personOf, type Draft, type DraftItem, type DraftPerson, type StaffPort } from "../../staff/ports/counter.ts";
import { goStaff } from "../../staff/state.ts";
import { keepDraft } from "./drafts.ts";

/** The booking whose person is asked for: the page "Who is it?" shows it above its hits. */
export const from: { booking: Row | null; items: DraftItem[] | null } = { booking: null, items: null };

/** What was typed about an item before it turned out to be a comeback: the page "It came back" begins with it. */
export const again: { jobId: string | null; fault: string } = { jobId: null, fault: "" };
carry("begun", () => (from.booking === null && from.items === null && again.fault === "" ? undefined : { from, again }), (before) => {
  Object.assign(from, before.from);
  Object.assign(again, before.again);
});

export function begin(port: StaffPort, person: DraftPerson, items?: DraftItem[], bookingId: string | null = null): Draft {
  const draft = newDraft(port, person, items, bookingId);
  keepDraft(draft);
  goStaff("intake", draft.key);
  return draft;
}
/** What the slot page heard, as an item's first words. */
export const itemFrom = (booking: Row): DraftItem => emptyItem({ kindId: idOf(booking["kind_id"]), fault: str(booking["fault_words"]) ?? str(booking["item_words"]) ?? "" });
export const personFrom = (booking: Row): DraftPerson =>
  emptyPerson({ name: str(booking["new_name"]) ?? "", email: str(booking["new_email"]) ?? "", phone: str(booking["new_phone"]) ?? "", language: str(booking["language"]) ?? "", channel: booking["channel"] === "text" || booking["channel"] === "both" ? booking["channel"] : "mail" });

/** Somebody booked stands at the counter: who that is on file is asked first, and once. */
export async function startFrom(port: StaffPort, booking: Row): Promise<void> {
  const known = idOf(booking["person_id"]);
  const person = known === null ? null : await port.row("people", known).catch(() => null);
  if (person !== null) {
    begin(port, personOf(person), [itemFrom(booking)], String(booking["id"]));
    return;
  }
  from.booking = booking;
  goStaff("dropoff");
}
