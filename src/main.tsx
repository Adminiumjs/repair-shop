/**
 * The start: one side a build (`surface.ts`), each behind its own import inside a branch that folds when the app is built,
 * so a page carries its side alone and the sample shop is in the sample build only.
 */
import { StrictMode, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { attachUrlSync } from "@adminiumjs/app-kit/url";
import { connectToHost } from "@adminiumjs/app-kit/embed";
import { readFrame } from "@adminiumjs/public-client/frame";

import "./styles/bench.css";

import { CUSTOMER_NAV, CUSTOMER_PARAMS, setBase, STAFF_NAV, STAFF_PARAMS } from "./app/address.ts";
import type { PublicPort } from "./data/public/port.ts";
import { LanguageRoot } from "./i18n/index.tsx";
import { browserLanguages, keptLanguage, pickLanguage, setLanguage } from "./i18n/locale.ts";
import { showStartupFailure } from "./startupFailure.ts";
import { CONNECTED, DEMO, HOSTED, SAMPLE, SURFACE_SIDE } from "./surface.ts";
import { APP_KEY, type CustomerView, type StaffView } from "./surface-nav.ts";

const container = document.getElementById("root");
if (container === null) throw new Error("Missing #root: check index.html");
const mount: HTMLElement = container;
const render = (node: ReactElement) =>
  createRoot(mount).render(
    <StrictMode>
      <LanguageRoot>{node}</LanguageRoot>
    </StrictMode>,
  );
const dark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
const themeNow = (): "light" | "dark" => (dark() ? "dark" : "light");

/** Adminium's address and key, asked at this page's own mount; null after saying why there is none. */
async function livePort(): Promise<PublicPort | null> {
  const { customerConfig, listedSites } = await import("./publicConfig.ts");
  const config = await customerConfig();
  if (config === null || config === "closed") {
    await setLanguage(pickLanguage(readFrame()?.lang, keptLanguage(), ...browserLanguages()));
    showStartupFailure(mount, config === null ? "startup.noConfig" : "startup.closed");
    return null;
  }
  const [{ createPublicClient }, { livePublic }, { wearSkin }] = await Promise.all([import("@adminiumjs/public-client"), import("./data/public/live.ts"), import("./skin/wear.ts")]);
  const client = createPublicClient({ baseUrl: config.baseUrl, publishableKey: config.publishableKey, humanCheck: { claim: true }, framed: readFrame() !== null });
  if (client === null) {
    showStartupFailure(mount, "startup.noConfig");
    return null;
  }
  await wearSkin(config, async () => {
    const again = await customerConfig();
    return again === null || again === "closed" ? null : again;
  });
  return livePublic(client, listedSites());
}

async function bootCustomer(): Promise<void> {
  await import("./styles/slot.css");
  let port: PublicPort | null;
  if (SAMPLE) {
    const [{ openWorld }, { samplePublic }] = await Promise.all([import("./dev/open-world.ts"), import("./data/public/sample.ts")]);
    port = samplePublic(openWorld(new URLSearchParams(location.search)));
  } else port = await livePort();
  if (port === null) return;
  const [{ customer, goCustomer }, { CustomerApp }] = await Promise.all([import("./state/customer.ts"), import("./app/CustomerApp.tsx")]);
  // In a frame on the shop's website, that site says how the page looks and which language it speaks.
  const frame = readFrame();
  customer.set({ port, theme: frame?.theme ?? themeNow() });
  let bridge: { navigated: (path: string) => void } | null = null;
  const sync = attachUrlSync<CustomerView>({
    nav: CUSTOMER_NAV, params: CUSTOMER_PARAMS, side: "customer", bakedBase: import.meta.env.BASE_URL,
    go: (view, rest) => goCustomer(view, rest ?? null), current: () => customer.get().view, currentRest: () => customer.get().rest, onPath: (path) => bridge?.navigated(path),
  });
  setBase(sync.base);
  bridge = await connectToHost(APP_KEY, "customer", sync.path(), { onTheme: (theme) => customer.set({ theme }), onPath: (path) => sync.applyPath(path) });
  customer.subscribe(sync.reflect);
  await setLanguage(pickLanguage(frame?.lang, keptLanguage(), ...browserLanguages()));
  render(<CustomerApp />);
}

async function bootStaff(): Promise<void> {
  const [{ staff, goStaff }, { StaffApp }] = await Promise.all([import("./staff/state.ts"), import("./app/StaffApp.tsx")]);
  let theme = themeNow();
  if (SAMPLE) {
    await (await import("./dev/open-staff.ts")).openStaffSample(new URLSearchParams(location.search));
    await setLanguage(pickLanguage(keptLanguage(), ...browserLanguages()));
  } else {
    const [{ loadStaffConfig }, { liveStaff }, { enter }] = await Promise.all([import("@adminiumjs/app-kit/staff"), import("./staff/live.ts"), import("./staff/enter.ts")]);
    const load = () => loadStaffConfig({ hosted: HOSTED, base: import.meta.env.BASE_URL, pathname: location.pathname });
    const config = await load();
    if (config === null) {
      showStartupFailure(mount, "startup.noConfig");
      return;
    }
    if (config.theme === "dark" || config.theme === "light") theme = config.theme;
    const port = liveStaff(config, async () => (await load())?.csrfToken ?? null);
    staff.set({ port });
    await Promise.all([enter(port), setLanguage(pickLanguage(keptLanguage(), config.locale, ...browserLanguages()))]);
  }
  staff.set({ theme });
  let bridge: { navigated: (path: string) => void; embedded: boolean } | null = null;
  const sync = attachUrlSync<StaffView>({
    nav: STAFF_NAV, params: STAFF_PARAMS, side: "staff", bakedBase: import.meta.env.BASE_URL,
    go: (view, rest) => goStaff(view, rest ?? null), current: () => staff.get().view, currentRest: () => staff.get().rest, onPath: (path) => bridge?.navigated(path),
  });
  setBase(sync.base);
  bridge = await connectToHost(APP_KEY, "staff", sync.path(), { onTheme: (next) => staff.set({ theme: next }), onPath: (path) => sync.applyPath(path) });
  staff.set({ embedded: bridge.embedded });
  staff.subscribe(sync.reflect);
  render(<StaffApp />);
}

async function bootDemo(): Promise<void> {
  const { DemoRoot, startDemo } = await import("./demo/boot.tsx");
  await setLanguage(pickLanguage(keptLanguage(), ...browserLanguages()));
  await startDemo(themeNow());
  render(<DemoRoot />);
}

const failed = async (error: unknown) => {
  console.error(error);
  const code = typeof (error as { code?: unknown } | null)?.code === "string" ? (error as { code: string }).code : null;
  // Said in the visitor's language, also when it stopped before the page had chosen one.
  await setLanguage(pickLanguage(keptLanguage(), ...browserLanguages()));
  // Public pages switched off in Adminium are no fault of this page: it is closed.
  if (code === "PUBLIC_API_DISABLED") showStartupFailure(mount, "startup.closed");
  else showStartupFailure(mount, "startup.title", code);
};
// The sample build holds both sides: `?side=staff` opens the staff side.
if (DEMO) void bootDemo().catch(failed);
else if (SURFACE_SIDE === "staff") void bootStaff().catch(failed);
else if (SAMPLE && new URLSearchParams(location.search).get("side") === "staff") void bootStaff().catch(failed);
else if (HOSTED || CONNECTED || SAMPLE) void bootCustomer().catch(failed);
