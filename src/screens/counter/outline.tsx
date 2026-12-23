/** The outline somebody taps where an item is damaged. Each part of it is a button too, so it works without a finger. */
import type { MouseEvent } from "react";

import type { MessageKey } from "../../i18n/en.ts";
import { useI18n } from "../../i18n/index.tsx";

export interface Spot {
  key: MessageKey;
  /** Its place on the drawing, in its own units (214 × 134). */
  x: number;
  y: number;
  w: number;
  h: number;
}
const spot = (key: MessageKey, x: number, y: number, w: number, h: number): Spot => ({ key, x, y, w, h });
const BIKE: readonly Spot[] = [spot("counter.place.backWheel", 52, 98, 56, 60), spot("counter.place.frontWheel", 158, 98, 56, 60), spot("counter.place.chain", 95, 104, 28, 30), spot("counter.place.frame", 106, 68, 46, 40), spot("counter.place.saddle", 76, 41, 34, 20), spot("counter.place.handlebar", 134, 36, 34, 24)];
const PHONE: readonly Spot[] = [spot("counter.place.screenTop", 67, 35, 58, 54), spot("counter.place.screenBottom", 67, 95, 58, 54), spot("counter.place.camera", 135, 28, 28, 34), spot("counter.place.back", 148, 84, 56, 72)];
const CAR: readonly Spot[] = [spot("counter.place.front", 34, 80, 40, 40), spot("counter.place.side", 104, 86, 80, 34), spot("counter.place.rear", 180, 80, 40, 40), spot("counter.place.windows", 104, 52, 80, 26)];
const PLAIN: readonly Spot[] = [spot("counter.place.top", 107, 24, 100, 24), spot("counter.place.left", 48, 70, 34, 60), spot("counter.place.front", 107, 70, 70, 60), spot("counter.place.right", 166, 70, 34, 60), spot("counter.place.bottom", 107, 116, 100, 24)];
export const spotsOf = (icon: string): readonly Spot[] => (icon === "bike" ? BIKE : icon === "smartphone" || icon === "laptop" ? PHONE : icon === "car" ? CAR : PLAIN);
/** The part nearest to where the outline was tapped. */
/** Every place that can be tapped, by its key. */
export const PLACES: readonly MessageKey[] = [...new Set([BIKE, PHONE, CAR, PLAIN].flat().map((x) => x.key))];
export function nearest(spots: readonly Spot[], x: number, y: number): Spot {
  const far = (s: Spot) => Math.hypot(Math.max(0, Math.abs(x - s.x) - s.w / 2), Math.max(0, Math.abs(y - s.y) - s.h / 2)) * 1000 + Math.hypot(x - s.x, y - s.y);
  return [...spots].sort((a, b) => far(a) - far(b))[0]!;
}

function Drawing({ icon }: { icon: string }) {
  if (icon === "bike")
    return (
      <>
        <circle cx="52" cy="98" r="30" />
        <circle cx="158" cy="98" r="30" />
        <path d="M52 98 L92 98 L80 52 Z M80 60 L138 52 M92 98 L140 62 M136 44 L142 66 L158 98 M80 52 L77 40 M66 39 h22 M136 44 L133 32 L120 30" />
        <circle cx="92" cy="98" r="8" />
      </>
    );
  if (icon === "smartphone" || icon === "laptop")
    return (
      <>
        <rect x="38" y="8" width="58" height="118" rx="10" />
        <rect x="43" y="15" width="48" height="104" rx="5" />
        <rect x="119" y="8" width="58" height="118" rx="10" />
        <rect x="125" y="15" width="22" height="26" rx="6" />
      </>
    );
  if (icon === "car")
    return (
      <>
        <path d="M14 98 V78 L52 66 L74 42 H132 L160 66 L200 74 V98 H180 M150 98 H72 M42 98 H14 M52 66 H160 M104 42 V98" />
        <circle cx="57" cy="100" r="15" />
        <circle cx="165" cy="100" r="15" />
      </>
    );
  return <path d="M62 34 h90 v72 h-90 Z M62 34 l14 -16 h90 l-14 16 M152 106 l14 -16 v-72" />;
}
export interface Dot {
  n: number;
  x: number;
  y: number;
}
export function Outline({ icon, dots, onTap, busy = false }: { icon: string; dots: readonly Dot[]; onTap: (spot: Spot, x: number, y: number) => void; busy?: boolean }) {
  const { t } = useI18n();
  const spots = spotsOf(icon);
  const tap = (e: MouseEvent<HTMLElement>, own?: Spot) => {
    const box = e.currentTarget.closest(".c-outline")!.getBoundingClientRect();
    // The Enter key taps the middle of the part it stands on.
    if (own !== undefined && e.detail === 0) return onTap(own, own.x, own.y);
    const [x, y] = box.width === 0 ? [own?.x ?? 107, own?.y ?? 67] : [((e.clientX - box.left) / box.width) * 214, ((e.clientY - box.top) / box.height) * 134];
    onTap(own ?? nearest(spots, x, y), x, y);
  };
  return (
    <div className="c-outline" role="group" aria-label={t("counter.damage.outline")} aria-busy={busy || undefined} onClick={(e) => tap(e)}>
      <svg viewBox="0 0 214 134" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
        <Drawing icon={icon} />
      </svg>
      {spots.map((s) => (
        <button
          key={s.key}
          type="button"
          className="c-spot"
          aria-label={t(s.key)}
          style={{ insetInlineStart: "auto", left: `${String(((s.x - s.w / 2) / 214) * 100)}%`, top: `${String(((s.y - s.h / 2) / 134) * 100)}%`, width: `${String((s.w / 214) * 100)}%`, height: `${String((s.h / 134) * 100)}%` }}
          onClick={(e) => {
            e.stopPropagation();
            tap(e, s);
          }}
        />
      ))}
      {dots.map((d) => (
        <span key={d.n} className="c-dot at" aria-hidden="true" style={{ left: `${String((d.x / 214) * 100)}%`, top: `${String((d.y / 134) * 100)}%` }}>
          {d.n}
        </span>
      ))}
    </div>
  );
}
