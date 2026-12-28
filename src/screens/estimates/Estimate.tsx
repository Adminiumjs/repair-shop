/**
 * The estimate editor. A draft is written here and sent; what was sent is only read. When the customer answers while somebody
 * still writes, nothing is sent over that answer: the page says so and goes on with what is new.
 */
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent, type ReactNode } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Failed, useEvery, useLast, useSaving } from "../../components/saving.tsx";
import { Money, Tag, UrgencyChip } from "../../components/job.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { StockPick } from "../../components/StockPick.tsx";
import { CopyPageLink } from "../../components/PageLink.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Chip, Choose, classes, Empty, Icon, IconBtn, Mono, Say, SelectField, TextArea, TextField, Tick, type IconName } from "../../components/ui.tsx";
import { idOf, num, str, yes, type Row } from "../../data/rows.ts";
import { LEAST_WARRANTY } from "../../data/warranty.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { newKey, refusalOf, type StaffPort } from "../../staff/port.ts";
import {
  addNote, agreedAlready, agreedBefore, answeredMeanwhile, besideOf, copyDraft, draftOf, keepNewLines, linesOf, maySend, moneyOf, Moved, newLastDay, photosIn, reachOf, readEstimates, replacedBy, seesMoney, sendEstimate, standOf, sumOf, sumTyped, todayAt, veiled,
  type EstimateRead, type Package, type Stand,
} from "../../staff/ports/estimates.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { sameLines, useEditor, type Editor, type Line } from "./draft.ts";
import { firstOf, inside, itemOf, nameOf, Over, PART_STATES, partWord, Picture, Since, Told, TYPE_ICON, Whose } from "./shared.tsx";
import { Preview } from "./Preview.tsx";

/** From here on the lines are set tight, and their words are opened one at a time. */
const MANY = 8;
const TAB: Record<Stand, IconName> = { draft: "pencil", sent: "send", approved: "check", declined: "circle-x", superseded: "refresh-cw", taken_back: "undo-2", expired: "calendar-x" };

export default function Estimate({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useAsync(() => readEstimates(port, rest, locale), [port, rest, version, locale]);
  useEvery(15_000, read.reload);
  const last = useLast(read.status === "ready" ? read.value : null);
  const [open, setOpen] = useState<string | null>(null);
  const [justSent, setJustSent] = useState<string | null>(null);
  if (last === null) {
    return (
      <Page title={t("estimates.estimate.title")} onBack={() => goStaff("job", rest)}>
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "ready" ? <Empty>{t("estimates.noJob")}</Empty> : <Loading />}
      </Page>
    );
  }
  const draft = draftOf(last);
  const newest = last.estimates[last.estimates.length - 1] ?? null;
  // "new": a version nobody has written a line of yet.
  const at = open ?? (draft !== null ? "new" : newest === null ? "new" : String(newest["id"]));
  const shown = at === "new" ? draft : (last.estimates.find((e) => String(e["id"]) === at) ?? null);
  const writing = at === "new" || shown?.["state"] === "draft";
  const tabs = [...last.estimates.filter((e) => e["state"] !== "draft"), ...(draft !== null || writing ? [draft] : [])];
  const over = yes(last.job["ended"]);
  const props = { port, read: last, trouble: read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null };
  const bar = (
    <Tabs read={last} now={port.now()} list={tabs} on={writing ? "new" : at} onOpen={setOpen} />
  );
  if (over && writing) {
    return (
      <Head port={port} read={last} tabs={bar} act={undefined}>
        <Card><Empty act={<Btn size="big" icon="arrow-right" onClick={() => goStaff("job", String(last.job["id"]))}>{t("estimates.toJob")}</Btn>}>{t("estimates.jobOver")}</Empty></Card>
      </Head>
    );
  }
  return writing ? <Write key="write" {...props} draft={draft} tabs={bar} onSent={(id) => { setJustSent(id); setOpen(id); }} /> : <Out key={at} {...props} estimate={shown!} justSent={justSent === at} tabs={bar} hasDraft={draft !== null || over} onNew={() => setOpen("new")} />;
}

