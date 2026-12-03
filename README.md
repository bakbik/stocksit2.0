# מניות היתר · Yeter screener

Daily screen of the Tel Aviv Yeter index (מדד יתר) by the method in
`reference_data/פעולות בגיליון מניות היתר*.xlsx`. Live at https://stocks.ben-moshe.org.

- `/` — buy list ranked by potential, everything that passes the screen, or all 426 stocks
- `/stock/<id>` — every step of the method with its number, plus the quarters and years
- `/method` — the method in words, and where it differs from the sheet
- `/api/export` — CSV in the old `stocking_biz.py` Excel layout plus the screening columns
- `/api/refresh` — scrape Bizportal and store a snapshot (Vercel Cron, daily 20:00 UTC = 22:00 Israel winter / 23:00 summer, after Bizportal's evening P/E updates)

## How it works

`src/lib/bizportal.ts` scrapes Bizportal over plain HTTP (no browser), 10 stocks at a time,
about a minute for the whole index. `src/lib/screen.ts` is the Excel method as code;
`src/lib/screen.test.ts` checks it against the sheet's own formulas. Each refresh is stored
as one JSON snapshot (`src/lib/store.ts`): Postgres table `yeter_snapshots` when
`DATABASE_URL` is a postgres URL, otherwise files in `.data/snapshots/`. 180 days are kept.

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
