/** The shop itself: its settings, its team, its hours, and the kinds it repairs, with prices. */
import { KIND_SEEDS, rowsOf } from "../../kinds/seeds.ts";
import { link, packageOf, Person, stories, words, both, euros, type Made, type Sample, VAT_ID } from "./maker.ts";

const { shop, staff } = stories;
const COLOURS = ["#0b5c63", "#8f4f00", "#1f55b5", "#0b6e4f", "#7a3b8f", "#b3261e", "#3f5053"];
/** The other three kinds are switched on in set-up. */
const IN_USE = new Set(["bike", "phone"]);
/** Packages no job of the sample has. */
const ALSO: Record<string, number> = { brake_pads: 39, charge_port: 69 };

/** An account no bank has: an invoice of the sample can't send anybody's money anywhere. */
const NOWHERE = "DE00000000000000000000";

export function shopRows(s: Sample): void {
  s.add("settings", {
    shop_name: shop.name, street: shop.street.split(",")[0]!, city: "04229 Leipzig", country: "DE", phone: shop.phone, reply_to: shop.email, hours_text: both(["Mon to Fri 9:00–18:00, Sat 10:00–14:00", "Mo–Fr 9:00–18:00, Sa 10:00–14:00"]),
    tax_rate: shop.vat, vat_id: VAT_ID, transfer_holder: shop.name, transfer_iban: NOWHERE, check_fee: 25, invoice_prefix: "SP-", invoice_first_number: 213, slots_online: true, slots_a_day: shop.slotsADay, quiet_from: "20:00", quiet_to: "08:00",
  });
  staff.forEach((p, i) => s.add("staff", { user_id: new Person(p.id), name: p.name, colour: COLOURS[i]!, role_note: p.role, phone_answer_limit: p.role === "counter" ? 200 : null, at_counter: p.role === "counter" || p.role === "manager" }, `staff:${p.id}`));
  for (const [weekday, hours] of Object.entries(shop.hours)) s.add("opening_hours", { weekday, open: hours !== null, opens: hours?.[0], closes: hours?.[1] });
  s.add("closures", { from_on: "2027-03-26", to_on: "2027-03-29", reason: both(["Stocktaking", "Inventur"]) });

  for (const seed of KIND_SEEDS) {
    const { kind, fields, questions, checklists, packages } = rowsOf(seed);
    const at = s.add("kinds", { ...(kind as Made), active: IN_USE.has(seed.key) }, `kind:${seed.key}`);
    for (const f of fields) s.add("kind_fields", { ...(f as Made), kind_id: at }, `field:${seed.key}:${String(f["key"])}`);
    for (const q of questions) s.add("kind_questions", { ...(q as Made), kind_id: at }, `question:${seed.key}:${String(q["key"])}`);
    for (const { row, items } of checklists) {
      const list = s.add("checklists", { ...(row as Made), kind_id: at }, `checklist:${seed.key}:${String(row["key"])}`);
      // What is looked at before and after has one key in both lists.
      const twice = (key: unknown) => row["key"] === "before" && checklists.some((l) => l.row !== row && l.items.some((i) => i["key"] === key));
      for (const c of items) s.add("checklist_items", { ...(c as Made), checklist_id: list }, `check:${seed.key}:${twice(c["key"]) ? "before:" : ""}${String(c["key"])}`);
    }
    for (const p of packages) {
      const price = IN_USE.has(seed.key) ? (ALSO[String(p["key"])] ?? euros(packageOf(String(p["key"])).price)) : null;
      s.add("packages", { ...(p as Made), kind_id: at, price }, `package:${seed.key}:${String(p["key"])}`);
    }
  }
  s.add("package_lines", { package_id: link("package:bike:flat"), type: "part", title: words(["Inner tube 28", "Schlauch 28"]), quantity: 1, position: 1 });
  s.add("package_lines", { package_id: link("package:phone:battery"), type: "part", title: words(["Phone battery A", "Telefonakku A"]), quantity: 1, position: 1 });
}
