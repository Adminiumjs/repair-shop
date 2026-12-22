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
| `paper.test.ts` | + 128 |
| `port.test.ts` | + 144 |

`CONTRACT_ENGINES=sqlite` runs one database only, and `CONTRACT_DB_SUFFIX` keeps two runs on one machine apart.
