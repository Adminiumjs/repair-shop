/**
 * Estimates, answers and parts over the staff port.
 *
 * What went out is never changed: a new version replaces it. What a customer said is one row with its lines, saved in one
 * go and never touched again; Adminium takes it only while the estimate waits for it. So of two people who note an answer
 * the second is refused, and a press sent twice is one answer.
 */
import { addDays, dayIn } from "../../i18n/format.ts";
import { byId, dueOf, groupBy, idOf, num, str, wordsIn, yes, type Row } from "../../data/rows.ts";
import { jobOf } from "../find.ts";
import { refusalOf, type Condition, type StaffPort } from "../port.ts";

export type { StaffPort } from "../port.ts";

const eq = (column: string, value: unknown): Condition => ({ column, op: "eq", value });
const among = (column: string, value: readonly unknown[]): Condition => ({ column, op: "in", value });
const ids = (rows: readonly Row[], column = "id"): string[] => [...new Set(rows.map((r) => idOf(r[column])).filter((id): id is string => id !== null))];
const newest = (rows: readonly Row[], column: string): Row[] => [...rows].sort((a, b) => String(b[column] ?? b["created_at"]).localeCompare(String(a[column] ?? a["created_at"])) || Number(b["id"]) - Number(a["id"]));
/** What a customer said, on their page or in person, the last first: two tables, so an id alone says nothing about the order. */
export const lastSaid = (rows: readonly Row[]): Row[] => newest(rows, "said_at");
export const todayAt = (port: StaffPort): string => dayIn(new Date(port.now()).toISOString(), port.zone());

/** The job an address names, by its id or its number. */
export const jobFor = async (port: StaffPort, rest: string | null): Promise<Row | null> => (rest === null ? null : ((await jobOf(port, rest)) ?? (await port.row("jobs", rest))));
/** Whether whoever reads this row sees its money: Adminium leaves the columns out for a role that may not. */
export const seesMoney = (row: Row | null | undefined): boolean => row != null && "price" in row;
/** Who prices an estimate and sends it, and who notes an answer. */
export const maySend = (port: StaffPort): boolean => port.me().can("spoken", "create");

// ── a save that got no answer ────────────────────────────────────────────────
const lost = new Map<string, number>();
const alike = (row: Row, values: Row): boolean => Object.entries(values).every(([k, v]) => v == null || typeof v === "object" || (num(v) !== null && typeof v !== "boolean" ? num(row[k]) === num(v) : typeof v === "boolean" ? yes(row[k]) === v : String(row[k] ?? "") === String(v)));
/** For rows that take no key of their own: when a first try got no answer, the next one looks whether its row is there. */
export async function saveOnce(port: StaffPort, table: string, values: Row, under: string): Promise<Row> {
  const press = JSON.stringify([table, values]);
  const since = lost.get(press);
  if (since !== undefined) {
    const there = (await port.rows(table, { where: [eq(under, values[under])], order: "id.desc", limit: 50 })).find((r) => alike(r, values) && Date.parse(String(r["created_at"])) >= since - 120_000);
    if (there !== undefined) {
      lost.delete(press);
      return there;
    }
  }
  try {
    const row = await port.save(table, values);
    lost.delete(press);
    return row;
  } catch (error) {
    if (refusalOf(error) === null && since === undefined) lost.set(press, port.now());
    throw error;
  }
}

// ── money ────────────────────────────────────────────────────────────────────
const near = (n: number) => Math.round((n + Number.EPSILON) * 1e6) / 1e6;
const cent = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export interface Sum {
  net: number;
  tax: number;
  total: number;
}
/** A line's money as Adminium works it out, for what is typed and not saved yet: rounded a line at a time, then added up. */
export function moneyOf(line: { quantity: unknown; price: unknown; tax_rate?: unknown }, withTax: boolean): Sum {
  const amount = near((num(line.quantity) ?? 0) * (num(line.price) ?? 0));
  const rate = (num(line.tax_rate) ?? 0) / 100;
  const net = cent(withTax ? amount / (1 + rate) : amount);
  const tax = withTax ? near(amount - net) : cent(amount * rate);
  return { net, tax, total: near(net + tax) };
}
const added = (list: readonly Sum[]): Sum => {
  const all = (key: keyof Sum) => list.reduce((n, s) => n + Math.round(s[key] * 100), 0) / 100;
  return { net: all("net"), tax: all("tax"), total: all("total") };
};
export const sumOf = (lines: readonly Row[]): Sum => added(lines.map((l) => ({ net: num(l["net"]) ?? 0, tax: num(l["tax"]) ?? 0, total: num(l["gross"]) ?? 0 })));
export const sumTyped = (lines: readonly { quantity: unknown; price: unknown; tax_rate?: unknown }[], withTax: boolean): Sum => added(lines.map((l) => moneyOf(l, withTax)));

// ── a job with its estimates ─────────────────────────────────────────────────
export type Stand = "draft" | "sent" | "approved" | "declined" | "superseded" | "taken_back" | "expired";
export interface Package {
  id: string;
  name: string;
  /** Its name as the customer reads it on their estimate, slip and invoice. */
  said: string;
  price: number | null;
  minutes: number;
  months: number;
  quick: boolean;
}
export interface EstimateRead {
  job: Row;
  /** The customer, for whoever may read one. */
  person: Row | null;
  shop: Row;
  /** Oldest first. */
  estimates: Row[];
  lines: Map<string, Row[]>;
  /** The answer to each estimate, by its id: Adminium takes one at most. */
  answers: Map<string, Row>;
  /** What staff wrote down beside an answer they noted, by the estimate's id. */
  noted: Map<string, Row>;
  /** Customers answer on their own page: Adminium has an address on the internet. Else nothing here speaks of a link. */
  online: boolean;
  /** What was said to each line, by its id. */
  said: Map<string, boolean>;
  packages: Package[];
  /** The mail of each estimate, by its id. */
  mails: Map<string, Row>;
  /** Adminium has no mail server: nothing goes out, whoever it is for. */
  noServer?: boolean;
}
export const packagesOf = (rows: readonly Row[], locale: string, theirs: string | null = null): Package[] =>
  rows.filter((p) => yes(p["active"] ?? true)).map((p) => ({ id: String(p["id"]), name: wordsIn(p["name"], locale), said: wordsIn(p["name"], theirs ?? locale), price: num(p["price"]), minutes: num(p["minutes"]) ?? 0, months: num(p["warranty_months"]) ?? 24, quick: yes(p["quick"]) }));

