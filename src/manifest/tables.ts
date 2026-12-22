/** Every table of the app, with its states and what the law keeps. */
import type { Table } from "./columns.ts";
import { STATES } from "./states.ts";
import { ESTIMATE_TABLES } from "./tables/estimates.ts";
import { JOB_TABLES } from "./tables/jobs.ts";
import { MESSAGES } from "./tables/messages.ts";
import { MONEY_TABLES } from "./tables/money.ts";
import { SHOP_TABLES } from "./tables/shop.ts";
import { WORK_TABLES } from "./tables/work.ts";

export const TABLES: Table[] = [...SHOP_TABLES, ...JOB_TABLES, ...ESTIMATE_TABLES, ...WORK_TABLES, ...MONEY_TABLES, MESSAGES].map((t) => {
  const states = STATES[t.ref];
  return states === undefined ? t : { ...t, states };
});
/** Every table by its name. */
export const tableOf = (ref: string): Table => {
  const found = TABLES.find((t) => t.ref === ref);
  if (found === undefined) throw new Error(`no table "${ref}"`);
  return found;
};
