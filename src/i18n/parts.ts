/** The words come in parts, one folder of `translations/` each, so everybody who builds a part of the app writes in a folder of their own. */
export const PARTS = ["shared", "counter", "workshop", "estimates", "money", "setup", "slot"] as const;
export type Part = (typeof PARTS)[number];
/** Written with every change. A language is added once it is whole; until then a page shows the English word. */
export const WRITTEN = ["en-US", "de-DE", "ar-EG", "zh-CN", "zh-TW"] as const;
