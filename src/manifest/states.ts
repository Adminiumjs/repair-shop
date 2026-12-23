/** The life of every row that has one, held by Adminium for every writer: a move not listed here is refused, whoever sends it. */
import { COUNTER, MANAGER } from "./role-keys.ts";
import { ENDED } from "./tables/shared.ts";

type Move = string | Record<string, unknown>;
const states = (column: string, initial: string, moves: Record<string, Move[]>, more: Record<string, unknown> = {}) => ({ column, initial, moves, ...more });
const where = (...conditions: Record<string, unknown>[]) => ({ requires: { where: conditions } });

/** Agreed work: at least one line that still counts. */
const TO_DO = { to: "to_do", ...where({ column: "live_lines", gte: 1 }) };
const ASK = { to: "waiting_approval", ...where({ column: "open_estimates", gte: 1 }) };
const READY = { to: "ready", ...where({ column: "may_be_ready", eq: 1 }) };
/** Nothing was answered and nothing billed: the job was a mistake. */
const VOID = { to: "voided", roles: [MANAGER], ...where({ column: "answers_count", lte: 0 }, { column: "billed_lines", lte: 0 }) };
/** Its line leaves the job with it, so nobody does that by hand once the job is over. */
const BACK = { to: "given_back", ...where({ column: "may_go", eq: 1 }) };
const NEVER_EU = where({ column: "price_type", in: ["rough", "fixed", "list"] });

/** Until the item is taken in, asked of its job as it stands. */
const TAKING_IN = { requires: { linked: [{ via: "job_id", where: [{ column: "taking_in", eq: 1 }] }] } };
const ON_THE_SLIP = { written: [{ to: "removed", ...TAKING_IN }], removed: [] };