function Tabs({ read, now, list, on, onOpen }: { read: EstimateRead; now: number; list: (Row | null)[]; on: string; onOpen: (id: string) => void }) {
  const { t, rich } = useI18n();
  if (list.length === 0) return null;
  const next = Math.max(0, ...read.estimates.map((e) => num(e["version"]) ?? 0)) + 1;
  return (
    <span className="es-tabs" role="group" aria-label={t("estimates.versions")}>
      {list.map((e) => {
        const stand: Stand = e === null ? "draft" : standOf(read, e);
        const key = stand === "draft" ? "new" : String(e!["id"]);
        const at = e === null ? null : str(stand === "approved" || stand === "declined" ? (read.answers.get(String(e["id"]))?.["said_at"] ?? e["answered_at"]) : e["sent_at"]);
        return (
          <Btn key={key} icon={TAB[stand]} aria-pressed={key === on} className={classes(key === on && "on")} onClick={() => onOpen(key)}>
            <b>{num(e?.["version"]) ?? next}</b>{" "}
            {at !== null && (stand === "sent" || stand === "approved" || stand === "declined") ? rich(`estimates.tab.${stand}`, { at: <Since at={at} now={now} /> }) : t(`estimates.stand.${stand}`)}
          </Btn>
        );
      })}
    </span>
  );
}
function Head({ port, read, tabs, act, className, children }: { port: StaffPort; read: EstimateRead; tabs: ReactNode; act: ReactNode; className?: string; children: ReactNode }) {
  const { t, locale } = useI18n();
  const { job } = read;
  return (
    <Page
      className={classes("es-page", className)}
      title={<span className="es-title"><Tag no={str(job["number"]) ?? ""} big /><span>{t("estimates.estimate.of", { item: inside(itemOf(job), locale) })}</span></span>}
      sub={<Whose job={job} person={read.person} />}
      actions={tabs}
      onBack={() => goStaff(maySend(port) ? "waiting" : "job", maySend(port) ? undefined : String(job["id"]))}
      act={act}
    >
      {children}
    </Page>
  );
}

