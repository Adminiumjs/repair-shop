/** What the counter keeps: customers and their items, drop-offs, and the jobs with what was written at the drop-off. */
import { shortName } from "../rows.ts";
import { answerRow, chosenRow } from "./estimates.ts";
import { addDays, both, dayOf, euros, jobLabel, later, link, OPEN, openDay, OVER, REGULARS, seqOf, stories, TODAY, type Both, type Made, type Sample, type Story } from "./maker.ts";

const STREETS = ["Ahornweg", "Marktgasse", "Am Teich", "Birkenallee", "Hafenstraße", "Beispielweg", "Probestraße", "Am Muster", "Lindenhof", "Rosengang"];
const fold = (text: string) => text.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]+/g, ".");
const FIXED: Record<string, Made> = {
  "Frieda Lorenz": { street: "Ahornweg 4" }, "Karl Lorenzen": { street: "Marktgasse 11" }, "Lore Lorbeer": { street: "Am Teich 2" }, "Anna Winter": { street: "Birkenallee 9" }, "Julia Sommer": { street: "Beispielweg 4" }, "Lena Krause": { street: "Probestraße 18" },
  "Nora Albrecht": { note: both(["Reach her on the second number while the phone is here.", "Unter der zweiten Nummer erreichbar, solange das Telefon hier ist."]) },
};
const itemLabel = (who: string, title: Both) => `item:${who}:${title[0]}`;

/** When each step of a job was reached, from what its story says. */
function steps(j: Story): Made {
  const checked = later(`${openDay(dayOf(j.received), dayOf(j.received) === "2027-03-08" ? 0 : 1)} 09:15`, dayOf(j.received) === "2027-03-08" ? 60 : 0);
  const order = ["received", "checking", "waiting_approval", "waiting_parts", "to_do", "in_work", "ready"].indexOf(j.state);
  const reached = (at: string) => (at > stories.clock ? stories.clock : at);
  const agreed = reached(j.since ?? later(checked, 330));
  return {
    received_at: j.received,
    ...(order >= 1 ? { checked_at: reached(checked) } : {}),
    ...(j.state === "waiting_approval" ? { asked_at: j.since } : order >= 3 ? { asked_at: reached(later(checked, 90)) } : {}),
    ...(j.state === "waiting_parts" ? { parts_waited_at: j.since } : {}),
    ...(order >= 4 ? { to_do_at: j.no === "R-1042" ? stories.r1042.v1.answered : agreed } : {}),
    ...(order >= 5 ? { in_work_at: j.no === "R-1042" ? stories.r1042.clock[0]![0] : j.state === "ready" ? later(j.readyAt!, -120) : `${TODAY} 09:45` } : {}),
    ...(j.state === "ready" ? { ready_at: j.readyAt, first_ready_at: j.readyAt, promised_at_ready: j.promised, due_1_at: `${addDays(dayOf(j.readyAt!), 7)} 09:00`, due_2_at: `${addDays(dayOf(j.readyAt!), 30)} 09:00`, due_3_at: `${addDays(dayOf(j.readyAt!), 60)} 09:00` } : {}),
  };
}

