# Record, signal and reconciliation rules (spec version 1)

## The class key (server issues it, the beacon holds it)
While online, the lecturer's phone (or an authorised class rep's phone) calls `issue_beacon_key(session_id)`. The server returns a random 32 byte key, a `beacon_id`, `window_seconds` (30) and the class window `open_at`..`close_at`. The key never goes to student phones.

## The beacon signal (what is broadcast)
`{ v:1, session_id, beacon_id, beacon_time, nonce, mac }` where
- `beacon_time` = beacon phone's unix seconds when the signal was made,
- `nonce` = `floor(beacon_time / 30)` (rolling, changes every 30 s),
- `mac` = first 8 bytes of `HMAC-SHA256(key, "1|session_id|beacon_id|beacon_time|nonce")`, hex (16 chars). 8 bytes keep the payload inside a BLE advertisement.
The same signal is heard by every student in range during its 30 second life, so a nonce is unique per beacon window, **not** per student.

## The record a student phone stores (one per capture)
`client_uuid` (v4, made once, idempotency key), `attendee_id`, `session_id`, `beacon_id`, `beacon_time`, `phone_time`, `nonce`, `mac`, `v`, `device_hash`, plus local fields `state`, `synced`, `attempts`, `next_at`, `result`.
Capture requires `CredentialVault.unlock()` (biometric or PIN) to pass; if it fails nothing is written.

## Server checks, in this order (first failure wins)
| # | Check | Result code | Plain message to the student |
|---|---|---|---|
| 1 | spec version known, all fields present | `bad_version`, `bad_record` | Update the app and try again. / This record is incomplete. |
| 2 | `client_uuid` already processed | returns the earlier result (`duplicate` if it was confirmed) | (idempotent) |
| 3 | session exists and is not cancelled | `no_session`, `cancelled` | That class could not be found. / This class was cancelled. |
| 4 | MAC valid for the class key (constant-time compare) | `bad_signature` | The check-in signal could not be verified. |
| 5 | `nonce == floor(beacon_time/30)` | `stale_nonce` | The check-in signal does not match its time. |
| 6 | `abs(beacon_time - phone_time) <= 120` | `clock_mismatch` | Your phone clock is wrong. Set it to automatic time and check in again. |
| 7 | `beacon_time <= server_now + 120` | `future_time` | The check-in time is in the future. |
| 8 | `open_at <= beacon_time <= close_at` | `outside_session` | This check-in was outside the class time. |
| 9 | `server_now <= close_at + 24 h` | `session_locked` | This class is locked. Ask your lecturer to add you. |
| 10 | live class rules (level, department, carryover, university) | `not_eligible` | the rule's own message |
| 11 | attendee already confirmed for this class | `duplicate` (`already_marked`), no new row | You were already counted for this class. |
| 12 | device already confirmed another attendee for this class | `device_reuse` | This phone already checked in another student for this class. |
| 13 | all passed | `confirmed` (`ok`), stored with `mark_time = beacon_time` | Checked in. |

## Trust rules
- The phone clock is **never** used as the attendance time. It is only compared with the beacon time.
- Anchor: the stored attendance time is the beacon time.
- A server refusal is final; the client does not retry it. A transport failure is retried with backoff.
- Everything is idempotent by `client_uuid`; a repeated sync never creates a second row.

## Residual risks (state them to the lecturer)
Relay: a valid signal can be forwarded to a phone outside the room during its 30 s life. Mitigations in the spec: device lock, class rules, 30 s window, roster review. Not eliminated.
A beacon phone that never got the key cannot broadcast signed signals; students then use the code or QR.
