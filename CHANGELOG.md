# Changelog

## V11_12.27.1

- Account letters use a white formal card, and mail apps are asked to leave that card light.
- Closing the in-app Google list offers the full account chooser on the next tap, including Use another account.
- A shared trip opened on a day with no trains plans today, looks ahead, and keeps the holiday notice.
- What's New still shows each date once, on the newest release of that day.
- A Security watch can name the nearest station, and it marks a mobile provider when the network is one.
- The operator brief compares Firebase, Cloudflare, and GitHub schedule stamps when an operator opens it. A weekday Kempton sheet that does not list Pretoria is flagged.
- SEO builds use Firebase when the Cloudflare region stamp is behind, and they keep Western Cape public holiday sheets from the fallback dump.
- Opening the brief reads four Firebase stamps, the cached region files, and the small GitHub stamp file. A commuter phone does not.
- Deploy nexttrain-community, nexttrain-telemetry, nexttrain-edge, and nexttrain-cache, then Deploy production.

## V11_12.26.12

- A deleted account that signs in again asks before it comes back. The sheet says the person has been on Next Train within the last 6 months.
- Reactivate restores the old account. Cancel sign-in signs that session out and leaves the account closed.
- Account deletion and restore letters still send from accounts@, and replies still go to admin@. Those letters are no longer copied to admin@.
- The phone still reads that person's own deletion row once at sign-in. No timer, and no extra commuter read.
- Deploy nexttrain-community, and Deploy production for the sheet.

## V11_12.26.11

- A deleted account that signs in again sends one restore letter.
- Sign-in was calling restore twice, and both calls sent the letter before either write landed. The worker now claims the return before it sends. The phone also waits for the first restore call to finish.
- One extra conditional write on that return, and no commuter read.
- Deploy nexttrain-community.

## V11_12.26.10

- Station pages for a stop with no listed times use commuter wording, a grey No times yet mark, and a grey map pin.
- Co-Pilot community and Feedback Hub drafts follow the short warm replies already posted. A PRASA handoff is one kind sentence and no longer says the app cannot help.
- The recovery notice is marked so search snippets skip it.
- Deploy nexttrain-reply, and Deploy production for the station pages.

## V11_12.26.9

- Account deletion and restore letters still send from accounts@nexttrain.co.za, and replies still go to admin@nexttrain.co.za.
- Each of those letters was also copied to admin@nexttrain.co.za. That copy was later stopped in V11_12.26.12.
- Deploy nexttrain-community.

## V11_12.26.8

- When a deleted account signs in again and the same account is restored, the person is emailed once from accounts@nexttrain.co.za. Replies go to admin@nexttrain.co.za. A later sign-in does not send that letter again.
- The deletion and restore letters use the published Resend templates, with the Next Train mark, a left-aligned card, and the same footer. If a template send fails, the worker still sends the same letter from the app.
- Deploy nexttrain-community.

## V11_12.26.7

- Deletions shows accounts ever, deletes, returned, and never returned. Never returned means the account was deleted and has not signed in again.
- Each deleted account keeps the created and deleted dates, and a line says how long that account was on Next Train.
- The deletion letter, privacy page, and delete-account page no longer name the keep period.
- The operator record is kept for 6 months, then personal fields are removed unless a hold is set.
- Deploy nexttrain-community.

## V11_12.26.6

- Accounts and bans, Deletions, shows accounts ever, deletes, and accounts that came back after a delete.
- Opening that tab reads the live account keys once, on top of the deletion list already loaded. No timer, and no commuter read.
- Deploy nexttrain-community.

## V11_12.26.5

- The day note title names the holiday schedule, such as Day of Goodwill Schedule.
- A line with no trains says the route has no service today. Status labels say No Service.
- The bottom-nav chip snaps to the tapped tab.
- An admin version modal can open earlier build notes and scroll down through them.

## V11_12.26.4

- The board and the full timetable use the same public-holiday date. A public holiday does not keep the weekday date after the holiday approval arrives.
- A holiday sheet with stations and no trains keeps that station list. The date comes from the holiday sheet in the other direction when this direction has no date.
- A trip plan shows one day override. The named holiday wins over the scaled-down sheet. The scaled-down notice does not link to the festive page.
- The photo viewer skips a missing slide.

## V11_12.26.3

- The Eerste River to Du Toit map line runs the Stellenbosch spur from Eerste River, not from Cape Town.
- The line editor Delete tool shows every point. Delete stretch removes the points between two taps as one undo step.

## V11_12.26.2

- The selected bottom-nav chip glides to the tapped tab.
- Toggle thumbs squash on press and stretch while they travel. Reduced motion keeps the old snap.

## V11_12.26.1

- Live timetable reads no longer write the security log on every request. The cache edge counts those reads locally and writes once when one network passes 12 reads in an hour.
- Check Security shows firewall refusals on the Live times row.
- Deploy nexttrain-cache and nexttrain-telemetry.

## V11_12.25.18

- Device Back on an open System Controls or System Diagnostics section returns to that panel home. The next Back returns to the Dev Hub grid, then closes Dev Hub.
- The header arrow and the in-panel Back follow the same steps.

## V11_12.25.17

- Feedback keeps the signed-in operator through a token refresh, so Commuter Feedback does not ask for an operator sign-in while Dev Hub is already open.
- Security and Check Security sit closer to the screen edge, and the scrollbar stays outside the finding text.
- Device Back on an open Community Monitor route closes that route on the first press.

## V11_12.25.16

- Trip Planner no-service notices name the region, such as Metrorail GP.
- Check Security marks each finding New or Viewed. Acknowledge keeps that finding from opening Check Security again on this phone, until the count or last seen time changes.
- Cancel hides the same new findings for this session only.
- Read aloud on a security summary plays after the tap unlocks the player.

## V11_12.25.15

- Trip Planner travel day names the public holiday, such as Christmas Day.
- Planner results and the no-service notice name that holiday. A missing name falls back to No service, or to the Saturday Schedule, Public Holiday Schedule, or Weekday Schedule when that sheet is running.

## V11_12.25.14

- What's New shows each date once, on the newest release of that day.
- What's New keeps trains, holidays, fares, routes, and lasting product notes. Layout, look, About, download, and maintenance cards are off the public list.

## V11_12.25.13

- Maintenance banners can carry an optional link. The Optional URL field stays in a closed accordion. A linked strip is clickable and stays the same height. A banner with no link stays as it was. Next Train links open that page. Other links ask before leaving Next Train.
- Planner departure options sit one step above the trip card.
- Overall snapshot summary uses labeled tiles instead of a plain list.

## V11_12.25.12

- Security watch lines go back to the previous day: 8 Dev Hub checks, 25 sheets in 10 minutes, 6 saves of one image, 5 refused operator checks, 3 refused map files, 13 timetable reads, and 30 firewall refusals.
- Deploy nexttrain-telemetry.

## V11_12.25.11

- Timetable download loads the image library from the live host again. Production publish force-adds that file, because the host repo ignores `*.min.js`.
- Copy logs keeps the full scrubbed console line. Security can copy the full log.

## V11_12.25.10

- Phone Back closes the Security view and leaves Dev Hub where it was.
- Live Telemetry is Active Users, then Ad Revenue, then Sentry. Opening Sentry lists today's Sentry issues.
- Full Snapshot keeps a status toast with a close mark, and the image includes the user graph.
- Overall snapshot, under Sentry, saves one image of the user numbers, the user graph, ad revenue, the ad graph, and a short summary of the numbers already on screen.
- Deploy nexttrain-telemetry.

## V11_12.25.9

- Live Telemetry is three blocks: Active Users, Sentry, then Ad Revenue. Each block shows its table, then its graph, then its controls.
- Full Snapshot sits under the user graph. The user tiles have the same frames as the ad tiles.

## V11_12.25.8

- Security rows keep the label on the left and wrap the value on the right.
- Each finding has Summarise this finding, and Read aloud plays that summary.
- Community Monitor uses the same plus as the community composer, highlights the bubble, and opens the profile card from a name.
- Deploy nexttrain-reply.

## V11_12.25.7

- Security opens a full view. Each network lists the address, place, network operator, browser, the timetable files, the time, and every watch that network tripped.
- Community Monitor highlights the selected message, names the header actions, swipes right to quote, and uses the community composer.

## V11_12.25.6

- About links the App of the Year Awards post.
- System Controls and System Diagnostics keep the list and grid button on the title row.
- Closing Dev Mode returns to About, and the first Back closes About.
- Holding Copy logs no longer selects Cancel.
- Dev Hub home shows the operator first name from the account.

## V11_12.25.5

- A holiday marked no service stays no service when the date falls on Saturday.
- The holiday notice, day chip, Today's schedule, and planner name No service, Saturday Schedule, Public Holiday Schedule, or Weekday Schedule.
- The Western Cape public holiday list treats a Sunday holiday as no trains, including Day of Goodwill.

## V11_12.25.4

- Five taps show the current operator step until Dev Hub or the authenticator sheet opens.
- The authenticator field has a paste button.
- System Diagnostics and System Controls can switch between list and grid. The choice is saved on the operator profile.
- A no-service note names the line and today.
- A shared notice card uses one heading, and its pictures fill the frame.

## V11_12.25.3

- A passed authenticator code trusts that device for 48 hours. A different device still asks.
- Deploy nexttrain-community.

## V11_12.25.2

- A passed authenticator code trusts that device for 12 hours. A different device still asks.
- Deploy nexttrain-community.

## V11_12.25.1

- Accounts Filters marks each active setting. Region share counts every account, including no region.
- An account card uses the community points chip, puts the region before the route, and puts Joined and Created on their own lines.
- Check Security lists the watch, and a printed sheet name opens that file.
- The account deletion letter says what was removed, what is kept, and that questions go to admin@nexttrain.co.za.
- Deploy nexttrain-telemetry and nexttrain-community.

## V11_12.24.12

- See next available day is the bottom of the All trains departed notice.
- After the last Show Next Train, a sheet offers the next available day.

## V11_12.24.11

- Operator authenticator sign-in stores the session even if the Auth claim write is late, and the database rules accept that session.
- Hold Copy All on the black box to copy a shorter log window. A tap still copies all time.
- Account delete closes the live profile, clears that account's push registration and presence, and keeps a restricted operator record.
- Deploy firebase-database.rules.json and nexttrain-community.

## V11_12.24.10

- Authenticator setup follows the usual steps. Scan the QR code, or copy the key if the code cannot be scanned.
- Next asks for the 6-digit code, then Verify. Backup codes show after that, with Copy.
- An unfinished setup keeps the same key until it is confirmed.
- Deploy nexttrain-community.

## V11_12.24.9

- State Monitor keeps the red count on the card and drops the number from the title.
- Dev Hub tiles read Accounts and Bans, Incident Manager, Grid Order, System Diagnostics, and Special Events.

## V11_12.24.8

- Holiday Notices can set a region period and a route period. The route period wins.
- The app then uses the scaled, Saturday, Sunday, public-holiday, or weekday sheet for that window. An empty sheet keeps the usual day.
- Account delete removes the live profile from the active list and keeps the deletion row.
- Operators sign in with Google, then an authenticator code, before Dev Hub opens.
- Deploy firebase-database.rules.json, nexttrain-community, nexttrain-reply, and nexttrain-telemetry.

## V11_12.24.7

- User Accounts and Bans load when the panel opens.
- Schedule QA menus stay under the field that opened them.
- Active, Scheduled, and Archived alerts show the title and can be searched by title or message.
- Revive asks for the old posting date or a new one. The archive button says Revive.
- Privacy and Terms Close uses the same Close style as the other sheets.
- The timetable export toast cycles one, two, then three dots until the image is saved.

## V11_12.24.6

- The Community For you pill opens its sheet from the pill. The sheet keeps the header X and the bottom Close.

## V11_12.24.5

- On nexttrain.co.za, Google sign-in uses the helper on that same host. An iPhone leaves for Google and comes back, and Safari can finish the session.
- Other hosts still use auth.nexttrain.co.za.
- Before Deploy production, add https://nexttrain.co.za/__/auth/handler to the Google web client redirect URIs, and deploy the nexttrain-auth worker.

## V11_12.24.4

- A public holiday that falls on Saturday uses the Saturday timetable.
- User Accounts can search a date range and see the new-account trend.
- The Community notice pill sits at the top of the chat.

## V11_12.24.3

- Community reply and reaction notices stay until the message is opened.
- A quoted reply can notify the author after the database rules are deployed.

## V11_12.24.2

- Trip Planner side padding drops from 1rem to 0.5rem so the journey card uses more of the screen width.
- Long train names on the timeline have more room.

## V11_12.24.1

- Opening Next Train on iPhone finds the nearest station when location was already allowed.

## V11_12.23.2

- Opening Next Train on iPhone no longer asks for location.
- Tap locate to use a permission you already allowed.

## V11_12.23.1

- A downloaded timetable keeps the usual sheet layout.
- If a timetable download cannot finish, the app says so.
- A signed-in Community post uses the saved sign-in token first. A refused post is written to the About black box.

## V11_12.22.4

- A downloaded timetable keeps the usual sheet layout.
- If a timetable download cannot finish, the app says so.

## V11_12.22.3 — no release notes

## V11_12.22.2

- Trip Planner no longer says the festive timetable is unconfirmed.

## V11_12.22.1

- A line with a Sunday timetable shows those trains on the board.
- The full timetable day list includes Sunday when that line has Sunday times.
- Trip Planner uses those Sunday times.

## V11_12.18.6 — no release notes

## V11_12.18.5 — no release notes

## V11_12.18.4 — no release notes

## V11_12.18.3 — no release notes

## V11_12.18.2 — no release notes

## V11_12.18.1 — no release notes

## V11_12.17.6 — no release notes

## V11_12.17.5 — no release notes

## V11_12.17.4 — no release notes

## V11_12.17.3 — no release notes

## V11_12.17.2 — no release notes

## V11_12.17.1 — no release notes

## V11_12.16.18 — no release notes

## V11_12.16.17 — no release notes

## V11_12.16.16 — no release notes

## V11_12.16.15 — no release notes

## V11_12.16.14 — no release notes

## V11_12.16.13 — no release notes

## V11_12.16.12 — no release notes

## V11_12.16.11 — no release notes

## V11_12.16.10 — no release notes

## V11_12.16.9 — no release notes

## V11_12.16.8 — no release notes

## V11_12.16.7 — no release notes

## V11_12.16.6 — no release notes

## V11_12.16.5 — no release notes

## V11_12.16.4 — no release notes

## V11_12.16.3 — no release notes

## V11_12.16.2 — no release notes

## V11_12.16.1 — no release notes

## V11_12.15.14 — no release notes

## V11_12.15.13 — no release notes

## V11_12.15.12 — no release notes

## V11_12.15.11 — no release notes

## V11_12.15.10 — no release notes

## V11_12.15.9 — no release notes

## V11_12.15.8 — no release notes

## V11_12.15.7 — no release notes

## V11_12.15.6 — no release notes

## V11_12.15.5 — no release notes

## V11_12.15.4 — no release notes

## V11_12.15.3 — no release notes

## V11_12.15.2 — no release notes

## V11_12.15.1 — no release notes

## V11_12.14.8 — no release notes

## V11_12.14.7 — no release notes

## V11_12.14.6 — no release notes

## V11_12.14.5 — no release notes

## V11_12.14.4

- The top bar matches the page. Blue is for buttons.
- The route name on the home board uses the colour of that line.
- Station names on the board read in title case.
- Trip fare is a button, with the price on the button.
- When every train has left, See next available day sits under that notice.

## V10_12.04.2 — no release notes

## V10_12.04.1 — no release notes

## V10_12.02.3 — no release notes

## V10_12.02.2 — no release notes

## V10_12.02.1 — no release notes

## V10_11.30.1 — no release notes

## V10_11.29.2 — no release notes

## V10_11.29.1 — no release notes

## V10_11.28.15 — no release notes

## V10_11.28.14 — no release notes

## V10_11.28.13 — no release notes

## V10_11.28.12 — no release notes

## V10_11.28.11 — no release notes

## V10_11.28.10 — no release notes

## V10_11.28.9 — no release notes

## V10_11.28.8 — no release notes

## V10_11.28.7 — no release notes

## V10_11.28.6 — no release notes

## V10_11.28.5 — no release notes

## V10_11.28.4 — no release notes

## V10_11.28.3 — no release notes

## V10_11.28.2 — no release notes

## V10_11.28.1 — no release notes

## V10_11.27.2 — no release notes

## V10_11.27.1 — no release notes

## V10_11.26.6 — no release notes

## V10_11.26.5 — no release notes

## V10_11.26.4 — no release notes

## V10_11.26.3 — no release notes

## V10_11.26.2 — no release notes

## V10_11.26.1 — no release notes

## V10_11.25.1 — no release notes

## V10_11.23.2 — no release notes

- The full user graph holds its controls, and Community Monitor follows the commuter bubbles.

## V10_11.23.1 — no release notes

- Community opens on unread messages or the latest ones, a send shows immediately, and the operator graph can add up the buckets on screen. A refused scheduled-alert write names the database path. Deploy the database rules if the live rules are still behind this file.

## V10_11.22.1 — no release notes

- A shared notice link that names one poster shows that poster on the community card.

## V10_11.21.2 — no release notes

- Operator community chips, send motion, account paging, maintenance menus, shorter fare cards, pull-to-dismiss reaction sheets, hourly schedule QA, and two log labels. Live site still needs Deploy production. Database rules need `npm run firebase:rules` for `schedule_qa_status`.

## V10_11.21.1 — no release notes

- Alerts Pin and Delete sit above the cards. The header is a higher stacking context than the feed.

## V10_11.20.3 — Monthly fares and Irene stops (20 Nov 2026)

