/**
 * The made-up shop in memory: the app's tables with their own rules. It works out totals, stamps and numbers, holds the
 * states, keeps each role to what it may read and write, and writes work from an answer, all read from the manifest, so a
 * screen on the sample meets the refusals it would meet on a real Adminium. Dashboards, mails and add-ons are not in it.
 */
import { SessionPortError } from "@adminiumjs/app-kit/staff";

import { dayIn, instantIn, addDays } from "../i18n/format.ts";
import { AUTOMATIONS } from "../manifest/automations.ts";
import { ISSUES } from "../manifest/issues.ts";
import { ROLES } from "../manifest/roles.ts";
import { TABLES } from "../manifest/tables.ts";
import type { Column, Table } from "../manifest/columns.ts";
import { yes, type Row } from "./rows.ts";
import { fillsGap, workOut, type Rows } from "./worked.ts";

export type Action = "read" | "create" | "update" | "delete";
/** The rows a save writes below its row, by their table's short name. */
export type Children = Record<string, readonly (Row & { children?: Children })[]>;
export interface Who {
  id: string;
  name: string;
  /** The app's roles by their keys (`counter`); none for whoever owns the whole Adminium. */
  roles: readonly string[];
}
type Limit = { rows?: { read?: { reach: string }; delete?: { reach: string } }; readable?: string[]; creatable?: string[]; writable?: string[]; creatableValues?: Record<string, unknown[]>; writableValues?: Record<string, unknown[]>; writableFrom?: Record<string, unknown[]> };
type Where = { column: string; eq?: unknown; in?: unknown[]; isNull?: boolean; gte?: number; lte?: number; gt?: number };
interface Linked { via: string; where: Where[] }
interface Move { to: string; roles?: string[]; undo?: true; requires?: { where?: Where[]; linked?: Linked[] } }
interface States { onlyLater?: (string | { column: string; in: string[] })[]; effects?: { on: { to: string }; via: string; set: Row }[]; column: string; initial: string; moves: Record<string, (string | Move)[]>; starts?: string[]; create?: { requires: { where?: Where[]; linked?: Linked[] } }; children?: Record<string, { via: string; createIn?: string[]; changeIn?: string[]; lock?: boolean; lockLinked?: Record<string, string[]>; moveOnCreate?: string }>; lock?: { when: string[]; except?: string[] }; noDelete?: { when: string[] } }

const table = (ref: string): Table => {
  const found = TABLES.find((t) => t.ref === ref);
  if (found === undefined) throw new Error(`the app has no table "${ref}"`);
  return found;
};
/** The columns such a day reads, or null where the column is none: counted in days the row works out itself, whenever they change. */
const dayOfSums = (t: Table, c: Column): string[] | null => {
  const rule = c.rules?.["stamp"] as { set: { addDays?: { date: string; days: unknown } }; on: { columns?: string[] } } | undefined;
  const days = rule?.set.addDays?.days;
  return rule?.on.columns !== undefined && typeof days === "string" && t.columns.find((x) => x.ref === days)?.rules?.["formula"] !== undefined ? rule.on.columns : null;
};
const refuse = (status: number, code: string, message: string, details: Row = {}): never => {
  throw new SessionPortError(message, status, code, details);
};
const invalid = (column: string, code: string): never => refuse(422, "VALIDATION_FAILED", "Some values were refused.", { fields: { [column]: { code } } });
const empty = (v: unknown): boolean => v === null || v === undefined || v === "";
const meets = (row: Row, w: Where): boolean => {
  const v = row[w.column];
  if (w.isNull !== undefined) return empty(v) === w.isNull;
  if (w.in !== undefined) return w.in.some((x) => x === v || (typeof x === "boolean" && x === yes(v)));
  if (w.eq !== undefined) return typeof w.eq === "boolean" ? yes(v) === w.eq : typeof w.eq === "number" ? Number(v ?? 0) === w.eq : v === w.eq;
  const n = Number(v ?? Number.NaN);
  return (w.gte === undefined || n >= w.gte) && (w.lte === undefined || n <= w.lte) && (w.gt === undefined || n > w.gt);
};

export class World {
  readonly rows: Rows;
  readonly zone: string;
  private offset: number;
  private readonly keys = new Map<string, string>();

  constructor(rows: Rows, at: { now: number; zone: string }) {
    this.rows = new Map(TABLES.map((t) => [t.ref, rows.get(t.ref) ?? []]));
    this.zone = at.zone;
    this.offset = at.now - Date.now();
    workOut(TABLES, this.rows);
  }
  now(): number {
    return Date.now() + this.offset;
  }
  setNow(at: number): void {
    this.offset = at - Date.now();
  }
  private today(): string {
    return dayIn(new Date(this.now()).toISOString(), this.zone);
  }

