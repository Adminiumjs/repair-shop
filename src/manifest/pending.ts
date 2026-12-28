/**
 * What this app needs that no released Adminium can run yet, each with the exact place where it goes in. A word Adminium does
 * not know stays out of `manifest.json` until the release that carries it, so nothing here pretends to be kept.
 * A value kept encrypted has no release named yet.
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
    id: "sealed-code",
    what: "A value kept encrypted, shown to one role for a minute with every look logged, and wiped by itself",
    where: [
      "tables/jobs.ts, SEALED_CODES: the column `code` with its rule `sealed` (reason, gate settings.code_kept, a yes or no that comes with it, wiped at pickup, after a repair that did not happen, seven days after Ready, and after settings.code_days, a number of days that comes with it)",
      "roles.ts: `create` on sealed_codes for counter and technicians; the role `codes` gets the right to show one",
      "screens/setup: the switch `code_kept` and the days, in a part of Settings",
    ],
    untilThen: "No code can be kept: nobody may add a row of sealed_codes, and Settings says nothing of codes. A customer unlocks at the counter, or `code_refused` is ticked.",
  },
];
