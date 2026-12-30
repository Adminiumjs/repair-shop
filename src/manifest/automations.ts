/**
 * What happens by itself, each rule one the owner can switch off. The rules that move a job hear a value that holds the state
 * and its condition together, so it never matters which of the two came first; after a save by staff they run within a minute.
 */
import { l } from "./labels.ts";
import { COUNTER, MANAGER, TECHNICIAN, TECHNICIAN_PRICES } from "./role-keys.ts";

type Word = Record<string, unknown>;
const node = (id: string, kind: string, title: string, more: Word = {}) => ({ id, kind, title: l(title), ...more });
const is = (field: string, right: string | number) => ({ left: { field }, op: "is", right });
const updated = (table: string, changedColumn: string, ...when: Word[]) => ({ kind: "record", event: "updated", table, changedColumn, when });
const created = (table: string, ...when: Word[]) => ({ kind: "record", event: "created", table, ...(when.length === 0 ? {} : { when }) });
const every = (everyMinutes: "10" | "60", table: string, once: boolean, ...where: Word[]) => ({ kind: "schedule", schedule: { kind: "interval", everyMinutes }, forEach: { table, where, once } });

const rule = (key: string, name: string, trigger: Word, title: string, action: Word) => ({
  key,
  name: l(name),
  enabled: true,
  trigger,
  graph: { version: 1, nodes: [node("t", "trigger", name), node("a", "action", title, { action })] },
});
/**
 * A rule by the clock that looks again before it acts. Its rows are found at the tick and acted on a moment later: whoever
 * says something else of the row in between is never overruled by it.
 */
const stillSo = (key: string, name: string, trigger: Word, again: Word, title: string, action: Word) => {
  const one = rule(key, name, trigger, title, action);
  const [first, last] = [one.graph.nodes[0]!, one.graph.nodes[1]!];
  return { ...one, graph: { version: 1, nodes: [first, node("still", "condition", name, { condition: again }), last] } };
};
const set = (values: Record<string, string>) => ({ kind: "record.update", values });
/** A number or a mark reads the same in every language, and Adminium wants title and message in the same ones. */
const inEach = (title: Word, body: string) => ({ ...Object.fromEntries(Object.keys(title).map((tag) => [tag, body])), ...l(body) });
const tell = (roles: string[], title: string, body?: string, urgent = false) => ({ kind: "notification", to: { roles }, title: l(title), ...(body === undefined ? {} : { body: inEach(l(title), body) }), ...(urgent ? { urgent: true } : {}) });

/** To the technician who has the job, or, while nobody has it, to the bench. */
const tellTech = (title: string, body: string) => ({ kind: "notification", to: { column: "technician_id.user_id", else: { roles: BENCH } }, title: l(title), body: inEach(l(title), body) });

const FRONT = [COUNTER, MANAGER];
const BENCH = [TECHNICIAN, TECHNICIAN_PRICES];

export const AUTOMATIONS = [
  // ── moves ──
  rule("go", "An approved job goes on", updated("jobs", "go", is("go", 1)), "Put it on the bench's list", set({ state: "to_do" })),
  rule("park", "A job without its parts waits", updated("jobs", "park", is("park", 1)), "Let it wait for parts", set({ state: "waiting_parts" })),
  rule("wake", "A job wakes with its last part", updated("jobs", "wake", is("wake", 1)), "Put it on the bench's list", set({ state: "to_do" })),
  rule("close", "A drop-off closes with its last job", updated("drop_offs", "all_over", is("all_over", 1)), "Close the drop-off", set({ state: "closed" })),
  rule("free", "Parts of a job that is over are let go", every("60", "job_parts", false, is("free", 1)), "Let the part go", set({ state: "given_back", let_go: "true" })),
  // Refused while the stock cannot be asked: the part stays as it is, staff can say themselves whether it is here, and it is tried again.
  rule("ask", "A part from the stock is asked for", created("job_parts", is("ask", 1)), "Ask the stock for it", set({ state: "wanted", from_stock: "true" })),
  // Asked again as it stands: a part somebody has said is here meanwhile is not set aside in the stock as well.
  stillSo("ask-again", "A part not asked for yet is asked for", every("10", "job_parts", false, is("ask", 1)), is("ask", 1), "Ask the stock for it", set({ state: "wanted", from_stock: "true" })),
  rule("open-left", "A job nobody collects gets its own case", every("60", "jobs", true, is("state", "ready"), { left: { field: "due_2_at" }, op: "more_than_ago", right: { amount: 1, unit: "minutes" } }), "Open the case", { kind: "record.create", table: "left_items", values: { job_id: "{{record.id}}" } }),
  // ── told to staff ──
  rule("tell-slot", "Somebody asks for a slot", created("drop_offs", is("state", "requested")), "Tell the counter", tell(FRONT, "A drop-off slot is asked for", "{{record.number}}")),
  rule("tell-answered", "An estimate is answered", created("approvals", is("kind", "answered"), { left: { field: "lines_yes" }, op: "gt", right: 0 }), "Tell the counter", tell(FRONT, "An estimate was answered", "{{job_id.number}}: {{record.lines_yes}} approved, {{record.lines_no}} declined")),
  rule("tell-go", "An approved job is told to its technician", updated("jobs", "go", is("go", 1)), "Tell the technician", tellTech("An estimate was answered", "{{record.number}}")),
  rule("tell-declined", "Everything on an estimate is declined", created("approvals", is("kind", "answered"), is("lines_yes", 0)), "Tell the counter", tell(FRONT, "Everything was declined", "{{job_id.number}}")),
  rule("tell-question", "A customer asks something", created("approvals", { left: { field: "kind" }, op: "is_not", right: "answered" }), "Tell the counter at once", tell(FRONT, "A customer waits for an answer", "{{job_id.number}}: {{record.kind}}", true)),
  rule("tell-ran-out", "An estimate runs out", updated("estimates", "state", is("state", "expired")), "Tell the counter", tell(FRONT, "An estimate ran out unanswered", "{{job_id.number}}")),
  rule("tell-parts", "The last part of a job is here", updated("jobs", "wake", is("wake", 1)), "Tell the technician", tellTech("All parts are here", "{{record.number}}")),
  rule("tell-late", "A promised day has passed", every("60", "jobs", true, is("ended", 0), { left: { field: "state" }, op: "is_not", right: "ready" }, { left: { field: "promised_at" }, op: "more_than_ago", right: { amount: 1, unit: "minutes" } }), "Tell the counter", tell(FRONT, "A promised day has passed", "{{record.number}}")),
  rule("tell-over", "A job costs more than was agreed", updated("jobs", "over_told", is("over_told", 1)), "Tell the counter", tell(FRONT, "A job is over what was agreed", "{{record.number}}: {{record.over_pct}} %")),
  rule("tell-paid", "A payment comes in online", created("payments", is("way", "online")), "Tell the counter", tell(FRONT, "A payment came in", "{{invoice_id.number}}")),
  rule("tell-left", "An item is not collected", created("left_items"), "Tell the manager", tell([MANAGER], "An item was not collected", "{{job_id.number}}")),
];