export async function readEstimates(port: StaffPort, rest: string | null, locale: string): Promise<EstimateRead | null> {
  const job = await jobFor(port, rest);
  if (job === null) return null;
  const id = job["id"];
  const may = (table: string) => port.me().can(table, "read");
  const [estimates, lines, approvals, chosen, packages, settings, person, mails, server, noted, online] = await Promise.all([
    port.rows("estimates", { where: [eq("job_id", id)] }),
    port.rows("estimate_lines", { where: [eq("job_id", id)], order: "position.asc" }),
    port.rows("approvals", { where: [eq("job_id", id), eq("kind", "answered")] }),
    port.rows("approval_lines", { where: [eq("job_id", id)] }),
    port.rows("packages", { where: [eq("kind_id", job["kind_id"])], order: "position.asc" }),
    port.rows("settings", { limit: 1 }),
    may("people") && idOf(job["person_id"]) !== null ? port.row("people", String(job["person_id"])) : null,
    may("messages") ? port.rows("messages", { where: [eq("job_id", id), among("kind", ["approve", "approve_reminder"])] }) : [],
    port.mails().catch(() => null),
    may("spoken") ? port.rows("spoken", { where: [eq("job_id", id), eq("kind", "answer")] }) : [],
    port.status.open().catch(() => false),
  ]);
  return {
    job, person, shop: settings[0] ?? {}, noServer: server === false, online,
    noted: new Map(noted.flatMap((n) => (idOf(n["estimate_id"]) === null ? [] : [[String(n["estimate_id"]), n] as const]))),
    estimates: [...estimates].sort((a, b) => (num(a["version"]) ?? 0) - (num(b["version"]) ?? 0)),
    lines: groupBy([...lines].sort((a, b) => (num(a["position"]) ?? 0) - (num(b["position"]) ?? 0) || Number(a["id"]) - Number(b["id"])), "estimate_id"),
    answers: new Map(approvals.flatMap((a) => (idOf(a["estimate_id"]) === null ? [] : [[String(a["estimate_id"]), a] as const]))),
    said: new Map(chosen.map((l) => [String(l["estimate_line_id"]), yes(l["chosen"])])),
    packages: packagesOf(packages, locale, str(job["language"])),
    mails: new Map(mails.filter((m) => m["kind"] === "approve").map((m) => [String(m["estimate_id"]), m])),
  };
}
export const linesOf = (read: EstimateRead, estimate: Row | null): Row[] => (estimate === null ? [] : (read.lines.get(String(estimate["id"])) ?? []));
export const answerTo = (read: EstimateRead, estimate: Row | null): Row | null => (estimate === null ? null : (read.answers.get(String(estimate["id"])) ?? null));
const isEu = (e: Row): boolean => e["price_type"] === "eu_form";
/** Those that wait for an answer, the newest first. */
const open = (estimates: readonly Row[], but: unknown): Row[] => estimates.filter((e) => e["state"] === "sent" && !isEu(e) && String(e["id"]) !== String(but ?? "")).sort((a, b) => (num(b["version"]) ?? 0) - (num(a["version"]) ?? 0));
export function standOf(read: EstimateRead, estimate: Row): Stand {
  // An EU form stays an offer beside a newer version; any other is replaced by it.
  if (estimate["state"] === "sent" && !isEu(estimate) && open(read.estimates, null)[0] !== estimate) return "superseded";
  if (estimate["state"] !== "answered") return estimate["state"] as Stand;
  return (num(answerTo(read, estimate)?.["lines_yes"]) ?? 0) > 0 ? "approved" : "declined";
}
/** The version nobody has answered that this one takes the place of. */
export const replacedBy = (read: Pick<EstimateRead, "estimates">, draft: Row | null): Row | null => open(read.estimates, draft?.["id"])[0] ?? null;
/** An EU form that still binds the shop: it stays valid beside whatever is sent after it. */
export const besideOf = (read: EstimateRead, draft: Row | null): Row | null => read.estimates.find((e) => e["state"] === "sent" && isEu(e) && String(e["id"]) !== String(draft?.["id"] ?? "")) ?? null;
/** The version this draft was to replace, when its customer answered it first. */
export function answeredMeanwhile(read: EstimateRead, draft: Row | null): Row | null {
  const before = draft === null ? undefined : read.estimates.find((e) => String(e["id"]) === String(draft["replaces_id"] ?? ""));
  return before?.["state"] === "answered" ? before : null;
}
/** What is agreed already: the work on the job, or the answers when their work is not written yet. */
export const agreedBefore = (read: EstimateRead): number => Math.max(num(read.job["approved_total"]) ?? 0, [...read.answers.values()].reduce((n, a) => n + Math.round((num(a["gross"]) ?? 0) * 100), 0) / 100);
const hasWork = (read: Pick<EstimateRead, "job" | "answers">): boolean => (num(read.job["live_lines"]) ?? 0) > 0 || [...read.answers.values()].some((a) => (num(a["lines_yes"]) ?? 0) > 0);
export const draftOf = (read: Pick<EstimateRead, "estimates">): Row | null => [...read.estimates].reverse().find((e) => e["state"] === "draft") ?? null;
/** The one an answer belongs to: the newest that waits for one, else the newest that ever went out. */
export const askedOf = (read: EstimateRead): Row | null => [...read.estimates].reverse().find((e) => e["state"] === "sent") ?? [...read.estimates].reverse().find((e) => e["state"] !== "draft") ?? null;

