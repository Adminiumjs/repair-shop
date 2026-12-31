# Repair Shop

An app for [Adminium](https://adminium.dev) for shops that repair what a customer brings in: bikes, phones, household appliances, cars, clothes and shoes. It runs on your own database.

- **At the counter:** an item is taken in with its fault, photos and a signature, and gets a tag with a number. A drop-off can hold several jobs.
- **Estimates:** the customer says yes or no to each line. What was agreed becomes work on the job, and nothing else does.
- **On the bench:** my jobs, a board, a checklist, working time and the parts a job waits for. A technician sees no price and no customer's address unless the shop says so.
- **At the end:** handover, invoices without gaps in their numbers, payments, and what nobody came for.

It needs no add-on. With one for payments (Stripe, PayPal or Square) an invoice can be paid online. Its invoices are its own, on paper and by mail.

With the add-on Invoices & Receipts, the mail carries the invoice as a PDF (in Arabic and Chinese as a page to open and print). Switch e-invoices on there, with the day they start: from that day on an invoice whose details are complete is made as an e-invoice when it goes out, and stays as it went out. A credit note or a cancellation takes the form of its invoice. Where the law asks for an e-invoice and something is missing for one, such as a company's town, that is said before the invoice is saved. Invoices from before that day stay as they are. The seller's details on these papers are those of the add-on's settings: type the shop's name, address and tax numbers there, and tick "small business" if you charge no VAT. Until a name is typed there, the PDF shows the shop's own name and address.

## Try it

```sh
npm install
npm run dev
```

The address it prints opens the shop's page for customers. `/today?side=staff` is the counter of a made-up shop, and `&as=timo` signs in somebody else who works there (`miriam`, `jonas`, `timo`, `aylin`, `henrik`, `sofia`, `katja`). Nothing is kept: a reload is the shop as it was.

## Where things are

| | |
|---|---|
| `src/manifest/` | The tables with their rules, the states, roles, messages and public doors. `npm run manifest` writes `manifest.json` from it |
| `src/manifest/pending.ts` | What waits for a later Adminium, and the exact place where each goes in |
| `src/app/`, `src/components/` | The frame, the addresses, and the parts every screen is drawn from |
| `src/screens/<part>/` | The screens: `counter`, `workshop`, `estimates`, `money`, `setup`, and `slot` for customers |
| `src/staff/ports/<part>.ts` | What a part reads and writes, over the one port in `src/staff/port.ts` |
| `src/data/sample/` | The made-up shop. `npm run sample` writes the file an owner can add from Adminium |
| `src/data/world.ts` | The app's own rules in memory, so a screen on the sample is refused what a real shop would refuse |
| `translations/<part>/` | The words, in eight languages. One that is not whole yet shows English |
| `src/contract/` | The app on a real Adminium, on SQLite, PostgreSQL and MySQL, as each person of the shop |

## Checks

```sh
npm run build        # the manifest, the types and the pages
npm test             # without a server; the contract tests skip themselves
npm run contract     # with one: see src/contract/README.md
```

MIT, see `LICENSE`.
