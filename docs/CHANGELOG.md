# Changelog

## Hotfix: syntax error and developer popup (v22)
- **Fixed a syntax error in `native-boot.js`** left by v21 (a stray `;` in `white()`). It made that file fail to load, which showed an error badge and switched off the sign-in safety net.
- **Students no longer see developer error details.** The error badge now appears only for the owner (admin Debug switch, or `?debug=1`; `?debug=0` turns it off), not automatically in the Android app.
- **New test:** every script in the app and every inline script in `index.html` must parse, so one stray character can no longer reach phones.
- Touches attendance tables or functions: no.

## Stay signed in (v21)
- **A saved login is restored even on a slow or briefly offline connection.** The first session check at launch retries network failures (2, 4, 8 s). A revoked login is not retried and goes to sign-in.
- **No password prompt while that restore runs.** The sign-in watchdogs wait up to 30 s; if the network never answers the student sees "No connection, you are still signed in" with Retry, not the password form.
- **Keep me signed in on this device** tick on the sign-in form, on by default. Off: the saved login is cleared when the app or tab is closed.
- Coming back to the app restarts the token refresh timer. Touches attendance tables or functions: no.

## Zuma context and voice, offline check-in, light theme (v19)
- **Zuma recognises the screen** from the app's own view name (Home, Study, Results and each Results tab, Attend, Finance, Profile, lecturer), and explains it with real numbers: CGPA, best and lowest semester, last semester's effect, the target and the average still needed.
- **Zuma speaks in the Android app.** A native Speech plugin uses the phone's own text-to-speech (the WebView has none). Needs a new APK build.
- **Check-in survives a dropped connection.** A code or QR check-in made offline is kept for up to 90 seconds and sent automatically when the connection returns; a Bluetooth one is sent at once instead of within 15 seconds. The offline banner now shows for a few seconds, then goes.
- **Recall questions** no longer end with a garbled section title.
- **Light theme:** muted text 3.6:1 -> 6.1:1, borders 1.3:1 -> 1.8:1, input borders 3.5:1, visible edges on cards and Study tiles. Admin sections show their cards flat, without the repeated title.
- Touches attendance tables or functions: no (client only).

## Offline attendance specification (v18)
- **Docs and tests only; no app behaviour changes.** `docs/offline-attendance/` holds the architecture contract, record and reconciliation rules, OpenAPI spec, on-device schema, design tokens, store-account checklist, and a draft server migration that has never been run (kept out of `sql/`).
- **18 acceptance scenarios** run against a reference engine (`node docs/offline-attendance/reference/run.mjs`, also in `node tests/run.js`). Android and iOS ports must pass the same ones.
- Touches attendance tables or functions: no.

## Zuma talks (v17)
- **Zuma explains the screen you are on.** Opening the ? now starts with a speech bubble that types out a plain-words explanation using the student's real data: on Study, which course comes first and why (due revisions, a practice in progress, weak spots, missing notes) and this week's minutes; on a course page, what the current tab is for; on Results, the real CGPA or what to upload; on Attend, the real rules.
- **Start it for me.** One button runs the next step (opens the course and the learning cycle) so the student does not have to hunt.
- **Read aloud** (off until tapped, remembered, with Stop). Uses the phone's own voice; nothing leaves the phone. **Explain this screen again** re-reads the current screen.
- **One daily nudge** on Study when revisions are due. Tapping it opens Zuma.
- Search, answers and Take me there are unchanged. Touches attendance tables or functions: no.

## Build hygiene (v16)
- **Smaller, safer APK.** Internal upgrade folders and zips, `.bak` backups, docs, tests, developer scripts and native sources no longer ship inside the app. One list, `scripts/ship-rules.mjs`, decides, and `tests/ship.test.js` checks it.
- **One place for "after a screen opens".** `go-hooks.js` wraps `go()` once; `AS_afterGo(fn)` adds work. Eleven separate `go()` wrappers in `attendance-upgrade.js` now use it (same code, same order). A test caps the number of `go()` wrappers so new ones cannot creep back.
- **Hub tests run again.** The test world was missing `window.addEventListener`, so `tests/hub.test.js` crashed on load. Fixed, and extended for the new Study Hub.
- Touches attendance tables or functions: no (screen code only; same functions, same order).

## Study Hub redesign (v8)
- **Study opens on one clear next step.** The four equal tiles are gone. The top card says what to do now and why (due revisions, a practice in progress, weak spots, a first practice, or missing notes), with a this-week snapshot (due now, minutes this week, courses that need you) and your courses ranked by what needs you.
- **Course page:** a status strip, one Next step button, and four tabs: Learn (default), Notes, Plan, Progress. The learning cycle opens from the course and returns to it.
- **Quick review now works in the hub.** Saved cards that are due open a real review screen (question, answer, check, next, summary). The button used to do nothing visible.
- **PDF upload** from Notes uses the picker on that tab, not the old Materials screen. Timetable and campus, timed study session and course editing are under More.
- Zuma: new entries for turning notes into practice and for what needs attention; course, timetable and session entries use the new button names.
- Touches attendance tables or functions: no. No data is migrated.

