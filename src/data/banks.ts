/** Where a bank account is known by its IBAN. The United Kingdom has them too and goes by sort code and number. */
export const IBAN_COUNTRIES: readonly string[] = "AD AE AL AT AX AZ BA BE BG BH BY CH CY CZ DE DK EE ES FI FO FR GE GF GG GI GL GP GR HR HU IE IL IS IT JO KW KZ LB LC LI LT LU LV MC MD ME MF MK MQ MR MT MU NL NO PK PL PM PS PT QA RE RO RS SA SC SE SI SK SM TL TN TR UA VA VG XK YT".split(" ");
/** Until the shop names its country, an IBAN is asked for. */
export const byIban = (country: string | null): boolean => country === null || IBAN_COUNTRIES.includes(country);
