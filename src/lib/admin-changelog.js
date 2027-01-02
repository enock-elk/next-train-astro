/**
 * Operator-only build notes. Not shown in commuter What’s New.
 * Keyed by APP_VERSION (V9_MM.DD.n). Older chips fall back to CHANGELOG_DATA.
 */
import { CHANGELOG_DATA } from './config.js';

export const ADMIN_CHANGELOG = {
    'V11_01.02.2': [
        'Two matching fare corrections publish only when the price fits the ticket table and, on one line, that line\'s long-haul fare. A Mamelodi Gardens to Mears single at R25 stays for an operator, because Pretoria to Pienaarspoort is R12. The same floor and ceiling apply to return, weekly, and monthly. Those ticket types stay collect-only. The Cloud Function reads route fares once with the fare votes. Deploy the Cloud Functions. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_01.02.1': [
        'A live maintenance notice comes back after a short offline drop, a failed read, or returning to the app. The header names the timetable in use, including Festive or Temporary. A next-day trip puts Tomorrow under Departure. Schedule QA opens as a full sheet, and a route row runs that region again and opens the matching cards. Operator sign-in closes on a pull down. Two phones that send the same Single correction publish that fare, and a saved correction counts in fare accuracy. The Cloud Function reads fare votes once when a correction is written. Deploy the Cloud Functions. Accounts merge identifiers with linked devices, put the last-activity badge on the title row, and show Lift ban only when a ban is on. Default ban mode sits next to Previous bans. A deleted account record is a labelled list. A community line on an account opens that message in Community Monitor, and Monitor can open a saved deleted message. One deleted-message read when an operator taps View deleted message. No commuter read beyond the existing maintenance poll. What\'s New names the timetable on the header, Tomorrow under Departure, and the maintenance notice. forceShow stays false.',
    ],
    'V11_01.01.7': [
        'Options starts on the account row, with no blank strip above it. A first Community visit stamps each room in the region as seen now, so the old backlog does not raise a badge. Opening a room this account has never opened lands on the latest messages and clears that room. The badge then reads timestamps newer than the cursor, up to 20 rows per room, about every 5 minutes. A full window shows the count with a plus. One phone left open for an hour stays within a few hundred kilobytes even if every room fills that window. The first visit writes one seen timestamp per room in the region. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_01.01.6': [
        'Chrome account sign-in uses Google\'s own button, so the account sheet can offer another account. Account not on the list is removed. iPhone still finishes Google in this window. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_01.01.5': [
        'Closing Google settles the sign-in tap, so Continue with Google does not stay grey. Chrome can show the in-app account list, and Account not on the list opens the full Google sheet. Alias and picture sit in Community preferences. Account home keeps the email and join date, without the route line. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_01.01.4': [
        'Closing the in-app Google list, including when the wanted account is not on it, opens the full account chooser. Account shows the join date under the email and route, the route uses <->, and Alias says it is used on the Community tab. Map line names use <-> so a phone does not paint that mark as an emoji. No new database read. Map gold hash for map-app.js is updated on this branch. Fast-forward map-gold after this lands on main. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_01.01.3': [
        'Google sign-in opens the full account chooser itself when the in-app list closes or cannot run, and a blocked popup finishes in the same window. A dropped sign-in retries once. Reset this App closes the side menu, stops waiting on a hung sign-out or store wipe, and reloads at once. Points how-to lines say community room. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_01.01.2': [
        'Suggest reply reads the holiday approval, festive window, and route-sheet window once, and gives Co-Pilot the day the board is showing. A question about today or tomorrow is answered from that fact. If the fact says no service, a draft that says trains are running, or that names hours the fact does not contain, is halted. The holiday note is no longer frozen on 2026. One operator tap reads those small config rows and that one region timetable. No timer, and no commuter download. Deploy nexttrain-reply. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_01.01.1': [
        'Station reviews ask whether there are ticket sales at that station. The deletion letter says the account is closed, that some information is kept for up to 3 months, and that signing in again brings the account back. The operator record is kept for 3 months, then personal fields are removed unless a hold is set. Records already stored with a longer keep date follow the 3 month period. The restore sheet says the person has been on Next Train within the last 3 months. Opening the roadmap adds a to-do to suggest a usual trip from past plans, kept on the phone. One operator write when that board opens. No commuter read. Deploy nexttrain-community, and Deploy production. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.31.3': [
        'Sentry error subjects start with the app version. Firebase timetables in System Diagnostics reads one region file from Firebase when an operator opens a sheet, and lists weekday, Saturday, Sunday, public holiday, special, scaled, and temporary sheets with metadata, column order, and zone. Earlier copies live on operator-only schedule_history. Opening the list is a shallow read. Opening a copy downloads that one stamp. A phone does not read history. A Cloud Function copies the previous region file when schedules/{region} is written, and keeps 12 stamps. Save a copy now writes one stamp. Restore writes that stamp back over the live region file. Pretoria to Irene keeps Irene on the map when the sheet lists the terminus with no times. The baked line is unchanged. Live and lab serve rail files and admin.js only to a same-origin fetch. GitHub Pages cannot run that Worker, and the source repos stay public so Pages keeps working. Deploy firebase-database.rules.json, the Cloud Functions, nexttrain-edge, and Deploy production. Map gold hash for map-app.js is updated on this branch. Fast-forward map-gold after this lands on main. What\'s New names Irene on the Pretoria to Irene map. forceShow stays false.',
    ],
    'V11_12.31.2': [
        'Ad CSV and graph export follow the unit and bucket on screen. Rands exports rands, dollars exports dollars, and impressions exports counts. State Monitor keeps a notice title and cuts the body preview on a word. A temporary sheet window is set in Holiday Notices for one route, with a start and an end. While that window is open and the _temp tab has times, the board, planner, and timetable use that sheet. Scaled and Temporary appear in the day lists only while those windows are open. The phone still reads the small route-sheet config on open and when the app becomes visible. No short timer. An iOS Safari tab keeps a remembered location grant and does not open the system sheet again on a later visit that reports prompt. Sentry ignores an injected browser rejection and unsupported Firebase messaging. A closing IndexedDB connection falls back to the saved copy. Map lines and station dots have a wider tap area. Map cards, popups, and Back follow the colour pack. Lifted and expired bans stay in an operator-only history row, read once when the Bans tab opens. No email and no phone id. Telemetry snapshot summaries use one labeled figure each. Deploy firebase-database.rules.json for shadow_ban_history, and Deploy production. Map gold hashes for map-app.js and map.astro are updated on this branch. Fast-forward map-gold after this lands on main. What\'s New names the temporary timetable, the Scaled day, and the map tap and card change. forceShow stays false.',
    ],
    'V11_12.31.1': [
        'SEO titles and route pages now say 2027. The homepage title, the guide title, and each route title and description use that year. Award, fare, festive, and public-holiday dates stay on the year they belong to. A commuter phone does not download anything extra. Deploy production. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.27.2': [
        'SEO landings paint the header day from the same Sunday sheet the board uses. A line with Sunday times shows Sunday Schedule. A line with none stays No Service. The check reads the schedule dump already used to build those pages. A commuter phone does not download anything extra. Deploy production. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.27.1': [
        'Account letters use a white formal card and ask mail apps to leave that card light. Closing the in-app Google list offers the full account chooser on the next tap, including Use another account. A shared trip on a no-service day plans today and looks ahead. Security names the nearest station and a mobile provider when the network is one. The operator brief compares Firebase, Cloudflare, and GitHub schedule stamps when an operator opens it. SEO builds use Firebase when the Cloudflare stamp is behind. Opening the brief reads four Firebase stamps, the cached region files, and the small GitHub stamp file. A commuter phone does not. Deploy nexttrain-community, nexttrain-telemetry, nexttrain-edge, and nexttrain-cache, and Deploy production. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.12': [
        'A deleted account that signs in again now asks before it comes back. The sheet says the person has been on Next Train within the last 6 months and asks whether to reactivate the old account. Reactivate restores it. Cancel sign-in signs that session out and leaves the account closed. Account deletion and restore letters still send from accounts@, and replies still go to admin@. Those letters are no longer copied to admin@. The phone still reads that person\'s own deletion row once at sign-in. No timer, and no extra commuter read. Deploy nexttrain-community, and Deploy production for the sheet. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.11': [
        'A deleted account that signs in again sends one restore letter. Sign-in was calling restore twice, and both calls sent the letter before either write landed. The worker now claims the return before it sends. The phone also waits for the first restore call to finish. One extra conditional write on that return, and no commuter read. Deploy nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.10': [
        'Co-Pilot community and Feedback Hub drafts follow the short warm replies already posted in the rooms and the inbox. A PRASA handoff is one kind sentence, varied, and it no longer says the app cannot help. Station pages for a stop with no times say that in commuter words, use a grey No times yet mark, and the map preview pins that stop in grey. The recovery notice is marked so search snippets skip it. No extra database read. Deploy nexttrain-reply, and Deploy production for the station pages. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.9': [
        'Account deletion and restore letters still send from accounts@nexttrain.co.za, and replies still go to admin@nexttrain.co.za. Each of those letters is also copied to admin@nexttrain.co.za, so the shared mailbox keeps the outbound copy. The send uses the mail key already on the worker. No extra database read, and no commuter read. Deploy nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.8': [
        'When a deleted account signs in again and the same account is restored, the community worker emails that person once from accounts@nexttrain.co.za. Replies go to admin@nexttrain.co.za. A later sign-in does not send that letter again. The deletion and restore letters use the published Resend templates, with the Next Train mark, a left-aligned card, and the same footer. If a template send fails, the worker still sends the same letter from the app. The send uses the mail key already on the worker. No extra database read, and no commuter read. Deploy nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.7': [
        'Deletions shows accounts ever, deletes, returned, and never returned, in a two-by-two grid. Never returned means the account was deleted and has not signed in again. Each deleted account keeps the created and deleted dates, and a new line says how long that account was on Next Train, in days, weeks, months, or years. The deletion letter, privacy page, and delete-account page no longer name the keep period. The operator record is kept for 6 months, then personal fields are removed unless a hold is set. Records already stored with a longer keep date follow the 6 month period. Opening Deletions still reads the live account keys once. No timer, and no commuter read. Deploy nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.6': [
        'Accounts and bans, Deletions, shows accounts ever, deletes, and accounts that came back after a delete. Opening that tab reads the live account keys once, on top of the deletion list already loaded. No timer, and no commuter read. A later delete keeps the return count. Deploy nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.5': [
        'The day note title names the holiday schedule, such as Day of Goodwill Schedule. A line with no trains says Pretoria <-> Pienaarspoort has no service today. Status labels say No Service. The bottom-nav chip snaps to the tapped tab. An admin version modal can open earlier build notes and scroll down through them. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.4': [
        'The board effective date follows the sheet in use. A public holiday does not keep the weekday date after the holiday approval arrives. A holiday sheet with stations and no trains keeps that station list, and the date comes from the holiday sheet in the other direction when this direction has no date. A trip plan shows one day override: the named holiday wins over the scaled-down sheet. The scaled-down notice does not link to the festive page. The photo viewer skips a missing slide. One holiday-approval read at schedule load, the same small read the holiday notice already makes. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.3': [
        'Eerste River to Du Toit paints the Stellenbosch spur from Eerste River, not from Cape Town. The map line editor Delete tool shows every dot, and Delete stretch removes the points between two taps as one undo step. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.2': [
        'The selected bottom-nav chip glides to the tapped tab. Toggle thumbs squash on press and stretch while they travel. Reduced motion keeps the old snap. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.26.1': [
        'Live timetable reads no longer write the security log on every request. The cache edge counts those reads locally and writes once when one network passes 12 reads in an hour. Check Security shows firewall refusals on the Live times row. Deploy nexttrain-cache and nexttrain-telemetry. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.18': [
        'Device Back on an open System Controls or System Diagnostics section returns to that panel home. The next Back returns to the Dev Hub grid, then closes Dev Hub. The header arrow and the in-panel Back follow the same steps. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.17': [
        'Feedback keeps the signed-in operator through a token refresh, so Commuter Feedback does not ask for an operator sign-in while Dev Hub is already open. Security and Check Security sit closer to the screen edge, and the scrollbar stays outside the finding text. Device Back on an open Community Monitor route closes that route on the first press. No extra database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.16': [
        'Trip Planner no-service notices name the region, such as Metrorail GP. Check Security marks each finding New or Viewed. Acknowledge keeps that finding from opening Check Security again on this phone, until the count or last seen time changes. Cancel hides the same new findings for this session only. Read aloud on a security summary unlocks the player on the tap, then plays the clip. Viewed marks stay on this phone. One operator read of the edge summary. No database read. Commuter What\'s New lists the regional no-service notice. forceShow stays false.',
    ],
    'V11_12.25.15': [
        'Trip Planner travel day and results name the public holiday, such as Christmas Day. The no-service notice names that holiday too. If the holiday name is missing, the planner falls back to No service, or to Saturday Schedule, Public Holiday Schedule, or Weekday Schedule when that sheet is the one in place. No database read. Commuter What\'s New lists the holiday name. forceShow stays false.',
    ],
    'V11_12.25.14': [
        'What\'s New shows each date once, on the newest release of that day, at the top right. Older cards for the same day leave the date off. The public list keeps trains, holidays, fares, routes, and lasting product notes. Layout, look, About, download, and maintenance cards are off that list. No database read. No commuter What\'s New card for this ship. forceShow stays false.',
    ],
    'V11_12.25.13': [
        'Maintenance banners can carry an optional link. The Optional URL field stays in a closed accordion. A strip with a link is clickable and stays the same height. A banner with no link stays as it was. Older apps still read the notice text. A Next Train link opens that page. Any other link asks before leaving Next Train. Planner departure options sit one step above the trip card. Overall snapshot summary uses the same tiles as the rest of the image. One config/maintenance.json read on the existing five-minute poll. No extra database read. Commuter What\'s New lists the linked notice and the planner options. forceShow stays false.',
    ],
    'V11_12.25.12': [
        'Security watch lines go back to yesterday: 8 Dev Hub checks, 25 sheets in 10 minutes, 6 saves of one image, 5 refused operator checks, 3 refused map files, 13 timetable reads, and 30 firewall refusals. An operator testing the app no longer trips the lower lines from this morning. One operator read of the edge summary. No database read. Deploy nexttrain-telemetry. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.11': [
        'The live host ignored *.min.js, so production never published the image library and timetable downloads, Full Snapshot, and Overall snapshot could not start. Deploy now force-adds that file. Copy logs keeps the full scrubbed line, and Security has Copy logs for the full console log. No database read. Commuter What\'s New lists the timetable download. forceShow stays false.',
    ],
    'V11_12.25.10': [
        'Phone Back closes the Security view, and leaves Dev Hub where it was. Live Telemetry is Active Users, then Ad Revenue, then Sentry. Opening Sentry lists today\'s Sentry issues. That tap reads Sentry once. Full Snapshot keeps a status toast with a close mark, and the image includes the user graph. Overall snapshot, under Sentry, saves one image of the user numbers, the user graph, ad revenue, the ad graph, and a short summary of the numbers already on screen. No database read. The ad dates and the range menu look like buttons, and the range menu opens downward. Deploy nexttrain-telemetry. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.9': [
        'Live Telemetry is three blocks: Active Users, Sentry, then Ad Revenue. Each block shows its table, then its graph, then its controls. Full Snapshot sits under the user graph. The user tiles have the same frames as the ad tiles. The ad title keeps Last sync, and the landscape, download, and full view buttons stay on the full graph. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.8': [
        'Security rows keep the label on the left and wrap the value on the right, without splitting a word. Wi-Fi or mobile and the pinned route stay off the card, because the edge never sees either. Each finding has Summarise this finding, and Read aloud plays that summary. Community Monitor uses the same plus as the community composer, highlights the bubble, opens the profile card from a name, and keeps Look up clear of Close. Deploy nexttrain-reply. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.7': [
        'Security opens a full view. Each network lists the address, place, network operator, browser, the timetable files, and the time, and every watch that network tripped. The edge still cannot see Wi-Fi versus mobile, or the route pinned on the phone. Watch lines sit a little lower: 6 Dev Hub checks, 20 sheets in 10 minutes, 5 saves of one image, 4 refused operator checks, 2 refused map files, 11 timetable reads, and 24 firewall refusals. One operator read of the edge summary. No database read. Community Monitor highlights the selected message, names the header actions, swipes right to quote, and uses the community composer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.6': [
        'System Controls and System Diagnostics put the list and grid button on the title row, left of Close. Those panels use the same canvas as Dev Hub, and the empty band under the tiles is gone. Dev Hub home shows the operator first name from the account. Opening Dev Hub reads that account name once. Leaving a lower panel restores the Dev Hub scroll position. Closing Dev Mode pops its history entry, so the first Back on About closes About. Holding Copy logs opens the sheet after the finger lifts, so Cancel is not selected. About links the App of the Year Awards post. Commuter What\'s New lists that About link. forceShow stays false.',
    ],
    'V11_12.25.5': [
        'A holiday marked Sunday stays no service when the date falls on Saturday. The holiday notice, the day chip, Today\'s schedule, and the planner name No service, Saturday Schedule, Public Holiday Schedule, or Weekday Schedule. The Western Cape public holiday list treats a Sunday holiday as no trains, including Day of Goodwill. No extra database read. Commuter What\'s New lists the holiday schedule names. forceShow stays false.',
    ],
    'V11_12.25.4': [
        'Five taps show Checking operator sign-in, Checking authenticator, Authenticating the code, or Opening Dev Hub until the next sheet is ready. The authenticator field has a paste button. System Diagnostics and System Controls can switch between the list and a tile grid. That choice is saved on the operator profile. Opening Dev Hub reads that one preference. Changing it writes once. A commuter phone does not. The no-service note names the line and today, and does not name Sunday or Saturday. A shared notice card uses one heading, and its pictures fill the frame. No commuter What\'s New for the operator tools. forceShow stays false.',
    ],
    'V11_12.25.3': [
        'After a passed authenticator code, that device is trusted for 48 hours. Opening Dev Hub again on the same device does not ask for the code during that time. A different device still asks. Deploy nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.2': [
        'After a passed authenticator code, that device is trusted for 12 hours. Opening Dev Hub again on the same device does not ask for the code during that time. A different device still asks. Deploy nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.25.1': [
        'Accounts Filters shows a red badge for each setting that is not the default. Region share counts every account, including no region, so the bars add up to the total. An account card uses the community points chip, puts GP in bold before the route, and puts Joined and Created on their own lines. The version sits left of the sign-in mark. Check Security lists the watch, and a printed sheet name opens that file. The deletion letter says what was removed, what is kept for 36 months, and that questions go to admin@nexttrain.co.za. Opening Accounts reads the full account directory once for those totals. A commuter phone does not. Deploy nexttrain-telemetry and nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.12': [
        'See next available day is the bottom of the All trains departed notice. After the last Show Next Train, a sheet offers that same next day. No new database read. Commuter What\'s New lists both. forceShow stays false.',
    ],
    'V11_12.24.11': [
        'A passed authenticator code now finishes operator sign-in even when the Auth claim write was refused. The worker stores the 12-hour session, and the database rules accept that session or the claim. Hold Copy All on the black box to copy the last hour, 24 hours, 3 days, 7 days, or all time. A tap still copies all time. Account delete closes the live profile, clears that account\'s push registration and presence, and keeps the operator deletion record for 36 months. Opening a deleted record is logged. The hourly worker reads the deletion list once. A commuter phone does not. Deploy firebase-database.rules.json and nexttrain-community. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.10': [
        'Authenticator setup follows the usual authenticator steps. Scan the QR code, or copy the key if the code cannot be scanned. Next asks for the 6-digit code, then Verify. Backup codes show after that, with Copy. An unfinished setup keeps the same key until it is confirmed. Deploy nexttrain-community. No database read on a commuter phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.9': [
        'State Monitor keeps the red count on the card and drops the number from the title. Dev Hub tiles now read Accounts and Bans, Incident Manager, Grid Order, System Diagnostics, and Special Events. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.8': [
        'Holiday Notices can set a region period and a route period. The route period wins. The app then uses the scaled, Saturday, Sunday, public-holiday, or weekday sheet for that window. An empty sheet keeps the usual day. The phone still reads holiday approvals, config/festive, and config/route_sheets on the existing open and visibility checks. Account delete removes the live profile from the active list and keeps the deletion row. A confirmation email sends only when the mail key is set. Operators sign in with Google, then an authenticator code, before Dev Hub opens. Deploy firebase-database.rules.json, nexttrain-community, nexttrain-reply, and nexttrain-telemetry. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.7': [
        'User Accounts and Bans load when the panel opens. Busiest day uses 21 Dec, and the range note uses 21 Dec 2026. All on the accounts graph starts at 01 Nov 2026. A custom search can still start earlier. Opening Accounts reads the same directory Refresh already reads. No timer. Schedule QA menus stay under the field that opened them. Active, Scheduled, and Archived alerts show the title and can be searched by title or message from the list already loaded. Revive asks for the old posting date or a new one. The archive button says Revive. Privacy and Terms Close uses the same Close style as the other sheets. The timetable export toast cycles one, two, then three dots until the image is saved. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.6': [
        'The Community For you pill opens its sheet from the pill. The sheet keeps the header X and the bottom Close. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.5': [
        'On nexttrain.co.za, Google sign-in uses the helper on that same host. An iPhone leaves for Google and comes back, and Safari can finish the session. The operator sheet opens Dev Hub after a finished choice. Other hosts still use auth.nexttrain.co.za. Before Deploy production, add https://nexttrain.co.za/__/auth/handler to the Google web client redirect URIs, and deploy the nexttrain-auth worker. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.4': [
        'User Accounts can search a date range and see new accounts, the total, the daily average, and the busiest day, with a trend graph, Daily, Weekly, and Monthly, Landscape, and Export. Opening Accounts reads the full account directory once for that trend, on top of the existing newest 200, the key list, users, and deletions. One operator open. No timer, and no extra read on a commuter phone. A Saturday holiday marked Sunday keeps Saturday sheets, or the Western Cape public holiday sheet. A weekday marked Sunday stays no service. The Community notice pill floats at the top of the chat. Deploy firebase-database.rules.json before reply notices can be written. Commuter What\'s New lists the Saturday holiday timetable. forceShow stays false.',
    ],
    'V11_12.24.3': [
        'Community replies and reactions on your own messages stay on a For you pill and sheet until you open them. A quoted reply writes reply_inbox for the author. A signed-in phone reads reply_inbox once with the existing reaction inbox, on the same 5 minute unread pass. An empty inbox is a few bytes. Twelve of those reads in an hour stay well under a few hundred kilobytes. Reaction counts are read only when the sheet opens. No new timer and no live listener. Deploy firebase-database.rules.json before this app build so a quoted reply notice can be written. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.24.2': [
        'Trip Planner side padding drops from 1rem to 0.5rem so the results card uses more of the screen width. Top and bottom padding stay the same. Next Train, Map, and Community keep their own spacing. No database read. Commuter What\'s New lists the wider Trip Planner. forceShow stays false.',
    ],
    'V11_12.24.1': [
        'On iPhone and iPad, startup locate runs again when this phone already allowed location. Safari still reports prompt at the start of a visit, so the remembered grant is what lets entry locate reuse that permission. An iPhone that has never allowed location does not get a startup sheet from the installed-app path. Android and desktop keep the earlier granted-or-remembered locate. No database read. Commuter What\'s New lists nearest-station locate on iPhone. forceShow stays false.',
    ],
    'V11_12.23.2': [
        'On iPhone and iPad, startup locate and the map watch call GPS only when the Permissions API says location is granted. Safari reports prompt at the start of a visit even when the last grant is still valid, and the startup call was reopening the system sheet every session. A tap still calls GPS and reuses a grant that is still valid. Android and desktop keep the earlier granted-or-remembered locate. No database read. Commuter What\'s New lists the iPhone location visit. forceShow stays false.',
    ],
    'V11_12.23.1': [
        'A signed-in Community post uses the saved sign-in token first, and asks for a fresh token only if that send is refused. A missing token or a refused post is written to the About black box as NT Community, with the HTTP status and a plain reason. No token, host, or database path. A signed-in account with no token is told to try again, not to sign in again. Community does not open a guest session while a signed-in account is still restoring. Fare cards, the timetable download, and scaled festive sheets from V11_12.22.4 ship in this build. The phone still reads config/festive once when the app opens, and again at most every 3 minutes while it is visible. No short timer. Deploy firebase-database.rules.json and publish the preview worker. Commuter What\'s New lists the timetable download. forceShow stays false.',
    ],
    'V11_12.22.4': [
        'Fare correction cards put Reclassify across the full card, with Save on the right. The timetable download loads the image library from this site and stops after 20 seconds if that load hangs. The downloaded sheet keeps its usual layout even when a stylesheet does not arrive. A phone reads route keys ending in scaled from the same regional timetable file. Those sheets paint only while the region scaled window is open, and only when that tab has times. Dev Hub Festive notice requires both a start and an end before the window can be saved. The phone still reads config/festive once when the app opens, and again at most every 3 minutes while it is visible. No short timer. A share preview reads that same festive row, cached for 5 minutes, only when a crawler asks. Deploy firebase-database.rules.json and publish the preview worker. Commuter What\'s New lists the timetable download. forceShow stays false.',
    ],
    'V11_12.22.3': [
        'Alerts: pin, delete, and listen sit on the selection header, the same way Community already does. The reaction tray no longer carries Pin or Delete. Listen reads the caption for an operator only. A notice with three pictures puts the third picture across the bottom, like WhatsApp. A share of /og/a/ with two or more pictures previews the album, up to four tiles, with +N when more are hidden. A numbered photo link still previews that one picture. The phone does not read the database again for this. The preview worker fetches the notice once, then up to four pictures, only when a crawler asks for the collage. Publish the preview worker. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.22.2': [
        'Dev Hub Holiday Notices has a Festive notice control. Each region can be Off, Not confirmed, or, for Western Cape, Cape Town sheet. Gauteng, KZN, and Eastern Cape start Off, because those festive times are on the usual weekday and Saturday sheets. Western Cape starts on the Cape Town sheet notice. A phone reads config/festive once when the app opens, and again at most every 3 minutes while it is visible. No short timer. Deploy firebase-database.rules.json so the new row can be read and saved. Commuter What\'s New says the unconfirmed festive banner is gone. forceShow stays false.',
    ],
    'V11_12.22.1': [
        'A line with Sunday times uses that sheet on the board, in the timetable day list, and in Trip Planner. Western Cape already has Sunday times for Cape Town to Strand, Cape Town to Kraaifontein, and Cape Town to Eerste River, effective 14 December 2026. Any other line is included the same way once its Sunday tab has times. A weekday that is marked no service stays no service. The Sunday columns are already in the regional schedule file, so this is not a new download and not a new timer. Commuter What\'s New lists the Sunday sheet. forceShow stays false.',
    ],
    'V11_12.21.4': [
        'After a password account opens the email link, coming back to the app reloads that account and closes the verify card. The check still runs if the phone reports the page as hidden when it comes forward. The Email verified toast waits until the app is on screen. One account reload when a password account still needs verification, and again when the app comes forward. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.21.3': [
        'A new account is listed even when this phone already recorded a guest open. The account list still reads the same directory. Missing directory rows are written once, from the live account, and that one-time write is operator-only. An operator sees the build on a community message that also shows points, including a short bubble. A commuter still sees no build. No new timer. No extra read on a commuter phone. Deploy the database rules so a phone that already recorded a guest open can be linked. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.21.2': [
        'Community and reply worker deploys run on Node 22, which the pinned Wrangler requires. The community limits and script checks from the previous build are unchanged. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.21.1': [
        'A new community post or reply keeps the name within 80 characters, and a photo address must be https. A quote stays within the same short length the composer already uses. Only an operator can add a link card. An older stored name, photo, or card can stay when a later edit does not change that field. The service worker fetches the ad script and Clarity fresh, so a replaced file is not kept for a year. Leaflet and the timetable image library are checked against a fixed fingerprint before they run. No new database read. Deploy the database rules so the new community limits are live. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.18.6': [
        'Security still uses the same hourly edge buckets. A wrong purge key, a refused operator check, and a map file fetched from outside the site are counted on that same request. Six saves of one printed image, or four images of one route, are Watch, as well as a burst across routes. A commuter phone does not read the summary. No new database read. After a community index, a reaction notice, a phone-open stamp, or a planner log is refused, that phone stops repeating the request for the rest of the open. The launcher shortcuts are Home, Plan Trip, and Community, each with its own icon. The map shortcut is gone, and a leftover map link stays on the timetable while the map tab is hidden. Publish the telemetry, edge, and cache workers so the new counts are live. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.18.5': [
        'Edit profile puts Used on the Community tab under Picture, next to the choices. A critical fault is written to the console and the black box in plain words, including a fault on an admin panel. The line has no address, path, or stack. Security looks back 3 days. When Dev Hub opens, and every 30 minutes while it stays open, that admin phone reads one edge summary. A commuter phone does not read it. No database read. If the summary is Watch, that admin gets a modal to open Security. Publish the telemetry, edge, and cache workers so the longer window is live. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.18.4': [
        'An alert with more than four pictures shows four tiles. The fourth tile says how many are still hidden, and a swipe in full view reaches the rest. In the service alert composer the pictures are thumbnails. Drag one to change the order, on a phone or a desktop. Remove still takes a picture off, and Upload a photo or a poster still adds one, including on an alert that is already posted. The order is saved with that alert. No new timer. No extra database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.18.3': [
        'Edit profile keeps a picture tap as a draft. The side nav and the account hub stay on the saved picture until Save. Closing Edit profile without Save drops the draft. A tap no longer writes the picture or publishes the public profile. Save still writes once. No timer. No extra database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.18.2': [
        'Community opens with the unread line at the top of the room, so the new messages are in view. An operator version chip sits on the right of the name, including a build such as V11_12.17.4 stored on the message. A missed version read is tried again when Dev Hub is open. Alert video previews are a 16:9 picture with no empty band under the still. Confirm buttons sit on the right of Clear, Close, Cancel, and Exit. One account version read per person only when the message has no build. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.18.1': [
        'Opening the verification link does not use it a second time from the app. The verify card closing only reloads the account. When the address is verified, the app waits until it is on screen and toasts Email verified. A link that already ran is not called expired. The page on auth.nexttrain.co.za is Firebase\'s page. Set the email action URL to https://nexttrain.co.za/auth-action so the button opens this app. One account reload when a password account still needs verification and the app comes forward. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.17.6': [
        'The account picture names the provider used to sign in. Google Account, Facebook Account, or Apple Account. The photo is that provider\'s picture. A provider with no picture is left off the page. No new timer. No extra database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.17.5': [
        'Account uses the same picture as Community. The choices are the Google Account photo, a letter, or an emoji. Facebook and Apple names stay locked the same way. The photo switch is gone. The full name sits above the day the account was created. A Google, Facebook, or Apple name cannot be edited. The short name is the alias. The hub shows the route open in this session, or the route already stored on the account when this session has none. That stored route is one small read, and only when this session has no route. Points sit on the Points card. No new timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.17.4': [
        'Live Telemetry shows Last sync for the user numbers, in the same line as ad revenue. The refresh control is an icon. A tap spins it, says Syncing, asks again, and moves Last sync. The 10 second poll does not move that time. One tap is one batch. No new timer. No extra database read. Publish the telemetry worker so a tap skips the 30 second cache. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.17.3': [
        'The maintenance strip stays one line tall when the words scroll. A long line was growing the bar. The scroll keeps one speed and the loop does not jump. The same notice is not rebuilt on the five minute check, so the scroll is not sent back to the start. Link previews use a smaller title, two lines, and the picture stays above the words. No new timer. No extra database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.17.2': [
        'The timetable fallback is the copy on nexttrain.co.za/data. The cache edge is still first. Firebase is still last, and only when nothing is painted. The public jsDelivr copy is no longer read. No new timer. No extra database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.17.1': [
        'Live Telemetry shows when the user numbers were fetched. The refresh control asks Google again and skips the 30 second cache. The 10 second poll still reads that cache. One tap is one batch. No new timer. Publish the telemetry worker. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.18': [
        'The small map on a route, region, corridor, or station page no longer sends a page view. Opening the full map, opening the map page, and the map inside the app still count. No new database read. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.17': [
        'Public pages speak to you. The festive page no longer describes what commuters look up. The guide, home FAQ, route notes, and privacy text do the same. The status page drops the pitch lines. Opening the full map from an SEO page opens the lines list. The small preview stays closed. No new database read. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.16': [
        'Lookup accepts a name or an email as well as a user id or device id. Enock finds accounts whose name or email contains that text. An email is no longer sent as a database key, which was the HTTP 400. One exact match opens the account. Several matches show a list. The search reads account_directory once when the loaded list is not the full directory, then keeps it on this phone. It does not download every user. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.15': [
        'A search or filter on Accounts updates the count, the region bars, and the sign-in chips to the accounts that match. Email, WhatsApp, and trip plans filter the rows already loaded. The list can sort by points. Refresh sits in the accounts total. Deleting an alert asks on the in-app sheet. No new database read. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.14': [
        'An operator Community name shows the build stored on that message, including a follow-up message from the same person. When the copy on this phone has no build, it reads that one field on the message, once, and paints the chip. It does not download the message again. A duplicate send keeps the copy that has the build. A commuter does not read it. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.13': [
        'Google Translate shifts the page down and the shell clips the bottom bar. On translate.goog, and when the page is marked translated, the bar is fixed to the visible bottom and the board keeps room for it. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.12': [
        'User sheet rows keep a space between the label and the value. A long value ends in an ellipsis, and a tap toasts the full text. A ban needs a reason. Community starts on Community violation. Other opens a short note. The reason is written on that user id, and on the account when this phone is linked to one. One small device read only when the account id is not already known. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.11': [
        'The short user sheet and the full lookup use the same profile: name, route, contact, activity, and the phone and account ids. Account cards put points on the name and the region beside the route. A quick look from Feedback no longer fails on a missing identity, and that sheet has one pull-down mark. A quoted trip in Feedback uses the same rounded quote as Community. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.10': [
        'Appearance shows Classic, Earthy, Midnight, and Signal together. The chosen pack is a ring and a check. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.9': [
        'Once an hour the community worker lists ride route names, then reads only rows whose expiry is already past the time receivers keep a train, plus two minutes. It deletes those rows. A share that is still arriving is not read and is not removed. A session that only just started stays. The upload now includes when that share started, on the same write. Deploy the community worker and firebase-database.rules.json so the hourly query can run. No new commuter read. No timer on the phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.8': [
        'Account stays on. Theme, colour pack, appearance, and haptic feedback stay on the Account page. Options no longer keeps that block. A live share does not upload while the app is hidden, so a phone left in another app stops extending the share. Stop removes that phone\'s one ride row. Until firebase-database.rules.json is deployed, stop still expires the row in place. The home board does not subscribe to the corridor. Opening the map does. No new read. No timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.7': [
        'A phone that is not signed in overwrites one last-open row on its own device: the time, the app version, the region, and the route. It does not read that row back. It does not keep a history. Coming back waits a minute before another write. A signed-in phone still uses the account stamp and does not write this row as well. Deploy firebase-database.rules.json or the guest stamp is refused. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.6': [
        'A signed-in open writes last seen on the account row the profile save already updates, and on the directory row that save already updates. A failed save is no longer treated as done, so the next return to the app can write it. Coming back still waits a minute before another write. No timer. No new read. A signed-out visit does not write. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.5': [
        'Account search puts a phone mark under Feedback when a number is on file. Tap it to call or open WhatsApp. The short user sheet and the full lookup use one layout: name, contacts, route, phone id, account id, joined, last activity, and version. Each stays on one line. The lookup shows the saved route. No new commuter read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.4': [
        'The Next Train name takes each colour pack, in light and in dark. Classic is blue, Midnight is teal, Contrast is blue, Signal is green. Dark uses the lighter version of that colour. Earthy uses the sage in light and the terracotta in dark, because the Earthy button colour is too close to the paper. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.3': [
        'The Next Train name in the header uses the pack primary, the same colour as the buttons. Classic is blue. Midnight, Contrast, Signal, and Earthy use their own primary, in light and in dark. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.2': [
        'Check for Updates opens the new copy as soon as it has downloaded. A service refresh says Refreshing Next Train, then restarts within a few seconds. The first route choice no longer restarts the app. The short user sheet and the full account sheet use one type scale, keep an email on one piece, and put saved emails and phone numbers on the right. Lift ban stays grey when there is no ban. Points sit beside the account name, with the same medal as Community. Default ban mode starts closed. Planner fail cards keep version numbers inside the card. The first time an operator opens a person, one read of station reviews adds a contact that already names that person. Later opens in the same Dev Hub reuse that read. No commuter read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.16.1': [
        'A live share places the train on the stop the phone is actually at. Sharing from Koedoespoort no longer reads as Mears Street, and how late or early the train is uses that place on the timetable. The diagram names that place. If GPS never arrives, the checks sheet says so and offers Try again, instead of staying on Starting checks. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.14': [
        'The Cape Town Summer Service updating line is gone from the home board, the trip planner, the festive page, the guide, and the route pages. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.13': [
        'Phone Back closes Dev Hub. A drilled panel still steps back inside it. Dev Hub panels share one pack ink in light and in dark, so Live Telemetry matches Commuter Feedback. The built manifest omits theme_color, so the Android system bar is not locked to one colour. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.12': [
        'Opening Community uses the same short tab tick as Home, Trip Planner, Map, and Options. It no longer adds a second, longer buzz. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.11': [
        'Each tap on the About portrait presses the circle in and vibrates the phone. The count still appears only from 3 taps left. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.10': [
        'A planner notice keeps the size it was given. Leaving Trip Planner and coming back does not enlarge it. The About portrait stays quiet after one tap. The remaining-tap count appears only from 3 taps left. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.9': [
        'Departing now is the words only. The board heading reads Next Train to the terminus. Five taps on the About portrait no longer select the story underneath. While Cape Town times are being updated for the Summer Service, 14 December 2026 to 10 January 2027, the Western Cape board, the trip planner, the festive page, and the guide say so. On a desktop, the picture viewer puts zoom above the reactions and uses the side edges to move between pictures. A route page shows the map and the community preview at the same size. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.8': [
        'On iPhone, Google sign-in stays in this window. When it finishes, the operator sheet or the account page opens again. The home board does not replace that sheet. A failed sign-in does not reload the home board. Returning from Google reads the sign-in result once. A normal open does not. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.7': [
        'A reply about a failed trip opens a trip card rebuilt from that quote. Run this trip closes the card and searches those stations on that day. Other rebuilt notices drop the empty posted line and the amber label. Feedback bubbles put the route name beside the version and shrink the route so the version stays whole. A station, when there is one, stays on the next line. Opening a quoted trip does not read notices. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.6': [
        'Colour pack keeps Classic and Earthy on the first row. A shaded chevron on the right opens Midnight and Signal. A saved Midnight or Signal pack opens that row. The day line uses the Classic capsule on Midnight, Contrast, and Signal. The account page paints from the active pack. A held community message is a review card, and it leaves once an admin approves, rejects, or marks it safe. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.5': [
        'The next-train column in the timetable uses the same wash as the selected station row. The station name column sits a step toward the ink, so it reads apart from the time columns. The downloaded sheet is unchanged. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.4': [
        'A provisional train shows Prov beside its name on the home board, in See upcoming trains, on each trip planner train, and on the full train sheet. Tap Prov, or the train name on the board and in the upcoming list, and the same note opens: listed, not guaranteed, and off when PRASA is testing new trains. The planner train name still opens the stop list. The mark reads sheets already in memory. No new database read. No commuter What\'s New. forceShow stays false.',
        'Installed Chrome painted the phone\'s system buttons from one manifest colour, so that bar stayed blue. That colour is gone. On an installed Android app the page theme colour is the current bottom bar, and it updates with light, dark, and the colour pack. A browser tab keeps the header colour. An icon installed before this build can keep the blue bar until Chrome refreshes it, with the app closed. A quoting box in Community uses the same curved left edge as a sent quote, in that person\'s colour. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.3': [
        'A provisional train notice still says the train is listed and not guaranteed to run, and now says it runs only when PRASA is not testing new trains on the line. When those tests are on, that train is not in service. The home route name keeps the line colour. A light card gives the letters a slight edge. A dark card mixes that same colour toward white, so it does not sit on the card colour. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.2': [
        'The home timetable button reads View Full Timetable. Five taps on the About portrait show how many taps are left. The tap after the sheet opens does not close it. The operator sheet sits on the bottom of the screen and rises from that edge. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.15.1': [
        'A community notice card reads the public notice once. When that row is gone, one request reads the stored card from R2. The first time for an older notice, the worker reads that route\'s archive once and keeps the card. Opening the room does not repeat it. No timer. A PDF or Office file on an alert or a community message is stored in R2. The notice keeps the address only. Realtime Database still holds the live notice, bans, and exclusions. Feedback files and fare-ticket photos stay in Firebase Storage. A phone downloads a file only when someone opens it. A phone timetable page uses a narrower side margin, and the time columns sit a little tighter so more trains fit. Deploy the community worker so /alerts/card, /alerts/file, and /community/file are live. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.14.8': [
        'Route pages put the community sentence behind an i next to Commuters on this route, and the community caption sits on the card the way the map caption does. A corridor map opens on that corridor. Region pages keep the full GPS map and the static network image at the bottom. Install Next Train is a pack pill in the footer. Timetable highlights and the What\'s New version use ink on a tint that stays readable in dark and Earthy. The community room control is one chip, and Send uses a solid fill. Map stop and route cards share one popup. The trip map colour button changes only the map. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.14.7': [
        'Clock times show a leading zero, so 6:43 reads 06:43 on the board, the upcoming list, the planner, share chips, and station departure lists. The timetable grid and its download keep the times as stored. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.14.6': [
        'See next available day sits closer to the departed notice and the trip card. Trip fare is a hairline row, not a filled button. In the timetable, each row uses one shade across the station column and the times, and the left and right scroll fades use the same strength. Dev Hub uses the pack: canvas sheet, surface cards, sentence-case tiles. Taps, badges, and panels are unchanged. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.14.5': [
        'Alerts uses the same wallpaper as main. The wash is the header colour mixed 16 percent into the canvas, and the doodle stays at the shared opacity. Lab Classic keeps the grey header, so this sheet borrows the main Classic header and canvas for that wash only. Midnight, Contrast, Signal, and Earthy already share those tokens, in light and in dark. Community and Feedback Hub keep their own washes. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V11_12.14.4': [
        'V11 is the quieter lab look. The header sits on the page colour, and blue is for buttons. The home route name uses the line colour, darkened or lightened when that hue would be hard to read. Station names on the board use title case. Trip fare is a button. See next available day sits under the All trains departed notice. Show Next Train stays in title case. Commuter What\'s New lists the bar, the route colour, station names, the fare button, and the next-day notice. forceShow stays false. No new database read.',
    ],
    'V10_12.14.4': [
        'Trip fare is a button again. Show Next Train is back in title case. See next available day sits under the All trains departed notice. The home route name uses the line colour, darkened or lightened when that hue would be hard to read. The colour dot is gone. The Community tab keeps both message bubbles when it is selected. Route, corridor, and region pages open a GPS map near the top. A route page shows that whole line, and Show all lines brings the rest back. The map sits beside the community preview on a wide screen. The community preview bar is dark, Live is green with a pulse, and the feed behind the bubbles is a step darker. On a narrow timetable the station column fits the names, up to a cap, and a shadow marks more trains off the right. Scrolling the times adds a shadow on the station edge. No new database read. The GPS preview is the same map page a station landing already loads. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.14.3': [
        'The homepage description keeps the timetable sentence and ends with 2026 FNB App of the Year winner. Search also knows Next Train, NextTrain, and Metrorail Next Train. The Western Cape festive sheet for 14 December 2026 to 10 January 2027 is on the festive page. Gauteng, Durban, and East London stay unconfirmed. A PDF or Office file shows the original file name, and an operator can edit that name in the message. Word, Excel, PowerPoint, and Google or Microsoft links open as a document card. Editing a message keeps its blank lines. Lab keeps the darker Feedback Hub wash. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.14.2': [
        'Station pages ask whether tickets are sold, whether there are toilets, whether it is safe, and whether there are lights. A signed-in review earns 2 points once on that service day, on the marks save the app already uses. An ended notice in Community opens the picture, and does not open Alerts. Deleting as an operator can leave Deleted by an Admin or remove the bubble. Holiday and other Dev Hub menus use the in-app list. A held message is a sheet that can sit as a Held button until Approve, Reject, or Safe. Approving a message the rider already deleted says so and closes the sheet. A lie-fi ban follows the account flags: it ends when the time is up, a lift clears it without resetting the app, and the bans list reads shadow_bans plus this phone. One flags read when the app opens, and about every 45 seconds only while a cloak is on. Deploy firebase-database.rules.json so the ban index can be saved. Toasts and ban changes are written to the black box. Lab keeps the darker Feedback Hub wash. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.14.1': [
        'A sheet with a Close bar no longer also has a corner X. Ticket Prices, upcoming trains, Network Map, the trip map, Trip fare, Legal, and Trip Planner Tips keep the bottom button. Today\'s schedule stays Got it. The full timetable keeps its header X, because that grid is the long tool. Alerts, Account, Feedback Hub, and the Guide keep the back arrow. Lab keeps the darker Feedback Hub wash. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.12.7': [
        'Lab Feedback Hub uses the same darker wash as the Community room, from each colour pack\'s own ink in light and from black in dark. The wallpaper drawing stays. Header chrome stays the canvas. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.12.6': [
        'Google sign-in no longer opens accounts.google.com without a response type. That page was Access blocked, Authorisation error, 400 invalid_request. Chrome still uses the in-app account list. If that list cannot show, the next tap opens the Firebase window, which sends a complete request. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.12.5': [
        'Lab keeps the premium look, the darker Feedback Hub and Community feed, and the Community wallpaper. Operator sign-in closes the sheet and opens Dev Hub when Google finishes, including when Google reports a cancel after the account is already signed in. A stale token is read again before the sheet is left up. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.12.4': [
        'Password reset stays on its three steps. Send email opens Check your email, then Choose a new password. Pasting the newest link sets the password in the app. A second email waits a minute, because a new email replaces the older link. The hosted reset page says the link expired because the API key in that email is no longer accepted. Set the password reset and email verification action URL to https://nexttrain.co.za/auth-action so the button opens this app. Creating an account with Google uses the in-app list as sign-up, then opens the account. Apple sign-in is wired and stays off until the Apple provider is saved in Firebase and the Dev Hub switch is on. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.12.3': [
        'Account Google sign-in opens the account list in the same tap, before any wait. A finished choice is no longer reported as cancelled. The operator sheet sits on the bottom of the screen, with the title and Continue with Google. A timetable note keeps one info mark, in the title. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.12.2': [
        'Chrome on nexttrain.co.za, www, and lab uses the in-app Google account list again. Those addresses are registered on the web client. iPhone and any other host still open the Firebase window. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.12.1': [
        'Google sign-in uses the Firebase window again. The in-app account list was sending the site address to Google, and Google answered origin_mismatch because that address is not registered on the web client. Account and operator sign-in both use this path. The address bar can show for that window. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.11.6': [
        'System Health has a Security accordion. It stays closed until it is opened. One read of the last 24 hours: sign-in checks that did not open Dev Hub, printed timetable pictures, live timetable files, and hosts the cache edge already refused. Counts stay on the edge. A commuter phone does not read them. No database read. A printed sheet takes one extra hop at the edge and still returns the same file. Publish the telemetry, edge, and cache workers after the ABUSE_LOG namespace exists. Lab keeps the premium look. Feedback Hub uses the same darker wash as the Community feed. The Community feed shows the wallpaper drawing. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.11.5': [
        'Welcome keeps the starting screen until the route list is ready, then it stays. An automatic restart waits until that screen is finished, so the list does not reload under a new commuter. A service update that opens on its own shows Opening a service update for a second, then the sheet. Lab keeps the premium look. The Community feed is a step darker than the message bubbles. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.11.4': [
        'Five taps on the title still open Dev Hub. They do not open it on their own. If this phone is already signed in with an operator Google account, those five taps check that session and open Dev Hub. There is no second sign-in sheet. A password session on an operator email still asks for Google, because the database rules require it. No new database read. The check reads the sign-in token already on the phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.11.3': [
        'Lab keeps the premium look. Alert sign-off is a list: Next Train Ops, Enock, Thandeka, or another name. Editing an alert replaces the old name. The old text field left the previous name in the message, so a change did not stick. Operator sign-in uses the same sheet as Account: the app icon, Continue with Google, and no password. On Chrome, that Google step asks in the app instead of opening auth.nexttrain.co.za. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.11.2': [
        'Options no longer has a separate Dark Mode switch. Appearance is Light, Dark, or System, in Theme & Preferences and on the Account page. Colour pack and Haptic feedback stay. The map sun button still flips light and dark while a map is open. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.11.1': [
        'Admin sign-in is Google only. Five taps on the title open one sheet: Continue with Google. A stolen password is no longer enough, because Google asks for its own second step (turn on 2-Step Verification or a passkey on both operator Google accounts). Dev Hub opens only when the session is an operator email, signed in with Google, email verified. A password session on an operator email is treated as a commuter. Build notes, Co-Pilot, the brief, QA, charts and admin.js moved out of the bundle every commuter downloads (about 290 KB less JavaScript on every visit). They load after that Google sign-in. The database rules now require the same Google session for every operator clause. Deploy firebase-database.rules.json only after Deploy production, and only after Enock and Thandeka have both opened Dev Hub with Google on the new build. The community, reply and telemetry workers check the same thing behind OPERATOR_SIGN_IN. It ships as any, so the live app keeps working. Set it to google in the three wrangler.jsonc files after the rules deploy. Cost: no new database read. The session check reads the sign-in token already on the phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.16': [
        'Premium look pass. Classic light now has a light canvas header with dark ink, a white bottom bar, and blue only on actions. Classic dark is graphite instead of navy. Every pack shares one card, one button set, one confirm sheet, and one eyebrow style, all painted from the pack tokens. Station names show in normal case at display time. The data and every lookup stay in capitals. Home, Trip Planner, Community, Alerts, Options, the route picker, Welcome, the confirm sheets, the timetable bar, the guide examples, and the offline page use the new pieces. Labels are sentence case. The downloaded timetable sheet, the grid cells, map gold, and advert gold are unchanged. The phone theme colour and splash stay blue. No new database read, write, worker, KV, or R2 call. One open phone costs the same per hour as before. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.15': [
        'The Community attach sheet pulls down to close, the same grab line as the other sheets. Pull to refresh stays off Community, because that tab already has its own refresh and its own message list. A pull was doing nothing: it gave up as soon as the finger started on a button or a link, and those cover the board. Next Train and Trip Planner now follow that pull, and a finished pull does not also tap the control. Map and Options stay off. Trains near you no longer grows an empty list, so Close is a pack-coloured button on the card instead of loose text in a white gap. The card uses the colour pack on light and dark. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.14': [
        'On Earthy, only the direction pill is filled. Download and Share stay outline buttons, the same roles as Classic. The current train column, including dashes, uses a stronger Earthy tint so the column reads on the paper grid. The downloaded sheet is unchanged. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.13': [
        'On Earthy, the timetable direction arrow uses the same ink as the station name. The current train column uses one quiet tint, including the train number and the cells that only show a dash. The downloaded sheet is unchanged. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.12': [
        'The timetable bar and the day menu use the colour pack. Light stays light. Dark stays dark. Earthy keeps its paper chips. The chosen day is a tint of the pack colour with the pack ink, so the label is not white on white. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.11': [
        'A version chip stays next to the name. Points stay on the right of the message. The chip shows the build stored on that message, on another loaded message from that person, or on their account. The account read now includes people who only replied. One leaf read per person, only when no loaded message has a build, and only for an operator. It is not a timer. The day menu is a light card so it sits apart from the timetable, and its arrow points down. The Community plus is smaller so it sits clear of the placeholder. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.10': [
        'The timetable bar keeps the pill row, with the day and Download and Share written in full on a narrow phone. The direction name uses the space that is left. The grid itself is unchanged. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.9': [
        'The Community field stays the same height when it is empty. Attach sits under the first word. Write and Play stay on the right, and only when the field has text. A short message grows wide enough for the name and the version chip, so a points badge cannot cover the chip. A new post that arrives without a build reads that person\'s account build once, on that write only, and stores it on the message. An old message still uses the account read already on the operator phone. The timetable viewer closes on the first X. A double tap or a pinch zooms the sheet. An ended alert card says This alert has expired. The in-app timetable bar is a row of pills: day, direction, Download, and Share. The grid itself is unchanged. No timer and no extra read on an open phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.8': [
        'A version chip shows when that person has a build on any loaded message, or on their account. A message with no build still has no chip. YouTube and Vimeo play in the app after Play. Facebook, Instagram, and TikTok open on Play, using the preview picture when the message already has one. The timetable viewer turns the sheet, and a swipe moves through the pictures in the current search. Community and Community Monitor keep the message full width, with the buttons on a row underneath. A live share writes a short lateness note on the operator share log when the station changes, at most every 3 minutes, and once when sharing stops. It is not written on the public ride ping, and no phone reads it. One sharing phone adds about 20 small writes in an hour. Deploy firebase-database.rules.json so that note stays under 8000 characters. No new commuter read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.7': [
        'One pasted link is one preview card, including a WhatsApp channel and its status link. Join-train checks read the line and GPS together and stop early when the phone is already far from the rail. If the line is slow, the sheet says to try again instead of sitting on Starting checks. The checks sheet and the live train card rise from the bottom. Pull the checks sheet down to close it. Pull the train card down to hide it. On Community, Write, Play, then Attach sit on the right. Write and Play show only when the field has text. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.6': [
        'A live share keeps GPS and the on-screen marker moving while the upload is separate. One current ride_pings point is still the only write, on the same 5/6/8 second cadence (20 seconds while paused). A send aborts after 4 seconds and retries that one pose, on the timer, when the phone says it is online, and when the app is visible again. It does not upload a trail. If nothing has uploaded for 20 seconds, that send is dropped and the latest pose is tried again. The GPS watch stays up. A dropped database socket no longer deletes the ping. expiresAt still hides a share that has truly stopped. The map listener stays subscribed if the socket errors, and it still stops when you leave the map. Between uploads the train slides along the rail at the last speed for up to a minute, and the card keeps showing how old the fix is. A 20 second gap stays on the map. Location, motion, and the screen wake lock are asked from the share, map, or planner tap. A denial does not call GPS again. A grant from settings resumes the watch. Motion counts only after a real sensor event. One open phone for an hour is still about 450 to 720 small writes while moving, and one listener on that route’s pings while the map is open. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.5': [
        'The live train card is the same for the person sharing and the person watching. It shows the next stop, where the train is along the route, speed, timing, how many riders are watching, and the GPS signal. A fresh fix at 0 km/h reads Stationary. A missing fix reads GPS lost. Paused is only when sharing is held. Refresh GPS, pause, and stop stay with the person sharing. A watcher can still join and say whether the train is really there. The distance off the line stays with the person sharing. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.4': [
        'System Health has a Timetables and posters accordion. It stays closed until it is opened. Timetables are the printed sheets filed with this build. Posters are the service alert pictures on hand. Thumbnails or a list. A tap opens the picture. The two catalogues are read once, from this build, when the accordion opens. No database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.3': [
        'On Community, Attach sits on the left of the message field. Play and Write sit on the right of that field. Write is a robot icon. Attach opens a poster grid, with Photo in the top right. A chosen poster shows as a small picture above the field, and a tap opens it full size. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.2': [
        'Black box and DevTools lines use a plain job name. A host, a full address, a database path, and a sign-in token are left out. A community post read is "community room". A killswitch read is "killswitch". Lines already stored on the phone are cleaned the next time the app opens. No new read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.10.1': [
        'Black box and DevTools lines name the job and the path: database, cache, telemetry, timetable copy. They do not include a host, a full address, or a sign-in token. Lines already stored on the phone are cleaned the next time the app opens. A reachability check that the cache already answered is not written down as a database failure. The timetable path is unchanged: paint the saved copy, read the small stamps, and skip the timetable download when that copy is current. The database timetable stays last, and only when nothing is painted. No new read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.8': [
        'Tapping a community notice opens that notice\'s picture in full view. A different poster that finished downloading first was replacing it, so the Randfontein notice could show the network stoning poster. The saved picture is still used when it is the one already on screen. No new read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.7': [
        'An older app can still send a community message that includes an email or a phone id. The message is kept. The email and phone id are removed from the public message on that write. If the phone still writes its own community_activity row, that row is left in place and only filled in. If it does not, the operator row and the unread mark are written once, about eight seconds later. That is one read of the operator row for that message, not a timer. A clean message does not write again. Opening a person still reads users/{uid}/email, then one community_activity row when the message has one. That row supplies the email if the account has none, and the phone id used to reply in Feedback. users/ and account_directory are unchanged. A live share from an older app that still includes an email is refused, so that email is not saved on the public ping. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.6': [
        'One admin pass deletes email, phone id, and phone-model diagnostics from public community posts and replies, phone ids from delay reports and poll votes, and emails from public ride pings. It also clears Community room-count rows, because that session address was the phone id. It reads those rooms once, a few hundred messages, then again only if something was still there. A clean pass writes config/public_identity_stripped_v2 and does not read them again. It is not a timer. New public writes cannot store an email, a phone id, or those diagnostics. The account id stays on a message so a reply and a reaction still reach that person. A name and a photo the person chose stay. Operator-only community_activity and the moderation queue still keep the email and the phone id. Feedback threads are not deleted. A live share is still stored under the phone id, because that is the address the map already uses, and the email is not on it. Deploy firebase-database.rules.json and the community worker before the site, or the current site can still write the old fields until this build is on nexttrain.co.za. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.5': [
        'A community message no longer stores the email or the phone id on the public room. The same send still writes that email and phone id on community_activity, which only an operator can read. A held message keeps them on the moderation queue and strips them from the copy that can be published. Opening a person from a message that has no email is one read of users/{uid}/email. A signed-in person cannot change their own ban, role, message allowance, or trust score. A feedback edit cannot change who the message is from. Feedback text is sanitized before it is shown. A live train share no longer writes the email onto the public ping. New phones mint the phone id with a random UUID. No new timer. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.4': [
        'An operator Community name shows the build on other people\'s messages when that message stored one, or when that account has one. A missing message build is one read of users/{uid}/appVersion, and if that leaf is empty one read of account_directory/{uid}/appVersion. A refused read is tried again, up to five times, while that room stays open. It is not a timer. A pull-down sheet shows the same grab line as reactions. Feedback Hub reactions sit on the bottom edge, over the composer. One toast covers every waiting reaction, including two messages and an admin reaction on Feedback. A tap opens the newest of those messages, then the toast offers the next. Feedback notices are one small read of inbox_react_notice/{deviceId} on the same pass as the community reaction inbox, about every 5 minutes, a few hundred bytes until the row is deleted. Deploy firebase-database.rules.json so an admin reaction can write that notice. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.3': [
        'Reset this App uses the same icon sheet as Check for Updates, from Options and from Account. Sign out opens that same kind of sheet instead of expanding inside Account. Maintenance icon and colour keep one menu: the extra premium menu is no longer wrapped around them, and the value is a hidden field so a phone cannot paint a native menu beside it. Community no longer leaves a canvas strip between the composer and the bottom bar. A bottom-bar tap uses a 10ms tick when Haptic feedback is on. A horizontal swipe does not. Earthy dark Trip Fare stays cream on the fare chip. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.2': [
        'The What\'s New dot stays off when this build has no new public listing. It lights only when this version\'s card has notes and this phone has not opened them. The Options menu curves at the top the same way it curves above the bottom bar, on a phone, a tablet, and a desktop. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.09.1': [
        'A quoted community message sits inside the composer, above the words being typed. On Edit profile the avatar choices grey out while Show my photo is on and a photo is saved, because that photo is what Community shows. Turning the photo off brings the avatar choice back. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.08.1': [
        'Maintenance icon and colour are one menu each, and the icon is on the row. The native menu no longer paints beside them. Planner telemetry shows the version as a chip. Fare Save sits on the same row as the two menus. A correction shows how many people sent it, and a split when the prices disagree. Three phones that agree on one Single price, with no other Single price for that trip, publish that fare from this tab. Weekly and monthly stay collect-only. A commuter phone does not write the live fare. Replay on a fail opens Trip Planner on that day and clock. Alert Options and Data source start closed. The fares tab already downloads the votes. Auto-approve is one write of the live fare and one patch of that vote, only while this tab is open. No new commuter read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.10': [
        'On a tablet only the Next Train board uses the 42rem column. Trip Planner, Community, and Alerts stay full width, as they were before V10_12.07.9. The header and the bottom bar stay full width. A phone and a desktop are unchanged. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.9': [
        'On a tablet the home board, Trip Planner, Community, and Alerts use the same 42rem column as a desktop. The header and the bottom bar stay full width. The time sits with the train name. A phone stays full width, including in landscape. The full timetable, maps, and image preview stay full width. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.8': [
        'Maintenance colours are flat and match the colour that was saved. Amber stays yellow. Editing an expired banner sets the expiry to today at 23:59 Johannesburg time. Alert severity is a one-line menu. A PDF is a document tile, not a storage address. Community shows Loading earlier messages while older posts arrive, and a down chevron jumps to the latest message. Composer notices sit in a small chip. Send is a round up arrow. A refused community message, including a link or a priced electricity sale, is held for an admin and is not posted. Sell, electricity, and city power on their own still post. One small moderation write per refused send, and no extra read. Fare corrections use the in-app menus, and Save sits at the bottom right. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.7': [
        'On a desktop the home board, Trip Planner, Community, and Alerts use the same 42rem column as the route pages. The header and the bottom bar stay full width. The full timetable, maps, and image preview stay full width. A phone and a tablet keep the layout they already had. The next-train time and the train name sit together. What\'s New matches the ticket sheet, and Got it uses the shorter bar. The December monthly-fare line is gone from Ticket Prices. Image zoom sits clear of the reactions. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.6': [
        'Close, Close Map, and Close Timetable sit in a shorter bar. The button stays full width. Each post stays live uses the same in-app menu as the alert severity picker. Operators get Write on the community composer, and that field can take a caret. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.5': [
        'On a tablet the welcome route list uses the same 42rem column as the train sheets. Phones stay the narrow column. Ticket Prices uses that same sheet width as See upcoming trains, on a phone and on a tablet. See upcoming trains stays on one line, scales with the time box, and sits in a shorter strip. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.4': [
        'See upcoming trains stays on one line inside the time box, on a narrow phone and on a tablet. The time box is a little wider so the words and the chevron fit. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.3': [
        'The home time box is one step lighter than the card in every dark theme. Departing now is a green dot and green words. The countdown and the arrival line are lighter so they hold up in sunlight. See upcoming trains is a sentence-case row with a chevron. The warning triangle on a train that ends short stays, on the card and in the list. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.2': [
        'The selected Next Train tab fills the same house, and Community fills the same two bubbles. The header no longer asks for a frosted blur. On an iPad in Safari the strip above the blue bar is Safari\'s own toolbar. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.07.1': [
        'The upcoming list no longer paints a line-colour stripe on a train from another line. Each row has a faint outline around the whole entry, so one train is easy to tell from the next. Station pages that mix routes still use the stripe. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.06.7': [
        'Train rows lead with the destination and put the train number under it. A train that reaches the listed end shows an arrow. A joining train shows an outline chip with a dot in its line colour. A train that does not reach the listed end shows the warning triangle and the real last stop in red, and nothing else on the row is red. Line colour is a 3px stripe on a train from another line, never the text. Classic dark: the board time wells sit on a raised navy step with a hairline instead of the near-black canvas, the direction names use the body ink, and danger, warn, and ok status tokens exist. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.06.6': [
        'Upcoming trains and station pages label a destination with an arrow, a joining train with From, and a train that peels off with the warning triangle. The station name is the route line colour, with no filled pill. The upcoming list puts the time on the left and the train number with that label on the right. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.06.5': [
        'The selected bottom-nav tab draws the filled icon. Idle tabs stay the outline. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.06.4': [
        'On an iPad, sheets sit in a wider centred card and a short train list hugs its rows instead of filling the screen. A quick double tap on a picture zooms that picture and stays zoomed. The frosted band under the status bar was this app: a bottom toolbar gap was treated as a top inset, and the sheet blur smeared into that strip. Phones keep the same sheets and the same top inset. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.06.3': [
        'A reaction on your own community message toasts once. The inbox row used to stay until that room was opened, and the seen flag lived only in memory, so every new visit showed the same notice again. The toast now stores that reaction on this phone and deletes the inbox row. A newer reaction on the same message can toast once. The read is still the badge poll, about every 5 minutes, a few hundred bytes until the row is gone, then an empty inbox. One phone on the home board stays under a few hundred kilobytes an hour. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.06.2': [
        'On a tablet and a desktop the home board, Community, and the bottom bar fill the window, the same way Account and Alerts already do. The phone frame stays the 28rem column. Pinch zoom keeps the bottom bar on screen. Opening reactions keeps the dimmed sheet on that column: the sheet adds the visual viewport offset only while the page is zoomed. No new database read. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.06.1': [
        'The community badge orders community_index by the timestamp field through URLSearchParams, so the quotes are encoded once. A denied index read is traced once in the black box. The badge still reads timestamps only, once when the app opens and about every 5 minutes, a few hundred bytes per room. One phone on the home board stays under a few hundred kilobytes an hour. Deploy firebase-database.rules.json or that read stays permission denied and the badge stays at 0. The guide, About, and homepage name Best Township Solution at the FNB App of the Year Awards 2026, with the Hypertext and Stokvel Talk listings. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.04.2': [
        'The community badge reads a timestamp index for every room in the region, once when the app opens and about every 5 minutes. It does not download message text. Opening a room paints the saved messages, and if the new copy is slow a toast says it is still fetching. The first fetch is the newest screenful. Older messages load when you scroll up. A deleted or hidden message is not in the index. One phone on the home board reads a few hundred bytes per room every 5 minutes, and the message window only when a room is opened. Deploy firebase-database.rules.json and the community worker or older rooms stay at 0 until a new message is posted. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.04.1': [
        'A deleted community message does not light the unread badge on its own. Changing region clears the trip planner stations from the previous region. Read aloud sends the words without asterisks, bold marks, or bullet marks. After the board is up, the last community room this phone already opened refreshes once, so opening Community paints that copy. The live listener still starts only when Community is open, and a room this phone has never opened is not downloaded. One phone on the home board still stays under a few hundred kilobytes an hour, plus that one window when a room was opened before. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.02.3': [
        'Community opens from the messages already on this phone, then the live room updates behind that. It scrolls once, onto new messages when those were already detected, and stays still while the reader is looking. A picture, a reaction, or a fresh copy of the same messages does not move the list. The open room listens for one changed post at a time instead of downloading the window again. Leaving the tab drops that listener. Presence writes once a minute and downloads that one session. A cache-edge answer cancels the Firebase reachability read. One phone on the home board stays under a few hundred kilobytes an hour. One phone sitting in a room reads the first window, then one post per new message. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.02.2': [
        'A pressed bottom-nav tab keeps the same icon and draws it a little heavier. The shuttle card writes At Koedoespoort in the same white as the shuttle title, at the same small size. Independence lines in a draft stay warm. The ad graph can show impressions, dollars, or rands. Community Monitor says Photo when the newest message is a picture with no text. A shared alert from another region opens with that region\'s alerts in the sheet and leaves the board on the region already selected. Closing the sheet returns the bell to that board. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_12.02.1': [
        'Community unread no longer reads every room every 20 seconds. A room this phone has not opened is not downloaded. Other tabs check at most every 10 minutes, and only rooms already opened. Community itself checks about every 3 minutes. The home board does not preload the room. A route page loads the room once. A cache-edge miss still tries the edge, then the GitHub dump, and does not download the timetable from Firebase when one is already painted. The probe reads the cached Eastern Cape file, which the live edge already stores, instead of an uncached Firebase config path. One phone left on the home board stays under a few hundred kilobytes an hour. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.30.1': [
        'Community and feedback drafts use one greeting, the time of day now, and do not copy Morning or Afternoon from the message. A station reopening is not answered with Saturday or weekday sheet facts the message did not ask. Community drafts stay short. The independence line changes with the message. An admin tap on a profile photo opens the full picture. New accounts start with profile photo visibility on. Existing accounts stay as they are. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.29.2': [
        'Community Monitor sits flush to the screen, and the message field stays above the bottom edge. Holding a message keeps the selection instead of flashing and clearing. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.29.1': [
        'Five bottom-nav tabs are a bit taller, and Trip Planner stays on one line. Map no longer paints from a saved pilot flag before the live check. Sign-out drops the admin chrome. Experimental features has a People with access accordion. It lists each device grant, the account name when one is linked, and the features that are on. Clear removes that grant. Sign-out and Reset this App keep the device id, so a Map grant stays until it is cleared. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.15': [
        'Community avatars stay as a letter until the public profile says the photo is on, or until this session is an admin. A photo on an older message no longer flashes and then disappears. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.14': [
        'Community Monitor drops the empty band under the route header. Hold a message to put the SVG actions in that header. A tap no longer selects it. Back clears the selection before leaving the thread. Read aloud Archive lists saved readings with a play button and no player. Play opens Current and uses the stored audio. Playing a community message, an inbox message, or a Co-Pilot draft is kept in that archive. Five bottom-nav tabs stay on one row, and the icons and labels shrink to fit. A quoted community message highlights in blue when the scroll arrives. Admins see a community profile photo when one is stored, even if the rider turned photos off. Other people still follow that setting. The account card shows Profile photo On or Off, and Delete account removes the live profile. The points and star sit in one oval shaded bronze, silver, gold, or platinum. Dev Mode date fields read 01 Nov 2026. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.13': [
        'Earthy bottom nav is earthy again. Light Earthy is the cream bar, with warm gray idle tabs and ink on a warm chip. Dark Earthy is the near-black bar, with a cream active tab. Classic stays the navy bar. Community reaction chips all use the same white fill. The light-nav to-do now says Classic only. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.12': [
        'Classic and Earthy bottom nav is the navy bar. Light mode is navy, with pale blue idle tabs and a white active tab on a white wash. Dark mode is the darker navy, with a lighter blue active tab. The header and the Community icon stay as they are. The roadmap has a to-do to bring the light bar back later. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.11': [
        'Community message times sit the same distance above the bottom corner of the bubble. The Per day tile shows the average rand amount for this month as soon as Live Telemetry opens. Tapping it still lists impressions, dollars, and rands. The ad graph opens on this month. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.10': [
        'Classic light bottom nav is a white bar. Idle tabs are gray, and the active tab is near-black on a light gray chip. Earthy light stays a cream bar, with a quieter idle tab and ink on a warm chip. Classic dark and Earthy dark stay dark bars. The active tab is a filled icon, a heavier label, and a chip you can see on that bar. The header title stays on its own colour. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.9': [
        'Read aloud was stopping after 900 characters. A long paste is read in full, up to 24,000 characters. The text fills the screen and the play controls stay along the bottom. Current and Archive sit at the top. Playing from Current keeps the audio and the text. An archive row opens that reading in Current and plays the saved audio. The audio is stored in Cloudflare R2. Deploy the reply worker so the archive bucket is created. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.8': [
        'Ad and user graph titles put the date range on its own line. Admin dates that were 30/04/2026 now read 30 Apr 2026. The ad tile that showed the first hit opens the average impressions and revenue for the searched days, in dollars and rands. The rand rate loads when Live Telemetry opens. Landscape keeps the weekly or monthly ad graph that was on screen. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.7': [
        'Community Monitor selects a message from the route header. The floating i and options control is gone. The community refresh button reloads the open room. Pull to refresh keeps the same circle and turns it blue when the pull is long enough. Ad impressions cluster the searched period into daily, weekly, or monthly. A trip link on someone else’s message has the same shaded button as the sender’s. A reaction on an alert, or on someone else’s community message, adds 1 point once for that item. Delete for me hides another person’s message on this phone only. The roadmap has a to-do for an @ mark beside unread when a room mentions you. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.6': [
        'Schedule QA stays closed and opens from an errors and warnings button. The list is split by region, and each region can be checked on its own. The user graph uses matching icon buttons. Read aloud is its own screen, with one play and pause button and a stop button. A clip that already played on this phone is kept for the next play. Closing Read aloud leaves the Dev Hub home clear. An author can delete their own community message for 10 hours. The attach button sits inside the message field, on the right, and Play appears only when there is text. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.5': [
        'The route community preview type-checks, so the preview build can finish. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.4': [
        'Ad revenue uses one menu: All, This month, Last month, then each older month by name back to May 2026. On the first of a new month, This month covers that month and the month before last month is added by name. A community account card opens from the name and the avatar. It pulls down to close, and it closes when you leave Community. The card shows the day the account was created. A route page community preview shows a trip link as the same chip as the app. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.3': [
        'The account deletion letter uses the same line breaks as a feedback email, so Zoho keeps the paragraphs. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.2': [
        'A person who deletes their own account leaves the active account list and stays on Deleted accounts, on the same user ID. Signing in again uses that original ID and the original created time. The deletion letter is one text. It still opens in the mail app, so it sends from enock@nexttrain.co.za when that mailbox is the one on the phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.28.1': [
        'An admin who selects a deleted community message can open View deleted message. The copy is kept privately from this build on. A message removed before that has no copy. Opening a community room shows the messages already saved on this phone while the live room catches up. The opening spinner stays only when this phone has nothing saved for that room. Deploy firebase-database.rules.json before an admin can read a saved copy. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.27.2': [
        'A reaction on your own community message toasts when you are away from that room, and gives a short haptic while you are looking at it. The stuck-start help page comes back to the app when the app is ready. An in-app browser is asked once to open the phone browser. A community room that is already read stays still. It follows the bottom only for a new message while you are there, or when you send. Roadmap cards read the description out loud, with pause and play. Service Alerts has a Read aloud tile for any pasted text. Schedule Data QA lists the route and issue behind the error count. One alert posted to several routes stays one card, and an edit updates every selected route. Archived alerts keep their reaction counts. Maintenance banners can be red. The route Community preview is a little taller, and the guide bar leaves when a timetable page opens. Deploy firebase-database.rules.json so a reaction toast can be saved. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.27.1': [
        'Co-Pilot opens with Good morning, Good afternoon, or Good evening, and the person\'s name when it reads as a real name. A display name like pancakes stays unnamed. An admin can post a link without the word Link under the preview. The reaction list sits behind the side menu. A profile photo and a chosen emoji show on Community from the public profile, in the same session, without rewriting old messages. Profile save no longer reads the whole account. The profile shows the photo and the day the account was created. Tapping a name or avatar opens that public card, and the version chip still opens build notes. Community Monitor options sit at the bottom of the bubble. Feedback Hub previews community and alert links, including a notice that has ended. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.26.6': [
        'The route Community preview passes the production type check, so the build can finish. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.26.5': [
        'Guide section icons are redrawn so the commuters mark reads as two people. A route page shows a live Community room near the top. Opening it lands in that room, and a new phone asks for a region when they leave. An admin looking at a deletion request is prompted to email the person. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.26.4': [
        'Community Monitor bubbles use the same name colours and avatar discs as Community. The attach control sits above Post. A preview phone is saved as Lab, so a Lab send reaches it and a Production send from a preview warns that it reaches live commuters. Notification menus use the app dropdown. An admin tap on an alert reaction lists who reacted and can look them up. Crowded graph numbers are spaced out, and the analytics controls sit under the chart. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.26.3': [
        'Community Monitor messages use the commuter bubble, name row, and clock. Search, person lookup, and Refresh sit in Search and filters. A long URL in a message, route preview, or report wraps inside the phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.26.2': [
        'Switching Community rooms shows a short spinner instead of a blank wallpaper. An offline phone says it does not have this line\'s messages yet, or that the line had none last time it was online. It no longer invites the commuter to be first when the room was never loaded. A failed read says the messages did not come through. Saved messages stay on the phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.26.1': [
        'Community preloads the current route after the board is stable. Opening the tab parks once: the latest message sits at the bottom when the room fills the screen, a short room stays at the top, and a tall unread block opens with the unread line near the top. Later paints do not scroll that view until the person scrolls or sends. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.25.1': [
        'Scheduled-alert RTDB calls use only the userinfo.email and firebase.database scopes. A 401 names the service account email. Admin lookup, the user sheet, and inbox identity show users/{uid}/photoURL even when the commuter hid the photo on Community. A new display name needs 3 characters and a letter or number. An existing short name is left as it is. Community opens on the latest messages when the unread line still fits, or on the unread line when it does not, and later paints leave that view until the person scrolls or sends. The unread check runs once about 5 seconds after the board is stable. The pull-to-refresh pill hides the closed blue ring. The homepage description names weekdays, Saturdays, and public holidays. A festive season page says the December 2026 scaled-down timetable is not released yet and links the route pages. The guide and route pages mention the Community tab. Route pages load up to three recent messages after open, outside the snippet. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.23.2': [
        'Live Telemetry keeps the small graph clear. Total, Ads, Stats, Compare, Landscape, Export, and the earlier and later buttons live on the full graph, in two rows with a filled state when Total, Ads, or Compare is on. Community Monitor uses the commuter bubble, the name, and the version button. Suggestions, an image address, and the https field sit behind +. Message options open above the composer. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.23.1': [
        'A scheduled-alert write that Firebase refuses names the RTDB path, so the next mail says notices or notices_scheduled. Community opens with the unread line at the top, or on the newest messages when nothing is unread. A send paints that message and stays on it until the request settles. The user graph has a Total button that adds up the hours, days, or weeks on screen, and the spreadsheet uses that same line. Total turns off when the range changes. Empty future hours stay empty. Deploy firebase-database.rules.json if the live rules are still behind this file. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.22.1': [
        'A community notice card for /og/a/.../4 paints that poster. It was painting the first image on the notice. The preview worker already returned the numbered photo. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.21.2': [
        'Community shows the operator version chip beside the name, a Sending toast on each post, a short ease to the message you just sent, and a short ease when you open a quote. Action toasts can repeat. User Accounts counts every account and loads older pages with See more. Maintenance icon and colour use the custom menu, with the icon drawn on each row. Fare correction cards are shorter. Community, inbox, and alert reaction sheets pull down to close. Schedule Data QA runs hourly and turns the header red when the stored scan has errors. A successful routing_fails upload stays a flow line. A probe timer says timed out. A hung fetch stops at its own timer. The cache matrix notes when the edge schedule is older than Firebase. Deploy firebase-database.rules.json so schedule_qa_status can be written. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.21.1': [
        'Alerts header is z-20, above the feed. Pin and Delete hang under that header and were painting behind the cards because the feed is also a stacking context at z-1. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.20.3': [
        'Monthly Mon-Sat passes are Z1 R215, Z2 R266, Z3 R291, Z4 R322 from 1 December 2026. Singles, returns, and weeklies stay on the August 2025 table. Zone km bands stay 1-15, 16-40, 41-135, over 135. Guide, Ticket Prices, SEO fare tables, and Co-Pilot say a further increase covering all ticket types is expected no earlier than 1 April 2027. Irene grids drop station rows with no time on an Irene train before a Kempton column is copied on, so blank spreadsheet stops such as Kempton Park and Olifantsfontein stay off the Irene sheet. KEMP still marks a train that continues past Irene or starts at Kempton Park. Scheduled alerts: notices, notices_meta, notices_scheduled, polls/_meta, and notices_scheduler_status allow nexttrain-telemetry@metrorail-next-train.iam.gserviceaccount.com, because the worker claim write was 401 Permission denied and only the Scheduled tab posted. The hourly GitHub poke exits when the worker reports failed jobs. Deploy firebase-database.rules.json. What\'s New covers monthly fares and the Irene timetable. forceShow stays false.',
    ],
    'V10_11.20.2': [
        'New community messages raise the bottom-bar badge while the board, planner, or map is open. The check runs about every 20 seconds, and a failed read keeps the last count. The hidden room list stays as it is during that check. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.20.1': [
        'A person opened from Community Monitor, Feedback, or User Trust is the same contact when the account lists that device, the device points at that account, or the feedback was sent with that account or its email. The feedback count, alias, route, and trip plans follow that link. Changing a display name keeps the previous name on the account. Deleting the live profile keeps the name, earlier names, email, and alias on the deletion record. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.19.4': [
        'Community keeps each bubble in place when a reaction, a name, or a profile colour arrives. The list scrolls once when the room opens: the latest message for a new reader, or the unread line for someone who has been here before. A later update stays still unless they are already on the latest message. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.19.3': [
        'Community leaves a grey message grey when a reaction or a name refresh paints the room. The unread count stays for 45 seconds. A community message link pasted into another room or an alert shows the message text, and a tap opens that message. No picture on that card. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.19.2': [
        'Community opens from the messages saved on this phone, then syncs. Unread messages start under a count. That count leaves after 8 seconds, and when the room is left. The list stays on the message that was on screen. The seen cursor stays on the phone, and the account cursor still updates on users/{uid}/community_seen. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.19.1': [
        'Closing the keyboard leaves the community composer. Two photos on one message sit side by side, and a photo keeps a frame while it loads. The attach sheet closes from a tap outside it, and after a photo or link is added. Deleting a message lets that same text be sent again. A link card leaves the composer when the message is posted. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.17.2': [
        'A community photo uses its own height, and swiping it shows the other photos in that chat. An alert link in Community or Feedback Hub opens as a notice card, and an ended notice stays on the card. Co-Pilot drops a poll thank-you unless the alert is a poll, and a quoted or linked alert sends its picture, PDF, and text, including one that has ended. User Accounts shows the count, region bars, and filters in the Trip Plans layout, with points, a WhatsApp number from past feedback, and a trip-plan mark under the sign-in icon. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.17.1': [
        'On iPhone the keyboard pans the page. The composer now docks to that pan, and a layout that already shrank does not lift the field a second time. Android still uses the gap test. A tap on a Feedback Hub reaction opens who reacted. Holding the message still opens the emoji tray. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.16.4': [
        'Live Telemetry asks Google for the six headlines and the graph together again, keeps that finished reply for 30 seconds, and the next open returns it. A report is allowed to finish. One rejected report leaves the others in place. The phone asks again every 10 seconds. Ads, Sentry, and the regional cards are unchanged. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.16.3': [
        'Editing a Feedback Hub reply or a community message keeps the blank lines. Play sits above Guide on the community composer. A community draft says what the sheet shows before it points at a desk. Co-Pilot thanks someone for a poll only when the alert is a poll, and a quoted alert sends its picture, PDF, and text. Live Telemetry answers with the last good numbers immediately and refreshes Google after that. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.16.2': [
        'Deleting a community message leaves edit mode, and saving a message that is already gone returns the button to Post so the text can be sent as a new message. The suggestion card has a close control and closes when that room is left. An operator can mark a message unread. The room cursor moves to just before that message in users/{uid}/community_seen and admin_state/{uid}/community_seen, which those rules already allow. The open room does not stamp it read again until another room is opened. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.16.1': [
        'A shared timetable still becomes the saved route. A first visit from a trip, a community message, or an alert opens that link immediately. Welcome appears when they leave that tab, and the tab they chose opens after they pick a region and route. A return visit keeps the saved route. Trip preview pictures encode spaces so Facebook can load the thumbnail. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.9': [
        'A shared timetable still becomes the saved route. A first visit from a trip, a community message, an alert, or any other link opens the welcome screen so the commuter picks a region and route, then the link opens. A return visit keeps the saved route and opens the link. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.8': [
        'Facebook, Instagram, Messenger, and Line keep the bottom nav in the visible area. A host toolbar no longer counts as the keyboard, and the nav fade cannot stay invisible. A shared timetable becomes the saved route. A first visit from a trip, a community message, or an alert saves that line and skips Welcome. A return visit keeps the saved route and opens the link. SEO Open in Next Train still does not replace a saved route. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.7': [
        'Full train sheets title-case every stop, including Pretoria North, Pretoria West, and Waltloo. The in-app timetable and the downloaded sheet keep every stop in capitals, including Waltloo. Co-Pilot shows the pause, play, and restart tray on the draft, and the draft-ready line sits under Send. Community and Feedback names use darker inks on a light theme and lighter inks on a dark theme, and the letter disc is tinted so it does not match the wallpaper. User lookup and the short user sheet use the same card, activity tiles, and actions. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.6': [
        'The read-aloud bar closes when Developer Mode returns to its home, when the clip ends, and from its own close control. Voice and pause use the same menus as the other operator lists. Test voice plays the choices on screen before they are saved. Additional prompt, knowledge, feedback style, and community style open in a full editor that stays above the keyboard and scrolls. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.5': [
        'System Controls has Admin preferences, collapsed until opened. It holds the shared Co-Pilot note, a shared knowledge base, a feedback reply style, and a community reply style. Community drafts do not summarise the message and do not close with Thank you for using Next Train. Each operator can save their own Chirp 3 HD voice, speed, volume, and pause. Play shows a bar with pause, play, and restart, and a toast while the voice is preparing. Co-Pilot, Community, and Community Monitor can read a draft aloud. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.4': [
        'Community read-aloud is a speaker icon in the selection header, and only for an operator. The Feedback Hub reaction tray closes when Dev Mode closes, when the tab changes, and when the press is outside the tray. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.3': [
        'The station list fills from the line already on the phone before the region index and map pins. A painted timetable stays when lastUpdated or the cache edge does not answer, and an open phone waits 20 minutes before the next killswitch, exclusion, disruption, and timetable stamp read. The 60 second NUKE watch is unchanged. An operator can rewrite their own community message. The bubble is not marked edited. Alert link cards keep the large picture, including a tap-to-load frame when pictures wait, and hex characters in the description decode. Hold a Feedback Hub message or a community message to play it. Play is operator-only. Chirp 3 HD runs on the reply worker after the allowlisted sign-in, with an hourly and daily character cap and a saved copy so a replay is not billed again. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.2': [
        'Station pages label every shared-corridor train. Toward one terminus each row says From its outer end, including the first corridor. A short working still says To its real last stop. Trains leaving toward different ends share one list, headed with two names and & more when a third end exists. About this station is one sentence per paragraph. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.15.1': [
        'Community names next to each other use distant colours. The Community tab badge counts chats with new messages. Community Monitor clears a room for the operator who answered last, from the app or from the monitor. Alert previews treat a www address and the same address as one card, and each remaining card in the operator preview has its own remove button. User lookup and the accounts list show the recorded app version. Grid Column Order uses the premium menus, a shorter station column, and compact time buttons. Long Dev Hub introductions sit behind an i. Force schedule type drops dates that have passed and turns off a force whose dates are all past. Community Monitor bubbles and the reply box match the Community tab. A build card with a route and no station says No station selected. A verified email shows Email verified and hides the verify card. New passwords need 8 characters, a letter, and a number. Too many sign-in attempts says to wait and try again. Station pages merge shared-corridor trains toward the same hub, with To and From pills, and keep separate lists toward different outer ends. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.14.3': [
        'Community and Feedback Hub leave Next Train links as links. An external address shows its preview in the composer, and the author can remove that card before sending. A station name on the trip map stays dark on the white label in every colour pack. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.14.2': [
        'Community disclaimer names the room, says messages are from commuters and are not Next Train or PRASA notices, and points to Options then Account for the name and photo. Privacy Policy opens from that card. Community and Feedback Hub show the same photos, GIFs, video previews, and PDFs as Alerts. A fare correction keeps the ticket photo on the sheet while it uploads and after it is saved. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.14.1': [
        'PRETORIA WEST and PRETORIA NORTH can be picked on the home board, the trip planner, and the other station lists. The timetable key is unchanged. Remove completely no longer stops on the worker permission error. It deletes the message with the operator sign-in. A community name shows the build, such as Johannes T and V10_11.14.1, only for an operator. The build opens the same card as Feedback Hub, with the default route, the station, and the handset. Commuters do not see that. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.11': [
        'Download names end with the epoch, so saving the same photo or export again is a new file and the phone does not ask Download file again. A photo saves as next-train_<epoch>.jpg. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.10': [
        'Download on an alert photo, a community photo, and a Feedback Hub photo saves the file in the background. It does not open the share sheet. The timetable save does the same, and Share on that toast is still the share. Feedback Hub bubbles use the community bubble: no pointer tail, the same width, and a photo sits in the picture row. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.9': [
        'Alert share links such as /og/a/ are served by the preview worker again, so WhatsApp can read the notice instead of the site 404. Saving a timetable or an alert photo hands the file to the phone share sheet instead of opening a blob address. Live Telemetry keeps a stored 7-day, 30-day, all-time, and graph result for ten minutes, asks a slow Google report once, and does not paint ERR over a number it already has. Publish the telemetry worker. The preview worker is already published. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.8': [
        'Live Telemetry 7-day, 30-day, all-time, and the graph said ERR because a 6 second cutoff aborted the same Google reports that used to return numbers, and that failed reply was kept for two minutes. Those cards are one-row reports again, a slow report gets a second try, and an ERR reply is not kept. Publish the telemetry worker. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.7': [
        'Live Telemetry 7-day, 30-day, and all-time cards said ERR because Google rejected a users-only date range. Those three now ask for a daily breakdown and use Google\'s deduplicated total. Publish the telemetry worker for the cards to fill in. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.6': [
        'Live Telemetry was sitting on Wait because the worker held the whole reply until every Google report finished, and a failed reply still said Wait with Loading Graph. Each report now stops after a few seconds, a finished reply is kept for two minutes, and a failed load says ERR instead of Wait. Station lists say PRETORIA WEST and PRETORIA NORTH, in capitals like the other stops. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.5': [
        'Live Telemetry showed ERR on every GA4 card because one rejected Google query threw away the rest. The last 5 minutes card now asks for a minute range, a failed query leaves the other cards as numbers, and the error is written under the cards. Publish the telemetry worker for that to reach Live Telemetry. Station lists, the timetable, the planner, and the map say Pretoria North and Pretoria West instead of Pretoria-N and Pretoria Wes. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.4': [
        'Copy on an alert, a community message, and a Feedback Hub message is hidden when there is no caption. When there is text, Copy copies it, says Copied, and clears the highlight. Tapping a quoted community message scrolls to that message and flashes it. Community in System Controls opens collapsed, the same as the other sections. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.3': [
        'A device back press clears a highlighted community message, and a highlighted Feedback Hub message, before it leaves the room. A community message stores the closest station, and operators see it on the name, such as Asyria M - Pretoria (Auto). Commuter Feedback writes the route and that station as JHB ↔ Naledi | Pretoria (Auto), on the person and on the version card. The feedback alias follows the name they show on Community. Joined is the earlier of the first anonymous visit and the account, the account date is kept separately, and the older user id stays on the phone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.2': [
        'Sending a community reply clears the quote above the box as soon as the message is staged, and puts the quote back if the send fails. A tap outside the reaction tray closes it. A tap on the who-reacted list keeps that list and closes the tray, and closing the list closes the tray too. Planner departure options keep the times on the left and the length and changes on the right, without the wait. The alerts bell starts as the idle disc, so it does not flash red before notices load. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.13.1': [
        'Community Monitor can mark a message read or unread, asks before Hide, and replies from the thread with Suggest, Guide, and Post. Opening a room scrolls to the new messages. The thread uses the community wallpaper. A reaction clears the alert selection and the selection header. A community bubble keeps its width when the keyboard opens. The black box keeps a cache probe message, a GA4 error, and how fast the board painted, separate from the config tail. Config reads wait five minutes on the same region unless the load is forced, and the killswitch is fetched once a minute. A GA4 error is not cached for two minutes. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.15': [
        'Community photos go in the nexttrain-community-images bucket. Alert photos stay in nexttrain-alert-images. A photo on a community message is uploaded there, and a pasted image address is copied there before the message is saved. A catalog poster stays on the site. Deploy the community worker so the new bucket is created. A phone that blocks localStorage no longer throws while a room loads. Sentry ignores Script error, plus xbrowser and swbrowser. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.14': [
        'Disclaimer is a pill on the left of the community room line. Who is here sits on the right. The note is three short paragraphs: what people share, that Next Train is independent of PRASA, and that the chat is for commuters to update each other. The route list fades at the bottom while more routes are below. Guide this reply is a short card, and Guide sits above Post after a draft. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.13': [
        'The community room line says Disclaimer on the right, with a dotted underline. It still opens the note that Next Train is independent of PRASA. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.12': [
        'Sharing an alert or a community message sends the link alone. The message text stays on Copy. Deleting a community message asks first, including Remove completely and Deleted by an Admin. Cancel leaves the message. Who is here sits on the left of the room line, and Not part of PRASA on the right opens a short note that Next Train is independent. A pasted trip button, such as Belle Ombre to Mamelodi Gardens, takes the tap by itself and does not dim or select the bubble. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.11': [
        'A community message still stops at 4000 characters. Within 400 of that, the composer shows how many characters are left, in the same spot as the messages-left line. Over the cap, Post does not send, so a cut-off copy cannot become a second message. The Community label is gone. Who is here sits under the route name. The room header and the selected-message header are the same height. Your own selection is delete, copy, share. Someone else\'s is report, copy, share. The three-dot menu closes the reaction tray and keeps the message selected. Suggest reply stays on that menu. Guide this reply appears only after a draft, as a small button. Other people\'s bubbles start further left on a slightly smaller avatar. Feedback Hub uses the same wallpaper wash as Community. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.10': [
        'A community message is stored whole up to 4000 characters. The bubble folds at 764 characters, the same first window as an alert, and See more reveals another window each tap. A paste longer than 4000 stays in the box and is not sent. The community wallpaper is a little darker so the bubbles read. Alerts wallpaper is unchanged. Deploy the community worker and Firebase rules so the 4000 cap is what the server accepts. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.9': [
        'A community message over the limit is not cut off and saved. The whole text stays in the box, and the screen says nothing was sent. If a short copy was already saved, the rest stays in the box instead of going out as a second message. Passenger messages can be 364 characters and operator messages 1300, both 30 percent higher. Deploy the community worker and Firebase rules so the higher limits are what the server accepts. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.8': [
        'On a wide screen the community reactions list sits in the app column, on the bottom bar. It no longer opens on the left edge of the window. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.7': [
        'Holding a community message no longer shifts the thread. The selection bar covers the route header instead of replacing it. A bubble grows with the text, up to most of the row, and a short line stays narrow. A second tap cannot send the same reply twice. A reply that did not save is put back in the box instead of looking sent. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.6': [
        'The bottom bar highlight follows the screen that is open. Back from the map returns to the board. Community bubbles keep their width when the keyboard opens, and the last one sits above the composer. Sent messages use a double tick. Reactions sit on the outer edge, left for other people and right for your own. Pulling the reaction list closed slides it behind the blue bar. Suggest reply answers only the message you held, or the latest passenger message, and does not reply to the rest of the room. Sitemap lastmod regenerated for the current routes and stations. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.5': [
        'Grid Column Order paints the same timetable as the app. Hold a train column and drag it. Add or delete a train, clear one stop, or set the first station: the rest of that column follows the other trains. Monte Vista and Maitland stay on Western Cape sheets only. Save times writes that sheet to Firebase. The loading telemetry toast closes with Dev Mode. A long community draft scrolls inside the box, and the quote sits on the input rather than over Post. Operators get Suggest reply and Guide this reply on the community composer. A first visit that opens the map and taps Back lands on the welcome screen. A saved route still returns to that region page. Map gold hash updated for the Back target only. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.4': [
        'Community and Feedback Hub bubbles keep the flat corner at the top, beside the avatar. Own messages are flat at the top right. The Feedback Hub tail moved up with that corner. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.3': [
        'A community photo on its own fills the message, edge to edge, and a tap opens the same full-screen viewer as an alert, with download and close. It no longer opens the image host, so the address bar does not show supaimg or imagebb. Saving a picture from a host that blocks the page goes through the community worker at /media/file. That worker deploys from this push. The Play Store dialog that says Google Play is enabled is Play Console Automatic protection inside za.co.nexttrain.app, not a broken asset links file. The address bar staying hidden means the links are already verified. Turning Automatic protection off and shipping a new Android build is what stops that dialog. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.2': [
        'Core Web Vitals, part two. A first-time visitor is no longer restarted a few seconds after the app loads: with no older copy of the app on the phone, the current killswitch is recorded as already applied. Returning phones, an interrupted NUKE and a newer killswitch still clean up and restart as before, and the black box logs "NUKE skipped on a first visit" when the skip happens. The critical Alerts auto-open now waits until the phone is idle and a second has passed since the last tap (at most eight extra seconds), so it no longer lands under a commuter\'s first taps. Shared Alerts links still open straight away. The deferred Firebase sign-in and start-up module steps are written up in docs/CWV-NEXT-STEPS.md, not shipped. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.12.1': [
        'Home page Core Web Vitals. A returning commuter\'s board no longer jumps on start-up: the bottom-bar padding and the compact header are set before the board draws, and the empty board cards already have the height of a departure card. There is less main-thread work between taps: the clock no longer re-measures the day label every second, route labels refit only when they change, and the advert watcher scans the page once per burst instead of five or more times. Advert gold hashes follow the new watcher. After the production deploy, press Validate fix on the Search Console Core Web Vitals report. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.14': [
        'On the guest account page, Sign in sits under the sign-in line, and Passenger type no longer has the fare-estimates line so it lines up with Points. The community reactions sheet closes when you leave Community. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.13': [
        'The De Wildt weekday grid effective 16 November 2026 is in the timetable catalogue, both directions on one sheet, labelled Weekday both ways grid, 16 Nov 2026, so an admin can post it. The guest account line says Sign in to sync and unlock features. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.12': [
        'The community reactions sheet sits on the bottom bar, with no gap above it. Each photo on an alert has its own link, /1 and /2 and so on, and opening that link opens that photo. Sharing a community message names who posted it. Copy on an alert with no words is greyed out. Deploy the nexttrain-og worker so the preview card uses the name and the photo. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.11': [
        'The community reactions sheet stops above the bottom bar, so that bar stays its own colour. The grey face on that sheet opens the reaction choices. An admin attach on Community is the Feedback Hub paperclip, and it opens the poster and link sheet. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.10': [
        'A saved Community name such as Enock LK stays Enock LK on a reaction. A shared community message rings that bubble, and the room scrolls inside the tab so the page does not grow a blank under the composer. The Community field is the same two-row curve as Feedback Hub. With the keyboard open, the wallpaper stays put and the latest messages sit above the keys. The shell is not shortened, so the blank slab under the composer stays gone. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.9': [
        'The Community composer sits on the same wallpaper as Feedback Hub, so the area around the message field is not a white bar. Feedback Hub uses the Community bubble, name, and avatar. A run of your own messages shows You once. An admin reply uses that admin\'s account name and Community photo, so Enock LK stays Enock LK. One person has one reaction. A commuter reaction on an admin message badges that message and leaves the thread in Archives. Opening the thread clears the badge. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.8': [
        'Reset this App still clears this phone, and it keeps which admin replies in Feedback Hub were already opened. A reply that was viewed does not come back as new. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.7': [
        'A community long-press highlights that message with the same shape as the bubble, and puts the reaction tray just above the finger. A selected alert uses that same wash on the card. The tray cannot be selected as text. Tapping away clears the message, the tray, and the header together. A guest opens the same Account page, with a sign-in note where the name would be and Sign in where Edit profile is. Signing out stays on that page and keeps this phone\'s settings. A shared alert, community message, live train, timetable, or trip opens that item first. A saved region and route stay as they were. A new visitor sees Welcome only after leaving that screen. Alerts still show reaction totals to everyone. When a signed-in rider reacts, an admin also sees that rider. Deploy Firebase rules so those names can be saved. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.6': [
        'Community reactions open the bottom sheet. It lists each person with their avatar, name, and reaction, plus the reaction totals. Swipe down or Back closes it. The Alerts reactions sheet is unchanged. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.5': [
        'Community reactions are a small tray beside the message, so the header stays usable. Closing that tray, or reacting, clears the selection. Report and Delete sit on the header. A rider cannot report their own message, and can delete only their own. The three-dot menu is admin only. Alerts and Community share use the Share App icon. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.4': [
        'Copy on an alert uses the words only, so an image-only notice cannot freeze the phone. Full view has a download button for the picture or GIF already on screen. A PDF on an alert opens in the app after a tap, with scripting off, and is not fetched before that tap. Pull to refresh reloads the open Alerts list. A shared alert or community link opens that notice or message, including when the app was already open, and says when it is gone. The share address is /og/a or /og/c so the preview can name the update. Deploy the nexttrain-og worker for those previews. Creating an account keeps this phone\'s user id, and a later sign-in on another phone keeps that same user id. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.3': [
        'Alerts do not have Report. The header menu on an alert is Pin and Delete, and only for an admin session. Community can be switched off for every commuter, or left on and blocked for one region or one route. An admin session can still open it. The old enabled:false pilot config still does not hide the tab. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.2': [
        'Ad revenue and the telemetry graphs export the period on screen as a wide graph or as a spreadsheet of the date and the amount. Each graph has a landscape button, and the saved image uses that wide frame. Holding an alert or a community message puts Copy, Share, and a menu on the header. Report is in that menu. A shared link opens that notice or that message. Tapping a community reaction lists who reacted and keeps the reaction buttons. Community is a normal tab. System Controls can switch it off for commuters. An admin session can still open it. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.11.1': [
        'The Community badge waits until a signed-in account\'s seen cursors have loaded, so a restoring session does not show a count for messages already read. Opening Community clears only the room on screen, after that room has painted. Other rooms keep their counts. A sent message leaves the composer immediately, shows in the room with a clock, and the clock becomes a tick when the send is accepted. Live Telemetry stats compare the last 7 finished days with the 7 days before them, and a finished week or month with the one before it. Today, this week, and this month are left out of that comparison. Deploy the telemetry worker so the daily series includes the 14th finished day. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.15': [
        'Live Telemetry revenue and the $4 CPM deal convert to rands from an open US dollar rate (Frankfurter, then open.er-api). Tap again to return to dollars. Ads on the user graph draws viewable impressions for the same days, weeks, or months. Stats opens the growth, the change, and the viewability rate for that view, and exports with the chart. The impressions graph opens full screen. A dismissible toast stays up while telemetry is loading and clears when the fetch succeeds. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.14': [
        'Live telemetry has an Ad revenue block. The Clever script id stays in the Worker secret CLEVER_SCRIPT_ID. A search can start at the first hit. Ranges longer than 3 months are stitched on the Worker and drawn with the existing telemetry graph. A pasted Next Train planner, timetable, or live-train link in Community, Feedback, and the admin inbox becomes a short chip. A live chip opens the Map tab only while that train is still being shared, including when Map is off for that person or route. A stopped train does not open Map. Admins can still post other https links. Account cards keep both ends of the route on one row. Trains near you opens from the bottom, at the same height. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.13': [
        'The first-visit map region grid uses the welcome sheet: white page, blue glow, app mark, and raised tiles. Back is the chevron. The choice itself is unchanged. GitHub Pages preview deploy for V10_11.10.12 timed out while GitHub was still syncing files. The Astro build succeeded and Cloudflare Pages deployed. That timeout is not a map code failure. forceShow stays false.',
    ],
    'V10_11.10.12': [
        'A bare network map with no saved region, no ?region=, and no region already chosen this visit shows a 2 by 2 province grid and does not draw Gauteng. It does not write userRegion until a province is tapped. Back on that grid stays Back to Next Train, so a first visit opens the welcome screen. The general routes index is not the Back target: the control is already the app door, and a chosen region still returns to that region\'s timetable page. A saved region, ?region=, the in-app map tab, and a station preview are unchanged. The in-app tab and a station preview still fall back to GP in memory only, and that fallback is not saved. forceShow stays false.',
    ],
    'V10_11.10.11': [
        'Swiping across alert pictures keeps the next picture in the frame while the finger moves, the same way the home tabs slide. The stage no longer goes black and then loads. Service alert, Transit Incident Manager, Feedback, and the other admin text fields use a field fill that sits off the hub background, in light and dark. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.10': [
        'The account screen parks the side menu before it opens, so Welcome back no longer flashes that menu. A swipe on the account screen does not open it either. Build notes link a frozen lab preview when one is saved. A deployment address is eight hex characters and does not move. A branch preview is not used. A build that was not released says so, and still offers the operator preview when that frozen address exists. Community Monitor unread skips the signed-in operator\'s own posts and replies. Another operator\'s message still counts. A service alert hides the small poster preview when that picture is already in the message. The small preview stays when the poster is only selected. A GIF in Alerts, Community, and Feedback plays three times, then rests on the frame it reached, with a replay control in the middle. Media and Upload a photo take up to 10 pictures, including a GIF. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.9': [
        'Community Monitor reads the newest stored post when a route has no activity index, so an older room such as Hercules to Koedoespoort still shows its message and time. That missing index row is written back. Route, delay, live share, account, ban, and train-order cards use the same sheet layout as Feedback. Live sharing and the other admin lists scroll with the page. The grey block under the session list is gone. Lookup no longer fails on accountEmailRaw before initialization. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.8': [
        'Community avatars use the first letter of the display name in that person\'s existing colour, taken from their account id. A name with no letter gets a small disc in that colour. The shared person emoji is gone. A profile photo still shows only when the rider has opted in. A display name change is written to public_profile on sign-in, on save, and when Community opens. Older messages use that current name, or the newest name already seen for that person when the profile has no name yet. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.7': [
        'Back from a Community Monitor route returns to the route list. It no longer drops out to the Dev Mode grid. Pull to refresh waits for a longer pull. An empty circle closes as the finger moves and completes at the threshold. Suggest reply leaves the community composer and sits on the admin hold menu. That draft sends the past 24 hours of the room and marks the held message as the priority. User Accounts asks the community worker for the Google or Facebook name on the Auth record, and also stores that name on the next sign-in. Until that name is available the card shows the email name, beside the display name. Gender and age are shown only when a record already has them. Google sign-in does not include them, and we do not ask. Feedback None has a plus that starts a message. Sign-in and create-account errors mention Forgot password. A community points chip uses the highest total already seen for that person, including a later message, so an older post stored as 0 still shows the real total. An admin view of that higher number asks the community worker to save it on public_profile. Deploy that worker so /community/points-seen is live. No gender collection. forceShow stays false.',
    ],
    'V10_11.10.6': [
        'A picture waiting for a tap shows a small blurred preview and the real file size. New posts store that preview with the notice. Older photos, including ImageBB and R2, use GET /media/preview on the community worker, which returns a tiny JPEG and the byte count. Deploy that worker so phones already showing a notice can blur it. The alert poster list has Posters and Timetables. Timetables follow the board route order, Johannesburg written in full, and a tap opens the sheet. Add to this alert posts the /images/schedules path. Fare adjustment, the commuter mass meeting, Germiston-Leralla ballast, and Phelophepa health are removed from the catalogue. forceShow stays false.',
    ],
    'V10_11.10.5': [
        'A community unread badge stays until that session opens the route. A first visit no longer stamps every room as seen. A signed-in account stores users/{uid}/community_seen so another signed-in session on the same account starts clear. A signed-out phone uses only its own cursor. A newer post, or a reply on a post in the newest page, raises the badge again. The open room still clears immediately. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.4': [
        'Data saving labels the web-address card Link Previews. The stored choice is unchanged. Community Monitor drops the second route title, fills the beige chat, and moves Hide, Remove, Deleted by an Admin, and Shadow ban into Options. Linked device ids sit in a collapsed row. Admin panels with tabs swipe between those tabs. An accepted community message writes one public points total from the community worker. The bubble reads that total. A stored 0 on an older message is not shown when the public total is missing. Private marks still upload only when that ledger changes, and that upload does not replace a higher public total. Name colours in one chat reading stay on the same person, including a quote. Picture tap still uses the Photo outline. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.3': [
        'Dev Hub badges wait until the schedule stamp check and download already running on this phone have finished, then read Firebase. They still use the shallow community_activity key list and a short page per route, four routes at a time. Community Monitor uses that same page (newest 20) instead of the whole tree. Unread on a route therefore stops at 20. Opening a route does not write older messages back into the index when that page is full. A commuter profile still reads the full activity tree. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.10.2': [
        'Data saving is a signed-in Account page, next to Notifications. It starts off: pictures load on their own, link cards stay on, and profile photos stay on. Only when I tap waits for a tap before a new picture download. A poster already in the alert image cache, or a picture this phone has already shown, still paints with no download chip. Link cards off skips the card and the lookup. Profile photos off skips the photo and keeps the existing placeholder. The timetable is unchanged. The map still loads its picture when that map is opened. forceShow stays false.',
    ],
    'V10_11.10.1': [
        'Media and Upload a photo take up to four photos in one pick. The notice stores each photo in the text as well as the poster list, so phones already on V10_11.09.2 still show all four. A catalog poster does not push one of those photos off that older screen. The photo address has no token. Posting still uses the operator sign-in the alert post already requires. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.09.6': [
        'Community route names use Johannesburg when the pill or the open list can hold it on one line, and JHB when it would wrap. Opening a room no longer downloads that room\'s posts a second time, and reactions are read per visible message instead of the whole reactions tree. Unread checks stay at a minute on Community and slow to three minutes on the other tabs. Public names refresh every 10 minutes. Alert photos upload to Cloudflare R2 from Upload a photo on the channel poster, and from Insert Media. The file is served by the community worker. Deploy that worker so the nexttrain-alert-images bucket is created and the upload route is live. A photo address is https://nexttrain-community.enock.workers.dev/alerts/. Campus networks that block workers.dev will not show that photo until a custom host is added. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.09.5': [
        'Community Monitor pages the full message log. Earlier messages loads the previous 80, and the phone still listens to the newest 80. The hourly job no longer deletes older messages. Reports sits between Group chats and Reviews. A report shows who sent it and who wrote the message. Safe leaves the message up and clears the report. Hide message and Shadow ban author stay on the card. Account cards show Google or Email at the top right. Region, sign-in, and route use the in-app dropdown. Lookup and the user sheet use grouped rows. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.09.4': [
        'A passenger can delete their own community message. The bubble then says Deleted message. A quote made while it was still up keeps that quoted text. An operator chooses Remove, which takes the bubble away, or Deleted by an Admin. Community rooms keep the latest 80 messages instead of dropping everything after 24 hours. The hourly trim reads route keys and a short page of older messages, not the whole community tree. Passengers stay on the existing send limit. Operators can attach up to 4 image addresses, a service alert poster, or one https link. Alerts can carry 10 posters. Suggest reply on the community composer is operator-only and drafts into the box. Pull to refresh works on Next Train, Trip Planner, and Community, and stays off Map and Options. It follows the list that is actually scrolling, and the hint no longer sits inside that list. Deploy the community Worker so deletes, operator links, and the 80-message trim run. Deploy firebase-database.rules.json so a passenger cannot attach a link and an operator reply longer than 280 characters can be saved if the Worker is unavailable. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.09.3': [
        'Opening a community room clears that room\'s unread count straight away, including when the latest messages are still below the screen. The room opens on the latest message. Community Monitor scrolls its introduction and search away, and a route opens as a full conversation with the latest message at the bottom. Community bubbles use the rider\'s latest points, and a photo stays hidden once they turn Show my photo next to my name off. Account, Lookup, Bans, and Deletions sit in that order. The account list shows the total, and a Gauteng filter shows the Gauteng total. The main tabs follow a finger and can rest between two tabs. Lookup can quietly raise how many community messages an account may send in 30 minutes. Deploy firebase-database.rules.json so the public points and the higher limit can be saved, and deploy the community Worker so the higher limit is not cut back to four a minute. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.09.2': [
        'Planner fare accuracy counts confirmed quotes and quotes still waiting. Refuted prices sit in their own accordion and stay out of the percentage. Correct quotes move into Saved corrections, and the open list is only the incorrect ones. Community hides the messages-left control until 3 remain. Account points and badges follow the features open for that person. Grid column order uses the route ends and the same controls as the rest of the hub. Live telemetry keeps the last numbers and waits longer before it says Wait. Force schedule type sits in Holiday Notices. The default ban mode sits on the Bans tab of User Accounts & Bans. Deploy the telemetry Worker so the longer cache reaches phones. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.09.1': [
        'Accounts fills the screen and can be filtered by name, region, route, and sign-in. The full name stays on the card. Regional breakdown can step back through earlier Johannesburg days, up to 35 days. Community shows the remaining messages as a dotted control that explains the try-out limit. The Irene timetable says a Kempton train starts at Kempton Park when the sheet runs toward Pretoria, and continues to Kempton Park when the sheet runs toward Irene. Route sheets sit inside Special Event Route. Notifications and Appearance no longer carry the save-as-you-switch line. Deploy the telemetry Worker so previous days load, and deploy firebase-database.rules.json so region and route can be stored on the account directory. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.18': [
        'Feedback Hub messages store the station selected on the Next Train home board. Build notes then read Pretoria ↔ Pienaarspoort · Pretoria (Auto), or (man) when the station was picked from the list. A message already saved without a station stays on the route line. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.17': [
        'Route sheets: Sunday and Special are per line. A _Sun tab is used on Sundays when that route is ticked. A _Special tab is used on the dates you list, or every day if the date box is empty. Other routes stay on their normal day. A ticked route whose tab has no times keeps the normal sheet. Spreadsheet sync picks up tabs ending in _Sun or _Special after that region Apps Script is updated. Deploy firebase-database.rules.json so commuters can read config/route_sheets. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.16': [
        'Sunday No service uses the Saturday Schedule capsule: same offset, padding, radius, and wash. Only the ink is amber. No extra border or heavier fill. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.15': [
        'Build notes name the selected station as Pretoria (man) or Lenz (Auto). Manual station without a name is gone. The regional overlapping-report warning hides once the telemetry Worker returns an exact device split. A provisional train shows Prov in the timetable and on the saved sheet, in the same slot as KEMP, and a tap opens the advisory. Sunday No service uses the Saturday Schedule capsule, in amber, on light and dark headers. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.14': [
        'Regional breakdown counts each reporting device once, under the app region selected most recently today, Johannesburg time. The four cards add up. Analytics people today stays separate because older builds have not reported yet. Sentry today shows whether Sentry is unconfigured, failed, or genuinely at zero. The 24h list under it is the Firebase app diagnostic record, not a Sentry estimate. Feedback handset, network, signal, and screen size sit under the route line in Build notes. A one-letter handset token is left off. A trip-map station dot opens the station name. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.13': [
        'Departure rows no longer say Earlier or Later. A planner train name uses a dotted underline. A reply to an advisory wraps a long link inside the quote. Feedback Hub wraps long links and long unbroken text in a message. Add attachment sits in the corner of the details box, not as its own field. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.12': [
        'Planner departure list stays open. Each row is the 24-hour times, then the trip length and Direct, 1 change, or 2 changes. A long wait is named on that second line. Trains that already left are marked Earlier. Total time uses the same blue as the departs countdown. Depart and arrive on the result use 24-hour times. A trip with two changes is no longer called a bridge trip. Check for Updates says you are on the latest version when nothing newer is published, and only says an update is opening when one is. The top strip can be amber, green, or blue, and the icon can be a wrench, info, bell, alert, check, or none. Missing icon and colour stay the amber wrench. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.11': [
        'User sheet is one column. A long route or fare wraps on its own row. Swiping the trip fare sheet down keeps the card off screen while the overlay hides, so the empty sheet does not slide back up. Planner fare corrections have a Saved corrections section for quotes marked right and for accepted corrections. Approving an incorrect single writes that rand, at the peak or off-peak the operator set, into the price everyone sees. Return, weekly, and monthly stay off that live single price. Saving a classification updates the fare accuracy percentage. The fares list shows the curved kilometres only. Fail cards keep each app version inside the card, with a gap between them. Fare vote rules allow an operator to save a classification. Deploy the rules before Save will stick. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.10': [
        'Planner telemetry Top corridors is one row per origin and destination. Weekday and Saturday of the same pair, and a station name with or without STATION, used to show as two rows. Users are a union and hits add up. The trip cards stay split by day. A guest who posts or replies on Community gets a prompt first. Create account opens Welcome to Next Train. Sign in opens Welcome back. The text they typed stays in the composer so they can send it after they create and verify the account. Live train sharing still walks the checks, then asks for the same account at the publish step. A GPS heartbeat does not ask again. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.9': [
        'Account hub: the Haptic row uses the same blue icon well as Notifications and Appearance, and the label starts on the same line. Welcome to Next Train says a free account opens more features. Experimental features can be limited to signed-in Next Train accounts, per feature. Guests stay out. Operators and a device beta grant still open it. Community empty line invites a heads-up or a question. A live share asks for a high-accuracy GPS fix every 3 seconds and lets that read finish for up to 8 seconds, instead of aborting it at 2.8 seconds. The publish loop does not wait on the chip, and it does not pause while a read is still in flight. The 18 second grey window is unchanged. The tracking card speaks to the person sharing and to everyone else separately. Viewers get a shorter card and Join this share. Speed, heading, and GPS age stay on the sharer card. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.8': [
        'Signed-in Account is a short hub. Photo, name, and email open Edit profile, where the name, photo switch, and Save live. Points and Passenger type stay on the hub. Notifications and Appearance open their own pages. Notification types are switches that save immediately. Haptic feedback stays a switch on the hub. Terms and Privacy are rows. Sign out, Reset this App, and Delete account sit at the bottom, and only Delete is red. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.7': [
        'SEO station map: the map\'s top-left Back presses Close Map on the page around it, so the bar does not stay over the region schedule. The earlier watcher called close while the address was still #station-map, and that only went back in history, which left the bar up. Service alert severity menu stays the width of its button. A max-content menu was stretching the composer, and attached pictures with it. Map gold: map.astro Back handler. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.6': [
        'Advert gold change, owner request. The blank grey or black slab above the header was the Clever top ad still holding its 30% box while hidden. Opening the map or a modal and then locking the phone or switching apps hid the ad. Closing the map never showed it again, because that close changes no hash and the ad code only rechecked on resume. The ad hide now follows the map, tabs, and modals both ways. A hidden top ad also gives its slot back, so the board sits at the top. A live ad comes back on close without reloading. GOLD.json advert hashes updated and map-gold fast-forwarded. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.5': [
        'Operator track patch is the baked line for Durban to Winklespruit. It starts at Durban Yard. The export began 631 m north of that pin, so the stored line starts at the yard and keeps the rest of the trace. Station pins that had moved off the map config are back on that pin, on the map, on SEO station pages, and on the along-rail distance. Rail lines other than Winklespruit are unchanged. Duff\'s Road is unchanged. SEO Durban to Winklespruit is 34.6 km on the new line. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.4': [
        'Operator track patches are the baked lines for Durban to Cato Ridge, Eerste River to Du Toit, and Cape Town to Kraaifontein. Cato Ridge now starts at Durban Yard. The export began 564 m north of that pin, so the stored line starts at the yard and keeps the rest of the trace through Cato Ridge. Duff\'s Road is unchanged. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.3': [
        'nexttrain-edge no longer runs on /_astro or /icons. Those files were most of the 100,000 Worker requests a day. sw.js and app-version.json stay on the Worker with no-store. Observability is off on that Worker. Hashed-file Cache-Control moves to the zone Cache Rules. Until those rules are applied, GitHub Pages sends a 10-minute cache. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.2': [
        'Station pages for names that are on the sheet without times are indexable, so Verify URL parity no longer fails those 61 pages. A photo attached in a reply, an alert, or an incident is inserted once, and each picture has an x that removes it. Alerts crawl every link in the post. TikTok, Facebook, Instagram, Dailymotion, and Streamable watch links get a video preview, not only YouTube. Highlighting a URL and tapping URL turns that text into the link. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.07.1': [
        'A saved timetable force with dates is dropped on the device once that Johannesburg day is over, including when the phone is offline. A while-Active force stays until an online check sees it turned off. Version found, installed, and replaced lines go through the black box with the version numbers. Feedback stores the phone, Wi-Fi or mobile, captive, and weak, good, or excellent signal, and the thread shows that line. Explain this crash shows Reading and stops after 15 seconds. A long URL in the brief wraps inside the card. Accounts falls back to the user list when the directory read is refused. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.06.7': [
        'Email outreach puts paragraph breaks in as br tags, because Zoho Mail compose turns mailto newlines into one wall of text. Explain this crash uses the database key for that log, and when the written note is down it still reads the error, the preview, and the stack. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.06.6': [
        'Campus Wi-Fi: the schedule probe checks cache.nexttrain.co.za, workers.dev, Firebase, and jsDelivr together. A cache host that does not answer within 1.2s is skipped and Firebase is next. Route cache.nexttrain.co.za at the existing nexttrain-cache worker when you can. Qualified untimed sheet stops get the same station page, with the corridor and a no-times line, and they join the sitemap. A later dump that adds clocks keeps the slug. Admin exclusions can mark a train provisional (not a ban). A sheet cell 50%, PROVISIONAL, or NOT_GUARANTEED sets the same flag. Nothing is painted yet. Monte Vista stays on the sheet. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.06.5': [
        'Forced schedule: after the commuter accepts it, the device stores the day type and paints it on the next visit before the network. While a force is showing, the app rechecks config/schedule_override at most every 10 minutes, and a schedule reload does not add another read. Welcome, sign-in, and reset password hide the passenger type and appearance block. Modal close no longer vibrates. Back on the reaction counts sheet closes that sheet. User Trust gains an Accounts tab from account_directory (created accounts only). Deploy firebase-database.rules.json. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.06.4': [
        'Lab builds (PUBLIC_LAB_MODE, lab.nexttrain host, or the lab branch) ship no sitemap and stamp noindex, nofollow on every page, plus an X-Robots-Tag. A lab build fails if a sitemap file or an indexable page remains. Notice toasts use the notice title, never "Corridor notice" plus a raw link. View opens that alert above the sheet you have open. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.06.3': [
        'Co-Pilot: focusing the reply field no longer pins the sheet to the visual viewport or rewinds scroll, so the browser can move the Next Train Co-Pilot header away. Alert hold no longer leaves the phone selection bar (Copy, Select all, Share) over the reaction pill. Delete for everyone sits clear of the finger. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.06.2': [
        'SEO station map: Back inside the map frame closes the sheet, so Close Map does not stay over the schedule page. Co-Pilot writes the KZN, EC, and WC desk into a PRASA handoff instead of halting to ask for a number the contact block already has. A bare independence line does not count as a handoff. Poll replies get "Thank you for replying to our poll." on its own line under the greeting. "Thank you for asking about" becomes "Thank you for your message where you\'re asking about". Feedback Hub resets the iOS viewport pan after the keyboard closes so Back stays reachable, and the header sticks while the sheet scrolls. Redeploy nexttrain-reply. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.06.1': [
        'Dev Hub unread badges: Delay Reports count rows newer than dr_last_checked. Community Monitor counts community_activity rows newer than community_seen (capped route fan-out) plus moderation_queue rows newer than mq_last_checked that are still open. User Trust counts account_deletions with status pending. A 400 leaves the last dot instead of counting every key. Deploy firebase-database.rules.json (moderation_queue .indexOn timestamp, account_deletions .indexOn status). No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.02.1': [
        'RTDB cost: operator badge and Dev Hub badges use timestamp queries / shallow keys (not full feedback/crash/community trees). Killswitch 60s while visible. Alerts share one in-flight check, prefer notices_meta before bucket GETs, idle poll 150s (45s while Alerts open). Browser notices_scheduled publisher disarmed; GitHub Actions hourly backup only (Worker cron remains primary). Exclusions/disruptions stamp-gated 3 min; loadAllSchedules shares one in-flight promise. Live share writes 5/6/8s (20s paused), onDisconnect cleanup, no root ride_pings.json, Map skips REST while onValue live. Dev Hub telemetry 45s. Co-Pilot: known regions omit survey URL; guardDraft halts survey-only ops drafts without desk digits; similar-reply bias; easterncape normalize; WC desks in soft knowledge; header scroll preserved across visualViewport/focus; single outer scroller. map-tab gold hash updated. Deploy firebase-database.rules.json (feedback/crashes/routing_fails .indexOn). Redeploy nexttrain-reply (and community if needed). No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.01.4': [
        'Map loading uses the Map tab pin SVG. Welcome pulse is half as frequent. Guide refreshed for current board, Trip Planner (Pick a date), Passenger Type, Install Next Train wording, SVG section icons, Direct/Transfer pills sized to body text, and the Metrorail Commuters SA Facebook group name. Co-Pilot reply no longer yanking the header back on keyboard focus. Check Tomorrow Schedule merges shared-corridor trains like See upcoming trains. Changing Passenger Type refreshes the home fare chip and open Ticket Prices sheet. No gold map files touched. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.01.3': [
        'Homepage and OG meta lead with Get PRASA Metrorail timetables… (no Train schedule today opener) and stay within 160 SERP chars. Route/region/station/corridor metas clipped to ~160 with train times keywords for low-CTR queries (Cape Town train times, train schedule today woven later). BreadcrumbList JSON-LD on routes, regions, corridors, stations, and routes index nests item.name to fix Search Console Item name N/A. HTML crumbs use nav/ol. robots.txt keeps /cdn-cgi/ disallowed and documents GSC Removals plus auth.nexttrain.co.za soft 404 (Firebase Auth host, not this app). No gold map files touched. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.01.2': [
        'Guide and Co-Pilot: Western Cape gets Transport Information Centre 0800 65 64 63 and Metrorail 021 449 6181. KZN/EC/WC drafts prefer those desk numbers; the PRASA survey is only an extra for complex cases. Co-Pilot also knows WC emergencies, station ops, rail tourism, protection, claims, and railway police. Station SEO meta descriptions invite the full station timetable and drop awkward span about wording. No gold map or advert files touched. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_11.01.1': [
        'Station SEO phases 1–4 released: every timed stop on active routes is allowlisted and sitemap\'d (279 pages), same Pretoria-style station template for WC/KZN/EC. Upcoming modal and station SEO departure pills say To {terminus} instead of Direct (green styling kept; Direct Train {id} titles untouched). Board/planner fares and fare votes round to nearest R0.50 (R14×0.6→R8.5, R12×0.6→R7). Admin feedback changelog meta and inbox route row show the station name when captured; getBoardStationContext also reads the search field. Co-Pilot skips the PRASA disclaimer on praise cues like their service is good, prefers Thanks for your message asking about, and puts poll thank-you on its own top body line. forceShow stays false.',
    ],
    'V10_10.29.3': [
        'About black box missed the schedule waterfall because production terser drop_console removes console.* from bundled modules. admin.js is not bundled, so only those lines survived. Waterfall now uses window.ntTrace. Noise (tracker id, admin sign-in) expires in 6 hours. Failures stay 7 days. Station review form no longer says a note waits for approval until after it is sent, then a popup says so. Live RTDB allows anonymous pending writes, but station_reviews_public is not publicly readable, so the repo rules are not what is deployed. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.29.2': [
        'Deploy production was failing at Verify map gold before the build. public/js/map-app.js had the empty lat/lon centre fix (85a7058) and GOLD.json still hashed the older file. Tracks and ads were unchanged. GOLD.json now hashes that map-app.js and frozenAt is 1a909c8. map-gold fast-forwards to this lockfile commit. Agents must run verify:map-gold before every app update. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.29.1': [
        'Boot no longer waits forever on a stuck IndexedDB open: 1.2s timeout, then localStorage, then the same-origin full-database.json (SW CacheFirst cache schedule-dump, not shared with other JSON). An inline 8s splash escape reveals the shell if hashed modules never run. SEO Open in Next Train does not rewrite a saved userRegion or wipe other regions\' memory timetable entries; region swap keeps those entries too. NT Waterfall logs cache tier, each guardianFetch, and the CLOUDFLARE>FIREBASE>GITHUB chain into the console and the About black box. Schedule dump updated (Gauteng 26 Oct 2026, KZN 6 Oct 2026). Commuter What\'s New: opens from the saved timetable. forceShow stays false.',
    ],
    'V10_10.28.1': [
        'Full train sheet and planner stop lists keep Rhodesfield and Elandsfontein as their own names. Trains that end there still count as Kempton Park for upcoming-train matching and the KEMP tag (displaysAsKemptonPark / commuterEndKey unchanged). No other timetable paint. forceShow stays false.',
    ],
    'V10_10.27.12': [
        'Agent docs: docs/AGENT-ORIENTATION.md is the cold-start map (folders, deploy, workers, verifiers, pitfalls index). AGENTS.md / instructions.md link it and add a short codebase map plus schedule-intake, regional contacts, and EC fleet notes. docs/README.md indexes the docs folder. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.11': [
        'Image schedules: Cape Flats weekend in/out (Oct 2025), Central weekday in/out (02 Mar 2026 kept beside Jun 2026), Pretoria–Pienaarspoort weekday amended grid (21 Aug 2025). Skipped same-date Southern weekday, Northern weekend, and undated Central Saturday re-exports. Guide and Co-Pilot gain PRASA EC 043 700 2030 (plus email/Facebook) and KZN 031 813 0456 on the guide. EC SEO notes yellow trains vs blue People\'s Train and station restoration. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.10': [
        'Station SEO reviews: Community Monitor Reviews tab finally loads station_reviews (methods were missing), operators can Approve/Reject, approved rows mirror to station_reviews_public without contact, and RTDB rules let admins list while anonymous creates stay pending. Co-Pilot Guide this reply is a full-screen modal with a multi-line note plus photo/PDF attachments for that draft. Suggest voice follows archived Enock replies more closely; KZN drafts may use Customer Service desk 031 813 0456. Toasts prefer one row with tighter icon/dismiss padding and nearly full phone width. Deploy firebase-database.rules.json or pending reviews stay invisible. No commuter What\'s New beyond the map note already shipped. forceShow stays false.',
    ],
    'V10_10.27.9': [
        'Network map: absent ?lat=/?lon= no longer becomes Number(null)===0, which opened Leaflet at 0,0 in the Gulf of Guinea and then re-centred there after the corridor fit. Missing coords stay null so the view starts on the commuter region. Sidenav Network Map and planner Open Network Map pass ?region= from userRegion. Commuter What\'s New notes the map opens on your region. forceShow stays false.',
    ],
    'V10_10.27.8': [
        'Full timetable shades only when content is off-screen: left station→times shade after horizontal scroll (first train column no longer shaded at rest); right shade while more columns remain. Soften both fades. NT Waterfall logs paintedFrom (cache/bundled) and a session summary (CLOUDFLARE→FIREBASE→GITHUB). Admin optional badge/telemetry/scheduled-alert timeouts stay quiet so they do not look like a failed login. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.7': [
        'Image schedules batch 5: GP weekday grids/departures for Saulsville, De Wildt, Lenz, Mabopane, Belle Ombre, Leralla, Naledi, Germiston, Kwesine, Randfontein, Kempton, Hercules–Koedoespoort. Keep grid beside departures; keep Lenz 14 Oct connections and 26 Oct grid with Saturday sheets. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.6': [
        'Image schedules batch 4: first GP folder (Naledi, Germiston, Leralla, Kempton, Mabopane, Irene, Pienaarspoort, Saulsville, Belle Ombre, De Wildt, Kwesine, Lenz Saturday notices) plus WC Central weekday in/out (08 Jun 2026). Tag grid vs departures and keep both formats; keep older Leralla 2025-08-02 departures beside 2026-08-22. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.5': [
        'Image schedules batch 3: KZN Umlazi weekday p52/53/58/59 and Saturday p64/65, Berea/kwaMashu Saturday inbound p42, plus WC Cape Flats / Northern / Central / Southern public-holiday 2026 combined posters. Skipped exact byte duplicates of already-filed Berea pages. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.4': [
        'Image schedules: WC Northern weekend (Oct 2025), Stellenbosch weekday early/later posters (eff. 12 Oct 2026), and KZN Berea/kwaMashu, Crossmoor, Pinetown weekday + Saturday booklet pages (keep multi-page detail variants). Prefer newer effective dates; do not drop companion pages. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.3': [
        'Image schedule archive started under public/images/schedules/ (WC Southern, Northern, Central Saturday, Cape Flats, Monte Vista sheets + manifest). Paths are allowlisted for a future Alerts poster picker; do not copy into alerts/. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.2': [
        'Alert Preview / Post modal paints YouTube, Vimeo, and file video the same way the Alerts feed does (still + Play video). Media → From the internet accepts those video links and loads the crawled link preview card. Preview Alert attaches the crawled card before the modal opens. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.27.1': [
        'Via branch marks prefer structured schedule.via, then VARIANT, then legacy via/Monte/Vista cell prose. Admin Grid Column Order can save Via marks to all day sheets for a route. Force schedule type accepts multiple YYYY-MM-DD dates (empty dates keep while-Active behaviour). No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.18': [
        'Station SEO Leaflet full view drops the corner X so Network Lines / Show all lines stays tappable; Close Map remains. Full timetable header X restored. Grid scroll shade sits on the left edge of the time columns (at the sticky station width), not on the far-left of the station names. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.17': [
        'Offline dock marks an episode before probes and keeps a 5 minute paint gap so flaky mobile radios cannot spam You are offline. Account create/sign-in keep Welcome in the hero only (empty top bar). In-app timetable shades the right edge of the station column toward the times, drops the left edge fade, and removes the header X (Close Timetable stays). Layout recovers bottom nav after Chrome Signed-in browser toasts leave a blank strip. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.16': [
        'Account: Welcome to Next Train / Welcome back headers, invalid-credentials screen with Create account, premium verify card, and Welcome back toast. Pinned routes sync to the account immediately (pin, unpin, Welcome pick). Feedback, Messages, community, fares, trip plans, and delays write account activity breadcrumbs. Feedback Filter has Done; outside click no longer closes Dev Hub. Check for Updates still keeps pins; Reset this App still clears route and region. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.15': [
        'About adds a Next Train Champions card under Built & Maintained (name + region). Admin System Controls loads and saves champions to config/community_champions; WhatsApp, channel, and Facebook icons only show when those fields are filled. Ticket Prices matches the full timetable: haptic on open and on Close / X / backdrop dismiss. Deploy firebase-database.rules.json for the new public-read config path. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.14': [
        'Schedule waterfall is CLOUDFLARE→FIREBASE→GITHUB (edge first for RTDB cost), with 5s/7s/8s timeouts and an 18s hard budget so Clarity never sits on Loading stations for minutes. Per-host timeout is TimeoutError, not AbortError, so GitHub still runs after a blocked edge. Soft network retries do not trip Lie-Fi mid-waterfall. Bundled same-origin dump is a last resort; finally always reveals the shell and repopulates stations when a list exists. Builds on the TUKS Lie-Fi / Black Box logging fix. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.13': [
        'Campus / restricted Wi-Fi (e.g. TUKS): a non-OK JSON response from nexttrain-cache is no longer captive Lie-Fi, so Firebase and the GitHub dump still run. navigator.onLine false no longer hard-throws guardianFetch or skips the waterfall before probing. Reachability and the offline dock confirm workers.dev, then Firebase, then jsDelivr. Offline dock only re-arms after 5 minutes sustained online. Black Box logs each waterfall step under NT Waterfall: (probe, preflight, FIREBASE→CLOUDFLARE→GITHUB try/fail/success). No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.12': [
        'Map gold catch-up: GOLD.json hashes now match the station SEO map isolate and routeLineColor runtime already on main (map-app.js, map.astro). Tracks and CleverAds hashes unchanged. verify:map-lines, verify:map-hops, and verify:clever-ads passed before the lock update. Fast-forward map-gold after this lands. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.11': [
        'SEO Open in Next Train (and other share deep links) re-runs syncInAppChrome after minting welcomeSeen or restoring a pinned route, so html.nt-onboarding cannot leave the bottom nav stuck hidden for returning commuters. Welcome skip path and immersive chrome exit do the same. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.10': [
        'SEO route (and WC holiday) grids show Schedule effective from above each sheet and move Download above the timetable. Sheet meta comes from the same nest overlay as the times. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.9': [
        'astro check: SeoStationReviews client script uses @ts-nocheck so DOM value/disabled/reset casts no longer fail the preview build (same 16 errors blocked V10_10.26.7 and .8). No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.8': [
        'Offline dock confirms with a short reachability probe after the 4s visible hold, and only re-arms after 45s of sustained online so flaky/slow radios do not spam You are offline. Select Route and full timetable open before heavy DOM (INP yield). Header bell and corridor label keep reserved space (CLS). Map tab bind is idle-deferred on home. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.7': [
        'Feedback filters support Has and Missing (e.g. no WhatsApp and no email), and Inbox/Archive counts follow the filtered list. WhatsApp/email outreach keeps an Opened chip, stays re-clickable, and adds Resolve on that sheet. Johannesburg to Wellington-style cross-region planner fails report Cross-region instead of No Physical Link. Station SEO map lightbox drops the title bar; Reviews sit at the bottom of station landings (pending RTDB approval). Client RTDB and sign-in writes share rate limits. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.6': [
        'Station SEO phase 1 adds WC/KZN/EC route termini and hubs (Cape Town, Bellville, Durban, East London, and the other corridor ends) onto the allowlist, SSG, and sitemap. Mid-corridor stops in those regions wait for phases 2-4. Plan documented in seo-station-allowlist.js and AGENTS.md. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.5': [
        'Station SEO drops Expand map (tap the preview), splits lead copy into paragraphs, and says departure & more. Account opens on Create with Welcome, logo, Google first, less copy, and a bottom scroll fade; Delete account sits with Sign out and Reset. Community tab only when the board route has an open room. Feedback and planner telemetries send the selected station plus auto-locate, shown under the version modal. User Trust deletions Delete data from RTDB and badge the tile. Fare corrections can be reclassified (ticket type / peak) which updates agree and accuracy. Force schedule titles paint on the day chip (Election Day). No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.4': [
        'Station SEO neighbour headlines only slash-join corridor ends that share the same next stop (Pretoria - Irene / Kempton Park via Sportpark; other nexts stay middle-dot groups). The GPS preview isolates ?station= at street-level zoom instead of fitting the whole corridor, keeps pan/zoom along the line, and shows Loading map without the network sync copy. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.3': [
        'Station SEO landings drop Open live board for a Leaflet GPS map preview (map.html?station=) that expands into a full-view overlay matching the in-app Network Map sheet, not browser fullscreen. Neighbouring stations are one headline (Pretoria - Irene / Kempton Park) plus a per-corridor accordion of stop order. About this station and Quick facts are generated from the sheets. SEO Open in Next Train soft-pins only on cold launch so saved defaults stay put. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.2': [
        'SEO SSG (station and route landings) pulls live regional timetable sheets at build time via scripts/fetch-live-schedules-for-seo.mjs (Cloudflare cache, then Firebase), writes public/data/.seo-build-database.json, and prefers that over the checked-in dump. Production and github.io builds set SEO_REQUIRE_LIVE=1. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.26.1': [
        'Gauteng station SEO landings at /stations/{slug}.html for every timed stop on active GP routes (88 pages). Each page lists lines, neighbouring stations, and weekday/Saturday departures in both directions with Direct and short-working badges. Indexing is gated by seo-station-allowlist.js (phase 1 = all GP). Route SEO station lists link through. Sitemap, SW denylist, and verify:station-seo cover the new URLs. Reviews and out-of-network stubs are deferred. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.24.3': [
        'Earthy day line matches Classic: weekday name, then a spaced schedule capsule in taupe wash (Classic blue pill unchanged). Suggest reply uses a short independence line only for PRASA or operations asks they cannot fix, and thanks poll or call-for-response replies. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.24.2': [
        'Co-Pilot is full screen with a scrollable header, contact chips, and a settings sheet for future-reply notes, this-reply notes, and Suggest images. Guide this reply sits below Suggest and hides Suggest while open so the two are harder to mis-tap. The maintenance strip marquees when the phone is too narrow for the full line. GPS network lines take the colour from each route\'s colorClass hex. Signed-in Account keeps Sign out and Reset this App inside the name/photo accordion, side by side (stacked under 360px), hidden until that header is opened. The home bottom bar is 10% shorter (3.6rem, 2.925rem on short screens) with equal tab columns. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.24.1': [
        'GPS network lines take the colour from each route\'s colorClass hex, so they cannot all fall back to grey. Signed-in Account keeps Sign out and Reset this App inside the name/photo accordion, side by side (stacked under 360px), hidden until that header is opened. The home bottom bar is 10% shorter (3.6rem, 2.925rem on short screens) and the active tab grows with --nt-nav-active-grow while idle tabs share the rest. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.19.2': [
        'The bottom bar is 4rem again, with the larger icon and label from before the shorten. Very short screens stay at 3.25rem. The bar stays a rectangle. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.19.1': [
        'Alert reaction chips sit on the same line as Reply. The 12px hang is gone. Reply stays where it was. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.15': [
        'Alert cards keep a rounded top. The Ops strip was painting square corners because the card stays overflow visible so a reaction can hang off the bottom. View full timetable uses the same light shadow as the route and station rows. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.14': [
        'A bottom sheet pulls closed from anywhere on the card when that scroller is at the top. Trip fare No takes the blue highlight. What\'s New paints the latest six cards first and loads older ones on Show earlier updates. The guide FAQ says a monthly ticket covers that calendar month and is on sale until about the 10th, and that December uses a scaled-down festive timetable from the early 20s of December through the first week of January. A planner search for 21 Dec 2026 to 1 Jan 2027 still shows the trip, with a banner that the festive sheet is not confirmed. Route pages mention that timetable. The day button has no outer oval. The sim clock sits beside the Next Train title. forceShow stays false.',
    ],
    'V10_10.18.13': [
        'Bottom sheets close on a pull down. Sunday No service is one quiet pill with an amber dot. Signed-in Account matches a ride-app layout: large name, photo on the right, quick tiles, then Sign out. Feedback Hub header is shorter. What\'s New and Today\'s schedule share the same type stack and Got it button, without a blank slab under the card. Trip fare bolds only the word Peak. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.12': [
        'Scroll fades show on the opposite edge once you leave the start of a sheet, the page, or the timetable. Earthy light buttons use the fare Zone badge outline. The info strip name and the Info chip share one ink, and the chip is the word Info. Co-Pilot keeps the line you are typing above Suggest reply. Account drops the Account and Profile headings, puts the photo on the right, and opens Passenger type on the saved choice. Share your trip blurs the screen behind it and shows a progress bar. A share that outlives the browser is recorded from the last real ping, and stops after 10 minutes idle or 4 hours. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.11': [
        'Alert full view swipes one picture at a time through the posters and video previews on the channel. Dark and Earthy dark modal edges are quieter. Holding a brief card copies its text. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.10': [
        'Alerts is the full-screen sheet again. A suggested reply is told which lines Next Train posted and which lines the commuter wrote. An alert is Next Train\'s notice. The commuter only replies to it. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.9': [
        'The alerts bell is the 24px icon with its previous padding again, and it sits on the vertical middle of Next Train and the day line. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.8': [
        'Reply uses the same speech-bubble icon as Next Train Advisory. The Sunday No Service chip has no dots between the day and the pill. Alerts is the same large sheet, centered on the scrim. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.7': [
        'Full train sheet, Trip Planner Tips, and the upcoming list fill the screen, so a long list is not stuck in a short card with empty space underneath. The blue header wordmark, padding, and bell track the screen height. Sunday No Service is a red status pill on the day button. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.6': [
        'The full train sheet fades while more stops are below. Opening Add contact details for a reply focuses that field so the keyboard stays up. Dark floating sheets keep a light rim, because the header was the same navy as the page. Dark route names stay the line colour, lightened so olive and the other map colours can be read on the navy card. No grey title and no dot. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.5': [
        'Dark route names use a light edge. View full timetable stays off white in every dark pack, and Earthy uses a paper chip. Earthy full train sheet is blue with a cream corner, and the day pill opens the same schedule note as the header. Earthy Plan Trip, Close Timetable, Got it, and Reply keep a hard edge. Upcoming trains and Trip Planner Tips fade while more is below. Trip plans in the brief are the last 48 hours, with this week against the week before. Across the country is one card per region for the day rules, and standing notes sit in Others. Explain this crash reads the log when the written note is down. GPS lines are not restyled by Earthy. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.4': [
        'Route names and the GPS map lines use the colours on the official network maps. Naledi to Merafe is the light green line. Hercules to Koedoespoort is the pink Capital Park line. Cape Flats is brown, the Central line is cyan, Malmesbury is lime, and the Northern line is green. Umlazi and Bridge City are red, the South Coast is blue, Crossmoor is yellow, Cato Ridge is cyan, and Pinetown is maroon. Berlin is orange. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.3': [
        'A YouTube or Vimeo link in an alert shows the preview picture, the same still an embed shows before play. The player is not loaded until Play video. A direct video file still waits for that tap. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.2': [
        'Pretoria to Pienaarspoort uses the olive of the Rissik to Hartbeesspruit line. The pink was the Rayton branch. Pinch keeps the point under the fingers. On a desktop, zoom controls sit at the bottom right of the network map, photo view, and SEO map, and a double click zooms. The homepage description leads with train schedule today. An alert poster is kept on the device until that alert expires, and full view opens that saved picture with a loading line if it is not ready yet. A direct video link can be posted. It does not play or download until Play video. No commuter What\'s New. forceShow stays false.',
    ],
    'V10_10.18.1': [
        'Sunday’s day note names the region and the line. Who’s here counts everyone with that route’s Community open, including people who are not signed in, and no longer says it is not a contact list. Version moves to V10 after the design changes. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.8': [
        'The bottom bar is shorter, and the day line pill sits tighter under the title. A short fade sits just above the bar while the board still has more below it, and it lifts when you reach the end. Gauteng route colours follow the network map, with a thin bar on each route row. The home route name keeps that colour and its shadow. The map loading mark is a route, on the GPS map and in the map tab. Feedback Hub contact and message sit on the bottom edge. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.7': [
        'Feedback Hub wallpaper continues behind the message and contact fields, and those fields sit above the bottom bar. The send button lines up with the message box. The contact row says Add contact details for a reply. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.6': [
        'A full-screen photo closes when you swipe down, and a double tap zooms in. Feedback Hub keeps contact details in a row above the message, and the message box starts at two lines. The day line under the title opens a note for the timetable in use, including Sunday, Saturday closures, public holidays, and a forced schedule. Forcing a schedule requires a message. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.5': [
        'The route name keeps its line colour. A slight shadow separates yellow from a white card. On a dark card the shadow is a soft lower edge. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.4': [
        'The route name, No Service line, fare label, timetable button, and page padding are back to the previous treatment. The bottom bar stays a pill behind the icon, with dimmer inactive labels and no top line. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.3': [
        'The current tab is only the pill behind the icon. The top line is gone. Other tab labels are dimmer. The route name is dark ink with a small stripe in the line colour. No Service is white on a red pill. The fare label is one colour. View full timetable is sentence case. The page padding matches the bar height. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.2': [
        'The bottom bar is one step darker than the header. The current tab is a soft pill behind the icon, a filled icon, a bold label, and a thin line on the top edge. Other tabs are quieter. The fare card scrolls clear of the bar. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.18.1': [
        'The timetable grid is the previous size again. On an alert photo, Reply is a text field. Focusing it lifts the field above the keyboard, and the photo stays up. Send uses the same advisory reply. Heart, pray, and laugh stay on that bar until the field is focused. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.10': [
        'Close Timetable is the solid full-width button again. The bottom bar is a rectangle in the same colour as the top bar. The alert photo fills the screen, and the bottom is a reply bar with a few reactions. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.9': [
        'View full timetable is a light outline and stays full width. Close Timetable is a short light control. In the app, a long station name wraps to two lines, rows are tighter, the selected station scrolls into view, and a fade on the right shows there are more trains. The header is a flat colour. Alerts keeps the back arrow and the bottom Close, and drops the header X. Reply is an outline. A pinned notice says Pinned. The operator scope is a small tag. The downloaded sheet is unchanged. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.8': [
        'The alert image preview fills the screen. Close is a small control. When the picture belongs to an alert, the same reactions sit along the bottom. After an in-app reply, Later saves that reply on the roadmap under To do or In progress, and that card can open WhatsApp or email. Email keeps the paragraphs and leaves off the operator sign-off. Co-Pilot fills the screen from top to bottom. Suggest reply stays hidden while the draft is halted. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.7': [
        'Alert Title is its own field under the formatting row, off until Title is pressed. Selected text becomes the title. Title, body, attached images, and the link preview stay apart, so Write replaces the words and leaves the picture. An image or a link preview leaves only from its X. Clearing the preview keeps it off for commuters. A URL in the title or the body is a link. A- and A+ move one size from the size under the cursor, so small then A+ is normal. Holding an alert opens reactions at 400 milliseconds. The header bell keeps its icon. While alerts are up, the blue header has a soft torch from the bell and no ring around it. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.6': [
        'Check for Updates retries a slow probe and still downloads when the phone is online and not a captive portal. Offline and Lie-Fi still keep the saved app. Every toast matches the Found station toast at 2.5 seconds. A longer message, and the update status, may stay up to 4 seconds. The brief trip card is rows. What this means keeps readable text in dark mode, and an expiring alert is a short line without the raw countdown. Accounts is its own experimental switch and starts off. A listed route is the only route. Operators and someone who is already signed in still see Account. Community, a reply, a reaction, a late report, and sharing a trip ask for sign-in in the account sheet when the action needs it. The composer does not say sign in first. Options opens without waiting on the account layout. Planner results paint before live line alerts, then update when those alerts arrive. The homepage bell keeps its icon and glows while alerts are up, with a faint header wash that leaves when the bell is hidden. A reaction can be removed on an alert, in Community, and in Feedback Hub. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.5': [
        'Account opens on a sign-in screen, with separate create and reset steps. The back chevron returns to sign-in before it closes. An internet image in the composer is a picture, not a button labelled Admin Attachment. The preview keeps that picture above the text, and the image request does not send the site as a referrer. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.4': [
        'A live share asks for a GPS fix every 3 seconds and pauses after six misses, 18 seconds. It keeps publishing every 3 seconds while it has a fix, and it stops after 10 minutes without a ping. Receivers follow new pings within a few seconds. The station name beside a moving train opens and closes with the train. Join train is on the tracking card when someone else is already sharing it. Two phones are averaged on the rail only while they are within 250 m, about one train length. Farther apart, the map keeps the phone whose heading matches the trip, then the one closer to the rail, then the fresher fix, then a train-like speed. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.3': [
        'Community rooms follow the routes that are actually on. A region checkbox does not open the other communities in that region. The brief sky follows the time of day. A card is two short paragraphs when it has two facts. Add to alerts is the bell at the bottom right of the card. What this means uses the cards when the written note is unavailable, and Explain this crash keeps that reading on the card. Back on the brief closes the brief. A signed-in operator gets a home-screen count of new messages without opening Dev Mode. A commuter does not. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.17.2': [
        'Reset this App is the name in Data and Sync, on the signed-in Account sheet, and on the confirm. The user-id sentence is gone. A weak or failed connection probe asks before the wipe. Cancel keeps the saved schedules. Check for Updates still does not ask. The full timetable paints the saved dump first and only downloads when the live stamp is newer. Upcoming trains treat Durban Yard as Durban, so a Dalbridge to Durban train is Direct. Elandsfontein and Rhodesfield stay Kempton Park. Irene sheets also show the Kempton Park trains that call there, tagged KEMP. Monte Vista, Maitland, and KEMP use the same status-slot tag as NO SVC, in the app and on the light export, in blue. A long name such as Monte Vista scales down inside that slot so the column stays with the others. The export header wash is blue-100 so it is not the zebra row. Tap opens the advisory in blue, not the red no-service sheet. EXPR opens that same note. What\'s New covers the reset name, Direct, KEMP, and the marks. forceShow stays false.',
    ],
    'V9_10.17.1': [
        'Check for Updates no longer asks about a slow network. A failed download keeps the saved app. Reset this phone, in Data and Sync and on the signed-in Account sheet, clears this phone and writes back only next_train_device_id. The account stays. The operator brief holds standing notes to today or tomorrow, and the country card is the route-page insights. A live disruption adds a Rail card. Crashes this week start collapsed, and a card opens its rows. Add to alerts turns that card into an alert and asks only who sees it, the severity, and the expiry. Guide this reply regenerates the current draft. App stuck stays on the starting screen until the shell lands, then toasts Next Train loaded. Pull to refresh reloads the open tab. The slow-connection toast waits 15 seconds of the current visible session. What\'s New covers the phone reset and pull to refresh. forceShow stays false.',
    ],
    'V9_10.16.06': [
        'Trip fare peak line reads Peak (Saturday @ 7:20). The passenger type sheet has a close X. State Monitor and the scheduled queue only show an image when the address is a real poster or image file, with the site base applied, and a failed image is removed. Next Train Composer fills the screen. Its actions are small chips. A rewrite comes back as a short title and paragraphs, and Replace keeps that shape in the field. What\'s New covers the fare line and the close button. forceShow stays false.',
    ],
    'V9_10.16.05': [
        'The grid via mark is Monte Vista or Maitland in the one-row status slot above the train number. The word Via is not on the grid. Tap explains the route. NO SVC and SPL still take that slot. Saved grids keep the same words in light-sheet ink. EXPR is dark red on the in-app grid and the saved grid only. Media on a service alert, a reply, and a disruption asks for a file from this device or an image file from the internet. An https JPEG, PNG, GIF, or WebP link is shown to commuters and is not uploaded. What\'s New covers the timetable marks. forceShow stays false.',
    ],
    'V9_10.16.04': [
        'A pasted https link gets a link card in the alert preview and on the posted alert. The reply worker is tried first. When that route is missing, the card is read from the public page and stored on the notice. A failed lookup is not retried until the next visit. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.16.03': [
        'Cape Town sheets that spell via / Monte / Vista, or Via MV, label that column Via Monte Vista. A timed call at Monte Vista or Maitland does not. Grid order can set Via Monte Vista or Via Maitland on config/grid_order via, and that mark wins over the sheet. The via line wraps inside the column. Irene columns that continue to Kempton Park, Elandsfontein, or Rhodesfield show KEMP with no colour wash. NO SVC keeps the status slot. Trip Planner names the further same-day terminus and extends the train sheet past Irene. What’s New covers KEMP, the Kempton Park train name, and EXPR. forceShow stays false.',
    ],
    'V9_10.16.02': [
        'Crucial system update keeps the version on the same line as the sentence. When the screen is too narrow, that version drops to the next line and the line is centred. The phone still reads same-origin /app-version.json only, so nexttrain.co.za stays on the last production shell until Deploy production. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.16.01': [
        'Next Train cards follow the station that is actually selected. With no station, both directions say Select station above, including while a corridor\'s sheets are still opening. Standing at Pretoria says You\'re here, and does not keep an earlier stop\'s train such as 0603. The minute countdown still updates in place. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.13': [
        'Suggest reply stays off the independent-app speech unless the commuter asked who runs the trains or the fares. A quoted advisory is sent to the draft in full, including the poll and the vote counts. The inbox no longer shows Sent while signed out. A shared train uses its own last stop on that day sheet, so 0626 on the Irene board is not labelled To Kempton Park, and a train that does run through to Kempton Park still is. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.12': [
        'Station list colour is the card surface again. Homepage and region descriptions put today in the view and download line: View and download weekday and Saturday sheets for today. Gauteng reads Metrorail Gauteng. The full timetable scrolls across and down. A readonly station field keeps the shell at full height, and the shell fills a short gap under the bottom nav. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.11': [
        'Homepage and Gauteng descriptions name Gauteng, timetables, and view and download. Select Route no longer rebuilds the list on every tap, and a corridor already in memory is sliced instead of reloading the dump. The Next Train station list is a step darker than the card. The planner To field lets the header scroll away with the keyboard. All trains departed measures the card before it locks one line. Check for Updates waits for Update before it says it is checking, and every toast leaves on its own. A shared train reads last seen at, approaching, or after a station. Speed, heading, GPS, rail, accuracy, and rider count stay on the tracking card for operators only. About feedback is tagged About Next Train. The feedback field says Only if you want a reply, and the details box takes the spare height. The guide transfer label matches the yellow trip card, and a download is a timetable image. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.10': [
        'Alerts show a WhatsApp-style link card. The card is reserved while it loads, then fills in. A posted alert keeps the card so every commuter sees the same preview. Suggest reply keeps the draft for that commuter message. Closing Co-Pilot and opening it again shows that draft. Suggest reply writes a new one. A quoted inactive poll loads its real vote counts. Co-Pilot leaves a blurred strip, and tapping that strip closes it. A short modal no longer scrolls the screen behind it. Community Monitor messages are left-side bubbles and open on the latest message. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.9': [
        'Dev Hub keeps Live Telemetry under the brief. The sync time stays inside that tile. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.8': [
        'Write is Next Train Composer and uses the whole field, with larger buttons. Reply to a commuter is Next Train Co-Pilot and fills the screen. A finished draft note sits inside Instructions and images. A blank shared note is not saved, and a save waits until the current note has loaded. Signing in checks scheduled alerts again, on top of the existing minute timer. The brief sits on its own row. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.7': [
        'Dev Hub has a Brief button. It stays until dismissed for the day, and it only reads logs after it is opened. The report covers the next few days (Cato Ridge first Monday, Saturday gaps, 0618/0619, holidays), expiries, trip plans, fare notes, routing failures, feature switches, and crash cards. Explain sends that crash log to the reply worker after emails and phone numbers are removed. Check for Updates keeps its bottom message up while the download runs, and a quick download still shows it for up to 6 seconds. No commuter What\'s New for the brief. forceShow stays false.',
    ],
    'V9_10.15.6': [
        'Suggest reply reads the whole thread, the route key they had open, and any photo or PDF already in the chat. If earlier messages never got a reply, that same draft answers those too. A halt can take the missing fact and run again. The reply box keeps its formatting bar. Service alert paste turns WhatsApp bold marks into bold. While a draft is writing, the status lists what it is doing. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.5': [
        'The in-app timetable station column shrinks to the longest station name, and still stops at the previous width. A longer name is cut off as before. Downloaded timetable sheets keep the same column width. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.4': [
        'Suggest reply and Write use Gemini 3.5 Flash-Lite, which new API keys can call. Error toasts show the full message, stay until dismissed, and are stored in the console log. Write is on alerts, notifications, exclusions, disruptions, replies, and holiday popups. Replace puts the text back. Nothing posts until you save or send. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.3': [
        'Suggest reply uses Dear and a first name, or Dear Mr and a surname, only when that name is clear from the alias, the message, or the email. Otherwise it stays Hi there. The email address itself is not sent to the draft. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.2': [
        'Suggest reply still waits in the box until Send. A reply older than a week gets a calm late-reply line. WhatsApp opens with the quote title Metrorail Next Train | Response. Email subject is Metrorail Next Train | Feedback Response. No commuter What\'s New. forceShow stays false.',
    ],
    'V9_10.15.1': [
        'Feedback Options and the reply composer can Suggest reply. The draft lands in the box for editing and does not send. A missing route, fare, or ticket rule stops and asks. Gauteng office numbers stay off other regions. A shared note and up to three images can shape the draft. WhatsApp and email open with that same reply already written. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.14.2': [
        'Black box lines cap at 240 characters. Ad-script lines and expected offline, abort, and signed-out publisher misses are not stored. The scheduled publisher skips a tick when the phone is offline or signed out. Badge sync ignores a second call that is already running. Planner batches flush at 5 successful trips. Route, region, corridor, and the station map lead with the city, the termini, Saturday, and the adult single when it is known. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.14.1': [
        'What’s New keeps the same day cards. Under the February trip planner, guessed day entries run from 19 Nov 2025 (Metrorail App, Pretoria to Pienaarspoort, a hand-kept spreadsheet) through late January 2026: the public address, De Wildt, more Pretoria and Johannesburg lines, dark mode, a timetable store, messages, About, Check for Updates, a route map, ticket prices, and word of mouth. Dates in that gap are estimates. About adds the launch date, the old name, the first line, and the November address. No new top card. forceShow stays false. Those cards do not name alerts.',
    ],
    'V9_10.13.2': [
        'User sheet names the latest activity and the app version on that event. Every tile stays on the grid. A grey Feedback tile opens the reply composer. Scholar weekly and monthly passes use the adult price. Single and return stay half. Home taps paint the pinned route after the frame, then shared corridors. Inter uses a metric fallback. Pilot nav columns are stamped before first paint. Viewport writes skip unchanged values. What’s New covers scholar passes only. forceShow stays false.',
    ],
    'V9_10.13.1': [
        'Planner Trip Fare puts the money mark on the left of the label. Show Next Train is a darker blue than the fare row. User Trust keeps bans, lookup, and deletion requests in one panel. The user sheet drops the duplicate id and the Open chat button: Feedback opens the thread, Trip plans opens plans, Joined stays inert, and Contacts lists email and phone when both exist. An alert with no reactions shows a circled plus that opens the reaction row. Existing reactions hang off the card. Hold-to-react stays. No alerts copy in What’s New. forceShow stays false.',
    ],
    'V9_10.12.3': [
        'Planner result times read Departs and Total Time, with Departed above Show Next Train, and trip fare on one row. Password accounts stay out of messages until the email link is opened. The verify card says the email needs to be verified, and the link returns to Next Train. Account profile opens name, photo, Sign out, and Delete account. Delete writes account_deletions for a Dev Hub Deletion requests tile (rules deploy still required). Sign-in merges recent trips, pinned routes, and the notification switch onto the account. Commuter toasts no longer say token, SW, or FCM. Legal pages use the Next Train header and skip their own footer link. User sheet is a tile grid. Fares shows quote match percent. /auth-action.html is ready if the Firebase action URL can be changed (case 10430971). forceShow stays false.',
    ],
    'V9_10.12.2': [
        'RTDB write-once logs and feedback now require an ID token (anonymous is enough, same as polls). replyCount can only step by one. Delay notes cap at 280 characters in rules. Community worker CORS no longer allows every pages.dev or github.io host. Community avatars only load https identity-CDN URLs. nexttrain-cache allows lab. No App Check and no CSP, so boards, ads, and Messages stay as they are. Deploy firebase-database.rules.json after this app build. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.12.1': [
        'Planner results restore the SPA departed label plus a separate Show Next Train button. Trip fare is a centered chip under that row. Each Depart/Connect train name uses that train column last real-timed stop, not corridor destB. Account keeps Sign in and Create account; a failed sign-in still says Wrong email or password and keeps Create account nearby. Sign out asks for confirmation. Password accounts get a verification email. Community Monitor reject no longer dies on marks. After reject, admin can warn or shadow-ban. Warning is a visible banner, not a cloak. State Monitor (renamed) can sort and previews alert title, text, and poster. No Today-tile GA4 hint. forceShow stays false.',
    ],
    'V9_10.11.11': [
        'A tap on the blurred edge closes a partial sheet (date picker, Select Route, full train sheet, fare, and the same kind of dialog). Select Route stays up until a corridor is chosen. Planner and timetable share links paint from the saved timetable instead of waiting for a full reload, and a dismissable toast appears only when that open is still working. System Control no longer includes Growth and Promo. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.10': [
        'Account sheets (points, name, passenger type, badge, and a share) each take a back step, so Back returns to the screen that opened them. Sign out is a row on the identity card. The account circle uses the Google or Facebook picture when that sign-in has one. Opening Share your trip lists the train, route, duration, and stations. Alerts header Close is an X, and the header uses the chrome colour so it separates from the cards. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.9': [
        'Route and line labels use Johannesburg when that word stays on one line, and JHB when it would wrap. Sitemap names this version and the lastmod date. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.8': [
        'The travel-day bar opens the date picker from the date text through the calendar icon. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.7': [
        'A special train on the train sheet is labeled Special. A Monday-and-Friday ban still reads Tue, Wed, Thu. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.6': [
        'Planner results keep a custom date in the day menu. Choosing it opens the date sheet on the results page, and Set travel day searches that date without leaving results. A Weekday check does not throw the date away. The train sheet names the weekdays a train still runs, so a Monday-and-Friday ban reads Tue, Wed, Thu. Live map markers and nearby trains hide a train banned today and a cancelled share. A special train still shows. An operator test of a banned train stays on that phone only. Regional breakdown uses the Gauteng card for every region. Live Telemetry follows the active colour pack. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.5': [
        'A picked travel day uses that calendar day for train bans. Tuesday is not planned as Monday, so a Monday-and-Friday ban stays off Tuesday, Wednesday, and Thursday. A generic Weekday search only drops a train banned every Mon-Fri, or banned with no day list. The date sheet shows 13 Oct 2026 and the whole row opens the picker. Results show that date in the day control. Closing results puts the searched stations back, and board locate does not replace a From station that is already set. Sunday stays no service. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.4': [
        'Account preview shows the name, email, passenger type, and level with points. A pencil opens a sheet to edit the display name, with the photo switch and Save. Passenger type opens the existing profile modal. Points open a tall sheet, and the Community level switch lives there and saves on its own. The sidenav Passenger Type row hides only while that row is hosted in Account for a signed-in user. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.3': [
        'Account contributions use 09 Oct 2026. Each points event is its own button, such as Share your trip (+2), and the date row shows only that day’s total. Opening a share shows the train, route, duration, and origin - destination when those were stored. Events that dropped out of the short history still list from the award keys. Account appearance adds System, which follows the phone. The side nav Dark Mode switch still sets light or dark. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.2': [
        'Earthy light and dark: paper buttons (Update, Yes, Close, and the other blue-600 labels) use dark ink. Light mode only switches that ink to cream while the hover fill is actually dark. See more and View results use the accent, not the paper fill. A checked switch keeps a dark track so the knob stays visible. The selected corridor row and the Gauteng regional tile stay readable. See more shows 764 characters, then the same amount again, and drops the button when the rest is shorter. Classic is unchanged. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.11.1': [
        'Sign-in uses auth.nexttrain.co.za now that the Hosting domain is connected. A long alert shows a little more, then See more again at double the character window until the rest fits. Crash text export always includes the script address, line, and stack, or (not recorded) when the report did not have them. Signing in toasts once when the saved theme or colour pack actually changes the screen. The user sheet always lists fares, routing fails, ticket photos, and crashes. Earthy light and dark: the zone chip, planner swap, timetable direction chip, pinned route, selected station, and the user sheet Look up more and Close buttons keep readable ink on a distinct chip. Classic is unchanged. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.10.7': [
        'Community tab: a signed-in operator can long-press a message and choose Delete for everyone. That removes the post, its replies, and the activity index immediately, the same RTDB delete Community Monitor already uses. A published community post or reply now awards points once per service day (2), and the first one still unlocks the 5-point badge. Share, join, and delay reports already paid once per service day; a community comment did not, so a later message added nothing. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.10.6': [
        'Live location checks use shorter lines and tighter green rows. The sheet sits on the bottom of the screen, including the home-indicator inset, so the dim strip under the buttons is gone. The map above the sheet stays. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.10.5': [
        'Force open scrolls so the top of that alert is in view, then a short blue ring fades off. It does not stay highlighted. Wide timetable exports paint the STN column in light slate even when the phone is in dark mode. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.10.4': [
        'A closed poll shows the results to everyone, including people who never got a vote in. Voting waits for the saved sign-in, uses that token, and retries once if the network drops. The vote and reply toasts no longer show the raw Firebase network code. Alert posts longer than 700 characters collapse with See more. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.10.3': [
        'Dev Mode Commuter Feedback photos accept taps again. The chat wallpaper was swallowing the click, so the full-screen poster preview never opened. Tapping a photo now opens that same preview. The commuter inbox and the alerts feed are unchanged. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.10.2': [
        'Dev Mode Commuter Feedback opens an attached photo in the same full-screen preview commuters get from a service poster. The panel shows that preview itself, above Dev Mode, and keeps the feedback hash. Several photos in one message can be swiped or stepped. The commuter inbox and the alerts feed are unchanged. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.10.1': [
        'Feedback photos still use the service-poster preview, but admin.js now lifts that shared overlay above Dev Mode itself. This covers warm GitHub preview and PWA sessions whose already-loaded hashed UI bundle predates the shared-preview lift. The attachment allowlist is unchanged. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.09.4': [
        'Inbox photo taps use the same full-screen preview as service posters. The allowlist is unchanged: Firebase Storage and catalog posters only. A second admin lightbox is no longer used for those taps, and the preview sits above Dev Mode. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.09.3': [
        'Tapping a commuter photo in the inbox opens the original image and keeps that preview above the thread. Storage photos with no file extension still open. The preview no longer depends on a second tap or a new browser tab. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.09.2': [
        'Tapping a commuter photo opens the original image in the preview. The feedback filter menu can use the full toolbar width so WhatsApp number stays on one line. Map station cards keep dark text on the white popup in dark mode. Signing out clears the on-screen admin chat and starts a new chat on the same device id. Signing in later merges that signed-out chat into the account thread. Admin keeps one person for that device, and those messages stay labelled Sent while signed out. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.09.1': [
        'Experimental features can be allowed for a region, a route, or one device, and they stay on until an admin turns that switch off. Map for KwaZulu-Natal opens for commuters in that region, not only a pinned route or a single device grant. Within 5 seconds of open, an enabled commuter refetches the flags. If a feature was turned off and that screen is open, a toast says so and the app refreshes. Feedback inbox has a filter between Export All and Refresh for email, WhatsApp, attachments, and trip plans. Tapping a commuter photo opens the preview. Live checks show Restart only after a failed check. A pass asks Proceed or Cancel before sharing the train. Sharing is as the train only. The parked prompt no longer describes a background watch. The tracking card reads Train 0755 Paused, with Real-Time and Timetable on their own lines, and on-rail distance turns red past 400 m. Zoomed-out train glyphs hide the number. A stopped share drops the card and the glyph. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.08.3': [
        'Live map keeps a moving shared train in view until the commuter pans or zooms. A pan that leaves the train off screen stays put. Opening a live share link flies to that train and paints its rail line. If the share has ended, a toast says the train is no longer being shared and the map stays closed. The tracking card title is Active Train 1151 or Paused Train 1151, with the share button on that line and the journey underneath. The close control is gone. Minimize stays. The late or early line is a dotted button that opens the full timesheet. The status line reads Real-Time: Last seen near Pretoria - 04:25:26. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.08.2': [
        'Admin train test is not blocked by the rail vet. A signed-in operator can share as the train from anywhere; the off-track prompt, dwell prompt, and direction prompt do not pause or stop that share. Commuters still get those checks. While a commuter is off the rail, Still on this train waits 15 seconds before it can open again. Regional breakdown labels the big number as users and the small number as sessions. People today and Sessions today are the totals. Cards count a person once per region value on their hits, so they are not a split of people today. No region on the hit is separate from an unrecognised region value. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.08.1': [
        'Live tracking (operator test). Tracking card shows Origin → Destination on one line, a state pill (Active, Paused, Stuck, Cancelled), the pause reason in plain words, Last seen at X only within 220 m of the platform (350 m when parked) else Approaching X, an early/late chip against today’s timetable interpolated between stops (red late, blue early, green on time), speed in red above 65 km/h, and heading as words. Sharer: only today’s timetable trains inside the 45 minute window, never banned, specials allowed (admin override keeps bypass but now gets the hard off-track and dwell checks). Moving against the train’s direction holds for 20 s, then pauses with a reason and asks Still on this train; every prompt times out at 90 s and stops the share (no_answer). Parked 4 min at an intermediate platform asks Is the train moving with Still on it, Train is stuck here, Train was cancelled, I got off; stuck paints the glyph amber, cancelled files a quick delay report and stops. Receivers vote up/down (ride_votes/{routeId}/{sharer}/{voter}); 3+ downs at 2x ups and net 3 within 20 min hides the pin and asks the sharer once, second strike stops. Onboard loop runs 3 s on a Web Worker ticker so background tabs keep publishing; GPS watch re-arms on visibilitychange/resume. Receiver glyph faces the timetable bearing, never flips on destAlong, holds pose on ≤120 m backward jitter, and glides along the GOLD rail only. ride_pings adds trainStatus and voteResetAt; rules add ride_votes. Deviation logging scaffolded only (buildDeviationSample, no writer). Map gold hashes repointed. Sitemap lastmod bumped. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.07.3': [
        'User Trust splits Joined and Last activity. Last activity names the newest real event, because the old last-seen line was often just a trip plan. Open actions use the same blue button. Reply, Edit alias, Shadow ban, and Lift ban share one button shape. The profile lists live pins and the signed-in ride log. Guest shares still only appear while the pin is live, and coordinates stay off the account. Operations Roadmap is full width, with New ticket on its own row. Alert hold menu is a compact list. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.07.2': [
        'Route timetable pages have a Download button on each sheet. It pins that route and opens the in-app grid with Opening Next Train. Route and corridor pages show a static network map and a link to the full map. Service Alerts Active, Scheduled, and Archived panes stay visible when those tabs are open. Schedule Exceptions Load reads the region timetable, and parts 1 to 4 are accordions with the grid banner closed at start. Community monitor names open the same user lookup as Planner Telemetry. A Trip Plans user filter also limits Fails to that user. Fare corrections can be Refuted into their own section. Planner treats a trailing Station as the same stop, and it will not search or log a trip that starts and ends at one station. Fail cards keep the app version inside the card. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.07.1': [
        'SEO document titles: corridors and regions lead with Metrorail and end with | Next Train. Route titles are "{A} to {B} 2026 Metrorail Train Times | Next Train". Homepage title and description stay Metrorail Next Train | 2026 PRASA Train Times and Schedules. Western Cape public holiday dates display as 01 January 2026. The holiday page keeps that calendar and lists Public Holiday timetables only for routes whose sheet has times, with a jump list at the top. Route, region, and corridor landings open the in-app Alerts sheet for that page route or region. Guide spells out Passenger Rail Agency of South Africa once, notes major disruptions inside the app, and answers how to download the app (home screen install, Android Play testing). Sitemap lastmod bumped. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.05.2': [
        'Schedule dump: Crossmoor Saturday inbound 9673/9681 times restored to the afternoon (Montclair–Durban). User Trust lookup is a structured card with mailto/tel contacts and Open chat / trip plans / fare votes / fails / crashes / bans. Fare correction ticket photos stay under Storage fare_tickets/ with RTDB fare_ticket_photos; Open fare votes filters Planner Telemetry Fares for that device and each card has Open ticket. Admin fare cards spell board Peak/Off-peak + Quoted Single, collect weekly/monthly without Approve into live Single, and CSV exports ticketType/quotedTicketType. quotedTicketType is always single on the vote payload. Planner fare modal UI unchanged. Alert composer Channel poster line updates immediately on audience chip toggles and ignores stale live-count fetches so a deselected region cannot linger in the summary. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.05.1': [
        'GitHub schedule dump replaced with the operator 5 Oct 2026 export (KZN sheets dated 5 October 2026; Durban Yard rows stay coordinate-only). grid-order MANUAL table refreshed from the operator extract with runtime RTDB helpers kept, and a few extract truncations (Strand sat, Nolungile weekday, Hercules-Koedoespoort) aligned to dump columnOrder. SEO sitemap lastmod bumped. Analytics events yield past paint via requestIdleCallback/setTimeout so station taps are not blocked by gtag/Clarity. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.04.5': [
        'Polls: NEXT TRAIN ACTIVE/INACTIVE POLL sits above the question. More space before View Poll Results; that control shakes the answer buttons with the existing vote-first toast. Long answers stack full-width. Admin Allow multiple answers (off by default) uses select-then-Submit vote and stores optionKeys. Catalog adds 2026 fare adjustment and commuter mass meeting monthly fares posters. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.04.4': [
        'Analytics lean-up: SEO Open in Next Train paths tag src=seo and same-origin /routes|/regions|/corridors referrers skip deep_link_open (seo_page_view stays the SEO signal). trackAnalyticsEvent always attaches region_id (and region) from the payload or userRegion. view_full_grid fires once per open session; day/dir switches and schedule repaints do not re-count; close clears the session. Sidenav Network Map fires one open_interactive_map instead of three. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.04.3': [
        'Polls: View Poll Results sits under the answers and asks for a vote first (no tally fetch until this device has voted). Footer is NEXT TRAIN [green pulse] ACTIVE POLL or NEXT TRAIN [red static] INACTIVE POLL. poll.active still means the notice has a poll. Voting window is additive poll.closesAt (missing inherits alert expiresAt, or stays open). Admin compose has a dedicated poll close, clamp ≤ alert expiry, and scheduled closesInMs. Publish writes polls/{id}/_meta.closesAt so rules reject late votes. Votes PUT to polls/{id}/{uid} (one anonymous uid). Empty-body compose is allowed when a poll or poster is present. No commuter What’s New. forceShow stays false.',
    ],
    'V9_10.04.2': [
        'VIEW FULL TIMETABLE keeps one open intent. Stay on Next Train and the grid opens once sheets land. Tab change, hub, another modal, or a route swap cancels it so a late load cannot stack overlays. Alerts: admin pin (compose, hold picker, notice modal) puts any post at the bottom of the feed with a pin SVG left of the severity chip. Polls hide results until this device votes, then always show percentages. Optional showRawCounts adds the tally in brackets, e.g. 50% (2). Live footer is NEXT TRAIN POLL with a green opacity-only pulse. What’s New covers the timetable wait only. forceShow stays false.',
    ],
    'V9_10.04.1': [
        'Same-region corridor swap no longer paints the previous route on VIEW FULL TIMETABLE. Parsed $schedules carry _routeId; route change clears mismatched slots before reload; the grid refuses untagged or wrong-route sheets and refreshes when the matching bundle lands. What’s New covers the timetable route match. forceShow stays false.',
    ],
    'V9_09.26.1': [
        'Special trains (exclusion type special) stay on the live board, upcoming list, transfers, and Trip Planner graph. Banned / no-service exclusions stay skipped. Live board title is Special Train when that exclusion applies. Welcome and About logos use loading-logo-splash.webp with width and height; manifest and Open Graph stay on the PNG. First-paint shell keeps min-height 100svh and does not pin --nt-app-h / --nt-shell-h until the viewport is at least 240px. Planner Telemetry Fails cards and contributors show appVersion. What’s New covers special trains only. forceShow stays false.',
    ],
    'V9_09.24.14': [
        'html2canvas ignores flex, table-cell, and vertical-align, and a fixed 42px heading height pins the baseline to the floor of the blue strip. Direction titles are now a 22px line with even padding, left-aligned. Agent rules: test branches on *.next-train-lab.pages.dev, not github.io. No What’s New. forceShow stays false.',
    ],
    'V9_09.24.13': [
        'Export direction titles (PRETORIA to PIENAARSPOORT) are 22px and vertically centered in the blue strip with a table-cell. They stay left-aligned. Nothing else in the extract changes. No What’s New. forceShow stays false.',
    ],
    'V9_09.24.11': [
        'Export cells lift ink with extra bottom padding. html2canvas ignores vertical-align middle and still paints on the baseline. Empty train-status rows are dropped on export so numbers are not pinned under an 11px gap. Direction strips use the same padding. Light rows and borders stay. No What’s New. forceShow stays false.',
    ],
    'V9_09.24.10': [
        'Timetable export cells vertically center station names, times, and train numbers. The corridor double arrow is a type mark, because the SVG was painting as a small left arrow. Light rows, borders, and the route-title fit stay. No What’s New. forceShow stays false.',
    ],
    'V9_09.24.9': [
        'Commuter Notice train numbers stay the V9_09.22.1 system-ui regular 18px face, with letter-spacing left normal. Direction titles start larger and shrink to fit a short timetable. The corridor line is black, with a middle-aligned double arrow. Light export rows and borders stay. What’s New covers the notice heading. forceShow stays false.',
    ],
    'V9_09.24.8': [
        'Ticket Prices uses the board card surface in every dark pack, including Classic and Earthy. The white mix on the fare sheet is gone. Check for Updates no longer says the look goes back to Classic light. Agent rules say grid exports are light mode only. What’s New covers the fare card and the update line. forceShow stays false.',
    ],
    'V9_09.24.7': [
        'Timetable extracts stay on the light sheet. Time cells use only a right and bottom #e5e7eb line, the same edges as the station column, so the grid is not a doubled dark box. Blue and white rows stay. No What’s New. forceShow stays false.',
    ],
    'V9_09.24.6': [
        'Wide timetable exports that show the STN column shrink the train number from 18px to 17px. Exports without that column stay at 18px. No What’s New. forceShow stays false.',
        'Timetable extract time cells no longer use border-gray-200, which dark mode paints as --nt-border. Every extract cell border is forced to #e5e7eb, the same light line as the station column. Blue and white row shading stays. No What’s New. forceShow stays false.',
    ],
    'V9_09.24.5': [
        'Leaflet only: Berea Road splits at Duff\'s Road into two selectable lines that reuse the kzn-bridgecity gold vertices, Berea Road to kwaMashu and Berea Road to Bridge City. The kwaMashu line has its own editor points. No new GeoJSON. Timetable route stays one kzn-bridgecity sheet. No new What’s New card (Ticket Prices keeps id V9_09.24.5). forceShow stays false.',
    ],
    'V9_09.24.4': [
        'Network map hop-stitches kzn-bridgecity: Berea Road to Bridge City stays on the trunk, Duff\'s Road to kwaMashu is a second polyline. Fork editor: kwaMashu / Bridge City arms, one-tap Duff\'s Road split, live preview, Clear resets the split. Gold bake is kept so the spur can still be sliced. Export direction titles are a 22px line with padding html2canvas actually paints. Relabel of this ship (live is V9_09.24.3). Header day chip still painted once from the saved region and holiday map. No new What’s New card (holiday card keeps id V9_09.24.4). forceShow stays false.',
    ],
    'V9_09.24.3': [
        'Applied the operator Pretoria-Mabopane gold-track patch (public/tracks/rail-tracks-GP.geojson only). Push sweeps points out to the circle rim and pinch resizes it. The track editor panel can hide. Trip-map hubs use the network-map major dot. Trip distance uses a middle dot and the title colour. What’s New mentions the hub dot only. forceShow stays false.',
    ],
    'V9_09.24.2': [
        'Empty public-holiday grids name that day (or the holiday) instead of Saturday. Planner no-match copy asks for a timetable reply and sits a Reply button beside Open Network Map. Trip map subtitle adds the fare-modal distance. A hop uses a baked corridor that actually lists both stations, so Hercules to Belle Ombre follows the rail. Incident dashes paint on the network map only for lines on screen, and on the trip map when both stations are on that trip. Network is slow saved-times toast is orange. What’s New covers the holiday wording, the rail, and the distance. forceShow stays false.',
    ],
    'V9_09.24.1': [
        'SEO route first and last are departures from the origin station (Pretoria 5:12 towards Mabopane, not the Mabopane arrival). Desktop landings use the width of the window. Phones stay a single column. Header region CTA is gone. The blurb button is gone. Download line is “To Download this time table, Open Next Train online”. Fare note says weekly and monthly include the return. Province and line in the facts card link to their SEO pages. Insight copy is an About this route card above the station list, omitted when empty. Preview copy says the timetable works offline. Slow network confirm stays: it only appears when the update did not download, and Proceed can still clear the offline copy. No What’s New. forceShow stays false.',
    ],
    'V9_09.23.1': [
        'Empty Saturday grids name the open route and add Plan this trip. EXPRESS cells render as EXPR (tap explains the skip; export and SEO use the same text). A VARIANT row with MONTE_VISTA labels the column Via Monte Vista and is not a station. Fare No asks for ticket type before the amount and stores ticketType; approving a quote writes config/planner_fares only for single. Track editor can drag station pins (config/map_stations), save a y-junction (config/track_forks), and push vertices inside a circle. SEO landings keep every fact and add a sticky Open in Next Train bar. Version probes fetch same-origin /app-version.json only. Map iframe drops the duplicate allowfullscreen attribute. What’s New covers the weekend board and EXPR only. forceShow stays false.',
    ],
    'V9_09.22.1': [
        'Ship label is V9_09.22.1 (not 21.19). nexttrain-edge routes stay attached. CHANGELOG_DATA[0] stays V9_09.21.1 Open to the board. No What’s New after 21.1. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.19': [
        'nexttrain-edge routes are attached again (/_astro, /icons, sw.js, app-version.json). Cache Rules were never applied; do not run apply-nexttrain-edge-cache-rules.mjs while the Worker is live. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.18': [
        'nexttrain-edge is detached. Production Cache-Control for /_astro, /icons, sw.js, and app-version.json is zone Cache Rules plus header transforms (zero Worker invocations). HTML is still not long-cached. Apply with apply-nexttrain-edge-cache-rules.mjs. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.17': [
        'The i next to a user id opens a quick User sheet modal (joined, alias, trip last seen, feedback, contacts) from cheap per-id reads. Look up more still runs the full User Trust search. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.16': [
        'User Trust lookup now builds a profile (alias, contacts, trip/fare/fail/crash counts, live share, community) and can Open chat or Start chat into Feedback. Planner Fails/Trips/Fares stack user id above the date so the date cannot hide the id, and Fares shows the inferred default route. Feedback aliases replace raw user ids across admin lists. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.15': [
        'WC public-holiday landing now says some holidays use the Saturday timetable and to check Next Train when PRASA announces the day. Admin hold-to-edit is back (hold-to-react no longer steals admin bubbles). Hold the blue ticks for sent/delivered/seen times. Version and saved route sit on separate rows so the route is readable. Feedback photos open the admin lightbox without waiting for data-alert-ready. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.14': [
        'Pretoria-JHB corridor Open / Plan links go to ?plan=PRETORIA~JOHANNESBURG so a first visit skips Welcome and opens the trip plan. Corridor page ships a weekday 10:00 trip-plan screenshot like route landings. SW navigateFallback now denylists sitemap.xml and robots.txt so an installed PWA cannot paint #home over the urlset. Admin inbox version chips no longer start hold-to-edit. Sentry also ignores ResizeObserver loop completed with undelivered notifications. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.13': [
        'Feedback inbox shows a map SVG next to email and phone when sys_logs/trip_plan_users has that device, using one index GET with the feedback load (no trip_plans dump, no per-thread search). Alert view counts are gone: the Alerts overlay no longer POSTs /alerts/impression or /admin/alert-impressions, and the community Worker no longer serves those routes or hourly impression-dedupe cleanup. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.12': [
        'Planner Telemetry Fails and Fares expand on click to show contributor user ids, same pattern as Trip Plans hit history. All three tabs start on Sort: Recent; opening the panel no longer resets to Count. Crash Analytics app version is a build-notes chip like Feedback. Resolve All sits inside the opened device log, not on the collapsed header. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.11': [
        'Live share GPS was greying at 15s because a silent Android watch never one-shot a new fix, pagehide cleared the share watch, and cached OS timestamps made a live callback look 50s stale. Sender now eager-refreshes GPS at 8s (getCurrentPosition maximumAge 0 + watch restart), keeps the share watch across pagehide, stamps callback time to now when the OS timestamp is old, and has a Refresh GPS button on the tracking card. Share checks no longer block when a train stop list cannot be built: fall back to the painted GOLD corridor (9113 at Pretoria). Projection does the same. No What’s New (live share stays hidden). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.10': [
        'Removed the Points and badges What’s New card (hidden while operators test it). forceShow stays false on every card, including V9_09.21.1 Open to the board. Unread badge still uses CHANGELOG_DATA[0].id, so that splash card is what lights Options What’s New after a force-update, not an auto-open. No new commuter card. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.9': [
        'Tracking card title is Train {id} with destination and Paused/Active on the next row so the share/min/close cluster no longer eats the headboard. Open card drag uses touch-none plus a saved session position so it stays movable and does not snap back to the pill. Live interpolation and grey stale window are 15s (was 12s); 4s GPS publish stays. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.8': [
        'Live-train pill snaps to the painted GOLD LineString (trackCoords / the green polyline), not the station-to-station chord. That chord is why 1100 sat south of Koedoespoort with both ends off the rail. setIcon now reapplies rail-tangent yaw so the long axis stays on the line when the share greys. Tap locate and Welcome autolocate are unchanged. No What’s New (live share stays hidden). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.7': [
        'Startup auto-locate runs only for returning commuters. After pin restore, Welcome freezes returning-vs-new before a first visit can mint welcomeSeen. Showing Welcome this page load blocks the OS location sheet even after route pick. Installed PWA/TWA prompt/unknown still counts as granted after that gate. Tap locate is unchanged. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.6': [
        'Restores the V9_09.14.1 splash and startup path on this branch: gray overlay with the 64px pulsing train and Starting Next Train visible immediately, two animation frames then a 700ms drop, welcomeSeen or nt_shell_warm skip before first paint, overlay back in index.astro. Removes the 21.3 blank #1d4ed8 hold, dest-name wait, TWA/browser classifier, and hidden Starting copy. RecoveryLifeline stays the first body node. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.5': [
        'Scheduled alerts were only posting when an operator opened Service Alerts. The live community Worker had no /cron/scheduled-alerts route (404) and the GitHub Actions backup exited 0 because ALERT_CRON_SECRET was unset. Worker cron still publishes due jobs every 5 minutes. HTTP cron now accepts GitHub Actions OIDC (audience nexttrain-community) so the five-minute workflow can publish without a shared secret. Admin also arms a 60s publisher after sign-in so a signed-in hub does not wait for the accordion. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.4': [
        'Automatic force-update toasts only after the incoming service worker is waiting or installed. Dump-ahead of production (github.io/jsDelivr newer than nexttrain.co.za) stays silent and does not claim a host shell that is not on disk. Origin-newer already_current unsticks once with no toast so the next boot can download, then toast and restart. Check for Updates and NUKE still download-then-swap. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.3': [
        'TWA boot no longer invents a second 64px splash. html/body first bytes and the first head rule stay #1d4ed8 until dest names paint so hashed canvas #e8eef4 cannot flash white. Unknown Android (TWA first tick) stays unclassified and keeps the blue cover; only a definite desktop/iOS browser tab hides it. Overlay is the first body child. No train logo on the hold. Starting copy still waits 8s installed/unknown, 2s definite browser. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.2': [
        'Alert view counts were stuck at 0 because notice_impressions was .write false and the community worker authenticates as nexttrain-telemetry@metrorail-next-train.iam.gserviceaccount.com (Google OAuth is scored as that user, not an admin bypass). Rules now allow that SA plus operator emails to write count/updatedAt nodes. Client POST sends JSON, restarts the dwell observer after Alerts is visible, and counts tall poster cards that fill the scroller. Worker noticeExists also matches map children by payload id. Deploy firebase-database.rules.json and the community worker or counts stay 0. No What’s New (Alerts stay hidden). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.21.1': [
        'PWA/TWA cold start no longer paints a white canvas then a blank blue sheet after the OS splash. First inline CSS keeps html/body/#loading-overlay at #1d4ed8 with the train logo visible before nt-boot-installed is stamped (hashed html,body canvas !important is #e8eef4). Starting copy stays hidden until 8s installed / 2s browser. Browser still shows the site immediately. Overlay default is inline #1d4ed8, not bg-gray-100. What’s New: splash to board, Starting if slow. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.11': [
        'Live share fuses DeviceMotion / DeviceOrientation (accelerometer, gyro, compass) on the sender after a tap (iOS requestPermission). GPS stays the place source of truth. Fused heading and speed fill existing ride_pings heading/speedMps; motionClass still/walk/ride is an extra field on the same node. Sender IMU ticks predict from the last GPS rail pose only (ride class) and never compound a previous IMU step. Still writes speed 0. Receivers compact and paint motionClass: still pins the hull, ride uses fused speed for the 12s rail glide, missing/junk class stays GPS-only. Tracking card never invents a cruise speed. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.10': [
        'Schedule exception step 2 banner can isolate weekday, Saturday, Sunday, and public-holiday grids via exclusions/{route}/_grid_notice.days. Missing days still shows on every schedule. Community name-row marks are 77 then the medal SVG (no asterisk, no Points). Live-share checks paint green pass, amber defer, red block; Decision is an Outcome strip (train / deferred / blocked), not a list row. Direction-until-movement and no-speed are defer; person outcome is defer. Live-train pill stays on the painted LineString: interpolation never geographic-lerps, never aborts at 180 m, never yaws from phone GPS. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.9': [
        'Live-share links check ride_pings first. If that train is no longer being shared (Stop or expired), the app toasts Train {id} is no longer being shared and stays off Map. Paused shares still open view-only Map. Scheduled alerts: Refresh is no longer the only publisher. Worker cron still runs every 5 minutes; /cron/scheduled-alerts plus GitHub Actions every 5 minutes call the same runScheduledAlerts when ALERT_CRON_SECRET or TTL_WIPE_SECRET is set. Pushing workers/nexttrain-community on main deploys the Worker so Cloudflare cron triggers actually update. Ad inject is unchanged: 4 attempts after stabilize (now, +30s, +1m, +2m), each with a 15s script timeout, then stop until the next page load. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.8': [
        'Applied the operator gold-track patch for JHB ↔ Midway/Lenz (jhb-midway) into public/tracks/rail-tracks-GP.geojson only. Station list is JOHANNESBURG through MIDWAY, LENZ. Vertex count stays 702. WC/KZN/EC and other GP corridors untouched. Live-train snap and the tracking pill path already use ridePathForRoute from the baked rail-tracks GeoJSON (painted corridor), not Leaflet OSM rail tiles. Installed PWA/TWA keep the #1d4ed8 splash color over the board until dest names paint, or 8s, then Starting Next Train; App stuck? Get help waits a further 15s of that Starting screen. Browser has no splash and shows the site immediately; Starting only after a 2s empty cold start. Fast boards still reveal as soon as dest names paint. No splash-to-content transition. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.7': [
        'Tracking Map gate is canOpenTrackingMap: canAccessPilotSurface(map) (admin + experimental Map pin/grant) or session-only live-share follow. allowHiddenTabs is no longer a bypass. #map hash, last-tab restore, popstate, and in-app #map clicks use the same gate. Follow stays in sessionStorage and clears when the recipient leaves Map. Bottom nav Map stays hidden for follow-only. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.6': [
        'Inbound /og/l/{train}/… and ?live= open Map view-only (allowHiddenTabs, live-follow session flag so applyPilotChrome cannot bounce commuters). focusTrainOnMap keeps allowHiddenTabs and paints the tracking card without Share/Pause/Stop. Community title chip stays hidden; named bubbles show medal SVG + " * N Points" on the name row far right; grouped consecutive messages omit both name and marks. New posts snapshot marks when showMarksInCommunity. Force-open Alerts and holiday reminders wait for isSettledForAutoNotices (stable + no force-update + no in-flight ad inject). clever-ads.js untouched. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.5': [
        'Boot logo stays until dest names (or Welcome) paint, then two frames, then the overlay drops. holdReturningShell no longer adds nt-shell-ready from welcomeSeen, which hid the logo over a white empty card. Live-train interpolation and grey stale window are 12s (was 7s); 4s GPS publish stays. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.4': [
        'PWA/TWA update: FORCE_UPDATE peeks published app-version.json from origin plus jsDelivr/raw/github.io and newest-wins, so a stale SW/HTTP cache cannot report 20.1 when 20.3+ is live. Install the incoming worker before skipWaiting. Do not write app_installed_version before the new shell runs. Same-URL reload (no numeric ?v=) so iOS home-screen bookmarks keep localStorage. Leftover ?v= hops to the clean start URL before minting a device id. Pin/welcomeSeen/userRegion mirror into IndexedDB and resurrect; any defaultRoute_* counts as welcomeSeen. Force-update restart cap 3 plus one unstick. Check for Updates names the published version. NUKE polls every 15s while visible and logs when found, whether the incoming shell downloaded, and when restart implements it. Console logs new versions found, downloaded yes/no, and restart timing. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true. nexttrain-edge now no-store for /app-version.json and /sw.js (needs wrangler deploy).',
    ],
    'V9_09.20.3': [
        'Live trains: station-approach slowing stays. Interpolation caps at 7s; a successful GPS ping cancels the glide and retargets. Broadcast every 4s while testing (all speed bands) so a ping can land before the 7s cap. After 7s without a successful ping, sharer and listeners pause to grey (staleGps). compactPingsForMap switches the train glyph to another rider’s fresh ping; if nobody is reachable the last point stays grey. Receivers locally grey even if the sharer cannot write. Slow/station GPS still counts as an accurate ping. No What’s New (live location stays hidden). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.2': [
        'Planner fare: No left, Yes right. Fare - Single Trip plus Return, Weekly Mon-Fri, Weekly Mon-Sat, Monthly from zones_detailed (peak table, profile multiplier). Peak clock uses compactTime so 5:10:00 is not 5:10:. Service Alerts catalog poster preview sits in the message field with withBase. Tracking card title is dest Train id, opens from the green pill, and is draggable. GPS speed: displacement inside the accuracy circle is 0 even when the OS reports ~5 km/h; real 5 km/h walking still reports once the fix leaves that circle. Live OG image is /og/train/{id}/...png (no SVG fallback, cache bust wa11) so WhatsApp cannot wrap live.png query strings. No What’s New for alerts, OG, or live tracking. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.20.1': [
        'From 19.11: tracking card keeps last finite GPS Speed / GPS / On rail / Accuracy after Pause (0 km/h when stopped). Pause pings keep heading, speed, and accuracy; map click payload passes those metrics. Alert full view uses the feed poster currentSrc and keeps src on close (no canvas toDataURL). Returning-user white screen: board is no longer inline visibility:hidden (CSS hide until nt-shell-ready; pageshow re-reveals; shell height ignores sub-240 first readings). Did not bring 19.12 80 m yaw look-ahead or 19.13 interpolation removal. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.11': [
        'Schedule QA uses Target Region (Matrix & Scan); the extra QA region select is gone. Alert full view paints the already-decoded feed poster (object URL / canvas snapshot) instead of refetching. Earthy Close Timetable, fare Close, planner tips Got it, and View trip plan on map use the same readable CTA ink as Alerts Close. Classic dark Max. Single Fare chip stays white with navy text. Admin NUKE keeps Classic/Earthy, light/dark, and holiday Got it seen keys (no boot remap when the pack FLAG is missing; holiday dismiss map in IndexedDB). No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.10': [
        'Replaced public/data/full-database.json with the operator export as-is (lastUpdated 19 Sep 2026 17:54). SEO SSG and the GitHub waterfall read that dump. WC zone fields updated (Cape Town-Wellington and Strand Z3, Malmesbury Z3, most Cape Town metros Z2). Public-holiday nest is whatever the export contained. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.9': [
        'Planner trip fare distance uses baked destA to destB km and drops --- fork rows from shared WC sheets (Cape Town-Wellington ~72 km, not 156 km via Strand/Stellenbosch). Same static-map hop graph as the zone audit. loadRegionBundle is exported from rail-tracks.js for that lookup. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.8': [
        'Zone km follows static PRASA network maps (network-map_wc.png forks: Century City vs Mutual, Strand vs Stellenbosch vs Northern Line) via baked stationNames and STATIC_ROUTE_PATHS, then painted-rail destA to destB. Cape Town-Wellington is ~72 km, not the 144 km sheet union. Live trains always sit on the painted corridor. Leaflet train tooltip and wake chevrons are gone; tap a train for the tracking card, tap the map to close it, share pill is green while sharing. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.7': [
        'Live share OG: ?live= + rt= is a live card not a timetable. Canonical URL is /og/l/{train}/{route}/{dest} so WhatsApp does not wrap the query and scrape the grid. Worker HTML is no-store. Humans 302 to /?live= and open Map. Train glyph snaps to the painted rail, yaw follows local tangent with the tip toward travel, interpolation still station-slows. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.6': [
        'Planner trip fare is always on. canShowTripPrice returns true. isFeatureEnabled(tripPrice) ignores leftover RTDB config/features and device grants. Trip price is removed from GRANTABLE_FEATURES and the System Controls experimental accordion. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.5': [
        'Live trains glide along the painted rail between commuter GPS fixes (source of truth). They slow in the last ~160m of an active station and dwell briefly when the ping is at the platform, then leave with the next GPS. Installed PWA/TWA eagerly locates on startup even when Permissions API says prompt/unknown (denied still blocks). Failed silent locates retry instead of sitting on the 120s debounce. Welcome close kicks auto-locate. Next Train Found: toast uses force so Locating’s 1.2s gap cannot swallow it. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.4': [
        'Service Alerts drill titles: Notifications (not push-notifications-panel), In-app alerts, Service Alerts. Header id is push-notifications-header-btn so tile chrome hides. applyAlertHubView runs before the quiet Back return so hub tiles cannot sit above compose. Inbox Options stays top-right; long emails/phones wrap in the left column (break-all, no 220px cap). No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.3': [
        'Alert lightbox: Close lives in a bottom bar so an empty img cannot center it. Full view copies the decoded poster currentSrc/blob instead of refetching. Pinch/pan is CSS transform on the image stage with touch-action none and gesture preventDefault so the Close chrome does not page-zoom. tripPrice defaults enabled + * for lab, prod, and seed; enabled with an empty routeIds list still means all corridors. Matching fare vote thanks only; ticket photo stays on the disagree path. Planner telemetry Fares tab no longer inherits Trip Plans infinite-scroll (load-more and paint are trips-tab only). No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.2': [
        'SEO insights: Randfontein / Lenz / Naledi Langlaagte manual-authorisation and Croesus turnback; De Wildt connection tips plus off-peak test-train caveat (no pasted clock list). SeoFareTable states weekday 09:30 to 14:30 40% adult and 50% pensioner, military veteran, scholar. Window stays 09:30 to 14:30 (not the 09:00 to 14:00 WhatsApp shorthand). No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.19.1': [
        'SEO: keep View and download SERP copy. Regenerated sitemap lastmod. Pretoria–JHB corridor page (gauteng-pretoria-jhb-line) adds three-train Pretoria to Johannesburg copy plus a trip-planner link without removing the existing blurb or route list. Route landings add SEO_INSIGHTS after station serves (KZN maintenance/speed, Randfontein shuttle, Pienaarspoort mix, Saulsville frequency, Midway/Lenz rehab, Kempton sinkhole and 0618/0619 Blue Train/Rovos, Irene as a subset). Constants dl shows calculated along-published-stops km. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.15': [
        'SERP copy leads with View and download PRASA Metrorail train timetables, plus free/works offline. Route/region/corridor metas match that download intent. No live train tracking in public meta. Titles stay destA-first 2026 Train Times. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.14': [
        'Startup auto-locate on installed PWA / Play TWA: treat missing Permissions API as already granted, remember nt_geo_granted after GPS, one-shot overwrite of a restored last station, pageshow kick, fused GPS (enableHighAccuracy false). The green Found: {station} ({km}km) toast now also fires on silent auto-locate (Locating / errors stay tap-only). App stuck? Get help stays hidden until 15s of visible Starting Next Train. help.html is a light Next Train shell and no longer paints device id / version / URL. Styles stay inline in the document (no hashed /_astro/ CSS). With CSS off, headings, lists, real buttons, Facebook, mailto, and the honeypot hidden= attribute still work. Play Store users are twa_open (app_source: twa, za.co.nexttrain.app). No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.13': [
        'Every SEO route landing now shows a weekday 10:00 Next Train tab screenshot for that corridor (captured from the live board, Devenish Street kept for pta-pien). Regenerator: node scripts/capture-seo-app-previews.mjs. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.12': [
        'Live train share URL (?live=) with Worker OG /og/live.png. Headboard uses timetable last stop (0823 → Mabopane), never corridor destB. Tracking pill drag is finger-aligned to the map pane; locate recentres the sharer on the train; card opens from the pill. Pause-aware header/card/popup (Restart vs Stop). Sharer GPS keeps running off Map and auto-resumes when the path is good; user Pause does not. Listeners drop the ride_pings RTDB watch off Map. Tracking card share top-right. Planner View Trip Plan on Map is slightly blue. No What’s New (live location stays operator-hidden). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.11': [
        'Dev Hub Notifications: audience Everyone / region / pinned route / notify-list route / user id, plus Type (incidents, delays, community, nearby, feedback). Worker matches pinnedRouteIds, accountUid/uid, and categories (legacy tokens still get incidents+delays). FCM icon/badge are notification-icon.png and a dense white notification-badge.png; tag is nt-push-{category}. Account notification types are live (incidents/delays on by default). Rider points slower (share 2, join 1, delay 2, validate 1, first post 5, streaks 5/8; Silver 80, Gold 250, Platinum 600). History dedupes by key. Contributions group by day. Badge fill uses shareStreak. Community chip shows marksLabel when signed-in and showMarksInCommunity (default on). No contribution toasts. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.10': [
        'Dev Hub Service Alerts is a hub: two home-style tiles for In-app alerts (existing channel composer) and Notifications (existing FCM sender). The Notifications home-grid tile is gone (data-admin-subview). Review / GSM still skip the hub and open Compose. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.9': [
        'Auto-locate reuses weekday COORDINATES when a later-day sheet (WC public holiday *_pub) omitted them. Station index fills missing lat/lon from weekday_to_a/b; findNearestStation and planner From locate skip invalid coords and fall back to weekday rows. Stations do not move. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.8': [
        'Live board and Trip Planner From silently pick the nearest station only when OS geolocation is already granted, Welcome is done, Next Train or Trip Planner is visible, and a route is pinned. Auto-locate never opens a permission prompt, never overwrites a From field the commuter is picking or has already set, and re-checks that gate after GPS returns. Signed-in users/{uid} PATCHes lastSeenAt, region, lastRouteId, appVersion (throttled). No GPS on the account. Privacy copy drops the promised cookie banner and stops calling device-id diagnostics anonymous. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.6': [
        'Admin Feedback inbox ticks: 1 grey sent, 2 grey when the commuter app fetched the inbox (delivered), 2 blue when they opened Messages (read). Auth-backed PATCH on inbox/{deviceId}/{msgId}. No R chip. Opening a thread no longer writes acknowledged. Commuter Messages stays tick-free. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.5': [
        'SEO route landings: destA-first titles `{A} to {B} 2026 Train Times`. Meta is Updated + in-app route name + Metrorail (PRASA) train schedule + current train ids + max adult single + Next Train next-train/timetable/ticket prices/trip planner. Grid H2 is From {far end} towards {terminus}. Homepage/routes/region/corridor metas pick up PRASA, train times, schedule, updated/current, ticket prices. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.4': [
        'CleverAds top units dock into #nt-ad-scroll-host as one wrapper (pushdown iframe + vendor Close.png). They sit in the Next Train frame and scroll with the board. The vendor X stays tappable; pointer-events are not disabled. Scroll-away is not dismiss. Loaded iframes are never reparented. Already-painted units, including body-level in-flow pushdowns, follow #app-scroll via CSS translate plus a host spacer. #main-content is not translateY-pinned. Occupancy still needs a loaded creative; empty leftovers collapse. What’s New is the ad scroll bullet. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.3': [
        'Toasts are rate-limited: same copy waits, at most four in 30s, 1.2s gap. Red Network is slow / saved-times at most once per 10 minutes. Connection is very slow at most once per 2 minutes. Forced-update retries no longer re-announce every minute. FCM prune 401 does not fail a delivered send. Fallback Worker URL stays. Live V9_09.17.12 update path unchanged: quiet SW, retain --keep 8 --keep-css 30, inline lifeline hide, FORCE_UPDATE still gated by reachability. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.2': [
        'Dev Hub Notifications shows the first FCM error when send fails (Sent 0 of N with tokens kept). Typical cause is the telemetry service account missing Firebase Cloud Messaging API Admin. Fallback Worker URL stays. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.18.1': [
        'Lab FCM Count devices: Dev Hub uses PUBLIC_COMMUNITY_WORKER_URL when the Pages build inlines it, and falls back to https://nexttrain-community.enock.workers.dev when Cloudflare Git omits the var. Fallback stays. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.16': [
        'FCM notification delivery: push_subscriptions records authenticated owner uid, region, route ids, environment, enabled state, and refresh time. Turning Notifications off marks the registration disabled. nexttrain-community adds an allowlisted-admin-only HTTP v1 sender with all / region / route targeting, production / lab separation, TTL and urgency, invalid-token cleanup, and Next Train-only click links. Dev Hub adds a Notifications panel with audience count and confirmed send. Production, GitHub preview, and lab workflows inject PUBLIC_FIREBASE_VAPID_KEY. Firebase rules bind each subscription to auth.uid and its device key. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.15': [
        'Applied operator gold-track patches into public/tracks: GP pta-dewildt (refined export 571 verts, PRETORIA > … > WINTERSNEST > ROSSLYN > GA-RANKUWA > TAILLARDSHOOP > DE WILDT), herc-koed (214→218; HERCULES > CAPITAL PARK > GEZINA > DEERNESS > VILLIERIA > PIERNEEFSRUS > QUEENSWOOD > KOEDOESPOORT), germ-kwesine (340 verts; GERMISTON > … > KWESINE), pta-saul (402 verts; PRETORIA > PRETORIA WES > MITCHELLSTRAAT > KALAFONG > ATTERIDGEVILLE > SAULSVILLE, Schuttestraat dropped to match the export), jhb-soweto (full Park Station to Naledi gold, 558 verts; JOHANNESBURG > BRAAMFONTEIN > MAYFAIR > GROSVENOR > LANGLAAGTE > … > NALEDI). KZN kzn-bridgecity (1095→980 verts; BEREA ROAD > … > BRIDGE CITY). Exports take priority over STATIC. fill-chords / smooth / audit stay held. No What’s New. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.14': [
        'Live-board Ticket Prices (#fare-confirm-note): Z1 keeps “Prices are subject to change. Confirm at station.” Z2+ / unknown: “Shorter Trips may cost less. Confirm at station.” Planner experimental note unchanged. Account signed-in order: Points, Community identity (display name, photo default off, Passenger Type), flat Theme rows (nt-prefs-flat hides accordion on Account only), disabled Notifications accordion. Badge cells are buttons opening #account-badge-how-sheet; streak_5day requires streak_3day. Vibrations renamed Haptic feedback with two offset phone outlines. Delete requires typing DELETE. Display names run checkContentSafety({ allowLinks: false }) plus URL block; toast “Choose a different name.” Signed-in users/{uid}/prefs hydrates remote-wins then write-through (theme, colourPack, hapticsEnabled, passengerType, showPhotoInAlerts, updatedAt). getThreadDeviceId prefers $account.chatDeviceId = oldest linked device; local next_train_device_id is still minted and recorded. What’s New is the ticket note only. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.13': [
        'Planner Trip fare on a single route (direct or same-route shuttle) is min(km zone, confirmed corridor long zone). Gauteng dump {sheet}_zone is confirmed until config/route_fares/{routeId}.confirmed is false. Other regions stay km-estimated until an operator confirms. OD Approve (config/planner_fares) still wins. Optional ticket photo after Yes/Send is a create-once sidecar at sys_logs/fare_ticket_photos/{voteId}; the vote does not wait. Fares tab has Confirmed corridor fares + ticket thumbs. Deploy firebase-database.rules.json. Storage must allow fare_tickets/ like feedback_attachments/. No What’s New (trip price is still a pilot). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.12': [
        'Saturday placeholder classification: junction↔junction (Hercules ↔ Koedoespoort) no longer short-circuits as NO_SERVICE, so Dijkstra can use other-route walkarounds (via Pretoria). Stubs like Gezina stay NO_SERVICE / DEST_CUT / ORIGIN_CUT. Same rule for every SATURDAY_PLACEHOLDER_ROUTES id. Planner error Open Network Map calls __ntOpenNetworkMapSheet (sidenav GPS map.html), not switchTab(map). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.11': [
        'Planner fare sheet hides Straight-line and Zone behind data-admin-authed-only. Scholar uses alwaysDiscount (50% any time trains run). Trip fare on planner results is text-xs gray-800. Fares tab Approve writes config/planner_fares/$key (public read, operator write); the planner quotes that price for the same OD, profile, peak slot, and day. Deploy firebase-database.rules.json or commuters cannot read the live prices. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.10': [
        'Deep Network Scan, Schedule QA, Zone Distance Audit, grid-order fetch, and exclusion station walks flatten westerncape/public_holidays so WC *_pub sheets resolve next to weekday/Saturday keys. SEO dump getSheet does the same. Ember colour pack is gone; saved ember (and paper) map to Earthy. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.9': [
        'Replaced public/data/full-database.json with the operator export. SEO SSG and the GitHub fallback read that file. Live boards still prefer Firebase for clocks, bans, and killswitch.',
        'Play TWA za.co.nexttrain.app: persist nt_twa in localStorage, list related_applications (prefer_related_applications stays false), confirm via getInstalledRelatedApps, send app_source/twa_package on page_view, and fire twa_open once per session. The native “Google Play is enabled” dialog is Play Integrity/Billing in the Android wrapper, not map.html. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.8': [
        'In-app route name for ct-flats is Cape Town <-> Retreat (corridor label stays Cape Flats Line).',
        'SEO: regions/western-cape-public-holidays.html lists 2026 WC Public Holiday vs no-service days from SPECIAL_DATES. WC region hub, WC route landings, routes.html WC section, and guide FAQ link it. SeoCrossLinks wires route/region/corridor/index pages. GP/KZN/EC have no *_pub sheets so they get no holiday landing.',
        'Gold-track editor and npm run tracks:apply-patch accept KZN. fill-chords / smooth / audit stay held. Planner smoothPathFromStops cover is 2000 m (same as the map) and still hop-slices with dropOutAndBack.',
        'ContentLayout fires one SEO event, seo_page_view. View_astro_pages is gone. map.html and guide.html pass trackSeo={false} so in-app opens do not get SEO dimensions or that event. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.7': [
        'Account panel copy is commuter-facing: guest pitch no longer names route rooms, delay reports, or trip sharing. Delete confirm and the public delete-help page no longer mention operators. Privacy section 3 drops route rooms and operator logins. Operator emails still cannot use in-app Delete. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.6': [
        'Applied the operator gold-track patch for Cape Town ↔ Bellville (ct-bellv) into public/tracks/rail-tracks-WC.geojson. Station list is unchanged (Esplanade / Ysterplaat / Kentemade / Century City). Vertex count stays 396; worst vertex move ~213 m. KZN untouched. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.5': [
        'Applied a second operator gold-track patch for Pretoria ↔ Pienaarspoort (pta-pien) into public/tracks/rail-tracks-GP.geojson. Station list is unchanged (Greenview still on, Waltloo still off). Vertex count stays 525; worst vertex move vs the previous bake ~136 m. KZN untouched. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.4': [
        'Applied seven operator WC gold-track patches into public/tracks/rail-tracks-WC.geojson: bellville-mutual, ct-well, ct-malm, ct-chrishani, ct-kapteinsklip, ct-nolu, ct-eerst. Geometry is the editor export. ct-well and ct-eerst keep the previous station lists (the Save JSON dumped the shared Northern Line sheet, Stellenbosch/Strand included, which would paint the 194 km skeleton again). bellville-mutual bake now ends at Mutual to match the drawn line. Kapteinsklip station order is still Mutual, not Ndabeni/Pinelands. KZN untouched. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.3': [
        'Applied the operator gold-track patch for Cape Town ↔ Chris Hani (ct-chrishani) into public/tracks/rail-tracks-WC.geojson. Station order is now CAPE TOWN > WOODSTOCK > SALT RIVER > KOEBERG RD > MAITLAND > MUTUAL > LANGA > … > CHRIS HANI (bake had skipped Woodstock, Salt River, Koeberg Rd). Vertex count stays 929; worst vertex move ~1110 m. Kapteinsklip and Nolungile bakes are untouched. KZN untouched. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.2': [
        'Applied the operator gold-track patch for Pretoria ↔ Pienaarspoort (pta-pien) into public/tracks/rail-tracks-GP.geojson. GREENVIEW is back on the baked station list. Geometry is the editor export (max vertex move ~287 m). One Walker→Loftus vertex grazes the Dougall Gautrain probe at 34 m; the hop is not rewritten further. KZN untouched. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.17.1': [
        'Manual gold-track editor on the full /map (Network Lines, operator only). Select a line, Edit line, then Move / Add / Delete dots. Stations is a tap-to-open list so Kapteinsklip can be MAITLAND > NDABENI > PINELANDS > LANGA instead of Mutual. Save downloads a JSON patch; npm run tracks:apply-patch writes public/tracks/rail-tracks-{GP,WC,EC}.geojson and sets stationOrderOverride. KZN is refused. Bake geometry is not rewritten in this ship.',
        'Paint uses geojson stationOrderOverride after the bake loads, otherwise STATIC still wins (which is why Kapteinsklip currently climbs via Mutual: STATIC and the Aug-29 bake both list MUTUAL, while the timetable is Ndabeni then Pinelands). forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.8': [
        'Nolungile only: the Kapteinsklip working is sliced from Philippi, so selecting Cape Town ↔ Nolungile no longer paints a second Cape Town → Mutual line via Woodstock (that was the whole ct-kapteinsklip bake). Main STATIC path is Stock Road after Philippi; Lentegeur / Mitchells Plain / Kapteinsklip stay on the spur.',
        'Bonteheuwel → Netreg and Nyanga → Philippi follow the Cape Flats rails the basemap draws. OSM tags those ways abandoned and splits them into islands, so the tube drape had been a diagonal chord. Fill walks one connected island, including abandoned/yard ways, for those two hops only. Chris Hani and Kapteinsklip bakes are untouched.',
        'forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.7': [
        'Gold tracks: fill only the screenshot hops (allowlist). A full-network stray pass had flattened Tembisa and Saulsville. Walker Street jumps the OSM bridge void along the Metro corridor instead of walking onto Gautrain. Hercules leaves on the Mabopane through rails (north, then east) instead of a 430 m pin chord. De Wildt stays a chord.',
        'Cape Town ↔ Nolungile bake is restitched via Esplanade / Ysterplaat (from ct-bellv). Cape Town → Esplanade is forced onto the northern tracks so the MacGregor Street peel across the Woodstock yard is gone. Nyanga → Philippi is draped. Philippi still forks like Duff’s Road (Stock Road vs Kapteinsklip spur). KZN is not rewritten.',
        'forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.6': [
        'Map gold tracks: stripStationPins now also drops one-sided station-pin hooks (Loftus 11 m, Rissik 34 m). Those were kept because the other side of the pin is a 900 m chord (bridge > 600 m). KZN is not rewritten.',
        'npm run tracks:fill-chords drapes leftover short chords (200 m–2 km, 0–1 verts between stops) onto OSM rails from api.openstreetmap.org, ignoring Gautrain-named ways. True OSM gaps (De Wildt) stay chords. npm run tracks:audit is read-only. npm run tracks:repair = smooth + fill, GP WC EC only.',
        'Schedule QA GHOST_STATION flags junk STATION cells (12, 7.20, Last Updated). They no longer count as missing-coord stops or weekday-only stations.',
        'forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.5': [
        'Blank slab under the Feedback Hub composer: appearance.css keeps non-fullscreen cards clear of the bottom nav with padding-bottom 4.5rem plus a card capped at --nt-app-h - 5.5rem !important. That was harmless while Hub was a centred sheet. Making it full view in 16.2 left the cap in place, so the card stopped 88px short. A keyboard cycle hid the URL bar, --nt-app-h grew, the cap cleared the sheet and the slab closed, which is why it looked like a measuring bug. #messages-thread-modal is now excluded from both selectors.',
        'Feedback Hub is sized like the Community tab and nothing else: position: absolute; inset: 0 over #nt-shell. No JS geometry, no --nt-app-h / --nt-shell-h / visualViewport copy (16.2, 16.3 and 16.4 each chased the wrong cause with those).',
        'HubModals and index.astro put #messages-thread-modal next to #main-content inside #nt-shell, so inset:0 is exactly the box Community fills. The chrome strip above the shell is still covered by html.nt-full-overlay::before.',
        'Composer keeps the Community dock (position: fixed; bottom: var(--nt-kb-h)) and ntFitAppViewport keeps the shell at lastShellH while Hub has the IME open (hubOn, same branch as communityOn).',
        'forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.4': [
        'Feedback Hub slab: 16.3 copied --nt-shell-h into inline height on open. Chrome’s first visualViewport is shorter than the painted frame, so the composer sat above a blank strip until a keyboard cycle remeasured. Hub CSS is now top: --nt-shell-top; bottom: 0; height: auto. JS removes leftover inline geometry. Keyboard still docks the composer to --nt-kb-h and keeps lastShellH like Community.',
        'forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.3': [
        'Check for Updates copy: drop “so you leave any stuck copy behind”. Body is download-then-restart; small line is pinned route stays, look goes back to Classic light.',
        'Admin Build notes card (#admin-changelog-modal) is max 85dvh, notes overflow-y auto with overscroll-contain. Backdrop touchmove/wheel preventDefault unless the pan is on #admin-changelog-notes, so Feedback Hub behind does not scroll.',
        'Feedback Hub stays in the #nt-shell visual hole (not --nt-app-h). nt-full-overlay paints only a ::before strip over --nt-shell-top; html/body stay the chrome colour so there is no white slab under the composer.',
        'Feedback Hub composer docks like Community: position:fixed; bottom: var(--nt-kb-h). iOS ignores visualViewport height on fixed overlays, so shrinking the sheet left the field behind the keyboard. Inner card transform is none so the dock is viewport-relative.',
        'forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.2': [
        'Feedback Hub is a full-screen overlay (covers the blue chrome). Keyboard still shrinks it from the bottom. Dev Mode drops the p-4 inset the same way.',
        'Approved holiday notices can change dayType (Save) or move back to Pending.',
        'Feedback version chips (V9_09.15.9 · pta-pien and every other V-key) open that build’s internal notes. Capture + inline click + deferred skipHash modal so the same tap cannot dismiss it.',
        'Check for Updates opens cache-clear-modal first (what it does / Cancel / Update). Slow-network confirm still follows when the probe fails.',
        'ct-nolu keeps the main Philippi → Stock Road → Nolungile line and paints a second spur Philippi → Lentegeur → Mitchell’s Plain → Kapteinsklip (prefers the ct-kapteinsklip bake). BRANCH_TRAIN_THRESHOLD still holds for pta-kempton. KZN untouched.',
        'Alerts Reply matches footer Close: --nt-primary fill, --nt-primary-fg text. forceShow stays false. FORCE_UPDATE_REQUIRED stays true.',
    ],
    'V9_09.16.1': [
        'iOS Safari zooms the page when a focused input/textarea/select computes under 16px. Commuter fields used text-sm / text-xs / text-[13px] (and text-lg can dip under 16px on a shrunk phone rem). Floor those controls to max(16px, 1em), keep text-lg at max(16px, 1.125rem) and text-base at max(16px, 1rem). Viewport stays maximum-scale=5. Do not bring back PLANNER_VIEWPORT_NO_ZOOM.',
        'Commuter What’s New: typing in a box stays full size on iPhone. forceShow stays false. FORCE_UPDATE_REQUIRED stays true so existing shells hard-reload onto this version.',
    ],
    'V9_09.15.9': [
        'Mutual no longer claims Cape Town \u2194 Retreat. No Cape Flats train calls there; ensureMaitlandMutualAdjacency spliced Mutual in for geometry and the injected stop registered as a served stop. It is now geometry-only.',
        'Philippi is treated as a fork, like Duff\u2019s Road. One Nolungile working of ten (train 9408) detours Stock Road \u2192 Kapteinsklip \u2192 Mitchell\u2019s Plain \u2192 Lentegeur and rejoins at Philippi. A stop carried by a single train on a sheet running four or more is a branch working, not the corridor shape, so it keeps its marker but no longer bends the line. Only ct-nolu and pta-kempton are affected; KZN and EC are untouched.',
        'Trip planner alignment: ct_to_nolu now runs CAPE TOWN > ESPLANADE > YSTERPLAAT > MUTUAL, but the August bake still runs via Woodstock and Salt River, so every Nolungile trip was drawn down the wrong side of the city. sliceBakedHop only slices a bake that carries both of the hop\u2019s stations; anything else falls through to the merged rail graph, which has the Esplanade alignment from ct-bellv. The trip now passes 33 m from Esplanade and 0 m from Ysterplaat.',
        'Still outstanding: some hops have no OSM rail in the Aug-29 bake and are drawn straight (pta-pien Loftus Versfeld Park \u2192 Rissik 937 m, Nyanga \u2192 Philippi 3.2 km). Those need a re-bake. Overpass 504s on every mirror right now; api.openstreetmap.org answers in 3 s, so the bake fetcher should move onto it.',
    ],
    'V9_09.15.8': [
        'Map lines: a timetable sheet carries the whole line\u2019s station skeleton but only one corridor\u2019s train columns. The WC Northern Line sheets list the Wellington, Stellenbosch/Strand and Eerste River branches together, and the map painted through the rows with no times. Cape Town \u2194 Wellington ran STIKLAND \u2192 DU TOIT \u2192 Stellenbosch \u2192 Strand \u2192 Kuils River \u2192 BELLVILLE (194 km). It now paints only the stops its trains serve, so Stikland joins Bellville and the corridor is 73 km. Same fix for ct-kraai, ct-eerst, ct-strnd and eerst-dtoit.',
        'The bake used to push the raw station coordinate on both ends of every hop, so every off-rail station left a spike (Rissik 908 m, Mzimhlope 1122 m, Mayfair 554 m, Kliptown 413 m). build-rail-tracks.mjs no longer injects them, and npm run tracks:smooth applies the same clean-up plus a despike to existing bakes without re-downloading OSM. GP, WC and EC are now spike-free.',
        'Network map prefers the baked corridor when it covers the served stops, instead of re-deriving it hop by hop and re-entering yard throats. Planner and live tracking no longer stub sideways to an off-track station pin (rail-tracks.js appendSeg).',
        'KZN is held as the reference shape: rail-tracks-KZN.geojson is untouched, GHOST_GEOMETRY_REGIONS keeps it painting ghost rows, and verify-map-lines asserts the Duff\u2019s Road fork (kwaMashu 3.3 km branch) survives.',
        'Trip planner and the Duff\u2019s Road fork: a baked corridor is one LineString, so kzn-bridgecity runs Duff\u2019s Road \u2192 Tembalihle \u2192 kwaMashu and doubles back to reach Bridge City. Slicing Duff\u2019s Road \u2192 Bridge City walked that branch, so Durban \u2192 Bridge City drew itself through kwaMashu (27.1 km, 0 m from kwaMashu). sliceBakedHop now drops any part of a hop that leaves the corridor and returns to the same point: Durban \u2192 Bridge City is 18.0 km and stays 2.7 km clear of kwaMashu, while Durban \u2192 kwaMashu still reaches kwaMashu and stays 1.8 km clear of Bridge City. verify-map-lines runs both trips for real.',
        'Known: ct-nolu still falls back to the graph smoother (one 1.5 km kink). Its Aug-29 bake predates the current pattern, where train 9408 detours via Kapteinsklip. A re-bake of WC clears it once Overpass is reachable.',
    ],
    'V9_09.15.7': [
        'Feedback version chips open Build notes above Dev Hub (skipHash, z-260). Older chips still resolve V9_09.11.2 · route to the version key.',
        'Admin image replies hoist duplicate <img> srcs so the commuter sees one poster. Feedback posters use the Alerts spinner-until-ready loader. Alerts poll no longer rewrites a feed whose cards did not change.',
        'Map tab fullscreen toggles exit; the control becomes minimize. Per-account points use users/{uid}/marks and ntRiderMarksV1:{uid} (no merge from the previous sign-in). Community hides the avatar on consecutive messages from the same person. Account display name defaults to first name + surname initials (Enock LK) and can be edited.',
    ],
    'V9_09.15.6': [
        'Community: other people can see message reactions (parent post_reactions is public-read, plus a live listener and per-post REST fallback). Swipe-to-reply no longer switches to Map. Leaving a non-pinned room keeps that room and drops a quote that belongs to another corridor. Unread badge names the room and the route list shows a count per chat. Remaining send quota sits as tiny unformatted “n left” above the composer.',
        'Deploy firebase-database.rules.json so post_reactions/.read is live. Until then the client still loads reactions per post.',
    ],
    'V9_09.15.5': [
        'Route landings: Durban Yard stays a distinct grid row (no longer labelled Durban). First/last times use the destination row so joiners count. Corridor pages get verified nearby/POI commentary (no invented stops). Ghosts such as Eersterust are named as areas passed, not calling points.',
        'Feedback Hub: admin bubble version (V9_09.15.2 · route) is the same Build notes button as the commuter chip. V9_09.15.2 notes are backfilled so that chip opens notes instead of an empty modal.',
        'Agent rule: every APP_VERSION bump must add an ADMIN_CHANGELOG entry. Distinct from optional commuter What’s New.',
    ],
    'V9_09.15.4': [
        'Restore legacy CleverAds injection and shell handling. Units stay outside the max-w-md phone frame. A wrapper stays collapsed until its iframe finishes loading; nested wrapper+iframe count as one unit.',
    ],
    'V9_09.15.2': [
        'Schedule dump refresh from live RTDB region files. KZN lastUpdated 15 Sep 2026. Grid column order overlay matches the board (Apps Script _columnOrder into MANUAL_GRID_ORDER).',
        'This repo remains the dump source of truth (public/data/), not the old OneDrive SPA tree.',
    ],
    'V9_09.15.1': [
        'CleverAds stickies stay document-level (full viewport). Do not reparent filled units into #nt-ad-scroll-host or force position:static there. --nt-ad-shift still eases sticky-top only.',
    ],
    'V9_09.14.2': [
        'Scheduled alerts: worker cron always publishes due jobs (no exact */5 string match) and awaits the run. github.io / pages.dev can call the worker.',
        'Scheduled Refresh posts due jobs itself when the worker is skipped, so a Monday 00:00 Pretoria-Kempton weekly does not sit at PUBLISH SKIPPED.',
    ],
    'V9_09.14.1': [
        'System Controls Experimental features: accordion per type (Map, Community, I\'m on it / live share, Delay reports, Community realtime, Push notifications, Trip price). Open a type to allow routes. Save still merges into config/features.',
        'Trip price follows the route allow-list (or a device grant). Planner fare sheet states the algorithm is still being tested, floors R7.50 to R7 like the board fare button, money SVG on Trip fare, and Adult opens the passenger profile picker.',
        'Also ships smooth live tracking: 5-10s moving publishes, local pill interpolation, wake, heading clamp, and interchange direction grace.',
    ],
    'V9_09.13.7': [
        'Active share uses each accepted fused fix locally and coalesces Firebase writes to 5-10s moving or a 25s stationary heartbeat.',
        'Remote pills interpolate in place. Number stays within -90 to 90 degrees. Direction warnings need sustained moving samples; interchange hubs get grace.',
    ],
    'V9_09.13.6': [
        'Train oval yaw is bearing minus 90 so the long axis follows the rail tangent. Number still flips along the oval.',
        'Projection bearing prefers snapToRail / path trackBearing, aligned to scheduled travel.',
        'Map tab uses one fused watchPosition (not Leaflet high-accuracy watch). Hidden or no holders drop the watch. Locate recenters the last fix.',
    ],
    'V9_09.13.5': [
        'Community Monitor Delete removes the RTDB post/reply and its community_activity key. Hide stays.',
        'Live sharing cards have Stop share: expire ride_pings and write ride_share_log stop (source admin_stop).',
        'Alert composer: size 4 in between, A+ is 2-3-4-5, size 5 is not auto-bold. Title stays h3 heavy. Toolbar has a gap above the editor. Editor wraps.',
        'Saved sources copy says shared for both operators. Panel open refreshes from Firebase. Online/fail toasts unchanged.',
        'Scheduled tab always lists notices_scheduled. Worker publish is optional and no longer blanks the list as Failed.',
        'Archive loads and paints first with a timeout, then sweeps in the background.',
        'Planner fare sheet adds straight-line km first to last station. Track km stays.',
        'Community error sits above the composer. Worker post cooldown skips Enock and Thandeka.',
    ],
    'V9_09.12.13': [
        'Slow network Proceed is orange. Copy warns that a weak connection can affect offline access until the signal is stronger.',
        'Check for Updates downloads/installs the incoming SW first. Failed install keeps the cached app. No cache wipe before that install.',
        'Admin nearby: Share on the map as this train. GPS is published as that train, off-track allowed. Corridor rideCheckIn gate skipped for admin override. Map tab still listens so someone away can see the pin.',
        'Map tab opens on the pinned corridor / selected region (not the GPS map session). Full GPS network map locate behaviour is unchanged.',
        'Offline map (tab iframe, sidenav sheet, static PNG, map.html cold-start) shows a saved-copy message instead of a broken page.',
    ],
    'V9_09.12.12': [
        'Alert sources save as an id-keyed Firebase map (admin_state/alert_sources). Object payloads from RTDB hydrate on every device.',
        'Feedback Archive paints headers only and hydrates the full thread on first expand. List insert uses a document fragment.',
        'Zone hops are one station pair per line. Zone max km (Z1/Z2/Z3) is a closed accordion.',
        'Schedule QA skips expected empty Saturday placeholders (herc-koed, ec-berlin). Live Saturday trains still scan.',
        'DELTA_VARIANCE cards preview trains on separate rows and open a Train / From / To / Delta table.',
        'Feedback version chips (V9_08.29.2 · route) open Build notes. Capture click; hold-to-react ignores the chip.',
    ],
    'V9_09.12.11': [
        'Welcome fades, then hides. Overlays and the alerts lightbox spring from scale-95. Close fades, then pops history.',
        'Check for Updates: slow/failed probe opens Your network seems slow. Proceed skips only the check_updates preflight. Killswitch still always probes.',
        'Forced-update saved-times toast has a 60s cooldown. Timeouts say the network is slow, not that you are offline.',
        'showToast wraps two lines (no truncate). Account Back closes Account before Options.',
        'Sidenav and What’s New paint APP_VERSION. Unread badge still uses CHANGELOG_DATA[0].id.',
        'Admin nearby sheet: weekday train id + free text, Publish as this train → ride_pings with adminOverrideRole train. Empty-day guard bypassed only for that admin override.',
    ],
    'V9_09.12.10': [
        'Export version is out of flow (top-right overlay). Footer height is the two paired rows only. Type sizes unchanged.',
        'Export NOTE copy is vertically centered (table-cell, html2canvas-safe).',
    ],
    'V9_09.12.9': [
        'See Next Available Day updates the day dropdown to the presented results (Saturday click → Weekday).',
        'Export footer: version top-right, GENERATED balances NextTrain.co.za, PRASA / Metrorail balances the unofficial line. Date has no weekday.',
        'No scheduled trains matches You are here (no card chrome, calendar SVG). Track Occupation sits beside See Monday Schedule.',
        'Grid Column Order tile title uses the same muted uppercase as other Dev Hub home tiles.',
    ],
    'V9_09.12.8': [
        'Two-station cuts include both named stations. TRAIN TERMINATES is the last safe stop before the first affected station (Pretoria→Kempton Park → Irene, not Olifantsfontein).',
        'Tap TRAIN TERMINATES to open the Line Severed modal. Marker look is unchanged.',
        'Result banner SVG is higher-right. Details is far bottom-right, below the icon.',
        'Departed · Show Next Train is blue again.',
    ],
    'V9_09.12.7': [
        'Trip map paints LINE SEVERED only when this itinerary contacts the danger zone (Pretoria–Rissik no longer inherits Olifantsfontein–Kempton Park).',
        'TRAIN TERMINATES at first contact is restored (origin injection was double-called).',
        'Live-share marker is two merged ovals that rotate with the rail; number stays upright.',
        'Target Route closed preview is the name only. Setting chips stay in the open list.',
        'Export grids use lighter cell borders. Footer left column has a quiet APP_VERSION.',
        'Departed + Show Next Train is one muted enclosed button.',
    ],
    'V9_09.10.4': [
        'Commuter reports dock as an accordion under the board.',
        'Account points hydrate from users/{uid}/marks.',
    ],
    'V9_09.10.5': [
        'Expired Reports keeps same-day stale items.',
        'Map Stop sharing. Live sharing admin panel writes ride_share_log.',
    ],
    'V9_09.10.6': [
        'Map train glyphs scale with zoom. Share idle TTL is 30 minutes.',
        'Map popup Timetable opens the planner train sheet.',
    ],
    'V9_09.10.7': [
        'Check for Updates always restarts when online (clears SW / cache, then App updated toast).',
        'Live oval on rails; GPS pulse hidden while you share a train. Same-train pings averaged on-path.',
        'GPS vet enforced. Lab no longer skips path / speed / heading.',
        'Red live dots on train numbers and VIEW FULL TIMETABLE open the train sheet.',
        'System Health build notes. Account points merge on sign-in across devices.',
    ],
    'V9_09.10.8': [
        'NO SVC sits above the train number. The whole cancelled column opens the advisory.',
        'Full timetable waits for exclusions and keeps long-lived bans in local cache for offline.',
        'Downloaded PNG uses the older timetable type (bolder times, softer lines).',
    ],
    'V9_09.10.9': [
        'Map train oval is longer, shows the train number, and a faint ring pulses around it.',
        'PNG export NO SVC is stacked text (no SVG slash).',
        'Alert posters keep loading until the image is ready. Clicks before then do not open the lightbox.',
        'Live sharing admin groups start/stop into one expandable session. Deploy RTDB rules so session PATCH is allowed.',
        'Crash shield ignores extension noise (xbrowser/swbrowser), empty Uncaught, SVG className, and missing .at. Planner zoom guard is defined. Store hydrate uses safeStorage.',
    ],
    'V9_09.10.10': [
        'Feedback thread wallpaper is darker than the white commuter bubbles.',
        'Feedback Options can grant experimental features per device (Add to beta) and search that device trip plans on demand.',
        'Community presence totals unique people across lab and production (host-scoped sessions).',
        'Hercules-Koedoespoort no longer follows the Daspoort spur past Hercules.',
        'Build notes open from feedback version chips and fall back to What’s New copy.',
    ],
    'V9_09.10.11': [
        'Live train fixes require trusted rail within 100 m and stay inside the scheduled journey.',
        'Tracking pauses at the last accepted location on stale, offline, reverse, or off-track fixes. The map never simulates movement.',
        'Train markers are numbered circles with direction and detailed tracking metrics. Next Train sharing dots and pulses are removed.',
        'Community language safety shares one multilingual classifier between the client and Worker. Held posts and replies can be approved or rejected.',
        'Community Monitor groups route conversations by latest activity with a separate unread cursor for each operator.',
        'Sign-in provider availability is controlled from System Controls. Facebook defaults unavailable; Google and email remain enabled.',
    ],
};

function stripHtml(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<\/p>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

export function versionSortKey(v) {
    const m = String(v || '').match(/^V(\d+)_(\d+)\.(\d+)(?:\.(\d+))?/i);
    if (!m) return 0;
    return ((((Number(m[1]) * 100) + Number(m[2])) * 100 + Number(m[3])) * 100) + Number(m[4] || 0);
}

export function normalizeAdminChangelogKey(version) {
    return String(version || '')
        .split(' - ')[0]
        .split(' · ')[0]
        .split(' ·')[0]
        .trim();
}

/**
 * Frozen Cloudflare Pages deployment for one build.
 * Only an 8-hex deployment host is accepted. A branch preview moves when the branch moves, so it is not stored.
 * released false means commuters were not shipped this build. The link is an operator preview of that exact code.
 */
export const ADMIN_BUILD_SNAPSHOTS = {
    'V10_11.10.9': {
        url: 'https://bb34866e.next-train-lab.pages.dev',
        released: false,
    },
};

export function frozenLabPreviewUrl(raw) {
    const s = String(raw || '').trim().replace(/\/$/, '');
    return /^https:\/\/[a-f0-9]{8}\.next-train-lab\.pages\.dev$/i.test(s) ? s : '';
}

export function adminBuildSnapshot(version) {
    const key = normalizeAdminChangelogKey(version);
    const row = key ? ADMIN_BUILD_SNAPSHOTS[key] : null;
    const url = frozenLabPreviewUrl(row?.url);
    if (!url) return { key, url: '', released: false, known: false };
    return { key, url, released: row.released === true, known: true };
}

export function lookupAdminChangelog(version) {
    const key = normalizeAdminChangelogKey(version);
    if (!key) return null;
    const notes = ADMIN_CHANGELOG[key];
    if (Array.isArray(notes) && notes.length) return notes;
    const row = CHANGELOG_DATA.find((item) => item.id === key || item.version === key);
    if (!row) return null;
    const features = Array.isArray(row.features) ? row.features : [row.features];
    const cleaned = features.map(stripHtml).filter(Boolean);
    return cleaned.length ? cleaned : null;
}

export function listAdminChangelogVersions() {
    const keys = new Set([
        ...Object.keys(ADMIN_CHANGELOG),
        ...CHANGELOG_DATA.map((item) => item.id).filter(Boolean),
    ]);
    return [...keys].sort((a, b) => versionSortKey(b) - versionSortKey(a));
}
