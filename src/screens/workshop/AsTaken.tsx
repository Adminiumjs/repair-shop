/** At the drop-off: how the item came in, as it was written down and photographed at the counter. */
import { Card, Mono } from "../../components/ui.tsx";
import { num, str, yes, type Row } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { StaffPort } from "../../staff/port.ts";
import type { JobRead } from "../../staff/ports/workshop.ts";
import { LaterList, SeeLater } from "./Later.tsx";
import { Strip } from "./parts.tsx";

/** A mark, its place first, as it was tapped at the counter. */
export function Marks({ marks }: { marks: readonly Row[] }) {
  const { t } = useI18n();
  return (
    <ul className="ws-taken">
      {marks.map((m) => <li key={String(m["id"])}><b>{str(m["place"])}</b>: {t(`counter.damage.${String(m["what"])}` as MessageKey)}</li>)}
    </ul>
  );
}
export function AsTaken({ port, read }: { port: StaffPort; read: JobRead }) {
  const { t, rich, colon, list } = useI18n();
  const f = useFormat();
  const { job, asTaken, marks, stays, later } = read;
  const [limit, fee] = [num(job["limit_amount"]), num(job["check_fee_agreed"])];
  return (
    <Card title={t("workshop.taken")}>
      <div className="col">
        {asTaken.length === 0 ? <p className="mut">{t("workshop.taken.noPhotos")}</p> : <Strip urls={asTaken.map((p) => port.fileUrl(p)).filter((u) => u !== null)} mine={[]} />}
        {marks.length === 0 ? <p className="mut">{t("counter.damage.none")}</p> : <Marks marks={marks} />}
        {stays.length === 0 ? null : <p>{t("counter.slip.stays")}{colon}<b>{list(stays.map((s) => str(s["what"]) ?? ""))}</b></p>}
        {limit === null ? null : <p>{rich("workshop.taken.limit", { s: <Mono>{f.money(limit)}</Mono> })}</p>}
        {fee === null || fee === 0 ? null : <p>{rich("workshop.taken.fee", { s: <Mono>{f.money(fee)}</Mono> })}</p>}
        {later.length === 0 ? null : <div className="col tight_"><b>{t("workshop.later")}</b><LaterList port={port} rows={later} /></div>}
        {yes(job["ended"]) ? null : <div className="row wrap"><SeeLater port={port} jobId={String(job["id"])} /></div>}
      </div>
    </Card>
  );
}
