/** Drop-off, the third page, made for the tablet: pictures, damage, and what stays here. On the PC the same lands by itself. */
import { useEffect, useRef, useState } from "react";

import { Sheet } from "../../components/Sheet.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Chip, Empty, Icon, IconBtn, Mono, Say, TextField, Tick } from "../../components/ui.tsx";
import { num, shortName, str, yes, type Row } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { addPhoto, PHOTOS, photosOf, readRunning, readTaken, takeOffSlip, type StaffPort, type Taken } from "../../staff/ports/counter.ts";
import { goStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { Marks } from "../workshop/AsTaken.tsx";
import { LaterList, SeeLater } from "../workshop/Later.tsx";
import { Outline, PLACES, spotsOf, type Spot } from "./outline.tsx";
import { DropSteps, Failed, ItemPicture, shrink, useEvery, useLast, useSaving } from "./parts.tsx";

/** What usually stays with an item, by its kind; anything else is typed. */
const STAYS: Record<string, readonly MessageKey[]> = {
  bike: ["counter.stays.battery", "counter.stays.key", "counter.stays.charger", "counter.stays.lock"],
  smartphone: ["counter.stays.charger", "counter.stays.cover"],
  laptop: ["counter.stays.charger", "counter.stays.bag"],
  car: ["counter.stays.key", "counter.stays.papers"],
};
/** Every word this page offers for a place or for what stays: known ones are said in the customer's language on their slip. */
export const OFFERED: readonly MessageKey[] = [...PLACES, ...new Set(Object.values(STAYS).flat())];
const WHAT = ["scratch", "dent", "crack", "missing"] as const;
export type Damage = (typeof WHAT)[number] | "other";
export const kindIcon = (taken: Taken, job: Row): string => str(taken.kinds.get(String(job["kind_id"]))?.["icon"]) ?? "wrench";

export default function Photos({ port, rest }: ScreenProps) {
  return rest === null ? <Running port={port} /> : <Pictures port={port} id={rest} />;
}

/** The first page of the tablet: the drop-offs somebody is at just now. */
function Running({ port }: { port: StaffPort }) {
  const { t } = useI18n();
  const f = useFormat();
  const read = useAsync(() => readRunning(port), [port]);
  useEvery(8_000, read.reload);
  const list = useLast(read.status === "ready" ? read.value : null);
  return (
    <Page className="c-tablet" title={t("counter.running.title")} sub={t("counter.running.sub")}>
      {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null}
      {list === null ? read.status === "error" ? null : <Loading /> : list.length === 0 ? (
        <Empty act={<Btn kind="main" size="big" icon="plus" onClick={() => goStaff("dropoff")}>{t("counter.today.newDropOff")}</Btn>}>{t("counter.running.none")}</Empty>
      ) : (
        <ul className="col">
          {list.map(({ drop, jobs }, i) => {
            const fresh = port.now() - Date.parse(String(drop["created_at"])) < 5 * 60_000;
            return (
              <li key={String(drop["id"])}>
                <button type="button" className={i === 0 ? "card c-big first" : "card c-big"} onClick={() => goStaff("photos", String(drop["id"]))}>
                  <Mono>{str(drop["number"])}</Mono>
                  <span className="grow">
                    <b className="who"><bdi>{str(jobs[0]?.["customer_short"]) ?? ""}</bdi></b>
                    <span>{jobs.length === 1 ? str(jobs[0]!["public_title"]) : t("counter.intake.items", { n: jobs.length })}</span>
                  </span>
                  <span className="mut">{fresh ? <b className="c-on">{t("counter.running.now")}</b> : <Mono>{f.time(String(drop["created_at"]))}</Mono>}</span>
                  <Icon name="chevron-right" size={26} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}

/** A place on the drawing in percent of its side, as it is kept. */
const percent = (at: number, of: number): number => Math.round(Math.min(100, Math.max(0, (at / of) * 100)) * 10) / 10;
interface Shot {
  key: string;
  /** Whose picture it is: the item on show when it was taken. */
  jobId: string;
  file: Blob;
  name: string;
  url: string;
  state: "waits" | "on" | "failed";
}
/** A file belongs to the row it was sent for, so the item gets a copy of its own. */
const showAs = async (port: StaffPort, itemId: string, file: Blob, name: string): Promise<void> => {
  await port.update("items", itemId, { photo: await port.upload("items", "photo", await shrink(file), name, itemId) });
};
function Pictures({ port, id }: { port: StaffPort; id: string }) {
  const { t, rich, list } = useI18n();
  const f = useFormat();
  const read = useAsync(() => readTaken(port, id), [port, id]);
  const taken = useLast(read.status === "ready" ? read.value : null);
  const [at, setAt] = useState(0);
  const [shots, setShots] = useState<readonly Shot[]>([]);
  const [tap, setTap] = useState<{ spot: Spot; x: number; y: number } | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [landed, setLanded] = useState<string | null>(null);
  const saving = useSaving();
  const files = useRef<HTMLInputElement>(null);
  const shot = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const count = useRef<{ jobId: string; n: number } | null>(null);
  useEvery(8_000, read.reload);

  const onShow = taken?.jobs[at] ?? taken?.jobs[0];
  const photos = onShow === undefined ? [] : (taken?.photos.get(String(onShow["id"])) ?? []);
  // Signed on the tablet meanwhile: this device goes on to the slip.
  const over = taken !== null && yes(taken.drop["intake_done"]);
  const started = useRef<boolean | null>(null);
  useEffect(() => {
    if (taken === null) return;
    started.current ??= over;
    if (over && !started.current) goStaff("slip", id);
  }, [taken, over, id]);
  useEffect(() => {
    const jobId = String(onShow?.["id"]);
    if (count.current?.jobId === jobId && photos.length > count.current.n) setLanded(new Date(port.now()).toISOString());
    count.current = { jobId, n: photos.length };
  }, [photos.length, onShow?.["id"], port]);

  // One picture after the other; one that did not get through waits for the connection.
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const next = shots.find((s) => s.state === "waits");
    if (next === undefined || sending.current) return;
    sending.current = true;
    const mark = (state: Shot["state"]) => setShots((all) => all.map((s) => (s.key === next.key ? { ...s, state } : s)));
    mark("on");
    void shrink(next.file)
      .then((file) => addPhoto(port, next.jobId, file, next.name, next.key))
      .then(
        async (list) => {
          // The first picture of an item is how it is shown from now on.
          const job = taken?.jobs.find((j) => String(j["id"]) === next.jobId);
          const item = job === undefined ? undefined : taken?.items.get(String(job["item_id"]));
          if (item !== undefined && str(item["photo"]) === null && list.length > 0) await showAs(port, String(item["id"]), next.file, next.name).catch(() => undefined);
          setShots((all) => all.filter((s) => s.key !== next.key));
          read.reload();
        },
        (error: unknown) => {
          if (refusalOf(error) !== null) {
            setRefusal(error);
            setShots((all) => all.filter((s) => s.key !== next.key));
          } else mark("failed");
        },
      )
      .finally(() => {
        sending.current = false;
        setAgain((n) => n + 1);
      });
  }, [shots, again, port, id]);
  useEvery(6_000, () => setShots((all) => (all.some((s) => s.state === "failed") ? all.map((s) => (s.state === "failed" ? { ...s, state: "waits" } : s)) : all)));

  if (taken === null) return <Page whole className="c-tablet" title={t("counter.photos.title")}>{read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "ready" ? <Empty act={<Btn onClick={() => goStaff("photos")}>{t("counter.photos.all")}</Btn>}>{t("refused.gone")}</Empty> : <Loading />}</Page>;
  const job = taken.jobs[at] ?? taken.jobs[0];
  if (job === undefined) return <Page whole className="c-tablet" title={t("counter.photos.title")}><Empty act={<Btn kind="main" onClick={() => goStaff("intake", id)}>{t("counter.step.item")}</Btn>}>{t("counter.photos.noItem")}</Empty></Page>;
  const jobId = String(job["id"]);
  const icon = kindIcon(taken, job);
  const several = taken.jobs.length > 1;
  const marks = taken.marks.get(jobId) ?? [];
  const stays = taken.stays.get(jobId) ?? [];
  const usual = (STAYS[icon] ?? []).map((key) => t(key));
  const all = [...usual, ...stays.map((s) => String(s["what"])).filter((w) => !usual.includes(w))];
  const own = shots.filter((s) => s.jobId === jobId);
  // What a visitor sent with their request: of the one item they told about.
  const sent = several ? [] : photosOf(taken.drop);
  const free = PHOTOS - photos.length - own.length;
  const waiting = own.length > 0;

  const take = (list: FileList | null) => {
    if (list === null) return;
    setRefusal(null);
    // Read now: the field is emptied at once, so the same picture can be taken again.
    const chosen = [...list].slice(0, Math.max(0, free));
    setShots((before) => [...before, ...chosen.map((file) => ({ key: crypto.randomUUID(), jobId, file, name: file.name || "photo.jpg", url: typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "", state: "waits" as const }))]);
  };
  const mark = (what: Damage) => {
    if (tap === null) return;
    const { spot, x, y } = tap;
    void saving.run(async () => {
      await port.save("marks", { job_id: jobId, place: t(spot.key), what, x: percent(x, 214), y: percent(y, 134) });
      setTap(null);
      read.reload();
    });
  };
  const unmark = (row: Row) => void saving.run(async () => { await takeOffSlip(port, "marks", row); read.reload(); });
  const stay = (what: string, on: boolean) =>
    void saving.run(async () => {
      const there = stays.find((s) => s["what"] === what);
      if (on && there === undefined) await port.save("accessories", { job_id: jobId, what });
      else if (!on && there !== undefined) await takeOffSlip(port, "accessories", there);
      read.reload();
    });
  // A mark without a place of its own stands on its part.
  const dots = marks.flatMap((m, i) => {
    const [x, y] = [num(m["x"]), num(m["y"])];
    const own = x !== null && y !== null ? { x: (x / 100) * 214, y: (y / 100) * 134 } : spotsOf(icon).find((s) => t(s.key) === m["place"]);
    return own === undefined ? [] : [{ n: i + 1, x: own.x, y: own.y }];
  });

  const strip = (
    <div className="c-strip3">
      {[...sent, ...photos].map((p, i) => <ItemPicture key={p} src={port.fileUrl(p)} icon={icon} label={t("counter.photos.nth", { n: i + 1 })} />)}
      {own.map((s) => (
        <span key={s.key} className="c-shot">
          <ItemPicture src={s.url} icon={icon} label={t("counter.photos.waits")} />
          <Chip icon="clock">{t("counter.photos.waits")}</Chip>
        </span>
      ))}
    </div>
  );
  const photoCard = (
    <Card title={t("counter.photos.title")}>
      <div className="col">
        {yes(taken.kinds.get(String(job["kind_id"]))?.["code_possible"]) ? <Say tone="warn" icon="eye-off" title={t("counter.photos.never")} /> : null}
        {free > 0 ? (
          <Btn kind="main" icon="camera" className="c-camera" onClick={() => shot.current?.click()}>{t("counter.photos.take")}</Btn>
        ) : null}
        <input ref={shot} type="file" accept="image/*" capture="environment" className="vh" tabIndex={-1} aria-hidden="true" data-shot="" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        <input ref={files} type="file" accept="image/jpeg,image/png,image/webp" multiple className="vh" tabIndex={-1} aria-hidden="true" data-files="" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        {waiting ? <Say tone="warn" icon="file-up" title={t("counter.photos.sent", { a: photos.length, b: photos.length + own.length })}>{t("counter.photos.sentSub")}</Say> : <div className="c-pc"><Say tone="info" icon="camera">{landed === null ? t("counter.photos.land") : rich("counter.photos.landed", { t: f.time(landed) })}</Say></div>}
        {refusal !== null ? <Say tone="danger" icon="circle-x" title={t("counter.photos.refused")} /> : null}
        {strip}
        <div className="row wrap between">
          <p className="sm mut">{free > 0 ? t("counter.photos.hint") : t("counter.photos.enough", { n: PHOTOS })}</p>
          {free > 0 ? <Btn kind="quiet" icon="image" onClick={() => files.current?.click()}>{t("counter.photos.choose")}</Btn> : null}
        </div>
      </div>
    </Card>
  );
  const damage = (
    <Card title={t("counter.damage.title")} sub={t("counter.damage.sub")}>
      <div className="col">
        <Outline icon={icon} dots={dots} busy={saving.busy} onTap={(spot, x, y) => setTap({ spot, x, y })} />
        {marks.length === 0 ? <p className="mut">{t("counter.damage.none")}</p> : (
          <ul>
            {marks.map((m, i) => (
              <li key={String(m["id"])} className="row">
                <span className="c-dot">{i + 1}</span>
                <span className="grow"><b>{t(`counter.damage.${m["what"] as Damage}`)}</b> · {str(m["place"])}</span>
                <IconBtn icon="x" quiet label={t("counter.damage.remove", { x: t(`counter.damage.${m["what"] as Damage}`) })} onClick={() => unmark(m)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
  const stayCard = (
    <Card title={t("counter.stays.title")}>
      <div className="c-ticks">
        {all.map((what) => <Tick key={what} on={stays.some((s) => s["what"] === what)} onChange={(on) => stay(what, on)} label={what} />)}
        <Else key={jobId} onAdd={(what) => stay(what, true)} />
      </div>
    </Card>
  );
  const items = several ? (
    <div role="tablist" aria-label={t("counter.intake.items", { n: taken.jobs.length })} className="c-tabs">
      {taken.jobs.map((j, i) => (
        <button key={String(j["id"])} type="button" role="tab" aria-selected={i === at} className={i === at ? "btn t52 on" : "btn t52"} onClick={() => setAt(i)}>
          {i < at ? <Icon name="check" /> : null}
          <span>{str(j["public_title"])}</span>
        </button>
      ))}
    </div>
  ) : null;
  const name = <><Mono>{str(taken.drop["number"])}</Mono> <bdi>{shortName(str(taken.person?.["name"]) ?? str(job["customer_short"]) ?? "")}</bdi></>;
  // The drop-off is done: what stands here is what the customer signed for, and nobody changes it.
  if (over) {
    const later = taken.later.get(jobId) ?? [];
    return (
      <Page whole className="c-flow c-tablet c-pictures" title={name} sub={several ? undefined : str(job["public_title"])} act={<><span className="grow" /><Btn kind="main" size="big" onClick={() => goStaff("slip", id)}>{t("counter.photos.toSlip")}</Btn></>}>
        <Say tone="n" icon="lock" title={t("counter.photos.closed")}>{t("counter.photos.closedSub")}</Say>
        {items}
        <div className="c-shots">
          <div className="a"><Card title={t("counter.photos.title")}>{photos.length + sent.length === 0 ? <p className="mut">{t("workshop.taken.noPhotos")}</p> : strip}</Card></div>
          <div className="b"><Card title={t("counter.damage.title")}>{marks.length === 0 ? <p className="mut">{t("counter.damage.none")}</p> : <Marks marks={marks} />}</Card></div>
          <div className="c"><Card title={t("counter.stays.title")}><p>{stays.length === 0 ? t("counter.slip.onlyItem") : list(stays.map((s) => str(s["what"]) ?? ""))}</p></Card></div>
        </div>
        <Card title={t("workshop.later")}><div className="col">{later.length === 0 ? <p className="mut">{t("workshop.later.none")}</p> : <LaterList port={port} rows={later} />}<div className="row wrap"><SeeLater key={jobId} port={port} jobId={jobId} onSaved={read.reload} /></div></div></Card>
      </Page>
    );
  }
  const last = at >= taken.jobs.length - 1;
  const next = () => (last ? goStaff("promise", id) : (setAt(at + 1), window.scrollTo?.(0, 0)));
  return (
    <Page
      whole
      className="c-flow c-tablet c-pictures"
      title={name}
      sub={several ? undefined : str(job["public_title"])}
      onBack={undefined}
      actions={
        <>
          <DropSteps at={2} />
          <Btn kind="quiet" icon="arrow-left" className="c-all" aria-label={t("counter.photos.all")} onClick={() => goStaff("photos")}><span>{t("counter.photos.all")}</span></Btn>
        </>
      }
      act={
        <>
          <Btn size="big" kind="quiet" onClick={() => goStaff("intake", id)}>{t("counter.photos.back")}</Btn>
          <span className="grow" />
          <Btn kind="main" size="big" onClick={next}>
            {last ? <><span className="c-tab">{t("counter.photos.turn")}</span><span className="c-pc">{t("counter.photos.next")}</span></> : t("counter.photos.nextItem")}
          </Btn>
        </>
      }
    >
      {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null}
      <Failed saving={saving} />
      {items}
      <div className="c-shots">
        <div className="a">{photoCard}</div>
        <div className="b">{damage}</div>
        <div className="c">{stayCard}</div>
      </div>
      {tap !== null ? (
        <Sheet title={t(tap.spot.key)} onClose={() => setTap(null)}>
          <div className="choices" style={{ "--cols": 2 } as Record<string, number>}>
            {WHAT.map((w) => <Btn key={w} size="big" disabled={saving.busy} onClick={() => mark(w)}>{t(`counter.damage.${w}`)}</Btn>)}
          </div>
          <Failed saving={saving} />
        </Sheet>
      ) : null}
    </Page>
  );
}
/** Something that stays and is on no list. */
function Else({ onAdd }: { onAdd: (what: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (!open) return <Btn kind="quiet" icon="plus" onClick={() => setOpen(true)}>{t("counter.stays.else")}</Btn>;
  return (
    <form
      className="row c-else"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim() === "") return;
        onAdd(text.trim());
        setText("");
        setOpen(false);
      }}
    >
      <div className="grow"><TextField label={t("counter.stays.what")} value={text} autoFocus onChange={(e) => setText(e.target.value)} /></div>
      <Btn type="submit">{t("counter.stays.add")}</Btn>
    </form>
  );
}
