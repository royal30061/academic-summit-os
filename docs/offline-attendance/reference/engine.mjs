/* Offline attendance: the REFERENCE implementation of the rules every platform must follow.
   Android (Kotlin) and iOS (Swift) port these functions one for one; acceptance.mjs is the suite both must pass.
   Pure functions + small state machines, no I/O. Time, storage, crypto randomness and the server are passed in. */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const SPEC_VERSION = 1;
export const DEFAULTS = Object.freeze({
  windowSeconds: 30,            // the beacon's rolling nonce changes every 30 s
  clockToleranceSeconds: 120,   // |beacon_time - phone_time| must be within this
  syncGraceSeconds: 24 * 3600,  // records can be synced up to this long after the session window closes
  backoffBaseSeconds: 5, backoffMaxSeconds: 900,
});

/* ---------- beacon payload (what the lecturer's / rep's phone broadcasts) ---------- */
export function nonceFor(beaconTime, windowSeconds = DEFAULTS.windowSeconds) { return Math.floor(beaconTime / windowSeconds); }
function macInput(p) { return [SPEC_VERSION, p.session_id, p.beacon_id, p.beacon_time, p.nonce].join('|'); }
export function signBeacon(key, { session_id, beacon_id, beacon_time }, windowSeconds = DEFAULTS.windowSeconds) {
  const p = { v: SPEC_VERSION, session_id, beacon_id, beacon_time, nonce: nonceFor(beacon_time, windowSeconds) };
  p.mac = createHmac('sha256', key).update(macInput(p)).digest('hex').slice(0, 16);   // 8 bytes: fits a BLE advertisement
  return p;
}
export function macValid(key, p) {
  if (!p || typeof p.mac !== 'string' || p.mac.length !== 16) return false;
  const want = createHmac('sha256', key).update(macInput(p)).digest('hex').slice(0, 16);
  try { return timingSafeEqual(Buffer.from(want), Buffer.from(p.mac)); } catch { return false; }
}

/* ---------- client: the four states the student sees ---------- */
export const UI = Object.freeze({
  confirmed: { token: 'state.confirmed', label: 'Checked in', color: 'green' },
  pending:   { token: 'state.pending',   label: 'Checked in - pending sync', color: 'amber' },
  syncing:   { token: 'state.syncing',   label: 'Syncing', color: 'blue' },
  failed:    { token: 'state.failed',    label: 'Not counted', color: 'red' },
});
/* record.state: pending -> syncing -> confirmed | failed ; a network failure returns syncing -> pending (attempts + 1) */
export function nextDelaySeconds(attempt, rand = Math.random, o = DEFAULTS) {
  const base = Math.min(o.backoffMaxSeconds, o.backoffBaseSeconds * 2 ** Math.max(0, attempt - 1));
  return Math.round(base * (0.8 + 0.4 * rand()));
}

/* The client engine. ports: { store, vault, clock, uuid, api, online }  (all interfaces, see ARCHITECTURE.md) */
export class ClientEngine {
  constructor(ports) { this.p = ports; }
  /* capture: needs the vault (biometric / PIN) to pass; writes ONE durable record; never needs the network */
  async capture(beaconPayload, device_hash) {
    const ok = await this.p.vault.unlock();
    if (!ok) return { ok: false, reason: 'auth_failed' };
    const attendee = await this.p.vault.attendeeId();
    const rec = { client_uuid: this.p.uuid(), attendee_id: attendee, session_id: beaconPayload.session_id, beacon_id: beaconPayload.beacon_id,
      beacon_time: beaconPayload.beacon_time, phone_time: this.p.clock.now(), nonce: beaconPayload.nonce, mac: beaconPayload.mac, v: beaconPayload.v,
      device_hash, state: 'pending', synced: false, attempts: 0, next_at: 0, result: null };
    await this.p.store.put(rec);
    return { ok: true, record: rec };
  }
  /* sync every record that is due. Called on reconnect and on a timer. Returns what changed. */
  async sync() {
    if (!(await this.p.online())) return { sent: 0 };
    const now = this.p.clock.now(); let sent = 0;
    for (const rec of await this.p.store.all()) {
      if (rec.synced || rec.state === 'failed' || rec.next_at > now) continue;
      rec.state = 'syncing'; await this.p.store.put(rec); sent++;
      let res;
      try { res = await this.p.api.reconcile(toWire(rec)); } catch (e) { res = null; }
      if (!res) { rec.state = 'pending'; rec.attempts++; rec.next_at = now + nextDelaySeconds(rec.attempts, this.p.rand); }   // network failure: try again later
      else if (res.status === 'confirmed' || res.status === 'duplicate') { rec.state = 'confirmed'; rec.synced = true; rec.result = res; }
      else { rec.state = 'failed'; rec.synced = true; rec.result = res; }                                                       // the server said no: final
      await this.p.store.put(rec);
    }
    return { sent };
  }
}
export function toWire(r) { return { v: r.v, client_uuid: r.client_uuid, attendee_id: r.attendee_id, session_id: r.session_id, beacon_id: r.beacon_id, beacon_time: r.beacon_time, phone_time: r.phone_time, nonce: r.nonce, mac: r.mac, device_hash: r.device_hash }; }
export function uiState(rec) { return UI[rec.state] || UI.pending; }

