/** The rules by the clock whose late run would undo what somebody said meanwhile. */
import { describe, expect, it } from "vitest";

import { AUTOMATIONS } from "./automations.ts";

type Step = { kind: string; condition?: unknown };
type Clock = { trigger: { forEach?: { where: unknown[] } }; graph: { nodes: Step[] } };
const ruleOf = (key: string) => AUTOMATIONS.find((one) => one.key === key) as unknown as Clock;

describe("a rule by the clock that looks again before it acts", () => {
  it.each([["ask-again", "ask"]])("%s asks once more what it was started for", (key, field) => {
    const { trigger, graph } = ruleOf(key);
    expect(graph.nodes.map((one) => one.kind)).toEqual(["trigger", "condition", "action"]);
    // One of its own conditions, word for word: another one could keep it from ever acting.
    expect(trigger.forEach!.where).toContainEqual(graph.nodes[1]!.condition);
    expect(graph.nodes[1]!.condition).toMatchObject({ left: { field } });
  });
});
