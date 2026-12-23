/** What was asked, what was answered, and the work and parts that came of it. */
import { addDays, both, dayOf, euros, jobLabel, later, link, OPEN, OVER, packageLine, Person, stories, type Both, type Line, type Made, type Sample } from "./maker.ts";

interface Asked {
  no: string;
  kind: string;
  version: number;
  lines: Line[];
  sent?: string;
  extra?: boolean;
  /** Which lines were wanted, when and how; nothing while nobody answered. */
  answer?: { at: string; way: string; yes: boolean[] };
  state?: string;
}
/** A line as the job and the estimate both have it. */
const workRow = (l: Line): Made => ({
  type: l.type, title: both(l.title), quantity: 1, price: euros(l.gross), tax_rate: 19, with_tax: true, warranty_months: l.months ?? 24, ...(l.type === "part" ? { part_state: l.used === true ? "refurbished" : "new" } : {}),
});
const lineRow = (kind: string, l: Line): Made => ({ ...workRow(l), ...(l.package === undefined ? {} : { package_id: link(`package:${kind}:${l.package}`) }) });

/** What Adminium keeps of an answer: the line as it was read, its price, and the sum of what was wanted. */
const taxIn = (gross: number): number => Math.round(gross - gross / 1.19);
export const chosenRow = (l: { title: Both; gross: number }): Made => ({ title: both(l.title), net: euros(l.gross - taxIn(l.gross)), tax: euros(taxIn(l.gross)), gross: euros(l.gross) });
export function answerRow(no: string, version: number, lines: readonly { gross: number }[], yes: readonly boolean[]): Made {
  const wanted = lines.filter((_, i) => yes[i] === true).map((l) => l.gross);
  const [gross, tax] = [wanted.reduce((n, g) => n + g, 0), wanted.reduce((n, g) => n + taxIn(g), 0)];
  return { kind: "answered", version, seal: `sample-${no}-${String(version)}`, currency: "EUR", net: euros(gross - tax), tax: euros(tax), gross: euros(gross), lines_yes: wanted.length, lines_no: lines.length - wanted.length, language: "de-DE", once: `sample-${no}-${String(version)}` };
}

