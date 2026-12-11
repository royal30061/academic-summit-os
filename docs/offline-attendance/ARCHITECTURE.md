# Architecture contract (Android now, iOS later)

## Layers
```
UI (Compose / SwiftUI)        draws UiState, forwards taps. No rules.
Domain  (pure, no platform)   ClientEngine: capture, sync, state machine, backoff.  Reference: reference/engine.mjs
Ports   (interfaces)          BleScanner, AttendanceStore, CredentialVault, ConnectivityMonitor, Clock, ApiClient, IdGenerator, Scheduler
Adapters (per platform)       Android: BluetoothLeScanner, Room, Keystore + BiometricPrompt, ConnectivityManager, WorkManager, Retrofit/OkHttp
                              iOS:     CoreBluetooth, Core Data/SwiftData, Keychain/Secure Enclave + LocalAuthentication, NWPathMonitor, BGTaskScheduler, URLSession
```
Rule 1: nothing in the Domain imports a platform type. Rule 2: an Activity, Composable, ViewController or View never decides anything; it renders state. Rule 3: if you change a rule, change `reference/engine.mjs` and the `.feature` file first.

## Ports (the contract each platform implements)
| Port | Methods | Notes |
|---|---|---|
| `BleScanner` | `scan(timeoutMs) -> BeaconSighting?` where sighting = beacon payload + RSSI | Returns the strongest valid-looking payload heard. Never decides trust. |
| `AttendanceStore` | `put(record)`, `all()`, `get(uuid)`, `observe()` | `put` is atomic and durable: survives process kill and reboot. |
| `CredentialVault` | `unlock() -> Bool`, `attendeeId()`, `deviceKeyId()` | `unlock` = biometric or PIN. Keys never leave the secure store. |
| `ConnectivityMonitor` | `isOnline()`, `onChange(cb)` | "Online" means the API host is reachable, not just that Wi-Fi is on. |
| `Clock` | `now() -> unix seconds` | The phone clock. **Never trusted**; only compared against the beacon time. |
| `ApiClient` | `reconcile(record) -> Result?` | `null` = transport failure (retry). A `Result` is the server's final word. |
| `IdGenerator` | `uuid()` | Version 4. The record's `client_uuid` is generated once at capture. |
| `Scheduler` | `schedule(syncSoon)` | Sync on: reconnect, app foreground, and a backoff timer. WorkManager / BGTaskScheduler. |

Illustrative signatures (not compiled):
```kotlin
interface AttendanceStore { suspend fun put(r: Record); suspend fun all(): List<Record>; fun observe(): Flow<List<Record>> }
interface CredentialVault { suspend fun unlock(): Boolean; suspend fun attendeeId(): String }
interface ApiClient { suspend fun reconcile(w: WireRecord): ReconcileResult? }   // null = could not reach the server
```
```swift
protocol AttendanceStore { func put(_ r: Record) async throws; func all() async throws -> [Record] }
protocol CredentialVault { func unlock() async -> Bool; func attendeeId() async -> String }
protocol ApiClient { func reconcile(_ w: WireRecord) async -> ReconcileResult? }   // nil = could not reach the server
```

## Record states (one state machine, shown as four UI states)
```
capture -> pending (amber) -> syncing (blue) -> confirmed (green)
                 ^                 |-> failed (red)       server said no: final, plain reason shown
                 |-- network failure: attempts+1, wait grows 5 s, 10 s, 20 s ... capped at 15 min (+/-20% jitter)
```
A pending record is never displayed as confirmed.

## Sync triggers
On reconnect, on app foreground, and when `next_at` passes. A record with `state = failed` or `synced = true` is never sent again.

## Testing contract
`acceptance/offline-attendance.feature` is the acceptance suite. A platform is done when its port passes the same 18 scenarios: run them against the platform's own store, vault, clock and API client (the Kotlin test source mirrors `reference/acceptance.mjs`). The server passes the same scenarios through `reconcile`.

## Migration path that costs the least
The fastest way to get real offline attendance to students is to port `engine.mjs` into the existing web/Capacitor app (it is plain JavaScript) and add the server draft. That reuses the screens, login, rules and BLE plugin you have. A native Android app can then be built against these same contracts when there is a reason to leave the current app.