/* ---------- server: reconciliation ----------
   db: { session(id)->{id,key,open_at,close_at,cancelled,course,level}, byClient(uuid), byAttendee(session,attendee), byDevice(session,device),
         insert(row), now() }   rules(attendee, session) -> null | message   (the live cohort / level / department / carryover checks) */
export function reconcile(wire, db, rules = () => null, o = DEFAULTS) {
  const rej = (code, message) => ({ status: 'rejected', code, message });
  if (!wire || wire.v !== SPEC_VERSION) return rej('bad_version', 'Update the app and try again.');
  for (const k of ['client_uuid', 'attendee_id', 'session_id', 'beacon_id', 'beacon_time', 'phone_time', 'nonce', 'mac']) if (wire[k] == null) return rej('bad_record', 'This record is incomplete.');
  const prior = db.byClient(wire.client_uuid); if (prior) return { status: prior.status === 'confirmed' ? 'duplicate' : prior.status, code: prior.code, message: prior.message, mark_time: prior.mark_time };   // idempotent
  const s = db.session(wire.session_id); if (!s) return rej('no_session', 'That class could not be found.');
  const now = db.now();
  if (s.cancelled) return rej('cancelled', 'This class was cancelled.');
  if (!macValid(s.key, wire)) return rej('bad_signature', 'The check-in signal could not be verified.');
  if (wire.nonce !== nonceFor(wire.beacon_time, o.windowSeconds)) return rej('stale_nonce', 'The check-in signal does not match its time.');
  if (Math.abs(wire.beacon_time - wire.phone_time) > o.clockToleranceSeconds) return rej('clock_mismatch', 'Your phone clock is wrong. Set it to automatic time and check in again.');
  if (wire.beacon_time > now + o.clockToleranceSeconds) return rej('future_time', 'The check-in time is in the future.');
  if (wire.beacon_time < s.open_at || wire.beacon_time > s.close_at) return rej('outside_session', 'This check-in was outside the class time.');
  if (now > s.close_at + o.syncGraceSeconds) return rej('session_locked', 'This class is locked. Ask your lecturer to add you.');
  const why = rules(wire.attendee_id, s); if (why) return rej('not_eligible', why);
  const same = db.byAttendee(s.id, wire.attendee_id);
  if (same) { db.insert({ ...rowOf(wire), status: 'confirmed', code: 'already_marked', mark_time: same.mark_time, dup_of: same.client_uuid }); return { status: 'duplicate', code: 'already_marked', message: 'You were already counted for this class.', mark_time: same.mark_time }; }
  if (wire.device_hash && db.byDevice(s.id, wire.device_hash, wire.attendee_id)) return rej('device_reuse', 'This phone already checked in another student for this class.');
  const row = { ...rowOf(wire), status: 'confirmed', code: 'ok', mark_time: wire.beacon_time };      // anchor on the BEACON time, not the phone time
  db.insert(row);
  return { status: 'confirmed', code: 'ok', message: 'Checked in.', mark_time: row.mark_time };
}
const rowOf = (w) => ({ client_uuid: w.client_uuid, attendee_id: w.attendee_id, session_id: w.session_id, beacon_id: w.beacon_id, beacon_time: w.beacon_time, phone_time: w.phone_time, nonce: w.nonce, device_hash: w.device_hash || null });
export function memoryDb(sessions, clockFn) {
  const rows = [];
  return { rows, session: (id) => sessions[id] || null, byClient: (u) => rows.find((r) => r.client_uuid === u) || null,
    byAttendee: (s, a) => rows.find((r) => r.session_id === s && r.attendee_id === a && r.status === 'confirmed' && !r.dup_of) || null,
    byDevice: (s, d, a) => rows.some((r) => r.session_id === s && r.device_hash === d && r.attendee_id !== a && r.status === 'confirmed'),
    insert: (r) => rows.push(r), now: clockFn };
}
