/** Somebody who works here: how the shop calls them, and what they may note on the phone. */
import { useState } from "react";

import { Sheet } from "../../components/Sheet.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, TextField, Tick } from "../../components/ui.tsx";
import { idOf, num, str, yes, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { priceIn } from "../../staff/ports/counter.ts";
import { saveMember, type StaffPort } from "../../staff/ports/setup.ts";
import { tell } from "../../staff/state.ts";
import { typed } from "../../i18n/format.ts";
import { onEnter, refresh, Wrong } from "./parts.tsx";

export function MemberSheet({ port, row, team, onClose }: { port: StaffPort; row: Row | null; team: readonly Row[]; onClose: () => void }) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  const me = port.me();
  const [name, setName] = useState(str(row?.["name"]) ?? "");
  const [note, setNote] = useState(str(row?.["role_note"]) ?? "");
  const [atCounter, setAtCounter] = useState(yes(row?.["at_counter"]));
  const [limit, setLimit] = useState(num(row?.["phone_answer_limit"]) === null ? "" : typed(num(row?.["phone_answer_limit"])!, locale));
  const [active, setActive] = useState(row === null || yes(row["active"]));
  const theirs = idOf(row?.["user_id"]);
  const [mine, setMine] = useState(theirs !== null && theirs === me.id);
  const [tried, setTried] = useState(false);
  // One sign-in stands for one person: offered while nobody else has mine, and this row no other's.
  const taken = me.id === null || team.some((p) => idOf(p["user_id"]) === me.id && p !== row) || (theirs !== null && theirs !== me.id);
  const twin = name.trim() !== "" && team.some((p) => p !== row && yes(p["active"]) && str(p["name"])?.toLowerCase() === name.trim().toLowerCase());
  const sum = priceIn(limit);
  const badLimit = limit.trim() !== "" && sum === null;
  const save = () => {
    setTried(true);
    if (name.trim() === "" || twin || badLimit) return;
    const again = saving.failed;
    void saving.run(async () => {
      await saveMember(port, { name, note, atCounter, limit: sum, active, userId: mine ? me.id : theirs === me.id ? null : theirs }, row === null ? null : String(row["id"]), again);
      await refresh(port);
      tell(t("setup.team.saved", { n: name.trim() }));
      onClose();
    });
  };
  return (
    <div className="su-enter" onKeyDown={onEnter(save)}><Sheet title={row === null ? t("setup.team.new") : (str(row["name"]) ?? "")} onClose={onClose} foot={<Btn kind="main" size="big" busy={saving.busy} onClick={save}>{t("common.save")}</Btn>}>
      <TextField label={t("setup.team.name")} value={name} maxLength={120} error={tried && name.trim() === "" ? t("setup.set.bad.required") : tried && twin ? t("setup.team.twin") : undefined} onChange={(e) => setName(e.target.value)} />
      <TextField label={t("setup.team.does")} value={note} maxLength={120} hint={t("setup.team.doesSub")} onChange={(e) => setNote(e.target.value)} />
      <Tick on={atCounter} onChange={setAtCounter} label={t("setup.team.counter")} sub={t("setup.team.counterSub")} />
      <TextField label={t("setup.team.limit")} mono className="su-short" inputMode="decimal" value={limit} hint={t("setup.team.limitSub")} error={tried && badLimit ? t("setup.set.bad.price") : undefined} onChange={(e) => setLimit(e.target.value)} />
      {taken ? null : <Tick on={mine} onChange={setMine} label={t("setup.team.me")} sub={t("setup.team.meSub")} />}
      <p className="hint">{t("setup.team.signIns")}</p>
      {row === null ? null : <Tick on={active} onChange={setActive} label={t("setup.team.active")} sub={t("setup.team.activeSub")} />}
      <Wrong saving={saving} onRetry={save} />
    </Sheet></div>
  );
}
