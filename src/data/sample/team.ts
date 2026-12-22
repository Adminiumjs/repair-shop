/** Who works in the made-up shop: people Adminium makes with the sample, each with a role of the app. */
import stories from "./stories.json" with { type: "json" };

const ROLE: Record<string, string> = { counter: "counter", technician: "technician", "technician with prices": "technician-prices", manager: "manager" };
const mailOf = (name: string) => `${name.toLowerCase().split(" ").join(".")}@example.com`;
export const TEAM = stories.staff.map((s) => ({ key: s.id, name: s.name, email: mailOf(s.name), role: ROLE[s.role]! }));
