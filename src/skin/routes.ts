/** The names a skin links by, and the page each opens: a skin never holds an address, so it links only where the page lets it. */
import { goLegal, goSlot, legalHref, slotHref } from "../screens/slot/links.ts";

const ROUTES: Readonly<Record<string, readonly [href: () => string, go: () => void]>> = {
  "drop-off": [slotHref, goSlot],
  "legal-notice": [() => legalHref("notice"), () => goLegal("notice")],
  privacy: [() => legalHref("privacy"), () => goLegal("privacy")],
  terms: [() => legalHref("terms"), () => goLegal("terms")],
  accessibility: [() => legalHref("accessibility"), () => goLegal("accessibility")],
};
export const ROUTE_IDS = Object.keys(ROUTES);
/** The address of a route, or null for one the page doesn't know: its words are then drawn with no link. */
export const hrefOfRoute = (route: string): string | null => (Object.hasOwn(ROUTES, route) ? ROUTES[route]![0]() : null);
export const followRoute = (route: string): void => {
  if (Object.hasOwn(ROUTES, route)) ROUTES[route]![1]();
};
