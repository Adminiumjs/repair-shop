/**
 * The scan field: a label's code from a hand scanner (which types, and ends with Enter), or a name, number or phone typed
 * in. `on` a page that is there to be scanned at, whatever is typed goes into it, wherever the page was last touched.
 */
import { useEffect, useRef } from "react";

import { useI18n } from "../i18n/index.tsx";
import { useMedia } from "../state/useMedia.ts";
import { classes, Icon } from "./ui.tsx";

const TYPED_INTO = "input, textarea, select, [contenteditable]";
export function ScanField({ value, onChange, onEnter, big = false, listen = false, label }: { value: string; onChange: (text: string) => void; onEnter: (text: string) => void; big?: boolean; listen?: boolean; label?: string }) {
  const { t } = useI18n();
  // The whole hint has no room on a phone; the field is still called by it.
  const phone = useMedia("(max-width: 559px)");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!listen) return;
    const key = (e: KeyboardEvent) => {
      const at = document.activeElement;
      // The space bar presses the button it is on, and no code begins with one.
      if (e.key.length !== 1 || e.key === " " || e.ctrlKey || e.metaKey || e.altKey || (at !== null && at.matches(TYPED_INTO)) || document.querySelector('[role="dialog"]') !== null) return;
      // The key that arrives now still lands in the field it finds itself in.
      field.current?.focus();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [listen]);
  return (
    <form
      role="search"
      aria-label={label ?? t(big ? "staff.scanBig" : "staff.scan")}
      className={classes("scan", big && "big")}
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim() !== "") onEnter(value.trim());
      }}
    >
      <Icon name="scan-barcode" size={big ? 34 : 20} />
      <input ref={field} type="search" autoComplete="off" spellCheck={false} aria-label={label ?? t("staff.scanBig")} placeholder={big && !phone ? (label ?? t("staff.scanBig")) : t("staff.scan")} value={value} onChange={(e) => onChange(e.target.value)} />
    </form>
  );
}
