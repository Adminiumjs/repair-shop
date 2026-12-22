/** The shop's own skin on its page for customers, when it has one. Until the page takes skins, every shop wears Bench. */
import type { CustomerConfig } from "@adminiumjs/public-client/config";

export async function wearSkin(config: CustomerConfig, again: () => Promise<CustomerConfig | null>): Promise<void> {
  void config;
  void again;
}
