/** The English words, and the type of every key: what a page falls back to when a language has no word. */
import counter from "../../translations/counter/en-US.json" with { type: "json" };
import estimates from "../../translations/estimates/en-US.json" with { type: "json" };
import money from "../../translations/money/en-US.json" with { type: "json" };
import setup from "../../translations/setup/en-US.json" with { type: "json" };
import shared from "../../translations/shared/en-US.json" with { type: "json" };
import slot from "../../translations/slot/en-US.json" with { type: "json" };
import workshop from "../../translations/workshop/en-US.json" with { type: "json" };

export const EN = { ...shared, ...counter, ...workshop, ...estimates, ...money, ...setup, ...slot } as const;
export type MessageKey = keyof typeof EN;