- Monthly Mon-Sat passes are Z1 R215, Z2 R266, Z3 R291, and Z4 R322 from 1 December 2026. Singles, returns, and weeklies stay on the August 2025 table. Zone kilometre bands stay 1-15, 16-40, 41-135, and over 135.
- Guide, Ticket Prices, route fare tables, and Co-Pilot note that a further increase covering all ticket types is expected no earlier than 1 April 2027.
- Irene timetables drop station rows that have no time on an Irene train before a Kempton column is copied on. KEMP still marks a train that continues past Irene or starts at Kempton Park.
- Scheduled alert rules allow the community worker service account to claim and publish. The hourly GitHub poke fails when the worker reports failed jobs. Deploy the database rules.

## V10_11.12.15 — no release notes

## V10_11.12.14 — no release notes

## V10_11.12.13 — no release notes

## V10_11.12.12 — no release notes

## V10_11.12.11 — no release notes

## V10_11.12.10 — no release notes

## V10_11.12.9 — no release notes

## V10_11.12.8 — no release notes

## V10_11.12.7 — no release notes

## V10_11.12.6 — no release notes

## V10_11.12.5 — no release notes

## V10_11.12.4 — no release notes

## V10_11.12.3 — no release notes

## V10_11.12.2 — no release notes

## V10_11.12.1 — no release notes

## V10_11.11.14 — no release notes

## V10_11.11.13 — no release notes

## V10_11.11.12 — no release notes

## V10_11.11.11 — no release notes

## V10_11.11.10 — no release notes

## V10_11.11.9 — no release notes

## V10_11.11.8 — no release notes

## V10_11.11.7 — no release notes

## V10_11.11.6 — no release notes

## V10_11.11.5 — no release notes

## V10_11.11.4 — no release notes

## V10_11.11.3 — no release notes

## V10_11.11.2 — no release notes

## V10_11.11.1 — no release notes

## V10_11.10.15 — no release notes

## V10_11.10.14 — no release notes

## V10_11.10.13

- The map region choice uses the same look as the welcome screen.

## V10_11.10.12

- The network map asks which region to open when this phone has not chosen one yet. Back from that choice opens Next Train.

## V10_11.10.11 — no release notes

## V10_11.10.10 — no release notes

## V10_11.10.9 — no release notes

## V10_11.10.8 — no release notes

- Community placeholders use a letter in that person's colour. A renamed account shows the new name on older messages.

## V10_11.10.7

- Pull down further to refresh. A circle fills in as you pull, and it completes when the refresh is ready.
- If a password does not match, the message tells you to tap Forgot password.

## V10_11.10.6

- A picture that is waiting to download shows a blurred preview and the file size.
- Tap that picture when you want the full photo.
- Alert posters include the printed timetable sheets, listed by route. Retired fare, mass meeting, ballast, and health posters are removed.

## V10_11.10.5 — no release notes

- Community unread badges stay for a session that has not opened that route. A signed-in account shares its seen cursor. A signed-out phone keeps its own.

## V10_11.10.4 — no release notes

- Data saving calls the web-address card Link Previews.
- Community Monitor fills the chat, keeps one route title, and puts message actions in Options.
- Admin tab rows can be swiped. Linked device ids sit in a collapsed row.
- An accepted community message writes one public points total.

## V10_11.10.3 — no release notes

- Dev Hub badges wait for the in-flight schedule stamp check and download, then read community activity four routes at a time.
- Community Monitor lists routes from the shallow activity index and the newest 20 rows per route.

## V10_11.10.2

- Data saving starts off. Pictures load on their own until you change that.
- You can make a picture wait until you tap it. A picture already saved on this phone still shows.
- Link previews can stay off. The timetable still loads.

## V10_11.01.4 — no release notes

- Guide, map loading pin, welcome pulse, tomorrow shared trains, passenger fare refresh, Co-Pilot header scroll.

## V10_11.01.3 — no release notes

- Homepage meta leads with Get PRASA Metrorail timetables… and stays within SERP length.
- Route SEO metas capped ~160 chars; breadcrumb JSON-LD nests item.name for Search Console.

## V10_11.01.2 — no release notes

- Guide and Co-Pilot: Western Cape TIC 0800 65 64 63 and Metrorail 021 449 6181; regional desk numbers preferred over the survey.
- Station SEO meta descriptions invite the full station timetable.

## V10_11.01.1

- Upcoming trains that reach the end of the line say To that terminus (green pill) instead of Direct. Short workings stay To {last stop}. Journey sheet titles still say Direct Train {id}.
- Trip fares and fare votes round to the nearest R0.50.
- All timed station SEO pages are indexable (full GP/WC/KZN/EC allowlist and sitemap).
- Admin feedback shows the board station name with the route when captured.
- Co-Pilot: skip independence line on praise cues; thank for your message asking about; poll thank-you on its own top line.

## V10_10.29.3 — no release notes

## V10_10.29.2 — no release notes

## V10_10.29.1

- The board opens from the timetable saved on this phone when the connection is slow.

## V10_10.28.1

- A full train sheet names Rhodesfield and Elandsfontein, instead of listing them as Kempton Park.

## V10_10.27.10 — no release notes

## V10_10.27.9

- The network map opens on your region.

## V10_10.26.16 — no release notes

## V10_10.26.15 — no release notes

## V10_10.26.14 — no release notes

## V10_10.26.13 — no release notes

## V10_10.26.10 — no release notes

## V10_10.26.9 — no release notes

## V10_10.26.8 — no release notes

## V10_10.26.7 — no release notes

## V10_10.26.6 — no release notes

## V10_10.19.2 — no release notes

## V10_10.19.1 — no release notes

## V10_10.18.15 — no release notes

## V10_10.18.14

- Pull down anywhere on a bottom sheet to close it, when that sheet is scrolled to the top.
- Trip fare: No takes the blue highlight.
- What's New opens on the latest entries. Older entries load from Show earlier updates.
- A monthly ticket is valid for that calendar month, and current-month tickets stay on sale until about the 10th.
- Planner searches for 21 December 2026 to 1 January 2027 still show the trip, and say the festive timetable is not confirmed.
- Route pages and the guide mention the scaled-down festive timetable.
- The day button has no outer oval. The sim clock sits beside the Next Train title.

## V10_10.18.13 — no release notes

## V10_10.18.12 — no release notes

## V10_10.18.11 — no release notes

## V10_10.18.10 — no release notes

## V10_10.18.9 — no release notes

## V10_10.18.8 — no release notes

## V10_10.18.7 — no release notes

## V10_10.18.6 — no release notes

## V10_10.18.5 — no release notes

## V10_10.18.4 — no release notes

## V10_10.18.3 — no release notes

## V10_10.18.2 — no release notes

## V10_10.18.1 — no release notes

## V9_10.18.8 — no release notes

## V9_10.18.7 — no release notes

## V9_10.18.6 — no release notes

## V9_10.18.5 — no release notes

## V9_10.18.4 — no release notes

## V9_10.18.3 — no release notes

## V9_10.18.2 — no release notes

## V9_10.18.1 — no release notes

## V9_10.17.10 — no release notes

## V9_10.17.9 — no release notes

## V9_10.17.8 — no release notes

## V9_10.17.7 — no release notes

## V9_10.17.6 — no release notes

Trip Planner shows the journey first, then fills in live reports.

## V9_10.17.5 — no release notes

Account sign-in, create, and reset each have their own screen. An internet image shows in the composer and in the post preview.

## V9_10.17.4 — no release notes

A live share asks for GPS every 3 seconds and pauses after 18 seconds without a fix. Sharing ends after 10 minutes without a ping. Receivers follow new pings within a few seconds. Two phones on one train are averaged only while they sit within about one train length. Otherwise the map keeps the more credible phone.

## V9_10.17.3 — no release notes

Community rooms stay on the routes that are switched on. The operator brief follows the time of day, splits a two-fact card into paragraphs, and keeps Add to alerts as a bell. A missing written note stays on the card. Back closes the brief. An operator's installed icon can show a count of new messages.

## V9_10.17.2

Options names this Reset this App. It clears this App's saved data. A weak connection asks before that reset.

A train that reaches Durban on a Durban route is marked Direct. On the Irene timetable, a train that continues to Kempton Park is marked KEMP. Monte Vista, Maitland, and KEMP use the same kind of mark as NO SVC. Tap the mark to read it.

## V9_10.17.1

Options has Reset this phone. It clears this phone and keeps your user id. Pull down at the top of Next Train, Trip Planner, or Community to refresh.

Check for Updates keeps the saved app when the download does not finish. The operator brief uses the route-page notes for the country scan, and a card can be posted as an alert. App stuck waits on the starting screen. A slow connection is reported after 15 seconds of the current visit.

## V9_10.16.06

Trip fare shows the day and time with the peak, such as Peak (Saturday @ 7:20). Passenger type has a close button.

State Monitor and the scheduled queue show a poster only when the image address is real. Next Train Composer fills the screen, uses smaller action chips, and lays a rewrite out as a title and short paragraphs.

## V9_10.16.05

A Monte Vista train shows Monte Vista above the train number. Tap it to read the route. A Maitland train shows Maitland the same way. EXPR on the timetable is dark red.

An image on a service alert or a reply can be the file's own https address. That file is shown as it is, and it is not uploaded.

## V9_10.16.04 — no release notes

A pasted link in an alert shows its page title, description, and image in the preview and after it is posted. The card stays inside the alert on a phone.

## V9_10.16.03

On the Irene timetable, a train that continues to Kempton Park is marked KEMP. Trip Planner names that train a Kempton Park train. A stop an express train skips shows EXPR.

The Northern line splits after Cape Town. Weekday Bellville runs Esplanade, Century City, and Monte Vista. Kraaifontein, Strand, Wellington, and Eerste River run via Maitland, and a few columns skip that line. Those cells say via, Monte, Vista, or Via MV. The grid keeps the cells blank and puts Via Monte Vista under the train number. A train that simply calls at Maitland is not labelled. Admins set the same mark from Grid Column Order. The save keeps via when the column order changes, and reset keeps via.

## V9_10.16.02 — no release notes

The crucial update line keeps the version with the sentence. A narrow screen centres the version on the next line.

## V9_10.16.01 — no release notes

Next train cards follow the selected station. No station stays on Select station above. Standing at a terminus says You're here.

## V9_10.15.13 — no release notes

A train on a shared line is labelled with the last station it actually calls on that day's sheet. 0626 toward Irene stays Irene. A train that continues to Kempton Park still says so.

## V9_10.15.12 — no release notes

Station list colour matches the card again. Descriptions put today in the view and download line, and Gauteng reads Metrorail Gauteng. The full timetable scrolls. The bottom nav sits on the screen edge.

## V9_10.15.11 — no release notes

Select Route stays quick. The station list is easier to see. The planner header can leave view with the keyboard. Shared trains say at, approaching, or after a station. Check for Updates only talks after Update. Feedback from About is tagged About Next Train.

## V9_10.15.9 — no release notes

Dev Hub places Live Telemetry under the brief. The sync time stays inside that tile.

## V9_10.15.8 — no release notes

Operator composer and co-pilot layout. A blank shared note is refused. Scheduled alerts are checked again on sign-in.

## V9_10.15.7

Check for Updates keeps the bottom message on screen while the download runs. A quick download still shows it for up to 6 seconds. Dev Hub Brief is operator-only and has no public card.

Longer release notes for the repo. The in-app “What’s New” modal uses the short bullets in `src/lib/config.js` (`CHANGELOG_DATA`). That modal is a **commuter surface**: never mention admin, Dev Hub, Alerts, Trains near me, community chat, or other hidden-test work. No emoji and no em dashes in What’s New. Keep `APP_VERSION`, `package.json` `version`, and `public/app-version.json` aligned on each release. Changelog / What’s New may be skipped, or the heading may be only **no release notes.** Every bump must add `ADMIN_CHANGELOG[APP_VERSION]` (System Health Build notes).

## V9_10.14.2 — no release notes

Black-box storage drops ad-script noise and truncates each line. Planner batches flush at 5 trips. Landing pages lead with the searched city, the termini, Saturday, and the fare.

## V9_10.14.1 — no release notes

Early What’s New cards now sit under the February 2026 trip planner, as separate days from 19 Nov 2025. Those dates are estimates. About has a few extra sentences on the first line and the November address. No new public card at the top.

## V9_10.13.2

A scholar weekly or monthly pass matches the adult price. Scholar single and return tickets stay half price.

## V9_10.13.1

Trip Fare shows the money mark on the left of the label. Show Next Train is a darker blue than the fare row under it.

## V9_10.12.3

A trip shows Departs and the wait on one side, and Total Time on the other. After a train has left, Departed sits above Show Next Train. Trip fare is one line across the card.

## V9_10.12.2 — no release notes

## V9_10.12.1

Planner results restore Departed as a status and Show Next Train as its own button. Trip fare is a centered price under the times. Each train is named from that train’s last timed stop.

## V9_10.11.11 — no release notes

## V9_10.11.10 — no release notes

## V9_10.11.9 — no release notes

## V9_10.11.8 — no release notes

## V9_10.11.7 — no release notes

## V9_10.11.6 — no release notes

## V9_10.11.5 — no release notes

## V9_10.11.4 — no release notes

## V9_10.11.3 — no release notes

## V9_10.11.2 — no release notes

## V9_10.11.1 — no release notes

## V9_10.10.7 — no release notes

## V9_10.10.6 — no release notes

## V9_10.10.5 — no release notes

## V9_10.10.4 — no release notes

## V9_10.10.3 — no release notes

Dev Mode Commuter Feedback photos accept taps and open the full-screen preview. Commuter What’s New unchanged.

## V9_10.10.2 — no release notes

Dev Mode Commuter Feedback opens an attached photo in the full-screen preview. Commuter What’s New unchanged.

## V9_10.10.1 — no release notes

Feedback photos keep the shared service-poster preview above Dev Mode in warm preview sessions. Commuter What’s New unchanged.

## V9_10.09.4 — no release notes

Inbox photo taps open the same full-screen preview as service posters. Commuter What’s New unchanged.

## V9_10.09.3 — no release notes

Admin inbox photo taps open the original image above the thread, including storage photos that have no file extension. Commuter What’s New unchanged.

## V9_10.09.2 — no release notes

Commuter photo tap opens the original image. The feedback filter menu uses the toolbar width. Station popups keep dark text on the white card in dark mode. Signing out starts a new admin chat on the same device id, and signing in merges it back. Commuter What’s New unchanged.

## V9_10.09.1 — no release notes

Experimental Map and Community can be turned on for a whole region. Passed live checks ask before sharing as the train. The tracking card reads Train 0755 Paused, with Real-Time and Timetable on separate lines. Commuter What’s New unchanged.

## V9_10.08.3 — no release notes

Live map follows the shared train the commuter opened, and paints that corridor line when a train is being shared. Tracking card title carries Active or Paused. Late and early open the full timesheet. Commuter What’s New unchanged.

## V9_10.08.2 — no release notes

Admin train testing is not stopped by the rail check. Commuter off-track prompts wait 15 seconds. Regional breakdown labels users and sessions as overlapping cards, not a split of people today. Commuter What’s New unchanged.

## V9_10.08.1 — no release notes

Live tracking hardening while operators test it. Tracking card: origin → destination, state pill, pause reason, distance-based Last seen at / Approaching, timetable early/late chip with between-stop interpolation, red speed above 65 km/h. Sharer: today-only eligible trains (window, bans, specials), direction hold then pause and ask, 90 s prompt timeouts, dwell prompt with stuck / cancelled, worker-backed 3 s loop and GPS re-arm on resume. Receivers: accuracy up/down votes with suppression, timetable-bearing glyph facing with no flip and rail-only glide. Rules add `ride_votes` and `trainStatus` / `voteResetAt`. Deviation telemetry scaffolded, not written. Commuter What’s New unchanged.

## V9_10.04.5 — no release notes

Poll layout, View Poll Results shake, multi-answer admin toggle, and two new catalog posters. Commuter What’s New stays on the timetable wait card.

## V9_10.04.4 — no release notes

Analytics: SEO app opens no longer count as deep_link_open, events carry region_id, and view_full_grid / sidenav map opens are once-per-action. Commuter What’s New stays on the timetable wait card.

## V9_10.04.3 — no release notes

Operator poll run length, View Poll Results (vote first), ACTIVE/INACTIVE footer, uid-keyed votes, and empty-body poll/poster compose. Commuter What’s New stays on the timetable wait card.

## V9_10.04.2

View full timetable: one pending open. Stay on the board and it opens when sheets are ready. Leave (another tab, hub, modal, or route) and that request is dropped.

Alerts pin is for every post, not only polls. Pinned cards sit at the bottom of the feed, with a pin mark left of Info. Polls hide results until the device votes, then always show percentages. Admins can also turn on raw counts, which appear in brackets next to the percentage.

## V9_10.04.1

After you change route, the full timetable is for that route. Same-region swaps no longer keep the previous corridor sheet behind Mabopane (or other) chrome.

## V9_09.26.1

Special trains marked in Global State Monitor show on the Next Train board and Trip Planner instead of being skipped like cancelled trains. Welcome and About use the small splash WebP. Planner Fails cards show the build version.

## V9_09.24.6

Wide timetable exports shrink the train number by one pixel when the STN column is shown.

## V9_09.24.5

The KZN map lists Berea Road to kwaMashu and Berea Road to Bridge City as two lines, split at Duff's Road.

## V9_09.24.11 — no release notes

## V9_09.24.10 — no release notes

## V9_09.24.9

A downloaded timetable names the route in a larger line, and the corridor name is black.

## V9_09.24.8

Ticket Prices uses the same dark card as Next Train. Check for Updates keeps your pinned route.

