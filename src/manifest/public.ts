/**
 * What the shop's one public page may do: read which kinds of item it takes and which days are free, and ask for a slot. A
 * request is no booking and holds no place until the counter confirms it.
 *
 * Nothing answers while the shop keeps its slot page off.
 */
const SLOTS_ON = { requireSetting: [{ table: "settings", column: "slots_online" }] };
const active = [{ column: "active", op: "eq", value: true }];

export const PUBLIC_ACCESS = [
  { table: "settings", methods: ["GET"], select: ["id", "shop_name", "street", "city", "country", "phone", "reply_to", "hours_text", "slots_online", "weeks_ahead", "eu_on"] },
  { table: "opening_hours", methods: ["GET"], select: ["id", "weekday", "open", "opens", "closes"], ...SLOTS_ON },
  { table: "kinds", methods: ["GET"], select: ["id", "key", "name", "item_word", "plural", "icon", "position"], filters: active, ...SLOTS_ON },
  { table: "kind_questions", methods: ["GET"], select: ["id", "kind_id", "key", "text", "answer", "choices", "position"], filters: [...active, { column: "online", op: "eq", value: true }], ...SLOTS_ON },
  // Free or full, never how many.
  { table: "drop_offs", kind: "availability", methods: ["GET"], ...SLOTS_ON },
  {
    table: "drop_offs",
    methods: ["POST"],
    select: ["id"],
    writable: ["new_name", "new_email", "new_phone", "kind_id", "item_words", "fault_words", "photos", "slot_at", "language", "terms_version", "client_key"],
    requires: ["new_name", "new_email", "kind_id", "item_words", "slot_at"],
    defaults: { source: "online", state: "requested", channel: "mail" },
    clientKey: "client_key",
    uploads: ["photos"],
    humanCheck: true,
    anonymous: { perValue: { columns: ["new_email", "new_phone"], n: 2 }, perKeyHour: 60, perIpHour: 5 },
    ...SLOTS_ON,
  },
];
