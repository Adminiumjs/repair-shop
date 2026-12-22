/** The website's demo: the made-up shop, played on one page. */
import { StaffApp } from "../app/StaffApp.tsx";
import { openStaffSample } from "../dev/open-staff.ts";
import { staff } from "../staff/state.ts";

export async function startDemo(theme: "light" | "dark"): Promise<void> {
  await openStaffSample(new URLSearchParams(location.search));
  staff.set({ theme });
}
export const DemoRoot = () => <StaffApp />;