## V9_09.24.5

Ticket Prices sits a little clearer on a dark screen.

## V9_09.24.4

Berea Road to Bridge City stays on its own line. Duff's Road to kwaMashu is the second line from the fork.

The day line shows the holiday timetable straight away. A public holiday with no trains names that day. Trip Planner names the public holiday timetable. A public holiday train sheet says Public Holidays.

## V9_09.24.3

Hub stops on the trip map use the larger station dot.

## V9_09.24.2

A public holiday timetable names that day, not Saturday. The trip map follows the rail and shows how far the trip is.

## V9_09.24.1 — no release notes

SEO landing pages only. No What’s New.

## V9_09.23.1

A weekend board with no Saturday times names that route and offers Plan this trip. A timetable cell shows EXPR when that train does not stop.

Operator notes (fares, map editor, version probe) are in System Health build notes.

## V9_09.22.1 — no release notes

Version label only. What’s New still ends at V9_09.21.1.

## V9_09.21.19 — no release notes

Re-attach nexttrain-edge Worker routes. No What’s New.

## V9_09.21.18 — no release notes

Detach nexttrain-edge; Cache Rules own hashed-asset TTLs. No What’s New.

## V9_09.21.17 — no release notes

Admin i next to a user id opens a quick User sheet. No What’s New.

## V9_09.21.16 — no release notes

Admin user profile lookup, alias-first ids, planner contributor rows, fare default route. No What’s New.

## V9_09.21.15 — no release notes

WC public-holiday copy, admin hold-to-edit, receipt hold, feedback route row, photo preview. No What’s New.

## V9_09.21.14 — no release notes

Pretoria-JHB corridor cold-start planner, trip-plan screenshot, sitemap SW denylist, admin version-chip edit, ResizeObserver ignore. No What’s New.

## V9_09.21.13 — no release notes

Feedback trip-plans presence icon. Alert view counts and their community-worker impression routes are removed. No What’s New.

## V9_09.21.12 — no release notes

Admin Planner Telemetry contributor ids, recent sort default, crash version chips, and Resolve All inside the opened crash log. No What’s New.

## V9_09.21.11 — no release notes

Live share GPS refresh and corridor-rail fallback when a train path cannot be built. No What’s New.

## V9_09.21.10 — no release notes

Dropped the Points and badges What’s New card. forceShow stays false. No commuter notes.

## V9_09.21.9 — no release notes

Tracking card title no longer fights the share cluster. Open card can be dragged and stays put. Live glide/grey window is 15s. No What’s New.

## V9_09.21.8 — no release notes

Live-train pill sits on the painted GOLD line, not a station chord. No What’s New.

## V9_09.21.7 — no release notes

Startup auto-locate waits until the commuter is returning. First-visit Welcome and a minted welcomeSeen on the same load do not open the location sheet. No What’s New.

## V9_09.21.6 — no release notes

Restores the 14 Sep splash: gray 64px train, Starting copy, two frames plus 700ms. No What’s New.

## V9_09.21.5 — no release notes

Scheduled-alert cron no longer depends on opening Service Alerts or a missing GitHub secret. No What’s New.

## V9_09.21.4 — no release notes

Automatic updates only toast after the incoming worker is on disk. Dump-ahead of production stays silent. No What’s New.

## V9_09.21.3 — no release notes

TWA first paint is the OS splash color with no second small logo. Unknown Android stays on the blue cover. No What’s New.

## V9_09.21.2 — no release notes

Alert impression writes were denied on `notice_impressions` (worker service account is scored as a user; `.write` was false). Rules + dwell observer + notice lookup. No What’s New.

## V9_09.21.1

Installed cold start keeps the OS splash color and train logo until dest names paint. The 20.8 hold hid the logo (`display:none`) on a blank `#1d4ed8` sheet, and first paint used hashed canvas `#e8eef4` (white) before `nt-boot-installed`. Starting copy still waits 8s installed / 2s browser. Browser still shows the site immediately.

## V9_09.20.11 — no release notes

Sender motion fusion and receiver handling of fused heading, speed, and motionClass. No What’s New.

## V9_09.20.10 — no release notes

Timetable banner day isolate, community 77 then medal, share-check colours, rail-locked live train. No What’s New.

## V9_09.20.9 — no release notes

Stopped live-share links tell the commuter. Scheduled alerts publish without opening Alerts Refresh. No What’s New.

## V9_09.20.8 — no release notes

JHB Midway gold track refresh and installed-PWA splash hold. No What’s New.

## V9_09.20.7 — no release notes

Tracking Map opens only for authenticated admins, experimental Map pin/grant users, or a live-share link in that browser session. No What’s New.

## V9_09.20.6 — no release notes

Live-share links open the view-only tracking map. Community points sit on named message bubbles. Force-open Alerts and holiday reminders wait until updates and ad injections have settled. No What’s New.

## V9_09.20.5 — no release notes

Loading logo stays until the board dest names are on screen, so the white card does not flash through. Live-train interpolation is 12 seconds. No What’s New.

## V9_09.20.4 — no release notes

PWA and Play TWA update path peeks the published version from several URLs, installs the incoming service worker, then restarts on the same URL so iOS bookmarks keep the pinned route. NUKE is polled every 15 seconds. No What’s New.

## V9_09.20.3 — no release notes

Live trains keep station-approach slowing. Interpolation is capped at 7 seconds; a successful GPS ping cancels the glide. Firebase publish is 4 seconds while testing. After 7 seconds without a ping the glyph goes grey; another rider’s fresh ping takes over. No What’s New.

## V9_09.20.2

Planner trip fare: Yes on the right, No on the left. Single Trip plus Return / Weekly / Monthly rows. Peak weekday clock uses compactTime (no trailing colon on 5:10:00). Service Alerts catalog poster preview is inside the message field. Tracking card title is `{dest} Train {id}`, opens from the green pill, and is draggable. Sitting still no longer paints GPS jitter as 5 km/h; real 5 km/h walking still reports. Live train OG image is a path PNG (`/og/train/…png`) like grid and trip-plan cards.

Commuter What’s New covers the fare sheet only.

## V9_09.20.1 — no release notes

Tracking card keeps last GPS metrics after Pause. Alert full view reuses the feed poster URL. Returning-user startup no longer sticks on a white shell. No What’s New.

## V9_09.19.11 — no release notes

Schedule QA follows the shared admin target region. Alert full view reuses the loaded poster. Earthy modal Close/Got it ink matches Alerts. Classic dark train-sheet fare chip stays readable. Admin NUKE keeps theme pack, light/dark, and holiday reminder seen state. No What’s New.

## V9_09.19.10 — no release notes

GitHub schedule dump replaced with the operator export. SEO route pages and the fallback waterfall read that file. No What’s New.

## V9_09.19.9 — no release notes

Planner trip fare uses painted network-map corridors, not every branch printed on a shared WC sheet. Cape Town to Wellington is about 72 km, not 156 km via Strand and Stellenbosch placeholders. No What’s New.

## V9_09.19.8 — no release notes

Zone distances follow the static network maps and painted rails. Live trains stay on the corridor and open the tracking card. No What’s New.

## V9_09.19.7 — no release notes

Live train share uses a dedicated OG preview and Map landing. Train markers stay on the painted rail and face travel. No What’s New.

## V9_09.19.6 — no release notes

Planner trip fare is always shown. Experimental tripPrice gating is gone. No What’s New.

## V9_09.19.5 — no release notes

Installed-app startup auto-locate retries eagerly. Next Train locate shows the green Found toast. Live-train glide follows rail and stations. No What’s New.

## V9_09.19.4 — no release notes

Service Alerts drill titles, Back no longer stacks hub tiles on compose, and long inbox emails wrap under Options. No What’s New.

## V9_09.19.3 — no release notes

Alert image preview Close stays at the bottom, reuses the already-loaded poster, and pinch-zooms only the image. Trip planner fares show for everyone. Agreeing with the quoted price thanks the commuter without a ticket photo. Planner telemetry Fares no longer appends trip plans. No What’s New.

## V9_09.19.2 — no release notes

West-side SEO notes for Naledi, Randfontein and Lenz, De Wildt connections, off-peak fare lines on route landings. No What’s New.

## V9_09.19.1 — no release notes

SEO route insights, Pretoria to Johannesburg corridor copy, sitemap lastmod, Distance on route constants. No What’s New.

## V9_09.18.15 — no release notes

Homepage and route SERP copy lead with view and download PRASA Metrorail timetables, plus offline. No What’s New.

## V9_09.18.14 — no release notes

Installed-app startup auto-locate, Found station toast on auto-locate, delayed App stuck link, light help page without on-screen IDs. No What’s New.

## V9_09.18.13 — no release notes

Weekday 10:00 Next Train tab screenshots on every SEO route landing. No What’s New.

## V9_09.18.12 — no release notes

Live train share links, timetable-aware headboard, pause-aware map tracking chrome, and a slightly blue planner map button. No What’s New.

## V9_09.18.11 — Points, badges, notification targeting

Account points take longer. Same-day contributions collapse to one row and expand for detail. Badge tiles fill toward a streak. Community can show the signed-in level. Dev Hub Notifications can target pinned routes, a user id, and a notification type. No FCM, Alerts, or Community chat in What’s New.

## V9_09.18.10 — no release notes

Dev Hub Service Alerts opens two tiles for in-app alerts and phone notifications. No What’s New.

## V9_09.18.9 — no release notes

Auto-locate uses weekday station coordinates when a public-holiday sheet left them blank. No What’s New.

## V9_09.18.8 — no release notes

Granted-only nearest-station locate on the live board and Trip Planner From when those fields are untouched. Signed-in ops fields lastSeenAt, region, lastRouteId, appVersion. Privacy copy matches telemetry. No cookie banner. No What’s New.

## V9_09.18.6 — no release notes

Admin Feedback WhatsApp ticks: sent, delivered, read. No R. No What’s New.

## V9_09.18.5 — no release notes

Route landing titles are destA-first 2026 Train Times. Meta descriptions use schedule, PRASA, Metrorail, current train numbers, max fare, and the Next Train value prop. Timetable headings are From X towards Y. Homepage SERP copy names PRASA train times and schedules. No What’s New.

## V9_09.18.4 — Ads scroll with the board

Top Clever units park in `#nt-ad-scroll-host` at the top of the Next Train frame and roll away with `#app-scroll`. The vendor close control is no longer required to recover the board. Live iframes are not moved (that reload used to blank the creative). Already-painted viewport stickies follow the same scroller with CSS `translate`. Empty leftovers still collapse; no reserved blank gap.

## V9_09.18.3 — no release notes

## V9_09.18.2 — no release notes

## V9_09.18.1 — no release notes

## V9_09.17.16 — no release notes

## V9_09.17.15 — GP and KZN gold-track patches (17 Sep 2026)

Applied operator editor exports for Pretoria De Wildt, Hercules Koedoespoort, Germiston Kwesine, Pretoria Saulsville, Johannesburg Naledi, and Berea Road Bridge City. Pretoria De Wildt gold runs Pretoria to De Wildt. Station lists follow the exports (Pretoria Saulsville drops Schuttestraat). Johannesburg Naledi gold runs Park Station to Naledi. No new What’s New card.

## V9_09.17.14 — Ticket Prices note, Account layout, signed-in prefs (17 Sep 2026)

Live-board Ticket Prices: Zone 1 keeps “Prices are subject to change. Confirm at station.” Other zones (and unknown) say “Shorter Trips may cost less. Confirm at station.” Account signed-in order is Points, then Community identity, then flat Theme rows, then a disabled Notifications accordion. Badges open a how-to sheet; 5-day streak needs 3-day first. Vibrations is Haptic feedback. Delete requires typing DELETE. Display names refuse swears, scams, and URLs. Signed-in prefs sync on `users/{uid}/prefs` (remote wins on sign-in). Feedback Hub uses the oldest linked device id; `next_train_device_id` is unchanged. What’s New is the ticket note only.

## V9_09.17.13 — Planner fare ceiling, optional ticket photos (17 Sep 2026)

Single-route Trip fare cannot exceed the confirmed corridor long zone (Gauteng dump `{sheet}_zone`, or `config/route_fares` when an operator confirms/un-confirms). Transfers across two route IDs are not corridor-capped. Approved OD prices still win. After Yes/Send, a ticket photo is optional and writes `sys_logs/fare_ticket_photos/{voteId}` so the vote itself stays create-once. Fares tab lists confirmed long fares and ticket thumbs. Deploy RTDB rules; Storage needs `fare_tickets/` like `feedback_attachments/`. No What’s New.

## V9_09.17.12 — Saturday junction walkaround, planner GPS map (17 Sep 2026)

When both ends of a closed Saturday placeholder still have trains on other routes (Hercules and Koedoespoort), the planner no longer stops at “No weekend service”; Dijkstra can use Pretoria (or any other live Saturday path). Stubs such as Gezina stay closed. Open Network Map on a planner error card opens the sidenav GPS Network Map sheet, not the live-tracking Map tab. No new What’s New card.

## V9_09.17.11 — Planner fare sheet, scholar all-day, approve live prices (17 Sep 2026)

Straight-line km and zone stay in the fare sheet for signed-in operators only. Scholar is 50% whenever trains run (`alwaysDiscount`). Planner results paint Trip fare a step darker. Price corrections on the Fares tab can be approved into `config/planner_fares`; the planner then quotes that rand for everyone on the same origin, destination, profile, peak slot, and day. Deploy `firebase-database.rules.json` so that node is public-read. No new What’s New card.

## V9_09.17.10 — WC pub flatten in admin QA, Ember retired (17 Sep 2026)

Western Cape public-holiday sheets live under `schedules/westerncape/public_holidays`, not as siblings of weekday/Saturday keys. Deep Network Scan, Schedule QA, Zone Distance Audit, grid-order fetch, and exclusion station lists now flatten that nest (same as the live board). Ember is removed from Options Look; saved Ember (and the old paper alias) become Earthy.

## V9_09.17.9 — Schedule dump, Play TWA client tag (17 Sep 2026)

Refreshed `public/data/full-database.json`. SEO landings use that dump at the next production build. Play TWA (`za.co.nexttrain.app`) is persisted and counted as `twa_open` / `app_client=twa`. No new What’s New card.

## V9_09.17.8 — WC holidays SEO, Retreat name, KZN editor (17 Sep 2026)

Cape Town <-> Retreat drops the Cape Flats suffix in the route name. Western Cape public-holiday landing plus internal SEO links; no invented GP/KZN/EC holiday sheets. Map editor and apply-patch accept KZN. Planner gold cover matches the map (2000 m). SEO landings fire one `seo_page_view`; map.html and guide.html skip it. No new What’s New card.

## V9_09.17.7 — Account panel commuter copy (17 Sep 2026)

Account guest and delete copy no longer names internal tools. No new What’s New card.

## V9_09.17.6 — Cape Town Bellville gold-track patch (17 Sep 2026)

Applied the operator editor export for Cape Town ↔ Bellville. Station list unchanged. No new What’s New card.

## V9_09.17.5 — Pretoria Pienaarspoort gold-track patch (17 Sep 2026)

Applied a second operator editor export for Pretoria ↔ Pienaarspoort. Station list unchanged. No new What’s New card.

## V9_09.17.4 — Western Cape gold-track patches (17 Sep 2026)

Applied operator editor exports for Bellville Mutual, Wellington, Malmesbury, Chris Hani, Kapteinsklip, Nolungile, and Eerste River. Wellington and Eerste River keep their previous station lists. No new What’s New card.

## V9_09.17.3 — Cape Town Chris Hani gold-track patch (17 Sep 2026)

Applied the operator editor export for Cape Town ↔ Chris Hani into the WC bake. Woodstock, Salt River, and Koeberg Rd are on the station list. Kapteinsklip is not rewritten. No new What’s New card.

## V9_09.17.2 — Pretoria Pienaarspoort gold-track patch (17 Sep 2026)

Applied the operator editor export for Pretoria ↔ Pienaarspoort into the GP bake. Greenview is on the station list again. No new What’s New card.

## V9_09.17.1 — Manual gold-track editor (17 Sep 2026)

Cape Town ↔ Kapteinsklip currently climbs via Mutual because STATIC and the bake both list MAITLAND > MUTUAL > LANGA, while every `ct_to_kap_weekday` train calls Ndabeni then Pinelands. This ship does not rewrite that geometry. Operators can fix lines by hand on the full Network Map: select the corridor, Edit line, Move / Add / Delete dots, optional Stations list, Save a JSON patch, then `npm run tracks:apply-patch`. KZN is held. No new What’s New card.

## V9_09.16.8 — Nolungile forks at Philippi, Cape Flats rails (16 Sep 2026)

Selecting Cape Town ↔ Nolungile was drawing two lines into Mutual: Esplanade / Ysterplaat, plus the full Kapteinsklip bake from Cape Town via Woodstock. The Kapteinsklip working is now sliced from Philippi only, like the Duff's Road fork. Bonteheuwel → Netreg and Nyanga → Philippi follow the rails on the map instead of a diagonal; OSM tags those Cape Flats ways abandoned, which is why the tube drape stayed on the chord. Chris Hani is not rewritten. No new What’s New card.

## V9_09.16.7 — Gold-track OSM gap jumps, Nolungile via Ysterplaat (16 Sep 2026)

Walker Street / Loftus no longer snap onto Gautrain across an OSM bridge void: the drape stays in a corridor tube and jumps short map gaps along Metro rail. Hercules walks the Mabopane through rails north, then east, instead of a 430 m pin chord. Cape Town ↔ Nolungile is restitched onto Esplanade / Ysterplaat and Cape Town → Esplanade stays on the northern tracks, so the MacGregor Street yard hook is gone. Nyanga → Philippi is draped; the Philippi fork (Stock Road vs Kapteinsklip) stays. Fill is allowlisted to those hops. KZN is still held. No new What’s New card.

