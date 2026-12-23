/**
 * The staff screens, by view; each is a chunk of its own, and a file in the folder of the part it belongs to
 * (`src/screens/<part>/`). A screen is a default export that takes `ScreenProps`; its address is in `src/surface-nav.ts`.
 */
import type { ComponentType } from "react";

import { piece } from "../lib/pieces.tsx";
import type { StaffPort } from "../staff/port.ts";
import type { StaffView } from "../surface-nav.ts";

export interface ScreenProps {
  port: StaffPort;
  /** The screen's own part of the address (a row's id), or null. */
  rest: string | null;
}
export const STAFF_SCREENS: Record<StaffView, ComponentType<ScreenProps>> = {
  // counter
  today: piece(() => import("../screens/counter/Today.tsx")),
  dropoff: piece(() => import("../screens/counter/DropOff.tsx")),
  intake: piece(() => import("../screens/counter/Intake.tsx")),
  photos: piece(() => import("../screens/counter/Photos.tsx")),
  promise: piece(() => import("../screens/counter/Promise.tsx")),
  slip: piece(() => import("../screens/counter/Slip.tsx")),
  jobs: piece(() => import("../screens/counter/FindJob.tsx")),
  handover: piece(() => import("../screens/counter/Handover.tsx")),
  quick: piece(() => import("../screens/counter/QuickJob.tsx")),
  comeback: piece(() => import("../screens/counter/Comeback.tsx")),
  items: piece(() => import("../screens/counter/Items.tsx")),
  messages: piece(() => import("../screens/counter/Messages.tsx")),
  people: piece(() => import("../screens/counter/People.tsx")),
  // workshop
  board: piece(() => import("../screens/workshop/Board.tsx")),
  myjobs: piece(() => import("../screens/workshop/MyJobs.tsx")),
  job: piece(() => import("../screens/workshop/Job.tsx")),
  checks: piece(() => import("../screens/workshop/Checks.tsx")),
  code: piece(() => import("../screens/workshop/Code.tsx")),
  // estimates
  answer: piece(() => import("../screens/estimates/Answer.tsx")),
  findings: piece(() => import("../screens/estimates/Findings.tsx")),
  parts: piece(() => import("../screens/estimates/Parts.tsx")),
  estimate: piece(() => import("../screens/estimates/Estimate.tsx")),
  waiting: piece(() => import("../screens/estimates/Waiting.tsx")),
  euform: piece(() => import("../screens/estimates/EuForm.tsx")),
  // money
  ready: piece(() => import("../screens/money/Ready.tsx")),
  payment: piece(() => import("../screens/money/Payment.tsx")),
  invoice: piece(() => import("../screens/money/Invoice.tsx")),
  notcollected: piece(() => import("../screens/money/NotCollected.tsx")),
  leftitem: piece(() => import("../screens/money/LeftItem.tsx")),
  load: piece(() => import("../screens/money/Load.tsx")),
  figures: piece(() => import("../screens/money/Figures.tsx")),
  // setup
  setup: piece(() => import("../screens/setup/SetUp.tsx")),
  kinds: piece(() => import("../screens/setup/Kinds.tsx")),
  packages: piece(() => import("../screens/setup/Packages.tsx")),
  hours: piece(() => import("../screens/setup/Hours.tsx")),
  settings: piece(() => import("../screens/setup/Settings.tsx")),
};
