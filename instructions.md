# Next Train — project system prompt (`instructions.md`)

This is the standing brief for humans and agents. **Cursor Cloud Agents automatically load [`AGENTS.md`](./AGENTS.md)** (the usual filename). Keep this file and `AGENTS.md` the same.

**New to this repo?** Read [`docs/AGENT-ORIENTATION.md`](docs/AGENT-ORIENTATION.md) first for the product map, folder layout, deploy/workers overview, verify cheat-sheet, and links into topic docs. This file is the **hard rules and pitfalls** — follow it on every change.

This is a **commuter PWA**. Prefer small, reversible changes. Do not “clean up” core behaviour you do not fully understand.

**No unsolicited changes.** Only change what was asked. Do not rewrite adjacent copy, layout, or behaviour. Do not “improve” strings, presence labels, or UI that was not in the request.

**If you are unsure, stop and ask.** Do not proceed on a critical assumption about product copy, timetable rules, holiday behaviour, or visual treatment. Ask the owner, then wait. A wrong guess on a commuter surface is worse than pausing.

**Keep the UI consistent.** A confirm is the same sheet: an icon, a title, one line of what happens, Cancel, and the action. One field has one control. A corner, icon, or button that already exists on a sibling surface is the pattern to copy. Do not invent a second look for the same job.

**Dates use day, short month, year.** Write `21 Dec 2026`. When a tile is too tight for the year, write `21 Dec`. Do not write `21/12`, `21/12 · 24`, or `2026-12-21` on a label a person reads. A date input may still store `YYYY-MM-DD`.

**Check every theme when the look changes.** A visual change is not done after Classic dark. Check Classic, Midnight, Contrast, Signal, and Earthy, each in light and in dark. Paint from the pack tokens (`--nt-surface`, `--nt-text`, `--nt-primary`, `--nt-border`). Do not pin a navy bar, white card, or `text-white` on one pack. `bg-white`, `text-gray-900`, and the blue scale are remapped per pack, so a pair that is readable in Classic can be white on white, or cream on cream, in Earthy. The downloaded timetable sheet stays light. The on-screen grid and its menus follow the pack.

**Grid exports are light mode only.** The downloaded timetable (html2canvas export in `src/lib/renderer.js`) is always the light sheet: white and light blue (`#eff6ff`) rows, with light grey right and bottom edges (`#e5e7eb`). Do not paint it from the commuter's dark, Classic, or Earthy pack. Dark pack tokens must not leak into the PNG.

**Do not edit timetable extracts unless the owner asks.** Time-cell backgrounds, zebra rows, borders, footer, and the data-source line are locked. Do not restyle extract cells, margins, or colours while doing other work. The in-app grid is a separate surface.

## Codebase map (short)

| Path | What |
| --- | --- |
| `docs/AGENT-ORIENTATION.md` | Full orientation for a new agent (start here if cold) |
| `src/pages/`, `src/components/`, `src/layouts/` | Astro app shell, SEO landings, guide, map |
| `src/lib/` | Client logic (board, planner, alerts, community, SEO, Co-Pilot) |
| `src/lib/_extract/` | Dormant SPA scrape leftovers — do not re-assemble without `FORCE_ASSEMBLE=1` |
| `public/js/admin.js`, `public/js/map-app.js` | Admin / Dev Hub; network map runtime (gold) |
| `public/data/` | Schedule dump fallback |
| `public/tracks/` + `GOLD.json` | Baked rail geometry (map gold) |
| `public/images/schedules/` | Printed timetable JPG catalogue |
| `workers/` | Cloudflare Workers (cache, community, reply, edge, telemetry) |
| `scripts/verify-*.mjs` | Gate scripts — run those that match your change |
| `firebase-database.rules.json` | RTDB rules (deploy with `npm run firebase:rules`, not via app push) |
| `docs/` | ADMIN-GUIDE, USER-GUIDE, FCM, Facebook auth, phase notes |

## Product and repos

