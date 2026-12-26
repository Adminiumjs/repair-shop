/** When the shop is open: the week, the days it is closed, and the hours in words as customers read them. */
import { useState } from "react";

import type { ScreenProps } from "../../app/staffScreens.ts";
import { Loading, NotRead } from "../../components/States.tsx";
import { useSaving } from "../../components/saving.tsx";
import { Btn, Card, Empty, IconBtn, TextField } from "../../components/ui.tsx";
import { str, yes, type Row } from "../../data/rows.ts";
import { dayIn } from "../../i18n/format.ts";
import { useI18n } from "../../i18n/index.tsx";
import { languageOfCountry } from "../../i18n/locale.ts";
import { useFormat } from "../../i18n/useFormat.tsx";
import { Page } from "../../staff/Frame.tsx";
import { refusalOf } from "../../staff/port.ts";
import { clockIn, faultOf, hoursInWords, hoursOf, readSettings, saveHours, saveSettings, type DayHours, type StaffPort } from "../../staff/ports/setup.ts";
import { changed, goStaff, tell } from "../../staff/state.ts";
import { dayName, HoursRows, onEnter, refresh, useShop, Wrong } from "./parts.tsx";
import { PublicHolidays } from "./PublicHolidays.tsx";

function Closed({ port, days }: { port: StaffPort; days: readonly Row[] }) {
  const { t } = useI18n();
  const f = useFormat();
  const saving = useSaving();
  const today = dayIn(new Date(port.now()).toISOString(), port.zone());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const until = to === "" ? from : to;
  const twin = days.some((d) => str(d["from_on"])?.slice(0, 10) === from && str(d["to_on"])?.slice(0, 10) === until);
  const add = () => {
    setTried(true);
    if (from === "" || until < from) return;
    void saving.run(async () => {
      // The same days again are the same closed days: a second try after a lost answer finds them there.
      const there = (await port.rows("closures", { where: [{ column: "from_on", op: "eq", value: from }] })).some((d) => str(d["to_on"])?.slice(0, 10) === until && yes(d["active"]));
      if (!there) await port.save("closures", { from_on: from, to_on: until, reason: str(reason) });
      setFrom(""); setTo(""); setReason(""); setTried(false);
      changed();
      tell(t("setup.closed.saved"));
    });
  };
  const takeAway = (id: string) => void saving.run(async () => {
    await port.remove("closures", id).catch((error: unknown) => {
      if (refusalOf(error)?.status !== 404) throw error;
    });
    changed();
  });
  const coming = days.filter((d) => yes(d["active"]) && (str(d["to_on"]) ?? "").slice(0, 10) >= today).sort((a, b) => String(a["from_on"]).localeCompare(String(b["from_on"])));
  return (
    <Card title={t("setup.closed.title")}>
      <p className="mut su-lead">{t("setup.closed.sub")}</p>
      {coming.length === 0 ? <Empty>{t("setup.closed.none")}</Empty> : (
        <ul className="su-list">
          {coming.map((d) => {
            const [a, b] = [str(d["from_on"])!.slice(0, 10), str(d["to_on"])!.slice(0, 10)];
            const span = a === b ? f.dayYear(a) : `${f.dayYear(a)} – ${f.dayYear(b)}`;
            return (
              <li key={String(d["id"])}>
                <span className="grow"><b>{span}</b>{str(d["reason"]) === null ? null : <span className="hint">{str(d["reason"])}</span>}</span>
                <IconBtn icon="trash-2" quiet label={t("setup.closed.away", { d: span })} onClick={() => takeAway(String(d["id"]))} />
              </li>
            );
          })}
        </ul>
      )}
      <div className="su-days">
        <TextField type="date" label={t("setup.closed.from")} value={from} min={today} error={tried && from === "" ? t("setup.closed.noDay") : undefined} onChange={(e) => setFrom(e.target.value)} />
        <TextField type="date" label={t("setup.closed.to")} value={to} min={from === "" ? today : from} hint={t("setup.closed.toSub")} error={tried && from !== "" && until < from ? t("setup.closed.order") : undefined} onChange={(e) => setTo(e.target.value)} />
        <TextField label={t("setup.closed.reason")} value={reason} maxLength={160} onChange={(e) => setReason(e.target.value)} />
        <Btn icon="plus" busy={saving.busy} disabled={twin && from !== ""} onClick={add}>{t("setup.closed.add")}</Btn>
      </div>
      <Wrong saving={saving} />
    </Card>
  );
}

