/**
 * What the counter read and write beyond single rows: taking an item in, finding a job, saying what is ready, sending a message. Functions over the one port
 * (`../port.ts`), so each works on a live shop and on the made-up one, and is tested without a screen.
 */
export type { StaffPort } from "../port.ts";
