/**
 * The lines of a draft while somebody types them. Each field is saved when it is left, one after the other, so two saves never
 * overtake each other; what is typed stays on the page until Adminium has it. The first line makes the draft.
 */
import { useCallback, useLayoutEffect, useReducer, useRef } from "react";

import { num, str, type Row } from "../../data/rows.ts";
import { newKey, type StaffPort } from "../../staff/port.ts";
import { addLine, beginDraft, linesOf, Moved, removeLine, type EstimateRead, type NewLine } from "../../staff/ports/estimates.ts";
import { changed } from "../../staff/state.ts";
import { amountIn, amountText, countText } from "./shared.tsx";

export type Column = "title" | "note" | "quantity" | "price";
type Typed = Partial<Record<Column, string>>;
export interface Line {
  /** Stays the same when the line gets its id, so whoever types in it is not thrown out. */
  key: string;
  id: string | null;
  row: Row;
}
const valueOf = (column: Column, text: string): { ok: boolean; value: string | number | null } => {
  if (column === "title") return { ok: text.trim() !== "", value: text.trim() };
  if (column === "note") return { ok: true, value: text.trim() === "" ? null : text.trim() };
  const n = amountIn(text);
  if (column === "quantity") return { ok: n !== null && n > 0, value: n };
  return { ok: n !== null || text.trim() === "", value: n };
};
const same = (row: Row, column: Column, value: string | number | null): boolean => (column === "title" || column === "note" ? (str(row[column]) ?? null) === value : num(row[column]) === value);

export interface Editor {
  lines: Line[];
  estimateId: string | null;
  busy: boolean;
  error: unknown;
  failed: boolean;
  /** What a field shows: what is typed, or what is saved. */
  text: (line: Line, column: Column) => string;
  bad: (line: Line, column: Column) => boolean;
  type: (line: Line, column: Column, text: string) => void;
  leave: (line: Line) => void;
  /** Values that are picked, not typed. */
  set: (line: Line, patch: Row) => Promise<void>;
  add: (line: Omit<NewLine, "position">) => string;
  /** A line that is ready as it is, such as a package's: saved at once. */
  put: (line: Omit<NewLine, "position">) => void;
  remove: (line: Line) => void;
  move: (key: string, to: number) => void;
  /** A choice for the whole estimate, kept for its beginning when it has no line yet; `job`: what it says of the job too. */
  with_: (patch: Row, job?: Row) => void;
  chosen: Row;
  /** Everything typed is with Adminium, or it says why not. */
  flush: () => Promise<void>;
  again: () => void;
  /** The line as it will be sent. */
  as: (line: Line) => Row;
}

