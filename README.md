# Daily Compass

Daily board: Today (Focus, what is due, this week), To-do, Plans with steps, and Wishes. Part of meshari.app.
Mobile-first, with a side rail and a detail pane on iPad landscape and laptop; installable on iPhone (Safari → Share → Add to Home Screen).

**v3.0.0 (Dec 2026), redesign.** One row design, one add/edit sheet and one header on every tab.
- **Today** is the first tab: Overdue, Focus (the starred tasks, at most five), Due today, This week, and a link to the full Timeline. Every row can be ticked where it is.
- **To-do**: one list with All / Investment / Personal chips and a sort (Priority, Due date, Newest). Done this week folds away; All completed lists the rest.
- **Plans**: a plan's steps are ordinary tasks that carry its id (`planId`), so they also show in To-do and Today. Progress bar; ticking the last open step completes the plan.
- **Wishes**: price on the right in KD with 3 decimals, totals (all priced, due in 30 days), Bought with this year's total.
- **Wish pictures**: a wish can carry one picture (camera, photo library, file, the Paste button for a picture copied from a website, or Cmd+V). The next wish leads the Wishes tab with its picture; the others show a small copy in the list. Files live in the private Storage bucket `compass` (`<user id>/wishes/<item id>-<time>.jpg` plus a `.t.jpg` copy), shrunk on the device to at most 1280 px before upload in the picture's own shape. **v3.1.0:** list rows show a 96 px square picture with the price under the date. After choosing a picture, a crop step (drag, pinch, slider, Fill the frame, Whole picture) makes the row's 300 px square copy; the full picture is kept for the next-wish card and the wish itself, so Crop can be used again later. The item keeps the crop as `data.crop` (`zoom,centre x,centre y,key`; the copy is `<picture>.<key>.jpg`). Pictures added before v3.1.0 have no crop: the row fills the tile from the full picture. v3.0.1: pictures are never cut: the next-wish card takes the picture's shape (square to 16:9), and fits the whole picture inside without enlarging it; the sheet shows the whole picture too; the item keeps only the path (`data.pic`). Owner only, trusted device only, like the data (`supabase/migrations/20261226_compass_pictures.sql`). Pictures are shown as `data:` pictures, so the Content-Security-Policy line is unchanged. Export backup holds the paths, not the picture files.
- **Sheet**: adding and editing happen in a bottom sheet (the right-hand pane on wide screens). Edits save as you type, only the boxes that changed; there is no Save button. Tick, delete and swipe show a 5-second Undo. Swipe a row right to tick it, left to move it to tomorrow.
- **Settings** (gear): sync status, Appearance (Auto, Light, Dark; kept on the device), Export backup, Import, Devices, Sign out this device. Search (magnifier) covers tasks, plans and wishes, completed ones included.
- The morning check-in and Plan ahead were retired. Their saved records (`checkins`, items of type `dayplan`) stay in Supabase and in backups; the app no longer shows them. No database change: every new field lives inside `data`.

Earlier: investments moved to their own app, Portfolio (https://portfolio.meshari.app), in v2.1.0; the Mind tab was removed in v2.2.0 (Mind items are not shown, and Import skips them).
App icon (v3.0.2): a white Compass arrow on a Royal Blue tile, the same mark as in the app's header (`public/icons/icon.svg`; `icon-maskable.svg` keeps the arrow in the safe middle; PNGs rendered from them; the iPhone icon is `compass-tile-180.png`, a new file name so a phone can't reuse a remembered copy of the old one). A phone keeps the icon it had when the app was added to the Home Screen: remove and add it again to get the new one. Since v3.0.3 the loading screen (the first paint in `index.html` and the same markup while the board is read) and the side rail on wide screens use that tile too, instead of the navy arrow.
Brand (v2.3.0): Compass arrow logo, colours Midnight Navy `#0B2049`,
Royal Blue `#2465F5`, Soft Blue `#9EAFE9`, Cool Gray `#D6DDF0`, Mist `#F5F7FA`, fonts Sora (headings, numbers) and Inter (text).

- Live: https://compass.meshari.app
- Stack: Vite + plain JavaScript, built and published to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.
- Data lives only in Supabase (shared project "Meshari Applications", ref `owrcahkigdriklkgvqha`, Mumbai). Nothing is kept in the browser
  except the sign-in token and view settings (last tab, To-do filter and sort, appearance).
  - `compass_records`: kind `items` (tasks, plans, wishes, and the retired day plans; `data.type` says which; a task that is a plan's step has `data.planId`) and `checkins` (id = date, retired, kept)
  - Row level security, owner only, plus "trusted device only" (a signed-out device loses access at once). No access for `anon`.
  - `portfolio_records` (created by the same migration) belongs to the Portfolio app; Compass no longer reads or writes it.
- Content-Security-Policy (25 Dec 2026): `index.html` carries one `<meta http-equiv="Content-Security-Policy">` line, right after the charset line. The browser runs scripts only from the app's own files, lets the app talk only to its Supabase project and Google Fonts for the typefaces, and refuses everything else (injected scripts, `eval`, frames, pictures or requests to other servers). The code is in separate files, so there is no fingerprint to refresh; if a new outside address is ever needed, add it to the line (each app's policy is kept in `csp_tool.py` in the test pack) and bump the service-worker cache.
- Sign-in: `public/meshari-auth.js` (shared module, v1.2.2, unchanged copy), which loads the Supabase library from `public/vendor/supabase-js-2.120.0.js` beside it.
  No code comes from an outside server since 25 Dec 2026 (the library used to be loaded from jsDelivr); where the file came from and how it was checked: `public/vendor/README.md`. A new device asks for email and password, then a 6-digit authenticator code, once;
  after that it opens straight away. One sign-in per device covers every `*.meshari.app` app. **Devices** and **Sign out this device** are in Settings (the gear).
- If Supabase can't be reached at start, the app shows "Can't reach your data" with **Try again**. If the connection drops while it's open,
  changes wait in memory and are sent when you're back online (keep the app open until it says Synced).

| File | What it does |
|---|---|
| `src/app.js` | Screens, the sheet, actions and the sync engine (search for "store") |
| `src/main.js` | Start-up: sign-in through `MeshariAuth.start()` |
| `src/importData.js` | Import (backup or old task list) and Export backup |
| `src/styles.css` | Styling: light and dark, phone layout and the wide layout (from 960px) |
| `public/meshari-auth.js` | Shared sign-in, Devices panel, sign out this device |
| `public/vendor/` | The Supabase library (supabase-js 2.120.0), the unchanged file of its npm package, with its licence and where it came from |
| `public/sw.js` | Service worker: caches the app's files (never data) |
| `supabase/migrations/` | Tables, the pictures bucket and their security rules |

Local development: `npm install`, then `npm run dev` (sign-in works on localhost; the session is kept in that site's storage).