  // ── who may do what ──
  private grants(who: Who): { permissions: Set<string>; limits: Limit[] } {
    const held = ROLES.filter((r) => who.roles.includes(r.key));
    return { permissions: new Set(held.flatMap((r) => r.permissions)), limits: held.map((r) => (r.limits ?? {}) as unknown as Limit) };
  }
  can(who: Who, ref: string, action: Action): boolean {
    return who.roles.length === 0 || this.grants(who).permissions.has(`table:@${ref}:${action}`);
  }
  /** What this person's roles leave of a table's columns, or null for all of them. Two roles add up. */
  private limited(who: Who, ref: string, action: Action, what: keyof Limit): Set<string> | null {
    if (who.roles.length === 0) return null;
    const held = ROLES.filter((r) => who.roles.includes(r.key) && r.permissions.includes(`table:@${ref}:${action}`));
    const lists = held.map((r) => (r.limits as Record<string, Limit> | undefined)?.[ref]?.[what] as string[] | undefined);
    return lists.some((l) => l === undefined) ? null : new Set(lists.flatMap((l) => l!));
  }
  private values(who: Who, ref: string, what: "creatableValues" | "writableValues" | "writableFrom"): Record<string, unknown[]> {
    const held = ROLES.filter((r) => who.roles.includes(r.key) && r.permissions.includes(`table:@${ref}:${what === "creatableValues" ? "create" : "update"}`));
    const each = held.map((r) => (r.limits as Record<string, Limit> | undefined)?.[ref]?.[what] ?? {});
    const columns = Object.keys(each[0] ?? {}).filter((c) => each.every((v) => v[c] !== undefined));
    return Object.fromEntries(columns.map((c) => [c, [...new Set(each.flatMap((v) => v[c]!))]]));
  }
  private need(who: Who, ref: string, action: Action): void {
    if (!this.can(who, ref, action)) refuse(403, "FORBIDDEN", "Your role may not do this.", { table: ref, action });
  }

  read(who: Who, ref: string): Row[] {
    this.need(who, ref, "read");
    const kept = this.limited(who, ref, "read", "readable");
    const all = this.rows.get(ref) ?? [];
    const list = this.ownOnly(who, ref, "read") ? all.filter((row) => this.isOwn(who, ref, row)) : all;
    return list.map((row) => (kept === null ? { ...row } : Object.fromEntries(Object.entries(row).filter(([k]) => k === "id" || kept.has(k)))));
  }

