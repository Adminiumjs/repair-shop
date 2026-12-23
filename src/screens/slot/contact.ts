/** One field for a mail address or a phone number: which of the two somebody typed. */
export type Contact = { email: string; phone: null } | { email: null; phone: string };

const MAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$/;
/** What was typed, or null when it is neither. */
export function contactOf(typed: string): Contact | null {
  const text = typed.trim();
  if (text.includes("@")) return MAIL.test(text) && text.length <= 254 ? { email: text, phone: null } : null;
  const digits = text.replace(/\D/g, "");
  return /^\+?[\d\s()/.-]+$/.test(text) && digits.length >= 6 && digits.length <= 15 && text.length <= 40 ? { email: null, phone: text } : null;
}
