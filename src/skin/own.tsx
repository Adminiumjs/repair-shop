/** The page's own drawing of each slot: what every shop without a skin package of its own shows, whatever its look. */
import type { ComponentType } from "react";

import { Go } from "../components/ui.tsx";
import { goSlot, slotHref } from "../screens/slot/links.ts";
import { LanguagePicker } from "../screens/slot/parts.tsx";
import type { SlotId, SlotProps } from "./props.ts";

/** "S&P" of "Speiche & Platine", "RH" of "Radhaus Hansen": a sign for a shop with no logo here. */
export function signOf(name: string): string {
  const [first, second, third] = name.trim().split(/\s+/);
  const letter = (w: string | undefined) => (w === undefined ? "" : ([...w][0] ?? "").toUpperCase());
  return third !== undefined && /^(&|\+)$/.test(second!) ? `${letter(first)}${second!}${letter(third)}` : `${letter(first)}${letter(second)}`;
}

function Header({ brand, t }: SlotProps["header"]) {
  return (
    <div className="sl-bar">
      {brand.name === "" ? <span className="grow" /> : (
        <Go href={slotHref()} onGo={goSlot} className="sl-brand grow" aria-label={t.home}>
          <span className="sl-sign" aria-hidden="true" dir="ltr">{signOf(brand.name)}</span>
          <bdi>{brand.name}</bdi>
        </Go>
      )}
      <LanguagePicker />
    </div>
  );
}
/** The page has the shop's address in a card of its own: under it stand the legal links alone. */
const Footer = () => null;
export const OWN: { [K in SlotId]: ComponentType<SlotProps[K]> } = { header: Header, footer: Footer };
