# The contract tests

They install this app on a built Adminium and act as each person of the shop. `ADMINIUM_REPO` names a built checkout of the release in `.github/workflows/contract.yml`; `TEST_POSTGRES_URL` and `TEST_MYSQL_URL` add the other two databases. Without them the files are skipped; `ADMINIUM_REQUIRE_CONTRACT=1` makes that a failure.

Each file opens a shop of its own with `shopOn(engine, name, port)` from `src/testing/shop.ts`, and takes twelve ports, four a database:

| File | Ports from `CONTRACT_PORT_BASE` (5141) |
|---|---|
| `base.test.ts` | + 0 |
| `install.test.ts` | + 16 |
| `counter.test.ts` | + 32 |
| `workshop.test.ts` | + 48 |
| `estimates.test.ts` | + 64 |
| `money.test.ts` | + 80 |
| `setup.test.ts` | + 96 |
| `slot.test.ts` | + 112 |
| `port.test.ts` | + 144 |
| `proof.test.ts` | + 160 |
| `first-day.test.ts` | + 176 |
| `signed.test.ts` | + 192 |
| `status.test.ts` | + 208 |
| `parts.test.ts` | + 224 |
| `einvoice.test.ts` | + 240 |
| `update.test.ts` | + 272 |
| `currency.test.ts` | + 288 |

`CONTRACT_ENGINES=sqlite` runs one database only, and `CONTRACT_DB_SUFFIX` keeps two runs on one machine apart.
