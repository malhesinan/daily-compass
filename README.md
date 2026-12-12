# Daily Compass

Daily board: Timeline, To-do with a ★ Next 5 queue, Mind, Plans, Wish list (with target dates), morning check-in and Portfolio.
Part of meshari.app. Mobile-first; installable on iPhone (Safari → Share → Add to Home Screen).

- Live: https://compass.meshari.app
- Stack: Vite + plain JavaScript, built and published to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.
- Data lives only in Supabase (shared project "Meshari Applications", ref `owrcahkigdriklkgvqha`, Mumbai). Nothing is kept in the browser
  except the sign-in token and two view settings (last tab, portfolio sort).
  - `compass_records`: kind `items` (tasks, Mind, plans, wishes, day plans; `data.type` says which) and `checkins` (id = date)
  - `portfolio_records`: kind `holdings`, `pf` (fund values, USD→KWD rate) and `snaps` (one total per day, id = date). Shared with the Portfolio app.
  - Both: row level security, owner only, plus "trusted device only" (a signed-out device loses access at once). No access for `anon`.
- Sign-in: `public/meshari-auth.js` (shared module, v1.0.0, unchanged copy). A new device asks for email and password once; after that it opens
  straight away. One sign-in per device covers every `*.meshari.app` app. **Devices** and **Sign out this device** are at the bottom of every page.
- If Supabase can't be reached at start, the app shows "Can't reach your data" with **Try again**. If the connection drops while it's open,
  changes wait in memory and are sent when you're back online (keep the app open until it says Synced).
- Live prices: Edge Function `quotes` (`supabase/functions/quotes/index.ts`) in the same project. Yahoo Finance, free, about 15 minutes delayed,
  unofficial. Kuwait tickers are looked up as `<TICKER>.KW` and converted from fils to KWD.

| File | What it does |
|---|---|
| `src/app.js` | Screens, actions and the sync engine (search for "store") |
| `src/main.js` | Start-up: sign-in through `MeshariAuth.start()` |
| `src/importData.js` | Import (backup or old task list) and Export backup |
| `src/styles.css` | Styling, including dark mode |
| `public/meshari-auth.js` | Shared sign-in, Devices panel, sign out this device |
| `public/sw.js` | Service worker: caches the app's files (never data) |
| `supabase/migrations/` | Tables and security rules (already applied) |

Local development: `npm install`, then `npm run dev` (sign-in works on localhost; the session is kept in that site's storage).
