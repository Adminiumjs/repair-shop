/** A row as the screens hold one, from a live Adminium or from the sample, and the few ways a value is read out of it. */
export type Row = Record<string, unknown>;

export const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : typeof v === "number" ? String(v) : null);
export const num = (v: unknown): number | null => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
/** A yes: MySQL and SQLite say 1. */
export const yes = (v: unknown): boolean => v === true || v === 1 || v === "1";
export const idOf = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
/** The rows by their ids. */
export const byId = (rows: readonly Row[]): Map<string, Row> => new Map(rows.map((r) => [String(r["id"]), r]));
/** The rows in groups, by a link or any other value of theirs. */
/** What an item is called to its owner, on a paper, a mail or a page of theirs: in their language, else as the shop calls it. */
export const theirTitle = (job: Row): string | null => str(job["title_theirs"]) ?? str(job["public_title"]);
export function groupBy(rows: readonly Row[], column: string): Map<string, Row[]> {
  const out = new Map<string, Row[]>();
  for (const row of rows) {
    const key = idOf(row[column]);
    if (key !== null) out.set(key, [...(out.get(key) ?? []), row]);
  }
  return out;
}
/** A text the shop typed in more than one language, in the page's one: `{ "en-US": …, "de-DE": … }`, or plain text. */
export function wordsIn(v: unknown, locale: string): string {
  let words: unknown = v;
  if (typeof v === "string" && v.trimStart().startsWith("{")) {
    try {
      words = JSON.parse(v);
    } catch {
      return v;
    }
  }
  if (typeof words !== "object" || words === null) return str(v) ?? "";
  const all = words as Record<string, string>;
  const base = locale.split("-")[0]!;
  return all[locale] ?? Object.entries(all).find(([tag]) => tag.split("-")[0] === base)?.[1] ?? all["en-US"] ?? Object.values(all)[0] ?? "";
}
/** "Lena Krause" is "Lena K." at the bench and on every list others can see. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => w !== "");
  return words.length < 2 ? (words[0] ?? "") : `${words[0]!} ${words.at(-1)![0]!.toUpperCase()}.`;
}
/** The day a part is expected on: what the stock says, or what somebody of the shop wrote down. */
export const dueOf = (part: Row): string | null => (str(part["part_due"]) ?? str(part["expected_on"]))?.slice(0, 10) ?? null;
/** A name in every language it is written in. */
export const namesOf = (v: unknown): string[] => {
  const all: unknown = typeof v === "string" && v.startsWith("{") ? JSON.parse(v) : v;
  return typeof all === "object" && all !== null ? Object.values(all).filter((x): x is string => typeof x === "string" && x !== "") : str(all) === null ? [] : [String(all)];
};