  // ── a save ──
  save(who: Who, ref: string, values: Row, children: Children = {}, clientKey?: string): Row {
    if (clientKey !== undefined && !table(ref).columns.some((c) => c.rules?.["retryKey"] === true)) throw new Error("This table keeps no retry key.");
    if (clientKey !== undefined && this.keys.has(`${ref}/${clientKey}`)) return this.one(ref, this.keys.get(`${ref}/${clientKey}`)!);
    const kept = this.copy();
    try {
      const row = this.insert(who, ref, values, children, kept);
      this.settle();
      this.withinCaps(kept);
      this.afterwards();
      this.lastDays(kept);
      if (clientKey !== undefined) this.keys.set(`${ref}/${clientKey}`, String(row["id"]));
      return { ...row };
    } catch (error) {
      this.back(kept);
      throw error;
    }
  }
  /**
   * An answer to an estimate, as Adminium takes it: the record with a line for each piece, and the estimate's move, in one
   * save that no role can make by itself.
   */
  answer(who: Who, estimateId: string, said: { chosen: ReadonlyMap<string, boolean>; channel: string; name?: string | undefined; once: string }): Row {
    if (who.roles.length > 0 && !ROLES.some((r) => who.roles.includes(r.key) && r.permissions.includes("answers:@:note"))) refuse(403, "FORBIDDEN", "You may not note answers for somebody else.");
    const before = this.rows.get("approvals")!.find((r) => r["once"] === said.once);
    if (before !== undefined) return { ...before };
    const estimate = this.one("estimates", estimateId);
    if (estimate["state"] !== "sent") refuse(409, "CONFLICT", "It is no longer waiting for an answer.", { why: estimate["state"] === "answered" ? "answered" : "gone" });
    const adminium: Who = { id: "", name: "Adminium", roles: [] };
    const kept = this.copy();
    try {
      const lines = this.rows.get("estimate_lines")!.filter((l) => String(l["estimate_id"]) === estimateId && l["type"] !== "note").map((line) => ({ line, chosen: said.chosen.get(String(line["id"])) === true }));
      const sum = (column: string) => Math.round(lines.reduce((n, l) => n + (l.chosen ? Number(l.line[column] ?? 0) * 100 : 0), 0)) / 100;
      const wanted = lines.filter((l) => l.chosen).length;
      const row = this.insert(adminium, "approvals", {
        job_id: estimate["job_id"], estimate_id: estimateId, kind: "answered", channel: said.channel, said_at: new Date(this.now()).toISOString(), version: estimate["version"], seal: estimate["seal"],
        net: sum("net"), tax: sum("tax"), gross: sum("gross"), currency: "EUR", lines_yes: wanted, lines_no: lines.length - wanted, noted_by: who.id, name: said.name ?? null, once: said.once,
      }, { approval_lines: lines.map(({ line, chosen }) => ({ estimate_line_id: line["id"], chosen, title: line["title"], net: line["net"], tax: line["tax"], gross: line["gross"] })) }, kept, true);
      const was = { ...estimate };
      estimate["state"] = "answered";
      this.stamp(adminium, table("estimates"), estimate, was);
      this.settle();
      this.afterwards();
      return { ...row };
    } catch (error) {
      this.back(kept);
      throw error;
    }
  }
  /** `seen` is what the screen showed of the row: moved on since, the change is refused. */
  update(who: Who, ref: string, id: string, patch: Row, from?: Row, seen?: Row): Row {
    this.need(who, ref, "update");
    this.mayWrite(who, ref, "writable", patch, this.one(ref, id));
    const kept = this.copy();
    try {
      const row = this.one(ref, id);
      this.locked(ref, row);
      const before = { ...row };
      const states = table(ref).states as unknown as States | undefined;
      for (const [column, was] of Object.entries(seen ?? {})) if (String(before[column] ?? "") !== String(was ?? "")) refuse(409, "ROW_CHANGED", "The row changed while you were changing it; look again.", { column });
      const move = states === undefined ? null : this.move(who, ref, states, before, patch, from);
      if (move !== null) this.beside(table(ref), row, move.requires?.linked);
      Object.assign(row, patch);
      this.guarded(table(ref), before, row);
      // Another row linked: what is copied from it is taken again, unless the save says it itself.
      for (const c of table(ref).columns) {
        const via = (c.rules?.["copy"] as { via: string } | undefined)?.via;
        if (via !== undefined && fillsGap(c) && !(c.ref in patch) && !empty(row[via]) && String(row[via]) !== String(before[via] ?? "")) row[c.ref] = undefined;
      }
      this.stamp(who, table(ref), row, before);
      if (states !== undefined && move !== null) this.moveBeside(who, table(ref), states, row, move.to);
      this.settle();
      // Asked of the row as it will stand, with its sums worked out again.
      if (states !== undefined && move !== null) this.allows(ref, states, String(before[states.column]), move, row);
      this.links(table(ref), row, kept, before);
      this.complete(table(ref), row);
      this.withinCaps(kept);
      this.lastDays(kept);
      if (states !== undefined) this.onlyLater(states, before, row);
      this.afterwards();
      this.lastDays(kept);
      return { ...row };
    } catch (error) {
      this.back(kept);
      throw error;
    }
  }
  remove(who: Who, ref: string, id: string): void {
    this.need(who, ref, "delete");
    const states = table(ref).states as unknown as States | undefined;
    const row = this.one(ref, id);
    this.locked(ref, row);
    if (this.ownOnly(who, ref, "delete") && !this.isOwn(who, ref, row)) refuse(404, "NOT_FOUND", "There is no such row.", { table: ref, id });
    // Closed is closed: Adminium deletes no row whose state locks it, either.
    if (states?.lock?.when.includes(String(row[states.column])) === true) refuse(409, "RECORD_LOCKED", `This ${ref} row is ${String(row[states.column])}, so it cannot be deleted.`, {});
    if (states?.noDelete?.when.includes(String(row[states.column])) === true) refuse(409, "STATE_ROW_KEPT", "This row stays.", {});
    // As Adminium has it: what another row stands on goes only when that is confirmed, and no page does.
    if (TABLES.some((t) => t.columns.some((c) => c.references === ref && this.rows.get(t.ref)?.some((r) => String(r[c.ref]) === id)))) refuse(409, "CONFLICT", "Other rows need this one.", { table: ref, id });
    this.rows.set(ref, this.rows.get(ref)!.filter((r) => r !== row));
    this.settle();
  }