## V9_09.16.6 — Gold-track hook strip, chord drape, junk-row QA (16 Sep 2026)

Loftus Versfeld Park and Rissik on Pretoria-Pienaarspoort were exact station-pin vertices with a 937 m straight chord between them. `stripStationPins` used to keep those pins because the neighbour-to-neighbour bridge is over 600 m (the De Wildt chord-carrier rule). The new hook rule drops a pin when one side is already on rail within 150 m, so the line no longer kicks into the marker. Short leftover chords can be draped onto OSM Metro rails with `npm run tracks:fill-chords` (api.openstreetmap.org, Gautrain ways ignored). KZN is still held.

Schedule Data QA treats leftover `STATION` cells such as `12` and `7.20` as `GHOST_STATION`, not missing coordinates.

Workflow: `npm run tracks:audit` (read-only), `npm run tracks:repair` (smooth + fill, never KZN). No new What’s New card.

## V9_09.16.5 — Feedback Hub uses the Community box (16 Sep 2026)

The blank slab under the Hub composer was never a viewport measurement. `appearance.css` keeps non-fullscreen cards clear of the bottom nav with `padding-bottom: 4.5rem` plus `> div { max-height: calc(var(--nt-app-h) - 5.5rem) !important }`. That was harmless while Hub was a centred sheet. Full view in 16.2 left the cap in place, so the card stopped 88px short of the sheet. Opening the keyboard hides the URL bar, which grows `--nt-app-h` until the cap clears the sheet, so the slab closed on a keyboard cycle and looked like stale geometry. 16.3 and 16.4 chased that false trail. `#messages-thread-modal` is now excluded from both selectors.

Hub also stops measuring anything. `#messages-thread-modal` is `position: absolute; inset: 0` over `#nt-shell`, the same box the Community tab fills, and `HubModals` sits beside `#main-content` inside that shell so the box is exact. The composer keeps the Community dock (`position: fixed; bottom: var(--nt-kb-h)`), and `ntFitAppViewport` holds the shell at `lastShellH` while Hub has the IME open, the same branch Community uses. The chrome strip above the shell stays covered by `html.nt-full-overlay::before`. No new What's New card.

## V9_09.16.4 — Feedback Hub fills the frame on first open (16 Sep 2026)

16.3 sized Hub by copying `--nt-shell-h` into inline `height`. Chrome’s first `visualViewport` is shorter than the painted frame, so the composer sat above a blank strip. Tapping the field and closing the keyboard remeasured and hid the strip.

Hub now pins `top: var(--nt-shell-top); bottom: 0` with `height: auto`. Inline top/height are cleared. The composer still docks to `--nt-kb-h` like Community. No new What’s New card.

## V9_09.16.3 — Updates copy, Build notes scroll, Hub flush (16 Sep 2026)

Check for Updates drops “so you leave any stuck copy behind”. Confirm body: downloads the latest app onto this phone, then restarts Next Train. Small line: pinned route stays, look goes back to Classic light.

Admin Build notes (`#admin-changelog-modal`) cap at 85dvh. Notes scroll inside the card (`overflow-y: auto`, `overscroll-behavior: contain`). Backdrop touch/wheel is swallowed unless the pan is on `#admin-changelog-notes`, so Feedback Hub behind the overlay does not move.

Feedback Hub 16.2 stretched `#nt-shell` to `--nt-app-h` and/or painted html/body white, which left a blank slab under the composer. Hub now matches the visual hole (`--nt-shell-top` / `--nt-shell-h`). `nt-full-overlay` only paints a `::before` strip over the URL-bar gap.

The Hub composer docks the same way as Community: `position: fixed; bottom: var(--nt-kb-h)`. Shrinking the overlay to `visualViewport` left the field behind the keyboard on iOS (`position: fixed` stays on the layout viewport). Inner card `transform` is none so the dock is viewport-relative.

What’s New: Check for Updates downloads then restarts; pinned route stays, look goes back to Classic light. Feedback Hub sits flush at the bottom. Typing a message stays above the keyboard.

## V9_09.16.2 — Feedback Hub full screen, holiday edit, Nolungile spur (16 Sep 2026)

Feedback Hub covers the blue chrome (full overlay, `nt-full-overlay` zeros `--nt-shell-top`). Keyboard still sizes the overlay from the bottom. Dev Mode drops its `p-4` inset.

Approved holiday notices can change `dayType` (Save) or move back to Pending.

Feedback version chips open that version’s `ADMIN_CHANGELOG` notes (inline click + capture + deferred `skipHash` modal). Check for Updates shows `cache-clear-modal` again before download/restart.

`ct-nolu` paints a Kapteinsklip spur (Philippi → Lentegeur → Mitchell’s Plain → Kapteinsklip) beside the main Philippi → Stock Road line. Alerts Reply is the same filled primary CTA as footer Close.

What’s New: Cape Town to Nolungile also follows the line through Lentegeur and Mitchell's Plain, ending at Kapteinsklip.

## V9_09.16.1 — iOS input zoom floor (16 Sep 2026)

Safari zooms the document when a focused `input`, `textarea`, or `select` computes under 16px. Most commuter fields were `text-sm` (14px), `text-xs` (12px), or `text-[13px]`. Home/Planner `text-lg` is 18px at a 16px rem and can drop under 16px on the phone rem clamp. Typed controls now floor at `max(16px, 1em)`; `text-lg` stays `max(16px, 1.125rem)` and `text-base` stays `max(16px, 1rem)`. Padding, height, and `maximum-scale=5` are unchanged. Do not lock zoom with `user-scalable=no` or `PLANNER_VIEWPORT_NO_ZOOM`.

What’s New: typing in a box stays full size on iPhone. The page does not zoom in.

## V9_09.15.9 — Forks, stale bakes, and a station that was never on the line (15 Sep 2026)

Mutual was showing Cape Town ↔ Retreat because the map put it there. No Cape Flats train calls at Mutual — the sheet serves Koeberg Rd and Maitland — but `ensureMaitlandMutualAdjacency` splices Mutual in so the drawn line passes it, and the injected stop then registered as a served stop and claimed the route. It is now geometry-only.

Philippi is a fork, and is treated like Duff's Road. One Nolungile working out of ten (train 9408) detours Stock Road → Kapteinsklip → Mitchell's Plain → Lentegeur and rejoins at Philippi, which dragged the whole Cape Town ↔ Nolungile corridor out to Kapteinsklip. A stop carried by a single train, on a sheet that runs four or more, is a branch or extension working rather than part of the line's shape: it keeps its marker and its own route, it just no longer bends this one. Only `ct-nolu` and `pta-kempton` change; KZN and EC are untouched, and every terminus is preserved.

The Nolungile trip was drawn down the wrong side of the city. `ct_to_nolu_weekday` now runs `CAPE TOWN > ESPLANADE > YSTERPLAAT > MUTUAL > …`, but the August bake still runs via Woodstock and Salt River, and `sliceBakedHop` sliced it anyway. A hop is now only sliced from a bake that carries both of its stations; anything else falls through to the merged rail graph, which already has the Esplanade alignment from `ct-bellv`. The trip passes 33 m from Esplanade and 0 m from Ysterplaat.

Still outstanding: a few hops have no OSM rail in the 29 Aug bake and are therefore drawn straight — `pta-pien` runs a 937 m straight line from Loftus Versfeld Park to Rissik, and Nyanga → Philippi is a 3.2 km chord. Those are a data gap, not a rendering bug, and need a re-bake. Every Overpass mirror currently returns 504 on region-sized queries, while `api.openstreetmap.org/api/0.6/map` answers a small box in about three seconds, so the fetcher in `build-rail-tracks.mjs` should move onto tiled OSM API calls.

no release notes.

## V9_09.15.8 — Map lines follow the rail, and only their own corridor (15 Sep 2026)

A timetable sheet carries the whole line's station skeleton but only one corridor's train columns. The Western Cape Northern Line sheets list the Wellington, Stellenbosch/Strand and Eerste River branches in one STATION column, and `map-app.js` painted straight through the rows that carry no times. Cape Town ↔ Wellington therefore ran STIKLAND → DU TOIT → Stellenbosch → Strand → Kuils River → BELLVILLE, 194 km of loop, with Bellville joined to Kuils River instead of Stikland. The route assembly already flagged those rows `inactive`; geometry now uses only the stops the corridor's trains actually serve, which is exactly the rule the bake has always used (`hasTimes`). Cape Town ↔ Wellington is 73.4 km, matching the real line. `ct-kraai`, `ct-eerst`, `ct-strnd` and `eerst-dtoit` collapse the same way.

`build-rail-tracks.mjs` used to push the raw station coordinate on both ends of every hop to "bridge the snap gap". Metrorail station coordinates sit beside the track, so every stop left a spike: along the rail, sideways to the platform pin, back again. Rissik (908 m), Mzimhlope (1122 m), Mayfair (554 m), Kliptown (413 m) and Saulsville (830 m) were that artefact. The generator no longer injects those vertices, and `npm run tracks:smooth` applies the same correction plus an out-and-back despike to bakes made by the old generator, so the existing OSM snapshot is kept rather than re-downloaded. GP, WC and EC are spike-free; a terminus pin is preserved because it is the only thing holding the line out to the end of the corridor (De Wildt sits 2.9 km past the last OSM rail).

The network map now prefers the baked corridor whenever it covers the served stops, instead of re-deriving it hop by hop through a graph merged from every route, which re-entered yard throats the bake had already routed around. Planner results and live tracking stop drawing a stub from an off-track station onto the rail.

KZN is held as the reference shape. `rail-tracks-KZN.geojson` is untouched, `GHOST_GEOMETRY_REGIONS` keeps it painting ghost rows, `smooth-baked-tracks.mjs` refuses to rewrite it, and `verify-map-lines` asserts the Berea Road fork at Duff's Road keeps its 3.3 km kwaMashu branch.

That fork also broke trip planning. A baked corridor is a single LineString and cannot branch, so `kzn-bridgecity` runs Duff's Road → Tembalihle → kwaMashu and then doubles back to reach Bridge City. Slicing a hop from Duff's Road to Bridge City walked the whole kwaMashu branch, so Durban → Bridge City drew itself out to kwaMashu and back: 27.1 km, passing 0 m from kwaMashu. `sliceBakedHop` now drops any part of a hop that leaves the corridor and returns to where it left, which a hop between two consecutive stops never needs to do. Durban → Bridge City is 18.0 km and stays 2.7 km clear of kwaMashu; Durban → kwaMashu still reaches kwaMashu and stays 1.8 km clear of Bridge City. Every KZN station is still reached, within 25 m. `verify-map-lines` builds both trips through the real planner code rather than asserting on source text.

no release notes.

## V9_09.15.7 — Feedback posters, map fullscreen, per-account points (15 Sep 2026)

Feedback version chips open Build notes with skipHash and z-260 so `#admin-build` does not fight `#dev-feedback-panel`. Chip text such as `V9_09.11.2 · jhb-soweto` normalizes to the version key. Admin and commuter inbox bubbles hoist unique image srcs and paint Alerts-style spinner posters, so one send cannot show twice. Alerts poll no longer rewrites a feed whose signature is unchanged, and already-decoded posters skip the blob URL swap.

Map tab fullscreen toggles exit; the control becomes minimize. Rider points are `users/{uid}/marks` plus `ntRiderMarksV1:{uid}` (no copy from the previous sign-in). Community hides the avatar and name on consecutive messages from the same person. Account display name defaults to first name plus surname initials (Enock LK) and can be edited.

no release notes.

## V9_09.15.5 — Route SEO first/last, nearby copy, Build notes chip (15 Sep 2026)

Durban Yard is no longer labelled Durban on `/routes/` grids. First/last on corridor landings use destination-row arrivals so mid-line joiners count. Route pages get verified nearby/POI commentary. Admin Feedback version meta opens Build notes. `ADMIN_CHANGELOG` is required on every version bump.

no release notes.

## V9_09.15.4 — Restore legacy ad lifecycle with full-width paint (15 Sep 2026)

Restore the pre-ad-change injection and shell handling while keeping vendor units outside the `max-w-md` phone frame. A wrapper stays collapsed until its iframe finishes loading, then a delayed payload revives it. Nested wrapper and iframe candidates count as one unit, preventing premature blank fixed overlays and duplicate layout classification. The vendor IIFE, loader URL, and four-slot schedule are unchanged.

no release notes.

## V9_09.15.2 — Schedule dump and grid order from live RTDB (15 Sep 2026)

Refresh `public/data/full-database.json` from live `schedules/{gauteng,westerncape,kzn,easterncape}.json` (KZN lastUpdated 15 Sep 2026). Include Apps Script `_columnOrder` companions so the GitHub fallback matches the board. Merge those orders into `MANUAL_GRID_ORDER`. WC `public_holidays` is in the nested Western Cape node. This repo is still the dump source of truth, not the old OneDrive SPA tree.

no release notes.

## V9_09.15.1 — CleverAds stay viewport-fixed (15 Sep 2026)

Clever’s loader URL and IIFE are unchanged from the original tag. V9_08.29.1 reparented filled units into `#nt-ad-scroll-host` inside the `max-w-md` phone frame and forced `position: static; width: 100%`. That is why desktop stickies shrank to the app column and the creative painted as a blank white strip with only the vendor close X. Stickies stay document-level (full viewport, same as Ster-Kinekor). `--nt-ad-shift` still eases the board for sticky-top only; bottom overlays do not open a top gap. `#nt-ad-scroll-host` stays empty.

no release notes.

## V9_09.14.8 — GPS ping clock, alerts route scope, planner To scroll, fare km (14 Sep 2026)

Tracking card GPS is the age of the last successful GPS ping and always includes seconds (`5 sec`, `1m 5 sec`). Last seen is `Last seen Pretoria - 15:20:23` using the 24h clock of that ping (`fixAt`), not “now”. The train tooltip GPS age ticks the same way. Firebase ride pings now store `fixAt` so the clock survives a broadcast.

An active share keeps GPS live: high-accuracy watch (map-only stays fused), screen wake lock, no pause just because the tab is hidden, and a restart if the OS goes quiet. Repeated stationary GPS callbacks still count as a successful ping so the age does not freeze at Pretoria. Stationary Firebase heartbeats are every 10 seconds.

Switching routes while Alerts is open immediately drops the previous route’s notices (union stays global + region + current route) and refetches without waiting on the inbox call.

Select To Station no longer pins `#app-scroll`, so the blue header is not locked on screen.

Fare votes write both along-rail `smoothKm` and crow-flies `abKm` (also mirrored on `km` / `crowKm`). The Fares telemetry list and CSV show both.

no release notes.

## V9_09.14.7 — Fare votes and DAU export title (14 Sep 2026)

Trip fare sheet (flag-gated) can record a yes/no plus a whole-rand correction to `sys_logs/fare_votes` immediately, with a one-vote offline queue. Planner telemetry adds a Fares tab (list + CSV). DAU / Live Telemetry PNGs put the chart title on the grouped canvas above the white card and clip the frame to content.

no release notes.

## V9_09.14.6 — iOS-style telemetry snapshot and DAU export (14 Sep 2026)

Live Telemetry Snapshot and Daily Active Users PNG exports sit on a grouped gray canvas with a white rounded card, quieter metric tiles, and a hairline footer instead of the verified-by pill. The line chart uses lighter gridlines and a framed well so the image is not a sea of white.

no release notes.

## V9_09.14.5 — Ask before ending a share at the last station or off the corridor (14 Sep 2026)

Sharing as a train sitting at the terminus (Pretoria for inbound 1158) no longer ends on the first GPS tick. After the rider has travelled the corridor, the last station asks whether the train has arrived. Off-track and opposite-direction movement ask whether they are still on the train, then stop only if they confirm.

The live pill wake is a V at the bow. Ripples open behind the tip and travel aft, like a ship wake, instead of chevrons drifting forward.

Community Monitor Delete now removes the published post (and its activity index) with a fresh ID token, instead of a root PATCH that Firebase rules reject.

no release notes.

## V9_09.14.4 — Community posts without Firebase Admin secret (14 Sep 2026)

The community worker was returning Firebase Admin env incomplete on every post and composer reply because `FIREBASE_PRIVATE_KEY` is a Wrangler secret and was not on the deployed worker. Posts now write with the signed-in Firebase ID token when Admin env is missing. The app also falls back to a direct `route_community` write instead of showing that raw error.

no release notes.

## V9_09.14.3 — Reuse the map GPS pin for train attach (14 Sep 2026)

The Map tab already holds a fused `watchPosition` fix (the blue dot and “You’re here · ±99 m”). Nearby trains, I’m on it sampling, and a locate `getCurrentPosition` used to start a second high-accuracy GPS session. On Android that second request often times out while the watch is still painting a good pin, which showed “Couldn’t get your location.”

Those paths now reuse a fused sample up to 30 seconds old, wait on the existing watch, and only toast if there is no pin. Onboard vetting collects samples from the same watch instead of opening another `watchPosition`.

no release notes.

## V9_09.14.2 — Scheduled alert cron and Refresh fallback (14 Sep 2026)

The community worker now publishes due `notices_scheduled` jobs on every cron tick and waits for that run to finish. github.io and pages.dev origins are allowed to call the worker. Scheduled Refresh also posts due jobs directly when the worker path is skipped, so a Monday 00:00 weekly no longer sits in the queue as PUBLISH SKIPPED.

no release notes.

## V9_09.14.1 — Experimental feature accordions and trip fare sheet (14 Sep 2026)

