/** How an invoice is paid: online on the shop's own account, or written down by hand. Never any other way by hand than these. */
export const PAYMENTS = {
  handWays: ["bank-transfer", "card", "till-receipt"],
  payables: [
    {
      table: "invoices",
      label: "number",
      amount: { column: "total" },
      currency: { column: "currency" },
      due: { column: "balance" },
      payments: {
        kind: "table",
        table: "payments",
        link: "invoice_id",
        amount: "amount",
        paidAt: "paid_at",
        method: { column: "way", values: { "*": "online", "bank-transfer": "bank_transfer", "till-receipt": "till_receipt" } },
        receipt: "till_receipt_no",
        reference: "reference",
        refunded: "refunded",
        provider: "provider",
        approvalCode: "approval_code",
        last4: "last4",
        currency: "currency",
        voided: "voided",
        events: { table: "money_events", payment: "payment_id", ref: "ref", kind: "kind", amount: "amount", at: "at", currency: "currency", source: "source" },
      },
      customerEmail: "buyer_email",
      payableWhen: [{ column: "pay_open", eq: 1 }],
      receipt: "engine",
    },
  ],
};