function Week({ port, rows, closures, shop }: { port: StaffPort; rows: readonly Row[]; closures: readonly Row[]; shop: Row | null }) {
  const { t, locale } = useI18n();
  const saving = useSaving();
  const [hours, setHours] = useState<DayHours[]>(() => hoursOf(rows));
  const inWords = (h: readonly DayHours[]) => hoursInWords(h, (d) => dayName(languageOfCountry(str(shop?.["country"])) ?? locale, d, "short"));
  const saidNow = str(shop?.["hours_text"]) ?? "";
  // Words nobody wrote by hand follow the hours.
  const follows = saidNow === "" || saidNow === inWords(hoursOf(rows));
  const [words, setWords] = useState<string | null>(null);
  const text = words ?? (follows ? inWords(hours) : saidNow);
  const bad = hours.some((d) => faultOf(d) !== null);
  const plain = (h: readonly DayHours[]) => JSON.stringify(h.map((d) => [d.open, clockIn(d.opens), clockIn(d.closes)]));
  const dirty = rows.length === 0 || plain(hours) !== plain(hoursOf(rows)) || ((words !== null || saidNow !== "") && text !== saidNow);
  const save = () => void saving.run(async () => {
    await saveHours(port, hours);
    if (text !== saidNow) await saveSettings(port, { hours_text: str(text) });
    await refresh(port);
    setWords(null);
    tell(t("setup.hours.saved"));
  });
  return (
    <Page className="su" title={t("setup.hours.title")} onBack={() => goStaff("setup", "overview")} act={dirty ? <><span role="status">{bad ? t("setup.hours.look") : t("setup.hours.open")}</span><span className="grow" /><Btn size="big" kind="main" className="su-go" busy={saving.busy} disabled={bad} onClick={save}>{t("setup.hours.save")}</Btn></> : undefined}>
      <div className="su-two">
        <div className="col" onKeyDown={onEnter(() => { if (dirty) save(); })}>
          <Wrong saving={saving} onRetry={save} />
          <p className="mut">{t("setup.hours.sub")}</p>
          <HoursRows hours={hours} onChange={setHours} />
          <Card title={t("setup.hours.words")}>
            <TextField label={t("setup.hours.wordsLabel")} value={text} maxLength={300} hint={t("setup.hours.wordsSub")} onChange={(e) => setWords(e.target.value)} />
            {words === null && follows ? null : text === inWords(hours) ? null : <Btn kind="quiet" icon="refresh-cw" onClick={() => setWords(inWords(hours))}>{t("setup.hours.again")}</Btn>}
          </Card>
        </div>
        <div className="col">
          <Closed port={port} days={closures} />
          <PublicHolidays port={port} country={str(shop?.["country"])} days={closures} />
        </div>
      </div>
    </Page>
  );
}

export default function Hours({ port }: ScreenProps) {
  const { t } = useI18n();
  const read = useShop(async () => {
    const [rows, closures, shop] = await Promise.all([port.rows("opening_hours"), port.rows("closures"), readSettings(port)]);
    return { rows, closures, shop };
  });
  if (read.status !== "ready") return <Page className="su" title={t("setup.hours.title")} onBack={() => goStaff("setup", "overview")}>{read.status === "loading" ? <Loading /> : <NotRead error={read.error} onRetry={read.reload} />}</Page>;
  return <Week port={port} {...read.value} />;
}
