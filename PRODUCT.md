# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One private investor (the site owner) who screens the Tel Aviv Yeter index (מדד יתר) for value stocks. Works on desktop, checks occasionally on a phone. Previously ran the process by hand in Excel after each quarter's reports.

## Product Purpose

Automates the owner's own screening method, written in the Excel sheet "פעולות בגיליון מניות היתר" (reference_data/), on fresh Bizportal data every day. Success: after a reporting season the owner opens the site, sees the stocks that pass the screen ranked by potential, opens one to check each step's numbers, and decides — without building the spreadsheet by hand.

## Positioning

Not a general market dashboard: it applies one specific, written-down method (P/E 2–40, equity/assets > 20%, implied-vs-actual profit gap < 5%, then growth and potential checks, with a separate Q4 variant) to the whole Yeter index and shows the working.

## Operating Context

- Workflow: shortlist, then research. Scan the buy list sorted by potential → open a stock → verify each screening step and the quarterly/yearly numbers → decide.
- Data refreshes daily from Bizportal, scraped on the owner's PC and uploaded (Bizportal blocks cloud servers since December 2026); snapshots kept for 180 days.
- Owner thinks in the Excel terms: מכפיל רווח, יחס הון למאזן, רווח נקי גלום במחיר המניה, רווח 4 רבעונים, הפרש, הכנסות צפויות, רווח נקי צפוי, פוטנציאל, לקנות.
- Money values are in thousands of ₪ as Bizportal reports them; prices in agorot.

## Capabilities and Constraints

- Hebrew interface, right-to-left. Stock names are Hebrew.
- Public site at stocks.ben-moshe.org, no login, no personal data.
- Hosted on Vercel (Next.js 16 App Router, Tailwind v4), Postgres for snapshots; a Windows scheduled task on the owner's PC uploads the daily snapshot.
- Scope is the Yeter screener and one experiment that tests it: a paper portfolio run by the buy list, compared with the S&P 500 and TA-125 (`/experiment`). No news, real portfolio or watchlist.
- Undecided: whether to add an Excel/CSV export and a "changes since last snapshot" view later.

## Evidence on Hand

- reference_data/פעולות בגיליון מניות היתר ברבעון שלישי.xlsx and ...רביעי.xlsx: the method and the owner's own worked sheet with "לקנות" marks.
- No testimonials, users, or claims to show; none should be invented.

## Product Principles

1. Show the working: every verdict traces to the step and the number behind it.
2. The owner's method, not ours: rules and terms match the Excel sheet; deviations are stated.
3. Fresh or honest: always show when the data was taken, and say when a stock is missing data rather than guessing.
4. Desktop-dense first; the phone gets the shortlist.
