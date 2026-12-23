/** The country's public holidays, to tick those the shop closes on. None is assumed: a day nobody ticks is a day like any other. */
import { useState } from "react";

import { useSaving } from "../../components/saving.tsx";
import { Btn, Card, Tick } from "../../components/ui.tsx";
import { holidaysAhead } from "../../data/holidays.ts";
import { str, yes, type Row } from "../../data/rows.ts";
import { dayIn } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { StaffPort } from "../../staff/ports/setup.ts";
import { changed, tell } from "../../staff/state.ts";
import { Wrong } from "./parts.tsx";

export function PublicHolidays({ port, country, days }: { port: StaffPort; country: string | null; days: readonly Row[] }) {
  const { t } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const [on, setOn] = useState<readonly string[]>([]);
  const today = dayIn(new Date(port.now()).toISOString(), port.zone());
  const shut = (day: string) => days.some((d) => yes(d["active"]) && (str(d["from_on"]) ?? "").slice(0, 10) <= day && (str(d["to_on"]) ?? "").slice(0, 10) >= day);
  const offered = holidaysAhead(country, today).filter(({ day }) => !shut(day));
  if (offered.length === 0) return null;
  const picked = offered.filter(({ day }) => on.includes(day));
  const save = () =>
    void saving.run(async () => {
      for (const { day, key } of picked) {
        // A second try after a lost answer finds the days that are closed already.
        const there = (await port.rows("closures", { where: [{ column: "from_on", op: "eq", value: day }] })).some((d) => yes(d["active"]));
        if (!there) await port.save("closures", { from_on: day, to_on: day, reason: t(`setup.holiday.${key}`) });
      }
      setOn([]);
      changed();
      tell(t("setup.closed.saved"));
    });
  return (
    <Card title={t("setup.holidays.title")}>
      <p className="mut su-lead">{t("setup.holidays.sub")}</p>
      <div className="col">
        {offered.map(({ day, key }) => <Tick key={day} on={on.includes(day)} onChange={(yes_) => setOn(yes_ ? [...on, day] : on.filter((d) => d !== day))} label={t(`setup.holiday.${key}`)} sub={f.dayYear(day)} />)}
      </div>
      <div className="row wrap su-gap">
        <Btn kind="main" icon="check" busy={saving.busy} disabled={picked.length === 0} onClick={save}>{t("setup.holidays.close")}</Btn>
        <Btn kind="quiet" onClick={() => setOn(picked.length === offered.length ? [] : offered.map((o) => o.day))}>{t(picked.length === offered.length ? "setup.holidays.none" : "setup.holidays.all")}</Btn>
      </div>
      <Wrong saving={saving} />
    </Card>
  );
}