/** What a mail about an estimate does today: it goes to an address, or why none goes. */
export type Reach = { mail: string } | { none: "address" | "text" | "off" | "server" };
export function reachOf(read: Pick<EstimateRead, "job" | "person" | "shop" | "noServer">): Reach {
  const mail = str(read.person?.["email"]);
  if (!yes(read.shop["approve_on"] ?? true)) return { none: "off" };
  if (mail === null) return { none: "address" };
  if (read.noServer === true) return { none: "server" };
  return (read.job["channel"] ?? "mail") === "text" ? { none: "text" } : { mail };
}
/** "l…@example.com": enough to see whose it is on a screen others can read. */
export const veiled = (mail: string): string => mail.replace(/^(.)[^@]*/, "$1…");

// ── a draft ──────────────────────────────────────────────────────────────────
export interface NewLine {
  type: "work" | "part" | "check" | "note";
  title: string;
  note?: string | null;
  quantity?: number;
  price?: number | null;
  package_id?: string | null;
  minutes?: number | null;
  warranty_months?: number;
  part_state?: string | null;
  urgency?: string | null;
  position: number;
}
const rowOf = (line: NewLine): Row => Object.fromEntries(Object.entries({ quantity: 1, ...line, ...(line.type === "part" ? { part_state: line.part_state ?? "new" } : {}) }).filter(([, v]) => v !== null && v !== undefined));
/** The first line of a draft makes the draft with it, so looking at an empty page leaves nothing behind. */
export const beginDraft = (port: StaffPort, read: EstimateRead, lines: readonly NewLine[], key: string, more: Row = {}): Promise<Row> =>
  port.save("estimates", { job_id: read.job["id"], kind: hasWork(read) ? "extra" : "first", ...(maySend(port) ? { replaces_id: replacedBy(read, null)?.["id"] ?? null } : {}), ...more }, { clientKey: key, ...(lines.length === 0 ? {} : { children: { estimate_lines: lines.map(rowOf) } }) });
export const addLine = (port: StaffPort, estimateId: string, line: NewLine): Promise<Row> => saveOnce(port, "estimate_lines", { estimate_id: estimateId, ...rowOf(line) }, "estimate_id");
export async function removeLine(port: StaffPort, id: string): Promise<void> {
  // A finding that was put on this line may be put on another again.
  for (const f of await port.rows("findings", { where: [eq("estimate_line_id", id)] })) await port.update("findings", String(f["id"]), { estimate_line_id: null });
  await port.remove("estimate_lines", id).catch((error: unknown) => {
    if (refusalOf(error)?.status !== 404) throw error;
  });
}
const COPIED = ["type", "package_id", "title", "note", "quantity", "unit", "price", "tax_rate", "minutes", "part_state", "warranty_months", "urgency"];
/** A new draft with the lines of a version that went out, for what changed. That version stays as it was sent. */
export async function copyDraft(port: StaffPort, read: EstimateRead, from: Row, key: string, load?: Load): Promise<Row> {
  const old = linesOf(read, from);
  const lines = old.map((l, i) => Object.fromEntries([...COPIED.filter((c) => l[c] != null).map((c) => [c, l[c]]), ["position", i + 1]]));
  const keep = Object.fromEntries(["price_type", "intro", "max_price", "days", "loan_item", "loan_cost", "extras_text", "info_text"].filter((c) => from[c] != null).map((c) => [c, from[c]]));
  const draft = await port.save("estimates", { job_id: read.job["id"], kind: hasWork(read) ? "extra" : "first", replaces_id: replacedBy(read, null)?.["id"] ?? null, ...keep }, { clientKey: key, children: { estimate_lines: lines } });
  // The customer sees the photos beside each line: the new version shows them again.
  const shown = old.map((l) => photosIn(l["photos"]));
  if (shown.some((refs) => refs.length > 0)) {
    const made = await port.rows("estimate_lines", { where: [eq("estimate_id", draft["id"])], order: "position.asc" });
    for (const [i, line] of made.entries()) if ((shown[i]?.length ?? 0) > 0 && photosIn(line["photos"]).length === 0) await copyPhotos(port, shown[i], String(line["id"]), load);
  }
  return draft;
}
/** The lines of a draft the customer has agreed to meanwhile, by their words: sent again, they would be paid twice. */
export function agreedAlready(read: EstimateRead, draft: Row): Row[] {
  const same = (l: Row) => `${String(l["type"])} ${(str(l["title"]) ?? "").trim().toLowerCase()}`;
  const agreed = new Set([...read.answers.keys()].flatMap((id) => (read.lines.get(id) ?? []).filter((l) => read.said.get(String(l["id"])) === true).map(same)));
  return linesOf(read, draft).filter((l) => l["type"] !== "note" && agreed.has(same(l)));
}
/** The answer came first: the draft goes on with what is new, beside what was agreed. */
export async function keepNewLines(port: StaffPort, read: EstimateRead, draft: Row): Promise<void> {
  for (const line of agreedAlready(read, draft)) await removeLine(port, String(line["id"]));
  await port.update("estimates", String(draft["id"]), { replaces_id: null, kind: hasWork(read) ? "extra" : "first" });
}

// ── sending ──────────────────────────────────────────────────────────────────
/** Something else happened to these estimates than the screen shows; nothing was sent. */
export class Moved extends Error {
  readonly why: "answered" | "changed" | "sent" | "old" | "other" | "limit" | "unsafe";
  constructor(why: "answered" | "changed" | "sent" | "old" | "other" | "limit" | "unsafe") {
    super(why);
    this.why = why;
  }
}
const seenAs = (lines: readonly Row[]): string => JSON.stringify(lines.map((l) => [String(l["id"]), str(l["title"]), str(l["note"]), num(l["quantity"]), num(l["price"]), num(l["tax_rate"])]));
/** Adminium moves a job on from an answer only while it waits for one. */
async function waits(port: StaffPort, jobId: string): Promise<void> {
  const job = await port.row("jobs", jobId);
  if (job !== null && ["received", "checking"].includes(String(job["state"])) && (num(job["open_estimates"]) ?? 0) > 0) await port.update("jobs", jobId, { state: "waiting_approval" });
}
/**
 * A draft goes out as the screen shows it, or not at all: a line somebody changed, an answer that came first and a version
 * sent meanwhile all stop it. Sent twice after a lost answer, it finds itself sent. Adminium takes back the version it
 * replaces in the same save, and lets one wait for an answer at a time, an EU form aside: of two sent at once, one is out.
 */
