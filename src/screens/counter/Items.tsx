/** The items the shop knows, and the history of one: what was done to it, what was said no to, and what is under warranty. */
import { useEffect, useState, type ReactNode } from "react";

import { Facts } from "../../components/fields.tsx";
import { StateChip, Tag, UrgencyChip, type JobState } from "../../components/job.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Empty, Icon, Mono, Table, TextField } from "../../components/ui.tsx";
import { byId, num, str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { emptyItem, findItems, monthsOf, personOf, readHistory, warrantyEnd, type History, type StaffPort } from "../../staff/ports/counter.ts";
import { mayOpen } from "../../staff/nav.ts";
import { goStaff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { ItemPicture, paintIn, shortMonth } from "./parts.tsx";
import { begin } from "./start.ts";

/** From here on the past is a table, not a page of cards. */
const MANY = 6;

export default function Items({ port, rest }: ScreenProps) {
  return rest === null ? <All port={port} /> : <One port={port} id={rest} />;
}
function All({ port }: { port: StaffPort }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setAsked(text.trim()), 180);
    return () => clearTimeout(id);
  }, [text]);
  const read = useAsync(() => findItems(port, asked), [port, asked]);
  const kinds = useAsync(async () => byId(await port.rows("kinds")), [port]);
  return (
    <Page title={t("counter.items.title")}>
      <div className="c-column">
        <TextField type="search" label={t("counter.item.find")} value={text} onChange={(e) => setText(e.target.value)} />
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "loading" ? <Loading /> : read.value.length === 0 ? <Empty>{t(asked === "" ? "counter.item.noneYet" : "counter.item.none")}</Empty> : (
          <Card>
            <ul className="c-lines">
              {read.value.map(({ item, person }) => (
                <li key={String(item["id"])}>
                  <button type="button" className="c-row c-found" onClick={() => goStaff("items", String(item["id"]))}>
                    <ItemPicture src={port.fileUrl(item["photo"])} icon={str(kinds.status === "ready" ? kinds.value.get(String(item["kind_id"]))?.["icon"] : null) ?? undefined} colour={str(item["colour"]) ?? paintIn(t, item["public_name"])} w={66} h={50} />
                    <span className="grow">
                      <b className="who">{str(item["public_name"])}</b>
                      <span className="mut">{[[str(item["make"]), str(item["model"])].filter((x) => x !== null).join(" "), person === null ? null : str(person["name"])].filter((x) => x !== null && x !== "").join(" · ")}</span>
                    </span>
                    <span className="mut">{t(num(item["jobs_count"]) === 1 ? "counter.job1" : "counter.jobs", { n: num(item["jobs_count"]) ?? 0 })}</span>
                    <Icon name="chevron-right" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </Page>
  );
}

function One({ port, id }: { port: StaffPort; id: string }) {
  const { t } = useI18n();
  const version = useStaff((s) => s.version);
  const read = useAsync(() => readHistory(port, id), [port, id, version]);
  const kinds = useAsync(async () => byId(await port.rows("kinds")), [port]);
  const page = (inner: ReactNode) => <Page title={t("counter.history.title")} onBack={() => goStaff("items")}>{inner}</Page>;
  if (read.status === "error") return page(<NotRead error={read.error} onRetry={read.reload} />);
  if (read.status === "loading") return page(<Loading />);
  if (read.value === null) return page(<Empty>{t("refused.gone")}</Empty>);
  return <Past port={port} h={read.value} icon={str(kinds.status === "ready" ? kinds.value.get(String(read.value.item["kind_id"]))?.["icon"] : null)} />;
}
function Past({ port, h, icon }: { port: StaffPort; h: History; icon: string | null }) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const { item, person, jobs, before } = h;
  const counter = port.me().can("people", "read");
  const prices = jobs.some((j) => j.lines.some((l) => l["gross"] !== undefined));
  const writes = port.me().can("item_values", "update");
  const over = (j: Row) => ["collected", "left_behind", "voided"].includes(String(j["state"]));
  const since = jobs.at(-1)?.job["received_at"] ?? item["created_at"];
  const first = jobs.length === 0 || (jobs.length === 1 && !over(jobs[0]!.job));
  const today = f.dayOf(new Date(port.now()).toISOString());
  const line = (l: Row, collected: string | null) => {
    const end = warrantyEnd(collected, monthsOf(l));
    return (
      <li key={String(l["id"])} className="row c-did">
        <Icon name={l["type"] === "part" ? "package" : "wrench"} />
        <span className="grow">
          {str(l["title"])}
          {end !== null && end >= today ? <span className="c-under mut">{t("counter.back.until", { d: f.date(end) })}</span> : null}
        </span>
        {prices ? <Mono>{f.money(num(l["gross"]) ?? 0)}</Mono> : null}
      </li>
    );
  };
  /** Work agreed on a later job under the same name: what was put off is done. */
  const later = (title: unknown, than: Row) => jobs.find(({ job, lines }) => String(job["received_at"]) > String(than["received_at"]) && lines.some((l) => String(l["title"]).toLowerCase() === String(title).toLowerCase()))?.job ?? null;
  const no = (d: Row, job: Row) => {
    const done = later(d["title"], job);
    return (
      <div key={String(d["id"])} className="c-no" data-urgency={str(d["urgency"]) ?? "notice"}>
        <UrgencyChip urgency={(str(d["urgency"]) ?? "notice") as "safety" | "soon" | "notice"} />
        <span className="grow">
          {rich("counter.history.saidNo", { x: <b>{str(d["title"])}</b> })} {done === null ? null : <span className="mut">{t("counter.history.later", { n: String(done["number"]) })}</span>}
        </span>
      </div>
    );
  };
  const open = (j: Row) => <Btn onClick={() => goStaff("job", String(j["id"]))}>{t("counter.history.open")}</Btn>;
  const cameBack = (j: Row) => (j["state"] === "collected" && mayOpen(port.me(), "comeback") ? <Btn icon="rotate-ccw" onClick={() => goStaff("comeback", String(j["id"]))}>{t("counter.back.itCame")}</Btn> : null);
  const sight = jobs.flatMap(({ job, declined }) => declined.map((d) => ({ d, job })));
  const cards = jobs.map(({ job, lines, declined, collected }) => {
    const asks = num(job["open_estimates"]) ?? 0;
    return (
      <section key={String(job["id"])} className="card pad">
        <div className="row c-jobhead">
          <Tag no={String(job["number"])} />
          <span className="grow mut">{over(job) ? (collected === null ? t(`job.state.${job["state"] as JobState}`) : t("counter.collected", { d: f.date(collected) })) : <StateChip state={job["state"] as JobState} />}</span>
          {cameBack(job)}
          {open(job)}
        </div>
        <ul>{lines.map((l) => line(l, collected))}</ul>
        {asks > 0 && !over(job) ? <p className="row mut c-gap"><Icon name="hourglass" /><span>{t("counter.history.waits")}</span></p> : null}
        {declined.map((d) => no(d, job))}
        <Facts port={port} title={t("fields.ofJob")} fields={h.fields} values={h.values.filter((v) => String(v["job_id"]) === String(job["id"]))} owner={{ job_id: String(job["id"]) }} writes={writes && !over(job)} />
      </section>
    );
  });
  const table = (
    <Card title={t("counter.jobs", { n: jobs.length })}>
      <Table
        label={t("counter.history.title")}
        heads={[{ label: t("counter.history.job") }, { label: t("counter.history.collected") }, { label: t("counter.history.work") }, { label: "" }, { label: "" }]}
        rows={jobs.map(({ job, lines, declined, collected }) => ({
          key: String(job["id"]),
          cells: [
            <button key="n" type="button" className="c-link" onClick={() => goStaff("job", String(job["id"]))}><Tag no={String(job["number"])} /></button>,
            over(job) ? (collected === null ? "–" : f.date(collected)) : <StateChip key="s" state={job["state"] as JobState} />,
            lines.map((l) => str(l["title"])).join(", "),
            cameBack(job),
            declined[0] === undefined ? "" : <UrgencyChip key="u" urgency={(str(declined[0]["urgency"]) ?? "notice") as "safety" | "soon" | "notice"} />,
          ],
        }))}
      />
    </Card>
  );
  const serial = str(item["identifier"]);
  return (
    <Page className="c-history" title={t("counter.history.title")} sub={str(item["public_name"])} onBack={() => (counter ? goStaff("items") : window.history.back())}>
      <div className="c-two side">
        <div className="col">
          {first ? <Card><p className="big"><b>{t("counter.history.first")}</b> <span className="mut">{t("counter.history.firstSub")}</span></p></Card> : null}
          {jobs.length > MANY ? table : cards}
          {before > 0 ? <Card><div className="row"><Icon name="users-round" size={22} /><span><b>{t(before === 1 ? "counter.history.before1" : "counter.history.before", { n: before })}</b><br /><span className="mut">{t("counter.history.beforeSub", { d: f.date(String(since)) })}</span></span></div></Card> : null}
        </div>
        <div className="col">
          <Card>
            <div className="col">
              <ItemPicture src={port.fileUrl(item["photo"])} icon={icon ?? undefined} colour={str(item["colour"]) ?? paintIn(t, item["public_name"])} h={200} />
              <div>
                <h2>{str(item["public_name"])}</h2>
                <p className="mut">
                  <bdi>{person !== null ? str(person["name"]) : str(jobs[0]?.job["customer_short"])}</bdi>
                  {[str(item["make"]), str(item["model"])].some((x) => x !== null) ? <><br />{[str(item["make"]), str(item["model"])].filter((x) => x !== null).join(" ")}</> : null}
                  {serial === null ? null : <><br />{rich("counter.history.serial", { n: serial.slice(-4) })}</>}
                  <br />
                  {f.dayOf(String(since)) === today ? t("counter.history.today") : t("counter.history.since", { d: shortMonth(locale, f.dayOf(String(since))) })}
                </p>
              </div>
              <Facts port={port} title={t("fields.ofItem")} fields={h.fields} values={h.values.filter((v) => String(v["item_id"]) === String(item["id"]))} owner={{ item_id: String(item["id"]) }} writes={writes} />
              {counter && person !== null ? <Btn kind="main" size="big" wide icon="plus" onClick={() => begin(port, personOf(person, jobs.length), [emptyItem({ itemId: String(item["id"]), title: str(item["public_name"]), kindId: String(item["kind_id"]), colour: str(item["colour"]) })])}>{t("counter.history.dropOff")}</Btn> : null}
            </div>
          </Card>
          {sight.length > 0 ? (
            <Card title={t("counter.history.sight")}>
              <div className="col">
                <p>{t("counter.history.sightSub")}</p>
                {sight.slice(0, 5).map(({ d, job }) => {
                  const done = later(d["title"], job);
                  return (
                    <div key={String(d["id"])} className="row top_">
                      <UrgencyChip urgency={(str(d["urgency"]) ?? "notice") as "safety" | "soon" | "notice"} />
                      <span>{str(d["title"])}<br /><span className="mut">{done === null ? t("counter.history.stillOpen") : t("counter.history.doneOn", { n: String(done["number"]) })}</span></span>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
