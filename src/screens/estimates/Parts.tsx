/**
 * The parts of a job: which are here, which must come, and which are in. The stock says so of its own items; of any other
 * part, and in a shop without a stock, somebody says it with one press. A part nobody approved is never just put on the job: the customer is asked, or it is within what they agreed to.
 */
import { useRef, useState, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Failed, useEvery, useLast, useSaving } from "../../components/saving.tsx";
import { Money, StateChip, type JobState } from "../../components/job.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { StockPick } from "../../components/StockPick.tsx";
import { Btn, Card, classes, Empty, Icon, Pick, Pieces, Say, TextField, type IconName, type Tone } from "../../components/ui.tsx";
import { dueOf, num, shortName, str, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { newKey, refusalOf, type StaffPort } from "../../staff/port.ts";
import { addNote, addPart, askFor, limitWith, moneyOf, Moved, notNeeded, oldPart, partComes, placeOf, readParts, setHere, todayAt, type PartsRead, type Place } from "../../staff/ports/estimates.ts";
import { askAgain, askedSoon, byStock, fitPart, stockOn } from "../../staff/ports/stock.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { amountIn, itemOf, JobTitle, LaterSheet, reaches } from "./shared.tsx";

export default function Parts({ port, rest }: ScreenProps) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const version = useStaff((s) => s.version);
  const read = useAsync(() => readParts(port, rest), [port, rest, version]);
  const last = useLast(read.status === "ready" ? read.value : null);
  // Work from an answer reaches this list a little later, and so does what the stock says.
  useEvery(last !== null && (last.coming.length > 0 || last.parts.some((p) => askedSoon(port, p))) ? 5_000 : 60_000, read.reload);
  const [adding, setAdding] = useState(false);
  const [later, setLater] = useState<Row | null>(null);
  const toJob = () => goStaff("job", rest);
  if (last === null) {
    return (
      <Page title={t("estimates.parts.title")} onBack={toJob}>
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "ready" ? <Empty>{t("estimates.noJob")}</Empty> : <Loading />}
      </Page>
    );
  }
  const { job } = last;
  const over = yes(job["ended"]) || job["state"] === "ready";
  const today = todayAt(port);
  const promised = str(job["promised_at"]);
  const lateOne = last.parts.find((p) => {
    const at = placeOf(p, today, stockOn(port));
    return at.at === "expected" && (at.late > 0 || (promised !== null && at.day > f.dayOf(promised)));
  });
  const facts = [itemOf(job), shortName(str(job["customer_short"]) ?? "")];
  return (
    <Page
      className={classes("es-page es-partspage", adding && "adding")}
      title={<JobTitle job={job}><span className="es-wide">{t("estimates.parts.ofJob")}</span><span className="es-narrow">{itemOf(job)}</span></JobTitle>}
      sub={<span className="es-wide"><Pieces rows={facts} />{promised === null ? null : <> · {rich("estimates.parts.promised", { day: <span className="d">{f.day(promised)}</span> })}</>} <StateChip state={job["state"] as JobState} /></span>}
      onBack={adding ? () => setAdding(false) : () => goStaff("job", String(job["id"]))}
      act={over ? undefined : (
        <>
          {lateOne === undefined ? null : last.tells ? <Btn kind="main" size="big" icon="message-square" onClick={() => setLater(lateOne)}>{t("estimates.waiting.tell")}</Btn> : <TellCounter port={port} job={job} part={lateOne} />}
          {adding ? <Btn size="big" className="es-narrow" onClick={() => setAdding(false)}>{t("estimates.parts.toList")}</Btn> : <Btn size="big" icon="plus" className="es-narrow" onClick={() => setAdding(true)}>{t("estimates.parts.add")}</Btn>}
        </>
      )}
    >
      {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null}
      <div className="es-cols parts">
        <Card title={t("estimates.parts.title")} className="es-list">
          {last.parts.length + last.coming.length === 0 ? <p>{t("estimates.parts.none")}</p> : (
            <ul className="es-parts">
              {last.parts.map((p) => <One key={String(p["id"])} port={port} part={p} promised={promised} today={today} over={over} />)}
              {last.coming.map((l) => <li key={`l${String(l["id"])}`}><Name title={l["title"]} qty={l["quantity"]} /><Where icon="hourglass">{t("estimates.parts.coming")}</Where></li>)}
            </ul>
          )}
        </Card>
        {over ? null : <Add port={port} read={last} onDone={() => setAdding(false)} />}
      </div>
      {later !== null ? <LaterSheet port={port} job={job} person={last.person} reach={reaches(job, last.person, last.shop["day_moved_on"])} due={dueOf(later)} onClose={() => setLater(null)} /> : null}
    </Page>
  );
}