export const STATES: Record<string, Record<string, unknown>> = {
  drop_offs: states(
    "state",
    "requested",
    {
      requested: [{ to: "booked", ...where({ column: "slot_at", isNull: false }) }, { to: "declined", ...where({ column: "reason", isNull: false }) }, "cancelled"],
      // The customer is on file, and nothing a stranger typed is left on the row.
      booked: [{ to: "arrived", ...where({ column: "person_id", isNull: false }, { column: "new_name", isNull: true }, { column: "new_email", isNull: true }, { column: "new_phone", isNull: true }) }, "cancelled", "no_show"],
      // Judged on the row as it will be: `all_over` is about one that is open, so it cannot be asked here.
      arrived: [{ to: "closed", ...where({ column: "jobs_count", gte: 1 }, { column: "open_jobs", lte: 0 }) }],
      closed: [],
      declined: [],
      cancelled: [],
      no_show: [],
    },
    {
      starts: ["booked", "arrived"],
      create: where({ column: "may_start", eq: 1 }),
      timed: [{ from: "booked", to: "no_show", at: { column: "slot_at", plus: { days: 1 } } }],
      noDelete: { when: ["arrived", "closed"] },
    },
  ),
  jobs: states(
    "state",
    "received",
    {
      received: ["checking", TO_DO, ASK, "waiting_parts", READY, VOID],
      checking: [TO_DO, ASK, "waiting_parts", READY],
      waiting_approval: [TO_DO, "checking", "waiting_parts", READY],
      waiting_parts: [{ to: "to_do", ...where({ column: "parts_missing", lte: 0 }) }, "in_work", ASK, READY],
      to_do: ["waiting_parts", "in_work", ASK, READY],
      in_work: ["to_do", "waiting_parts", ASK, READY],
      ready: ["collected", { to: "left_behind", roles: [MANAGER], ...where({ column: "left_closed", gte: 1 }) }, { to: "in_work", undo: true, roles: [MANAGER, COUNTER] }],
      collected: [],
      left_behind: [],
      voided: [],
    },
    {
      starts: ["ready"],
      create: where({ column: "start_ok", eq: 1 }),
      // The handover makes a ready job collected, in its own save.
      children: {
        handovers: { via: "job_id", createIn: ["ready"], moveOnCreate: "collected" },
        // No work is written on a job that is over.
        job_lines: { via: "job_id", createIn: ["received", "checking", "waiting_approval", "waiting_parts", "to_do", "in_work", "ready"] },
      },
      lock: { when: ENDED, except: ["language", "channel", "link_again_at", "technician_id", "customer_short"] },
      noDelete: { when: ["checking", "waiting_approval", "waiting_parts", "to_do", "in_work", "ready", ...ENDED] },
    },
  ),
  estimates: states(
    "state",
    "draft",
    {
      // Every estimate goes out through the counter, whoever wrote it.
      draft: [{ to: "sent", roles: [COUNTER, MANAGER], requires: { children: { estimate_lines: 1 }, where: [{ column: "may_be_sent", eq: 1 }] } }],
      sent: [
        // Only by an answer, and no later than its last day. A question or a wish for a call names no estimate: a row that does is an answer.
        { to: "answered", requires: { children: { approvals: 1 }, notPast: "valid_until" } },
        // A live EU form is an offer the shop is bound to: a new version stands beside it.
        { to: "superseded", ...NEVER_EU },
        { to: "taken_back", ...NEVER_EU },
        "expired",
      ],
      answered: [],
      superseded: [],
      taken_back: [],
      expired: [],
    },
    {
      // In the same save as the new version goes out. If the earlier one was answered a second ago, the send is refused.
      effects: [{ on: { to: "sent" }, via: "replaces_id", set: { state: "superseded" } }],
      timed: [{ from: "sent", to: "expired", at: { column: "valid_until", time: "00:00", plus: { days: 1 } } }],
      onlyLater: [{ column: "valid_until", in: ["sent"] }],
      lock: { when: ["sent", "answered", "superseded", "taken_back", "expired"], except: ["valid_until", "remind_again_at"] },
      children: { estimate_lines: { via: "estimate_id", lock: true }, approvals: { via: "estimate_id", createIn: ["sent"], moveOnCreate: "answered" } },
      noDelete: { when: ["sent", "answered", "superseded", "taken_back", "expired"] },
    },
  ),
  job_parts: states("state", "typed", { typed: ["wanted", "fitted", BACK], wanted: ["fitted", BACK], fitted: [BACK], given_back: [] }, { starts: ["wanted", "fitted"] }),
  invoices: states(
    "state",
    "sent",
    { sent: [{ to: "void", roles: [MANAGER], ...where({ column: "paid", lte: 0 }) }], void: [] },
    {
      // Never above what was approved, where the price may not rise.
      create: where({ column: "may_be_made", eq: 1 }),
      lock: { when: ["sent", "void"], except: ["void_reason"] },
      children: {
        // One save makes the invoice with its lines; a void one lets go of the work, to be billed again.
        invoice_lines: { via: "invoice_id", changeIn: ["void"], lockLinked: { job_line_id: ["title", "quantity", "price", "tax_rate", "with_tax", "state"] } },
        payments: { via: "invoice_id", createIn: ["sent"] },
        credits: { via: "invoice_id", createIn: ["sent"] },
      },
      noDelete: { when: "numbered" },
    },
  ),
  // The warranty of agreed work: longer at any time, never shorter. A line costs what was said when it was written: another price is another line.
  job_lines: states("state", "written", { written: ["dropped"], approved: ["dropped"], dropped: [] }, {
    starts: ["approved"],
    create: where({ column: "may_be_written", eq: 1 }),
    onlyLater: ["promised_until"],
    lock: { when: ["written", "approved", "dropped"], except: ["part_due", "inventory_item_id", "warranty_months", "part_state", "minutes"] },
    noDelete: { when: ["approved"] },
  }),
  // Damage, pictures and what stays here, as on the slip: written and taken off until the customer has signed, then neither. What an
  // item came with may be handed in later; the slip shows what stood there when it was signed.
  marks: states("state", "written", ON_THE_SLIP, { create: TAKING_IN, lock: { when: ["written", "removed"] }, noDelete: { when: ["written", "removed"] } }),
  job_photos: states("state", "written", ON_THE_SLIP, { create: TAKING_IN, lock: { when: ["written", "removed"] }, noDelete: { when: ["written", "removed"] } }),
  accessories: states("state", "written", ON_THE_SLIP, { lock: { when: ["written", "removed"], except: ["given_back_at"] }, noDelete: { when: ["written", "removed"] } }),
  // Closed from its first moment, whoever asks: a correction is a document of its own.
  signatures: states("state", "written", { written: [] }, { lock: { when: ["written"] }, noDelete: { when: ["written"] } }),
  credits: states("state", "written", { written: [] }, { create: where({ column: "fits", eq: 1 }), lock: { when: ["written"] }, noDelete: { when: ["written"] } }),
  invoice_lines: states("state", "written", { written: [] }, { create: where({ column: "fits", eq: 1 }), lock: { when: ["written"], except: ["job_line_id", "fee_job_id"] }, noDelete: { when: ["written"] } }),
};
