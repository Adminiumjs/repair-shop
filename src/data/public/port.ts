/** What the shop's page for customers reads and writes. `live.ts` is the shop's public API, `sample.ts` the made-up shop. */
export interface PublicPort {
  readonly source: "sample" | "live";
  now(): number;
  zone(): string;
  currency(): string;
}
