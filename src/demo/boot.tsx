/**
 * The demo build's page: the app's own screens over one made-up shop held in this page, with no server anywhere. A bar above
 * them says whose eyes the shop is seen through and leads to its stories. On the website the card beside the frame does the
 * same from outside (`bridge.ts`).
 *
 * Demo build only.
 */
import "./demo.css";

import { Suspense, useEffect, useReducer } from "react";

import { setBase } from "../app/address.ts";
import { Caught } from "../app/Caught.tsx";
import { StaffApp } from "../app/StaffApp.tsx";
import { Loading } from "../components/States.tsx";
import { useI18n } from "../i18n/index.tsx";
import { languageStore } from "../i18n/locale.ts";
import { piece } from "../lib/pieces.tsx";
import { staff, useStaff } from "../staff/state.ts";
import { Bar, Own, Sheets, Strip } from "./Bar.tsx";
import { attachBridge } from "./bridge.ts";
import { setTheme, speak, startOver, tellStory, useStage } from "./stage.ts";

/** The customers' side comes when somebody first looks through a customer's eyes. */
const CustomerSide = piece(() => import("./Customer.tsx"));

export function DemoRoot() {
  const { dir } = useI18n();
  const { eyes, turn } = useStage((s) => s);
  const theme = useStaff((s) => s.theme);
  // The steps are read from the shop, so whatever was written draws the bar again.
  useStaff((s) => s.version);
  const [, look] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    // The page for customers writes past the staff side's state.
    const id = setInterval(look, 1500);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    document.documentElement.dataset["theme"] = theme;
  }, [theme]);
  return (
    <div className="demo" dir={dir}>
      <Own className="dm-top"><Bar /></Own>
      <Own className="dm-under"><Strip /></Own>
      {eyes.side === "shop" ? <StaffApp key={turn} /> : <Caught side="customer" at={`${eyes.side}/${turn}`} page={(said) => <Own className="dm-page">{said}</Own>}><Suspense fallback={<Own className="dm-page"><Loading /></Own>}><CustomerSide key={turn} /></Suspense></Caught>}
      <Own className="dm-over"><Sheets /></Own>
    </div>
  );
}

/** Nothing leaves the page: a link no screen took care of (an address, another site's) is not followed. */
function keepLinksHere(): void {
  window.addEventListener("click", (event) => {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    if (link === null || link === undefined || event.defaultPrevented || link.hasAttribute("download") || link.getAttribute("href")!.startsWith("#")) return;
    event.preventDefault();
  });
}

/** `?story=extra&side=customer` opens a story; `?day=2027-05-03` plays another day. */
export async function startDemo(theme: "light" | "dark"): Promise<void> {
  const ask = new URLSearchParams(location.search);
  setBase(import.meta.env.BASE_URL);
  keepLinksHere();
  staff.set({ embedded: false });
  setTheme(theme);
  await startOver(ask.get("day") ?? undefined);
  const story = ask.get("story");
  if (story !== null) await tellStory(story, ask.get("side") === "customer" ? "customer" : "shop");
  let spoken = languageStore.get().language;
  languageStore.subscribe(() => {
    const { language } = languageStore.get();
    if (language !== spoken) {
      spoken = language;
      void speak();
    }
  });
  attachBridge();
}
