/** Whose sign-in is whose name: somebody new says which one is theirs, and whoever runs the shop says yes to it. */
import { useEffect, useState } from "react";

import "./setup.css";

import { Offline, Refused } from "../../components/States.tsx";
import { useKept, useSaving } from "../../components/saving.tsx";
import { Btn, Card, Empty, Initials, Say, TextField } from "../../components/ui.tsx";
import { idOf, str, yes } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { refresh } from "../../staff/enter.ts";
import type { StaffPort } from "../../staff/port.ts";
import { freeNames, nameTiedTo, putMyself, readMyself, readWishes, sayNo, sayYes, takeBack, tieMe, wishFor, WishGone } from "../../staff/ports/signin.ts";
import { changed, tell, useStaff } from "../../staff/state.ts";
import { useAsync } from "../../state/useAsync.ts";

/** Somebody else says yes on another device: looked for this often. */
const AGAIN = 20_000;
function useEvery(run: () => void, on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    const id = setInterval(run, AGAIN);
    return () => clearInterval(id);
  }, [run, on]);
}

/** "Which name is yours?", for whoever is signed in and stands behind no name of the team. Nothing for everybody else. */
export function ThisIsMe({ port }: { port: StaffPort }) {
  const { t } = useI18n();
  const me = port.me();
  const { team: shown, version } = useStaff((s) => s);
  const known = nameTiedTo(shown, me.id) !== null;
  const saving = useSaving();
  const [on, setOn] = useState("");
  const [own, setOwn] = useState(me.name);
  const read = useAsync(() => (known ? Promise.resolve(null) : readMyself(port)), [port, known, version]);
  const now = read.status === "ready" ? read.value : null;
  useEvery(read.reload, now !== null && now.wish !== null);
  const mine = now === null ? null : nameTiedTo(now.team, me.id);
  useEffect(() => {
    if (mine !== null && yes(mine["active"])) void refresh(port);
  }, [mine, port]);
  if (known || me.role === null) return known && !yes(nameTiedTo(shown, me.id)!["active"]) ? <Empty>{t("setup.who.left")}</Empty> : null;
  if (read.status === "error") return <Offline onRetry={read.reload} />;
  if (now === null || mine !== null) return null;
  const direct = me.can("staff", "update");
  const press = (key: string, work: () => Promise<void>, said?: string) => {
    setOn(key);
    void saving.run(async () => {
      await work();
      if (direct) await refresh(port);
      else changed();
      if (said !== undefined) tell(said);
    });
  };
  const wrong = saving.failed ? <Refused error={saving.error}>{t("setup.who.quicker")}</Refused> : null;
  const wished = now.wish === null ? undefined : now.team.find((p) => idOf(p["id"]) === idOf(now.wish!["staff_id"]));
  if (now.wish !== null && wished !== undefined && idOf(wished["user_id"]) === null)
    return (
      <>
        <Say tone="info" icon="hourglass" title={t("setup.who.asked", { n: str(wished["name"]) ?? "" })} act={<Btn busy={saving.busy} onClick={() => press("back", () => takeBack(port, now.wish!))}>{t("setup.who.notMe")}</Btn>}>
          {t("setup.who.askedSub")}
        </Say>
        {wrong}
      </>
    );
  const free = freeNames(now.team);
  if (free.length === 0 && !direct) return <Empty>{t("setup.who.noName", { n: me.name })}</Empty>;
  return (
    <Card title={t("setup.who.title")}>
      <p className="mut su-lead">{t(direct ? "setup.who.direct" : "setup.who.sub", { n: me.name })}</p>
      {free.length === 0 ? null : (
        <ul className="su-list su-names">
          {free.map((p) => {
            const [id, name] = [String(p["id"]), str(p["name"]) ?? ""];
            return (
              <li key={id}>
                <Initials name={name} size={40} />
                <span className="grow"><b><bdi>{name}</bdi></b>{str(p["role_note"]) === null ? null : <span className="hint">{str(p["role_note"])}</span>}</span>
                <Btn size="glove" icon="user-check" busy={saving.busy && on === id} aria-label={`${t("setup.who.me")}: ${name}`} onClick={() => press(id, () => (direct ? tieMe(port, id) : wishFor(port, id)), direct ? t("setup.who.tied", { n: name }) : undefined)}>{t("setup.who.me")}</Btn>
              </li>
            );
          })}
        </ul>
      )}
      {direct ? (
        <div className="su-own">
          <TextField label={t(free.length === 0 ? "setup.who.own" : "setup.who.ownOr")} value={own} maxLength={120} onChange={(e) => setOwn(e.target.value)} />
          <Btn size="glove" icon="user-plus" busy={saving.busy && on === "own"} disabled={own.trim() === ""} onClick={() => press("own", () => putMyself(port, own), t("setup.who.tied", { n: own.trim() }))}>{t("setup.who.add")}</Btn>
        </div>
      ) : null}
      {wrong}
    </Card>
  );
}

