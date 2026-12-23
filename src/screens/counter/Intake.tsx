/** Drop-off, the second page: the item on the left, their words in the middle, the questions on the right. */
import { useEffect, useState } from "react";

import { iconOf } from "../../components/icons.ts";
import { FieldInputs } from "../../components/fields.tsx";
import { Sheet } from "../../components/Sheet.tsx";
import { Loading, NotRead, Offline } from "../../components/States.tsx";
import { Btn, Card, classes, Empty, Icon, Mono, Pick, Say, TextArea, TextField, YesNo } from "../../components/ui.tsx";
import { byId, str, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { readValues, valuesIn } from "../../staff/ports/fields.ts";
import { covered, draftOf, emptyItem, missingOf, readKinds, readTaken, saveDropOff, withHistory, withUsual, type Draft, type DraftItem, type First, type Kind, type Package } from "../../staff/ports/counter.ts";
import { changed, goStaff, staff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { draftAt, dropDraft, keepDraft, useDraft } from "./drafts.ts";
import { again } from "./start.ts";
import { COLOURS, DropSteps, Failed, isColour, ItemPicture, paintIn, saveWordsFor, shortMonth, Swatch, titleOf, useSaving } from "./parts.tsx";

export default function Intake({ port, rest }: ScreenProps) {
  const { t, locale } = useI18n();
  const kinds = useAsync(() => readKinds(port, locale), [port, locale]);
  const draft = useDraft(rest);
  const there = useAsync(async () => {
    if (rest === null || draftAt(rest) !== null) return true;
    const [taken, all] = await Promise.all([readTaken(port, rest), readKinds(port, locale)]);
    if (taken === null || taken.jobs.length === 0) return false;
    keepDraft(draftOf(taken, all));
    return true;
  }, [port, rest]);
  // Finished meanwhile: what the customer signed is not written again, and the slip says it.
  const closed = useAsync(async () => rest !== null && yes((await port.row("drop_offs", rest))?.["intake_done"]), [port, rest]);
  const over = closed.status === "ready" && closed.value;
  useEffect(() => {
    if (over) goStaff("slip", rest);
  }, [over, rest]);
  if (kinds.status === "error") return <Page title={t("counter.intake.title")}><NotRead error={kinds.error} onRetry={kinds.reload} /></Page>;
  if (there.status === "error") return <Page title={t("counter.intake.title")}><NotRead error={there.error} onRetry={there.reload} /></Page>;
  if (kinds.status === "loading" || (draft === null && there.status === "loading")) return <Page title={t("counter.intake.title")}><Loading /></Page>;
  if (draft === null) return <Page title={t("counter.intake.title")}><Empty act={<Btn kind="main" onClick={() => goStaff("dropoff")}>{t("counter.today.newDropOff")}</Btn>}>{t("counter.intake.gone")}</Empty></Page>;
  return <Form port={port} draft={draft} kinds={kinds.value} />;
}

function Form({ port, draft, kinds }: { port: ScreenProps["port"]; draft: Draft; kinds: Kind[] }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const shop = useStaff((s) => s.shop);
  const saving = useSaving();
  const [tried, setTried] = useState(false);
  const [other, setOther] = useState(false);
  const [more, setMore] = useState(false);
  const [wide, setWide] = useState(false);
  const item = draft.items[draft.open] ?? draft.items[0]!;
  const kind = kinds.find((k) => k.id === item.kindId);
  const personId = draft.person.id;
  const known = useAsync(async () => (personId === null ? null : ((await port.row("people", personId).then((p) => (p === null ? [] : withHistory(port, [p]))))[0] ?? null)), [port, personId]);
  const own = (known.status === "ready" ? known.value?.items : undefined) ?? [];
  // What was filled in before, for an item that was here already or a job that is saved: what is typed now goes over it.
  const written = useAsync(async () => valuesIn((await Promise.all([item.itemId === null ? [] : readValues(port, { item_id: item.itemId }), item.jobId === null ? [] : readValues(port, { job_id: item.jobId })])).flat()), [port, item.itemId, item.jobId]);
  // Work on it that is still under warranty: said by itself, before it is taken in as a new job.
  const pickedId = item.jobId === null && item.comebackOf === undefined ? item.itemId : null;
  const warranty = useAsync(async () => (pickedId === null ? null : covered(port, pickedId)), [port, pickedId]);
  const icons = byId(kinds.map((k) => ({ id: k.id, icon: k.icon })));
  const set = (patch: Partial<Draft>) => keepDraft({ ...draftAt(draft.key)!, ...patch });
  const setItem = (patch: Partial<DraftItem>) => {
    const now = draftAt(draft.key)!;
    keepDraft({ ...now, items: now.items.map((one, i) => (i === now.open ? { ...one, ...patch } : one)) });
  };
  // One item on file and nothing picked yet: that is the one, until somebody says otherwise.
  const picking = item.itemId === null && item.kindId === null && item.jobId === null;
  useEffect(() => {
    if (picking && kinds.length === 1 && known.status !== "loading" && own.length === 0) setItem({ kindId: kinds[0]!.id });
  }, [picking, kinds, known.status, own.length]);

  const packages = kind?.packages ?? [];
  const missing = missingOf(item, packages);
  const lack = (what: string) => tried && missing.includes(what as (typeof missing)[number]);
  const all = draft.items.map((one) => missingOf(one, kinds.find((k) => k.id === one.kindId)?.packages));
  const many = draft.items.length > 1;
  const save = () => {
    const at = all.findIndex((m) => m.length > 0);
    if (at >= 0) {
      setTried(true);
      if (at !== draft.open) set({ open: at });
      return;
    }
    void saving.run(async () => {
      const saved = await saveDropOff(port, draftAt(draft.key)!, { kinds, settings: shop, words: await saveWordsFor(port, t, locale, draft.person.language) }, keepDraft);
      changed();
      // Only if nobody went elsewhere while it was on its way.
      if (staff.get().view === "intake") goStaff("photos", saved.id);
    });
  };
  const add = (next: DraftItem) => {
    if (missing.length > 0) return setTried(true);
    setTried(false);
    setMore(false);
    const now = draftAt(draft.key)!;
    keepDraft({ ...now, items: [...now.items, next], open: now.items.length });
  };
  const same = () => add(emptyItem({ kindId: item.kindId, make: item.make, fault: item.fault, answers: item.answers, first: item.first, packageId: item.packageId, price: item.price, priceFor: item.priceFor }));
  const drop = () => {
    const now = draftAt(draft.key)!;
    keepDraft({ ...now, items: now.items.filter((_, i) => i !== now.open), open: 0 });
  };
  /** The comeback is a drop-off of its own; one that holds nothing else is not kept beside it. */
  const cameBack = (jobId: string) => {
    again.jobId = jobId;
    again.fault = item.fault;
    if (!many && draft.id === null) dropDraft(draft.key);
    goStaff("comeback", jobId);
  };
  const pickKnown = (row: Row) => setItem({ itemId: String(row["id"]), title: str(row["public_name"]), kindId: String(row["kind_id"]), colour: str(row["colour"]), answers: {}, values: {} });
  const offline = saving.failed && refusalOf(saving.error) === null;
  const firstMissing = missing[0];

  const colours = (
    <div role="group" aria-label={t("counter.intake.colour")} {...(lack("colour") ? { "aria-describedby": "c-col" } : {})}>
      <div className="lbl">{t("counter.intake.colour")}</div>
      <div className="choices" style={{ "--cols": 2 } as Record<string, number>}>
        {COLOURS.map((c) => (
          <button key={c} type="button" className={classes("btn c-colour", item.colour === c && "on")} aria-pressed={item.colour === c} onClick={() => { setOther(false); setItem({ colour: c, title: null }); }}>
            <Swatch colour={c} />
            <span>{t(`counter.colour.${c}`)}</span>
          </button>
        ))}
      </div>
      {other || (item.colour !== null && item.colour !== "" && !isColour(item.colour)) ? (
        <div className="c-gap"><TextField label={t("counter.intake.otherColour")} value={isColour(item.colour) ? "" : (item.colour ?? "")} autoFocus onChange={(e) => setItem({ colour: e.target.value, title: null })} /></div>
      ) : (
        <Btn kind="quiet" onClick={() => { setOther(true); setItem({ colour: "", title: null }); }}>{t("counter.intake.anotherColour")}</Btn>
      )}
      {lack("colour") ? <span id="c-col" className="err"><Icon name="circle-alert" />{t("counter.intake.noColour")}</span> : null}
    </div>
  );
  const fresh = (
    <>
      <div className="choices" role="group" aria-label={t("counter.intake.kind")} style={{ "--cols": 2 } as Record<string, number>}>
        {kinds.map((k) => (
          <Pick key={k.id} on={k.id === item.kindId} icon={iconOf(k.icon)} onPick={() => setItem({ kindId: k.id, ...(k.id === item.kindId ? {} : { answers: {}, values: {} }), packageId: null })}>{k.word}</Pick>
        ))}
      </div>
      {lack("item") ? <span className="err"><Icon name="circle-alert" />{t("counter.intake.noItem")}</span> : null}
      {item.kindId === null ? null : colours}
      {item.kindId === null ? null : <TextArea label={t("counter.intake.make")} rows={item.make.length > 40 ? 5 : 1} value={item.make} onChange={(e) => setItem({ make: e.target.value })} />}
    </>
  );
  const chooseKnown = own.length > 0 && !draft.items.some((one, i) => i !== draft.open && one.jobId === null && one.itemId === null && one.kindId !== null && many);
  const [freshOn, setFresh] = useState(false);
  const showFresh = item.jobId === null && (freshOn || !chooseKnown || (item.itemId === null && item.kindId !== null && !picking));

  const left = (
    <section className="card pad col">
      {many ? (
        <ol className="c-taken">
          {draft.items.map((one, i) =>
            i === draft.open ? null : (
              <li key={one.key}>
                <button type="button" className="c-item" onClick={() => { setTried(false); setFresh(false); set({ open: i }); }}>
                  <ItemPicture icon={str(icons.get(one.kindId ?? "")?.["icon"]) ?? undefined} colour={one.colour ?? paintIn(t, one.title)} w={64} h={48} />
                  <span className="grow">
                    <b>{titleOf(t, locale, one, kinds.find((k) => k.id === one.kindId))}</b>
                    <span className="sm mut">{all[i]!.length > 0 ? t("counter.intake.stillOpen") : one.first === "package" ? t("counter.intake.doneWith", { x: kinds.flatMap((k) => k.packages).find((p) => p.id === one.packageId)?.name ?? "" }) : t("counter.intake.done")}</span>
                  </span>
                </button>
              </li>
            ),
          )}
        </ol>
      ) : null}
      <h2>{many ? t("counter.intake.nth", { n: draft.open + 1 }) : t("counter.intake.item")}</h2>
      {item.jobId !== null ? (
        <div className="c-item on">
          <ItemPicture icon={kind?.icon} colour={item.colour ?? paintIn(t, item.title)} w={76} h={58} />
          <span className="grow"><b>{titleOf(t, locale, item, kind)}</b>{item.jobNo === null ? null : <span className="sm mut"><Mono>{item.jobNo}</Mono></span>}</span>
        </div>
      ) : (
        <>
          {chooseKnown && !showFresh
            ? own.slice(0, 4).map((o) => {
                const on = String(o["id"]) === item.itemId;
                const last = str(o["created_at"]);
                return (
                  <button key={String(o["id"])} type="button" className={classes("c-item", on && "on")} aria-pressed={on} onClick={() => pickKnown(o)}>
                    <ItemPicture src={port.fileUrl(o["photo"])} icon={str(icons.get(String(o["kind_id"]))?.["icon"]) ?? undefined} colour={str(o["colour"]) ?? paintIn(t, o["public_name"])} w={76} h={58} />
                    <span className="grow">
                      <b>{str(o["public_name"])}</b>
                      {last === null ? null : <span className="sm mut">{t("counter.lastHere", { d: shortMonth(locale, f.dayOf(o === own[0] ? (known.status === "ready" ? (known.value?.last ?? last) : last) : last)) })}</span>}
                    </span>
                    {on ? <Icon name="circle-check" size={24} className="c-on" /> : null}
                  </button>
                );
              })
            : null}
          {lack("item") && !showFresh ? <span className="err"><Icon name="circle-alert" />{t("counter.intake.noItem")}</span> : null}
          {chooseKnown && !showFresh ? <Btn icon="plus" onClick={() => { setFresh(true); setItem({ itemId: null, title: null, colour: null, values: {}, kindId: kinds.length === 1 ? kinds[0]!.id : (item.kindId ?? null) }); }}>{t("counter.intake.newItem")}</Btn> : null}
          {showFresh ? fresh : null}
          {showFresh && chooseKnown ? <Btn kind="quiet" icon="arrow-left" onClick={() => { setFresh(false); setItem({ kindId: null, colour: null, values: {} }); }}>{t("counter.intake.knownItems")}</Btn> : null}
        </>
      )}
      {(kind?.fields.length ?? 0) === 0 ? null : (
        <>
          <Btn icon={wide ? "chevron-up" : "chevron-down"} aria-expanded={wide} onClick={() => setWide(!wide)}>{t(wide ? "counter.intake.less" : "counter.intake.more")}</Btn>
          {wide ? <FieldInputs fields={kind!.fields} values={{ ...(written.status === "ready" ? written.value : {}), ...item.values }} onChange={(id, value) => setItem({ values: { ...draftAt(draft.key)!.items[draft.open]!.values, [id]: value } })} /> : null}
        </>
      )}
      {many && item.jobId === null ? <Btn kind="quiet" icon="trash-2" onClick={drop}>{t("counter.intake.leaveOut")}</Btn> : null}
    </section>
  );
  const mid = (
    <section className="card pad col">
      <label htmlFor="c-fault" className="c-h2">
        {t("counter.intake.fault")} <span className="mut">{t("counter.intake.faultSub")}</span>
      </label>
      {warranty.status !== "ready" || warranty.value === null ? null : (
        <Say tone="info" icon="rotate-ccw" title={t("counter.back.covered", { d: f.date(warranty.value.until) })} act={<Btn onClick={() => cameBack(String(warranty.value!.job["id"]))}>{t("counter.back.itCame")}</Btn>}>{t("counter.back.coveredSub", { x: warranty.value.work.join(", "), no: String(warranty.value.job["number"]) })}</Say>
      )}
      <textarea id="c-fault" className="c-fault" rows={4} value={item.fault} aria-invalid={lack("fault") ? true : undefined} aria-describedby={lack("fault") ? "c-fe" : undefined} onChange={(e) => setItem({ fault: e.target.value })} />
      {lack("fault") ? <span id="c-fe" className="err"><Icon name="circle-alert" />{t("counter.intake.noFault")}</span> : null}
      {(kind?.usual.length ?? 0) > 0 ? (
        <div className="c-usual" role="group" aria-label={t("counter.intake.usual")}>
          {kind!.usual.map((u) => (
            <Pick key={u} on={item.fault.includes(`${u}.`)} className="tight" onPick={() => setItem({ fault: withUsual(item.fault, u) })}>{u}</Pick>
          ))}
        </div>
      ) : null}
    </section>
  );
  const answer = (id: string, value: string) => setItem({ answers: { ...item.answers, [id]: value } });
  const right = (
    <section className="card pad">
      <h2 className="c-ask">{t("counter.intake.ask")}</h2>
      {kind === undefined ? <p className="mut">{t("counter.intake.askLater")}</p> : null}
      {(kind?.questions ?? []).map((q) =>
        q.answer === "yes_no" ? (
          <YesNo key={q.id} question={q.text} value={item.answers[q.id] === undefined ? null : item.answers[q.id] === "yes"} onAnswer={(y) => answer(q.id, y ? "yes" : "no")}>
            {q.warnOn !== null && item.answers[q.id] === q.warnOn && q.warning !== "" ? <div className="c-gap"><Say tone="warn" icon="triangle-alert">{q.warning}</Say></div> : null}
          </YesNo>
        ) : q.answer === "choice" ? (
          <div className="ask" key={q.id} role="group" aria-label={q.text}>
            <span className="c-q">{q.text}</span>
            <div className="row wrap">{q.choices.map((c) => <Pick key={c.key} size="plain" on={item.answers[q.id] === c.key} onPick={() => answer(q.id, c.key)}>{c.label}</Pick>)}</div>
          </div>
        ) : (
          <div className="ask" key={q.id}><TextField label={q.text} value={item.answers[q.id] ?? ""} onChange={(e) => answer(q.id, e.target.value)} /></div>
        ),
      )}
      {kind?.asksReach === true ? <TextField label={t("counter.intake.reach")} value={item.reach} autoComplete="off" onChange={(e) => setItem({ reach: e.target.value })} /> : null}
    </section>
  );
  const FIRST = [["estimate", "search"], ["package", "package"], ["fixed", "euro"]] as const satisfies readonly (readonly [First, string])[];
  const chosen = packages.find((p) => p.id === item.packageId);
  const priceNeeded = item.first === "fixed" || (item.first === "package" && chosen !== undefined && (chosen.from || chosen.price === null));

  return (
    <Page
      className="c-flow c-intake"
      title={<bdi>{draft.person.name}</bdi>}
      sub={
        <>
          {draft.person.id === null || draft.person.jobs === 0 ? t("counter.intake.newCustomer") : t(draft.person.jobs === 1 ? "counter.intake.job1Before" : "counter.intake.jobsBefore", { n: draft.person.jobs })}
          {many ? ` · ${t("counter.intake.items", { n: draft.items.length })}` : ""}
        </>
      }
      actions={
        <>
          <DropSteps at={1} />
          <span className="mut row c-kept">
            <Icon name={offline ? "wifi-off" : "check"} size={17} />
            <span>{draft.no === null ? rich("counter.intake.kept", { t: f.time(draft.at) }) : rich("counter.intake.saved", { no: draft.no, t: f.time(draft.at) })}</span>
          </span>
        </>
      }
      onBack={() => goStaff("dropoff")}
      act={
        <>
          <Btn size="big" icon="plus" onClick={() => (missing.length > 0 ? setTried(true) : setMore(true))}>{t("counter.intake.add")}</Btn>
          <span className="grow" />
          {tried && firstMissing !== undefined ? (
            <span className="err" role="alert"><Icon name="circle-alert" />{t(missing.length === 1 ? "counter.intake.oneMissing" : "counter.intake.someMissing", { x: t(`counter.missing.${firstMissing}`), n: missing.length })}</span>
          ) : null}
          <Btn kind="main" size="big" busy={saving.busy} onClick={save}>{t("counter.intake.next")}</Btn>
        </>
      }
    >
      {offline ? <Offline onRetry={save} /> : <Failed saving={saving} />}
      <div className="c-three">
        {left}
        {mid}
        {right}
      </div>
      {item.comebackOf !== undefined ? <Say tone="info" icon="rotate-ccw">{t(item.warranty === true ? "counter.intake.warranty" : "counter.intake.comeback")}</Say> : null}
      {item.warranty === true ? null : (
        <section className="col">
          <h2>{t("counter.intake.first")}</h2>
          <div className="c-firsts" role="group" aria-label={t("counter.intake.first")}>
            {FIRST.map(([key, icon]) => (
              <Pick key={key} size="big" on={item.first === key} icon={icon} onPick={() => setItem({ first: key })}>{t(`counter.first.${key}`)}</Pick>
            ))}
          </div>
          {item.first === "package" ? <Packages list={packages} value={item.packageId} onPick={(p) => setItem({ packageId: p.id, price: "" })} bad={lack("package")} /> : null}
          {item.first === "fixed" ? (
            <div className="c-pair wide">
              <TextField label={t("counter.first.what")} value={item.priceFor} onChange={(e) => setItem({ priceFor: e.target.value })} />
              <TextField mono inputMode="decimal" label={t("counter.first.price")} value={item.price} error={lack("price") ? t("counter.first.noPrice") : undefined} onChange={(e) => setItem({ price: e.target.value })} />
            </div>
          ) : priceNeeded ? (
            <div className="c-short"><TextField mono inputMode="decimal" label={chosen?.price == null ? t("counter.first.price") : t("counter.quick.priceFrom", { s: f.money(chosen.price) })} value={item.price} error={lack("price") ? t("counter.first.noPrice") : undefined} onChange={(e) => setItem({ price: e.target.value })} /></div>
          ) : null}
        </section>
      )}
      {more ? (
        <Sheet title={t("counter.intake.add")} onClose={() => setMore(false)}>
          <Btn size="big" wide icon="copy" onClick={same}>{t("counter.intake.same")}</Btn>
          <Btn size="big" wide icon="plus" onClick={() => { setFresh(false); add(emptyItem()); }}>{t("counter.intake.else")}</Btn>
        </Sheet>
      ) : null}
    </Page>
  );
}
export function Packages({ list, value, onPick, bad = false }: { list: readonly Package[]; value: string | null; onPick: (p: Package) => void; bad?: boolean }) {
  const { t } = useI18n();
  const f = useFormat();
  if (list.length === 0) return <Card><p className="mut">{t("counter.first.noPackages")}</p></Card>;
  return (
    <>
      <div className="c-packs">
        {list.map((p) => (
          <button key={p.id} type="button" className={classes("btn", p.id === value && "on")} aria-pressed={p.id === value} onClick={() => onPick(p)}>
            <span className="row">{p.id === value ? <Icon name="check" size={20} /> : null}{p.name}</span>
            <span className="c-price">{p.price === null ? t("counter.first.priceAsk") : p.from ? t("counter.from", { s: f.money(p.price) }) : f.money(p.price)}</span>
          </button>
        ))}
      </div>
      {bad ? <span className="err"><Icon name="circle-alert" />{t("counter.first.noPackage")}</span> : null}
    </>
  );
}
