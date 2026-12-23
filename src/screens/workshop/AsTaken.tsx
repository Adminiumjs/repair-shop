/** At the drop-off: how the item came in, as it was written down and photographed at the counter. */
import { Card, Mono } from "../../components/ui.tsx";
import { num, str, wordsIn, type Row } from "../../data/rows.ts";
import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { StaffPort } from "../../staff/port.ts";
import type { JobRead } from "../../staff/ports/workshop.ts";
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
  const { t, rich, locale } = useI18n();
  const f = useFormat();
  const { job, asTaken, marks, stays, answers } = read;
  const [limit, fee] = [num(job["limit_amount"]), num(job["check_fee_agreed"])];
  const said = (a: Row): string => {
    const answer = str(a["answer"]) ?? "";
    if (answer === "yes" || answer === "no") return t(`common.${answer}`);
    const picked = a["choices"] as Row[] | undefined;
    return wordsIn(picked?.find((c) => c["key"] === answer)?.["label"], locale) || answer;
  };
  return (
    <Card title={t("workshop.taken")}>
      <div className="col">
        {asTaken.length === 0 ? <p className="mut">{t("workshop.taken.noPhotos")}</p> : <Strip urls={asTaken.map((p) => port.fileUrl(p)).filter((u) => u !== null)} mine={[]} />}
        {marks.length === 0 ? <p className="mut">{t("counter.damage.none")}</p> : <Marks marks={marks} />}
        {answers.length === 0 ? null : (
          <dl className="ws-asks">
            {answers.map((a) => <div key={String(a["id"])}><dt>{wordsIn(a["text"], locale)}</dt><dd><bdi>{said(a)}</bdi></dd></div>)}
          </dl>
        )}
        {stays.length === 0 ? null : <p>{t("counter.slip.stays")}: <b>{stays.map((s) => str(s["what"])).join(", ")}</b></p>}
        {limit === null ? null : <p>{rich("workshop.taken.limit", { s: <Mono>{f.money(limit)}</Mono> })}</p>}
        {fee === null || fee === 0 ? null : <p>{rich("workshop.taken.fee", { s: <Mono>{f.money(fee)}</Mono> })}</p>}
      </div>
    </Card>
  );
}