/** Who says that a name is theirs, for whoever may say yes to it. Nothing while nobody waits. */
export function TeamWishes({ port }: { port: StaffPort }) {
  const { t } = useI18n();
  const { can } = port.me();
  const version = useStaff((s) => s.version);
  const saving = useSaving();
  const [on, setOn] = useState("");
  const read = useKept(useAsync(() => readWishes(port), [port, version]));
  useEvery(read.reload, can("staff", "update"));
  if (read.status !== "ready" || (read.value.length === 0 && !saving.failed)) return null;
  const press = (key: string, work: () => Promise<void>, said?: string) => {
    setOn(key);
    void saving.run(async () => {
      try {
        await work();
      } catch (error) {
        // What the page showed is not so any more: shown as it is now, with the reason.
        read.reload();
        throw error;
      }
      await refresh(port);
      if (said !== undefined) tell(said);
    });
  };
  return (
    <Card title={t("setup.wish.title")}>
      <p className="mut su-lead">{t("setup.wish.sub")}</p>
      <ul className="su-list su-names">
        {read.value.map(({ row, who, mail, name, taken }) => {
          const id = String(row["id"]);
          return (
            <li key={id}>
              <span className="grow">
                <b>{t("setup.wish.says", { who, n: name })}</b>
                <span className="hint">{mail === null ? t("setup.wish.noMail") : t("setup.wish.mail", { a: mail })}</span>
                {taken ? <span className="hint">{t("setup.wish.taken")}</span> : null}
              </span>
              {taken ? null : <Btn size="glove" icon="user-check" busy={saving.busy && on === `y${id}`} aria-label={`${t("setup.wish.yes")}: ${who}, ${name}`} onClick={() => press(`y${id}`, () => sayYes(port, row), t("setup.wish.done", { n: name }))}>{t("setup.wish.yes")}</Btn>}
              <Btn size="glove" kind="quiet" busy={saving.busy && on === `n${id}`} aria-label={`${t(taken ? "setup.wish.away" : "setup.wish.no")}: ${who}, ${name}`} onClick={() => press(`n${id}`, () => sayNo(port, row))}>{t(taken ? "setup.wish.away" : "setup.wish.no")}</Btn>
            </li>
          );
        })}
      </ul>
      {saving.failed ? (saving.error instanceof WishGone ? <Say tone="danger" icon="circle-x" title={t("setup.wish.gone")} /> : <Refused error={saving.error}>{t("setup.wish.other")}</Refused>) : null}
    </Card>
  );
}
/** Both, for a page everybody opens. The owner of the whole Adminium may well not work here, and is asked under Settings only. */
export const SignIns = ({ port }: { port: StaffPort }) => (
  <>
    <TeamWishes port={port} />
    {port.me().role === "owner" ? null : <ThisIsMe port={port} />}
  </>
);
