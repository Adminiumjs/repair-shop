/** The shop's price list: prices typed in the list itself, saved in one press; the rest of a package behind its name. */
import { useEffect, useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Loading, NotRead } from "../../components/States.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, Card, classes, Empty, Icon, Pick, Say } from "../../components/ui.tsx";
import { num, wordsIn, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { priceIn } from "../../staff/ports/counter.ts";
import { agreedWith, readKinds, readParts, readSettings, savePrices, type KindRow, type PriceChange, type StaffPort } from "../../staff/ports/setup.ts";
import { changed, goStaff, tell } from "../../staff/state.ts";
import { typed } from "../../i18n/format.ts";
import { PackageSheet } from "./PackageSheet.tsx";
import { onEnter, useShop, Wrong } from "./parts.tsx";

/** From here on the list has a search and a button for each kind. */
const MANY = 20;
interface Said {
  price?: string;
  quick?: boolean;
}

/** The jobs that keep the old price, counted once the typing rests; nothing for somebody who may not know. */
function useAgreed(port: StaffPort, pack: Row | null): number | null {
  const [n, setN] = useState<number | null>(null);
  const id = pack === null ? null : String(pack["id"]);
  useEffect(() => {
    setN(null);
    if (pack === null) return undefined;
    let live = true;
    const wait = setTimeout(() => void agreedWith(port, pack).then((x) => live && setN(x), () => undefined), 250);
    return () => {
      live = false;
      clearTimeout(wait);
    };
    // The package itself is read anew after every save; which one it is decides.
  }, [port, id]);
  return n;
}

function List({ port, kinds, parts, shop, rest }: { port: StaffPort; kinds: readonly KindRow[]; parts: ReadonlyMap<string, Row[]>; shop: Row | null; rest: string | null }) {
  const { t, locale } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const [said, setSaid] = useState<Record<string, Said>>({});
  const [find, setFind] = useState("");
  const [only, setOnly] = useState<string | null>(null);
  const [open, setOpen] = useState<Row | "new" | null>(() => kinds.flatMap((k) => k.packages).find((p) => String(p["id"]) === rest) ?? null);
  const [tried, setTried] = useState(false);
  const inUse = kinds.filter((k) => k.active);
  const all = inUse.flatMap((k) => k.packages.filter((p) => yes(p["active"])));
  const off = inUse.flatMap((k) => k.packages.filter((p) => !yes(p["active"])));
  const name = (p: Row) => wordsIn(p["name"], locale);
  const many = all.length > MANY;
  const wanted = find.trim().toLocaleLowerCase(locale);
  const shown = (p: Row) => (only === null || String(p["kind_id"]) === only) && (wanted === "" || name(p).toLocaleLowerCase(locale).includes(wanted));
  const priceText = (p: Row) => (num(p["price"]) === null ? "" : typed(num(p["price"])!, locale));

  const changes: (PriceChange & { row: Row })[] = [];
  const bad: string[] = [];
  for (const p of all) {
    const s = said[String(p["id"])];
    if (s === undefined) continue;
    const patch: Row = {};
    if (s.price !== undefined) {
      const next = s.price.trim() === "" ? null : priceIn(s.price);
      if (next === null && s.price.trim() !== "") bad.push(String(p["id"]));
      else if (next !== num(p["price"])) patch["price"] = next;
    }
    if (s.quick !== undefined && s.quick !== yes(p["quick"])) patch["quick"] = s.quick;
    if (Object.keys(patch).length > 0) changes.push({ id: String(p["id"]), was: p, patch, row: p });
  }
  const priced = changes.filter((c) => "price" in c.patch);
  const only1 = priced.length === 1 && changes.length === 1 && bad.length === 0 ? priced[0]! : null;
  const agreed = useAgreed(port, only1?.row ?? null);
  const without = all.filter((p) => num(p["price"]) === null).length;
  const withTax = yes(shop?.["prices_with_tax"] ?? true);
  const priceHead = t(withTax ? "setup.pack.priceWith" : "setup.pack.priceNet");
  const put = (id: string, patch: Said) => {
    saving.clear();
    setSaid((was) => ({ ...was, [id]: { ...was[id], ...patch } }));
  };
  const save = () => {
    setTried(true);
    if (bad.length > 0 || changes.length === 0) return;
    void saving.run(async () => {
      try {
        await savePrices(port, changes, (id) => setSaid(({ [id]: _, ...left }) => left));
      } finally {
        // What went through is on the list; what somebody else changed is shown as it is now.
        changed();
      }
      setTried(false);
      tell(t(changes.length === 1 ? "setup.pack.saved1" : "setup.pack.saved"));
    });
  };

  const table = (list: readonly Row[]) => (
    <table className="tbl su-pk" onKeyDown={onEnter(() => { if (dirty) save(); })}>
      <thead>
        <tr>
          <th scope="col">{t("setup.pack.name")}</th>
          <th scope="col" className="end">{priceHead}</th>
          <th scope="col" className="end">{t("setup.pack.minutes")}</th>
          <th scope="col" className="end">{t("setup.pack.months")}</th>
          <th scope="col" className="mid">{t("setup.pack.quick")}</th>
          <th scope="col">{t("setup.pack.part")}</th>
        </tr>
      </thead>
      <tbody>
        {list.map((p) => {
          const id = String(p["id"]);
          const s = said[id];
          const now = s?.price ?? priceText(p);
          const wrong = tried && bad.includes(id);
          const moved = changes.find((c) => c.id === id);
          const quick = s?.quick ?? yes(p["quick"]);
          const part = parts.get(id)?.[0];
          return (
            <tr key={id} className={classes(moved !== undefined && "on")}>
              <td>
                <button type="button" className="su-link" aria-label={t("setup.changeOf", { n: name(p) })} onClick={() => setOpen(p)}>{name(p)}</button>
                {moved !== undefined && "price" in moved.patch ? <span className="hint">{num(p["price"]) === null ? t("setup.pack.wasNone") : t("setup.pack.was", { x: f.money(num(p["price"])!) })}</span> : null}
                {wrong ? <span className="err" id={`su-p-${id}`}><Icon name="circle-alert" /><span>{t("setup.pack.badPrice")}</span></span> : null}
              </td>
              <td className="end">
                <span className="su-price">
                  {yes(p["price_from"]) ? <span className="mut">{t("setup.pack.from")}</span> : null}
                  <input inputMode="decimal" aria-label={`${priceHead}: ${name(p)}`} value={now} placeholder={typed(0, locale)} onChange={(e) => put(id, { price: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") save(); }} {...(wrong ? { "aria-invalid": true, "aria-describedby": `su-p-${id}` } : {})} />
                </span>
              </td>
              <td className="end" data-label={t("setup.pack.minutes")}>{num(p["minutes"]) || "–"}</td>
              <td className="end" data-label={t("setup.pack.months")}>{num(p["warranty_months"]) || "–"}</td>
              <td className="mid" data-label={t("setup.pack.quick")}>
                <label className="tick"><input type="checkbox" className="vh" aria-label={`${t("setup.pack.quick")}: ${name(p)}`} checked={quick} onChange={(e) => put(id, { quick: e.target.checked })} /><span className={classes("box", quick && "on")} aria-hidden="true">{quick ? <Icon name="check" /> : null}</span></label>
              </td>
              <td data-label={t("setup.pack.part")}>{part === undefined ? <span className="mut">–</span> : wordsIn(part["title"], locale)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  const hits = all.filter(shown);
  const dirty = changes.length > 0 || bad.length > 0;
  const act = !dirty && !saving.failed ? (without === 0 || all.length === 0 ? undefined : <><span className="mut">{t("setup.pack.have", { a: all.length - without, n: all.length })}</span><span className="grow" /><Btn size="big" kind="main" className="su-go" disabled>{t("common.save")}</Btn></>) : (
    <>
      <span role="status">
        <b>{only1 !== null ? (num(only1.patch["price"]) === null ? t("setup.pack.oneAway", { n: name(only1.row) }) : t("setup.pack.one", { n: name(only1.row), x: f.money(num(only1.patch["price"])!) })) : t("setup.pack.changes", { n: changes.length + bad.length })}</b>
        {priced.length === 0 ? null : <span className="hint">{only1 !== null && num(only1.row["price"]) !== null && agreed !== null && agreed > 0 ? t(agreed === 1 ? "setup.pack.keep1" : "setup.pack.keep", { x: f.money(num(only1.row["price"])!), n: agreed }) : t("setup.pack.keepAll")}</span>}
      </span>
      <span className="grow" />
      <Btn size="big" kind="quiet" onClick={() => { setSaid({}); setTried(false); saving.clear(); }}>{t("setup.set.leave")}</Btn>
      <Btn size="big" kind="main" className="su-go" busy={saving.busy} disabled={!dirty} onClick={save}>{t(only1 !== null ? "setup.pack.save" : changes.length === priced.length ? "setup.pack.saveAll" : "common.save")}</Btn>
    </>
  );
  return (
    <Page className="su" title={t("setup.packages.title")} sub={t("setup.pack.sub")} onBack={() => goStaff("setup", "overview")} actions={<Btn icon="plus" disabled={inUse.length === 0} onClick={() => setOpen("new")}>{t("setup.pack.new")}</Btn>} act={act}>
      <Wrong saving={saving} onRetry={save} />
      {inUse.length === 0 ? <Card><Empty act={<Btn icon="list-checks" onClick={() => goStaff("kinds")}>{t("nav.kinds")}</Btn>}>{t("setup.pack.noKind")}</Empty></Card> : null}
      {all.length > 0 && without === all.length ? <Say tone="info" icon="tag" title={t("setup.pack.noPrices")}>{t("setup.pack.noPricesSub")}</Say> : null}
      {many ? (
        <div className="row wrap su-find">
          <input type="search" aria-label={t("setup.pack.find")} placeholder={t("setup.pack.find")} value={find} onChange={(e) => setFind(e.target.value)} />
          <Pick size="plain" on={only === null} onPick={() => setOnly(null)}>{t("setup.pack.all")} {all.length}</Pick>
          {inUse.map((k) => <Pick key={k.id} size="plain" on={only === k.id} onPick={() => setOnly(only === k.id ? null : k.id)}>{wordsIn(k.row["name"], locale)} {k.packages.filter((p) => yes(p["active"])).length}</Pick>)}
          <span className="mut su-shown" role="status">{t("setup.pack.shown", { a: hits.length, b: all.length })}</span>
        </div>
      ) : null}
      {inUse.map((k) => {
        const mine = k.packages.filter((p) => yes(p["active"]));
        const list = mine.filter(shown);
        if (list.length === 0 && (wanted !== "" || only !== null)) return null;
        return <Card key={k.id} title={wordsIn(k.row["name"], locale)} right={<span className="m">{mine.length}</span>}>{list.length === 0 ? <Empty>{t("setup.pack.none")}</Empty> : table(list)}</Card>;
      })}
      {many && hits.length === 0 ? <Card><Empty>{t("setup.pack.notFound")}</Empty></Card> : null}
      {off.length === 0 ? null : (
        <Card title={t("setup.pack.off")} sub={t("setup.pack.offSub")}>
          <ul className="su-list">
            {off.map((p) => (
              <li key={String(p["id"])}>
                <span className="grow mut">{name(p)}</span>
                <Btn kind="quiet" icon="undo-2" disabled={saving.busy} aria-label={t("setup.pack.onOf", { n: name(p) })} onClick={() => void saving.run(async () => { await port.update("packages", String(p["id"]), { active: true }); changed(); })}>{t("setup.pack.on")}</Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {open === null ? null : <PackageSheet port={port} row={open === "new" ? null : open} kinds={inUse} parts={open === "new" ? [] : (parts.get(String(open["id"])) ?? [])} withTax={withTax} onClose={() => setOpen(null)} onSaved={(id) => setSaid(({ [id]: _, ...left }) => left)} />}
    </Page>
  );
}

export default function Packages({ port, rest }: ScreenProps) {
  const { t } = useI18n();
  const read = useShop(async () => {
    const [kinds, parts, shop] = await Promise.all([readKinds(port), readParts(port), readSettings(port)]);
    return { kinds, parts, shop };
  });
  if (read.status !== "ready") return <Page className="su" title={t("setup.packages.title")} sub={t("setup.pack.sub")} onBack={() => goStaff("setup", "overview")}>{read.status === "loading" ? <Loading /> : <NotRead error={read.error} onRetry={read.reload} />}</Page>;
  return <List port={port} rest={rest} {...read.value} />;
}
