/** The staff port on the made-up shop: its rows in memory, under the manifest's own rules and the rights of whoever is at it. */
import type { Row } from "../data/rows.ts";
import { World, type Who } from "../data/world.ts";
import { ROLES } from "../manifest/roles.ts";
import { sampleDesk } from "../screens/money/desk.sample.ts";
import { SHOP_TEXTS, type Condition, type RowsQuery, type StaffPort } from "./port.ts";
import { rolesOf } from "./roles.ts";

const order = (a: unknown, b: unknown): number => (typeof a === "number" && typeof b === "number" ? a - b : String(a ?? "").localeCompare(String(b ?? ""), "en", { numeric: true }));
function fits(row: Row, { column, op, value }: Condition): boolean {
  const v = row[column] ?? null;
  const text = (x: unknown) => (x === true ? "1" : x === false ? "0" : String(x));
  switch (op) {
    case "is_null": return v === null;
    case "not_null": return v !== null;
    case "eq": return v !== null && text(v) === text(value);
    case "neq": return v !== null && text(v) !== text(value);
    case "in": return v !== null && (value as unknown[]).some((x) => text(x) === text(v));
    // As a database reads it: `%` stands for any text, `_` for one letter, and without them the whole value is meant.
    case "ilike": return v !== null && new RegExp(`^${String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, "isu").test(String(v));
    case "gt": return v !== null && order(v, value) > 0;
    case "gte": return v !== null && order(v, value) >= 0;
    case "lt": return v !== null && order(v, value) < 0;
    case "lte": return v !== null && order(v, value) <= 0;
  }
}

export interface SamplePerson extends Who {
  email: string;
  secondFactorNeeded?: boolean;
}
/** As Adminium does it: a role that asks for a second factor gives nothing until there is one, and the others stay. */
function heldNow(person: SamplePerson): SamplePerson {
  if (person.secondFactorNeeded !== true) return person;
  const roles = person.roles.filter((key) => !ROLES.some((r) => r.key === key && r.secondFactor === true));
  return { ...person, roles: roles.length > 0 ? roles : ["none"] };
}
export function sampleStaff(world: World, someone: SamplePerson, { addOns = [] as readonly string[], beside = {} as Readonly<Record<string, readonly Row[]>>, online = true } = {}): StaffPort {
  const files = new Map<string, string>();
  let currency = "EUR";
  const person = heldNow(someone);
  const me = { id: person.id, name: person.name, email: person.email, secondFactorNeeded: person.secondFactorNeeded === true, ...rolesOf(someone.roles, someone.roles.length === 0), can: (table: string, action: "read" | "create" | "update" | "delete") => world.can(person, table, action) };
  // As a server answers: later, and never the rows themselves.
  const later = async <T,>(run: () => T): Promise<T> => {
    await Promise.resolve();
    return run();
  };
  const rows = (table: string, query: RowsQuery = {}) =>
    later(() => {
      const [column = "id", way = "asc"] = (query.order ?? "id.asc").split(",")[0]!.split(".");
      const found = (table.includes("/") ? (beside[table] ?? []) : world.read(person, table)).filter((row) => (query.where ?? []).every((w) => fits(row, w))).sort((a, b) => (way === "desc" ? -1 : 1) * order(a[column], b[column]));
      return query.limit === undefined ? found : found.slice(0, query.limit);
    });
  return {
    source: "sample",
    me: () => me,
    now: () => world.now(),
    zone: () => world.zone,
    currency: () => currency,
    addOns: () => addOns,
    rows,
    row: async (table, id) => (await rows(table, { where: [{ column: "id", op: "eq", value: id }] }))[0] ?? null,
    save: (table, values, { children, clientKey } = {}) =>
      later(() => {
        // Adminium's own rule: a key it would not take must not pass here either.
        if (clientKey !== undefined && !/^[\w-]{22,64}$/.test(clientKey)) throw new Error(`"${clientKey}" is no key for a retry: 22 to 64 letters, digits, - or _`);
        return world.save(person, table, values, children, clientKey);
      }),
    update: (table, id, patch, from, seen) => later(() => world.update(person, table, id, patch, from, seen)),
    remove: (table, id) => later(() => world.remove(person, table, id)),
    upload: (table, column, file, name) =>
      later(() => {
        const ref = `sample/${table}/${column}/${String(files.size + 1)}-${name}`;
        files.set(ref, typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "");
        return ref;
      }),
    fileUrl: (ref) => (typeof ref !== "string" || ref === "" ? null : (files.get(ref) ?? `${import.meta.env.BASE_URL}${ref}`)),
    terms: async () => ({ version: "1", language: "en-US", body: Array.from({ length: 7 }, (_, i) => `${String(i + 1)}. SAMPLE. The text of the shop stands here and scrolls. It is kept in the version you sign.`).join("\n\n") }),
    published: async () => SHOP_TEXTS,
    texts: async () => true,
    mails: async () => true,
    customerPage: async () => ({ state: "on", url: "https://shop.example/apps/repairs/customer/" }),
    money: async () => ({ currency, mayChange: person.roles.length === 0 }),
    setCurrency: async (code) => {
      currency = code;
    },
    addresses: async () => null,
    signIns: async () => [{ id: person.id, name: person.name }, ...(await rows("staff")).flatMap((p) => (typeof p["user_id"] === "string" && p["user_id"] !== person.id ? [{ id: p["user_id"], name: String(p["name"]) }] : []))],
    // The made-up shop has no Invoices add-on: its papers are the app's own.
    check: async () => ({ reasons: [], hints: [] }),
    original: async () => null,
    desk: sampleDesk(world, person),
    status: {
      open: async () => online,
      note: (said) => later(() => void world.answer(person, said.estimate, { chosen: new Map(said.lines.map((l) => [l.id, l.yes])), channel: said.channel, name: said.name ?? undefined, once: said.key })),
      link: (dropOff) => later(() => ({ link: `https://shop.example/x/status#sample-${dropOff}`, endsAt: null })),
    },
    signOut: async () => undefined,
  };
}
