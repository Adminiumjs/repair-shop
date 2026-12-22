/**
 * Which build this is, decided when it is built.
 *
 * Every value folds to a literal, so a branch guarded by one is left out of the bundle and not merely skipped: the page for
 * customers, served to anybody, carries no staff screen, and no hosted build carries the sample shop. Never wrap one in
 * `Boolean(...)`: a call does not fold, `!!(a && b)` does.
 *
 *   sample           no side, no address    the made-up shop, both sides, in memory
 *   demo             the sample at the website's address for it, driven by the website's demo card
 *   connected        no side, an address    the customers' page on its own, on a shop's public API
 *   hosted staff     side=staff             served by Adminium at /apps/repairs/staff/
 *   hosted customer  side=customer          served by Adminium at /apps/repairs/customer/
 */
const SIDE = import.meta.env.VITE_ADMINIUM_SURFACE_SIDE;

export type SurfaceSide = "staff" | "customer";
export const SURFACE_SIDE: SurfaceSide | null = SIDE === "staff" ? "staff" : SIDE === "customer" ? "customer" : null;
/** Served by Adminium itself, on the dashboard's own origin. */
export const HOSTED = SURFACE_SIDE !== null;
/** A build of its own, pointed at a public API with a browser key. */
export const CONNECTED = !!(import.meta.env.VITE_ADMINIUM_API_BASE_URL && import.meta.env.VITE_ADMINIUM_PUBLISHABLE_KEY);
/** The sample shop ships in one build only. */
export const SAMPLE = !HOSTED && !CONNECTED;
/** The sample behind the website's demo card, known by the folder it is built for (`npm run build:demo`). */
export const DEMO = SAMPLE && import.meta.env.BASE_URL === "/demo/repair-shop/app/";
