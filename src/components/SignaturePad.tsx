/** A name written with a finger, kept as a picture. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";

import "./sign.css";

import { useI18n } from "../i18n/index.tsx";
import { Btn, classes } from "./ui.tsx";

export interface Written {
  /** The picture of it, or null while nothing is written. */
  picture: () => Promise<Blob | null>;
}
export function SignaturePad({ height, bad = false, onWritten, hold }: { height: number; bad?: boolean; onWritten: (written: boolean) => void; hold: (pad: Written) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const lines = useRef<[number, number][][]>([]);
  const [any, setAny] = useState(false);
  const draw = useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext?.("2d") ?? null;
    if (el === null || ctx === null) return;
    const box = el.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    if (el.width !== Math.round(box.width * ratio) || el.height !== Math.round(box.height * ratio)) {
      el.width = Math.round(box.width * ratio);
      el.height = Math.round(box.height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    stroke(ctx, lines.current, getComputedStyle(el).color);
  }, []);
  useLayoutEffect(() => {
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [draw, height]);
  useEffect(() => {
    hold({
      picture: async () => {
        if (lines.current.length === 0) return null;
        // On paper and in either look: always dark on nothing.
        const all = lines.current.flat();
        const [w, h] = [Math.max(...all.map(([x]) => x)) + 12, Math.max(...all.map(([, y]) => y)) + 12];
        const out = document.createElement("canvas");
        out.width = Math.ceil(w * 2);
        out.height = Math.ceil(h * 2);
        const ctx = out.getContext?.("2d") ?? null;
        if (ctx === null) return new Blob([JSON.stringify(lines.current)], { type: "image/png" });
        ctx.scale(2, 2);
        stroke(ctx, lines.current, "#142224");
        return new Promise((done) => out.toBlob(done, "image/png"));
      },
    });
  }, [hold]);
  const at = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  return (
    <div className="fld">
      <span className="sign-title">{t("counter.sign.title")}</span>
      <div className={classes("c-sign", bad && "bad")} style={{ height }}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={any ? t("counter.sign.there") : t("counter.sign.here")}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            lines.current.push([at(e)]);
            if (!any) onWritten(true);
            setAny(true);
            draw();
          }}
          onPointerMove={(e) => {
            if (e.buttons === 0 || lines.current.length === 0) return;
            lines.current.at(-1)!.push(at(e));
            draw();
          }}
        />
        <span className="line" aria-hidden="true" />
        <Btn
          kind="quiet"
          onClick={() => {
            lines.current = [];
            setAny(false);
            onWritten(false);
            draw();
          }}
        >
          {t("counter.sign.clear")}
        </Btn>
      </div>
    </div>
  );
}
function stroke(ctx: CanvasRenderingContext2D, lines: readonly (readonly [number, number])[][], colour: string): void {
  ctx.strokeStyle = ctx.fillStyle = colour;
  ctx.lineWidth = 2.6;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const line of lines) {
    ctx.beginPath();
    ctx.moveTo(...line[0]!);
    if (line.length === 1) ctx.lineTo(line[0]![0] + 0.1, line[0]![1]);
    for (const [i, [x, y]] of line.entries()) {
      const next = line[i + 1];
      if (i > 0) ctx.quadraticCurveTo(x, y, next === undefined ? x : (x + next[0]) / 2, next === undefined ? y : (y + next[1]) / 2);
    }
    ctx.stroke();
  }
}
