/** Real addresses of the page's own views, for links that can be copied, opened in a tab or read out. */
import { pathForParam } from "@adminiumjs/app-kit/url";

import { CUSTOMER_PARAMS } from "../../app/address.ts";
import { baseOf } from "../../data/public/base.ts";
import { LEGAL_KINDS, type LegalKind } from "../../data/public/port.ts";
import { goCustomer } from "../../state/customer.ts";

const here = () => (typeof location === "undefined" ? "/" : baseOf(location.pathname));
export const slotHref = (): string => here();
/** The path of a legal page below where this side is served. */
export const legalPath = (kind: LegalKind): string => pathForParam(CUSTOMER_PARAMS, "legal", kind) ?? "";
export const legalHref = (kind: LegalKind): string => `${here()}${legalPath(kind)}`;
export const goSlot = (): void => goCustomer("slot");
export const goLegal = (kind: LegalKind): void => goCustomer("legal", kind);
export const legalKindOf = (rest: string | null): LegalKind | null => LEGAL_KINDS.find((k) => k === rest) ?? null;
