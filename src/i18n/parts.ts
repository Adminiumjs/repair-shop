/** The words come in parts, one folder of `translations/` each, so everybody who builds a part of the app writes in a folder of their own. */
export const PARTS = ["shared", "counter", "workshop", "estimates", "money", "setup", "slot"] as const;
export type Part = (typeof PARTS)[number];
/** Every word is there, and a test holds them to it. A language not listed shows the English word where its own is missing. */
export const WRITTEN = ["en-US", "de-DE", "da-DK", "fr-FR", "cs-CZ"] as const;