System Controls Experimental features lists Map, Community, I'm on it / live share, Delay reports, Community realtime, Push notifications, and Trip price. Each type is an accordion that reveals the routes an operator can allow. Save writes those keys into `config/features` and keeps any other existing flags.

Trip price now follows that route allow-list (device grants and admin still unlock it). The planner fare sheet says the algorithm is still being developed and tested. Displayed fares use the same whole-rand floor as the Next Train fare button (R7.50 becomes R7). Trip fare has a money icon on the left. Adult is a button that opens the passenger profile picker.

Also ships the smooth live-tracking work from V9_09.13.7.

no release notes.

## V9_09.13.7 — Smooth live train tracking (13 Sep 2026)

An active share now consumes each accepted fused-location fix locally and coalesces ordered Firebase updates to 5-10 seconds while moving or a 25-second stationary heartbeat. Accuracy-aware motion filtering suppresses low-speed GPS drift, rejects implausible jumps, and derives heading only from meaningful displacement.

The owner's rail-projected pill and tracking card update before the network round trip. Remote Leaflet markers are retained and interpolate bounded corrections instead of being destroyed and recreated. The pill carries an aft wake for direction, pauses that wake when tracking pauses, and keeps its number within -90 to 90 degrees, including westbound horizontal tracks.

Direction mismatch warnings require sustained, reliable moving samples. Configured and multi-route interchange stations suspend that evidence and reverse-progress enforcement nearby, including Koedoespoort. The map tracking card and open timetable tracker refresh while visible.

no release notes.

## V9_09.13.6 — Rail oval yaw and fused map GPS (13 Sep 2026)

Live-share train ovals were rotating by geographic bearing while the glyph is drawn east-west, so the long axis sat across the rail (upright on east-west curves). Yaw is now bearing minus 90. Snap and path projection pass a local track tangent (`trackBearing`) and align it to scheduled travel.

The map blue-dot used Leaflet `locate({ watch: true, enableHighAccuracy: true })`, which on phones often jumped every ~20s. The Map tab (and an active share) now hold a single fused `watchPosition` (`enableHighAccuracy: false`). Locate recenters the last fix and may request one short high-accuracy sample. The watch pauses when the document is hidden or no map/share holder remains.

no release notes.

## V9_09.13.5 — Admin Community Monitor, composer, scheduled and archive (13 Sep 2026)

Operator-only: Community Monitor Delete, live-share Stop share, alert composer size 4 / wrap, shared source copy, scheduled list without worker, archive load-first, planner straight-line km, Community error above the input, admin post cooldown skip.

no release notes.

## V9_09.13.4 — Unbold Commuter Notice train numbers (13 Sep 2026)

Export grid train IDs stay 18px at regular weight so adjacent 4-digit numbers no longer mash. Station and STN headers stay heavy.

no release notes.

## V9_09.13.3 — Account full screen, legal return, track-only train share (13 Sep 2026)

Account is a full-screen page. Signed-out Account no longer shows device points. Privacy, terms, and account-delete use the Account grey/white layout and `?from=account` returns to `/#account`. When Account is visible, Passenger Type and Theme & Preferences move there; guests without Account keep them in Options. Train ovals keep the number along the long axis. Regular train shares pause grey off-track, drop after 3 minutes or 400 m, and thank the rider.

no release notes.

## V9_09.13.2 — Public privacy and account-delete pages (13 Sep 2026)

Real HTML pages at `/privacy.html`, `/terms.html`, and `/account-delete.html` so Facebook and Google can fetch the policy without JavaScript. `#privacy` no longer gets replaced with `#home` on boot. Signed-in commuters keep Account in Options when extra features are off. Operator emails still cannot self-delete in the app; they see a note plus the public deletion page.

no release notes.

## V9_09.13.1 — Community route picker stacking, Reset and Recover fallback (13 Sep 2026)

Community route list sat in a `z-[1]` header next to a `z-[1]` feed, so the empty-state copy painted through the menu and ate the taps. Chrome is now `z-20` (pinned in CSS). Reset and Recover (`help.html`) stays free of hashed `/_astro/` CSS, hides the honeypot with `hidden`, and keeps Facebook/email in a `<noscript>` block. Facebook login setup for operators is in `docs/facebook-login-setup.md`. The in-app Facebook button stays off until Meta + Firebase are live.

no release notes.

## V9_09.12.14 — Hashed asset retention and unstyled-shell fallback (12 Sep 2026)

Production deploy retains 8 previous `/_astro/` generations and 30 stylesheet generations instead of 1 (`retain-previous-astro.mjs --keep / --keep-css`, manifest now records generations and still reads the legacy flat `files` shape). `rsync --delete` had been sweeping hashed CSS/JS that cached HTML, edge objects, open tabs, Googlebot and Clarity replay were still requesting, so those readers 404ed the bundle and painted the raw markup. Clarity re-fetches stylesheets by URL at playback time, which is why CSS is retained far longer than modules.

`#nt-recovery-lifeline` is now hidden by an inline rule in `ShellFallbackStyles.astro` rather than by the hashed bundle, so a missing stylesheet no longer paints “Next Train could not finish updating” above working content. `StuckUpdateGuard` marks `data-nt-style="missing"` and `data-nt-shell="broken"` separately; the inline fallback gives the document readable typography and tables, and covers the unstyled app-shell dump. The lifeline headline is a `<p>`, so indexed route pages carry one `<h1>` again. HTML paths in `public/_headers` are `no-cache`. `verify:update-fouc` covers retention ageing, manifest back-compat, guard marks, layout wiring and cascade weight.

no release notes.

## V9_09.12.13 — Slow-network Proceed, admin test share, map focus (12 Sep 2026)

Check for Updates Slow network Proceed is orange and warns that a weak connection can affect offline access. The update path installs the incoming service worker first and keeps the cached shell if that download fails. Admin “Share on the map as this train” publishes the operator GPS as that train without rail-path checks or the corridor contribution gate. The Map tab opens on the pinned corridor / selected region. Offline map (tab, sidenav sheet, and static PNG) shows a saved-copy message instead of a broken iframe.

no release notes.

## V9_09.12.12 — Admin sources, archive, audit QA (12 Sep 2026)

Alert source list hydrates from Firebase object payloads and writes an id-keyed `admin_state/alert_sources` map so both operators see the same list on any device. Feedback Archive paints headers only (document fragment) and hydrates the full WhatsApp thread on first expand. Zone Distance Audit hops are one segment per line; Zone max km sits in a closed accordion. Schedule QA skips expected empty Saturday placeholder sheets (`herc-koed`, `ec-berlin`) unless those sheets later have trains. DELTA_VARIANCE cards show a short per-train preview and open a train/delta table. Feedback version chips open Build notes (`#admin-build`) even when the chip is on a reaction host.

no release notes.

## V9_09.12.11 — Motion, toasts, version label, admin test train (12 Sep 2026)

Welcome fades out before the in-app bar appears. Overlays and the alerts lightbox scale from 95 then fade before history pops. Check for Updates asks before wiping when the 3.5s probe is not ok. Forced-update retries no longer spam the saved-times toast (60s cooldown; a timeout is not treated as offline). Toasts wrap two lines. Account Back closes Account first. Sidenav and What’s New paint APP_VERSION; the unread badge still uses the latest public card. Admin map can publish a weekday train id on ride_pings with adminOverrideRole train.

no release notes.

## V9_09.12.10 — Tighter export footer, centered note (12 Sep 2026)

Export version is absolutely positioned in the top-right so it no longer adds a third layout row or a grey void above GENERATED. Footer type sizes are unchanged. The timetable NOTE band uses table-cell vertical-align middle so html2canvas centers the copy.

no release notes.

## V9_09.12.9 — Next-day dropdown, export footer, empty board, Dev Hub tile (12 Sep 2026)

See Next Available Day syncs the results-header and search day dropdowns to the day type of the trips on screen. Export footer is two paired rows: GENERATED with NextTrain.co.za, data source PRASA / Metrorail with the unofficial line; quiet APP_VERSION sits alone above the wordmark. Generated date drops the weekday name. No-scheduled-trains cards match You're here (no card chrome, calendar SVG). Track Occupation on no-more-trains-today cards sits on the same row as See Monday Schedule. Dev Hub Grid Column Order tile title uses the same muted uppercase as the other home tiles.

no release notes.

## V9_09.12.8 — Last-safe terminus, banner Details, terminates tap (12 Sep 2026)

Two-station danger zones are inclusive of both named stations. Planner trigger is the last timed stop before the first affected station, so Pretoria→Kempton Park with Olifantsfontein–Kempton Park says TRAIN TERMINATES @ IRENE (or Pinedene), not Olifantsfontein. Tapping TRAIN TERMINATES opens the Line Severed modal; the red-rule look is unchanged. Result banners put the SVG higher and to the right; Details sits at the far bottom-right of that column, below the icon. Departed · Show Next Train uses the blue enclosed fill again.

no release notes.

## V9_09.12.7 — Trip-map zone paint, terminates line, export (12 Sep 2026)

Trip plan maps only paint LINE SEVERED / Expect Delays when getTripDisruptions hits that itinerary, and both zone ends must sit on the trip path (900 m). An empty allow-set no longer projects every global cut onto the polyline, so Pretoria–Rissik no longer inherits Olifantsfontein–Kempton Park. TRAIN TERMINATES at the first contact stop is restored (getInjectionHtml(0) was invoked twice and ate the marker). Live-share glyphs are two merged rail ovals that rotate with bearing, number stays upright. Target Route closed preview is the corridor name only. Export table borders are #e5e7eb; footer carries a quiet APP_VERSION. Departed and Show Next Train are one muted button.

no release notes.

## V9_09.12.6 — Planner dropdown lag, banner icon, departed row (12 Sep 2026)

Station From / To lists paint a first chunk instead of the whole network on tap, and opening them pins #app-scroll so Select To Station does not jump the page. Planner banner icons sit in a top-right column away from Details. Departed and Show Next Train share one row so the fare line stays put.

no release notes.

## V9_09.12.5 — Incident windows, planner banners, trip fare line (12 Sep 2026)

Transit incidents can target weekdays / Saturday / Sunday / public holiday and a from-until clock window (default all day). The timetable grid only greys trains inside that window. Cancelled stations stay off the map unless the admin toggle is on. Planner: See Next Available Day sits above All Trains Departed so the three banners stack; Details is bottom-right under the icon; notice body copy shrinks to fit; trip price reads TRIP FARE: R12.00 on one dotted line beside Total Time.

no release notes.

## V9_09.12.4 — Transit incidents, trip price beta, alert image cache (12 Sep 2026)

`getTripDisruptions()` two-station danger zones now use interval overlap instead of a single hop spanning the whole cut, so planner / board / map overlays attach again. Segment CRITICAL trips stay in planner results and show the Line Severed banner plus TRAIN TERMINATES. Grid shades CRITICAL station rows grey. Map paints WARNING and CRITICAL rail segments when stations snap onto the corridor. Trip price is admin/beta-only (`tripPrice` grant). Alert posters cache in `nt-alert-images-v1` and drop on expiry or NUKE.

no release notes.

## V9_09.10.11 — Safer live tracking and Community Monitor (10 Sep 2026)

no release notes.

## V9_09.10.10 — Feedback contrast, beta grants, presence, herc-koed (10 Sep 2026)

no release notes.

## V9_09.10.9 — Map oval, export NO SVC, share sessions (10 Sep 2026)

no release notes.

## V9_09.10.8 — Grid cancellations, export type (10 Sep 2026)

no release notes.

## V9_09.10.7 — Check for Updates restart, live oval (10 Sep 2026)

no release notes.

## V9_09.10.6 — Map glyph scale, idle share stop, timetable (10 Sep 2026)

no release notes.

## V9_09.10.5 — Expired reports, map share stop, live-share admin (10 Sep 2026)

no release notes.

## V9_09.10.4 — Reports accordion, tracking window, Account points (10 Sep 2026)

no release notes.

## V9_09.10.3 — Updates toast, Community spacing, reports list, map loader (10 Sep 2026)

no release notes.

## V9_09.10.2 — Shared wallpaper, Account sheet, map hops (10 Sep 2026)

no release notes.

## V9_09.10.1 — Alerts wallpaper, hub rows, Community header (10 Sep 2026)

no release notes.

- Alerts channel keeps a fixed colour-pack doodle behind the feed (does not scroll). Info strip is a quiet wash instead of a solid blue banner. Header Close stays; a footer Close sits under the feed.
- Shuttle onward rows are centered under At. Community keyboard leaves the Next Train header free to scroll and does not shrink the room chrome to fit it. Map rail coordinates were not changed.

## V9_09.09.3 — Live share polish, hub loading, posters, Community keyboard (9 Sep 2026)

no release notes.

- Live-share chip is admin or RTDB-pinned only. Active sharers keep Stop. Map glyphs scale with zoom. Copy distinguishes you vs others. Share lasts until Stop or terminus (rules TTL 8h). Second device on the same account is blocked.
- Feedback Hub paints local mail first and times out identity/remote fetch so Loading cannot stick. Alert posters decode, use high fetch priority, and reveal on a timeout. Hub “At …” is centered; onward rows stay left. Community + keyboard sizes the pane to the visual viewport.

## V9_09.09.2 — Account sheet, quiet SEO, alert posters, hub onward align (9 Sep 2026)

no release notes.

- Account modal is a grouped settings sheet. Facebook sign-in sits next to Google. Delete account flags `users/{uid}` and opens Feedback; Auth is not wiped. Operator emails stay blocked from that control.
- Route meta prefers “train times” plus a Saturday/Sunday sentence when the dump has a Saturday sheet. Homepage FAQ/JSON-LD and the guide mention delay notes and optional trip sharing. No What’s New card.
- Alert posters reserve a square and show a spinner until the image loads. Hold-to-react is unchanged.
- Hub onward rows are left-aligned; station name and train chip share `font-bold`.

## V9_09.09.1 — SEO landings, station aliases, Astro page analytics (9 Sep 2026)

no release notes.

- Guide route / region / corridor links open the implied SEO landing instead of closing the in-app sheet onto the pinned board.
- Pretoria-N and Pretoria Wes display as Pretoria North / Pretoria West on SEO pages (Park Station-style aliases). Planner accepts those typed names.
- Route landings keep two app CTAs (header region + hero/bottom live board) and one weekday-sheet link. Per-grid “Open live timetable” repeats are gone. Station list sits above the weekday grids.
- Content pages fire `View_astro_pages` with `route_id`, `region`, `page_type`, `slug`, `corridor`, `app_source`, and `twa_package`. Play Store TWA (`za.co.nexttrain.app` / `android-app://`) is stored as `app_client=twa`.

## V9_09.08.4 — Account points and photo opt-in (8 Sep 2026)

no release notes.

- Account sign-in explains why an account is useful, that it is free, and that it can be cancelled anytime. Privacy Policy and Terms of Use sit at the bottom.
- Points (was marks) open from the Bronze chip: levels, badges, how to earn, and this device’s contributions. Streaks count Monday to Saturday; Sunday does not break them.
- Profile photo on public commuter surfaces is off until the rider opts in. Ad slot at the top of `#app-scroll` stays non-growing so filled tabs cannot swallow it.

## V9_09.08.3 — Community keyboard leaves the header free (8 Sep 2026)

no release notes.

- Community still fills leftover height at rest so Post sits on the oval. Opening the composer does not shrink the app shell or pin Next Train in the visual hole; `#app-scroll` can carry the header away.

## V9_09.08.2 — Community fills leftover height (8 Sep 2026)

no release notes.

- Community tab grows into leftover `#app-scroll` like Feedback Hub so Post sits on the oval. The app shell follows the live visual viewport while the keyboard is open, with only an 8px pad above the IME.

## V9_09.08.1 — Incident segments, inactive stations, alert actions (8 Sep 2026)

no release notes.

- Transit Incident Manager station lists come from the corridor sheet, including inactive / ghost stops (labeled inactive). Those stops stay out of planner boarding. Shared-corridor cuts (Pretoria-Sportpark on Irene) apply to every line that uses that stretch, and the map draws the path through inactive geometry.
- Active alerts have large Edit and Delete actions. Scheduled alerts have Edit, Pause, and Delete (was Clear).
- Service alert header strip is the severity colour (blue info, amber warning, red critical) with the existing severity emoji next to the label.

## V9_09.07.3 — Admin alert schedule: later, weekly days, monthly (7 Sep 2026)

no release notes.

- New Alert timing is Now / Later / Weekly / Monthly. Weekly picks weekdays and a last date. Monthly posts from a day of the month and stays live until that month ends. Legacy hourly/daily jobs still tick.

## V9_09.07.2 — Center hub onward rows (7 Sep 2026)

no release notes.

- Onward trains stay centered and grow from the middle. Names still shorten only when the row would wrap.

## V9_09.07.1 — Onward hub rows stay on one line (7 Sep 2026)

no release notes.

- Transfer description block uses the full column (less padding, nowrap rows). Station names stay full unless that row would wrap, then the last word clips (Mamelodi Gard, Pienaarsp).

## V9_09.06.18 — Shuttle cards list onward trains at the hub (6 Sep 2026)

no release notes.

- Transfer cards name the change station from the journey hub (ROUTES transfer/relay), then list each onward train as destination, Train id, hub leave time.
- A second (terminus) option at the hub is computed only for `pta-pien`. Other shuttle corridors keep a single onward train.

## V9_09.06.17 — Restore V5 monthly ticket prices (6 Sep 2026)

no release notes.

- Monthly pass amounts are the V5 zone table again: Z1 R180, Z2 R220, Z3 R250, Z4 R280. Singles, returns, and weeklies are unchanged.
- Zone Distance Audit shows those monthlies in the legend, per-route rows, and JSON export.

## V9_09.06.16 — Admin Back restores the previous panel (6 Sep 2026)