const Where = ({ icon, tone, children }: { icon: IconName; tone?: Tone; children: ReactNode }) => <span className={classes("es-said", tone)}><Icon name={icon} size={19} /><span>{children}</span></span>;
function Name({ title, qty }: { title: unknown; qty: unknown }) {
  const { t } = useI18n();
  const n = num(qty) ?? 1;
  return <div className="row name"><b className="grow">{str(title)}</b><span className="mut">{t("estimates.pieces", { n })}</span></div>;
}
function PlaceWords({ place }: { place: Place }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  switch (place.at) {
    case "looking": return <Where icon="search">{t("estimates.place.looking")}</Where>;
    case "held": return <Where icon="package-check" tone="pos">{t("estimates.place.held")}</Where>;
    case "waiting": return <Where icon="hourglass" tone="warn">{t("estimates.place.waiting")}</Where>;
    case "some": return <Where icon="package" tone="warn">{t("estimates.place.some", { a: place.got, b: place.of })}</Where>;
    case "released": return <Where icon="circle-alert" tone="danger">{t("estimates.place.released")}</Where>;
    case "fitted": return <Where icon="check" tone="pos">{t("estimates.place.fitted")}</Where>;
    case "back": return <Where icon="undo-2">{t("estimates.place.back")}</Where>;
    case "expected": return place.late > 0 ? <Where icon="clock-alert" tone="danger">{rich("estimates.place.late", { day: <span className="d">{f.day(place.day)}</span>, n: place.late })}</Where> : <Where icon="hourglass" tone="info">{rich("estimates.place.expected", { day: <span className="d">{f.day(place.day)}</span> })}</Where>;
    default: return null;
  }
}

