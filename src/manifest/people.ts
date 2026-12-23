/** The shop's customers, as Adminium is told of them: one table, and every copy of a name or an address kept elsewhere. */
const copy = (table: string, column: string, holds: string, via: string | string[] = "person_id", more: { evenIfKept?: true } = {}) => ({ table, column, holds, via, ...more });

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
      // The job is kept as part of the contract; whose it was is no part of that.
      copy("jobs", "customer_short", "name", "person_id", { evenIfKept: true }),
      copy("drop_offs", "new_name", "name"),
      copy("drop_offs", "new_email", "email"),
      copy("drop_offs", "new_phone", "phone"),
      copy("drop_offs", "reach_email", "email"),
      copy("drop_offs", "reach_phone", "phone"),
      copy("signatures", "signed_name", "name"),
      copy("approvals", "name", "name"),
      copy("approvals", "question", "details"),
      copy("approvals", "sent_to", "email"),
      copy("spoken", "name", "name"),
      copy("spoken", "words", "details"),
      copy("handovers", "collected_by", "name"),
      copy("invoices", "buyer_name", "name"),
      copy("invoices", "buyer_email", "email"),
      copy("messages", "to_address", "email"),
    ],
  },
];