export function useEditor(port: StaffPort, read: EstimateRead, draft: Row | null, locale: string): Editor {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const s = useRef({ lines: [] as Line[], typed: new Map<string, Typed>(), estimateId: null as string | null, key: newKey(), more: {} as Row, chain: Promise.resolve(), pending: 0, error: null as unknown, failed: false, n: 0 }).current;
  const now = useRef(read);
  now.current = read;
  const draftId = draft === null ? null : String(draft["id"]);

  useLayoutEffect(() => {
    // While something is on its way, the next read is the one that knows it.
    if (s.pending > 0) return;
    if (draftId !== s.estimateId && !(draftId === null && s.lines.some((l) => l.id === null))) {
      if (s.estimateId !== null || draftId !== null) s.lines = s.lines.filter((l) => l.id === null && s.estimateId === null);
      s.estimateId = draftId;
    }
    const known = new Map(s.lines.flatMap((l) => (l.id === null ? [] : [[l.id, l.key] as const])));
    const saved = linesOf(read, draft).map((row) => ({ key: known.get(String(row["id"])) ?? `l${String(row["id"])}`, id: String(row["id"]), row }));
    s.lines = [...saved, ...s.lines.filter((l) => l.id === null)];
    redraw();
  }, [s, read, draft, draftId]);

  const run = useCallback((work: () => Promise<void>): Promise<void> => {
    s.pending += 1;
    s.error = null;
    s.failed = false;
    redraw();
    const mine = s.chain.then(work);
    s.chain = mine.then(
      () => undefined,
      (error: unknown) => {
        s.error = error;
        s.failed = true;
      },
    ).then(() => {
      s.pending -= 1;
      redraw();
      if (s.pending === 0) changed();
    });
    return mine;
  }, [s]);
  const nextPosition = () => Math.max(0, ...s.lines.map((l) => num(l.row["position"]) ?? 0)) + 1;
  const save = useCallback(async (key: string): Promise<void> => {
    const line = s.lines.find((l) => l.key === key);
    if (line === undefined) return;
    const typed = s.typed.get(key) ?? {};
    const patch: Row = {};
    for (const [column, text] of Object.entries(typed) as [Column, string][]) {
      const { ok, value } = valueOf(column, text);
      if (ok && (line.id === null || !same(line.row, column, value))) patch[column] = value;
    }
    const made = { ...line.row, ...patch };
    if (line.id !== null) {
      if (Object.keys(patch).length > 0) line.row = { ...line.row, ...(await port.update("estimate_lines", line.id, patch)) };
    } else {
      if (str(made["title"]) === null) return;
      if (s.estimateId === null) {
        const estimate = await beginDraft(port, now.current, [made as unknown as NewLine], s.key, s.more);
        s.estimateId = String(estimate["id"]);
        s.key = newKey();
        s.more = {};
        const rows = await port.rows("estimate_lines", { where: [{ column: "estimate_id", op: "eq", value: estimate["id"] }] });
        line.row = rows[0] ?? made;
      } else line.row = await addLine(port, s.estimateId, made as unknown as NewLine);
      line.id = str(line.row["id"]) ?? (line.row["id"] == null ? null : String(line.row["id"]));
    }
    // Typed on while it was being saved: that stays, and is saved when the field is left.
    const left = Object.fromEntries((Object.entries(s.typed.get(key) ?? {}) as [Column, string][]).filter(([c, text]) => text !== typed[c] || !valueOf(c, text).ok));
    if (Object.keys(left).length === 0) s.typed.delete(key);
    else s.typed.set(key, left);
  }, [s, port]);

  const text = (line: Line, column: Column): string => {
    const typed = s.typed.get(line.key)?.[column];
    if (typed !== undefined) return typed;
    if (column === "price") return amountText(num(line.row["price"]), locale);
    if (column === "quantity") return countText(num(line.row["quantity"]) ?? 1, locale);
    return str(line.row[column]) ?? "";
  };
  const bad = (line: Line, column: Column): boolean => {
    const typed = s.typed.get(line.key)?.[column];
    return typed !== undefined && typed.trim() !== "" && !valueOf(column, typed).ok;
  };
  const leave = (line: Line) => {
    if (s.typed.has(line.key)) void run(() => save(line.key)).catch(() => undefined);
  };
  const add = (line: Omit<NewLine, "position">): string => {
    s.n += 1;
    const key = `n${String(s.n)}`;
    s.lines = [...s.lines, { key, id: null, row: { quantity: 1, ...line, title: str(line.title), position: nextPosition() } }];
    redraw();
    return key;
  };
  const flush = async (): Promise<void> => {
    for (const line of s.lines) if (s.typed.has(line.key) || (line.id === null && str(line.row["title"]) !== null)) run(() => save(line.key)).catch(() => undefined);
    await s.chain;
    if (s.failed) throw s.error;
  };
  return {
    lines: s.lines, estimateId: s.estimateId, busy: s.pending > 0, error: s.error, failed: s.failed, chosen: s.more, text, bad, leave, add, flush,
    type: (line, column, value) => {
      s.typed.set(line.key, { ...s.typed.get(line.key), [column]: value });
      redraw();
    },
    set: (line, patch) =>
      run(async () => {
        const mine = s.lines.find((l) => l.key === line.key);
        if (mine === undefined) return;
        if (mine.id === null) mine.row = { ...mine.row, ...patch };
        else mine.row = { ...mine.row, ...(await port.update("estimate_lines", mine.id, patch)) };
      }),
    put: (line) => {
      const key = add(line);
      void run(() => save(key)).catch(() => undefined);
    },
    remove: (line) => {
      if (line.id === null) {
        s.typed.delete(line.key);
        s.lines = s.lines.filter((l) => l.key !== line.key);
        redraw();
        return;
      }
      void run(async () => {
        await removeLine(port, line.id!);
        s.typed.delete(line.key);
        s.lines = s.lines.filter((l) => l.key !== line.key);
      }).catch(() => undefined);
    },
    move: (key, to) => {
      const from = s.lines.findIndex((l) => l.key === key);
      if (from === -1 || to < 0 || to >= s.lines.length || from === to) return;
      const list = [...s.lines];
      list.splice(to, 0, ...list.splice(from, 1));
      s.lines = list;
      redraw();
      void run(async () => {
        for (const [i, l] of s.lines.entries()) {
          if (num(l.row["position"]) === i + 1) continue;
          if (l.id !== null) await port.update("estimate_lines", l.id, { position: i + 1 });
          l.row = { ...l.row, position: i + 1 };
        }
      }).catch(() => undefined);
    },
    with_: (patch, job) => {
      if (job !== undefined) void run(async () => void (await port.update("jobs", String(now.current.job["id"]), job))).catch(() => undefined);
      if (s.estimateId === null) {
        s.more = { ...s.more, ...patch };
        redraw();
      } else void run(async () => void (await port.update("estimates", s.estimateId!, patch))).catch(() => undefined);
    },
    again: () => void flush().catch(() => undefined),
    as: (line) => {
      const row = { ...line.row };
      for (const column of ["title", "note", "quantity", "price"] as const) {
        const typed = s.typed.get(line.key)?.[column];
        if (typed === undefined) continue;
        const { ok, value } = valueOf(column, typed);
        if (ok || column === "title") row[column] = value;
      }
      return row;
    },
  };
}
/** The lines on the page are the lines Adminium holds, or nothing is sent. */
export function sameLines(shown: readonly Row[], held: readonly Row[]): void {
  const as = (rows: readonly Row[]) => JSON.stringify(rows.map((l) => [String(l["id"]), str(l["title"]), str(l["note"]), num(l["quantity"]), num(l["price"])]));
  if (as(shown) !== as(held)) throw new Moved("changed");
}
