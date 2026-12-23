/**
 * The customer's own page, as staff work with it: an answer that was given on the phone or at the counter is noted through
 * Adminium, which writes it as it writes one pressed on the page, and the page's link is handed over by hand.
 */
import { str, type Row } from "../../data/rows.ts";

export interface Noted {
  /** The drop-off whose page it is, the job's name on it, and the version that was read out. */
  dropOff: string;
  about: string | null;
  version: number;
  estimate: string;
  /** The lines that take a yes or a no, in their order. */
  lines: readonly { id: string; title: string; gross: number; yes: boolean }[];
  channel: "counter" | "phone" | "message";
  /** Whose word it was, when it was not the customer's own. */
  name: string | null;
  key: string;
}
export interface PageLink {
  link: string;
  endsAt: string | null;
}
export interface StatusDoor {
  /** Whether a customer's browser reaches the page: Adminium has an address on the internet. */
  open(): Promise<boolean>;
  note(said: Noted): Promise<void>;
  /** The page's link, to hand over by hand; `fresh`: a new one, and the old one stops. */
  link(dropOff: string, fresh?: boolean): Promise<PageLink>;
}

interface Card {
  state: string;
  proof?: string;
  about: { value?: unknown } | null;
  version: { value?: unknown } | null;
  lines?: { title: { value?: unknown } | null; adds: { gross: string } | null }[];
}
/** Refused as Adminium would: somebody was quicker, or what was read out is no longer what is asked. */
const refused = (why: string): Error => Object.assign(new Error("What was read out is no longer what is asked."), { status: 409, code: "CONFLICT", details: { why } });
const hundredths = (text: string): number => Math.round(Number(text) * 100);

/**
 * The card that shows this very estimate. Cards bear no number of a row, so it is known by what it is about, its version and
 * its lines. Two alike in all of that (the same work on two bikes of one name) stand in the order of their jobs: `nth`.
 */
export function cardOf(cards: readonly Card[], said: Pick<Noted, "about" | "version" | "lines">, nth = 0): Card | null {
  const same = cards.filter((c) => {
    if (c.state !== "open" || c.proof === undefined || str(c.about?.value) !== said.about || Number(c.version?.value) !== said.version) return false;
    const lines = (c.lines ?? []).filter((l) => l.adds !== null);
    return lines.length === said.lines.length && lines.every((l, i) => str(l.title?.value) === said.lines[i]!.title && hundredths(l.adds!.gross) === Math.round(said.lines[i]!.gross * 100));
  });
  return same[nth] ?? null;
}

export interface StatusWays {
  get<T>(path: string): Promise<{ status: number; body: T | null }>;
  post<T>(path: string, body: unknown): Promise<T>;
  where(): Promise<{ connection: string; table: string }>;
  /** How many open estimates on the same drop-off, of an earlier job, are alike in all a card shows. */
  before(said: Noted): Promise<number>;
  /** The answer that stands to an estimate already. */
  standing(estimate: string): Promise<{ row: Row; chosen: ReadonlyMap<string, boolean> } | null>;
  me: string | null;
}
export function statusDoor(ways: StatusWays): StatusDoor {
  let open: Promise<boolean> | null = null;
  return {
    // Its own page answers so to anybody: there, or no such page.
    open: () =>
      (open ??= ways.get("/x/status").then(({ status }) => {
        // No answer at all says nothing: asked again next time.
        if (status !== 200 && status !== 404) open = null;
        return status === 200;
      })),
    note: async (said) => {
      const at = await ways.where();
      const query = new URLSearchParams({ ...at, row: said.dropOff });
      const { status, body } = await ways.get<{ data: { cards: Card[] } }>(`/api/v1/status-answers?${query.toString()}`);
      if (body === null) throw status >= 400 && status < 500 ? Object.assign(new Error("The page of this drop-off cannot be read."), { status, code: status === 403 ? "FORBIDDEN" : "NOT_FOUND" }) : new Error("no answer");
      const card = cardOf(body.data.cards, said, await ways.before(said));
      if (card === null) {
        // A first try that got no answer may have been saved: the same words by the same person are that answer.
        const there = await ways.standing(said.estimate);
        if (there !== null && ways.me !== null && String(there.row["noted_by"]) === ways.me && there.row["channel"] === said.channel && said.lines.every((l) => there.chosen.get(l.id) === l.yes)) return;
        throw refused(there === null ? "changed" : "answered");
      }
      // Adminium's own amounts, added up in millionths: what is sent is the sum it reckons itself, to the last place.
      const gross = card.lines!.filter((l) => l.adds !== null).reduce((n, l, i) => n + (said.lines[i]!.yes ? Math.round(Number(l.adds!.gross) * 1e6) : 0), 0);
      await ways.post("/api/v1/status-answers", { ...at, row: said.dropOff, proof: card.proof, choices: said.lines.map((l) => l.yes), gross: (gross / 1e6).toFixed(6), key: said.key, channel: said.channel, ...(said.name === null ? {} : { name: said.name.slice(0, 120) }) });
    },
    link: async (dropOff, fresh = false) => (await ways.post<{ data: PageLink }>(`/api/v1/status-links${fresh ? "/renew" : ""}`, { ...(await ways.where()), row: dropOff })).data,
  };
}
