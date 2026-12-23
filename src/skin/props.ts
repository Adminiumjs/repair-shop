/**
 * WHAT A SHOP'S OWN SKIN MAY DRAW ON ITS PAGE FOR CUSTOMERS, AS TYPES.
 *
 * Two slots: the header, and the shop's part of the footer. A slot is given exactly the props below, so a skin sees what
 * the page chooses to show and never the shop's rows behind it. The built-in looks (Bench, Poster, Editorial) are colours,
 * corners and faces only, and draw every slot the page's own way.
 *
 * Never a slot, whatever the look: the legal links under the footer, and everything between the header and the footer. The
 * form, its days and what it says about a request that is no booking are the page's own.
 *
 * `public/skin-contract.json` says the same as data, frozen for each release in `skin-contracts/`; `contract.test.ts` holds
 * the two together.
 */
import type { CustomerView } from "../surface-nav.ts";

type Words<K extends string> = { readonly [k in K]: string };

export interface SlotProps {
  header: { brand: { name: string }; t: Words<"home"> };
  footer: {
    brand: { name: string };
    /** Street and place in one line; empty when the shop gave none. */
    address: string;
    /** The shop's phone as a `tel:` target, and what the link says. */
    phone: string | null;
    phoneText: string;
    /** The opening hours in one line. */
    hours: string;
    t: Words<never>;
  };
}
export type SlotId = keyof SlotProps;
export const SLOT_PROPS = {
  header: ["brand"],
  footer: ["brand", "address", "phone", "phoneText", "hours"],
} as const satisfies { [K in SlotId]: readonly Exclude<keyof SlotProps[K], "t">[] };
export const SLOT_IDS = Object.keys(SLOT_PROPS) as SlotId[];

/** The page's own control a header places and never changes: it keeps its behaviour, words and accessibility. */
export const HOST_IDS = ["language"] as const;
export type HostId = (typeof HOST_IDS)[number];
export const SLOT_HOSTS: Partial<Record<SlotId, readonly HostId[]>> = { header: HOST_IDS };
/** A header without it is not worn: a way to one's own language. */
export const REQUIRED_HOSTS: readonly (readonly HostId[])[] = [["language"]];

/** What draws on a screen that is the page's own. */
export const RULES_SLOTS = ["header", "footer"] as const satisfies readonly SlotId[];
/** The screens a skin may dress; every other one, and any added later, keeps the page's own faces. */
export const FREE_VIEWS = ["slot"] as const satisfies readonly CustomerView[];