export async function sendEstimate(port: StaffPort, shown: { read: EstimateRead; draft: Row }): Promise<Row> {
  const { draft, read } = shown;
  const id = String(draft["id"]);
  const jobId = String(read.job["id"]);
  const [estimates, lines] = await Promise.all([port.rows("estimates", { where: [eq("job_id", jobId)] }), port.rows("estimate_lines", { where: [eq("estimate_id", id)], order: "position.asc" })]);
  const now = byId(estimates);
  const mine = now.get(id);
  if (mine === undefined) throw new Moved("changed");
  const same = seenAs([...lines].sort((a, b) => (num(a["position"]) ?? 0) - (num(b["position"]) ?? 0) || Number(a["id"]) - Number(b["id"]))) === seenAs(linesOf(read, draft));
  if (mine["state"] !== "draft") {
    if (!same) throw new Moved("sent");
    await waits(port, jobId).catch(() => undefined);
    return mine;
  }
  const before = replacedBy(read, draft);
  const first = now.get(String(mine["replaces_id"] ?? "")) ?? (before === null ? undefined : now.get(String(before["id"])));
  if (first?.["state"] === "answered") throw new Moved("answered");
  const [last] = open(estimates, id);
  if (!same || String(last?.["id"] ?? "") !== String(before?.["id"] ?? "")) throw new Moved("changed");
  if (str(mine["valid_until"]) !== null && String(mine["valid_until"]).slice(0, 10) <= todayAt(port)) throw new Moved("old");
  const extra = hasWork(read) ? "extra" : "first";
  if (String(mine["replaces_id"] ?? "") !== String(last?.["id"] ?? "") || mine["kind"] !== extra) await port.update("estimates", id, { replaces_id: last?.["id"] ?? null, kind: extra });
  // The price that may not rise is the job's own rule from here on.
  if (extra === "first" && str(mine["price_type"]) !== null && mine["price_type"] !== read.job["price_type"]) await port.update("jobs", jobId, { price_type: mine["price_type"] });
  let sent: Row;
  try {
    sent = await port.update("estimates", id, { state: "sent" }, undefined, { total: mine["total"], lines_count: mine["lines_count"] });
  } catch (error) {
    const r = refusalOf(error);
    if (r?.code === "ROW_CHANGED") throw new Moved("changed");
    if (r?.code === "BALANCE_EXCEEDED") throw new Moved("other");
    if (r !== null && last !== undefined && (await port.row("estimates", String(last["id"])))?.["state"] === "answered") throw new Moved("answered");
    throw error;
  }
  // The estimate is out, whatever happens to this: the next page that needs it does it again.
  await waits(port, jobId).catch(() => undefined);
  return sent;
}

// ── an answer ────────────────────────────────────────────────────────────────
export type How = "phone" | "counter" | "message";
export interface Said {
  estimate: Row;
  chosen: ReadonlyMap<string, boolean>;
  how: How;
  /** Who said it, and who of the shop writes it down. */
  name: string;
  staffId: string | null;
  message: string;
  /** The signature's file, once it was sent. */
  signature: string | null;
}
/** They did not answer yet: they want to be called, or they asked something. It names the job alone, so the estimate stays open. */
export const noteAsked = (port: StaffPort, asked: { estimate: Row; how: How | null; name: string; staffId: string | null; words: string }, key: string): Promise<Row> =>
  port.save("spoken", {
    job_id: asked.estimate["job_id"], kind: asked.words.trim() === "" ? "call" : "question", channel: asked.how ?? "phone", name: asked.name, noted_by_staff: asked.staffId,
    ...(asked.words.trim() === "" ? {} : { words: asked.words.trim() }),
  }, { clientKey: key });
/** The shop's own reminder of an estimate that is out: Adminium writes it, with the lines and their prices. */
export const remindAgain = (port: StaffPort, estimate: Row): Promise<Row> => port.update("estimates", String(estimate["id"]), { remind_again_at: new Date(port.now()).toISOString() });
/** How long a draft holds once it is out: as long as Adminium gives a new one. */
export const newLastDay = (port: StaffPort, draft: Row): string => addDays(todayAt(port), isEu(draft) ? 30 : 21);

/** The words of one answer: another choice is another press, so a second try never passes for the first one. */
export const saidAs = (said: Said): string => JSON.stringify([said.estimate["id"], [...said.chosen], said.how, said.name, said.staffId, said.message, said.signature]);
/**
 * Adminium takes the answer as if it had been given on the customer's page, and the shop's own note stands beside it: who of
 * the team it was, the words of a message, a signature. Tried again after the first half, only the second is made.
 */
export async function noteAnswer(port: StaffPort, said: Said, key: string): Promise<void> {
  const jobId = String(said.estimate["job_id"]);
  await waits(port, jobId);
  // What is out never changes: these are the very lines that were read out.
  const [job, asked] = await Promise.all([port.row("jobs", jobId), port.rows("estimate_lines", { where: [eq("estimate_id", said.estimate["id"])], order: "position.asc" })]);
  const customer = idOf(job?.["person_id"]) === null ? null : await port.row("people", String(job!["person_id"])).catch(() => null);
  const lines = asked.filter((l) => l["type"] !== "note").sort((a, b) => (num(a["position"]) ?? 0) - (num(b["position"]) ?? 0) || Number(a["id"]) - Number(b["id"])).map((l) => ({ id: String(l["id"]), title: String(l["title"]), gross: num(l["gross"]) ?? 0, yes: said.chosen.get(String(l["id"])) === true }));
  await port.status.note({
    dropOff: String(job?.["drop_off_id"]), about: str(job?.["title_theirs"]), version: num(said.estimate["version"]) ?? 1, estimate: String(said.estimate["id"]), lines, channel: said.how,
    name: said.name.trim() === "" || said.name === str(customer?.["name"]) ? null : said.name, key,
  });
  await port.save("spoken", {
    job_id: jobId, estimate_id: said.estimate["id"], kind: "answer", channel: said.how, name: said.name, noted_by_staff: said.staffId,
    ...(said.message.trim() === "" ? {} : { words: said.message.trim() }), ...(said.signature === null ? {} : { signature: said.signature }),
  }, { clientKey: key });
}
const PLAIN = /^(yes|yep|yeah|ok|okay|sure|fine|ja|jo|jep|passt|gut|oui|ja tak|ano|نعم|好|好的|可以|是)$/iu;
/** "Yes" to an estimate of several lines does not say which. */
export const isPlainYes = (text: string, lines: number): boolean => lines > 1 && PLAIN.test(text.trim().replace(/[\s.!,)👍]+$/u, ""));

