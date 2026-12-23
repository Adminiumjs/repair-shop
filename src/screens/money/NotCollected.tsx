/** What nobody came for, the longest first. A reminder is one press; nothing here is ever sold or thrown away. */
import { useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Tag } from "../../components/job.tsx";
import { Failed, useEvery, useKept, useSaving } from "../../components/saving.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Chip, Empty, Go, Mono, Say } from "../../components/ui.tsx";
import { byId, num, str, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { today } from "../../staff/ports/counter.ts";
import { reachOf, readShelf, remindersOn, returnedOf, writeNotice, type LeftCase } from "../../staff/ports/money.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { daysSince } from "../counter/parts.tsx";
import { reminderFor } from "./letters.ts";
import { Picture, wordsFor } from "./parts.tsx";

export default function NotCollected({ port }: ScreenProps) {
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const { shop, version } = useStaff((s) => s);
  const read = useKept(useAsync(async () => {
    const [shelf, kinds] = await Promise.all([readShelf(port, shop), port.rows("kinds")]);
    return { ...shelf, kinds: byId(kinds) };
  }, [port, shop, version]));
  useEvery(120_000, read.reload);
  const saving = useSaving();
  const [at, setAt] = useState<string | null>(null);
  const title = t("money.notcollected.title");
  if (read.status === "error") return <Page title={title}><NotRead error={read.error} onRetry={read.reload} /></Page>;
  if (read.status === "loading") return <Page title={title}><Loading /></Page>;
  const { cases, fresh, people, kinds } = read.value;
  const day = today(port);
  const on = remindersOn(shop);
  const mayRemind = port.me().can("left_notices", "create");
  const remind = (c: LeftCase) => {
    const id = String(c.left["id"]);
    setAt(id);
    void saving.run(async () => {
      const theirs = await wordsFor(c.job, locale);
      await writeNotice(port, id, { kind: "reminder", way: "mail", body: reminderFor(c, shop, theirs, port), owed: c.owed });
      tell(t("money.left.reminded", { who: str(c.person?.["name"]) ?? "" }));
      changed();
    });
  };
  return (
    <Page className="mo-page" title={title} sub={cases.length === 0 ? undefined : t("money.left.longest")}>
      {on ? null : <Say tone="warn" icon="bell-off" title={t("money.left.off")} act={port.me().can("settings", "update") ? <Btn onClick={() => goStaff("settings")}>{t("money.left.switchOn")}</Btn> : undefined}>{t("money.left.offSub")}</Say>}
      <Failed saving={saving} />
      {cases.length === 0 ? <Card><Empty><b className="mo-h2">{t("money.left.none")}</b><br />{t("money.left.noneSub", { n: num(shop["collect_after_days_2"]) ?? 30 })}</Empty></Card> : (
        <ul className="mo-shelf">
          {cases.map((c) => {
            const id = String(c.left["id"]);
            const who = str(c.person?.["name"]) ?? str(c.job["customer_short"]) ?? "";
            const reach = reachOf(c.person);
            const back = returnedOf(c);
            const [last] = c.notices;
            const done = c.notices.some((n) => n.kind === "reminder" && n.at.slice(0, 10) === day);
            return (
              <li key={id} className="card mo-left">
                <div className="mo-days"><b>{daysSince(f.dayOf(String(c.job["ready_at"])), day)}</b><span className="sub">{t("money.left.days")}</span></div>
                <div className="row mo-itemhead">
                  <Picture port={port} job={c.job} item={c.item} kind={kinds.get(String(c.job["kind_id"]))} w={88} h={66} />
                  <div className="mo-what">
                    <div className="row wrap"><Tag no={String(c.job["number"])} /><Marks left={c.left} /></div>
                    <b>{str(c.job["public_title"])}</b>
                    <span className="sub"><bdi>{who}</bdi>, {rich("money.since", { d: <>{f.day(String(c.job["ready_at"]))}</> })}</span>
                  </div>
                </div>
                <div className="mo-told">
                  {back !== null ? <><b className="mo-warn">{rich("money.left.returned", { d: <>{f.day(back.at)}</> })}</b><br />{t("money.left.returnedSub")}</> : reach === "none" ? <><b className="mo-warn">{t("money.left.noContact")}</b><br />{t("money.left.noContactSub")}</> : (
                    <>
                      {last === undefined ? t("money.left.noneSent") : rich(c.notices.length === 1 ? "money.left.sent1" : "money.left.sent", { n: c.notices.length, d: <>{f.day(last.at)}</> })}
                      <br />
                      <span className="mut">{c.next !== null ? rich("money.left.next", { d: <>{f.day(c.next)}</> }) : reach === "phone" ? rich("money.left.call", { p: str(c.person?.["phone"]) ?? "" }) : on ? t("money.left.noMore") : null}</span>
                    </>
                  )}
                </div>
                <div className="mo-owed">{c.owed > 0 ? <><span className="sm sub">{t("money.left.owed")}</span><Mono>{f.money(c.owed)}</Mono></> : <span className="sub">{t("money.left.nothing")}</span>}</div>
                <div className="row wrap mo-doing">
                  <Btn size="glove" aria-label={t("money.left.openNo", { n: String(c.job["number"]) })} onClick={() => goStaff("leftitem", id)}>{t("money.left.open")}</Btn>
                  {mayRemind && reach === "mail" ? <Btn size="glove" icon={done ? "check" : "bell"} aria-label={t(done ? "money.left.doneNo" : "money.left.remindNo", { n: String(c.job["number"]) })} busy={saving.busy && at === id} disabled={done || yes(c.left["disputed"])} onClick={() => remind(c)}>{t(done ? "money.left.done" : "money.left.remind")}</Btn> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Card title={t("money.left.fresh")}>
        {fresh.length === 0 ? <p className="mut">{t("money.left.freshNone")}</p> : (
          <ul>
            {fresh.map((j) => (
              <li key={String(j["id"])}>
                <Go className="row wrap mo-bill" href={`handover/${String(j["id"])}`} onGo={() => goStaff("handover", String(j["id"]))}>
                  <Tag no={String(j["number"])} />
                  <span className="grow"><b>{str(j["public_title"])}</b>, <bdi>{str(people.get(String(j["person_id"]))?.["name"]) ?? str(j["customer_short"])}</bdi></span>
                  <span className="mut">{rich("money.since", { d: <>{f.day(String(j["ready_at"]))}</> })}</span>
                  {(num(j["to_bill"]) ?? 0) > 0 ? <Mono>{f.money(num(j["to_bill"]) ?? 0)}</Mono> : null}
                </Go>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}
/** What must be known before anything is done with it. */
export function Marks({ left }: { left: Row }) {
  const { t } = useI18n();
  const owner = str(left["owner_is"]) ?? "own";
  return (
    <>
      {owner === "leased" ? <Chip tone="warn" icon="key-round">{t("money.left.leased")}</Chip> : owner === "someone_else" ? <Chip tone="warn" icon="users-round">{t("money.left.other")}</Chip> : null}
      {yes(left["has_data"]) ? <Chip tone="warn" icon="hard-drive">{t("money.left.data")}</Chip> : null}
      {yes(left["disputed"]) ? <Chip tone="danger" icon="scale">{t("money.left.disputed")}</Chip> : null}
    </>
  );
}