## Device fingerprint for attendance
- Nearby check-in, QR and code marks always carry a persisted device fingerprint, so the server device lock no longer refuses marks with "Device check failed" after a storage reset. The lock rule itself is unchanged.
- Touches attendance tables or functions: no (client-side only).

## Learning flow: Active Recall + Quick Quiz
- Material Overview, sectioned Reading with prev/next, Practice Mode selection, 20-question examination with confirmation, scoring, mistake review and retake; progressive Active Recall with hints, meaning-based assessment and a Conceptual Understanding Report; end-of-section decision (quick exam / next section / come back tomorrow); Study Plan progress and spaced revision; session persistence with offline queue (sql/23).
- Touches attendance tables or functions: no.

## Demote a lecturer back to student
- **Admin Panel > Demote works again.** It calls the server function admin_demote_lecturer (sql/22) instead of writing profiles.role from the phone, which the database refuses. Admins only; attendance history is kept.
- Touches attendance tables or functions: no.

## Study engine v11
- **Questions are cleaner on real documents.** Endnotes, references, revision-quiz pages, keyword lines and course-info slides are never used. Broken fragments, mis-read table labels and symbol junk are filtered. Missing fi/fl glyphs in PDFs are repaired (first, verifiable, definition).
- **No rules written for particular documents.** The hard-coded immune-system questions and phrase rewrites were removed; everything is generic.
- **Higher levels get real reasoning questions:** "The material states ... What reason does it give?", contrasts, links, and explain-in-your-own-words for 300/400 level. No grammar surgery on sentences.
- **Marking by level:** 100 level lenient; 200 key ideas; 300/400 must include the core ideas and the relationship, and copying the notes is not full marks at 400. A list of right words never passes. Close paraphrases at 300/400 are marked partial and flagged `needsReview` for a lecturer or AI second opinion.
- **Handwritten scans and unreadable text** make no questions and say why. Notes too short or only an outline say why too.
- Touches attendance tables or functions: no.

## Profile page
- Tapping the avatar opens one tidy Profile page (Profile, Preferences, Privacy and support, Sign out) instead of the long stacked settings screen. Every existing action is still there: personal and academic information, notifications, theme and dashboard style, privacy policy, data download and backup, support, FAQ, install, admin panel. Anything unknown from the old screen appears under "More settings".
- The CGPA/trajectory screen is unchanged and reachable from "Academic record".
- Touches attendance tables or functions: no.

## Hotfix: Add or edit courses
- The Study Hub button now opens the classic Courses tab (where + Add and edit live). It used to open the Academics courses screen, which crashed for some accounts (screen shake, jump to Home).
- Touches attendance tables or functions: no.

## Final build v4
- **Study Hub is now a working area, not just a front.** Each course has four panels: Notes (paste and save), Practice (review due questions, or make new ones from the notes), Plan (topics), Progress (exposure, recall, mastery from real records). It uses the same stored questions as the classic screens. PDF upload and timed sessions still open the classic screens.
- **Hub fixes:** the classic Study screen no longer paints over the hub; hand-offs check they opened and say why if not; "(manual)" course titles hidden; Profile "Study engine" opens the hub.
- **Lecturer:** the switch is now "Nearby check-in" (plain wording). Nearby check-in saves correctly (database client was not being found). The class-range picker is hidden (the range rule itself is unchanged).
- **Course-code bug fixed at the source:** `leccourse.js` v2 wrote the remembered course into every box and dropdown on the lecturer page every 1.2 seconds. v3 only replaces the baked POS204 example and pre-fills an empty Course box once. A field guard in `lecconsole.js` is a second safety net.
- **Class start:** no hidden "POS 204" default (it asks for a course); the live class no longer re-fills Course, Topic and Level on every redraw.
- **Splash:** the old static mountain-and-bar screen no longer shows; only the animated splash does.
- **Maintenance kit:** `docs/`, `tests/` (`node tests/run.js`), `tools/smoke.js`.
- Touches attendance tables or functions: **no** (SQL 18 from the earlier release is unchanged).

## Earlier (v27.10 and after)
- Nearby check-in (Bluetooth) added alongside the 5-digit code; lecturer and course stored on every attendance row (SQL 18).
- Matric number at sign-up; QR button on the Attend screen; Home cards dim while the Attend tab glows.
- Exam clearance v2 (eligible / ineligible, approved-only export, saved lists).