/** The least of the limits that hold: of whoever is signed in, and of whoever says they stand here. */
export function limitOf(team: readonly Row[], people: readonly (string | null)[]): number | null {
  const limits = team.filter((p) => people.includes(String(p["id"]))).map((p) => num(p["phone_answer_limit"])).filter((n): n is number => n !== null);
  return limits.length === 0 ? null : Math.min(...limits);
}
const RUNS = /manager|owner|leitung|inhaber|chef/i;
/** Who may note a sum like this on the phone: whoever runs the shop, when the team list says who that is. */
export const whoMay = (team: readonly Row[], total: number): Row | null => team.find((p) => RUNS.test(str(p["role_note"]) ?? "") && total <= (num(p["phone_answer_limit"]) ?? Number.POSITIVE_INFINITY)) ?? null;
/** A colleague named in a note is told of it. */
export const mention = (person: Row): string => (str(person["user_id"]) === null ? String(person["name"]) : `@[${String(person["name"])}](${String(person["user_id"])})`);

export const addNote = (port: StaffPort, jobId: unknown, body: string): Promise<Row> => saveOnce(port, "job_notes", { job_id: jobId, body }, "job_id");
/** Words to the customer, by mail or text as they want it; `answers`: the question these words answer. */
export const writeTo = (port: StaffPort, jobId: unknown, body: string, answers: Row | null = null): Promise<Row> => saveOnce(port, "job_notes", { job_id: jobId, body, to_customer: true, ...(answers === null ? {} : answersTo(answers)) }, "job_id");
/** A question comes from the customer's page or from a talk: the reply names the one it was. */
export const answersTo = (asked: Row): Row => ("words" in asked ? { answers_spoken_id: asked["id"] } : { answers_id: asked["id"] });
/** They were called, as they asked: the wish is met, and stands on nobody's list any more. */
export const noteCalled = (port: StaffPort, wish: Row, body: string): Promise<Row> => saveOnce(port, "job_notes", { job_id: wish["job_id"], body, called: true, ...answersTo(wish) }, "job_id");
const markOf = (asked: Row): string => `${"words" in asked ? "s" : "a"}${String(asked["id"])}`;
/** The newest question nobody replied to; a job says how many are open. */
export function openQuestion(job: Row, said: readonly Row[], notes: readonly Row[]): Row | undefined {
  if ((num(job["questions_open"]) ?? 0) < 1) return undefined;
  const replied = new Set(notes.flatMap((n) => [...(idOf(n["answers_id"]) === null ? [] : [`a${String(n["answers_id"])}`]), ...(idOf(n["answers_spoken_id"]) === null ? [] : [`s${String(n["answers_spoken_id"])}`])]));
  return said.find((a) => a["kind"] === "question" && !replied.has(markOf(a)));
}
/** The newest wish for a call, while the job says that one is open. */
export const openWish = (job: Row, said: readonly Row[]): Row | undefined => ((num(job["wish_open"]) ?? 0) < 1 ? undefined : said.find((a) => a["kind"] === "call"));
/** What was asked, wherever it was. */
export const wordsAsked = (asked: Row | null | undefined): string | null => str(asked?.["words"]) ?? str(asked?.["question"]);