// ── a version that went out ──────────────────────────────────────────────────
function Out({ port, read, trouble, estimate, justSent, tabs, hasDraft, onNew }: { port: StaffPort; read: EstimateRead; trouble: ReactNode; estimate: Row; justSent: boolean; tabs: ReactNode; hasDraft: boolean; onNew: () => void }) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const key = useRef(newKey());
  const lines = linesOf(read, estimate);
  const money = seesMoney(lines[0]) || "total" in estimate;
  const sum = money ? sumOf(lines) : null;
  const stand = standOf(read, estimate);
  const id = String(read.job["id"]);
  const sends = maySend(port);
  const mail = read.mails.get(String(estimate["id"]));
  const reach = reachOf(read);
  const isNewest = read.estimates[read.estimates.length - 1] === estimate;
  const until = str(estimate["valid_until"])?.slice(0, 10) ?? null;
  const kind = (["rough", "fixed", "list", "eu_form"] as const).find((k) => k === estimate["price_type"]) ?? "rough";
  const copy = () =>
    void saving.run(async () => {
      await copyDraft(port, read, estimate, key.current);
      changed();
      onNew();
    });
  const copies = stand === "sent" || stand === "expired" || stand === "taken_back" || stand === "declined";
  return (
    <Head
      port={port}
      read={read}
      tabs={tabs}
      act={
        <>
          <span className="grow es-foot">
            {sum === null ? null : <><span className="big">{f.money(sum.total)}</span> <span className="mut">{rich("estimates.vatIn", { sum: <Money of={sum.tax} /> })}</span></>}
          </span>
          {money ? <Btn size="big" icon="printer" onClick={() => window.print?.()}>{t("estimates.given.print")}</Btn> : null}
          {isNewest && !hasDraft && sends ? copies ? <Btn size="big" icon="copy" busy={saving.busy} onClick={copy}>{t("estimates.newVersion")}</Btn> : <Btn size="big" icon="plus" onClick={onNew}>{t("estimates.moreWork")}</Btn> : null}
          {sends && stand === "sent" ? <Btn kind="main" size="big" icon="phone-call" onClick={() => goStaff("answer", id)}>{t("estimates.takeAnswer")}</Btn> : null}
          {sends && (stand === "approved" || stand === "declined") ? <Btn kind="main" size="big" icon="arrow-right" onClick={() => goStaff("answer", id)}>{t("estimates.answer.see")}</Btn> : null}
        </>
      }
    >
      {trouble}
      {stand === "sent" && sends ? (
        mail !== undefined && ["failed", "skipped"].includes(String(mail["state"])) ? (
          <Say tone="danger" icon="mail-x" title={t("estimates.mailFailed")}>{t("estimates.mailFailedSub")}</Say>
        ) : "mail" in reach ? justSent ? <Told now><Say tone="pos" icon="check">{t("estimates.sentTo", { mail: veiled(reach.mail) })}</Say></Told> : null : <Say tone="warn" icon="phone" title={t("estimates.noMailGoes")}>{t(`estimates.noMail.${reach.none}`)}</Say>
      ) : stand === "superseded" ? <Say tone="n" icon="refresh-cw">{t("estimates.wasReplaced")}</Say> : stand === "expired" ? <Say tone="warn" icon="calendar-x" title={until === null ? t("estimates.answer.ranOut") : rich("estimates.ranOutOn", { day: <span className="d">{f.day(until)}</span> })}>{t("estimates.answer.ranOutSub")}</Say> : null}
      <Failed saving={saving} />
      <div className="es-cols editor">
        <Card title={t("estimates.lines")} sub={<>{t(`estimates.kind.${kind}`)}{until === null ? "" : <> · {rich("estimates.validUntil", { day: <span className="d">{f.day(until)}</span> })}</>}</>}>
          <ul className="es-lines">
            {lines.map((l) => {
              const said = read.said.get(String(l["id"]));
              return (
                <li key={String(l["id"])} className="es-say">
                  <span className="what"><span className="row wrap"><b>{str(l["title"])}</b>{str(l["urgency"]) !== null ? <UrgencyChip urgency={l["urgency"] as "safety"} /> : null}{(num(l["quantity"]) ?? 1) === 1 ? null : <span className="mut">{t("estimates.times", { n: num(l["quantity"]) ?? 1 })}</span>}</span>{str(l["note"]) !== null ? <span className="mut">{str(l["note"])}</span> : null}</span>
                  {!money || l["type"] === "note" ? null : <span className="sum_"><Money of={l["gross"]} /></span>}
                  {said === undefined ? null : <span className="es-yes"><Chip tone={said ? "pos" : "n"} icon={said ? "check" : "x"}>{t(said ? "common.yes" : "common.no")}</Chip></span>}
                </li>
              );
            })}
          </ul>
          <p className="mut sm es-after">{t("estimates.stays")}</p>
          {stand === "sent" ? <CopyPageLink port={port} dropOff={str(read.job["drop_off_id"])} /> : null}
        </Card>
        <Seen><Preview port={port} read={read} estimate={estimate} lines={lines} sum={sum} grossOf={(l) => num(l["gross"]) ?? 0} /></Seen>
      </div>
      {money ? <div className="es-print" aria-hidden="true"><Preview paper port={port} read={read} estimate={estimate} lines={lines} sum={sum} grossOf={(l) => num(l["gross"]) ?? 0} /></div> : null}
    </Head>
  );
}
/** Beside the lines, or behind a press where there is no room for both. */
function Seen({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <section className={classes("es-seen", open && "open")}>
      <h2 className="es-wide">{t("estimates.preview.title")}</h2>
      <Btn className="es-narrow" icon={open ? "eye-off" : "eye"} aria-expanded={open} onClick={() => setOpen(!open)}>{t("estimates.preview.title")}</Btn>
      {children}
    </section>
  );
}

