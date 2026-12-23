/** The customer's own page, handed over by hand: its link is copied for a chat or a mail the shop writes itself. */
import { useEffect, useState } from "react";

import { useI18n } from "../i18n/index.tsx";
import { refusalOf, type StaffPort } from "../staff/port.ts";
import { Btn } from "./ui.tsx";

/** Whoever holds the link reads the whole page and can agree to an estimate, so it is for those who note answers themselves. */
export const mayCopyLink = (port: StaffPort): boolean => port.me().can("spoken", "create");
/** Whether customers reach their page at all; null until that is known. */
export function useOnline(port: StaffPort): boolean | null {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    let here = true;
    void port.status.open().then((is) => here && setOpen(is), () => here && setOpen(null));
    return () => void (here = false);
  }, [port]);
  return open;
}

type Done = "copied" | "byHand" | "often" | "closed" | "failed";
export function CopyPageLink({ port, dropOff }: { port: StaffPort; dropOff: string | null }) {
  const { t } = useI18n();
  const online = useOnline(port);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [link, setLink] = useState<string | null>(null);
  if (online !== true || !mayCopyLink(port) || dropOff === null) return null;
  const copy = async () => {
    setBusy(true);
    setDone(null);
    try {
      const got = link ?? (await port.status.link(dropOff)).link;
      setLink(got);
      setDone(await navigator.clipboard.writeText(got).then((): Done => "copied", (): Done => "byHand"));
    } catch (error) {
      const status = (error as { status?: unknown } | null)?.status;
      setDone(status === 429 ? "often" : refusalOf(error) !== null ? "closed" : "failed");
    }
    setBusy(false);
  };
  return (
    <div className="pagelink">
      <Btn icon={done === "copied" ? "check" : "link"} busy={busy} onClick={() => void copy()}>{t("page.copy")}</Btn>
      {done === "byHand" && link !== null ? <code dir="ltr">{link}</code> : null}
      <span role="status" className={done === null || done === "copied" || done === "byHand" ? "hint" : "err"}>{done === null ? t("page.copySub") : t(`page.${done}`)}</span>
    </div>
  );
}
