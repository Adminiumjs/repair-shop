/** What a credit note is for, on an invoice with several VAT rates: one of its lines, or all of it. */
import { Choose } from "../../components/ui.tsx";
import { num, str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { RateLeft } from "../../staff/ports/money.ts";
import { lineIcon } from "./parts.tsx";

export const WHOLE = "all";
const billed = (lines: readonly Row[]): Row[] => lines.filter((l) => l["kind"] !== "note" && (num(l["gross"]) ?? 0) > 0);
/** The rate a choice stands for, and how much can be taken off there yet. */
export function roomAt(lines: readonly Row[], rates: readonly RateLeft[], target: string): { at: number | null; most: number } {
  const line = target === WHOLE ? undefined : lines.find((l) => String(l["id"]) === target);
  const at = line === undefined ? null : (num(line["rate_no"]) ?? null);
  return { at, most: at === null ? Infinity : Math.min(num(line!["gross"]) ?? 0, rates.find((r) => r.no === at)?.left ?? 0) };
}
export function ForWhat({ lines, value, disabled, onPick }: { lines: readonly Row[]; value: string; disabled: boolean; onPick: (target: string, gross: number | null) => void }) {
  const { t, comma } = useI18n();
  const f = useFormat();
  return (
    <fieldset disabled={disabled}>
      <Choose
        stack
        label={t("money.off.for")}
        list={[
          { value: WHOLE, label: t("money.off.whole"), sub: t("money.off.wholeSub"), icon: "receipt" },
          ...billed(lines).map((l) => ({ value: String(l["id"]), label: str(l["title"]) ?? "", sub: `${f.money(num(l["gross"]) ?? 0)}${comma}${t("money.tax", { rate: num(l["tax_rate"]) ?? 0 })}`, icon: lineIcon(str(l["part_state"]) === null ? "work" : "part") })),
        ]}
        value={value}
        onPick={(to) => onPick(to, to === WHOLE ? null : (num(lines.find((l) => String(l["id"]) === to)?.["gross"]) ?? null))}
      />
    </fieldset>
  );
}