function One({ port, part, promised, today, over }: { port: StaffPort; part: Row; promised: string | null; today: string; over: boolean }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const id = String(part["id"]);
  const [stock, soon] = [byStock(port, part), askedSoon(port, part)];
  const place: Place = soon ? { at: "looking" } : placeOf(part, today, stock);
  // Theirs to say: not an item of the stock, or the stock could not be asked.
  const typed = !stock && !soon && ["typed", "wanted"].includes(String(part["state"]));
  const here = yes(part["here"]);
  // Approved a moment ago: nobody has said yet whether it is here.
  const unseen = typed && (part["here"] ?? null) === null;
  const run = (work: () => Promise<unknown>) =>
    void saving.run(async () => {
      try {
        await work();
      } finally {
        // Refused or not, the list shows what stands.
        changed();
      }
    });
  const open = !["fitted", "back"].includes(place.at);
  return (
    <li>
      <Name title={part["title"]} qty={part["qty"]} />
      {typed && open && !over ? (
        <div className="es-pair" role="group" aria-label={str(part["title"]) ?? ""}>
          <Pick on={here} onPick={() => { if (!here) run(() => setHere(port, id, true)); }}>{t("estimates.parts.here")}</Pick>
          <Pick on={!here && !unseen} onPick={() => { if (here || unseen) run(() => setHere(port, id, false)); }}>{t("estimates.parts.order")}</Pick>
        </div>
      ) : null}
      {typed && !here && !unseen && open && !over ? <Comes port={port} part={part} onDone={changed} /> : null}
      {unseen && open ? <Where icon="circle-help" tone="warn">{t("workshop.partUnseen")}</Where> : <PlaceWords place={place} />}
      {place.at === "fitted" && str(part["fitted_at"]) !== null ? <span className="mut sm">{rich("estimates.parts.fittedAt", { day: <span className="d">{f.day(String(part["fitted_at"]))}</span>, time: f.time(String(part["fitted_at"])) })}</span> : null}
      {typed && !here && open && over && str(part["supplier"]) !== null ? <span className="mut sm">{str(part["supplier"])}</span> : null}
      {place.at === "expected" && promised !== null && place.day > f.dayOf(promised) ? <span className="mut">{rich("estimates.parts.wasPromised", { day: <span className="d">{f.day(promised)}</span> })}</span> : null}
      {open && !over ? (
        <div className="es-pair">
          {stock && ["waiting", "expected", "released"].includes(place.at) ? <Btn size="glove" icon="package-check" disabled={saving.busy} onClick={() => run(() => setHere(port, id, true))}>{t("estimates.parts.here")}</Btn> : null}
          {place.at === "released" ? <Btn size="glove" icon="refresh-cw" disabled={saving.busy} onClick={() => run(() => askAgain(port, id))}>{t("estimates.stock.again")}</Btn> : null}
          {unseen || ["here", "held", "some"].includes(place.at) || (place.at === "looking" && !soon) ? <Btn size="glove" icon="check" busy={saving.busy} onClick={() => run(() => fitPart(port, id))}>{t("estimates.parts.fitted")}</Btn> : null}
          <Btn size="glove" icon="undo-2" disabled={saving.busy} onClick={() => run(async () => {
            await notNeeded(port, id);
            tell(t("estimates.parts.offJob"));
          })}>{t("estimates.parts.notNeeded")}</Btn>
        </div>
      ) : null}
      {place.at === "fitted" && (!over || str(part["old_part"]) !== null) ? (
        <fieldset>
          <legend className="lbl">{t("estimates.parts.old")}</legend>
          <div className="es-pair">
            {(["give_back", "dispose"] as const).map((v) => <Pick key={v} on={part["old_part"] === v} onPick={() => { if (part["old_part"] !== v && !over) run(() => oldPart(port, id, v)); }}>{t(`estimates.parts.old.${v}`)}</Pick>)}
          </div>
        </fieldset>
      ) : null}
      <Failed saving={saving} />
    </li>
  );
}
/** Where a part that must be ordered comes from, and when: saved as each field is left. */
function Comes({ port, part, onDone }: { port: StaffPort; part: Row; onDone: () => void }) {
  const { t } = useI18n();
  const saving = useSaving();
  const was = { supplier: str(part["supplier"]) ?? "", day: str(part["expected_on"])?.slice(0, 10) ?? "" };
  const [supplier, setSupplier] = useState(was.supplier);
  const [day, setDay] = useState(was.day);
  const save = () => {
    if (supplier.trim() === was.supplier && day === was.day) return;
    void saving.run(async () => {
      await partComes(port, String(part["id"]), { supplier: supplier.trim() || null, expected_on: day || null });
      onDone();
    });
  };
  return (
    <>
      <div className="es-pair">
        <TextField label={t("estimates.parts.supplier")} value={supplier} maxLength={160} onChange={(e) => setSupplier(e.target.value)} onBlur={save} />
        <TextField label={t("estimates.waiting.expected")} type="date" value={day} onChange={(e) => setDay(e.target.value)} onBlur={save} />
      </div>
      <Failed saving={saving} onRetry={save} />
    </>
  );
}

function TellCounter({ port, job, part }: { port: StaffPort; job: Row; part: Row }) {
  const { t } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const [told, setTold] = useState(false);
  const due = dueOf(part);
  const say = () =>
    void saving.run(async () => {
      await addNote(port, job["id"], t("estimates.parts.lateNote", { part: String(part["title"]), day: due === null ? "–" : f.day(due) }));
      setTold(true);
      tell(t("estimates.parts.counterTold"));
      changed();
    });
  return (
    <>
      <Failed saving={saving} />
      <Btn kind="main" size="big" icon={told ? "check" : "message-square"} busy={saving.busy} disabled={told} onClick={say}>{t("estimates.parts.tellCounter")}</Btn>
    </>
  );
}