no release notes.

- Dev Mode Back / ← restores the previous drilled panel (Roadmap original, GSM Review) instead of always jumping to the Dev grid. X still returns to the grid. Ticket view uses `#roadmap-ticket` so Close does not pop the drill stack.

## V9_09.06.15 — No Service colour, quiet boards, fare floor (6 Sep 2026)

no release notes.

- Light-mode No Service on `#current-day` uses the same `#f87171` as dark (Classic blue vs red-600 was hard to read).
- Minute tick quiet-paints the Next Train cards by identity (ignore first/last flips) and patches countdown / clock text. Empty / no-service / weekend cards stamp keys and skip fade remounts. `findNextTrains` does not rewrite the day label while quiet.
- Admin feedback bubble header is `Enock`, not `-Enock`.
- Service Alerts Manager tabs: New Alert, Active Alerts, Scheduled, Archived. Active list edits keep `postedAt` / notice `id` so the unseen badge does not reset.
- Live-board fare chip floors to the lower rand (`R7.5` → `R7`). Ticket table stays the official amounts.

## V9_09.06.11 — Planner rails + Community keyboard nav (6 Sep 2026)

no release notes.

- Trip Planner map slices the same baked corridor as the network map per hop. Off-track stations stub onto the rail. One failed hop no longer forces the whole journey to straight chords. `map-app.js` is unchanged.
- Bottom nav keeps the last full-screen layout height while the IME is open so the oval stays at the physical bottom. Community composer uses the visual-viewport gap as padding.

## V9_09.06.10 — Lenz hop, exclusion edit, Feedback Hub keyboard (6 Sep 2026)

no release notes.

- GP `jhb-midway` bake keeps the 29 Aug geometry and appends only the Midway→Lenz hop (102 points). Other GP features are unchanged.
- Schedule Exceptions: tap an active banned/special train to load its details into the editor. Delete still uses the X.
- Feedback Hub: drop `interactive-widget=overlays-content` and size the modal from the live visual viewport / `--nt-feedback-vv-height` so the composer sits above the keyboard.

## V9_09.06.9 — Live map tracks, no map share (6 Sep 2026)

no release notes.

- `public/tracks/rail-tracks-GP.geojson` and `STATION_COORDINATES` / `STATIC_ROUTE_PATHS` match live nexttrain.co.za (29 Aug bake). The extra Midway→Lenz hop is gone.
- Map tab no longer has Share my location or the contribute sheet.

## V9_09.06.8 — Phone-width shell scale (6 Sep 2026)

no release notes.

- Phones (`max-width: 639px`) set `html` rem to `clamp(13.12px, 100vw * 16 / 390, 16px)` so Tailwind rem, icons, and `3rem` grid tracks shrink together. Floor is iPhone SE (320). Do not transform `#nt-shell`.
- `#main-content` keeps `max-width: 28rem` on phones (no `max-width: none`), so tablets/desktop do not stretch past the existing card.
- Board shuttle/connect lines wrap (`break-words`) instead of `truncate`. Title report labels wrap the same way.
- Route pill / station / locate / planner matching rows use rem heights (`2.875rem` / `3.375rem`) so they follow the phone scale.

## V9_09.06.3 — Day subtitle + Feedback Hub keyboard (6 Sep 2026)

no release notes.

- `#current-day` is a subtitle again (about 55% of the Next Train title, max 22px, weight 700). Same chrome color for the whole line, including No Service. First paint is `1.05rem`, not a second `2.55rem` title.
- Feedback Hub / Send Feedback size to `--nt-vv-h` (visual viewport) with `!important`, so `--nt-app-h` cannot keep the composer behind the Android keyboard. Hub JS also sets `maxHeight` and retries on focus.

## V9_09.06.2 — Header day line, nav pin, planner toolbar (6 Sep 2026)

no release notes.

- `#current-day` starts at the same face as `Next Train` (weight, tracking, chrome foreground). `fitHeaderDayLabel()` then shrinks that day's string to the brand column so Wednesday · Weekday Schedule still fits beside the bell.
- `--nt-app-h` uses the visible frame (`min(inner, client, visualViewport)` when the keyboard is closed), never `Math.max(inner, client)`. `#nt-shell` first-paint fallback is `100svh`. `pinBottomNav()` sets `--nt-nav-lift` if the oval would paint below the visual viewport (Galaxy S9+ / short Chrome frames).
- Planner Back / weekday / Share revert to the old shared 2rem `text-xs` pills. Phone `--nt-ui-scale` no longer changes their height or type size.

## V9_09.06.1 — Stuck-update recovery (6 Sep 2026)

no release notes.

FORCE_UPDATE_REQUIRED stays false. That is not the FOUC fix. It only skips the red toast and `?v=` hard reload after a new shell is already running (a second cold boot on cheap phones). The FOUC is stale `index.html` pointing at hashed `/_astro/` CSS/JS that `rsync --delete` already removed.

- Production publish snapshots host `/_astro/` before the sweep and copies back the previous generation only (`scripts/retain-previous-astro.mjs`, `astro-retained-generation.json`). In-flight tabs can still fetch last-build hashes.
- Inline `StuckUpdateGuard` cache-busts the document when a hashed asset 404s. After two attempts, or when offline, it reveals `#nt-recovery-lifeline`.
- Lifeline is the first body node (WhatsApp +27 69 647 3764, `help.html`). Hidden only by `#nt-recovery-lifeline { display: none !important; }` in the hashed CSS bundle, so it shows on the one render where that bundle failed.
- Incoming service workers wait. After five minutes in the background they `skipWaiting` without a reload. `onNeedRefresh` no longer toasts or forces `?v=`.

## V9_08.29.2 — Rail lines follow the tracks in every region (29 Aug 2026)

Root cause of straight and truncated corridors: the bake and the map used two different station lists, and the bake wrote lines the map then had to throw away.

- `scripts/build-rail-tracks.mjs` takes station order and coordinates from the timetable dump (`public/data/full-database.json`), then applies the same Maitland/Mutual adjacency and `STATIC_ROUTE_PATHS` ordering the map applies. The baked line now covers exactly the stops the board paints.
- The bake never drops a hop. Previously a hop whose chord exceeded 2200 m was skipped, which is why `kzn-catoridge` ended 6.5 km short of Cato Ridge and `ct-malm` ended 13.5 km short of Malmesbury. Unrailed hops keep their chord, so a line stays continuous and reaches its terminus.
- Download box is derived from the region's stations plus 0.15°. The old KZN box stopped at lon 30.65, west of kwaTandaza, Georgedale and Cato Ridge, so there was no OSM rail to snap to.
- Yard and spur ways stay in the graph. Filtering them left Koedoespoort a 13-node island, forcing 1.8–5 km chords on `pta-pien` and `herc-koed`.
- Each hop snaps both ends into the same connected component. Pretoria, Rhodesfield and Elandsfontein sit metres from Gautrain track, a separate network, so the plain nearest node made those hops unroutable.
- Bake pathfinder uses a binary heap with a per-hop distance budget instead of a sorted array.
- Client: a baked line is painted when it passes within 450 m of every stop, in order (`bakedLineCoversStops`). The old vetoes threw away good geometry: one gap over 1500 m killed `pta-pien`, and a 14-point index inversion at the Clairwood junction killed `kzn-umlazi` and `kzn-crossmoor`. Result is baked or graph geometry on all 34 corridors, none on chords.
- `ct-bellv` is the Northern Line via Century City, matching `ct_to_bellv_weekday` and the network map. It was defined through Maitland and Mutual, so `applyCanonicalStationOrder` kept only Cape Town and Bellville and the line ran on a different corridor from the station dots.
- 13 `STATION_COORDINATES` entries were up to 1.8 km from the timetable value (Stikland, Schuttestraat, Effingham, Bellair, Pinedene and others); synced to the timetable.
- `verify:map-lines` now fails if a corridor is missing from a bake, if a baked line misses a stop by more than 450 m, if it does not begin and end at its termini, or if a region is straight for more than 15% of hops.

Known upstream gaps that stay straight: De Wildt to Ga-Rankuwa, Bonteheuwel to Philippi on the Cape Flats, Athlone to Lansdowne, Goodwood to Thornton, Phefeni to Phomolong, Lindela to Pilot, Kalk Bay to St James. OSM has no connected rail there.

## V9_08.29.1 — Scroll-with-board ads; map chrome; WC tracks (29 Aug 2026)

- Clever units that occupy space are reparented into `#nt-ad-scroll-host` (first child of `#app-scroll`) so the ad rolls in at the top and scrolls with the board. No reserved 108px footer gap. `--nt-ad-shift` stays 0 while the unit is in-flow.
- Standalone map chrome uses `env(safe-area-inset-top)`. In-app map sheet no longer paints a full-width safe-area slab; Close sits with `mt` inset only.
- Network Lines panel is `min(38vh, 280px)`, tighter rows, and a see-through blur so the map stays visible. The list stays open after a tap.
- Graph smoothing accepts a path only when every hop succeeds. WC tracks rebuilt; `ct-bellv` is in `rail-tracks-WC.geojson` (621 pts).

## V9_08.28.21 — Admin inbox name, collapsed cards, reply modal center (28 Aug 2026)

no release notes.

- Admin reply bubbles put the known signoff (`- Enock`) in the name row instead of the generic `Admin` label. Hyphen signoffs are parsed; italic body signoff is stripped so it is not duplicated.
- Visible Edit control on admin replies is gone. Long-press still opens the in-place editor.
- Collapsed feedback thread headers are white on the gray-50 canvas so the `usr_…` / message-count row is readable.
- Send Feedback and admin reply stay centered in `visualViewport`. Feedback Hub still docks to the keyboard (`items-end`, card `height: 100%`).
- Image-message timestamps stay inside the bubble: `.inbox-msg-text` is `flow-root` so the floated time cannot escape `overflow: visible` tails.

## V9_08.28.20 — Planner title center; visible Tips close; Feedback Hub flush to keyboard (28 Aug 2026)

- Planner info pill title is a flex-centered `h2` so Advanced Multi-Transfer Routing sits in the middle of the 46px row.
- `#close-help-btn` and fare-modal close dropped `text-gray-50` (white-on-white). Close chips are ink on `bg-gray-200` / dark `bg-gray-700`.
- Feedback Hub overlay always matches `visualViewport` (inline top/height) and the card fills it (`items-end`, no 2rem/40rem gap). Composer `#messages-thread-form` is `flex-shrink: 0` at the bottom so extra textarea rows grow upward into the thread, not behind the keyboard.

## V9_08.28.19 — Planner list at top; oval stays put; Feedback Hub docks to keyboard; admin canvas (28 Aug 2026)

- `--nt-app-h` is layout height again (`lastLayoutH`). Keyboard no longer shrinks `#nt-shell`, so the oval stays at the physical bottom and the keys overlay it.
- Planner From/To (and Travel Day) scroll the field to the top of `visualViewport` and open the list downward into the remaining space. Bottom nav is ignored while `html.nt-keyboard` is on.
- Feedback Hub / Send Feedback overlays still follow `visualViewport`, but with the keyboard open the card docks to the bottom (no 2rem gap, no centering) so the composer sits on the keys.
- Admin `#dev-modal` canvas is gray-50 (dark gray-900) for the full scroll height. Drill-down panels keep that canvas (`bg-gray-50`) instead of `bg-transparent` + `min-h-screen`, so list cards no longer sit on the black overlay.

## V9_08.28.15

no release notes.

## V9_08.28.14 — Paler Earthy/Ember; From-field align; Options scrim; tab chip; contrast (28 Aug 2026)

- Earthy / Ember **light** CTAs are pale sage / clay with ink `--nt-primary-fg` (not chocolate fills). `--nt-text-muted` and `--nt-chrome-muted` on light packs meet ~4.5:1 on canvas. Light-nav packs get `--nt-chrome-nav-active` as an ink wash so the oval tab chip is visible; Classic keeps the white-on-blue mix.
- Planner title block matches the board route pill (`mb-3`, no phantom “Schedule updated” spacer). From field uses the same wrap / `h-[54px]` / chevron `right-2` as Select Station.
- Options scrim (`#sidenav-overlay`) stays `inset: 0` so it no longer leaves a full-width undimmed strip under the pill. `#sidenav` still stops above the oval. `#nt-shell` paints `--nt-canvas`.
- `#planner-search-btn` / `#planner-locate-btn` use `--nt-primary` / `--nt-primary-fg` like the board locate and timetable CTAs.

## V9_08.28.13 — Admin inbox WhatsApp layout; alias modal; edit replies in place (28 Aug 2026)

- Commuter Feedback thread uses the same WhatsApp bubble tokens as Feedback Hub (`#d9fdd3` / dark `#005c4b`, wallpaper `#efeae2`). Options sits in the contact header row (label only). Alias is a person/pencil control that opens a real modal instead of `prompt()`.
- `#fb-body` / `#fb-list` / `.feedback-thread-chat` are a flex + `min-h-0` + inner scroll chain so the white panel no longer clips in drill-down.
- Long-press or Edit on an admin bubble PATCHes `inbox/{deviceId}/{msgKey}` (`message`/`text` + `editedAt`). Does not POST a new message or auto-archive.

## V9_08.28.12 — Remember look across purge; Check for Updates restores Classic light (28 Aug 2026)

- Mirror `theme` and `colourPack` (and `ntProdClassicPackV1`) to IndexedDB via `setResilientItem`. `restoreLookPrefs` reapplies after a localStorage wipe without re-running the one-shot Classic remap over a restored pack.
- Data & Sync **Check for Updates** (`performHardCacheClear`) still wipes SW/caches/`NextTrainDB`, then `resetLookToClassicLight`. Keeps device id, Welcome, and pinned routes.

## V9_08.28.11 — Map stations above lines; no LIVE badges; sheet Back height (28 Aug 2026)

- Station markers use Leaflet pane `nt-stations` (z 450) and `raiseStationMarkers()` after filter so polylines cannot cover dots.
- Remove `#map-reset-line-btn`. Isolate a corridor from Network Lines; restore with **Show all lines** in that list.
- In-app sheet Back is `2.25rem` (`h-9`, no `py-2.5`) to match GP / sun / Network Lines. Standalone `#map-back-wrap` uses `align-items: center`.
- Legend drops LIVE/DOWN/SOON text badges. Dot colour is the status (grey = not live; red/yellow for disruption).

## V9_08.28.10 — Park Station alias; paler Earthy/Ember light; quieter tabs (28 Aug 2026)

- Exact `PARK` (Park Station) resolves to `JOHANNESBURG` in planner input. Results still display board names. Kempton Park / Ellis Park / Loftus stay unaliased.
- Earthy and Ember **light** canvas / chrome tokens are lighter. Dark packs unchanged.
- Bottom-nav active chip is a low-contrast capsule (Samsung Health-like). Sidenav bottom-left corner is rounded so it does not square off the oval.
- Planner “Show All Stops” no longer uses negative margin against the train-name link.

## V9_08.28.9 — Pin bottom nav; no tray under the pill (28 Aug 2026)

- `--nt-app-h` follows layout height (`innerHeight` / `clientHeight`), not `visualViewport.height`. Keyboard open no longer shrinks `#nt-shell`, so the oval stays at the bottom of the screen (covered by keys) instead of riding up with a white slab on the keyboard.
- Viewport `interactive-widget=overlays-content` so Chrome does not resize the visual viewport for the IME. Planner zoom lock strings keep that token.
- Drop the invented 48px Android `--nt-sys-bottom` tray and `#nt-shell` padding-bottom. The pill’s `bottom` is `env(safe-area-inset-bottom)` only (0 on Android Chrome with 3-button nav). No white/black block between the oval and the system nav.

## V9_08.28.8 — Train-sheet fare modal; planner zoom; attachment sniffing; Crossmoor grid (28 Aug 2026)

- Full train sheet **Max. Single Fare** opens the zone ticket-price modal (`openFareModalForRoute`). The chip already called that helper; live-board UI now exports it and titles the table for the train’s corridor, not the live-board pin.
- Planner From/To (and the date sheet) lock `maximum-scale=1` on `touchstart`/`focus` and restore `maximum-scale=5` after blur so iOS does not stay zoomed. Skip `input.select()` on coarse pointers. Date field is 16px (`text-base`).
- Uploads sniff magic bytes (JPEG/PNG/GIF/WebP/PDF only), store the sniffed extension + `contentType`, and abort the send if a file is spoofed. Lightbox / rich-text `img src` / `onclick` only allow catalog posters and Firebase Storage HTTPS. Admin inbox no longer renders arbitrary attachment URLs.
- Grid extractor V3.5 writes both Config hyphen keys (`durbn-to-cross_weekday`) and ROUTES underscore keys (`durbn_to_cross_weekday`). Crossmoor weekday (9643 / 9652) and Saturday (9612–9681) columns are in `MANUAL_GRID_ORDER`. Admin route pickers share `listOperatorRoutes()` so Durban ↔ Crossmoor appears.

## V9_08.28.7 — Station corridors; Show all lines; Back is a button (28 Aug 2026)

- Station popups list every drawn corridor that includes that stop, under the name (colour swatch + route label).
- Isolating a Network Lines corridor shows a **Show all lines** chrome control (three bars, same 2.25rem square as WC / sun) and a matching first row in the legend. Either control restores every polyline/station and `fitBounds` to the full network.
- Back is a `<button>` with `data-href`, not an `<a>`. Links skip Tailwind’s button padding reset and ignore a fixed `height` when they stay `display: inline`, so Back stayed taller than the far-right squares. Height is now `2.25rem !important` with `padding-block: 0`.
- What’s New: fold unreleased `V9_08.28.6`–`V9_08.28.3` into a short `V9_08.28.2` card. Drop Alerts / Trains near me / community-chat / live-share cards from the public list. No emoji or em dashes in What’s New copy.
- `FORCE_UPDATE_REQUIRED` is true so existing shells hard-reload onto this version. What’s New `forceShow` stays false. Auto-open never runs over the welcome screen.

