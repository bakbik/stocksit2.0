# מניות היתר · Yeter screener

Daily screen of the Tel Aviv Yeter index (מדד יתר) by the method in
`reference_data/פעולות בגיליון מניות היתר*.xlsx`. Live at https://stocks.ben-moshe.org.

- `/` — buy list ranked by potential, everything that passes the screen, or all 426 stocks
- `/stock/<id>` — every step of the method with its number, plus the quarters and years
- `/experiment` — the method put to the test: ₪10,000 on paper following the buy list, against the same sum in the S&P 500 and in TA-125, with a daily journal of every decision
- `/method` — the method in words, and where it differs from the sheet
- `/api/export` — CSV in the old `stocking_biz.py` Excel layout plus the screening columns
- `/api/refresh` — scrape Bizportal and store a snapshot (Vercel Cron, daily 20:00 UTC = 22:00 Israel winter / 23:00 summer, after Bizportal's evening P/E updates)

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
- `CRON_SECRET` — optional; when set, `/api/refresh` only answers Vercel Cron
