/**
 * The customer's own page: one private link for a drop-off, with every item brought in. Each says how far it is and since
 * when, asks for a yes or a no to each line of its estimate, and what is owed is paid from there. Adminium draws and serves it
 * (`/x/status`). It shows no name, no address, no number of the item and no code: a link is easily passed on.
 */
import { l } from "./labels.ts";

const step = (label: string, at: string, ...states: string[]) => ({ in: states, label: l(label), at });
const show = (column: string, label: string) => ({ column, label: l(label) });

export const STATUS_PAGE = "drop-off";

export const STATUS_PAGES = [
  {
    id: STATUS_PAGE,
    table: "drop_offs",
    title: l("Your repair"),
    show: [show("number", "Drop-off"), show("credited_shown", "Taken off afterwards")],
    lines: {
      table: "jobs",
      via: "drop_off_id",
      steps: {
        column: "state",
        path: [
          step("Received", "received_at", "received"),
          step("Being checked", "checked_at", "checking"),
          // Named for what it is about, not for who is waited for: after a no to everything the job stands here until it is ready to be collected.
          step("Your estimate", "asked_at", "waiting_approval"),
          step("Waiting for parts", "parts_waited_at", "waiting_parts"),
          step("On the list for the workshop", "to_do_at", "to_do"),
          step("In work", "in_work_at", "in_work"),
          step("Ready for pickup", "ready_at", "ready"),
          step("Collected", "collected_at", "collected"),
        ],
        stopped: [step("Not collected", "ended_at", "left_behind"), step("Repair cancelled", "ended_at", "voided")],
      },
      show: [show("title_theirs", "Item"), show("number", "Job"), show("promised_at", "Promised for"), show("outcome", "How it ended"), show("price_shown", "Comes to")],
    },
    answers: {
      table: "estimates",
      via: "job_id",
      title: l("Your estimate"),
      state: { column: "state", open: ["sent"], to: "answered" },
      version: "version_no",
      seal: "seal",
      validUntil: "valid_until",
      while: { column: "state", in: ["received", "checking", "waiting_approval", "waiting_parts", "to_do", "in_work"] },
      show: [show("intro", "From the shop"), show("days", "Days it takes"), show("max_price", "Most it can cost"), show("check_fee", "Check fee, if you decline"), show("extras_text", "Other services"), show("info_text", "More information")],
      lines: {
        table: "estimate_lines",
        via: "estimate_id",
        orderBy: "position",
        title: "title",
        note: "note",
        marks: ["urgency", "part_state"],
        pictures: "photos",
        net: "net",
        tax: "tax",
        gross: "gross",
        choose: { unless: { column: "type", in: ["note"] } },
      },
      before: "approved_total",
      button: "orderWork",
      say: ["call", "question"],
      upTo: { table: "settings", column: "online_limit" },
      terms: { table: "settings", column: "terms_url" },
      record: { table: "approvals", row: "job_id", of: "estimate_id", lines: { table: "approval_lines", via: "approval_id", of: "estimate_line_id" } },
    },
    pay: { table: "invoices", via: "drop_off_id" },
    language: "language",
    person: "person_id",
    until: { after: "closed_at", days: 30 },
  },
];