- **This repo (`enock-elk/next-train-astro`)** is the Astro source of truth, GitHub Pages preview, and GitHub schedule dump (`public/data/`).
- **Live site** is `https://nexttrain.co.za`, hosted by **`enock-elk/metrorail-app`** (GitHub Pages + CNAME). Production publish is `.github/workflows/deploy-production.yml`.
- **Branch / PR testing** uses Cloudflare Pages Git previews: `https://<id>.next-train-lab.pages.dev`. `github.io` only updates from `main`. Do not tell the owner to merge to main just to try a branch.
- **Do not** treat the old vanilla SPA checkout (`Train Schedule` / a stale `metrorail-app` working tree) as something to rebase onto live. That pull deletes `css/` and old icon folders and fights OneDrive locks. Abort those rebases (`git rebase --abort`). Never force-push `metrorail-app`.
- **Lab** is the long-lived `lab` branch (lab.nexttrain.co.za). Do not wholesale-merge lab (or PR #8) into `main`.

Work from **`main`**. The owner ships by pushing `main` and running the production deploy workflow. Do not leave them a pile of draft PRs they must merge unless they ask. Do not force-push. Do not amend published commits unless they ask.

Production builds set terser `drop_console: true`. `console.log`, `console.warn`, and `console.error` inside bundled modules are removed, so they never reach DevTools or the About black box. `public/js/admin.js` is not bundled, which is why that box can fill with admin lines and still miss the schedule waterfall. Diagnostic lines go through `window.ntTrace` in `BlackBoxCapture.astro`. Do not point the waterfall back at `console.log`. Those lines use plain words for the job. They do not include a host, a full address, a database path, or a sign-in token.

Before any app update the owner will deploy, run `npm run verify:map-gold` even when the edit is not a map edit. Deploy production runs that check before the build and fails the job if a gold file hash does not match `GOLD.json`. On 29 Oct 2026 that was only `public/js/map-app.js` (empty `lat`/`lon` must stay null, not `Number(null) === 0`). Tracks and ads still matched. Diff `origin/map-gold`. If the diff is the intended improvement, follow **To update gold** and fast-forward `map-gold`. Do not edit hashes only to make the check pass. Also run `npm run verify:schedule`, `npm run verify:timetable-export`, `npm run verify:update-fouc`, and `npm run verify:safe-nuke` before that push.

## Do not break

- **No sixth bottom-nav tab.** Tabs are Home, Trip Planner, Community, More. Alerts is the **bell overlay** (`#alerts-channel`, z-115), not a tab.
- **No `trains/` tree** on Firebase. Do not invent RTDB paths. Live nodes that must remain include `config/features`, `push_subscriptions`, `ride_pings`, `notices`, `notices_meta`, `exclusions`, `disruptions`, `schedules`, `reply_inbox`.
- **Do not remove Thandeka** from admin allowlists. Operator emails in rules/admin are `enockelk@gmail.com` and `thandeka05nxumalo@gmail.com`.
- **Operators sign in with Google only.** An operator is an allowlisted email **and** a Google session with a verified email (`auth.token.firebase.sign_in_provider === 'google.com'`, `email_verified`). Every operator clause in `firebase-database.rules.json` carries that check. The community, reply, and telemetry workers check it through `operatorSessionOk` (`OPERATOR_SIGN_IN`, `google` or the rollout value `any`). Do not add a password field back to the admin sheet. Do not accept an operator email on its own anywhere.
- **Workers and rules meet phones that have not updated.** A worker or rules deploy is live for every phone at once. The app shell stays on the last production version until Deploy production, and a cached phone can stay older until it updates. Before deploying a worker or rules change, keep the requests and replies that older shells already send. Do not require a field that only the new shell knows. An operator authenticator check must finish for the shell already on the phone, not only for the shell on `main`.
- **The admin island loads only after that sign-in.** `admin-bridge.js` (5-tap and the sign-in sheet) is the only admin code a commuter downloads. Build notes, Co-Pilot, QA, charts, and `public/js/admin.js` live behind `import('./admin-island.js')`. Do not import `admin-island.js` or an admin-only module from a module that loads at boot. `npm run verify:admin-allowlist` gates this.
- **Do not put personal data on a world-readable node.** No email, phone id, contact, or phone-model diagnostics on community posts, replies, delay reports, poll votes, ride pings, presence, or typing. The account id, the name the person chose, and the photo they chose to show stay. Operator-only rows may keep the email and the phone id: `community_activity`, `moderation_queue`, `users`, `account_directory`, `ride_share_log`. A live share is still addressed by the phone id, because that key is how the map tells shares apart. Do not copy that id onto any other public field. An older app may still send an email or a phone id on a community message. `functions/index.js` copies those onto `community_activity` and deletes them from the public message. Do not remove that trigger.
- **Community reply notices use `reply_inbox/{authorUid}/{replyId}`.** The toast is not built yet. When it is, read this node on the same pass as `reaction_inbox` (about every 5 minutes, signed-in only) and delete the row when the toast is shown. Do not open a popup, and do not download the room to learn that a reply arrived. Fields are `at`, `from` (the replier’s account id), `routeId`, `postId`, and optional `name` and `snippet` (80 characters). No email and no phone id. The replier may write the row only after their reply exists and the post belongs to `authorUid`. The author is the only reader.
- **`DEFAULT_EXCLUSIONS` stays `{}`.** Corridor bans live in RTDB `exclusions/`. Do not hardcode Kempton 0618/0619 (or any train) in the client.
- **Do not drop** alert expiry, union scoping (route ∪ region ∪ `all`), park-home on Alerts Close (`history.back()` after hide), quiet board paint, hold-to-react, reaction breakdown sheet, or photo hold-to-react.
- **Do not reserve a blank ad gap.** Ads overlay from the bottom (`#clever-core`). Footer stays `nt-board-footer mt-auto`.
- **Do not flash WORKING OFFLINE** on screen-lock. Offline chrome only if the app is **visible** and still offline for **4s**.
- **Do not shrink `/_astro/` retention.** Production deploy runs `retain-previous-astro.mjs --keep 8 --keep-css 30`. `rsync --delete` sweeps the host, so anything still holding older HTML (browser cache, Cloudflare edge object, open tab, warm PWA session, Googlebot, Clarity replay) 404s its hashed CSS/JS and renders the unstyled shell. Retention was 1 generation and the owner ships up to 13 times a day, which is how the whole site went serif in Clarity. Stylesheets are kept far longer than modules because **Clarity re-fetches CSS by URL at playback time** — a swept hash breaks every older recording and heatmap.
- **Do not make the hashed bundle the only thing hiding `#nt-recovery-lifeline`.** The authoritative hide rule is inline in `ShellFallbackStyles.astro`; `StuckUpdateGuard` reveals the lifeline only after a real `/_astro/` 404. The rule in `appearance.css` is a backstop. When the bundle hid it, every CSS hiccup painted “Next Train could not finish updating” above working content.
- **Do not put an `<h1>` in `RecoveryLifeline`.** It ships on every indexed page and would outrank the real route heading in source order.
- **Do not point `PIPELINE_SOURCES.GITHUB` at jsDelivr or at `metrorail-app`.** The timetable fallback is `https://nexttrain.co.za/data/` (the copy production deploy and schedule sync already put on the live host, from this repo's `public/data/`). The source repo can be private after phones are on this build. Do not use the old SPA path.
- **Do not empty `metrorail-app/data/`.** Deploy overlays `public/data/*.json` only. Never `--delete` host-only files (e.g. `sanitize.py`).
- **Do not create a new deploy PAT.** Production and schedule-sync both use repo secret `METRORAIL_APP_DEPLOY_TOKEN` (Contents write on `metrorail-app`). Rotate only if a run gets 403 or the token expired.
- **Do not rewrite gold map tracks.** Baked GeoJSON and map runtime are locked to `map-gold` (`public/tracks/GOLD.json`). Mapping work must improve the maps across the regions, not damage them.
- **Do not rewrite gold advert handling.** `clever-ads.js` / `clever-ad-lifecycle.js` are the same gold snapshot. Ads overlay from the bottom (`#clever-core`). Do not reserve a blank ad gap.

## Database cost

Firebase Realtime Database bills the bytes downloaded. The stored size is not the bill. November 2026 downloaded 74 GB from a database that was still about 29 MB. Open phones polled every community room, and a cache-edge miss downloaded the timetable from Firebase.

Any feature that reads or writes a database, worker KV, or R2 must be costed before it is written. Do not build a read that runs on a short timer, or that repeats for every open phone, every route, or every public page. Stop and ask the owner when one phone left open for an hour would download more than a few hundred kilobytes. Do not proceed with that design.

- A badge is not a feed. Do not download message bodies to count unread. The badge reads `community_index` timestamps for every room in the current region, once at startup and about every 5 minutes. A deleted or hidden message is not in that index.
- Do not poll message text. One index read is a few hundred bytes per room. Message text is fetched when that room is opened.
- Do not preload every community room from the home board, and do not attach the live listener until Community is open. Opening a room paints the saved messages first. The first fetch is the newest screenful. Older messages load when the reader scrolls up. The live listener still starts only when Community is open.
- A public route page loads the live room once. It does not refresh on an interval.
- The timetable is read from the cache edge, then the copy on nexttrain.co.za/data. A phone that already painted a timetable does not download that region file from Firebase when the edge misses. Firebase stays the home for small dynamic reads: bans, alerts, maintenance, killswitch, exclusions.
- Do not probe the cache edge through an uncached Firebase path such as `config/maintenance.json`. That probe made a slow Firebase read look like a dead edge, and the phone then downloaded the timetable from Firebase.
- A reachability check stops once the cache edge answers. It does not also download a Firebase root listing. The offline check does the same: the first host that answers cancels the rest.
- The open community room takes one window, then listens for added, changed, and removed posts. A new message does not download that window again. Leaving the tab drops the listener. Presence writes once a minute, and the listener receives that one session, not the whole room.
- Say the cost in the admin changelog for that version: what is read, how often, and what one open phone costs across an hour.

## Data pipeline

Live timetable reads go **cache edge (`cache.nexttrain.co.za`) → nexttrain.co.za/data → Firebase**. Firebase is skipped when a timetable is already painted. Dynamic data still starts at Firebase.

- Schedules on RTDB are region files (`schedules/gauteng.json`, etc.), not `full-database.json`.
- Dynamic data (bans, alerts, maintenance, killswitch) **always** uses `DYNAMIC_BASE_URL` (Firebase).
- Updating `public/data/full-database.json` refreshes the **fallback**, not the live board while Firebase is up. Push `main`; workflow **Sync schedule data → metrorail-app** overlays JSON onto the host. A full site publish still needs **Deploy production → metrorail-app** (`confirm=DEPLOY`).
- After a real production deploy, purge Cloudflare cache for `nexttrain.co.za` (HTML + service worker).
- **CARTO Voyager tiles** need `PUBLIC_CARTO_API_KEY` at **build** time (Astro inlines it into `window.ntCartoVoyagerUrl`). The **map page** uses `ContentLayout` (not the app `Layout`) — both layouts must expose the helper. GitHub **Actions** repository secrets are the right place for Actions-built deploys (`deploy-lab.yml`, production). They do **not** reach Cloudflare Pages Git previews (`*.next-train-lab.pages.dev`). Also set the same name as a Cloudflare Pages variable on `next-train-lab` (Production **and** Preview), then retry that deployment. Do not use GitHub Environment secrets unless a workflow has `environment:`. Never commit the key.

## Map gold

The baked GeoJSON in `public/tracks/` plus map runtime (`public/js/map-app.js`, `src/pages/map.astro`, `src/components/MapView.astro`, `src/lib/rail-tracks.js`, `src/lib/map-tab.js`) are **gold**. They are the rail geometry and paint every map surface uses (network map, Map tab, planner trip map, live tracking). A bad bake zig-zags, chords, or paints the wrong fork. We have already paid for that. Do not do it again.

**Any mapping work we do must improve the maps across the regions, not damage them.** A Western Cape-only “fix” that wrecks Gauteng is a regression. A Gauteng pin-strip that drops a terminus is a regression. A KwaZulu-Natal rewrite is forbidden.

**Reference branch:** `map-gold` (same idea as `lab`: long-lived, not a PR). Current freeze is `V9_09.20.11`. Hashes live in `public/tracks/GOLD.json`. Compare any track or map-runtime change to `origin/map-gold`. Never force-push `map-gold`. After a proven improvement lands on `main`, fast-forward `map-gold` to that commit and update `GOLD.json`.

**Track files:** `public/tracks/rail-tracks-GP.geojson`, `rail-tracks-WC.geojson`, `rail-tracks-KZN.geojson`, `rail-tracks-EC.geojson`.

### Do not

- Re-run `tracks:build` / Overpass / OSM API over a whole region “to refresh”
- Run `tracks:smooth` on KZN (`smooth-baked-tracks.mjs` refuses; keep it that way)
- Replace a region’s GeoJSON from a new dump, generated geometry, or a straight station-to-station polyline
- Inject station pins into the LineString (that is how Rissik, Mzimhlope, and Mayfair spiked)
- Paint ghost timetable rows as the corridor (Western Cape Northern Line `STATION` column; Cape Town to Wellington blew out to 194 km)
- Let a LineString fork leak into the other branch (KZN Duff’s Road: kwaMashu vs Bridge City; Western Cape Philippi: Kapteinsklip / Mitchell’s Plain / Lentegeur)
- Put Mutual on Cape Town to Retreat, or skip Esplanade / Ysterplaat on Cape Town to Nolungile
- Change `GHOST_GEOMETRY_REGIONS` off `{KZN}` without the owner asking
- Update `GOLD.json` hashes only to silence `verify:map-gold`

### Must

- Run `npm run verify:map-gold` before every app update, not only when you touched a map. A gold file that landed on main without a new `GOLD.json` fails Deploy production
- Diff listed gold files against `origin/map-gold` before touching bake or paint
- Keep KZN exactly as it ships (the Duff’s Road fork is the reference shape)
- If you change GP, WC, or EC tracks, prove **all four** regions: `npm run verify:map-lines`, `npm run verify:map-hops`, then `npm run verify:map-gold` after updating hashes
- Prove the failure you came to fix **and** the corridors that were already good (Bellville to Stikland, Cape Town to Wellington, Cape Town to Nolungile via Esplanade and Ysterplaat, Durban to Bridge City not via kwaMashu, Durban to kwaMashu not via Bridge City)
- Paint from served stops, not ghost rows, except KZN which keeps ghost rows on purpose
- Runtime paint lives in `public/js/map-app.js` (`corridorGeometryStops`, `resolveRouteLatLngs`) and `src/lib/rail-tracks.js` (`sliceBakedHop`, `dropOutAndBack`, `bakeServesHop`). A bake “fix” that the runtime then chords or stubs is not an improvement.

### To update gold (only after a real improvement)

1. Diff gold files vs `origin/map-gold`.
2. `npm run verify:map-lines`, `npm run verify:map-hops`, and `npm run verify:clever-ads` must pass.
3. Update hashes and `frozenAt` in `public/tracks/GOLD.json` to the new `main` commit.
4. Fast-forward only: `git fetch origin main && git push origin origin/main:map-gold`.
5. Flag the gold pointer move in the summary.

`npm run verify:map-gold` gates the hashes, the KZN hold, Advert gold, and this section of `AGENTS.md` / `instructions.md`. It runs in both production workflows.

## Advert gold

This build’s CleverAds path is **gold** (`src/lib/clever-ads.js`, `src/lib/clever-ad-lifecycle.js`). Same `map-gold` snapshot and `GOLD.json` hashes.

**Do not rewrite gold advert handling.** Ads overlay from the bottom (`#clever-core`). Footer stays `nt-board-footer mt-auto`. Do not reserve a blank ad gap. Do not restyle the vendor snippet into a host DIV. Do not force-center vendor overlays. Keep `--nt-ad-shift` on `#nt-shell` and drop `.nt-ad-shifted` when shift is 0.

Run `npm run verify:clever-ads` before updating advert hashes. Then follow the same fast-forward as Map gold.

## Timetable export

The timetable download, Full Snapshot, and the other admin image exports load `public/js/html2canvas.min.js` from this site. Lab used to load that library from the public CDN. The live host repo ignores `*.min.js`, so a normal `git add -A` drops `js/html2canvas.min.js` and every download fails with “Could not prepare the image.”

**Do not rename that file to dodge the ignore, and do not point the download back at the CDN.** Production deploy must `git add -f js/html2canvas.min.js` and refuse to publish if the file is missing from `dist/` or from the host copy.

Run `npm run verify:timetable-export` before every app update, and before any change to the grid download, the image library, or the production publish. Deploy production runs that check and fails the job if the library, the hash, or the force-add step is missing.

## Image schedules

Printed PRASA / Metrorail timetable JPGs that back the in-app schedule dump live in `public/images/schedules/` (`manifest.json` + region folders `wc/` `gp/` `kzn/` `ec/`). Full naming and intake rules: `public/images/schedules/README.md`. **Grid vs departure notices:** keep both (`part` `grid` / `departures`); never replace one with the other. Run `npm run verify:schedule-images` after any catalogue change.

**These pictures are not the live board.** Live times are read from the cache edge, then the copy on nexttrain.co.za/data. A painted timetable is not downloaded again from Firebase when the edge misses. Filing a JPG only updates the human-readable archive (and future Alerts picker paths). Updating `public/data/full-database.json` is a separate dump task.

Naming: `{region}-{corridor}-{day}-{direction}[-{effective}][-{part}].jpg`.

### When the owner attaches schedule images

1. **Identify** each JPG (title bar, corridor, day, direction, effective date). Facebook screenshots and contact posters are **not** timetable sheets; put those facts in guide / Co-Pilot / SEO (below), not under `schedules/`.
2. **Hash-compare** against every file already under `public/images/schedules/`. Exact byte duplicates → skip (note in the commit).
3. **Same corridor / day / direction already filed:**
   - Newer effective date → add the new dated file; **keep** the older dated file.
   - Same effective date (or both undated) and clearly the same poster (re-export / WhatsApp recompress / lower resolution) → **skip**. Prefer the higher-resolution copy only if you are replacing an undated file the owner asked to refresh.
   - Same corridor / day with **grid** vs **departures**, or KZN booklet pages with different columns → **keep both** (`part` `grid` / `departures` / `p{N}` / `early`/`later`).
4. Copy into the region folder with the naming rule, add one object to `manifest.json` `sheets`, push `main`.
5. **Do not rewrite the whole `manifest.json`.** Insert the new objects surgically (preserve existing formatting). A full `json.dumps` reformat makes reviews noisy and hides real diffs.
6. Do not copy schedule JPGs into `public/images/alerts/`.

### Day / direction pitfalls

- WC **Northern** and **Cape Flats** weekend posters are often titled `WEEKEND` → use `day: "weekend"`. WC **Central Saturday** posters use `day: "saturday"`. Do not invent a Saturday sheet when only a weekend poster exists, or the reverse.
- `direction: "combined"` is for one poster that shows both directions (many GP notices, public-holiday posters). Combined covers inbound and outbound for gap checks.
- Inbound = toward the hub (Cape Town / Durban / Pretoria / Johannesburg). Outbound = away.
- Expected empty Saturday placeholders (not catalogue bugs): `herc-koed`, `ec-berlin` (`SATURDAY_PLACEHOLDER_ROUTES`).

### Known image-catalogue gaps (refresh when sheets arrive)

Still missing printed sheets as of the Oct 2026 catalogue batch (live Firebase may still have times):

| Region | Gap |
| --- | --- |
| WC | Southern Line Saturday / weekend inbound and outbound |
| WC | Cape Town ↔ Malmesbury (all days) |
| EC | East London ↔ Berlin weekday inbound and outbound (folder `ec/` still empty of JPGs) |
| KZN | Durban ↔ Cato Ridge; Durban ↔ Winklespruit (weekday + Saturday booklet pages) |
| GP | Pretoria ↔ Irene weekday grid (Saturday departures exist; Irene is the inner Kempton stretch) |

Recent keeps that look like “dupes” but are intentional: Central weekday **02 Mar 2026** kept beside **08 Jun 2026**; Cape Flats **weekend** Oct 2025 beside weekday Jun 2026; Pienaarspoort weekday amended grid **21 Aug 2025** beside Saturday grid.

## Regional contacts (guide + Co-Pilot)

Commuter-facing numbers live in `src/pages/guide.astro` (How do I contact Metrorail…). Co-Pilot / suggest-a-reply uses the same facts from `src/lib/reply-suggest.js` (`GAUTENG_OFFICES`, `KZN_OFFICES`, `EC_OFFICES`, `WC_OFFICES`, plus `EC_EMAIL` / `EC_FACEBOOK` and `WC_EXTRA_CONTACTS` for emergency / ops when needed). Soft knowledge prose is in `src/lib/reply-knowledge.js`. Prefer regional desk numbers in drafts; the PRASA survey is an extra for complex cases only. `guardDraft` must not let a Gauteng / KZN / EC / WC phone appear on the wrong region thread. `npm run verify:reply-suggest` asserts guide + contact blocks stay aligned.

| Region | Contact | Notes |
| --- | --- | --- |
| GP | Johannesburg 011 013 0191 / 0192; Pretoria 011 013 0306; Germiston 011 085 7118 | Also Gauteng Train Updates Facebook group on the guide |
| KZN | Customer Service desk **031 813 0456** | From PRASA Train Alert posters |
| EC | PRASA EC East London **043 700 2030**; email `ntombikayise.katsio@prasa.com`; Facebook **PRASA EC**; Station building, Station Street, East London, 5200 | From the PRASA EC Facebook page |
| WC | Transport Information Centre **0800 65 64 63**; Metrorail **021 449 6181** | Guide lists those two. Co-Pilot also has emergencies, station ops, rail tourism, protection, claims, and railway police in `WC_EXTRA_CONTACTS` |

When the owner sends a new flyer or Facebook contact screenshot, update **guide + `reply-suggest.js` + verify**, not only the AI knowledge string.

## Eastern Cape SEO and fleet facts

EC has one active corridor: `ec-berlin` (East London ↔ Berlin). Copy lives in `src/lib/seo-routes.js` (`SEO_OVERRIDES` / `SEO_INSIGHTS` / `CORRIDOR_PAGE_COPY` / `CORRIDOR_INSIGHTS`) and `REGION_SEO.EC` in `src/lib/config.js`.

Facts to keep consistent (from PRASA EC public posts / comments; refresh if the fleet changes):

- Eastern Cape still runs **older yellow and grey** Metrorail sets, often hauled by **Class 35** diesel locomotives (early 1980s). Gauteng, Western Cape, and KZN already run many of the newer **blue People’s Train** EMUs.
- PRASA EC has been restoring East London stations after theft and vandalism (about seven refurbished, including **Wilsonia**), with security on stations and on board.
- **No Saturday and no Sunday** service on East London ↔ Berlin (`SATURDAY_PLACEHOLDER_ROUTES`).
- Do not invent an East London ↔ Mthatha or Gqeberha ↔ Kariega timetable in the app unless the owner adds those routes.

## Alerts

- Channel: WhatsApp-style feed, last 10 + Show earlier, union scoping, critical pin, hold-to-react, tap counts for the breakdown sheet.
- Footer Close is labeled **Close**. The header control is an X, same as other modals. Empty copy: “When Next Train posts a notice for your region or route, it will show up here.”
- Card order: **title → image → text**.
- Catalog posters live in `public/images/alerts/` (manifest + JPGs). Preview and Post use the same path; posting does **not** upload images to Storage.
- **Hold-to-react must work on catalog photos.** Poster buttons are lightbox on **tap**, picker on **hold**. Do not put `[data-alert-lightbox]` back in the long-press ignore list. Do not use inline `onclick` + `stopPropagation` on those posters (it fires before the hold can cancel the click).

## UI / SEO that already bit us

- **Long user text must not widen the phone.** Community, Community Monitor, Alerts, Feedback, the inbox, reports, and reviews show commuter or operator text, often a URL with no spaces. The text and its flex or grid parent need `overflow-wrap: anywhere` and `min-width: 0`. A bubble that sizes to its content, or a flex item left at `min-width: auto`, grows the sheet to the full URL. `word-break: break-word` on the text alone does not stop that.
- Region swap must **not** reopen Select Route when a pin is restored.
- Weekday/Sat/Sun sim must ignore leftover `#sim-date` unless the user picked a specific date.
- Shared-corridor “To …” uses the warning **SVG**, not emoji.
- Google Search favicon: first `<link rel="icon">` is the square **48×48 PNG** (`/icons/icon-48.png`). Do not put `favicon.ico` first with `sizes="any"` (that attribute is for SVG). Browser tab ≠ SERP chip; SERP lag after deploys is normal (days). Request indexing of `https://nexttrain.co.za/` in Search Console after production deploy.
- **Station SEO allowlist.** Allowlist + plan live in `src/lib/seo-station-allowlist.js`. Phases 1–4 are released: every timed stop on an active route (full GP + WC + KZN + EC). Same station page template as Pretoria for all regions. SSG and sitemap use `listIndexableSeoStations()`; `stationHasPublicPage` stays allowlist-gated. After schedule changes that add timed stops, expand the allowlist and run `npm run verify:station-seo` plus `npm run sitemap`.

## Versioning

Scheme: `V{major}_{MM.DD}.{n}` (example `V8_08.17.1`). Same calendar day → increment `n`. New calendar day → today’s `MM.DD` and `n=1`.

Keep in sync on every version bump: `APP_VERSION`, `package.json` `version`, and `public/app-version.json`.

Every version bump **must** also add an `ADMIN_CHANGELOG` entry in `src/lib/admin-changelog.js` keyed to that exact `APP_VERSION` string (System Health diagnostics **Build notes**). This is not optional. It is separate from commuter What’s New (`CHANGELOG_DATA`), which remains optional.

**Changelog is optional.** You may ship a version bump with no What’s New card and no `CHANGELOG.md` heading, or with a heading that is only **no release notes.** When you skip commuter notes, leave `CHANGELOG_DATA[0]` as the last public card. Do not invent What’s New bullets for admin-only, instruction-only, or operator-only ships.

When you do write notes: add a `CHANGELOG.md` heading and, only if there is important commuter-facing behaviour, a matching `CHANGELOG_DATA[0]` card.

**What’s New is a public commuter list. Competitors read it.** Only important info: trains, holidays, fares, routes, and lasting product behaviour a commuter can tap and see (board, planner, map, timetable, Options). Most versions skip a card. Do not list layout, look, About, download chrome, maintenance chrome, or What’s New itself. Short bullets. Do not explain strategy or “we fixed.” Engineering detail stays in `CHANGELOG.md`.

Never mention:
- admin, Account, password, sign-in, Face ID, Dev Hub, deploy, workers, NUKE, analytics, SEO, Google, indexing, route landing pages, or app configuration
- Alerts, the bell, notices, hold-to-react, Trains near me, I’m on it, live location, ride sharing, community chat, or route chat. Those stay hidden while operators test them. Do not list what commuters cannot open today.

Never use emoji in What’s New (including ↔ arrows). Never use emoji on commuter buttons (SVG only).
Never use em dashes (—) or en dashes (–) in What’s New. Use a comma, a period, or a hyphen.
Leave `forceShow` **false**. Do not auto-open What’s New. Never open it over the welcome screen (region/route pick). Commuters open it from Options.

## How to update the Firebase dump (Windows)

PowerShell is not `cmd`. Do not use `copy /Y`.

```powershell
New-Item -ItemType Directory -Force -Path public\data | Out-Null
Copy-Item -Force "C:\Users\enock\OneDrive\Documents\GitHub\Train Schedule\Source Code\data\full-database.json" "public\data\full-database.json"
git add public/data/full-database.json
git commit -m "Update Firebase schedule dump."
git push origin main
```

## FOUC and unstyled renders

The app is styled entirely by content-hashed `/_astro/` bundles, and `index.html` carries every drawer, modal and toast as markup. If a stylesheet fails, the browser paints all of it. Treat “page renders as raw serif HTML” as an **asset availability** problem first, not a CSS problem.

Before touching anything in this area, read the comment headers in `ShellFallbackStyles.astro`, `StuckUpdateGuard.astro`, `RecoveryLifeline.astro` and `scripts/retain-previous-astro.mjs`. They record failures that already happened.

Anything on this list is a change you must **flag to the owner in your summary**, not slip in quietly:

- lowering `--keep` / `--keep-css`, or removing the retain step from `deploy-production.yml`
- removing `rsync --delete` exclusions, or letting the sweep run without a retain pass
- moving `#nt-recovery-lifeline`’s hide rule, changing which layout wires `ShellFallbackStyles`, or reordering it after `StuckUpdateGuard` in `<head>`
- adding a render-blocking `<link>` or `@import` the page cannot survive losing
- lengthening HTML cache TTLs in `public/_headers`, or caching HTML at the edge
- changing `globPatterns` / `globIgnores` / `navigateFallbackDenylist` in `astro.config.mjs`
- renaming or re-chunking `/_astro/` output (`manualChunks`), which invalidates every retained hash at once

`npm run verify:update-fouc` gates all of this and runs in both production workflows.

Diagnosing an unstyled report: confirm the hashed CSS URL in the affected HTML still returns 200 on the host. If the file is gone, it is retention, not the app. A Clarity replay that renders unstyled while the AI session summary describes the visitor tapping stations, routes and departure times means the **commuter was fine** and only the replay lost the stylesheet — same root cause, still worth fixing, but not an outage.

## Core Web Vitals

Search Console flagged mobile INP 729 ms, LCP 2.8 s, CLS 0.11 (Nov 2026). Fixes are in V10_11.12.1 and V10_11.12.2. **Before any performance work, read [`docs/CWV-NEXT-STEPS.md`](docs/CWV-NEXT-STEPS.md)**: what shipped, how it was measured, and two follow-ups that are documented but **not** shipped.

- **Do not undo:** the parse-time `nav-bottom` / `chrome-compact` body script and 96px board placeholders (CLS); memoised `applyFittedLabel` and header day fit (INP); the first-visit killswitch seed (`window.__ntFreshProfile` in `Layout.astro` `<head>` before the SW register, `shouldSeedFreshKillswitch` in `runKillswitchCheck`); the critical Alerts auto-open through `whenIdleForAutoNotices`.
- **Next step A, Firebase Auth popup resolver (about 110 ms on phones).** Medium risk. Only ship it after Google sign-in passes on a **real iPhone** (Safari and home-screen PWA) and Android (Chrome and TWA). iOS blocks popups opened after async work.
- **Next step B, lazy index / Welcome module evaluation (about 300 ms + 210 ms at 8x).** Higher risk. Inventory `window.*` hooks before moving any module behind `import()`. Do not touch `manualChunks`.
- Ask the owner before starting either step. Neither is a drive-by change.

## Play Store dialog

The dialog **Something went wrong. Check that Google Play is enabled on your device…** on top of a running full-screen app is Play's license check, injected into `za.co.nexttrain.app` by Play Console **Automatic protection** (`com.pairip.licensecheck`). It shows every so often when that check fails for a moment. A hidden address bar means `public/.well-known/assetlinks.json` already verified. Do not edit asset links to chase this dialog. The website cannot dismiss it. It stops when Automatic protection is turned off and a new Android build is shipped.

## Testing

Run the existing verify scripts that match the change (`npm run verify:alerts`, `verify:schedule`, `verify:urls`, …). Do not add walkthrough videos or screenshot demos unless the owner asks.

When a change touches shell boot, styling or deploy plumbing, also prove the failure mode: serve `dist/` with `/_astro/*.css` returning 404 and confirm the page is still readable and the lifeline behaves.

Production is **not** updated by a `main` push of app code until **Deploy production → metrorail-app** runs. Preview (github.io) deploys from `main` automatically.
