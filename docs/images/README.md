# Liberture screenshots

These PNGs show the web app with demo data. Open a full-size image to inspect the interface or download a single screenshot.

- [Week](week.png) — daily check-ins, schedules and streaks
- [Matrix](matrix.png) — completion history by pillar
- [Learn](learn.png) — illustrated flashcards
- [Ledger](ledger.png) — combined balances, allocation and spending

For logos and colors, see the [brand guide](../design/brand.md).

## Refresh the website images

With Chrome installed, run the app on `127.0.0.1:3239` against an isolated development database. Run `node scripts/capture-guides.cjs` from the repository root with `playwright-core` available to Node. To use a temporary install, run `npm install --prefix "$TMPDIR/liberture-capture" playwright-core` and set `NODE_PATH="$TMPDIR/liberture-capture/node_modules"` for the command.

The script intercepts tracker requests in a fresh browser context, supplies synthetic histories and exchange rates, and serves local protocol covers. It writes English and Spanish WebPs under `public/screenshots/`, the README PNGs here, and localized 1200 × 630 previews for the homepage and all guides. Use `--cards-only` to refresh just the previews. Check both locales visually, then run `pnpm exec vitest run lib/i18n/__tests__/guide-assets.test.ts` before publishing.