function Add({ port, read, onDone }: { port: StaffPort; read: PartsRead; onDone: () => void }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const [title, setTitle] = useState("");
  const [itemId, setItemId] = useState<string | null>(null);
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("");
  const [tried, setTried] = useState(false);
  const key = useRef(newKey());
  const { job } = read;
  const named = title.trim() !== "";
  const count = amountIn(qty) ?? 0;
  const each = amountIn(price);
  const withTax = yes(read.shop["prices_with_tax"] ?? true);
  const gross = each === null ? null : moneyOf({ quantity: count, price: each, tax_rate: read.shop["tax_rate"] }, withTax).total;
  const room = read.prices ? limitWith(job, gross ?? 0) : null;
  const clear = () => {
    setTitle("");
    setItemId(null);
    setQty("1");
    setPrice("");
    setTried(false);
    key.current = newKey();
    changed();
    onDone();
  };
  const run = (work: () => Promise<string>) => {
    setTried(true);
    if (!named || count <= 0) return;
    void saving.run(async () => {
      try {
        const words = await work();
        tell(words);
        clear();
      } catch (error) {
        if (refusalOf(error) !== null || error instanceof Error && error.message === "limit") changed();
        throw error;
      }
    });
  };
  const what = { title: title.trim(), quantity: count };
  const ask = () => run(async () => {
    await askFor(port, job, { ...what, ...(itemId === null ? {} : { inventory_item_id: Number(itemId) }), ...(read.prices ? { price: each } : {}) }, key.current);
    return t("estimates.parts.onDraft");
  });
  const put = (way: "within_limit" | "warranty") => run(async () => {
    await addPart(port, read, { title: what.title, qty: count, price: each ?? 0, way, itemId });
    return t("estimates.parts.added");
  });
  const needsPrice = each === null;
  const over = (room !== null && each !== null && !room.fits) || (saving.error instanceof Moved && saving.error.why === "limit");
  return (
    <Card title={t("estimates.parts.add")} className="es-add">
      <div className="col">
        <TextField label={t("estimates.parts.which")} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} error={tried && !named ? t("estimates.parts.whichMissing") : undefined} />
        <StockPick port={port} text={title} itemId={itemId} onPick={(item) => { setItemId(item?.id ?? null); if (item !== null) setTitle(item.name); }} />
        <div className="es-pair">
          <TextField label={t("estimates.quantity")} inputMode="decimal" mono value={qty} onChange={(e) => setQty(e.target.value)} error={tried && count <= 0 ? t("refused.value") : undefined} />
          <TextField label={t(withTax ? "estimates.priceWith" : "estimates.priceWithout")} inputMode="decimal" mono value={price} onChange={(e) => setPrice(e.target.value)} error={price.trim() !== "" && each === null ? t("refused.value") : undefined} />
        </div>
        <p className="es-strong">{t("estimates.parts.whoApproves")}</p>
        <div className="col stack es-ways">
          <Btn size="big" icon="send" disabled={saving.busy} onClick={ask}>{t("estimates.parts.ask")}</Btn>
          {read.prices && room === null ? null : (
            <Btn size="big" icon="check" disabled={saving.busy || needsPrice || (room !== null && !room.fits)} onClick={() => put("within_limit")}>
              {room === null || each === null ? t("estimates.parts.limit") : rich("estimates.parts.limitOf", { a: f.money(room.used), b: f.money(room.all) })}
            </Btn>
          )}
          <Btn size="big" icon="shield-check" disabled={saving.busy} onClick={() => put("warranty")}>{t("estimates.parts.warranty")}</Btn>
        </div>
        {over ? <Say tone="warn" icon="circle-alert">{t("estimates.parts.overLimit")}</Say> : null}
        <p className="mut sm">{!read.prices ? t("estimates.parts.limitChecked") : room === null ? t("estimates.parts.noLimit") : needsPrice ? rich("estimates.parts.limitNeeds", { sum: <Money of={room.all - (num(job["limit_total"]) ?? 0)} /> }) : t("estimates.parts.limitSub")}</p>
        {over ? null : <Failed saving={saving} />}
      </div>
    </Card>
  );
}
