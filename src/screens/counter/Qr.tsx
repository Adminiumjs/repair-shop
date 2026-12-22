/** A QR code as one path, dark on nothing: a job's or a drop-off's number, and never anything else. */
import qrcode from "qrcode-generator";
import { useMemo } from "react";

export function Qr({ text, size, label }: { text: string; size: number | string; label?: string }) {
  const { n, d } = useMemo(() => {
    const code = qrcode(0, "M");
    code.addData(text);
    code.make();
    const count = code.getModuleCount();
    let path = "";
    for (let y = 0; y < count; y += 1) for (let x = 0; x < count; x += 1) if (code.isDark(y, x)) path += `M${String(x)} ${String(y)}h1v1h-1z`;
    return { n: count, d: path };
  }, [text]);
  return (
    <svg viewBox={`-2 -2 ${String(n + 4)} ${String(n + 4)}`} role="img" aria-label={label ?? text} style={{ width: size, height: size, flexShrink: 0, background: "#fff" }} shapeRendering="crispEdges">
      <path d={d} fill="#000" />
    </svg>
  );
}