## V9_08.28.6 — Network Lines SVG; isolate a corridor; Avoca→Duff’s Road (28 Aug 2026)

- Network Lines is a square SVG chrome button (same height as WC / theme). The list still opens from that control. Tap a corridor to hide every other polyline and station; tap it again to show the full network.
- Back sits in the same top flex row as WC / theme / Network Lines (`--map-chrome-h: 2.25rem`, no extra vertical padding) so it cannot outgrow those buttons.
- KZN Bridge City paint order: Durban … Avoca → Duff’s Road. Temple / Kenville / Effingham are coordinate-only ghosts (no train times) and are not drawn between them. Planner OSM hops that stray >600 m from a station-to-station chord fall back to the chord.

## V9_08.28.5 — Map station-order lines; CARTO on map layout; map chrome (28 Aug 2026)

- Network map paints each route as consecutive stations in `STATIC_ROUTE_PATHS` / timetable order. OSM may only fill the hop between station *i* and *i+1*; a hop that skips another stop or detours too far falls back to the station chord. Baked GeoJSON is used only if stations appear along it in that order.
- Map page uses `ContentLayout`, which did not inline `PUBLIC_CARTO_API_KEY`. Voyager therefore watermarked even when GitHub Actions had the secret. The helper now lives on ContentLayout as well as the app Layout.
- GitHub Actions repository secrets do **not** reach Cloudflare Pages Git previews (`*.next-train-lab.pages.dev`). Add the same `PUBLIC_CARTO_API_KEY` under Cloudflare → Workers & Pages → `next-train-lab` → Settings → Environment variables for **Production and Preview**, then retry the deployment. Do not put it only in a GitHub Environment (the empty “Environment secrets” page). Actions secrets are the right place for Actions-built deploys.
- Map chrome: Back is the same `map-chrome-btn` height as WC / theme / Network Lines (`--map-chrome-h: 2.25rem`). Network Lines is a real button (no inline `onclick`); the control is visible before map data loads.

## V9_08.28.4 — Floating pill nav; timetable CTA grid (28 Aug 2026)

- Bottom nav: `position: absolute` over `#app-scroll` so the oval sits on `--nt-canvas` with no shell tray. Views pad `4.75rem` (compact on short screens). Offline dock sits above the pill.
- Timetable CTA: `grid-cols-[3rem_1fr_3rem]` — calendar left, centred label + effective date, chevron right.

## V9_08.28.3 — PWA/TWA bottom nav inset; cache-first board; lock-screen recovery (28 Aug 2026)

- Bottom nav: `#nt-shell` uses `--nt-app-h` (visual viewport) and `--nt-sys-bottom` (env inset, clip, or 48px Android standalone fallback when Chrome reports 0). Pill margin no longer double-counts `env(safe-area-inset-bottom)`. SEO → installed PWA / TWA (`android-app://`) keeps the standalone flag in sessionStorage.
- Short screens (`max-height: 740px` / `620px`): compact pill item height, icon, and label.
- Every colour pack: selected tab uses `--nt-chrome-fg` plus a `color-mix` wash (not transparent `--nt-primary` on a near-black bar).
- Planner instructions: “Germiston or Bellville” (other Koedoespoort copy unchanged).
- Boot: IndexedDB paints and `_appStabilized` immediately; same-origin `data/full-database.json` dump if IDB is empty; SW runtime cache `schedule-dump`. Force-update no longer unregisters the worker or deletes Cache Storage. No idle skipWaiting hard-reload after pocket lock.
- Recovery: auto-lifeboat counts visible time only, and only while `#loading-overlay` still covers the board. Planner / lock-screen is not “stuck”.

## V9_08.28.2 — Options scrim lock; SEO Park Station, app header, timetable hoist (28 Aug 2026)

- Options: `body.sidenav-open #app-scroll` overflow hidden; `#sidenav-overlay` `touch-action: none` so iOS does not scroll the board through the scrim. Drawer list still scrolls.
- SEO landings: `SeoPageHeader` matches in-app chrome (Next Train + day). Compact `Open Next Train · {region}` on the right. Theme toggle removed. `forceLight` unchanged.
- SEO display: `stationLabel('JOHANNESBURG')` → Johannesburg Park Station. `slugifyStation` still emits `johannesburg`. Gauteng region blurb updated. Live-board `ROUTES.destA` unchanged.
- Route landings only: weekday `<table>` grids sit above “When trains run” so crawlers see train numbers and times early.
- `robots.txt` Disallow `/index.html` (homepage duplicate).

## V9_08.28.1 — Generation 9; lab chrome on main; fold post-18.1 What’s New (28 Aug 2026)

- Major bump: production tree is the lab shell (left title, floating pill nav, no top tabs).
- What’s New: one V9 card for everything after `V8_08.18.1` (28.5–26.1). Keep `V8_08.18.1` as the previous card.
- Quiet board paint stays on the minute tick (`__ntQuietBoardPaint` + `tryPatchLiveBoardCountdown`) so Next Train clocks patch countdown text instead of remounting.

## V8_08.28.5 — Lab chrome on main; yellow maintenance bar above header (28 Aug 2026)

- Production tree is the lab app (left title, floating pill nav, no top tabs) plus V8_08.28.4.
- Maintenance strip: peach/yellow gradient with wrench SVG; insert as previous sibling of `#app-header` inside `#app-scroll` so it scrolls away with the name.
- Do not overlay `nt-maint-active` on the title. Do not use hazard-stripe `repeating-linear-gradient`.

## V8_08.28.4 — Feedback contact, Select Route Close, Mutual–Maitland, Map tab pane (28 Aug 2026)

- Feedback Hub: `paintThreadContactRow()` always shows `#messages-thread-contact-row` and the privacy lock. Signed-in email still prefills; the row is no longer `hidden`.
- Select Route: `#route-modal-close-btn` is hidden when `$currentRouteId` is null. `closeSmoothModal('route-modal')` re-pushes `#route` so Back cannot land on the empty “Select a route” board.
- Leaflet: WC static paths put **MAITLAND** next to **MUTUAL** on Central / Cape Flats / Bellville–Mutual. Dynamic extracts splice the pair; a fallback `wc-maitland-mutual` edge is drawn if still missing.
- Map tab: iframe no longer treats parent `__ntCloseInAppSheet` as the sidenav sheet (that opened `#nt-inapp-sheet` full-screen). Tab stays in the app chrome. Full screen control sits under the theme toggle (`html.nt-map-tab #map-fullscreen-btn`) and calls `__ntOpenNetworkMapSheet`.

## V8_08.28.3 — Upcoming title, map iframe, region pin, recents caps, compressed What’s New (28 Aug 2026)

- Upcoming trains modal: route line (`Devenish Street → Pienaarspoort`) is nowrap and shrink-to-fit; day suffix (`Tomorrow`) is a second row.
- Map tab iframe loads `/map.html?embed=1` (not extensionless `/map`). Workbox `navigateFallback` denylists `/map` so the SPA shell cannot nest a second header + bottom bar. Layout bounces a nested SPA iframe to `map.html`.
- First route pick in a region with no `defaultRoute_${region}` pins that corridor. Region swap still restores a pin without reopening Select Route.
- Planner recents: unique from→to pair, saved as soon as a plan is viewed, newest first. Labels stay board caps (`JOHANNESBURG`); `Johannesburg Park` / Bosman remain resolve aliases only.
- What’s New folds 28.2–26.1 into one commuter card.

## V8_08.28.2 — Alerts dates, planner recents/aliases, swipe, sidenav, feedback (28 Aug 2026)

- Alerts: time-only stamps (`7:19 AM`) with Today / Yesterday / date chips; region/scope label is admin-only. Admins can long-press Delete for everyone (archives via `Admin.archiveActiveNotice`). Hold-to-react on catalog posters is unchanged.
- Planner: `STATION_ALIASES` (Johannesburg Park → JOHANNESBURG, Bosman → PRETORIA). Recents save canonical names as soon as a plan starts; do not wipe `plannerHistory_*` to empty on a filter miss.
- Swipe: Home → Trip Planner → Options (`openAppHub`). Skip swipe from inputs. Theme accordion always starts collapsed; subtitle follows pack + Light/Dark. Drop Earthy blurb and per-row sidenav hairlines.
- Timetable calendar SVG spans both CTA lines. Feedback Hub privacy is lock-only; send aligns with the composer; textarea grows to ~10 rows (viewport-capped). Empty-board headlines drop the duplicated time (`No service today · first tomorrow:`).
- Production-only one-shot `ntProdClassicPackV1`: non-classic packs remap to Classic. Keep `theme` and `next_train_device_id`. Lab packs are unchanged.

## V8_08.28.1 — Travel Day scroll, offline strip actions, floating pill nav (28 Aug 2026)

- Travel Day: keep `#app-scroll` `overflow-y: auto` while `dropdown-escape` is on; planner inline scrim is `pointer-events-none` so the page can scroll; header-day-list gets a max-height.
- Offline dock: 4s visible hold, then auto-hide at 7s. Compact row with Refresh (`location.reload`) and Close (X). Dismissed strip stays down until the next online → offline cycle. Copy: “Refresh when signal returns.”
- Bottom nav: inset solid pill (`border-radius: 999px`, no `backdrop-filter`). Active tab wash is a rounded rect. Still 3 commuter tabs (Map/Community admin-gated). Timetable CTA has a chevron; effective date stays on the button.

## V8_08.27.9 — Feedback Hub composer, offline dock, timetable date (27 Aug 2026)

- Options → Feedback Hub: WhatsApp-style composer (pill + paperclip inside, circular send). Contact row has Privacy Policy; same `openLegal('privacy')` as the long form.
- Offline dock (`#offline-wrapper`) sits above `#bottom-nav`, outside `#app-scroll`. Visible tab + 4s hold; stays until online. Copy: “You are offline.” Do not overwrite innerHTML with WORKING OFFLINE. Boot already-offline calls `scheduleOfflineChrome()`.
- Maintenance tape is a sibling before `#app-scroll` so it does not cover the Next Train title.
- Effective from date lives inside `#view-full-timetable-btn`. Hide `#ride-presence-row` unless nearby (admin) or sharing chip is shown. Tighter home gaps.

## V8_08.27.8 — Empty-board one-liner, modal nav clearance, map chrome (27 Aug 2026)

- Merge “No more trains today” / “First train tomorrow is at:” into one line (`No more trains today · first tomorrow 04:49`). Same phrasing on no-service and no-weekend empty states.
- “Trains near you” only after allowlisted admin auth (`isAdminAuthed` + CSS). Not in What’s New.
- Messages thread: paperclip (same Storage upload as the form) and optional email/WhatsApp contact. Keep the long form for About → In-app message.
- Map: Back / GP / theme / Network Lines share 2.25rem height and pack tokens (`--nt-surface`, `--nt-text`). Network Lines is a `map-chrome-btn`.
- About: drop sticky-bar blur + logo glow; Unofficial & Independent pill uses surface + strong text.
- Non-fullscreen modals: raise `#schedule-modal` / `#notice-modal` / `#redirect-modal` above `#bottom-nav` (z-110) and pad cards `4.5rem + safe-area` so lists are not under the bar.

## V8_08.27.7 — Timetable row, Share in Options, ship to lab (27 Aug 2026)

- Match production **View full timetable**: calendar SVG + label on one row; effective date sits under the route pill, not inside the button.
- Share App moves to Options (next to Messages & Feedback). Drop the duplicate Share / Feedback pair from the home and planner footers. Install stays a footer CTA when the browser is installable — not a Daily Maverick-style top chip (that fights CleverAds sticky-top and iOS has no `beforeinstallprompt`).
- Land lab PRs: polish (URL-only timetable/planner share, Alerts card chrome, tap NO SVC, tappable map warnings) plus this themes branch (dark surfaces, admin-only train flags, 24.01 chrome, Crossmoor).

## V8_08.27.6 — Timetable SVG, admin-only train flags, dark surfaces (27 Aug 2026)

- Restore the calendar SVG on **View full timetable** (`currentColor` / `--nt-primary-fg`). Keep the effective-date line under the title.
- Train title flags / report button only after allowlisted admin auth (`isAdminAuthed`). CSS hides `.nt-train-flag` unless `html[data-admin-authed="1"]`.
- Dark packs: canvas is near-black; cards use a lighter `--nt-surface`. Remap `dark:bg-gray-900` → canvas and `dark:bg-gray-800` → surface so they no longer collapse to the same colour.
- Alerts sheet (`#alerts-channel`) uses canvas; `.nt-alert-card` uses surface + shadow so posts separate from the sheet.

## V8_08.27.5 — Hide Welcome bar; 24.01 pin chrome (27 Aug 2026)

- Port V8_08.23.12 pin chrome: hide the bottom bar while Welcome is open (`nt-onboarding` / `syncInAppChrome`), and point Welcome copy at Options.
- Maintenance strip: switch header title and day chip to `--nt-text` so Classic light ink stays readable on the flattened surface.
- Stamp `viewedAt` when opening the messages thread (same-day 24.01 follow-up).
- Wire `PUBLIC_CARTO_API_KEY` through lab/preview/production builds (never commit the key). Set it on GitHub Actions **and** Cloudflare Pages Production + Preview, then rebuild so Voyager tiles drop the watermark.

## V8_08.27.4 — 24.01 chrome onto lab (27 Aug 2026)

- Port V8_08.24.01 header bell (larger icon, unread dot at the outer corner) and Lucide route Plan / menu Options icons.
- Map and Community bottom-nav items, plus hub Account and Notifications, stay hidden until allowlisted admin auth (`admin-chrome.js`). Commuter bar is three columns; five after sign-in.
- Lab Map tab still opens after admin auth (not the old PRASA map modal). Keep Classic blue chrome and weekday middot.

## V8_08.27.3 — Main onto lab, Classic blue chrome, Crossmoor (27 Aug 2026)

- Port production planner train sheet, Saturday notices, Recent Trips, telemetry indexes, and Crossmoor from `main` onto lab.
- Classic light: blue header + nav with white title. Classic dark: navy chrome with blue title.
- Earthy/Ember: more canvas vs card vs nav separation; lower saturation.
- OG share columns follow in-app grid order; truncated sheets say so. Admin insights stay all-time.
- Optional `PUBLIC_CARTO_API_KEY` on Voyager raster tiles (CARTO now watermarks unkeyed requests).

## V8_08.27.1 — Commuter UI polish (27 Aug 2026)

- Planner header Share and grid Share send `{ url }` only; clipboard copies the URL. Share App marketing copy is unchanged.
- Alerts channel is slightly darker so white cards read as surfaces. Card header is signature (left) + Info/Warning/Critical chip (right); posted time sits above Reply. Trailing `- SIGNATURE` spans are stripped from the body.
- `mergeUnionNotices` collapses the same notice `id` across `all` / `all_GP` / route buckets (keeps the more specific source). Optional scope label on the card. Union keys stay route ∪ region ∪ `all` — Kempton does not inherit Irene.
- In-app grid `NO SVC` is a button that opens the advisory sheet with RTDB `reason` (fallback “No service on this day”) and expiry. PNG export stays a static span. `DEFAULT_EXCLUSIONS` remains `{}`.
- Standalone map paints disruption chords as soon as station coords exist, then refines onto OSM tracks. Warning badges and dashed segments open a popup. Planner trip-map warnings call `openDisruptionModal`.
- Planner Departs-in uses `text-xs font-bold` to match Total Time; countdown wording uses `formatDuration` when the wait is an hour or more.

## V8_08.26.2 — KZN Crossmoor corridor (26 Aug 2026)

- Register `kzn-crossmoor` (Durban ↔ Crossmoor) as an active KZN Inland route with map yellow (`text-yellow-500`).
- Sheet keys match the KZN Apps Script sanitize: `durbn_to_cross_{weekday,sat}` / `cross_to_durbn_{weekday,sat}`.
- Merge Crossmoor sheets + `_meta` / `_zone` from the RTDB export into `public/data/full-database.json` (nested `kzn` and top-level).
- Map path: Durban trunk → Rossburgh → Clairwood → Montclair → Merebank → Havenside → Bayview → Westcliff → Chatsglen → Crossmoor.
- destA is `DURBAN STATION` (sheets end at DURBAN, not DURBAN YARD). Saturday columns 9612/9620/9672/9680 outbound and 9613/9621/9673/9681 inbound; weekday sheets in this dump are station rows only.

## V8_08.26.1 — Production boot/safety onto lab (26 Aug 2026)

- Admin session is an operator email only (`isAdminEmail` / Thandeka + Enock). Anonymous iPhone Firebase is ignored so telemetry does not 403-loop.
- IndexedDB cache paints before the IP region guess; region check only gates the network waterfall.
- PWA `navigateFallback` serves the precached `index.html` (no navigation StaleWhileRevalidate on an empty `pages` cache). Lab FCM SW bridge is kept.
- Incoming service-worker toast + 30s skipWaiting fallback (never hard-reload a half-downloaded build).
- Facebook / PWA `launchQueue` ingest + OG `/og/share` 302 for humans.
- Native Back pop-lock: one overlay per Back; on-screen Close does not race the next sheet.
- CleverAds: vendor snippet on `document.body` (sticky-top), occupancy + leftover-gap reclaim, ease `#main-content` (never transform `#nt-shell`). Lab bottom nav stays inside the shell.
- Saturday planner placeholders (`herc-koed`, `ec-berlin`), header No Service chip, planner train sheet, Recent Trips union, cancelled 7628 dropped from grid order, fresher schedule dump.