// ── a draft ──────────────────────────────────────────────────────────────────
function Write({ port, read, trouble, draft, tabs, onSent }: { port: StaffPort; read: EstimateRead; trouble: ReactNode; draft: Row | null; tabs: ReactNode; onSent: (id: string) => void }) {
  const { t, rich, locale, list } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const editor = useEditor(port, read, draft, locale);
  const [tried, setTried] = useState(false);
  const [packages, setPackages] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const { job, shop } = read;
  const id = String(job["id"]);
  const sends = maySend(port);
  const money = sends || "work_total" in job;
  const estimate: Row = { ...(draft ?? {}), ...editor.chosen };
  const withTax = yes(draft?.["with_tax"] ?? shop["prices_with_tax"] ?? true);
  const lines = editor.lines.map(editor.as);
  const taxed = (l: Row) => ({ quantity: l["quantity"], price: l["price"], tax_rate: l["tax_rate"] ?? shop["tax_rate"] });
  const priced = lines.filter((l) => l["type"] !== "note");
  const sum = money ? sumTyped(priced.map(taxed), withTax) : null;
  const unpriced = editor.lines.filter((l, i) => lines[i]!["type"] !== "note" && num(lines[i]!["price"]) === null && l !== undefined);
  const nameless = editor.lines.filter((_, i) => str(lines[i]!["title"]) === null);
  const wrong = editor.lines.some((l) => editor.bad(l, "price") || editor.bad(l, "quantity"));
  const before = agreedBefore(read);
  const replaced = replacedBy(read, draft);
  const beside = besideOf(read, draft);
  const late = answeredMeanwhile(read, draft);
  const doubled = draft === null || late !== null ? [] : agreedAlready(read, draft);
  const old = saving.error instanceof Moved && saving.error.why === "old";
  const kind = (["rough", "fixed", "list", "eu_form"] as const).find((k) => k === (estimate["price_type"] ?? job["price_type"] ?? shop["price_type_default"])) ?? "rough";
  const eu = kind === "eu_form";
  const offersEu = yes(shop["eu_form_on"]) || eu;
  const free = money && priced.length > 0 && unpriced.length === 0 && sum!.total === 0;
  const maxPrice = num(estimate["max_price"]);
  const reach = reachOf(read);
  const empty = editor.lines.length === 0;
  const lacks = priced.length === 0 ? "lines" : nameless.length > 0 ? "title" : wrong ? (editor.lines.some((l) => /^\s*[-−–]/.test(editor.text(l, "price"))) ? "minus" : "number") : unpriced.length > 0 ? "price" : free && !yes(estimate["is_warranty"]) ? "free" : eu && (maxPrice ?? 0) < sum!.total ? "max" : null;
  const tight = editor.lines.length >= MANY;

  const setKind = (price_type: string) => {
    // While nothing went out yet, the job is priced the way its first estimate is.
    const alone = sends && read.estimates.every((e) => e["state"] === "draft") && before === 0;
    if (price_type !== kind) editor.with_({ price_type, ...(price_type === "eu_form" && maxPrice === null ? { max_price: sum?.total ?? 0 } : {}) }, alone ? { price_type } : undefined);
  };
  const send = () => {
    setTried(true);
    if (lacks !== null || late !== null) {
      const first = lacks === "price" ? unpriced[0] : lacks === "title" ? nameless[0] : undefined;
      if (first !== undefined) document.getElementById(`${lacks === "price" ? "p" : "t"}-${first.key}`)?.focus();
      return;
    }
    void saving.run(async () => {
      await editor.flush();
      const fresh = await readEstimates(port, id, locale);
      const mine = fresh?.estimates.find((e) => String(e["id"]) === editor.estimateId);
      if (fresh == null || mine === undefined) throw new Moved("changed");
      if (mine["state"] === "draft") {
        sameLines(editor.lines.map(editor.as), linesOf(fresh, mine));
        const was = replaced === null ? undefined : fresh.estimates.find((e) => e["id"] === replaced["id"]);
        if (was?.["state"] === "answered") throw new Moved("answered");
        if (String(replacedBy(fresh, mine)?.["id"] ?? "") !== String(replaced?.["id"] ?? "")) throw new Moved("changed");
      }
      try {
        await sendEstimate(port, { read: fresh, draft: mine });
      } catch (error) {
        if (error instanceof Moved || refusalOf(error) !== null) changed();
        throw error;
      }
      onSent(String(mine["id"]));
      changed();
    }).then((done) => { if (!done) changed(); });
  };
  const toCounter = () =>
    void saving.run(async () => {
      await editor.flush();
      await addNote(port, job["id"], t("estimates.findings.noteDone", { n: editor.lines.length }));
      tell(t("estimates.findings.given"));
      changed();
      goStaff("job", id);
    });
  const goOn = (work: () => Promise<unknown>) =>
    void saving.run(async () => {
      await work();
      changed();
    });
  const fromPackage = (p: Package) => {
    setPackages(false);
    editor.put({ type: "work", title: p.said, minutes: p.minutes, warranty_months: p.months, ...(money && p.price !== null ? { price: p.price, package_id: p.id } : money ? {} : { package_id: p.id }) });
  };
  const add = (type: "work" | "part" | "note") => setFocus(editor.add({ type, title: "" }));
  const packs = read.packages.filter((p) => !p.quick);

  const why = saving.error instanceof Moved ? saving.error.why : null;
  const banner = late !== null ? (
    <Say tone="danger" icon="circle-x" title={t("estimates.late")} act={<span className="es-acts"><Btn onClick={() => goStaff("answer", id)}>{t("estimates.answer.see")}</Btn><Btn busy={saving.busy} onClick={() => goOn(() => keepNewLines(port, read, draft!))}>{t("estimates.keepNew")}</Btn></span>}>
      {rich("estimates.lateSub", { who: <bdi>{firstOf(nameOf(job, read.person))}</bdi>, n: num(late["version"]) ?? 1 })}
    </Say>
  ) : old ? (
    <Say tone="warn" icon="calendar-x" title={t("estimates.tooOld")} act={<Btn busy={saving.busy} onClick={() => goOn(() => port.update("estimates", String(draft!["id"]), { valid_until: newLastDay(port, draft!) }))}>{rich("estimates.newLastDay", { day: <span className="d">{f.day(newLastDay(port, draft!))}</span> })}</Btn>}>{t("estimates.tooOldSub")}</Say>
  ) : why !== null ? (
    <Say tone="danger" icon="circle-x" title={t("estimates.notSent")}>{t(why === "answered" ? "estimates.notSent.answered" : why === "sent" ? "estimates.notSent.sent" : why === "other" ? "estimates.notSent.other" : "estimates.notSent.changed")}</Say>
  ) : saving.failed && tried ? (
    refusalOf(saving.error) === null ? <Say tone="danger" icon="wifi-off" title={t("estimates.notSent")}>{t("estimates.notSent.kept")}</Say> : <Failed saving={saving} />
  ) : null;
  return (
    <Head
      port={port}
      read={read}
      tabs={tabs}
      act={
        <>
          <span className="grow es-foot" aria-live="polite">
            {tried && lacks !== null ? <span className="err" role="alert"><Icon name="circle-alert" />{lacks === "price" ? t("estimates.lacks.prices", { n: unpriced.length }) : t(`estimates.lacks.${lacks}`)}</span> : null}
            {empty || sum === null ? null : (
              <>
                <span><span className="big">{f.money(sum.total)}</span> <span className="mut">{rich("estimates.vatIn", { sum: <Money of={sum.tax} /> })}</span></span>
                {sends ? <span className="mut">{"mail" in reach ? rich("estimates.toMail", { mail: <Mono>{veiled(reach.mail)}</Mono> }) : t(`estimates.noMail.${reach.none}`)}</span> : null}
              </>
            )}
          </span>
          {sends ? <Btn kind="main" size="big" icon="send" className="es-act" busy={saving.busy} disabled={empty || late !== null} onClick={send}>{t(saving.failed && tried && why === null ? "estimates.sendAgain" : "estimates.send")}</Btn> : <Btn kind="main" size="big" icon="send" className="es-act" busy={saving.busy} disabled={empty} onClick={toCounter}>{t("estimates.findings.give")}</Btn>}
        </>
      }
    >
      {trouble}
      {banner}
      {late === null && replaced !== null && sends ? <Over title={t("estimates.replaces", { a: num(draft?.["version"]) ?? (num(replaced["version"]) ?? 1) + 1, b: num(replaced["version"]) ?? 1 })}>{rich("estimates.replacesSub", { at: <Since at={String(replaced["sent_at"])} now={port.now()} /> })}{read.online ? ` ${t("estimates.replacesLink", { a: num(draft?.["version"]) ?? 2 })}` : ""}</Over> : null}
      {beside !== null && str(beside["valid_until"]) !== null ? <Say tone="info" icon="file-text" title={rich("estimates.beside", { day: <span className="d">{f.day(str(beside["valid_until"])!)}</span> })}>{t("estimates.besideSub")}</Say> : null}
      {doubled.length > 0 && sends ? <Say tone="warn" icon="circle-alert" title={t("estimates.doubled")} act={<Btn busy={saving.busy} onClick={() => goOn(() => keepNewLines(port, read, draft!))}>{t("estimates.keepNew")}</Btn>}>{list(doubled.map((l) => str(l["title"]) ?? ""))}</Say> : null}
      {editor.failed && !saving.failed ? <Say tone="danger" icon={refusalOf(editor.error) === null ? "wifi-off" : "circle-x"} title={t("estimates.lineLost")} act={<Btn icon="refresh-cw" busy={editor.busy} onClick={editor.again}>{t("common.tryAgain")}</Btn>}>{t("estimates.lineLostSub")}</Say> : null}
      <div className="es-cols editor">
        <Card
          className="es-write"
          title={before > 0 ? t("estimates.newOnly") : t("estimates.lines")}
          sub={before > 0 && money ? rich("estimates.before", { sum: <Money of={before} /> }) : undefined}
          right={!money ? undefined : (
            <div className={classes("es-kind", offersEu && "three")}>
              <Choose list={[{ value: "rough", label: t("estimates.kind.rough") }, { value: "fixed", label: t("estimates.kind.fixed") }, ...(offersEu ? [{ value: "eu_form", label: t("estimates.kind.eu_form") }] : [])]} value={kind} onPick={setKind} />
            </div>
          )}
        >
          {empty ? (
            <div className="col es-empty">
              <p>{t(packs.length > 0 ? "estimates.start" : "estimates.startPlain")}</p>
              {packs.length > 0 ? <div className="es-packs">{packs.slice(0, 3).map((p) => <Btn key={p.id} size="glove" onClick={() => fromPackage(p)}>{p.name}{p.price === null || !money ? null : <span className="price">{f.money(p.price)}</span>}</Btn>)}</div> : null}
            </div>
          ) : (
            <Lines port={port} editor={editor} tight={tight} money={money} withTax={withTax} focus={focus} tried={tried} removes={port.me().can("estimate_lines", "delete") && (sends || draft === null || String(draft["begun_by"] ?? "") === port.me().id)} onDetail={setDetail} />
          )}
          <div className="es-adds">
            <Btn icon="wrench" onClick={() => add("work")}>{t("estimates.type.work")}</Btn>
            <Btn icon="package" onClick={() => add("part")}>{t("estimates.type.part")}</Btn>
            <Btn icon="sticky-note" onClick={() => add("note")}>{t("estimates.type.note")}</Btn>
            {read.packages.length > 0 ? <Btn icon="book-open" onClick={() => setPackages(true)}>{t("estimates.takePackage")}</Btn> : null}
          </div>
          {draft !== null && sends ? <LastDay key={String(draft["valid_until"])} day={str(draft["valid_until"])?.slice(0, 10) ?? ""} from={todayAt(port)} onPick={(valid_until) => editor.with_({ valid_until })} /> : null}
          {free && sends ? <Tick on={yes(estimate["is_warranty"])} onChange={(on) => editor.with_({ is_warranty: on })} label={t("estimates.free")} sub={t("estimates.freeSub")} /> : null}
          {eu ? <Say tone="info" icon="file-text" title={rich("estimates.eu.max", { sum: <Money of={maxPrice ?? sum?.total ?? 0} /> })} act={<Btn disabled={editor.estimateId === null} onClick={() => goStaff("euform", id)}>{t("estimates.eu.open")}</Btn>}>{t("estimates.eu.unchecked")}</Say> : null}
        </Card>
        {empty ? <Card title={t("estimates.preview.title")}><Empty>{t("estimates.preview.none")}</Empty></Card> : (
          <Seen><Preview port={port} read={read} estimate={{ ...estimate, price_type: kind }} lines={lines.filter((l) => str(l["title"]) !== null)} sum={sum} grossOf={(l) => moneyOf(taxed(l), withTax).total} /></Seen>
        )}
      </div>
      {packages ? (
        <Sheet title={t("estimates.takePackage")} onClose={() => setPackages(false)}>
          <ul className="es-packlist">{read.packages.map((p) => <li key={p.id}><Btn size="glove" wide onClick={() => fromPackage(p)}><span className="es-pack"><span>{p.name}</span>{!money ? null : p.price === null ? <span className="mut">{t("estimates.noPrice")}</span> : <Mono>{f.money(p.price)}</Mono>}</span></Btn></li>)}</ul>
        </Sheet>
      ) : null}
      {detail !== null && editor.lines.some((l) => l.key === detail) ? <Detail port={port} editor={editor} line={editor.lines.find((l) => l.key === detail)!} onClose={() => setDetail(null)} /> : null}
    </Head>
  );
}

