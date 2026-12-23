/** What went out to customers and what did not get there. Adminium writes and sends them; here somebody sees that it did. */
import { useState } from "react";

import { Tag } from "../../components/job.tsx";
import { Loading, NotRead } from "../../components/States.tsx";
import { Btn, Card, Chip, Empty, Icon, Segments, type IconName, type Tone } from "../../components/ui.tsx";
import { byId, str, type Row } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { EN } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { ScreenProps } from "../../app/staffScreens.ts";
import { Page } from "../../staff/Frame.tsx";
import { kindOf } from "../../staff/ports/calls.ts";
import { readMessages } from "../../staff/ports/counter.ts";
import { changed, goStaff, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";
import { Failed, useEvery, useSaving } from "./parts.tsx";

const STATE = { queued: ["clock", "n"], held: ["circle-pause", "n"], sent: ["check", "pos"], failed: ["circle-x", "danger"], skipped: ["minus", "warn"] } as const satisfies Record<string, readonly [IconName, Tone]>;
type State = keyof typeof STATE;

/** The kinds that lead to the customer's page: for any other, "Send the link again" would send something else. */
const WITH_LINK: readonly string[] = ["received", "approve", "approve_reminder", "approve_again", "waiting", "day_moved", "ready", "left_1", "left_2", "left_3", "shop_writes", "link_again"];
/** Why a message did not go, in words somebody at the counter can act on. */
export function whyOf(m: Row): MessageKey {
  if (m["called"] === true || m["called"] === 1) return "counter.messages.why.called";
  const [error, skipped] = [str(m["error"]) ?? "", str(m["skip_reason"])];
  if (skipped === "by-hand") return "counter.messages.why.hand";
  if (skipped !== null || m["text_reason"] === "no-longer-needed") return "counter.messages.why.late";
  if (/^(Sample data|A reserved address)/.test(error)) return "counter.messages.why.sample";
  if (String(m["kind"]).endsWith("_text")) return str(m["to_address"]) === null ? "counter.messages.why.number" : "counter.messages.why.texts";
  return str(m["to_address"]) === null ? "counter.messages.why.address" : "counter.messages.why.other";
}

export default function Messages({ port }: ScreenProps) {
  const { t } = useI18n();
  const f = useFormat();
  const version = useStaff((s) => s.version);
  const [show, setShow] = useState<"all" | "trouble">("all");
  const [on, setOn] = useState("");
  const saving = useSaving();
  const read = useAsync(async () => {
    const list = await readMessages(port, show === "trouble");
    const ids = (column: string) => [...new Set(list.map((m) => str(m[column])).filter((x): x is string => x !== null))];
    const [drops, jobs, people] = await Promise.all([port.rows("drop_offs", { where: [{ column: "id", op: "in", value: ids("drop_off_id") }] }), port.rows("jobs", { where: [{ column: "id", op: "in", value: ids("job_id") }] }), port.rows("people", { where: [{ column: "id", op: "in", value: ids("person_id") }] })]);
    return { list, drops: byId(drops), jobs: byId(jobs), people: byId(people) };
  }, [port, show, version]);
  useEvery(30_000, read.reload);
  const nameOf = (m: Row): string => {
    const key = `counter.msg.${kindOf(m)}`;
    return key in EN ? t(key as MessageKey) : String(m["kind"]);
  };
  const again = (m: Row) => {
    setOn(String(m["id"]));
    void saving.run(async () => {
      await port.update("jobs", String(m["job_id"]), { link_again_at: new Date(port.now()).toISOString() });
      tell(t("counter.messages.again"));
      changed();
    });
  };
  return (
    <Page className="c-messages" title={t("counter.messages.title")} actions={<Segments label={t("counter.messages.show")} value={show} onPick={setShow} list={[{ value: "all", label: t("counter.messages.all") }, { value: "trouble", label: t("counter.messages.trouble") }]} />}>
      {read.status === "error" ? <NotRead error={read.error} onRetry={read.reload} /> : read.status === "loading" ? <Loading /> : read.value.list.length === 0 ? <Empty>{t(show === "all" ? "counter.messages.none" : "counter.messages.noTrouble")}</Empty> : (
        <Card>
          <ul className="c-lines">
            {read.value.list.map((m) => {
              const id = String(m["id"]);
              const job = read.value.jobs.get(String(m["job_id"]));
              const [icon, tone] = STATE[m["state"] as State];
              const trouble = m["state"] === "failed" || m["state"] === "skipped";
              const to = str(m["to_address"]);
              const name = str(read.value.people.get(String(m["person_id"]))?.["name"]) ?? str(read.value.drops.get(String(m["drop_off_id"]))?.["new_name"]) ?? str(job?.["customer_short"]);
              const link = WITH_LINK.includes(kindOf(m));
              return (
                <li key={id} className="c-msg">
                  <Icon name={String(m["kind"]).endsWith("_text") ? "message-square" : "mail"} size={22} />
                  <span className="grow">
                    <b>{nameOf(m)}</b>
                    <span className="mut">{name === null ? null : <bdi>{name}</bdi>}{name === null || to === null ? null : ", "}{to === null ? null : <bdi>{to}</bdi>}</span>
                    {trouble ? <span className="c-warn">{t(whyOf(m))}</span> : null}
                    {on === id ? <Failed saving={saving} /> : null}
                  </span>
                  {job === undefined ? null : <button type="button" className="c-link" onClick={() => goStaff("job", String(job["id"]))}><Tag no={String(job["number"])} /></button>}
                  <span className="mut c-late">{f.when(String(m["sent_at"] ?? m["due_at"] ?? m["created_at"]))}</span>
                  <Chip tone={tone} icon={icon}>{t(`counter.messages.${m["state"] as State}`)}</Chip>
                  {trouble && link && job !== undefined && !["collected", "left_behind", "voided"].includes(String(job["state"])) ? <Btn busy={saving.busy && on === id} onClick={() => again(m)}>{t("counter.messages.sendLink")}</Btn> : null}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </Page>
  );
}
