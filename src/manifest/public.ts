/**
 * What the shop's one public page may do: read which kinds of item it takes and which days are free, and ask for a slot. A
 * request is no booking and holds no place until the counter confirms it.
 *
 * While the shop keeps its slot page off, nothing can be asked for and no photo is taken. Its kinds, hours and closed days
 * can still be read: they are what it says of itself.
 */
const SLOTS_ON = { requireSetting: [{ table: "settings", column: "slots_online" }] };
const active = [{ column: "active", op: "eq", value: true }];

export const PUBLIC_ACCESS = [
  { table: "settings", methods: ["GET"], select: ["id", "shop_name", "street", "city", "phone", "reply_to", "hours_text", "slots_online", "weeks_ahead", "page_look"] },
  { table: "opening_hours", methods: ["GET"], select: ["id", "weekday", "open", "opens", "closes"], ...SLOTS_ON },
  { table: "kinds", methods: ["GET"], select: ["id", "key", "name", "item_word", "plural", "icon", "position"], filters: active, ...SLOTS_ON },
  { table: "kind_questions", methods: ["GET"], select: ["id", "kind_id", "key", "text", "answer", "choices", "position"], filters: [...active, { column: "online", op: "eq", value: true }], ...SLOTS_ON },
  // Which days ahead the shop is closed, and why when it says so.
  { table: "closures", methods: ["GET"], select: ["from_on", "to_on", "reason"], filters: [...active, { column: "to_on", op: "from-today" }], ...SLOTS_ON },
  // Free or full, never how many.
  { table: "drop_offs", kind: "availability", methods: ["GET"], ...SLOTS_ON },
  {
    table: "drop_offs",
    methods: ["POST"],
    select: ["id"],
    writable: ["new_name", "new_email", "new_phone", "kind_id", "item_words", "fault_words", "photos", "slot_at", "language", "terms_version", "client_key"],
    // Either a mail address or a phone number: the page asks for it, as no rule here can say "one of the two".
    requires: ["new_name", "kind_id", "fault_words", "slot_at"],
    defaults: { source: "online", state: "requested", channel: "mail" },
    clientKey: "client_key",
    uploads: ["photos"],
    humanCheck: true,
    anonymous: { perValue: { columns: ["new_email", "new_phone"], n: 2 }, perKeyHour: 60, perIpHour: 5, plainText: ["new_name"] },
    ...SLOTS_ON,
  },
];
