/** Finding a job: by its number, whose it is, their phone or what it is called. One hit opens itself. */
import { useEffect, useState, type ReactNode } from "react";

import { StateChip, Tag, type JobState } from "../../components/job.tsx";
import { ScanField } from "../../components/Scan.tsx";
import { NotRead } from "../../components/States.tsx";
import { Btn, Card, Icon, Mono, Pick, Say } from "../../components/ui.tsx";
import { byId, str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { askedFor, jobOf } from "../../staff/find.ts";
import { Page } from "../../staff/Frame.tsx";
import { mayOpen } from "../../staff/nav.ts";
import { findJobs, isPhone, readRecent } from "../../staff/ports/counter.ts";
import { goStaff, staff, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { ItemPicture, paintIn, scanned } from "./parts.tsx";

const PAGE = 5;
/** A label with letters and figures in it that is none of ours. */
export const foreign = (text: string): boolean => askedFor(text).kind === "words" && /^(?=.*\d)[A-Za-z]{1,4}\d*[-_ ]?\d{3,}$/.test(text.trim());
type Show = "all" | "open" | "ready" | "older";

export default function FindJob({ port }: ScreenProps) {
  const { t, rich } = useI18n();
  const f = useFormat();
  const text = useStaff((s) => s.find);
  const me = port.me();
  const people = me.can("people", "read");
  const [asked, setAsked] = useState(text.trim());
  const [entered, setEntered] = useState(text.trim() !== "");
  const [show, setShow] = useState<Show>("all");
  const [n, setN] = useState(PAGE);
  useEffect(() => {
    const id = setTimeout(() => setAsked(text.trim()), 180);
    return () => clearTimeout(id);
  }, [text]);
  useEffect(() => setN(PAGE), [asked, show]);
  const kinds = useAsync(async () => byId(await port.rows("kinds")), [port]);
  const phoneAsBench = !people && isPhone(asked) && asked.replace(/\D/g, "").length > 4;
  const strange = foreign(asked);
  const read = useAsync(async () => {
    if (asked === "") return { open: await readRecent(port), older: [] as Row[], names: new Map<string, string>(), did: new Map<string, string>() };
    if (phoneAsBench || strange) return { open: [], older: [], names: new Map<string, string>(), did: new Map<string, string>() };
    if (askedFor(asked).kind === "job") {
      const hit = await jobOf(port, asked);
      return { open: hit === null ? [] : [hit], older: [], names: new Map<string, string>(), did: new Map<string, string>() };
    }
    return findJobs(port, asked);
  }, [port, asked]);
  const found = read.status === "ready" ? read.value : null;
  const total = found === null ? 0 : found.open.length + found.older.length;
  const only = found !== null && total === 1 && asked !== "" && asked === text.trim() ? (found.open[0] ?? found.older[0])! : null;
  const open = (j: Row, scan = false) => {
    staff.set({ find: "" });
    goStaff(scan && j["state"] === "ready" && mayOpen(me, "handover") ? "handover" : "job", String(j["id"]));
  };
  // One hit, and nobody is typing on: that is the one.
  useEffect(() => {
    if (only === null || !(entered || askedFor(asked).kind === "job")) return;
    const id = setTimeout(() => open(only, askedFor(asked).kind === "job"), 700);
    return () => clearTimeout(id);
  }, [only, entered]);

  const hit = (j: Row, running: boolean) => (
    <li key={String(j["id"])}>
      <button type="button" className="c-row c-found" onClick={() => open(j)}>
        <ItemPicture icon={str(kinds.status === "ready" ? kinds.value.get(String(j["kind_id"]))?.["icon"] : null) ?? undefined} colour={paintIn(t, j["public_title"])} w={66} h={50} />
        <Tag no={String(j["number"])} />
        <span className="grow">
          <b className="who">{str(j["public_title"])}</b>
          <span className="mut"><bdi>{(people ? found?.names.get(String(j["person_id"])) : null) ?? str(j["customer_short"])}</bdi></span>
        </span>
        {running ? <StateChip state={j["state"] as JobState} /> : <span className="mut c-late">{str(j["collected_at"]) === null ? t(`job.state.${j["state"] as JobState}`) : [found?.did.get(String(j["id"])) ?? "", t("counter.collected", { d: f.date(String(j["collected_at"])) })].filter((x) => x !== "").join(", ")}</span>}
        <Icon name="chevron-right" size={20} />
      </button>
    </li>
  );
  const many = total > 12;
  const lists = found === null ? null : {
    open: show === "older" ? [] : show === "ready" ? found.open.filter((j) => j["state"] === "ready") : found.open,
    older: show === "all" || show === "older" ? found.older : [],
  };
  const cut = <V,>(list: readonly V[]): readonly V[] => (many ? list.slice(0, n) : list);
  const says = (title: string, sub: string | null, act: ReactNode) => (
    <Card>
      <div className="c-none">
        <p className="big"><b>{title}</b> {sub}</p>
        {act}
      </div>
    </Card>
  );
  const readyN = found?.open.filter((j) => j["state"] === "ready").length ?? 0;
  return (
    <Page scans className="c-find" title={t("counter.jobs.title")}>
      <div className="c-column">
        <div>
          <ScanField
            big
            listen
            value={text}
            onChange={(v) => {
              setEntered(false);
              staff.set({ find: v });
            }}
            onEnter={(v) => {
              setEntered(true);
              setAsked(v);
              if (askedFor(v).kind !== "words") scanned(port, t)(v);
            }}
          />
          <p className="mut c-gap">{t(people ? "counter.find.hint" : "counter.find.hintBench")}</p>
        </div>
        {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : null}
        {phoneAsBench ? says(t("counter.find.phones"), t("counter.find.phonesSub"), null) : strange ? (
          <Card>
            <div className="c-none">
              <p className="big"><b>{t("counter.find.foreign")}</b> {rich("counter.find.foreignSub", { r: "R-", d: "D-" })}</p>
              <Btn size="glove" icon="scan-barcode" onClick={() => staff.set({ find: "" })}>{t("counter.find.again")}</Btn>
            </div>
          </Card>
        ) : found !== null && total === 0 && asked !== "" ? (
          says(t("counter.find.none"), people ? t("counter.find.searchPeople") : null, people ? <Btn kind="main" size="glove" icon="users-round" onClick={() => goStaff("people")}>{t("counter.find.peopleFor", { x: asked })}</Btn> : null)
        ) : null}
        {only !== null ? (
          <Say tone="info" icon="arrow-right" title={t("counter.find.one")}>{t("counter.find.oneSub")}</Say>
        ) : null}
        {many ? (
          <div className="row wrap" role="group" aria-label={t("counter.find.show")}>
            {([["all", total], ["open", found!.open.length], ["ready", readyN], ["older", found!.older.length]] as const).map(([k, count]) => <Pick key={k} on={show === k} onPick={() => setShow(k)}>{t(`counter.find.${k}`, { n: count })}</Pick>)}
          </div>
        ) : null}
        {lists !== null && lists.open.length > 0 ? (
          <Card title={t(asked === "" ? "counter.find.latest" : "counter.find.openJobs")} right={many && lists.open.length > n ? <span className="mut">{rich("counter.find.of", { a: n, n: lists.open.length })}</span> : undefined}>
            <ul className="c-lines">{cut(lists.open).map((j) => hit(j, true))}</ul>
          </Card>
        ) : null}
        {lists !== null && lists.older.length > 0 ? (
          <Card title={t("counter.find.olderJobs")} right={many && lists.older.length > n ? <Mono>{`${String(n)}/${String(lists.older.length)}`}</Mono> : undefined}>
            <ul className="c-lines">{cut(lists.older).map((j) => hit(j, false))}</ul>
          </Card>
        ) : null}
        {many && lists !== null && Math.max(lists.open.length, lists.older.length) > n ? <div><Btn size="glove" onClick={() => setN(n + 10)}>{t("counter.find.more")}</Btn></div> : null}
      </div>
    </Page>
  );
}
