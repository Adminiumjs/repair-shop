/**
 * The staff screens, by view; each is a chunk of its own, and a file in the folder of the part it belongs to
 * (`src/screens/<part>/`). A screen is a default export that takes `ScreenProps`; its address is in `src/surface-nav.ts`.
 */
import { lazy, type ComponentType } from "react";

import type { StaffPort } from "../staff/port.ts";
import type { StaffView } from "../surface-nav.ts";

export interface ScreenProps {
  port: StaffPort;
  /** The screen's own part of the address (a row's id), or null. */
  rest: string | null;
}
export const STAFF_SCREENS: Record<StaffView, ComponentType<ScreenProps>> = {
  // counter
  today: lazy(() => import("../screens/counter/Today.tsx")),
  dropoff: lazy(() => import("../screens/counter/DropOff.tsx")),
  intake: lazy(() => import("../screens/counter/Intake.tsx")),
  photos: lazy(() => import("../screens/counter/Photos.tsx")),
  promise: lazy(() => import("../screens/counter/Promise.tsx")),
  slip: lazy(() => import("../screens/counter/Slip.tsx")),
  jobs: lazy(() => import("../screens/counter/FindJob.tsx")),
  handover: lazy(() => import("../screens/counter/Handover.tsx")),
  quick: lazy(() => import("../screens/counter/QuickJob.tsx")),
  comeback: lazy(() => import("../screens/counter/Comeback.tsx")),
  items: lazy(() => import("../screens/counter/Items.tsx")),
  messages: lazy(() => import("../screens/counter/Messages.tsx")),
  people: lazy(() => import("../screens/counter/People.tsx")),
  // workshop
  board: lazy(() => import("../screens/workshop/Board.tsx")),
  myjobs: lazy(() => import("../screens/workshop/MyJobs.tsx")),
  job: lazy(() => import("../screens/workshop/Job.tsx")),
  checks: lazy(() => import("../screens/workshop/Checks.tsx")),
  code: lazy(() => import("../screens/workshop/Code.tsx")),
  // estimates
  answer: lazy(() => import("../screens/estimates/Answer.tsx")),
  findings: lazy(() => import("../screens/estimates/Findings.tsx")),
  parts: lazy(() => import("../screens/estimates/Parts.tsx")),
  estimate: lazy(() => import("../screens/estimates/Estimate.tsx")),
  waiting: lazy(() => import("../screens/estimates/Waiting.tsx")),
  euform: lazy(() => import("../screens/estimates/EuForm.tsx")),
  // money
  ready: lazy(() => import("../screens/money/Ready.tsx")),
  payment: lazy(() => import("../screens/money/Payment.tsx")),
  invoice: lazy(() => import("../screens/money/Invoice.tsx")),
  notcollected: lazy(() => import("../screens/money/NotCollected.tsx")),
  leftitem: lazy(() => import("../screens/money/LeftItem.tsx")),
  load: lazy(() => import("../screens/money/Load.tsx")),
  figures: lazy(() => import("../screens/money/Figures.tsx")),
  // setup
  setup: lazy(() => import("../screens/setup/SetUp.tsx")),
  kinds: lazy(() => import("../screens/setup/Kinds.tsx")),
  packages: lazy(() => import("../screens/setup/Packages.tsx")),
  hours: lazy(() => import("../screens/setup/Hours.tsx")),
  settings: lazy(() => import("../screens/setup/Settings.tsx")),
};
