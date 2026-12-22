/** Pay links and money going back on the made-up shop: as Adminium's payments would do it, with a provider that takes a moment. */
import { SessionPortError } from "@adminiumjs/app-kit/staff";

import { num, str } from "../../data/rows.ts";
import type { World } from "../../data/world.ts";
import type { SamplePerson } from "../../staff/sample.ts";
import type { PayDesk, PayLink, Underway } from "../../staff/ports/money.ts";

/** Whoever owns the made-up shop: what the provider reports is written by nobody who works there. */
const PROVIDER = { id: "0", name: "Payments", roles: [] };
const DAY = 86_400_000;
const no = (status: number, code: string, message: string): never => {
  throw new SessionPortError(message, status, code, null);
};
export function sampleDesk(world: World, person: SamplePerson, { arrives = 6_000 }: { arrives?: number } = {}): PayDesk {
  const links = new Map<string, PayLink>();
  const asked: { invoiceId: string; key: string; at: number; payment: string; amount: number; done: boolean }[] = [];
  const shop = (table: string) => world.can(person, table, "create") || no(403, "FORBIDDEN", "Your role may not do this.");
  const arrive = (paymentId: string, amount: number, ref: string) => {
    const payment = world.read(PROVIDER, "payments").find((p) => String(p["id"]) === paymentId)!;
    world.update(PROVIDER, "payments", paymentId, { refunded: (Math.round((num(payment["refunded"]) ?? 0) * 100) + Math.round(amount * 100)) / 100 });
    world.save(PROVIDER, "money_events", { payment_id: paymentId, ref, kind: "refund", amount, at: new Date(world.now()).toISOString(), currency: "EUR", source: payment["way"] === "online" ? "provider" : "staff" });
  };
  return {
    look: async (invoiceId): Promise<Underway> => {
      for (const a of asked.filter((x) => !x.done && world.now() - x.at >= arrives)) {
        a.done = true;
        arrive(a.payment, a.amount, a.key);
      }
      return { on: true, reachable: true, paying: false, back: asked.filter((a) => a.invoiceId === invoiceId).map((a) => ({ payment: a.payment, amount: a.amount, at: a.at, state: a.done ? ("done" as const) : ("asked" as const) })).reverse() };
    },
    link: async (invoiceId) => links.get(invoiceId) ?? null,
    send: async (invoiceId) => {
      if (!world.can(person, "invoices", "update")) no(403, "FORBIDDEN", "Your role may not do this.");
      const invoice = world.read(PROVIDER, "invoices").find((i) => String(i["id"]) === invoiceId);
      const to = str(world.read(PROVIDER, "people").find((p) => String(p["id"]) === String(invoice?.["person_id"]))?.["email"]) ?? no(409, "PAYMENT_LINK_EMAIL_UNAVAILABLE", "This customer has no mail address.");
      const link = links.get(invoiceId) ?? { id: String(links.size + 1), url: `https://repairs.example.com/pay/sample-${String(links.size + 1)}`, madeAt: world.now(), endsAt: world.now() + 30 * DAY, test: false };
      links.set(invoiceId, link);
      return { link, to };
    },
    back: async ({ invoiceId, payment, amount, key }) => {
      shop("credits");
      const id = String(payment["id"]);
      if (payment["way"] !== "online") {
        arrive(id, amount, key);
        return "done";
      }
      if (!asked.some((a) => a.key === key)) asked.push({ invoiceId, key, at: world.now(), payment: id, amount, done: false });
      return "asked";
    },
  };
}
