/** The shop's customers, as Adminium is told of them: one table, and every copy of a name or an address kept elsewhere. */
const copy = (table: string, column: string, holds: string, via: string | string[] = "person_id") => ({ table, column, holds, via });

export const PEOPLE = [
  {
    table: "people",
    kind: "people",
    email: "email",
    name: "name",
    phone: "phone",
    firstName: "firstWordOfName",
    language: "language",
    copies: [
      copy("jobs", "customer_short", "name"),
      copy("drop_offs", "new_name", "name"),
      copy("drop_offs", "new_email", "email"),
      copy("drop_offs", "new_phone", "phone"),
      copy("drop_offs", "reach_email", "email"),
      copy("drop_offs", "reach_phone", "phone"),
      copy("drop_offs", "signed_name", "name"),
      copy("approvals", "customer_name", "name"),
      copy("handovers", "collected_by", "name"),
      copy("invoices", "buyer_name", "name"),
      copy("invoices", "buyer_email", "email"),
      copy("messages", "to_address", "email"),
    ],
  },
];