## V8_08.18.1 — Merge main into lab (18 Aug 2026)

- Lab now includes this week’s live-site work from `main`: Alerts channel (hold-to-react, photo posters, Close, reaction breakdown), quiet board paint, schedule dump / grid-extractor, Digital Asset Links, CWV / guide fares, and agent instructions.
- Lab-only work is kept: Map tab, Community chat, live tracker / ride pings, colour packs, brand-left header, Messages thread, and the pinned bottom nav.
- Bell chrome stays inline on the lab header (not the production hamburger layout).

## V8_08.17.1 — Hold-to-react on photo notices (17 Aug 2026)

- Holding a catalog / GitHub poster on an Alerts card opens the reaction picker (tap still zooms). Photo buttons were previously treated as non-reactable, so image-only posts could not be reacted to.

## V8_08.16.5 — Unified What’s New; grid station column; save toast (16 Aug 2026)

- In-app What’s New is one short **V8_08.16.5** card (alerts, Kempton Park, region). Older 16.x / 15.1 commuter cards were folded in.
- Timetable station column is slightly darker in the app grid and in downloaded images.
- “Saved to gallery” toast uses a check SVG and smaller text so it fits the screen.

## V8_08.16.6 — No ad gap, delayed offline chrome, corridor SVGs (16 Aug 2026)

- Ads overlay from the bottom and no longer reserve 108px under the home footer.
- WORKING OFFLINE / “You are offline” only after the app is visible and still offline for 4s (screen-lock no longer flashes it).
- Shared-corridor “To …” pills use the warning SVG on the home board and See Upcoming Trains.
- Admin alert posters are a walking-friendly dropdown of `/images/alerts/` files (manifest + fallback list).

## V8_08.16.5 — Live 0619 ban, region picker, weekday sim (16 Aug 2026)

- `DEFAULT_EXCLUSIONS` is empty. Kempton 0618/0619 no-service tags come only from Firebase `exclusions/`.
- Region swap no longer reopens Select Route when a pinned route was restored.
- Weekday/Sat/Sun time-sim ignores leftover `#sim-date` (often “today” on Sunday).

## V8_08.16.4 — Alerts Close label & photo order (16 Aug 2026)

- Alerts header Close is a short blue **Close** text button (same language as the in-app sheet Back), not a faint X.
- Empty state copy no longer mentions PRASA: “When Next Train posts a notice for your region or route, it will show up here.”
- Notice cards render title (if provided or a leading heading) → image(s) → body text.

## V8_08.16.3 — Reaction breakdown & install label (16 Aug 2026)

- Tapping the existing reaction chips on an alert opens a WhatsApp-style bottom sheet with a per-emoji count.
- Home and Trip Planner install buttons say **Install Next Train (1 MB)**.

## V8_08.16.2 — Alerts close, hold-to-react, quiet board (16 Aug 2026)

- Alerts header has Back plus a Close (X). Closing parks the home board the same way the sidenav map sheet does — no switchTab remount.
- Reaction emojis stay hidden until touch-and-hold (WhatsApp-style picker). Count chips still show after a reaction.
- Next Train minute tick patches countdown text instead of wiping and rebuilding the cards.
- Firebase rules file is a merge of live RTDB (`features`, `push_subscriptions`, `ride_pings`) plus `notices/*/reactions` (like/love/laugh/wow/sad/pray, increment-only) and public-read `notices_meta`.

## V8_08.16.1 — Alerts channel (16 Aug 2026)

- Bell opens a full-page Alerts channel (`#alerts`), not the old single-notice modal. No sixth bottom-nav tab.
- Feed is a WhatsApp-style column (newest at the bottom). Last 10 live posts load first; Show earlier reveals more.
- Reader scoping is a union: current route ∪ `all_{region}` ∪ `all`. Route posts no longer hide region/global.
- Critical posts pin at the top and can auto-open the channel once per notice id. Warning = amber bell; info = bell only.
- Admin composer attaches up to 2 posters from `public/images/alerts/` (`imageUrls`) and has a bullet-list toolbar control.
- New posts write to `notices/{target}/{id}` so a target can hold a channel, not one overwritten notice. Expired/resolved posts archive under `notices_archive/{target}/…`.
- Reactions (👍❤️🙏😂) store counts on the notice; “already tapped” stays in localStorage. Deploy updated Firebase rules for `notices/*/reactions` and `notices_meta`.

## V8_08.15.1 — Admin feedback & incidents (15 Aug 2026)

- Feedback Options button is pinned to the top-right of the open thread (label is now **Options**).
- After an admin reply, if the commuter left email or WhatsApp, a modal offers outreach links that open in a new tab. The thread still archives and the current Inbox/Archive tab is unchanged.
- Thread paperclip chip now covers commuter attachments and admin-inserted media.
- Transit Incident Manager uses the same rich-text toolbar as alerts; commuter incident modal keeps size/font/title tags.
- Schedule Data QA lives under System Health Diagnostics as an accordion (home tile removed).

## V8_08.14 — Alert formatting & preview (14 Aug 2026)

- User alert modal keeps admin size/font/title/underline tags (`<font size>`, Verdana, Times New Roman) instead of stripping them.
- Admin **Preview Alert** opens the exact commuter notice modal with **Edit | Post**.
- Long URLs wrap; emails and phone numbers autolink in alerts and admin replies.
- Offline analytics stay queued until GA4 actually loads, then flush on reconnect.
- Also on this live line: cache-first SW + online NUKE, and Clarity idle-boot / unpin persistence.

## V8_08.24 — Bans, region pick, weekday sim (16 Aug 2026)

- Live timetable bans come only from Firebase `exclusions`. The hardcoded Kempton Park 0618/0619 “Tue–Thu only” fallback is gone, so an expired admin limit no longer keeps painting NO SVC. Global State Monitor lists the same tree (plus any remaining app-default fallbacks).
- After a region change, Select Route opens only when no route is active. Picking a route no longer reopens the modal.
- Admin Time Simulation “Weekday (Mon)” no longer inherits today’s leftover date from the hidden Specific Date field, so Sunday no longer overrides the weekday timetable.

## V8_08.23 — Parked trains, nearby labels, stable chat (14 Aug 2026)

- I’m on it asks whether the train is moving. Parked: share location, poll GPS every 15s until heading-consistent movement, then attach. Closing the app aborts GPS; on resume a modal offers Continue or Close.
- Map tab Locate button removed (Trains near you + Share my location stay).
- Device id and local inbox survive updates / cache flush so commuter ↔ admin Messages stay linked.
- Trains near you: “Train 9106 → Pretoria”, plus Real-time: — or last seen Mears - 16:32 with early / on time / late.
- Options drawer no longer repeats the Account section heading above the Account row.

## V8_08.22 — Live tracker, check toasts, named admin chat (14 Aug 2026)

- Admin replies in Messages use `fromName` (Enock / Thandeka / Admin). The grey “- Name” HTML signoff is gone; commuter bubbles read the name field.
- Nearby / I’m-on-it distance gate is 2 km. Corridors without station coordinates show that live sharing is off.
- I’m on it starts GPS immediately and uses dismissable check toasts (location, distance, speed, heading). Attach only when within 2 km, moving, and heading agrees with the ghost.
- The public “N commuters last seen” chip is gone. Verified live sharing is a pulsing location button on **Next train to …**. Tap it for a station-list tracker. Multiple verified pings: rank (heading, proximity, speed, freshness) — one clock driver, count on the badge.

## V8_08.21 — Locate, reports button, original cards, Messages chat (13 Aug 2026)

- Next Train locate button is back beside the station field.
- Commuter reports is a tappable button that opens that train’s status sheet.
- Description boxes use the original Direct / Shuttle / Connect train labels again. Flags stay on the name.
- Messages & Feedback shows the full commuter ↔ admin thread in the Community chat layout.

## V8_08.20 — Pinned bottom bar, light Classic default (13 Aug 2026)

- The bottom navigation is locked to the bottom of the viewport. Header and main content scroll together above it.
- Short tabs (Planner inputs, Map) fill the space above the bar on tall phones so the bar never rides up with the card.
- Default appearance is **light mode + Classic**. The OS colour scheme is no longer used when the user has not chosen a theme. An explicit dark / pack choice is kept.

## V8_08.19 — Quieter Next Train board (13 Aug 2026)

- Next Train no longer shows locate, share location, Report status, or I’m on this train. Those live on Map (share / locate) or the train-name **flag** (status + I’m on it / waiting).
- Train labels include destination and timetable position. Reports are sightings (last seen + status). On-train share refreshes location every 45s.
- Status colours: early = yellow, on time = green, late = red, cancelled stays grey. Earthy backgrounds are brighter. Ride pings always re-fetch so other devices can see a share.

## V8_08.18 — Earthy retuned to editorial cream + sage (13 Aug 2026)

- Earthy matches the Understanding Burnout palette: eggshell `#F5F1E9`, muted sage `#6B705C`, dusty terracotta `#A58E74`, charcoal `#353535`.
- Surfaces and the browser theme colour are light cream (not tan paper / dark olive chrome). Type is soft charcoal, not near-black. Dark mode is warm grey, not cave-black.

## V8_08.17 — Options on the right, Classic look, honest sharing (13 Aug 2026)

- Hamburger is gone. **Options** is the rightmost bottom-nav item (Next Train logo), to the right of Community. The hub slides in from the **right**.
- The bottom bar stays visible except in immersive full-screen views (sidenav Network Map).
- Sharing while **far** from that train’s path, or **waiting** at the station, shows a commuter online — not linked to the train and not on the Next Train dashboard clocks.
- On-train **and moving** (within 400 m of the ghost) attaches the ping and can update estimates.
- Default colour pack is **Classic** again (one-time revert of the lab Ember seed).

## V8_08.16 — Safer messages (13 Aug 2026)

- User text (community, feedback, messages, delay notes) is checked **before send**. Non-`nexttrain.co.za` URLs and profanity (English + common ZA slang) are refused with a prompt.
- Unsure / ambiguous wording is **held** in the admin Moderation tab and is not shown publicly until Approve. Reject leaves it unpublished.
- Rate limits explain **why** you are waiting and show a live countdown until the next send.

## V8_08.15 — Trains near you, trip share, late vs skipped (13 Aug 2026)

- **Trains near you** opens as a modal (Next Train + Map) with distance and whether you can attach as a tracker.
- Choosing a train more than **400 m** from its path still shares you as a person. Copy explains others can see you, not as a train tracker.
- Planner: departure within **15 minutes** and near the from-station → share this trip (quick sign-in if needed). Far from the station → presence only.
- After attaching to a train, if you’re still at the departure station when it should have left, we ask **late / didn’t board / I’m on it**. Late becomes a dashboard report; didn’t board stops tracking. If your position matches the train ghost, we keep using it.

## V8_08.14 — Show where I am (13 Aug 2026)

- Next Train **Show where I am** is a 10-minute presence share (one GPS fix). You do not have to be on a train. **I’m on this train** still vets and attaches to a timetable column.
- Board chip lists people at stations separately from live trains. Map **Share my location** uses the same sheet. **Stop sharing** ends the ping.
- Notifications: Settings toggle plus optional ask after pin / delay confirm. Official notices and verified delays only — not presence pings.

## V8_08.13 — Live deltas, map pulse, rider marks (13 Aug 2026)

- Timetable columns are the simulated fleet: ride pings compute a delay delta and shift only stations the ghost has not reached yet.
- Next Train cards get a blue live pulse (and a corridor “Train XXXX is live” button) that opens the map Join popup.
- “I’m on this train” / Share my ride: 30s vet, closest-train confirm if we disagree, then a 10-minute public ping.
- After Locate, if you are within 50 m of the rails and a ghost is nearby, we ask if you are on that train.
- Private Bronze → Platinum marks (share / confirm / 3-day streak). No public leaderboard.

## V8_08.12 — Premium packs, live reports, map trains (13 Aug 2026)

- Earthy and Ember (and other non-classic packs) colour cards, inputs, and chrome — leftover `bg-white` stickers are gone. Service alerts stay red / amber / blue.
- Train titles show a flag; tap to report early / on time / late / cancelled-no-show and update your own report.
- Overdue-station and on-train riders can confirm a live report; people behind the train are not asked.
- Messages & Feedback opens the commuter’s inbox thread with a composer.
- Map contribute vets GPS for 30s (track, station, speed, heading), then draws joinable blue train glyphs with a sharing count.

## V8_08.11 — Lab line: board-first live + lean chat (11 Aug 2026)

- Long-lived `lab` branch + `lab.nexttrain.co.za` deploy workflow (independent of `main` / production).
- Board live alerts: pending (n/3) → verified chip with EXP time + thumbs; RTDB listeners by route.
- RTDB `config/features` corridor gates (`delayReportsUi`, `communityRealtime`, `pushNotify`, `rideCheckIn`) — pilot seed for `pta-pien`, `pta-mabopane`, `ct-bellv`.
- Lean route chat: `limitToLast(10)`, 24h TTL, listener teardown off-tab; optional Cloudflare write bouncer (`workers/nexttrain-community`).
- Station check-in / last-seen chips (`ride_pings`) — no GPS trails.
- Docs: `docs/PHASE-LIVE-STRATEGY.md`, `docs/config-features-pilot.json`, lab/community phase notes.

## V8_08.10.1 — Cape Town Public Holidays (10 Aug 2026)

- Western Cape public holidays no longer reuse Saturday timetables automatically.
- Cape Town corridors load dedicated `*_pub` holiday schedules from Firebase.
- Timetable grid and Trip Planner Travel Day expose a standalone Public Holiday option for Western Cape only.
- Other regions keep the existing Saturday / holiday behaviour.

## V8_08.08 — Map, Fares & Home Board (08 Aug 2026)

- Trip planner map: toggle station times on route labels.
- Fares: weekend and public-holiday tickets no longer show weekday off-peak discounts.
- Network map: region picker stays on-screen; side-nav map opens without a white flash.
- Region switch opens route selection (no auto-pin of a random route).
- Service alerts and public-holiday notices only auto-open on Next Train / Trip Planner after stabilize + route selected.
- Planner results chrome polish; timetable wording; holiday eve overrides week preview; Dev Mode tile tap/colour polish.

## V8_08.06 — Holiday Notice & Travel Day (06 Aug 2026)

- Holiday notice: upcoming public holidays shown once in stacked dismissible cards.
- Trip Planner Travel Day: single clean date control (no second native date field).
- Polish: smoother drawer and tab gestures.

## V8_08.05 — Planner UI & Bugfix (05 Aug 2026)

- Cleared planner and navigation bugs (guide/map sheet return, alert ranking, notice glitches).
- Redesigned the Trip Planner results UI for clearer chrome and notices.
- Stability polish around About and in-app sheets.



## V8_08.04 — Next Train: System Upgrade (04 Aug 2026)

- Massive under-the-hood upgrade for a faster, more reliable Next Train (**V8** platform line).
- Weekend clarity: no-Saturday-service notices + next weekday train on the board.
- Sunday & holidays: red “No Service” day chip; guide clarifies holiday vs Saturday schedules.
- “You’re here” location pin at terminus stops.



## V7_07.28 — Performance Polish Edition (28 Jul 2026)

- Smoother navigation under rapid taps and screen transitions.
- Stronger connectivity checks with safer offline schedule fallback.
- Cleaner route cards and trip timeline visuals.
- Leaner background data engine for battery and sync reliability.



## V7_07.11 — Performance & Precision Polish (11 Jul 2026)

- Incident warnings only when the journey actually crosses a disruption zone.
- “See Next Available Day” syncs the day dropdown correctly.
- Trip Planner result-card visual polish.



## V7_06.29 — Trip Planner Polish (29 Jun 2026)

- Tighter planner timeline and clearer severance callouts.
- Official rebrand to Next Train.



## V7_06.24 — The Corporate Glass Update (24 Jun 2026)

- Icon/timeline redesign, layover warnings, and clearer impossible-route messaging.



## V7_06.17 — The Precision Update (17 Jun 2026)

- Trip Planner surfaces overnight and extended weekend connections that were previously filtered out.
- Journey timeline colours unified; small-screen text clipping fixed.
- Impossible-trip messaging now explains incident, timetable gap, or disconnected-line causes.



## V7_05.31 — Performance Polish (31 May 2026)

- Welcome screen no longer freezes on “Loading Route”.
- Side menu and small-screen typography tightened; ads no longer leak onto the welcome surface.
- Background schedule sync hardened for patchy mobile networks.



## V7_05.16 — Western Cape Expansion (16 May 2026)

- Six new Cape Town routes for Central and Northern Line coverage.
- Dropdown menus dim the background for a clearer focus state.



## V7_05.12 — KZN & EC Launch (12 May 2026)

- Launch in KwaZulu-Natal and Eastern Cape.
- Region switching from the main menu.



## V6_05.01 — Growth Edition (1 May 2026)

- Optional non-intrusive ads to support server costs.
- Timetable scrolling and delayed/severed route legibility improvements.



## V6_04.26 — Guardian Edition (26 Apr 2026)

- Holiday-aware weekend routing in the Trip Planner.
- Clearer “Line Severed” disruption blocks.
- Time-menu and clipping polish.



## V6_00 — Western Cape Launch (Apr 2026)

- Full Western Cape offline schedules and planning.
- Consolidated side menu for settings, sync, and region.
- Hardware back closes modals instead of exiting.



## V5_0 — The Timetable Update (Mar 2026)

- Full-day timetable grids.
- WhatsApp trip sharing.
- Recent-search memory for offline use.



## V4_0 — The Trip Planner (Feb 2026)

- Origin/destination planner with transfers.
- Fare calculator with scholar, pensioner, and off-peak discounts.

