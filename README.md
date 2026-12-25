# Daily Compass

Daily board: Timeline, To-do with a ★ Next 5 queue, Plans, Wish list (with target dates) and morning check-in.
Part of meshari.app. Mobile-first; installable on iPhone (Safari → Share → Add to Home Screen).
Investments are in their own app, Portfolio (https://portfolio.meshari.app); the Portfolio tab was removed from Compass in v2.1.0 (Dec 2026).
The Mind (On my mind) tab was removed in v2.2.0 (Dec 2026): Mind items are no longer shown anywhere, and Import skips them.
Brand (v2.3.0, Dec 2026): Compass arrow logo and app icon (`public/icons/icon.svg`, PNGs rendered from it), colours Midnight Navy `#0B2049`,
Royal Blue `#2465F5`, Soft Blue `#9EAFE9`, Cool Gray `#D6DDF0`, Mist `#F5F7FA`, fonts Sora (headings, numbers) and Inter (text). Look only: tabs and features unchanged.

- Live: https://compass.meshari.app
- Stack: Vite + plain JavaScript, built and published to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.
- Data lives only in Supabase (shared project "Meshari Applications", ref `owrcahkigdriklkgvqha`, Mumbai). Nothing is kept in the browser
  except the sign-in token and one view setting (last tab).
  - `compass_records`: kind `items` (tasks, plans, wishes, day plans; `data.type` says which) and `checkins` (id = date)
  - Row level security, owner only, plus "trusted device only" (a signed-out device loses access at once). No access for `anon`.
  - `portfolio_records` (created by the same migration) belongs to the Portfolio app; Compass no longer reads or writes it.
- Content-Security-Policy (25 Dec 2026): `index.html` carries one `<meta http-equiv="Content-Security-Policy">` line, right after the charset line. The browser runs scripts only from the app's own files, lets the app talk only to its Supabase project and Google Fonts for the typefaces, and refuses everything else (injected scripts, `eval`, frames, pictures or requests to other servers). The code is in separate files, so there is no fingerprint to refresh; if a new outside address is ever needed, add it to the line (each app's policy is kept in `csp_tool.py` in the test pack) and bump the service-worker cache.
- Sign-in: `public/meshari-auth.js` (shared module, v1.2.2, unchanged copy), which loads the Supabase library from `public/vendor/supabase-js-2.120.0.js` beside it.
  No code comes from an outside server since 25 Dec 2026 (the library used to be loaded from jsDelivr); where the file came from and how it was checked: `public/vendor/README.md`. A new device asks for email and password, then a 6-digit authenticator code, once;
  after that it opens straight away. One sign-in per device covers every `*.meshari.app` app. **Devices** and **Sign out this device** are at the bottom of every page.
- If Supabase can't be reached at start, the app shows "Can't reach your data" with **Try again**. If the connection drops while it's open,
  changes wait in memory and are sent when you're back online (keep the app open until it says Synced).

| File | What it does |
|---|---|
| `src/app.js` | Screens, actions and the sync engine (search for "store") |
| `src/main.js` | Start-up: sign-in through `MeshariAuth.start()` |
| `src/importData.js` | Import (backup or old task list) and Export backup |
| `src/styles.css` | Styling, including dark mode |
| `public/meshari-auth.js` | Shared sign-in, Devices panel, sign out this device |
| `public/vendor/` | The Supabase library (supabase-js 2.120.0), the unchanged file of its npm package, with its licence and where it came from |
| `public/sw.js` | Service worker: caches the app's files (never data) |
| `supabase/migrations/` | Tables and security rules (already applied) |

Local development: `npm install`, then `npm run dev` (sign-in works on localhost; the session is kept in that site's storage).
