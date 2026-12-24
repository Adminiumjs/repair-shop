/** The page for customers: asking for a drop-off time, and the shop's legal pages. On its own address, or in a frame on the shop's website. */
import "./slot.css";
import "../../skin/looks.css";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import type { Legal, Offer, PublicPort, Shop } from "../../data/public/port.ts";
import { troubleOf } from "../../data/public/live.ts";
import { useI18n } from "../../i18n/index.tsx";
import LegalPage from "../../legal/LegalPage.tsx";
import { CustomerSkin, isOwnScreen, SKIN, Slot } from "../../skin/kit.tsx";
import { useCustomer } from "../../state/customer.ts";
import type { CustomerView } from "../../surface-nav.ts";
import { Form } from "./Form.tsx";
import { LegalLinks } from "./LegalLinks.tsx";
import { hoursLine, OnItsWay, SendTrouble, ShopCard } from "./parts.tsx";

const NO_OFFER: Offer = { kinds: [], hours: [] };
const NO_LEGAL: Legal = { version: null, publishedAt: null, texts: {} };
type Read = { shop: Shop; offer: Offer; legal: Legal };

export default function SlotApp({ port, view, rest }: { port: PublicPort; view: CustomerView; rest: string | null }) {
  const { t, locale } = useI18n();
  const theme = useCustomer((s) => s.theme);
  const worn = SKIN.useSkin() !== null;
  const [read, setRead] = useState<Read | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailed(null);
    try {
      const [shop, legal] = await Promise.all([port.shop(), port.legal().catch(() => NO_LEGAL)]);
      // Switched off, the page still says when somebody answers the phone. Not knowing the hours is no reason to say nothing.
      const offer = await port.offer().catch((error: unknown) => {
        if (shop.open) throw error;
        return NO_OFFER;
      });
      setRead({ shop, offer, legal });
    } catch (error) {
      if (troubleOf(error).why === "off") setRead((before) => ({ shop: { ...(before?.shop ?? NOBODY), open: false }, offer: before?.offer ?? NO_OFFER, legal: before?.legal ?? NO_LEGAL }));
      else setFailed(error);
    }
  }, [port]);
  useEffect(() => void load(), [load]);

  const name = read?.shop.name ?? "";
  useEffect(() => {
    if (name !== "") document.title = name;
  }, [name]);
  // A skin package's colours sit on the page itself, by the theme it says.
  useEffect(() => {
    document.documentElement.dataset["theme"] = theme;
  }, [theme]);
  const main = useRef<HTMLElement>(null);
  const shown = useRef(`${view}/${rest ?? ""}`);
  // Another page is read from its start.
  useEffect(() => {
    const now = `${view}/${rest ?? ""}`;
    if (shown.current === now) return;
    shown.current = now;
    main.current?.focus({ preventScroll: true });
  }, [view, rest]);

  const frame = port.frame;
  const look = read?.shop.look ?? "bench";
  let page: ReactNode;
  if (failed !== null) page = <SendTrouble trouble={troubleOf(failed)} phone={read?.shop.phone ?? null} reading onRetry={() => void load()} />;
  else if (read === null) page = <OnItsWay />;
  else if (!read.shop.open || read.offer.kinds.length === 0 || read.offer.hours.length === 0) page = <CallUs shop={read.shop} offer={read.offer} />;
  else page = <Form port={port} shop={read.shop} offer={read.offer} legal={read.legal} onOff={() => setRead({ ...read, shop: { ...read.shop, open: false } })} />;
  const inside = (
    <main id="main" ref={main} tabIndex={-1} className="sl-main" {...(isOwnScreen(view) ? { "data-kit-rules-main": "" } : {})}>
      {view === "legal" && read !== null ? <LegalPage legal={read.legal} rest={rest} /> : null}
      {/* What was typed waits here while somebody reads the privacy notice. */}
      <div className="sl-page" hidden={view === "legal" && read !== null}>{page}</div>
    </main>
  );
  return (
    <div className="sl" data-look={worn ? undefined : look} data-framed={frame === null ? undefined : ""}>
      {frame !== null ? (
        inside
      ) : (
        <CustomerSkin view={view}>
          <a className="btn sl-skip" href="#main">{t("slot.skip")}</a>
          <header className="sl-wear sl-top">
            <Slot id="header" props={{ brand: { name } }} />
          </header>
          {inside}
          {read === null || (!worn && Object.keys(read.legal.texts).length === 0) ? null : (
            <footer className="sl-foot">
              <div className="sl-wear">
                <Slot id="footer" props={{ brand: { name }, address: [read.shop.street, read.shop.city].filter((x) => x !== null).join(", "), phone: read.shop.phone === null ? null : `tel:${read.shop.phone.replace(/[^\d+]/g, "")}`, phoneText: read.shop.phone ?? "", hours: hoursLine(read.shop, read.offer, locale, t) }} />
              </div>
              <LegalLinks legal={read.legal} />
            </footer>
          )}
        </CustomerSkin>
      )}
    </div>
  );
}

const NOBODY: Shop = { name: "", street: null, city: null, phone: null, email: null, hours: null, open: false, weeks: 6, look: "bench" };

/** The shop takes no requests here now: switched off, or without hours or kinds yet. */
function CallUs({ shop, offer }: { shop: Shop; offer: Offer }) {
  const { t } = useI18n();
  return (
    <>
      <h1>{t(shop.phone === null && (shop.street !== null || shop.city !== null) ? "slot.offNoPhone" : "slot.off")}</h1>
      <p className="sl-lead">{t("slot.offSub")}</p>
      <ShopCard shop={shop} offer={offer} />
    </>
  );
}