  /** Whether every role this person reads or deletes with reaches their own rows only. */
  private ownOnly(who: Who, ref: string, action: "read" | "delete"): boolean {
    const held = ROLES.filter((r) => who.roles.includes(r.key) && r.permissions.includes(`table:@${ref}:${action}`));
    return held.length > 0 && held.every((r) => (r.limits as Record<string, Limit> | undefined)?.[ref]?.rows?.[action]?.reach === "own");
  }
  /** Whose a row is: who a column of it names, or whoever the row it hangs off belongs to. */
  private isOwn(who: Who, ref: string, row: Row): boolean {
    const t = table(ref);
    return ((t.belongs ?? []) as { column?: string; via?: string }[]).some((way) => (way.column !== undefined ? String(row[way.column] ?? "") === who.id : !empty(row[way.via!]) && this.isOwn(who, t.columns.find((c) => c.ref === way.via)!.references!, this.one(t.columns.find((c) => c.ref === way.via)!.references!, String(row[way.via!])))));
  }
  /** A row below one that is locked is locked with it (the lines of an estimate that is out). */
  private locked(ref: string, row: Row, stands = true): void {
    for (const parent of TABLES) {
      const states = parent.states as unknown as States | undefined;
      const rule = states?.children?.[ref];
      if (states === undefined || rule === undefined || empty(row[rule.via])) continue;
      const state = String(this.one(parent.ref, String(row[rule.via]))[states.column]);
      if (stands && rule.changeIn?.includes(state) === false) refuse(409, "RECORD_LOCKED", `A ${ref} row changes only while its ${parent.ref} row is ${rule.changeIn.join(" or ")}.`, { column: rule.via });
      if (rule.lock === true && states.lock?.when.includes(state) === true) refuse(409, "RECORD_LOCKED", `A ${ref} row stays as it is while its ${parent.ref} row is ${state}.`, { column: rule.via });
    }
  }
  /** What a row names keeps the columns it was named for: work that is billed costs what the invoice says. */
  private heldByLink(ref: string, before: Row, patch: Row): void {
    for (const parent of TABLES) {
      for (const [child, rule] of Object.entries((parent.states as unknown as States | undefined)?.children ?? {})) {
        for (const [link, columns] of Object.entries(rule.lockLinked ?? {})) {
          if (table(child).columns.find((c) => c.ref === link)?.references !== ref) continue;
          const column = columns.find((c) => c in patch && patch[c] !== before[c]);
          if (column !== undefined && this.rows.get(child)!.some((r) => String(r[link] ?? "") === String(before["id"]))) refuse(409, "RECORD_LOCKED", `A ${child} row names this one, so its ${column} stays.`, { column });
        }
      }
    }
  }
  /** What a total may use up, such as the limit a customer gave, is never overdrawn by a save; one that was before may stay. */
  private withinCaps(kept: Map<string, Row[]>): void {
    for (const t of TABLES) {
      for (const c of t.columns) {
        const rule = c.rules?.["rollup"] as { cap?: true; balance?: { column: string } } | undefined;
        if (rule?.cap !== true) continue;
        const left = rule.balance!.column;
        for (const row of this.rows.get(t.ref)!) {
          const was = kept.get(t.ref)?.find((r) => r["id"] === row["id"])?.[left];
          if (Number(row[left] ?? 0) < 0 && (was === undefined || Number(row[left]) < Number(was ?? 0))) refuse(409, "BALANCE_EXCEEDED", "That is more than the balance.", { column: left });
        }
      }
    }
  }
  /** A move that moves the row a link names too: a new version sent replaces the one before. */
  private moveBeside(who: Who, t: Table, states: States, row: Row, to: string): void {
    for (const effect of (states.effects ?? []).filter((e) => e.on.to === to)) {
      const beside = t.columns.find((c) => c.ref === effect.via)!.references!;
      if (empty(row[effect.via])) continue;
      const target = this.one(beside, String(row[effect.via]));
      const theirs = table(beside).states as unknown as States;
      const before = { ...target };
      const move = this.move({ ...who, roles: [] }, beside, theirs, before, effect.set);
      if (move === null) continue;
      Object.assign(target, effect.set);
      this.stamp(who, table(beside), target, before);
      this.settle();
      this.allows(beside, theirs, String(before[theirs.column]), move, target);
    }
  }

