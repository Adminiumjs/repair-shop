/** Damage nobody saw at the drop-off: with the day and who saw it, beside what the customer signed and never in it. */
import { useRef, useState } from "react";

import { Sheet } from "../../components/Sheet.tsx";
import { Btn, TextArea } from "../../components/ui.tsx";
import { str, type Row } from "../../data/rows.ts";
import { useI18n } from "../../i18n/index.tsx";
import { useFormat } from "../../i18n/useFormat.tsx";
import type { StaffPort } from "../../staff/port.ts";
import { seenLater } from "../../staff/ports/counter.ts";
import { refsIn } from "../../staff/ports/workshop.ts";
import { changed } from "../../staff/state.ts";
import { Failed, shrink, useSaving } from "../counter/parts.tsx";
import { PhotoButton, Strip } from "./parts.tsx";

export function LaterList({ port, rows }: { port: StaffPort; rows: readonly Row[] }) {
  const { comma, colon } = useI18n();
  const f = useFormat();
  if (rows.length === 0) return null;
  return (
    <ul className="col">
      {rows.map((x) => (
        <li key={String(x["id"])} className="col tight_">
          <span><b>{f.day(String(x["created_at"]))}{str(x["by_name"]) === null ? null : <>{comma}<bdi>{str(x["by_name"])}</bdi></>}</b>{colon}<bdi>{str(x["body"])}</bdi></span>
          <Strip urls={refsIn(x["photos"]).map((p) => port.fileUrl(p)).filter((u) => u !== null)} mine={[]} />
        </li>
      ))}
    </ul>
  );
}
/** The button for it, and the sheet it opens. */
export function SeeLater({ port, jobId, onSaved }: { port: StaffPort; jobId: string; onSaved?: () => void }) {
  const { t } = useI18n();
  const saving = useSaving();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const press = useRef<{ key: string; ref?: string } | null>(null);
  if (!port.me().can("findings", "create")) return null;
  const close = () => { setOpen(false); setText(""); setFile(null); press.current = null; saving.clear(); };
  const save = () =>
    void saving.run(async () => {
      press.current ??= { key: crypto.randomUUID() };
      await seenLater(port, jobId, text, file === null ? null : await shrink(file), press.current);
      close();
      changed();
      onSaved?.();
    });
  return (
    <>
      <Btn icon="eye" onClick={() => setOpen(true)}>{t("workshop.later.add")}</Btn>
      {open ? (
        <Sheet title={t("workshop.later.add")} onClose={close} foot={<div className="row mo-end"><Btn onClick={close}>{t("common.cancel")}</Btn><Btn kind="main" busy={saving.busy} disabled={text.trim() === ""} onClick={save}>{t("common.save")}</Btn></div>}>
          <p>{t("workshop.later.sub")}</p>
          <TextArea label={t("workshop.later.what")} maxLength={300} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row wrap">
            <PhotoButton onPhoto={(x) => { setFile(x); if (press.current !== null) delete press.current.ref; }}>{t(file === null ? "workshop.later.photo" : "workshop.later.other")}</PhotoButton>
            {file === null ? null : <span className="mut">{t("workshop.later.has")}</span>}
          </div>
          <Failed saving={saving} onRetry={save} />
        </Sheet>
      ) : null}
    </>
  );
}