export function estimateRows(s: Sample): void {
  const wrote = (no: string, l: Line, source: string, at: string, more: Made = {}, label?: string) => s.add("job_lines", { ...workRow(l), job_id: link(jobLabel(no)), source, created_at: at, ...more }, label);
  /** An estimate with its lines and its answer; a line that was wanted becomes work on the job. */
  const asked = (a: Asked) => {
    const label = `estimate:${a.no}:${String(a.version)}`;
    const state = a.state ?? (a.answer !== undefined ? "answered" : a.sent !== undefined ? "sent" : "draft");
    const made = a.sent ?? "2027-03-09 09:30";
    s.add("estimates", { job_id: link(jobLabel(a.no)), version: a.version, kind: a.extra === true ? "extra" : "first", ...(a.version > 1 && a.extra !== true ? { replaces_id: link(`estimate:${a.no}:${String(a.version - 1)}`) } : {}), price_type: "rough", state, with_tax: true, valid_until: addDays(dayOf(made), 21), created_at: later(made, -10), ...(a.sent === undefined ? {} : { sent_at: a.sent, remind_at: later(a.sent, 48 * 60), seal: `sample-${a.no}-${String(a.version)}` }), ...(a.answer === undefined ? {} : { answered_at: a.answer.at }) }, label);
    a.lines.forEach((l, i) => s.add("estimate_lines", { ...lineRow(a.kind, l), estimate_id: link(label), position: i + 1, note: l.note === undefined ? null : both(l.note), urgency: l.urgency }, `line:${a.no}:${String(a.version)}:${String(i + 1)}`));
    if (a.answer === undefined) return;
    const { at, way, yes } = a.answer;
    const said = s.add("approvals", { ...answerRow(a.no, a.version, a.lines, yes), job_id: link(jobLabel(a.no)), estimate_id: link(label), channel: way, said_at: at, created_at: at, ...(a.no === "R-1042" ? { copied_at: stories.r1042.v1.copied.at, copied_by: new Person("miriam") } : {}) });
    a.lines.forEach((l, i) => {
      const line = s.add("approval_lines", { approval_id: said, estimate_line_id: link(`line:${a.no}:${String(a.version)}:${String(i + 1)}`), ...chosenRow(l), chosen: yes[i] === true, created_at: at });
      if (yes[i] === true) wrote(a.no, l, "approved", at, { approval_line_id: line }, `work:${a.no}:${String(a.version)}:${String(i + 1)}`);
    });
  };
  const part = (title: Both, gross: number): Line => ({ type: "part", title, gross });
  const lines = (list: unknown): Line[] => list as Line[];
  const { r1042, r1038, r1040, r1028 } = stories;

  asked({ no: "R-1042", kind: "bike", version: 1, lines: lines(r1042.v1.lines), sent: r1042.v1.sent, answer: { at: r1042.v1.answered, way: "link", yes: [true, true] } });
  asked({ no: "R-1042", kind: "bike", version: 2, extra: true, lines: lines(r1042.v2.lines), sent: r1042.v2.sent });
  asked({ no: "R-1040", kind: "phone", version: 1, lines: lines(r1040.v1.lines), sent: r1040.v1.sent, state: "superseded" });
  asked({ no: "R-1040", kind: "phone", version: 2, lines: lines(r1040.v2.lines), sent: r1040.v2.sent });
  asked({ no: "R-1038", kind: "phone", version: 1, lines: lines(r1038.lines) });
  asked({ no: "R-1028", kind: "bike", version: 1, lines: lines(r1028.lines), sent: "2027-03-08 17:05" });
  asked({ no: "R-1027", kind: "bike", version: 1, lines: [packageLine("large"), part(["Chain", "Kette"], 4200)], sent: "2027-03-04 11:30" });
  asked({ no: "R-1032", kind: "bike", version: 1, lines: [packageLine("city"), part(["Rear light, new", "Rücklicht, neu"], 1500)], sent: "2027-03-08 15:10" });
  asked({ no: "R-1030", kind: "phone", version: 1, lines: [part(["Display, new, fitted", "Display, neu, eingebaut"], 14900)], sent: "2027-03-05 16:20", answer: { at: "2027-03-09 08:12", way: "link", yes: [false] } });
  const refused = OPEN.find((j) => j.no === "R-1031")!;
  asked({ no: refused.no, kind: "bike", version: 1, lines: [refused.lines![0]!, { type: "part", title: refused.declined!.title, gross: refused.declined!.gross, urgency: refused.declined!.urgency }], sent: "2027-03-04 16:10", answer: { at: refused.declined!.at, way: "link", yes: [true, false] } });
  // Waiting for a part: the customer said yes, and the part is on its way.
  const prices: Record<string, number> = { "R-1024": 1800, "R-1026": 18900, "R-1029": 14900, "R-1036": 8900 };
  for (const j of OPEN.filter((o) => o.state === "waiting_parts")) {
    const more: Line[] = j.no === "R-1036" ? [part(["Brake pads, set", "Bremsbeläge, Satz"], 3800)] : [];
    asked({ no: j.no, kind: j.kind, version: 1, lines: [{ type: "part", title: both(j.part!.name), gross: prices[j.no]! }, ...more], sent: later(j.since!, -120), answer: { at: j.since!, way: "link", yes: [true, true] } });
    s.add("job_parts", { job_id: link(jobLabel(j.no)), job_line_id: link(`work:${j.no}:1:1`), title: both(j.part!.name), qty: 1, state: "typed", here: false, expected_on: j.part!.due, created_at: j.since });
  }

  // Agreed at the counter: no estimate.
  for (const j of OPEN) {
    if (["R-1031", "R-1042", "R-1040"].includes(j.no) || ["waiting_approval", "waiting_parts", "checking"].includes(j.state)) continue;
    const own: Line[] = j.lines ?? [j.no === "R-0934" ? part(["Battery, new, fitted", "Akku, neu, eingebaut"], 7900) : packageLine("small")];
    for (const [i, l] of own.entries()) wrote(j.no, l, l.source ?? (l.package === undefined ? "agreed" : "package"), j.received, {}, `agreed:${j.no}:${String(i + 1)}`);
  }
  for (const j of OVER) for (const [i, l] of j.lines.entries()) s.add("job_lines", { ...workRow(l), job_id: link(jobLabel(j.no)), source: l.package === undefined ? "agreed" : "package", created_at: j.received }, `done:${j.no}:${String(i + 1)}`);
  s.add("approvals", { job_id: link(jobLabel("R-1040")), estimate_id: link("estimate:R-1040:2"), kind: "question", channel: "link", once: "sample-question-R-1040", question: both(OPEN.find((j) => j.no === "R-1040")!.question!), said_at: "2027-03-09 10:07", created_at: "2027-03-09 10:07" });
}
