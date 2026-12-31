/** The part from the stock: found by what is typed, or typed only. Nothing is drawn for a shop without a stock. */
import { useEffect, useState } from "react";

import { useI18n } from "../i18n/index.tsx";
import type { StaffPort } from "../staff/port.ts";
import { findStock, stockItem, stockOn, type StockItem } from "../staff/ports/stock.ts";
import { Btn, Icon, Pick } from "./ui.tsx";

export function StockPick({ port, text, itemId, onPick }: { port: StaffPort; text: string; itemId: string | null; onPick: (item: StockItem | null) => void }) {
  const { t } = useI18n();
  const [found, setFound] = useState<readonly StockItem[]>([]);
  const [picked, setPicked] = useState<StockItem | null>(null);
  useEffect(() => {
    let on = true;
    // Read as whoever types comes to rest. Without an answer the part is typed, as in a shop without a stock.
    const wait = setTimeout(() => {
      if (itemId === null) void findStock(port, text).catch(() => []).then((items) => { if (on) setFound(items); });
      else void stockItem(port, itemId).catch(() => null).then((item) => { if (on) setPicked(item); });
    }, itemId === null ? 250 : 0);
    return () => {
      on = false;
      clearTimeout(wait);
    };
  }, [port, text, itemId]);
  if (!stockOn(port)) return null;
  const free = (item: StockItem) => (item.free === null ? "" : item.free > 0 ? t("estimates.stock.free", { n: item.free }) : t("estimates.stock.none"));
  if (itemId !== null) {
    const item = picked?.id === itemId ? picked : null;
    return (
      <div className="row wrap es-stock">
        <Icon name="package-check" size={19} />
        <span className="grow">{t("estimates.stock.from")}{item === null ? null : <>: <b>{item.name}</b> <span className="mut">{free(item)}</span></>}</span>
        <Btn kind="quiet" onClick={() => onPick(null)}>{t("estimates.stock.not")}</Btn>
      </div>
    );
  }
  if (found.length === 0) return null;
  return (
    <div className="col es-stock" role="group" aria-label={t("estimates.stock.from")}>
      <span className="lbl">{t("estimates.stock.from")}</span>
      {found.map((item) => <Pick key={item.id} on={false} onPick={() => onPick(item)}><span>{item.name} <span className="mut">{free(item)}</span></span></Pick>)}
    </div>
  );
}
