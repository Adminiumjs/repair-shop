/**
 * What this app needs that no released Adminium can run yet, each with the exact place where it goes in. A word Adminium does
 * not know stays out of `manifest.json` until the release that carries it, so nothing here pretends to be kept.
 * Adminium 0.4.12 is the first that can carry these words: 0.4.10 and 0.4.11 do not know them.
 */
export interface Pending {
  id: string;
  /** What is missing, in one line. */
  what: string;
  /** Where it goes in, once a release carries it. */
  where: string[];
  /** What the app does until then. */
  untilThen: string;
}

export const PENDING: Pending[] = [
  {
    id: "status-page",
    what: "One private page for a drop-off, opened by its link: its jobs are the lines, each with its own steps and the time of each, where an estimate is answered line by line and the drop-off is paid",
    where: [
      "a new module src/manifest/status-pages.ts, named in build.ts: one page on drop_offs; its lines are jobs (public_title, state, promised_at), the steps' times are jobs.received_at, checked_at, asked_at, parts_waited_at, to_do_at, in_work_at, ready_at, collected_at, ended_at; the pay button is over drop_offs.balance",
      "tables/shop.ts and Settings: the most a link may agree to under one drop-off, and the address of the shop's terms, once the page reads a setting for each",
      "states.ts, estimates: `moveOnCreate` of approvals goes, since the answer itself moves the estimate",
      "roles.ts: counter and manager get the right to note an answer, and lose `create` on approvals and approval_lines",
      "manifest-words/emails.ts: the button to the page in every mail that has a `page` in KINDS; manifest-words/texts.ts: the link at the end of each text",
    ],
    untilThen: "Staff note an answer at the counter, from a phone call or a message: a row of approvals with its lines, in one save, moves the estimate. Mails say to call or to come by.",
  },
  {
    id: "rows-of-a-save",
    what: "`issues` and the outbox hear the rows saved below another row, not only the first",
    where: [
      "issues.ts: `approved-work` listens to approval_lines.chosen, `part-of-a-new-job` to job_lines.type",
      "automations.ts: the rules `work` and `parts` go, and with them the columns approval_lines.work_due and job_lines.part_due",
    ],
    untilThen: "A rule marks the row, and the mark is heard. After a save by staff that takes a minute, the time in which it can be undone.",
  },
  {
    id: "sealed-code",
    what: "A value kept encrypted, shown to one role for a minute with every look logged, and wiped by itself",
    where: [
      "tables/jobs.ts, SEALED_CODES: the column `code` with its rule `sealed` (reason, gate settings.code_kept, a yes or no that comes with it, wiped at pickup, after a repair that did not happen, seven days after Ready, and after settings.code_days, a number of days that comes with it)",
      "roles.ts: `create` on sealed_codes for counter and technicians; the role `codes` gets the right to show one",
      "screens/setup: the switch `code_kept` and the days, in a part of Settings",
    ],
    untilThen: "No code can be kept: nobody may add a row of sealed_codes, and Settings says nothing of codes. A customer unlocks at the counter, or `code_refused` is ticked.",
  },
  {
    id: "parts-from-stock",
    what: "A part asks Inventory by itself, waits there, and Inventory answers with what it has and when it comes",
    where: [
      "tables/work.ts, JOB_PARTS, in the table's options beside `keyField`: `postings: [{ id: 'part', into: { addOn: 'inventory', ledger: 'stock', action: 'hold-item' }, reserve on state wanted, post on fitted, reverse on given_back, map: { item: 'inventory_item_id', quantity: 'qty', place: 'place_id', batch: 'batch_id', for: 'job_number', wait: { value: true } }, heldUntil: 'hold_until', hears: { part_state: 'state', part_got: 'got', part_due: 'expected_on' } }]`",
      "roles.ts, ANSWERED.job_parts: stays as it is, since what a posting hears is Adminium's alone to write",
      "a mapped column left to its database default counts as not given: the row is refused, and for a row of `issues` only the log says so. issues.ts gives `qty`, and `qty` has no default; `job_number` is a copy and `hold_until` a stamp, so try a row that starts as `wanted` first",
      "tables/work.ts: the formula column `ask` (typed, and an item of Inventory named)",
      "automations.ts: the rule `ask`, state to `wanted`",
      "roles.ts: the roles' reach into Inventory's stock (`tables`)",
    ],
    untilThen: "A part is a typed line that counts as here. Staff untick `here` for one that must be ordered and tick it when it came: the job waits and wakes by that.",
  },
];
