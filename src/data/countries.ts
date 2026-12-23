/** Which money a country pays with, and which country a clock stands in: proposals, to be changed by whoever knows better. */
const BY_CURRENCY = {
  EUR: "AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT",
  USD: "AS BQ EC FM GU IO MH MP PR PW SV TC TL US VG VI", GBP: "GB GG IM JE", CHF: "CH LI", DKK: "DK FO GL", NOK: "BV NO SJ", AUD: "AU CC CX HM KI NF NR TV", NZD: "CK NU NZ PN TK", XCD: "AG AI DM GD KN LC MS VC",
  XOF: "BF BJ CI GW ML NE SN TG", XAF: "CF CG CM GA GQ TD", XPF: "NC PF WF", MAD: "EH MA", ILS: "IL PS", ANG: "CW SX",
  AED: "AE", AFN: "AF", ALL: "AL", AMD: "AM", AOA: "AO", ARS: "AR", AWG: "AW", AZN: "AZ", BAM: "BA", BBD: "BB", BDT: "BD", BHD: "BH", BIF: "BI", BMD: "BM", BND: "BN", BOB: "BO", BRL: "BR", BSD: "BS", BTN: "BT", BWP: "BW", BYN: "BY", BZD: "BZ",
  CAD: "CA", CDF: "CD", CLP: "CL", CNY: "CN", COP: "CO", CRC: "CR", CUP: "CU", CVE: "CV", CZK: "CZ", DJF: "DJ", DOP: "DO", DZD: "DZ", EGP: "EG", ERN: "ER", ETB: "ET", FJD: "FJ", FKP: "FK", GEL: "GE", GHS: "GH", GIP: "GI", GMD: "GM", GNF: "GN", GTQ: "GT", GYD: "GY",
  HKD: "HK", HNL: "HN", HTG: "HT", HUF: "HU", IDR: "ID", INR: "IN", IQD: "IQ", IRR: "IR", ISK: "IS", JMD: "JM", JOD: "JO", JPY: "JP", KES: "KE", KGS: "KG", KHR: "KH", KMF: "KM", KPW: "KP", KRW: "KR", KWD: "KW", KYD: "KY", KZT: "KZ",
  LAK: "LA", LBP: "LB", LKR: "LK", LRD: "LR", LSL: "LS", LYD: "LY", MDL: "MD", MGA: "MG", MKD: "MK", MMK: "MM", MNT: "MN", MOP: "MO", MRU: "MR", MUR: "MU", MVR: "MV", MWK: "MW", MXN: "MX", MYR: "MY", MZN: "MZ", NAD: "NA", NGN: "NG", NIO: "NI", NPR: "NP",
  OMR: "OM", PAB: "PA", PEN: "PE", PGK: "PG", PHP: "PH", PKR: "PK", PLN: "PL", PYG: "PY", QAR: "QA", RON: "RO", RSD: "RS", RUB: "RU", RWF: "RW", SAR: "SA", SBD: "SB", SCR: "SC", SDG: "SD", SEK: "SE", SGD: "SG", SHP: "SH", SLE: "SL", SOS: "SO", SRD: "SR", SSP: "SS", STN: "ST", SYP: "SY", SZL: "SZ",
  THB: "TH", TJS: "TJ", TMT: "TM", TND: "TN", TOP: "TO", TRY: "TR", TTD: "TT", TWD: "TW", TZS: "TZ", UAH: "UA", UGX: "UG", UYU: "UY", UZS: "UZ", VES: "VE", VND: "VN", VUV: "VU", WST: "WS", YER: "YE", ZAR: "ZA", ZMW: "ZM", ZWG: "ZW",
} as const;
export const CURRENCIES: readonly string[] = Object.keys(BY_CURRENCY).sort();
const OF = new Map(Object.entries(BY_CURRENCY).flatMap(([currency, countries]) => countries.split(" ").map((country) => [country, currency] as const)));
export const currencyIn = (country: string | null): string | null => (country === null ? null : (OF.get(country) ?? null));
export function currenciesIn(locale: string): { value: string; label: string }[] {
  const names = new Intl.DisplayNames([locale], { type: "currency" });
  return CURRENCIES.map((value) => ({ value, label: `${names.of(value) ?? value} (${value})` })).sort((a, b) => a.label.localeCompare(b.label, locale));
}

const BY_CITY: Record<string, string> = {
  Berlin: "DE", Busingen: "DE", Vienna: "AT", Zurich: "CH", Vaduz: "LI", London: "GB", Belfast: "GB", Dublin: "IE", Paris: "FR", Brussels: "BE", Amsterdam: "NL", Luxembourg: "LU", Madrid: "ES", Lisbon: "PT", Rome: "IT", Copenhagen: "DK", Oslo: "NO", Stockholm: "SE", Helsinki: "FI", Reykjavik: "IS", Prague: "CZ",
  Bratislava: "SK", Budapest: "HU", Warsaw: "PL", Ljubljana: "SI", Zagreb: "HR", Belgrade: "RS", Sarajevo: "BA", Skopje: "MK", Tirane: "AL", Podgorica: "ME", Athens: "GR", Sofia: "BG", Bucharest: "RO", Chisinau: "MD", Kyiv: "UA", Kiev: "UA", Vilnius: "LT", Riga: "LV", Tallinn: "EE", Malta: "MT", Nicosia: "CY", Istanbul: "TR", Cairo: "EG", Casablanca: "MA", Tunis: "TN", Algiers: "DZ",
  Dubai: "AE", Riyadh: "SA", Jerusalem: "IL", Beirut: "LB", Amman: "JO", Johannesburg: "ZA", Lagos: "NG", Nairobi: "KE", Kolkata: "IN", Calcutta: "IN", Singapore: "SG", Hong_Kong: "HK", Taipei: "TW", Shanghai: "CN", Tokyo: "JP", Seoul: "KR", Bangkok: "TH", Jakarta: "ID", Manila: "PH", Sydney: "AU", Melbourne: "AU", Brisbane: "AU", Perth: "AU", Adelaide: "AU", Hobart: "AU", Darwin: "AU", Auckland: "NZ",
  New_York: "US", Chicago: "US", Denver: "US", Los_Angeles: "US", Phoenix: "US", Detroit: "US", Anchorage: "US", Honolulu: "US", Boise: "US", Toronto: "CA", Vancouver: "CA", Montreal: "CA", Halifax: "CA", Winnipeg: "CA", Edmonton: "CA", Regina: "CA", St_Johns: "CA", Mexico_City: "MX", Sao_Paulo: "BR", Buenos_Aires: "AR", Santiago: "CL", Bogota: "CO", Lima: "PE",
};
/** The country a shop is probably in: by its clock, else by the browser's language, `de-AT`. Null rather than a guess out of nothing. */
export function countryOf(zones: readonly string[], languages: readonly string[]): string | null {
  for (const zone of zones) {
    const country = BY_CITY[zone.split("/").at(-1)!];
    if (country !== undefined) return country;
  }
  return languages.map((l) => /-([A-Z]{2})$/.exec(l)?.[1]).find((c) => c !== undefined && OF.has(c)) ?? null;
}