export function counterRows(s: Sample): void {
  // ── customers and items ──
  const names = [...new Set([...OPEN.map((j) => j.who), "Oskar Lindner", ...REGULARS])];
  names.forEach((name, i) => {
    s.add("people", { name, email: `${fold(name)}@example.com`, phone: `0341 0000 ${String(100 + i)}`, street: `${STREETS[i % STREETS.length]!} ${String(1 + ((i * 7) % 40))}`, zip: "04229", city: "Leipzig", language: "de-DE", ...FIXED[name], created_at: "2026-04-18 10:00" }, `person:${name}`);
  });
  s.add("people", { name: "Muster Kurier GmbH", company: "Muster Kurier GmbH", email: "kurier@example.com", street: "Am Muster 7", zip: "04229", city: "Leipzig", business: true, tax_id: "DE000000000", language: "de-DE", created_at: "2026-04-18 10:00" }, "person:Muster Kurier GmbH");
  s.add("people", { name: "Anna Winter", email: "anna.winter.2@example.com", phone: "0341 0000 199", street: "Hafenstraße 31", zip: "04229", city: "Leipzig", language: "de-DE", created_at: "2026-04-18 10:00" }, "person:Anna Winter 2");
  const item = (who: string, kind: string, title: Both, at: string, more: Made = {}) => {
    const label = itemLabel(who, title);
    if (!s.has(label)) s.add("items", { person_id: link(`person:${who}`), kind_id: link(`kind:${kind}`), public_name: title, created_at: at, ...more }, label);
    return link(label);
  };
  item("Frieda Lorenz", "bike", ["Blue e-bike", "Blaues E-Bike"], "2026-10-02 10:00");
  item("Frieda Lorenz", "bike", ["Red folding bike", "Rotes Faltrad"], "2026-05-05 10:00");
  item("Lena Krause", "bike", ["Grey e-bike", "Graues E-Bike"], "2026-04-18 10:00", { identifier: "4471" });

  // ── drop-offs: numbered as they came in, those a story names keep theirs ──
  interface Visit { label: string; made: string; fixed?: string | undefined; who?: string; row: Made }
  const visits: Visit[] = [];
  const arrived = (who: string, kind: string, received: string, more: Made = {}): Made => ({
    source: "counter", state: "arrived", person_id: link(`person:${who}`), kind_id: link(`kind:${kind}`), relation: "own", slip_printed_at: received, intake_done: true, intake_done_at: received, channel: "mail", language: "de-DE", keep_from: addDays(dayOf(received), 1247), ...more,
  });
  const seen = new Set<string>();
  for (const j of OPEN) {
    const label = `drop:${j.dropOff ?? j.no}`;
    if (seen.has(label)) continue;
    seen.add(label);
    visits.push({ label, made: j.received, fixed: j.dropOff, who: j.who, row: arrived(j.who, j.kind, j.received, { ...(j.leased === true ? { relation: "leased", owner_name: "Muster Leasing GmbH" } : {}), ...(j.reach === undefined ? {} : { reach_phone: j.reach }) }) });
  }
  for (const j of OVER) if (!j.quick) visits.push({ label: `drop:${j.no}`, made: j.received, who: j.who, row: arrived(j.who, j.kind, j.received, { state: "closed", closed_at: j.collected }) });
  stories.booked.forEach((b, i) => {
    const words = b.words === undefined ? both([b.kind, b.kind === "bike" ? "Fahrrad" : "Telefon"]) : both(b.words);
    visits.push({ label: `booked:${String(i + 1)}`, made: `${openDay("2027-03-01", i % 7)} ${String(10 + (i % 7))}:20`, row: { source: b.source ?? (i % 3 === 0 ? "phone" : "online"), state: "booked", new_name: b.who, new_email: `${fold(b.who)}@example.com`, new_phone: `0341 0000 ${String(300 + i)}`, kind_id: link(`kind:${b.kind}`), item_words: words, slot_at: `${b.day} ${b.day === "2027-03-13" ? "10:00" : "09:00"}`, slot_remind_at: `${addDays(b.day, -1)} 09:00`, channel: "mail", language: "de-DE", keep_from: addDays("2027-03-01", 30) } });
  });
  stories.requests.forEach((r, i) => {
    visits.push({ label: `request:${String(i + 1)}`, made: `${TODAY} ${["07:52", "08:31", "09:05"][i]!}`, row: { source: "online", state: "requested", new_name: r.who, new_email: `${fold(r.who)}@example.com`, kind_id: link(`kind:${r.kind}`), item_words: both(r.words), slot_at: `${r.day} 09:00`, channel: "mail", language: "de-DE", keep_from: addDays(TODAY, 30) } });
  });
  // The story's own numbers stand; the others fill the numbers between them in the order they came.
  const taken = new Set(visits.flatMap((v) => (v.fixed === undefined ? [] : [seqOf(v.fixed)])));
  visits.sort((a, b) => a.made.localeCompare(b.made));
  let next = 418 - visits.length + 1;
  const numbered = visits.map((v) => {
    if (v.fixed !== undefined) return { v, n: seqOf(v.fixed) };
    while (taken.has(next)) next += 1;
    return { v, n: next++ };
  });
  for (const { v, n } of numbered) s.add("drop_offs", { ...v.row, number_seq: n, number: `D-${String(n).padStart(4, "0")}`, created_at: v.made }, v.label);
  for (const { v } of numbered) if (v.who !== undefined) s.add("signatures", { drop_off_id: link(v.label), signed_name: v.who, signed_at: v.made, created_at: v.made });

  // ── jobs ──
  const jobs: { no: string; row: Made }[] = [];
  for (const j of OPEN) {
    jobs.push({
      no: j.no,
      row: {
        drop_off_id: link(`drop:${j.dropOff ?? j.no}`), item_id: item(j.who, j.kind, j.title, j.received), customer_short: shortName(j.who), kind_id: link(`kind:${j.kind}`), state: j.state,
        technician_id: j.tech === null ? null : link(`staff:${j.tech}`), fault: j.fault ?? (j.dropOff === "D-0418" ? both(stories.d0418.fault) : both(["Please have a look.", "Bitte einmal ansehen."])), public_title: j.title, title_theirs: j.title, promised_at: j.promised, price_type: "rough", limit_amount: 50, channel: "mail", language: "de-DE", ...(j.no === "R-1035" ? { code_refused: true } : {}),
        planned_minutes: j.no === "R-1042" ? stories.r1042.planned : j.kind === "bike" ? 50 : 30, outcome: j.outcome, warranty_case: j.comebackOf !== undefined, comeback_of: j.comebackOf === undefined ? null : link(jobLabel(j.comebackOf)), created_at: j.received, ...steps(j),
      },
    });
  }
  for (const j of OVER) {
    jobs.push({
      no: j.no,
      row: {
        ...(j.quick ? { quick: true } : { drop_off_id: link(`drop:${j.no}`), item_id: item(j.who, j.kind, j.title, j.received), customer_short: shortName(j.who), technician_id: link(`staff:${j.tech}`), promised_at: `${dayOf(j.collected)} 17:00`, promised_at_ready: `${dayOf(j.collected)} 17:00`, checked_at: later(j.received, 60), to_do_at: later(j.received, 60), in_work_at: later(j.ready, -90) }),
        kind_id: link(`kind:${j.kind}`), state: "collected", public_title: j.title, title_theirs: j.title, outcome: "repaired", price_type: "rough", channel: "mail", language: "de-DE", created_at: j.received, received_at: j.received, first_ready_at: j.ready, ready_at: j.ready, collected_at: j.collected, ended_at: j.collected,
      },
    });
  }
  jobs.sort((a, b) => a.no.localeCompare(b.no));
  for (const { no, row } of jobs) s.add("jobs", { ...row, number_seq: seqOf(no), number: no }, jobLabel(no));

  // ── what was written beside them ──
  for (const j of OPEN) for (const a of j.accessories ?? []) s.add("accessories", { job_id: link(jobLabel(j.no)), what: both(a) });
  s.add("accessories", { job_id: link(jobLabel("R-1042")), what: both(["Battery", "Akku"]) });
  s.add("accessories", { job_id: link(jobLabel("R-1042")), what: both(["Key", "Schlüssel"]) });
  s.add("marks", { job_id: link(jobLabel("R-1042")), place: both(["Frame", "Rahmen"]), what: "scratch" });
  const said: [string, string, string, string][] = [["R-1044", "phone", "repair_mode", "yes"], ["R-1044", "phone", "backup", "yes"], ["R-1044", "phone", "water", "no"], ["R-1044", "phone", "test_ok", "yes"], ["R-1042", "bike", "ebike", "yes"], ["R-1042", "bike", "battery_key", "yes"], ["R-1042", "bike", "faster", "no"]];
  for (const [no, kind, question, answer] of said) s.add("job_answers", { job_id: link(jobLabel(no)), question_id: link(`question:${kind}:${question}`), answer });
  const { note } = stories.r1042;
  s.add("job_notes", { job_id: link(jobLabel("R-1042")), body: both(note.text), by_name: "Miriam Roth", created_at: note.at });
  // ── what was done to Lena Krause's e-bike before, and what was said no to ──
  for (const h of stories.history.jobs) {
    const [title, drop, asked] = [both(["Grey e-bike", "Graues E-Bike"]), `drop:${h.no}`, `estimate:${h.no}:1`];
    const came = `${addDays(h.collected, -2)} 10:00`;
    const said = `${h.declined.at} 12:00`;
    const gone = `${h.collected} 16:30`;
    const n = seqOf(h.no) - 700;
    s.add("drop_offs", { ...arrived("Lena Krause", "bike", came, { state: "closed", closed_at: gone }), number_seq: n, number: `D-${String(n).padStart(4, "0")}`, created_at: came }, drop);
    s.add("jobs", {
      drop_off_id: link(drop), item_id: item("Lena Krause", "bike", ["Grey e-bike", "Graues E-Bike"], came), customer_short: "Lena K.", kind_id: link("kind:bike"), technician_id: link(`staff:${h.tech}`), state: "collected", public_title: title, title_theirs: title, outcome: "repaired", price_type: "rough", channel: "mail", language: "de-DE",
      promised_at: `${h.collected} 17:00`, promised_at_ready: `${h.collected} 17:00`, created_at: came, received_at: came, checked_at: later(came, 60), asked_at: later(came, 90), to_do_at: said, in_work_at: said, first_ready_at: later(gone, -60), ready_at: later(gone, -60), collected_at: gone, ended_at: gone, number_seq: seqOf(h.no), number: h.no,
    }, jobLabel(h.no));
    const work = (l: { type: string; title: string[]; gross: number }): Made => ({ type: l.type, title: both(l.title as unknown as Both), quantity: 1, price: euros(l.gross), tax_rate: 19, with_tax: true, warranty_months: 24, ...(l.type === "part" ? { part_state: "new" } : {}) });
    s.add("estimates", { job_id: link(jobLabel(h.no)), version: 1, kind: "first", price_type: "rough", state: "answered", with_tax: true, valid_until: addDays(dayOf(came), 21), created_at: later(came, 80), sent_at: later(came, 90), answered_at: said, seal: `sample-${h.no}-1` }, asked);
    const answer = s.add("approvals", { ...answerRow(h.no, 1, [...h.lines, h.declined], h.lines.map(() => true)), job_id: link(jobLabel(h.no)), estimate_id: link(asked), channel: "link", said_at: said, created_at: said });
    for (const [i, l] of [...h.lines, { type: "part", ...h.declined }].entries()) {
      const no = `line:${h.no}:1:${String(i + 1)}`;
      s.add("estimate_lines", { ...work(l), estimate_id: link(asked), position: i + 1, urgency: "urgency" in l ? l.urgency : "soon" }, no);
      const chosen = s.add("approval_lines", { approval_id: answer, estimate_line_id: link(no), ...chosenRow(l as unknown as Parameters<typeof chosenRow>[0]), chosen: i < h.lines.length, created_at: said });
      if (i < h.lines.length) s.add("job_lines", { ...work(l), job_id: link(jobLabel(h.no)), source: "approved", state: "approved", approval_line_id: chosen, created_at: said });
    }
  }
  // ── what went out to customers; one of them did not arrive ──
  const sent: [string, string, string, string?][] = [["received", "R-1033", "2027-03-05 10:12"], ["approve", "R-1042", stories.r1042.v1.sent], ["approve", "R-1032", "2027-03-08 15:10"], ["ready", "R-1033", "2027-03-08 16:30"], ["approve", "R-1028", "2027-03-08 17:05", "550 5.1.1 no such mailbox"], ["received", "R-1044", `${TODAY} 09:48`]];
  for (const [kind, no, at, error] of sent) {
    const { who, dropOff } = OPEN.find((j) => j.no === no)!;
    s.add("messages", { kind, state: error === undefined ? "sent" : "failed", person_id: link(`person:${who}`), drop_off_id: link(`drop:${dropOff ?? no}`), job_id: link(jobLabel(no)), to_address: `${fold(who)}@example.com`, language: "de-DE", due_at: at, created_at: at, ...(error === undefined ? { sent_at: at } : { error }) });
  }
  // Who rang the shop's bell instead of answering: "please call" is an answer to an estimate too.
  for (const j of OPEN as (Story & { call?: string })[]) if (j.call !== undefined) s.add("approvals", { job_id: link(jobLabel(j.no)), estimate_id: link(`estimate:${j.no}:1`), kind: "call", channel: "link", once: `sample-call-${j.no}`, said_at: j.call, created_at: j.call }, `call:${j.no}`);
}