// ── what waits ───────────────────────────────────────────────────────────────
export interface Asking {
  job: Row;
  person: Row | null;
  estimate: Row;
  at: string;
  stand: "open" | "expired" | "declined" | "draft";
  asks: "question" | "call" | null;
  /** The question or the wish for a call. */
  approval: Row | null;
  /** They were written to today: when, and whether by the reminder that goes by itself. */
  reminded: { at: string; own: boolean } | null;
  /** What the shop last noted since it went out. */
  note: Row | null;
}
export interface Lacking {
  job: Row;
  person: Row | null;
  part: Row;
}
export interface WaitingRead {
  drafts: Asking[];
  answers: Asking[];
  parts: Lacking[];
}
export async function readWaiting(port: StaffPort): Promise<WaitingRead> {
  const [asked, stand, short, drafts] = await Promise.all([
    port.rows("jobs", { where: [{ column: "open_estimates", op: "gte", value: 1 }] }),
    port.rows("jobs", { where: [eq("state", "waiting_approval")] }),
    port.rows("jobs", { where: [{ column: "parts_missing", op: "gte", value: 1 }] }),
    port.rows("estimates", { where: [eq("state", "draft"), { column: "lines_count", op: "gte", value: 1 }] }),
  ]);
  const others = drafts.length === 0 ? [] : await port.rows("jobs", { where: [among("id", ids(drafts, "job_id"))] });
  const jobs = [...byId([...asked, ...stand, ...others]).values()].filter((j) => !yes(j["ended"]) && j["state"] !== "ready");
  const lacking = short.filter((j) => !yes(j["ended"]));
  const [estimates, answered, spoken, notes, mails, parts, people] = await Promise.all([
    port.rows("estimates", { where: [among("job_id", ids(jobs))] }),
    port.rows("approvals", { where: [among("job_id", ids(jobs))] }),
    port.rows("spoken", { where: [among("job_id", ids(jobs)), among("kind", ["call", "question"])] }),
    port.rows("job_notes", { where: [among("job_id", ids(jobs))] }),
    port.rows("messages", { where: [among("job_id", ids(jobs)), eq("kind", "approve_reminder"), eq("state", "sent")] }),
    port.rows("job_parts", { where: [among("job_id", ids(lacking)), eq("missing", 1)] }),
    port.rows("people", { where: [among("id", ids([...jobs, ...lacking], "person_id"))] }),
  ]);
  const of = { estimates: groupBy(estimates, "job_id"), approvals: groupBy([...answered, ...spoken], "job_id"), notes: groupBy(notes, "job_id"), mails: groupBy(mails, "job_id"), people: byId(people) };
  const today = todayAt(port);
  const isToday = (at: unknown) => str(at) !== null && dayIn(String(at), port.zone()) === today;
  const answers: Asking[] = [];
  const unsent: Asking[] = [];
  for (const job of jobs) {
    const id = String(job["id"]);
    const versions = [...(of.estimates.get(id) ?? [])].sort((a, b) => (num(b["version"]) ?? 0) - (num(a["version"]) ?? 0));
    const person = of.people.get(String(job["person_id"])) ?? null;
    const out = versions.find((e) => e["state"] === "sent") ?? versions.find((e) => e["state"] !== "draft");
    const draft = versions.find((e) => e["state"] === "draft" && (num(e["lines_count"]) ?? 0) > 0);
    if (draft !== undefined) unsent.push({ job, person, estimate: draft, at: String(draft["created_at"]), stand: "draft", asks: null, approval: null, reminded: null, note: null });
    if (out === undefined) continue;
    const said = lastSaid(of.approvals.get(id) ?? []);
    const state = out["state"];
    const declined = state === "answered" && job["state"] === "waiting_approval" && (num(job["live_lines"]) ?? 0) === 0 && said.some((a) => String(a["estimate_id"]) === String(out["id"]) && a["kind"] === "answered" && (num(a["lines_yes"]) ?? 0) === 0);
    if (state !== "sent" && !declined && !(state === "expired" && draft === undefined)) continue;
    const at = String(out["sent_at"] ?? out["created_at"]);
    const question = openQuestion(job, said, of.notes.get(id) ?? []);
    const call = openWish(job, said);
    const since = newest(of.notes.get(id) ?? [], "created_at").filter((n) => String(n["created_at"]) >= at);
    const own = newest(of.mails.get(id) ?? [], "sent_at").find((m) => isToday(m["sent_at"]));
    const wrote = since.find((n) => yes(n["to_customer"]) && idOf(n["answers_id"]) === null && idOf(n["answers_spoken_id"]) === null && isToday(n["created_at"]))?.["created_at"] ?? (isToday(out["remind_again_at"]) ? out["remind_again_at"] : undefined);
    answers.push({
      job, person, estimate: out, at, stand: state === "sent" ? "open" : declined ? "declined" : "expired",
      asks: question !== undefined ? "question" : call !== undefined ? "call" : null, approval: question ?? call ?? null,
      reminded: wrote !== undefined ? { at: String(wrote), own: false } : own !== undefined ? { at: String(own["sent_at"]), own: true } : null,
      note: since.find((n) => !yes(n["to_customer"])) ?? null,
    });
  }
  const oldest = (a: Asking, b: Asking) => a.at.localeCompare(b.at);
  const jobOfPart = byId(lacking);
  return {
    drafts: unsent.sort(oldest),
    answers: answers.sort(oldest),
    parts: parts.map((part) => ({ part, job: jobOfPart.get(String(part["job_id"]))!, person: of.people.get(String(jobOfPart.get(String(part["job_id"]))?.["person_id"])) ?? null })).sort((a, b) => String(a.part["created_at"]).localeCompare(String(b.part["created_at"])) || Number(a.part["id"]) - Number(b.part["id"])),
  };
}
/** They said no to everything: the item goes back as it came, and the customer is told that it is ready. */
export async function giveBack(port: StaffPort, job: Row): Promise<Row> {
  const now = await port.row("jobs", String(job["id"]));
  if ((num(now?.["untold_checks"]) ?? 0) > 0) throw new Moved("unsafe");
  return port.update("jobs", String(job["id"]), { state: "ready", outcome: "declined" });
}
/** Another day is promised: Adminium tells the customer by itself. */
export const promise = (port: StaffPort, job: Row, at: string): Promise<Row> => port.update("jobs", String(job["id"]), { promised_at: at });

// ── parts ────────────────────────────────────────────────────────────────────
/**
 * Where a part is. A shop without a stock says itself whether it is here; the others are what the stock answered, and come
 * with it: `held` is what the stock said last, never a promise.
 */
export type Place =
  | { at: "here" | "missing" | "looking" | "held" | "waiting" | "released" | "fitted" | "back" }
  | { at: "expected"; day: string; late: number }
  | { at: "some"; got: number; of: number };
