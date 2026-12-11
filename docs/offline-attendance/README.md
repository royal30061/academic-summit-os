# Offline attendance: Android first, iOS ready

This folder is the shared truth for an offline-capable attendance client on Android now and iPhone later. It is **specification plus an executable reference**, not the Android app itself (see "What is not built").

| File | What it is |
|---|---|
| `ARCHITECTURE.md` | Layers, the ports (interfaces) each platform implements, the rules that keep logic out of the UI |
| `RECORD-AND-RECONCILE.md` | Record schema, beacon signal format, the order of server checks, result codes, trust rules |
| `openapi.yaml` | The versioned API both platforms call (Supabase RPC endpoints) |
| `local-db-schema.yaml` | The on-device queue table, defined once; Room and Core Data/SwiftData both implement it |
| `design-tokens.json` | Colours, type, spacing and the four attendance states |
| `acceptance/offline-attendance.feature` | 18 behaviours (Given/When/Then) both platforms must pass |
| `reference/engine.mjs` | The rules as running code (client state machine + reconciliation). Platforms port it one for one |
| `reference/acceptance.mjs`, `run.mjs` | The same 18 scenarios as executable tests. Run: `node docs/offline-attendance/reference/run.mjs` |
| `ACCOUNTS-CHECKLIST.md` | Google Play and Apple Developer account steps, signing, bundle IDs, permissions |
| `sql-draft/32_offline_reconcile.sql.draft` | Server side for your Supabase, **never run**, kept out of `sql/` on purpose |

## How this fits what you already have
Today a Bluetooth check-in needs the network at the moment of marking: the lecturer's phone shows a server-issued token (`sessions.ble_token`, valid about 90 seconds), and `ble_mark` checks it live. Offline capture needs a different trust model: the beacon signs its own time with a per-class key, and the server verifies it later. The draft SQL adds that **beside** the current flow. The 5-digit code, QR and today's Nearby check-in are untouched.

## Decisions I made that you should confirm
1. **"Post-session records rejected"** means: the beacon time must fall inside the class window, and the sync must arrive within 24 hours after it closes (both configurable). A record from inside the class that syncs 3 days later is locked out.
2. **Clock tolerance 120 s** between beacon time and phone time; beacon time is the time recorded.
3. **The beacon is the lecturer's or the class rep's phone** (no hardware beacon). It needs the class key before going offline; without it, it cannot broadcast signed signals and the online paths apply.
4. **Same level, department and carryover rules** apply at reconciliation. Offline capture does not bypass them.
5. **No emoji** for the four states (your app rule): colour plus label.

## Known limits of the design (not bugs)
- The student's phone cannot verify the signal offline (it does not hold the key), so a record is always "pending" until the server confirms it.
- A signal can be relayed to a friend elsewhere within its 30 second window. The device lock, level rules and the lecturer's roster review limit this; they do not eliminate it. A hardware beacon with a per-student challenge would.

## What is not built
- **The Kotlin/Compose Android app.** There is no Android SDK or Kotlin compiler in the place I work, so I could not compile or run one, and I will not hand you code I have not built. The contracts above are what an Android developer (or I, with your repo and a build step) implements.
- **The Swift iOS app**, by design (later).
- **The server SQL has not been run.** It is a draft.
