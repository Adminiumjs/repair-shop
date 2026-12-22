/** The app's eight languages, by their tags. Read by the build too, so nothing here may touch the page. */
export const LANGUAGES = ["en-US", "de-DE", "fr-FR", "da-DK", "cs-CZ", "ar-EG", "zh-CN", "zh-TW"] as const;
export type Language = (typeof LANGUAGES)[number];