export function placeOf(part: Row, today: string): Place {
  if (part["state"] === "given_back") return { at: "back" };
  if (part["state"] === "fitted") return { at: "fitted" };
  const due = dueOf(part);
  const expected = (): Place | null => (due === null ? null : { at: "expected", day: due, late: Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${due}T12:00:00Z`)) / 86_400_000)) });
  const [got, all] = [num(part["part_got"]) ?? 0, num(part["qty"]) ?? 1];
  switch (part["part_state"]) {
    case "held":
    case "fulfilled": return { at: "held" };
    case "released": return { at: "released" };
    case "waiting":
    case "ordered": return got > 0 && got < all ? { at: "some", got, of: all } : (expected() ?? { at: "waiting" });
  }
  if (part["state"] === "wanted") return { at: "looking" };
  return yes(part["here"]) ? { at: "here" } : (expected() ?? { at: "missing" });
}
/** What the stock finds for a few letters. No shop has one here yet, so a part is typed. */
export interface Stock {
  find: (text: string) => Promise<{ id: string; name: string; there: number; free: number; price: number | null }[]>;
}
export const stockOf = (_: StaffPort): Stock | null => null;

export interface PartsRead {
  job: Row;
  /** The customer, for whoever may read one. */
  person: Row | null;
  parts: Row[];
  lines: Map<string, Row>;
  /** Parts among the work whose place on this list Adminium has yet to write. */
  coming: Row[];
  /** Whoever tells the customer, and whoever tells the counter. */
  tells: boolean;
  prices: boolean;
  shop: Row;
}
export async function readParts(port: StaffPort, rest: string | null): Promise<PartsRead | null> {
  const job = await jobFor(port, rest);
  if (job === null) return null;
  const reads = port.me().can("people", "read") && idOf(job["person_id"]) !== null;
  const [person, parts, lines, settings] = await Promise.all([reads ? port.row("people", String(job["person_id"])) : null, port.rows("job_parts", { where: [eq("job_id", job["id"])] }), port.rows("job_lines", { where: [eq("job_id", job["id"])] }), port.rows("settings", { limit: 1 })]);
  const listed = new Set(ids(parts, "job_line_id"));
  return {
    job, person, parts, lines: byId(lines), tells: maySend(port), prices: "work_total" in job, shop: settings[0] ?? {},
    coming: lines.filter((l) => l["type"] === "part" && num(l["live"]) === 1 && !yes(job["ended"]) && !listed.has(String(l["id"]))),
  };
}
export const setHere = (port: StaffPort, id: string, here: boolean): Promise<Row> => port.update("job_parts", id, { here });
export const fitPart = (port: StaffPort, id: string): Promise<Row> => port.update("job_parts", id, { state: "fitted" });
export const oldPart = (port: StaffPort, id: string, what: string): Promise<Row> => port.update("job_parts", id, { old_part: what });
/** Who brings a part that is not here, and when. */
export const partComes = (port: StaffPort, id: string, patch: { supplier?: string | null; expected_on?: string | null }): Promise<Row> => port.update("job_parts", id, patch);
/** A part nobody needs after all: Adminium takes its line off the job with it, so it is not billed either. */
export const notNeeded = (port: StaffPort, id: string): Promise<Row> => port.update("job_parts", id, { state: "given_back" });
/** Room left of what the customer lets the shop spend without asking: used, all, and whether this fits. */
export function limitWith(job: Row, gross: number): { used: number; all: number; fits: boolean } | null {
  const all = num(job["limit_amount"]);
  if (all === null || all <= 0) return null;
  const used = (Math.round((num(job["limit_total"]) ?? 0) * 100) + Math.round(gross * 100)) / 100;
  return { used, all, fits: used <= all };
}
export interface NewPart {
  title: string;
  qty: number;
  price: number;
  way: "within_limit" | "warranty";
}
/**
 * A part the customer did not approve by an estimate: within what they let the shop spend, or at the shop's own cost.
 * Adminium holds the limit, for whoever does not see what is left of it too.
 */
export async function addPart(port: StaffPort, read: PartsRead, part: NewPart): Promise<Row> {
  if (part.way === "within_limit" && read.prices) {
    const job = await port.row("jobs", String(read.job["id"]));
    const withTax = yes(read.shop["prices_with_tax"] ?? true);
    const gross = moneyOf({ quantity: part.qty, price: part.price, tax_rate: read.shop["tax_rate"] }, withTax).total;
    if (job === null || limitWith(job, gross)?.fits !== true) throw new Moved("limit");
  }
  return saveOnce(port, "job_lines", { job_id: read.job["id"], source: part.way, type: "part", title: part.title.trim(), quantity: part.qty, price: part.way === "warranty" ? 0 : part.price, part_state: "new" }, "job_id").catch((error: unknown) => {
    throw refusalOf(error)?.code === "BALANCE_EXCEEDED" ? new Moved("limit") : error;
  });
}
/** The customer is asked: the part goes on the draft, which the counter sends. */
export async function askFor(port: StaffPort, job: Row, line: Omit<NewLine, "position" | "type">, key: string): Promise<Row> {
  const estimates = await port.rows("estimates", { where: [eq("job_id", job["id"])] });
  const draft = draftOf({ estimates: [...estimates].sort((a, b) => (num(a["version"]) ?? 0) - (num(b["version"]) ?? 0)) });
  if (draft === null) {
    const approvals = await port.rows("approvals", { where: [eq("job_id", job["id"])] });
    const read = { job, estimates, answers: new Map(approvals.filter((a) => a["kind"] === "answered").map((a) => [String(a["estimate_id"]), a])) } as unknown as EstimateRead;
    return beginDraft(port, read, [{ ...line, type: "part", position: 1 }], key);
  }
  const there = await port.rows("estimate_lines", { where: [eq("estimate_id", draft["id"])] });
  // Sent again after a lost answer, it is there already.
  if (!there.some((l) => l["type"] === "part" && str(l["title"]) === line.title.trim())) await addLine(port, String(draft["id"]), { ...line, title: line.title.trim(), type: "part", position: Math.max(0, ...there.map((l) => num(l["position"]) ?? 0)) + 1 });
  return draft;
}

// ── from the findings to an estimate ─────────────────────────────────────────
export interface FindingsRead extends EstimateRead {
  findings: Row[];
  /** The line a finding is on, and the version that line belongs to. */
  on: Map<string, { line: Row; estimate: Row }>;
  prices: boolean;
  /** Who took the item in: they price it and send it. */
  takenInBy: string | null;
}
export async function readFindings(port: StaffPort, rest: string | null, locale: string): Promise<FindingsRead | null> {
  const read = await readEstimates(port, rest, locale);
  if (read === null) return null;
  const [findings, drop] = await Promise.all([port.rows("findings", { where: [eq("job_id", read.job["id"]), eq("seen_later", false)] }), port.row("drop_offs", String(read.job["drop_off_id"]))]);
  const estimates = byId(read.estimates);
  const lines = byId([...read.lines.values()].flat());
  const on = new Map(findings.flatMap((f) => {
    const line = lines.get(String(f["estimate_line_id"] ?? ""));
    const estimate = line === undefined ? undefined : estimates.get(String(line["estimate_id"]));
    return line === undefined || estimate === undefined ? [] : [[String(f["id"]), { line, estimate }] as const];
  }));
  return { ...read, findings, on, prices: "work_total" in read.job, takenInBy: str(drop?.["taken_in_by"]) };
}
/** What a finding needs, as it was ticked: a part, and work by a package or in words. */
export interface Need {
  finding: Row;
  title: string;
  part: boolean;
  price: number | null;
  packageId: string | null;
  work: string;
}
/** A first word for a line, out of what was written down. */
export function titleFrom(body: string): string {
  const first = (body.trim().split(/[.\n:;!?]/)[0] ?? "").trim();
  return first.length <= 60 ? first : `${first.slice(0, 57).replace(/\s+\S*$/, "")} …`;
}
const bare = (said: string) => said.trim().replace(/[.!?:;]+$/, "").toLowerCase();
export function linesFor(need: Need, packages: readonly Package[], position: number, prices: boolean): NewLine[] {
  const body = str(need.finding["body"]);
  // A short finding is already the name of its line: the customer does not read it twice.
  const about = { note: body !== null && bare(body) === bare(need.title) ? null : body, urgency: str(need.finding["urgency"]) };
  const pack = packages.find((p) => p.id === need.packageId);
  const work = pack?.said ?? need.work.trim();
  const out: NewLine[] = [];
  if (need.part) out.push({ type: "part", title: need.title.trim(), ...about, ...(prices ? { price: need.price } : {}), position });
  if (pack !== undefined || work !== "" || !need.part) {
    out.push({
      type: "work", title: work === "" ? need.title.trim() : work, ...(need.part ? { urgency: about.urgency } : about), position: position + out.length,
      ...(pack === undefined ? (prices && !need.part ? { price: need.price } : {}) : { minutes: pack.minutes, warranty_months: pack.months, ...(prices ? { price: pack.price, package_id: pack.price === null ? null : pack.id } : { package_id: pack.id }) }),
    });
  }
  return out;
}
/** What a column of photos holds: a list, or its text on a database that keeps it as one. */
export function photosIn(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((p) => (typeof p === "string" ? p : String((p as Row)["ref"] ?? ""))).filter((p) => p !== "");
  const text = str(v);
  if (text === null) return [];
  try {
    return text.trimStart().startsWith("[") ? photosIn(JSON.parse(text)) : [text];
  } catch {
    return [];
  }
}
export type Load = (url: string) => Promise<Blob>;
const loaded: Load = async (url) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`a photo answered ${String(answer.status)}`);
  return answer.blob();
};
/** A photo belongs to one row, so the line gets its own copy of it. Without a connection the line stands without its photo. */
export async function copyPhotos(port: StaffPort, from: unknown, lineId: string, load: Load = loaded): Promise<boolean> {
  const refs = photosIn(from).slice(0, 6);
  try {
    const photos: string[] = [];
    for (const [i, ref] of refs.entries()) {
      const picture = await load(port.fileUrl(ref)!);
      photos.push(await port.upload("estimate_lines", "photos", picture, `${String(i + 1)}.${/png|webp/.exec(picture.type)?.[0] ?? "jpg"}`, lineId));
    }
    if (photos.length > 0) await port.update("estimate_lines", lineId, { photos });
    return true;
  } catch {
    return false;
  }
}
export interface Given {
  estimate: Row;
  /** A photo that did not come along. */
  photosLost: boolean;
}
/** The ticked findings go on the draft, or make it. A second try finds what the first one wrote and goes on from there. */
export async function putOnEstimate(port: StaffPort, read: FindingsRead, needs: readonly Need[], key: string, load?: Load): Promise<Given> {
  const fresh = await port.rows("estimates", { where: [eq("job_id", read.job["id"])] });
  const draft = draftOf({ estimates: [...fresh].sort((a, b) => (num(a["version"]) ?? 0) - (num(b["version"]) ?? 0)) });
  const there = draft === null ? [] : await port.rows("estimate_lines", { where: [eq("estimate_id", draft["id"])], order: "position.asc" });
  let position = Math.max(0, ...there.map((l) => num(l["position"]) ?? 0)) + 1;
  const wanted = needs.map((need) => {
    const lines = linesFor(need, read.packages, position, read.prices);
    position += lines.length;
    return { need, lines };
  });
  let estimate = draft;
  // A package the shop has not priced is on no estimate: its words are, and the counter prices them.
  const unpriced = (error: unknown): boolean => refusalOf(error)?.column === "package_id";
  if (estimate === null) {
    const all = wanted.flatMap((w) => w.lines);
    estimate = await beginDraft(port, { ...read, estimates: fresh }, all, key).catch((error: unknown) => {
      if (!unpriced(error)) throw error;
      return beginDraft(port, { ...read, estimates: fresh }, all.map((l) => ({ ...l, package_id: null })), key);
    });
  }
  const has = (list: readonly Row[], line: NewLine) => list.find((l) => l["type"] === line.type && str(l["title"]) === line.title && (str(l["note"]) ?? null) === (line.note ?? null));
  if (draft !== null) {
    for (const line of wanted.flatMap((w) => w.lines)) {
      if (has(there, line) !== undefined) continue;
      try {
        await addLine(port, String(estimate["id"]), line);
      } catch (error) {
        if (!unpriced(error)) throw error;
        await addLine(port, String(estimate["id"]), { ...line, package_id: null });
      }
    }
  }
  const lines = await port.rows("estimate_lines", { where: [eq("estimate_id", estimate["id"])] });
  let photosLost = false;
  for (const { need, lines: mine } of wanted) {
    const line = has(lines, mine[0]!);
    if (line === undefined) continue;
    if (photosIn(need.finding["photos"]).length > 0 && photosIn(line["photos"]).length === 0) photosLost = !(await copyPhotos(port, need.finding["photos"], String(line["id"]), load)) || photosLost;
    await port.update("findings", String(need.finding["id"]), { estimate_line_id: line["id"] });
  }
  return { estimate, photosLost };
}
/** The day an EU form binds the shop to, at the least. */
export const euUntil = (estimate: Row, today: string): string => str(estimate["valid_until"])?.slice(0, 10) ?? addDays(today, 30);