/** The last day it can be answered: Adminium proposes one, and the shop may name another. */
function LastDay({ day, from, onPick }: { day: string; from: string; onPick: (day: string) => void }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState(day);
  return <TextField className="es-day" label={t("estimates.lastDay")} type="date" min={from} value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={() => { if (typed >= from && typed !== day) onPick(typed); else setTyped(day); }} />;
}

function Lines({ port, editor, tight, money, withTax, focus, tried, removes, onDetail }: { port: StaffPort; editor: Editor; tight: boolean; money: boolean; withTax: boolean; focus: string | null; tried: boolean; removes: boolean; onDetail: (key: string) => void }) {
  const { t } = useI18n();
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<{ key: string; to: number } | null>(null);
  // A line that was just added is typed into at once.
  useEffect(() => {
    if (focus !== null) document.getElementById(`t-${focus}`)?.focus();
  }, [focus]);
  const over = (e: PointerEvent): number => {
    const rows = [...(list.current?.children ?? [])];
    const at = rows.findIndex((row) => e.clientY < row.getBoundingClientRect().bottom);
    return at === -1 ? rows.length - 1 : at;
  };
  const field = (line: Line, column: "title" | "note" | "quantity" | "price") => ({ value: editor.text(line, column), onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => editor.type(line, column, e.target.value), onBlur: () => editor.leave(line), ...(editor.bad(line, column) ? { "aria-invalid": true as const } : {}) });
  return (
    <ul ref={list} className={classes("es-edit", tight && "tight", !money && "plain")}>
      {editor.lines.map((line, i) => {
        const type = String(line.row["type"]);
        const title = editor.text(line, "title");
        const photos = photosIn(line.row["photos"]).length;
        const isNote = type === "note";
        const noPrice = tried && !isNote && editor.text(line, "price").trim() === "";
        const about = title.trim() === "" ? t(`estimates.type.${type as "work"}`) : title;
        return (
          <li key={line.key} className={classes(held?.key === line.key && "held", held !== null && held.to === i && held.key !== line.key && "drop")}>
            <button
              type="button"
              className="grip"
              aria-label={t("estimates.moveLine", { line: about })}
              title={t("estimates.moveHint")}
              onKeyDown={(e) => {
                const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
                if (step === 0) return;
                e.preventDefault();
                editor.move(line.key, i + step);
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setHeld({ key: line.key, to: i });
              }}
              onPointerMove={(e) => held !== null && setHeld({ key: held.key, to: over(e) })}
              onPointerUp={() => {
                if (held !== null) editor.move(held.key, held.to);
                setHeld(null);
              }}
              onPointerCancel={() => setHeld(null)}
            >
              <Icon name="grip-vertical" size={20} />
            </button>
            {tight ? <span className="kind"><Icon name={TYPE_ICON[type] ?? "wrench"} /></span> : <Picture port={port} photos={line.row["photos"]} type={type} label={title} />}
            <div className="fields">
              <div className="first">
                <input id={`t-${line.key}`} className="t" aria-label={t("estimates.titleOf")} placeholder={t(`estimates.type.${type as "work"}`)} maxLength={200} {...field(line, "title")} {...(tried && title.trim() === "" ? { "aria-invalid": true } : {})} />
                {isNote ? null : <input className="qty" aria-label={t("estimates.quantityOf", { line: about })} title={t("estimates.quantity")} inputMode="decimal" {...field(line, "quantity")} />}
                {isNote || !money ? null : <input id={`p-${line.key}`} className="amt" aria-label={t(withTax ? "estimates.priceOf" : "estimates.priceOfNet", { line: about })} title={t(withTax ? "estimates.priceWith" : "estimates.priceWithout")} placeholder="0" inputMode="decimal" {...field(line, "price")} {...(noPrice ? { "aria-invalid": true } : {})} />}
                {tight ? <IconBtn icon="pencil" quiet label={t("estimates.detailsOf", { line: about })} onClick={() => onDetail(line.key)} /> : null}
                {removes || line.id === null ? <IconBtn icon="trash-2" quiet label={t("estimates.removeLine", { line: about })} onClick={() => editor.remove(line)} /> : null}
              </div>
              {tight ? null : (
                <>
                  <div className="about">
                    {str(line.row["urgency"]) !== null ? <UrgencyChip urgency={line.row["urgency"] as "safety"} /> : null}
                    {type === "part" ? <span className="mut sm">{partWord(t, line.row["part_state"])}</span> : null}
                    {photos > 0 ? <span className="mut sm">{t("estimates.photos", { n: photos })}</span> : null}
                    <Btn kind="quiet" icon="pencil" aria-label={t("estimates.detailsOf", { line: about })} onClick={() => onDetail(line.key)}>{t("estimates.details")}</Btn>
                  </div>
                  <textarea rows={2} maxLength={1000} aria-label={t("estimates.noteOf", { line: about })} placeholder={t("estimates.note")} {...field(line, "note")} />
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The rest of a line: how urgent it is, which kind of part, its warranty and its pictures. */
function Detail({ port, editor, line, onClose }: { port: StaffPort; editor: Editor; line: Line; onClose: () => void }) {
  const { t } = useI18n();
  const saving = useSaving();
  const input = useRef<HTMLInputElement>(null);
  const [months, setMonths] = useState(String(num(line.row["warranty_months"]) ?? LEAST_WARRANTY));
  const type = String(line.row["type"]);
  const refs = photosIn(line.row["photos"]);
  // More may be promised than the law gives, never less.
  const few = Number(months) < LEAST_WARRANTY || Number(months) > 120;
  const set = (patch: Row) => void saving.run(() => editor.set(line, patch));
  const upload = (file: File | undefined) => {
    if (file === undefined || line.id === null) return;
    void saving.run(async () => {
      const ref = await port.upload("estimate_lines", "photos", file, file.name, line.id!);
      await editor.set(line, { photos: [...refs, ref] });
    });
  };
  return (
    <Sheet title={editor.text(line, "title").trim() || t(`estimates.type.${type as "work"}`)} onClose={() => { editor.leave(line); onClose(); }}>
      <TextArea label={t("estimates.note")} rows={3} maxLength={1000} value={editor.text(line, "note")} onChange={(e) => editor.type(line, "note", e.target.value)} onBlur={() => editor.leave(line)} />
      {type === "part" ? <StockPick port={port} text={editor.text(line, "title")} itemId={idOf(line.row["inventory_item_id"])} onPick={(item) => set({ inventory_item_id: item === null ? null : Number(item.id) })} /> : null}
      {type === "note" ? null : (
        <>
          <Choose label={t("estimates.urgency")} value={str(line.row["urgency"]) as "safety" | null} onPick={(u) => set({ urgency: line.row["urgency"] === u ? null : u })} list={(["safety", "soon", "notice"] as const).map((u) => ({ value: u, label: t(`job.urgency.${u}`) }))} />
          <div className="es-pair">
            {type === "part" ? <SelectField label={t("estimates.partState")} value={str(line.row["part_state"]) ?? "new"} options={PART_STATES.map((v) => ({ value: v, label: partWord(t, v) }))} onChange={(e) => set({ part_state: e.target.value })} /> : null}
            {type === "check" ? null : (
              <TextField
                label={t("estimates.warranty")} inputMode="numeric" mono value={months} hint={t("estimates.warrantySub", { n: LEAST_WARRANTY })} error={few ? t("estimates.warrantyBad", { n: LEAST_WARRANTY }) : undefined}
                onChange={(e) => setMonths(e.target.value.replace(/\D/g, "").slice(0, 3))} onBlur={() => { if (!few && Number(months) !== num(line.row["warranty_months"])) set({ warranty_months: Number(months) }); }}
              />
            )}
          </div>
        </>
      )}
      <div className="es-photos">
        {refs.map((ref) => <span key={ref}><Picture port={port} photos={[ref]} type={type} label={editor.text(line, "title")} /><IconBtn icon="trash-2" quiet label={t("estimates.removePhoto")} onClick={() => set({ photos: refs.filter((r) => r !== ref) })} /></span>)}
        {refs.length < 6 ? <Btn icon="camera" busy={saving.busy} disabled={line.id === null} onClick={() => input.current?.click()}>{t("estimates.addPhoto")}</Btn> : null}
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <Failed saving={saving} />
    </Sheet>
  );
}
