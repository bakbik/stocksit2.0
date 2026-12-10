# מניות היתר · Yeter screener

Daily screen of the Tel Aviv Yeter index (מדד יתר) by the method in
`reference_data/פעולות בגיליון מניות היתר*.xlsx`. Live at https://stocks.ben-moshe.org.

- `/` — buy list ranked by potential, everything that passes the screen, or all 426 stocks
- `/stock/<id>` — every step of the method with its number, plus the quarters and years
- `/experiment` — the method put to the test: ₪10,000 on paper following the buy list, against the same sum in the S&P 500 and in TA-125, with a daily journal of every decision
- `/method` — the method in words, and where it differs from the sheet
- `/api/export` — CSV in the old `stocking_biz.py` Excel layout plus the screening columns
- `/api/upload` — the daily snapshot and the experiment's market data, uploaded from the owner's PC (`scripts/upload.ts`); needs `UPLOAD_SECRET`
- `/api/upload/status` — the last snapshot's time and the stocks the experiment holds, for the uploader
- `/api/refresh` — scrape Bizportal from the server and store a snapshot; no longer works on Vercel (see below), still useful locally

## How it works

`src/lib/bizportal.ts` scrapes Bizportal over plain HTTP (no browser), 10 stocks at a time,
about a minute for the whole index. `src/lib/screen.ts` is the Excel method as code;
`src/lib/screen.test.ts` checks it against the sheet's own formulas. Each refresh is stored
as one JSON snapshot (`src/lib/store.ts`): Postgres table `yeter_snapshots` when
`DATABASE_URL` is a postgres URL, otherwise files in `.data/snapshots/`. 180 days are kept.

## The experiment

`src/lib/experiment.ts` is the rulebook as a pure function (`step`): yesterday's state plus today's
snapshot and market data give today's state, orders, trades and journal entry.
`src/lib/experiment.test.ts` covers every rule. It is meant to be realistic for a small account at an
Israeli online broker: a decision becomes an order that fills at the next trading day's close, whole
shares only, 0.1% commission with a ₪5 minimum, no fill above 20% of the day's turnover, dividends net
of withholding tax, 25% tax on realised gains. The control groups buy a real S&P 500 fund and a real
TA-125 fund on the same terms and hold them.

Two portfolios run side by side on the same stocks and the same rules: the experiment's own books put
equal money in every stock, and `weighted` splits the money by each stock's potential (at most 20% in
one stock), to test whether the size of the potential matters.

Each refresh runs one step (`src/lib/experimentRun.ts`): prices are marked on every snapshot; orders
fill and decisions are made once a day, on a snapshot taken after the Tel Aviv close. Fund prices and
the holdings' dividend tables come from Bizportal (`src/lib/quotes.ts`). The state is one JSON
document: Postgres table `yeter_experiment`, or `.data/experiment.json` locally. A stored state
with an older `version` is replaced by a fresh start. `npm run experiment` runs a step on the
latest stored snapshot without scraping.

## Daily data: from the owner's PC

Since 8.12.2026 Bizportal's Cloudflare answers cloud networks with HTTP 403: Vercel (AWS) and
GitHub Actions (Azure) are both blocked, a home connection is not. So the daily scrape runs on the
owner's Windows PC and uploads the result:

- `scripts/upload.ts` scrapes the index, the two control funds and the holdings' dividend tables,
  and POSTs `{ snapshot, market }` to `/api/upload` with `Authorization: Bearer $UPLOAD_SECRET`.
  The site stores the snapshot and runs the experiment's step on it.
- The Windows scheduled task "Stocksit daily upload" runs `scripts/daily-upload.cmd` at 22:00,
  and as soon as the PC is back if it was off or asleep then (retries 3 times, 15 minutes apart).
  Output goes to `.data/upload.log`.
- A run before the Tel Aviv open or at a weekend sees the last close, so it is dated 22:00 Israel
  time on the last trading day, and skipped when the site already has that close.
- `UPLOAD_SECRET` is the same value in `.env` on the PC and in Vercel's environment variables.
- `npm run upload -- --dry-run` scrapes without uploading.
- `npm run backfill -- 2026-12-08 2026-12-09` fills trading days that never reached the site: it reads those days' closing prices from Bizportal's price history and adds a chart mark and a "יום שלא נבדק" journal entry for each (no review, no trades). It refuses a day if anything was traded or paid after it.
- Each upload also sends the official closing prices of the last day the site has a mark for (Bizportal's price history gets a day only the next day). If the evening price differed, the site corrects that day's chart point and the books' last price, and notes it in that day's journal; decisions already taken stay.

## Run locally

```
npm install
npm run refresh      # scrape once into .data/snapshots
npm run dev          # http://localhost:3000
npm test
```

`npm run dev` and `npm run refresh` use the Windows certificate store, because antivirus
HTTPS scanning (Avast Web Shield) re-signs sites with a root that only Windows trusts.

## Environment (Vercel)

- `DATABASE_URL` — Postgres connection string
- `UPLOAD_SECRET` — required for `/api/upload`; the PC's `.env` holds the same value
- `CRON_SECRET` — optional; when set, `/api/refresh` only answers that bearer token