  private copy(): Map<string, Row[]> {
    return new Map([...this.rows].map(([ref, list]) => [ref, list.map((r) => ({ ...r }))]));
  }
  private back(kept: Map<string, Row[]>): void {
    for (const [ref, list] of kept) this.rows.set(ref, list);
  }
  private one(ref: string, id: string): Row {
    return this.rows.get(ref)?.find((r) => String(r["id"]) === id) ?? refuse(404, "NOT_FOUND", "There is no such row.", { table: ref, id });
  }
  private mayWrite(who: Who, ref: string, what: "creatable" | "writable", values: Row, before?: Row): void {
    const allowed = this.limited(who, ref, what === "creatable" ? "create" : "update", what);
    for (const [column, v] of Object.entries(values)) {
      if (!table(ref).columns.some((c) => c.ref === column)) refuse(422, "UNKNOWN_IDENTIFIER", `Unknown column "${column}" on ${ref}.`, { table: ref, column });
      if (allowed !== null && !allowed.has(column) && !empty(v)) refuse(403, "COLUMN_FORBIDDEN", `Your role may not write ${column}.`, { table: ref, column });
      const only = this.values(who, ref, what === "creatable" ? "creatableValues" : "writableValues")[column];
      if (only !== undefined && !empty(v) && !only.includes(v)) refuse(403, "COLUMN_FORBIDDEN", `Your role may not write ${column} so.`, { table: ref, column });
    }
    // A limit on where a row may start from holds for the whole save.
    if (before === undefined) return;
    for (const [column, from] of Object.entries(this.values(who, ref, "writableFrom"))) {
      if (!from.includes(before[column])) refuse(403, "COLUMN_FORBIDDEN", `Your role may not change a row whose ${column} is ${String(before[column])}.`, { table: ref, column });
    }
  }
  private insert(who: Who, ref: string, values: Row, children: Children, stood: Rows, system = false): Row {
    if (!system) {
      this.need(who, ref, "create");
      this.mayWrite(who, ref, "creatable", values);
    }
    const t = table(ref);
    const list = this.rows.get(ref)!;
    const row: Row = { id: String(list.reduce((top, r) => Math.max(top, Number(r["id"])), 0) + 1), created_at: new Date(this.now()).toISOString() };
    for (const c of t.columns) if (c.role === undefined) row[c.ref] = fillsGap(c) ? values[c.ref] : (values[c.ref] ?? this.start(c));
    if (!system) this.locked(ref, row, false);
    list.push(row);
    this.sequence(t, row);
    this.stamp(who, t, row, null);
    // Asked of the row as it is made, before what comes with it moves it on.
    const create = (t.states as unknown as States | undefined)?.create?.requires.where ?? [];
    if (!system && create.length > 0) {
      workOut(TABLES, this.rows);
      for (const w of create) if (!meets(row, w)) refuse(409, "STATE_MOVE_REFUSED", `A ${ref} row is made only when ${w.column} allows it.`, { requires: w.column });
    }
    if (!system) {
      this.beside(t, row, (t.states as unknown as States | undefined)?.create?.requires.linked);
      this.guarded(t, null, row);
    }
    for (const [child, below] of Object.entries(children)) {
      const via = table(child).columns.find((c) => c.references === ref && c.rules?.["copy"] === undefined)?.ref ?? refuse(422, "VALIDATION_FAILED", `This table has no relation called "${child}".`);
      for (const { children: more, ...one } of below) this.insert(who, child, { ...one, [via]: row["id"] }, more ?? {}, stood, system);
    }
    workOut(TABLES, this.rows);
    this.stamp(who, t, row, null, true);
    this.links(t, row, stood);
    this.complete(t, row);
    const states = t.states as unknown as States | undefined;
    if (states !== undefined && !system) {
      const state = String(row[states.column]);
      const moved = Object.values(states.children ?? {}).some((c) => c.moveOnCreate === state);
      if (state !== states.initial && !(states.starts ?? []).includes(state) && !moved) refuse(409, "STATE_MOVE_REFUSED", `A ${ref} row does not start as ${state}.`, { column: states.column, to: state });
    }
    this.moveParent(t, row);
    return row;
  }
  private start(c: Column): unknown {
    const from = (c.rules?.["default"] as { from?: string | { table: string; column: string } } | undefined)?.from;
    if (from === undefined) return c.default === undefined || c.default === "now" ? null : c.default;
    return typeof from === "string" ? "EUR" : (this.rows.get(from.table)?.[0]?.[from.column] ?? null);
  }
  /** Running numbers, and the number a person reads. */
  private sequence(t: Table, row: Row): void {
    const settings = this.rows.get("settings")?.[0] ?? {};
    for (const c of t.columns) {
      const seq = c.rules?.["sequence"] as { start?: number; startSetting?: { column: string }; scope?: string } | undefined;
      if (seq !== undefined) {
        // A row of the sample may carry a number of its own and none of the series.
        const others = this.rows.get(t.ref)!.filter((r) => r !== row && !empty(r[c.ref]) && (seq.scope === undefined || r[seq.scope] === row[seq.scope])).map((r) => Number(r[c.ref]));
        row[c.ref] = others.length === 0 ? Number(seq.startSetting === undefined ? (seq.start ?? 1) : (settings[seq.startSetting.column] ?? 1)) : Math.max(...others) + 1;
      }
    }
    for (const c of t.columns) {
      const format = c.rules?.["format"] as { from: string; prefix?: string; prefixSetting?: { column: string }; pad?: number } | undefined;
      if (format !== undefined) row[c.ref] = `${format.prefix ?? String(settings[format.prefixSetting?.column ?? ""] ?? "")}${String(row[format.from]).padStart(format.pad ?? 0, "0")}`;
    }
  }
  private stamp(who: Who, t: Table, row: Row, before: Row | null, again = false): void {
    const setting = (v: unknown): unknown => (typeof v === "object" && v !== null && "table" in v ? this.rows.get("settings")?.[0]?.[(v as unknown as { column: string }).column] : v);
    for (const c of t.columns) {
      const rule = c.rules?.["stamp"] as { set: unknown; on: "create" | { column?: string; values?: unknown[]; filled?: true; columns?: string[] }; clearOnBack?: true } | undefined;
      if (rule === undefined || (again && !empty(row[c.ref]))) continue;
      const on = rule.on;
      const changed = (column: string) => (before === null ? !empty(row[column]) : (before[column] ?? null) !== (row[column] ?? null));
      const hit = on === "create" ? before === null : on.columns !== undefined ? on.columns.some(changed) : on.filled === true ? !empty(row[on.column!]) && (before === null || empty(before[on.column!])) : changed(on.column!) && on.values!.some((v) => v === row[on.column!] || (typeof v === "boolean" && v === yes(row[on.column!])));
      // A day counted from what is still to be worked out waits for it.
      const days = (rule.set as { addDays?: { days?: unknown } }).addDays?.days;
      if (dayOfSums(t, c) !== null) continue;
      if (hit && !again && on === "create" && typeof days === "string" && t.columns.find((x) => x.ref === days)?.rules?.["formula"] !== undefined) continue;
      if (!hit) {
        if (rule.clearOnBack === true && on !== "create" && on.values !== undefined && changed(on.column!)) row[c.ref] = null;
        continue;
      }
      row[c.ref] = this.stamped(who, rule.set, row, setting);
    }
  }
  /** The last days counted from what a save has just worked out, for every row it made or changed, wherever it hangs. */
  private lastDays(kept: Map<string, Row[]>): void {
    for (const t of TABLES) {
      for (const c of t.columns) {
        const reads = dayOfSums(t, c);
        if (reads === null) continue;
        const was = new Map((kept.get(t.ref) ?? []).map((r) => [r["id"], r]));
        for (const row of this.rows.get(t.ref)!) {
          const before = was.get(row["id"]);
          if (before === undefined || reads.some((r) => (before[r] ?? null) !== (row[r] ?? null))) row[c.ref] = this.stamped({ id: "", name: "", roles: [] }, (c.rules!["stamp"] as { set: unknown }).set, row, (v) => v);
        }
      }
    }
  }
  /** A day that may move later and never earlier. */
  private onlyLater(states: States, before: Row, row: Row): void {
    for (const entry of states.onlyLater ?? []) {
      const { column, in: at } = typeof entry === "string" ? { column: entry, in: undefined } : entry;
      if (at?.includes(String(before[states.column])) === false || empty(before[column])) continue;
      if (empty(row[column]) || String(row[column]) < String(before[column])) refuse(422, "VALIDATION_FAILED", "Some values were refused.", { fields: { [column]: { code: "out-of-range" } }, reason: "ONLY_LATER" });
    }
  }
  private stamped(who: Who, set: unknown, row: Row, setting: (v: unknown) => unknown): unknown {
    if (set === "now") return new Date(this.now()).toISOString();
    if (set === "today") return this.today();
    if (set === "user-name") return who.name;
    if (set === "user-id") return who.id;
    const [kind, raw] = Object.entries(set as Record<string, Record<string, unknown>>)[0]!;
    const at = (day: string, time: unknown) => instantIn(day, String(time), this.zone);
    switch (kind) {
      case "copy": return row[raw as unknown as string] ?? null;
      case "addDays": {
        const map = raw["map"] as Record<string, number> | undefined;
        const days = map !== undefined ? map[String(row[raw["days"] as string])] : typeof raw["days"] === "string" ? row[raw["days"]] : setting(raw["days"]);
        const from = row[raw["date"] as string];
        return empty(days) || empty(from) ? null : addDays(dayIn(String(from), this.zone), Number(days));
      }
      case "deadline": return at(addDays(this.today(), Number(setting(raw["days"]) ?? 0)), raw["time"]);
      case "moment": {
        const from = row[raw["column"] as string];
        return empty(from) ? null : at(addDays(dayIn(String(from), this.zone), -((raw["minus"] as { days?: number } | undefined)?.days ?? 0)), raw["time"]);
      }
      case "addMinutes": return new Date(this.now() + Number(setting(raw["hours"]) ?? 0) * 3_600_000 + Number(setting(raw["minutes"]) ?? 0) * 60_000).toISOString();
      // The sample has no fingerprint to compare: any text that is the row's own will do.
      case "hashOf": return `sample-${String(row["id"])}-${String(row["version"] ?? 1)}`;
      default: throw new Error(`the sample does not stamp "${kind}"`);
    }
  }
  /** What Adminium would refuse of these rows, put in one table after the other as a sample file is, over what is here. */
  refused(rows: Rows): string[] {
    for (const t of TABLES) this.rows.set(t.ref, []);
    return [...rows].flatMap(([ref, list]) => {
      this.rows.set(ref, list);
      workOut(TABLES, this.rows);
      return list.flatMap((row) => {
        try {
          this.links(table(ref), row, new Map());
          this.complete(table(ref), row);
          return [];
        } catch (error) {
          return [`${ref} ${String(row["id"])}: ${JSON.stringify((error as { details?: unknown }).details)}`];
        }
      });
    });
  }
  /**
   * Whether a link names a row it may name, asked where the link is new. Adminium adds its sums up at the end of a save:
   * a row made in this one (`stood` holds what was there before it) still counts nothing.
   */
  private links(t: Table, row: Row, stood: Rows, before: Row | null = null): void {
    const asJudged = (ref: string, id: string): Row => {
      const now = this.one(ref, id);
      const sums = table(ref).columns.filter((c) => c.rules?.["rollup"] !== undefined).map((c) => c.ref);
      const then = stood.get(ref)?.find((r) => r["id"] === now["id"]);
      return { ...now, ...Object.fromEntries(sums.map((c) => [c, then?.[c] ?? 0])) };
    };
    for (const c of t.columns) {
      const rule = c.rules?.["linkable"] as { where?: Where[]; same?: { column: string; as: string }[] } | undefined;
      if (rule === undefined || empty(row[c.ref]) || (before !== null && String(before[c.ref] ?? "") === String(row[c.ref]))) continue;
      const named = asJudged(c.references!, String(row[c.ref]));
      const ours = (path: string): unknown => {
        const [first, second] = path.split(".") as [string, string | undefined];
        return second === undefined ? row[first] : empty(row[first]) ? null : asJudged(t.columns.find((x) => x.ref === first)!.references!, String(row[first]))[second];
      };
      const same = (rule.same ?? []).every((pair) => !empty(ours(pair.as)) && String(ours(pair.as)) === String(named[pair.column] ?? ""));
      if (!same || !(rule.where ?? []).every((w) => meets(named, w))) invalid(c.ref, "not-allowed");
    }
  }
  /** What a row must hold: the columns that may not be empty, and those another value asks for. */
  private complete(t: Table, row: Row): void {
    for (const c of t.columns) {
      const when = c.rules?.["requiredWhen"] as { column: string; in: unknown[] } | undefined;
      if (when !== undefined && empty(row[c.ref]) && when.in.some((v) => v === row[when.column] || (typeof v === "boolean" && v === yes(row[when.column])))) invalid(c.ref, "required");
      if (c.nullable !== true && c.role === undefined && empty(row[c.ref]) && c.rules?.["formula"] === undefined && c.rules?.["rollup"] === undefined) invalid(c.ref, "required");
      const may = c.rules?.["validation"] as { min?: number; max?: number } | undefined;
      if (may !== undefined && !empty(row[c.ref]) && (Number(row[c.ref]) < (may.min ?? -Infinity) || Number(row[c.ref]) > (may.max ?? Infinity))) invalid(c.ref, "out-of-range");
      if (c.unique === true && !empty(row[c.ref]) && this.rows.get(t.ref)!.some((r) => r !== row && r[c.ref] === row[c.ref])) invalid(c.ref, "taken");
    }
    // Several columns that name one row between them; a row that leaves one of them empty names none.
    for (const set of t.unique ?? []) if (!set.some((c) => empty(row[c])) && this.rows.get(t.ref)!.some((r) => r !== row && set.every((c) => String(r[c] ?? "") === String(row[c])))) invalid(set.at(-1)!, "taken");
  }
  /** Whether this person may take this step at all, and the step; null when the state stays. */
  private move(who: Who, ref: string, states: States, before: Row, patch: Row, from?: Row): Move | null {
    const now = String(before[states.column]);
    this.heldByLink(ref, before, patch);
    if (states.lock?.when.includes(now) === true) for (const column of Object.keys(patch)) if (column !== states.column && !(states.lock.except ?? []).includes(column)) refuse(409, "RECORD_LOCKED", `A ${ref} row is no longer changed once it is ${now}.`, { column });
    const to = patch[states.column];
    if (to === undefined || to === now) return null;
    const move = (states.moves[now] ?? []).map((m): Move => (typeof m === "string" ? { to: m } : m)).find((m) => m.to === to);
    const details = { column: states.column, from: now, to };
    if (move === undefined) return refuse(409, "STATE_MOVE_REFUSED", `A ${ref} row does not go from ${now} to ${String(to)}.`, details);
    if (move.roles !== undefined && who.roles.length > 0 && !move.roles.some((r) => who.roles.includes(r))) refuse(409, "STATE_MOVE_REFUSED", "Only some roles may make this move.", { ...details, roles: move.roles });
    if (move.undo === true && from?.[states.column] !== now) refuse(409, "STATE_MOVE_REFUSED", "Taking a step back says what it takes back.", details);
    return move;
  }
  private allows(ref: string, states: States, now: string, move: Move, after: Row): void {
    for (const w of move.requires?.where ?? []) if (!meets(after, w)) refuse(409, "STATE_MOVE_REFUSED", `A ${ref} row goes from ${now} to ${move.to} only when ${w.column} allows it.`, { column: states.column, from: now, to: move.to, requires: w.column });
  }
  /** What a row must find on the rows its links name, as they stand. */
  private beside(t: Table, row: Row, linked: Linked[] | undefined): void {
    if (linked === undefined) return;
    workOut(TABLES, this.rows);
    for (const { via, where } of linked) {
      const named = this.one(t.columns.find((c) => c.ref === via)!.references!, String(row[via]));
      for (const w of where) if (!meets(named, w)) refuse(409, "STATE_MOVE_REFUSED", `The row that ${via} names does not allow it.`, { requires: `${via}.${w.column}` });
    }
  }
  /** A column that changes only while another says so, before and after. */
  private guarded(t: Table, before: Row | null, row: Row): void {
    for (const c of t.columns) {
      const guards = c.rules?.["changes"] as { while: { column: string; in: unknown[] } }[] | undefined;
      if (guards === undefined || (empty(before?.[c.ref]) ? empty(row[c.ref]) : before !== null && String(before[c.ref]) === String(row[c.ref] ?? ""))) continue;
      workOut(TABLES, this.rows);
      for (const { while: w } of guards) if (![before, row].every((r) => r === null || w.in.includes(r[w.column]))) refuse(403, "COLUMN_FORBIDDEN", `${c.ref} no longer changes.`, { table: t.ref, column: c.ref });
    }
  }
  /** A row that moves the one above it, by being made (a handover makes its job collected). */
  private moveParent(t: Table, row: Row): void {
    for (const parent of TABLES) {
      const states = parent.states as unknown as States | undefined;
      const rule = states?.children?.[t.ref];
      if (states === undefined || rule === undefined || empty(row[rule.via])) continue;
      const above = this.one(parent.ref, String(row[rule.via]));
      if (rule.createIn !== undefined && !rule.createIn.includes(String(above[states.column]))) refuse(409, "STATE_CHILD_REFUSED", `A ${parent.ref} row takes no ${t.ref} while it is ${String(above[states.column])}.`, { column: rule.via });
      if (rule.moveOnCreate === undefined) continue;
      const before = { ...above };
      above[states.column] = rule.moveOnCreate;
      this.stamp({ id: "", name: "", roles: [] }, parent, above, before);
    }
  }
  private settle(): void {
    workOut(TABLES, this.rows);
  }
  /** What Adminium does once a save is in: work written from an answer, parts from work, and the moves that make themselves. */
  private afterwards(): void {
    const adminium: Who = { id: "", name: "Adminium", roles: [] };
    for (let i = 0; i < 6; i += 1) {
      let made = false;
      for (const issue of ISSUES as readonly { when: { table: string; column: string; to: unknown[] }; where?: { column: string; in: unknown[] }[]; make: string; link: string; values: Record<string, { from: string }> }[]) {
        const links = table(issue.when.table);
        const { column, to } = issue.when;
        const at = (row: Row, path: string): unknown => {
          const [first, second] = path.split(".") as [string, string | undefined];
          if (second === undefined) return row[first] ?? null;
          const target = links.columns.find((c) => c.ref === first)?.references;
          return target === undefined || empty(row[first]) ? null : (this.one(target, String(row[first]))[second] ?? null);
        };
        for (const watched of [...this.rows.get(issue.when.table)!]) {
          if (!to.some((v) => v === watched[column] || (typeof v === "boolean" && v === yes(watched[column])))) continue;
          if (!(issue.where ?? []).every((w) => w.in.some((v) => v === at(watched, w.column) || (typeof v === "boolean" && v === yes(at(watched, w.column)))))) continue;
          if (this.rows.get(issue.make)!.some((r) => String(r[issue.link] ?? "") === String(watched["id"]))) continue;
          this.insert(adminium, issue.make, { ...Object.fromEntries(Object.entries(issue.values).map(([c, v]) => [c, at(watched, v.from)])), [issue.link]: watched["id"] }, {}, this.copy(), true);
          made = true;
        }
      }
      this.settle();
      for (const rule of AUTOMATIONS as unknown as { trigger: { kind: string; event?: string; table?: string; when?: { left: { field: string }; right: unknown }[] }; graph: { nodes: { action?: { kind: string; values?: Row } }[] } }[]) {
        const action = rule.graph.nodes[1]?.action;
        if (rule.trigger.event !== "updated" || action?.kind !== "record.update") continue;
        const t = table(rule.trigger.table!);
        const states = t.states as unknown as States;
        for (const one of this.rows.get(t.ref)!) {
          if (!rule.trigger.when!.every((w) => one[w.left.field] === w.right)) continue;
          const before = { ...one };
          const move = this.move(adminium, t.ref, states, before, action.values!);
          Object.assign(one, action.values);
          // Adminium judges the row as it will be, its formulas worked out again.
          this.settle();
          if (move !== null) this.allows(t.ref, states, String(before[states.column]), move, one);
          this.stamp(adminium, t, one, before);
          made = true;
        }
      }
      this.settle();
      if (!made) return;
    }
  }
}
