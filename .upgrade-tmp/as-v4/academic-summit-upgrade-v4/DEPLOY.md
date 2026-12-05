# Academic Summit upgrade v4: deploy notes

Built against the project zip you uploaded (`academic-summit-os-master (3)`). That zip still has the OLD `learnflow.js` (v1) and `studyhub2.js` (v4.1). The v3 / v6 files from my earlier message are separate and still need to go in.

## Order (do it in this order)
1. **Supabase SQL editor**, run `sql/23_lecturer_delete_wipe.sql`, then `sql/24_attendance_evidence.sql`. Run the checks at the bottom of each file.
2. **Project root**: `git apply --3way changes.patch`, then copy the new files (`attempt-log.js`, `lecturer-ui.js`, `sql/23`, `sql/24`, `tests/pdfingest.test.js`) from `files/`. If `git apply` complains, your live files have moved on: copy the whole file from `files/` instead, or send me the live file.
3. `sh apply-index-edits.sh` (adds the two script tags, bumps cache versions and the service-worker cache).
4. `node tests/run.js`, commit, push, tag.

## What is fixed
- **Delete classes switch**: the five database functions the buttons call did not exist in any migration. `sql/23` creates them. If it is not run, the app now says so instead of failing silently. Verified in the real app (fake database): with the functions the toggle flips and the server flag changes; without them you get the "run sql/23" message.
- **Attendance evidence** (`sql/24`): attempts table, location status kept apart from verification method, BLE no longer claims GPS range, 2-minute server window, cancel / test classes, per-class accounting that includes students who never tried.
- **Exam eligibility**: slider 0 to 70 (default 50), a 0% requirement is now honoured (old code turned 0 into the default), three exports (eligible / below / combined), verification breakdown per student, cancelled and test classes excluded.
- **Roster and records**: BLE marks no longer labelled "OTP"; filters for Bluetooth and location-off; exports carry method and location evidence.
- **Lecturer screens**: five tabs (Attendance, Roster, Planner, Timetable, Profile), real Timetable with overlap warning, live summary on the attendance home, session accounting on Roster. Records and exam lists open from Roster.
- **PDF import**: uses the study engine's layout reader instead of joining text, shows a check screen first, warns about truncation and a full phone, stops double-adding the same PDF, and says plainly when a PDF is scanned.

## Tested
- 11 new unit tests on your real PDF fixtures. Whole suite: 123 passed, 5 failed. The 5 are the same old Study Hub practice/review tests that failed before I started.
- Real `index.html` booted as lecturer and as owner with a fake Supabase (`integration-tests/`, needs Playwright): nav, timetable, live panel, roster accounting, eligibility slider and exports, delete toggle both ways.

## NOT tested (be honest with yourself about these)
- **The SQL has never been executed.** No Postgres here. It mirrors your existing migrations closely, but run it on a copy or at a quiet time, and use the checks at the bottom of each file.
- `sql/24` rewrites `ble_mark`, `mark_attendance` and `clearance_report`. Test one code check-in, one Bluetooth check-in and one clearance report straight after running it. Undo steps are in the file header.
- I assumed `sessions.expires_at` is the 5-digit code's expiry, so Bluetooth does NOT require it. The 2-minute window uses a new column instead. `start_session` is not in the repo, so I could not confirm this.
- Bluetooth on real phones, the hall range, and iPhones: untested. No iOS plugin exists.
- "Location turned off" is detected from the permission being denied. A phone whose location SERVICE is off but permission granted shows as "Location unconfirmed".
- No OCR. Scanned PDFs are detected and refused with a clear message.
- The 2 timing-related screens in the harness ran without Tailwind, so spacing on a real phone may differ slightly. Check the attendance home once on your phone.
- The "isNative is not defined" console message in my harness comes from `native-location.js`, which I did not change.

## Left for later
iOS Bluetooth plugin, discrepancy report, per-student attendance profile, announcements, OCR.
