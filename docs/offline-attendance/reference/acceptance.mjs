/* Executable acceptance suite. Same scenario IDs as ../acceptance/offline-attendance.feature.
   A platform port runs the same scenarios against its own store, vault, clock and API client. */
import { ClientEngine, reconcile, memoryDb, signBeacon, uiState, nextDelaySeconds, DEFAULTS } from './engine.mjs';

const KEY = 'session-secret-key', T0 = 1_800_000_000 - (1_800_000_000 % 30);   // 09:00 in test time
const OPEN = T0, CLOSE = T0 + 2 * 3600;
const at = (min) => T0 + min * 60;

function world({ now = at(30), online = true, vaultOk = true, rules } = {}) {
  const clock = { t: now }, sessions = { S1: { id: 'S1', key: KEY, open_at: OPEN, close_at: CLOSE, cancelled: false, course: 'POS204', level: '200' } };
  const db = memoryDb(sessions, () => clock.t); let n = 0, rec = {};
  const store = { rec, async put(r) { rec[r.client_uuid] = JSON.parse(JSON.stringify(r)); }, async all() { return Object.values(rec).map((r) => JSON.parse(JSON.stringify(r))); },
    snapshot() { return JSON.stringify(rec); }, restore(s) { rec = JSON.parse(s); store.rec = rec; this.put = async (r) => { rec[r.client_uuid] = JSON.parse(JSON.stringify(r)); }; this.all = async () => Object.values(rec).map((r) => JSON.parse(JSON.stringify(r))); } };
  const net = { online, fail: false, calls: 0 };
  const api = { async reconcile(w) { net.calls++; if (net.fail) throw new Error('network'); return reconcile(w, db, rules || (() => null)); } };
  const vault = { async unlock() { return vaultOk; }, async attendeeId() { return 'stu-1'; } };
  const mk = () => new ClientEngine({ store, vault, clock: { now: () => clock.t }, uuid: () => 'c-' + (++n), api, online: async () => net.online, rand: () => 0.5 });
  return { clock, db, store, net, vault, api, eng: mk(), mk, sessions, beacon: (min, key = KEY) => signBeacon(key, { session_id: 'S1', beacon_id: 'B1', beacon_time: at(min) }) };
}
const wireOf = (r) => ({ v: r.v, client_uuid: r.client_uuid, attendee_id: r.attendee_id, session_id: r.session_id, beacon_id: r.beacon_id, beacon_time: r.beacon_time, phone_time: r.phone_time, nonce: r.nonce, mac: r.mac, device_hash: r.device_hash });
const one = async (w) => (await w.store.all())[0];

export const SCENARIOS = {
  A01: async (a, w = world({ online: false })) => { const r = await w.eng.capture(w.beacon(30), 'dev-1'); a(r.ok, 'capture ok'); const recs = await w.store.all(); a(recs.length === 1 && recs[0].state === 'pending', 'one pending record'); a(uiState(recs[0]).label === 'Checked in - pending sync' && uiState(recs[0]).color === 'amber', 'amber label'); },
  A02: async (a, w = world({ online: false })) => { await w.eng.capture(w.beacon(30), 'dev-1'); const before = await one(w), snap = w.store.snapshot(); w.store.restore(snap); const after = await one(w); a(after.client_uuid === before.client_uuid && after.state === 'pending', 'same record after restart'); },
  A03: async (a, w = world({ online: false })) => { await w.eng.capture(w.beacon(30), 'dev-1'); w.net.online = true; await w.eng.sync(); const r = await one(w); a(r.state === 'confirmed' && uiState(r).color === 'green', 'confirmed and green'); },
  A04: async (a, w = world()) => { await w.eng.capture(w.beacon(30), 'dev-1'); await w.eng.sync(); const r = await one(w); const x = reconcile(wireOf(r), w.db), y = reconcile(wireOf(r), w.db); a(w.db.rows.length === 1, 'one row (' + w.db.rows.length + ')'); a(x.status === 'duplicate' && y.status === 'duplicate', 'reported as duplicate'); },
  A05: async (a, w = world()) => { await w.eng.capture(w.beacon(30), 'dev-1'); await w.eng.sync(); w.clock.t = at(40); await w.eng.capture(w.beacon(40), 'dev-1'); await w.eng.sync(); const recs = await w.store.all(); a(recs.every((r) => r.state === 'confirmed'), 'both confirmed'); a(recs.some((r) => r.result.status === 'duplicate'), 'second is duplicate'); a(w.db.rows.filter((r) => !r.dup_of).length === 1, 'one counted row'); },
  A06: async (a, w = world()) => { const b = w.beacon(30); w.clock.t = at(30); await w.eng.capture(b, 'dev-1'); const r = await one(w); r.phone_time = at(60); const res = reconcile(wireOf(r), w.db); a(res.code === 'clock_mismatch', 'clock_mismatch (' + res.code + ')'); await w.store.put(r); await w.eng.sync(); a((await one(w)).state === 'failed' && uiState(await one(w)).color === 'red', 'red'); },
  A07: async (a, w = world({ now: at(125) })) => { await w.eng.capture(w.beacon(125), 'dev-1'); await w.eng.sync(); const r = await one(w); a(r.state === 'failed' && r.result.code === 'outside_session', 'outside_session (' + (r.result && r.result.code) + ')'); },
  A08: async (a, w = world({ online: false })) => { await w.eng.capture(w.beacon(30), 'dev-1'); w.clock.t = CLOSE + DEFAULTS.syncGraceSeconds + 60; w.net.online = true; await w.eng.sync(); const r = await one(w); a(r.state === 'failed' && r.result.code === 'session_locked', 'session_locked (' + (r.result && r.result.code) + ')'); },
  A09: async (a, w = world()) => { await w.eng.capture(w.beacon(30, 'wrong-key'), 'dev-1'); await w.eng.sync(); const r = await one(w); a(r.state === 'failed' && r.result.code === 'bad_signature', 'bad_signature (' + (r.result && r.result.code) + ')'); },
  A10: async (a, w = world()) => { await w.eng.capture(w.beacon(30), 'dev-1'); const r = await one(w); r.beacon_time = at(31); r.phone_time = at(31); const res = reconcile(wireOf(r), w.db); a(res.code === 'bad_signature' || res.code === 'stale_nonce', 'rejected (' + res.code + ')'); },
  A11: async (a, w = world()) => { await w.eng.capture(w.beacon(30), 'dev-1'); await w.eng.sync(); const r = await one(w); const other = { ...wireOf(r), client_uuid: 'x-2', attendee_id: 'stu-2' }; const res = reconcile(other, w.db); a(res.code === 'device_reuse', 'device_reuse (' + res.code + ')'); },
  A12: async (a, w = world({ rules: (att, s) => (s.level === '200' ? 'This class is for 300 level students. Your profile says 200 level.' : null) })) => { await w.eng.capture(w.beacon(30), 'dev-1'); await w.eng.sync(); const r = await one(w); a(r.state === 'failed' && r.result.code === 'not_eligible' && /300 level/.test(r.result.message), 'not_eligible with the plain reason'); },
  A13: async (a, w = world()) => { await w.eng.capture(w.beacon(30), 'dev-1'); w.net.fail = true; const waits = []; for (let i = 0; i < 4; i++) { w.clock.t += 100000; await w.eng.sync(); const r = await one(w); waits.push(r.next_at - w.clock.t); } const r = await one(w); a(r.state === 'pending' && r.attempts === 4, 'pending, attempts 4 (' + r.attempts + ')'); a(waits[0] < waits[1] && waits[1] < waits[2] && waits[2] < waits[3], 'waits grow: ' + waits.join(',')); a(nextDelaySeconds(40, () => 1) <= DEFAULTS.backoffMaxSeconds * 1.2, 'capped'); },
  A14: async (a, w = world()) => { await w.eng.capture(w.beacon(30, 'wrong-key'), 'dev-1'); await w.eng.sync(); const before = w.net.calls; await w.eng.sync(); await w.eng.sync(); const r = await one(w); a(w.net.calls === before && r.state === 'failed' && !!r.result.message, 'not sent again, plain reason kept'); },
  A15: async (a, w = world({ online: false })) => { await w.eng.capture(w.beacon(30), 'dev-1'); const r = await one(w); a(r.state === 'pending' && uiState(r).color === 'amber' && /pending sync/.test(uiState(r).label), 'amber, pending sync'); },
  A16: async (a, w = world()) => { w.clock.t = at(31); const b = w.beacon(30); await w.eng.capture(b, 'dev-1'); await w.eng.sync(); a(w.db.rows[0].beacon_time === at(30) && (await one(w)).result.mark_time === at(30), 'stored time is the beacon time'); },
  A17: async (a, w = world({ vaultOk: false })) => { const r = await w.eng.capture(w.beacon(30), 'dev-1'); a(!r.ok && r.reason === 'auth_failed' && (await w.store.all()).length === 0, 'nothing written'); },
  A18: async (a, w = world({ online: false })) => { await w.eng.capture(w.beacon(30), 'dev-1'); const s1 = uiState(await one(w)).color; w.net.online = true; await w.eng.sync(); const s2 = uiState(await one(w)).color; a(s1 === 'amber' && s2 === 'green', 'amber then green (' + s1 + ' -> ' + s2 + ')'); },
};
export async function runAll(log = () => {}) {
  const out = [];
  for (const id of Object.keys(SCENARIOS)) {
    const failures = []; const a = (c, m) => { if (!c) failures.push(m); };
    try { await SCENARIOS[id](a); } catch (e) { failures.push('threw: ' + e.message); }
    out.push({ id, ok: failures.length === 0, failures }); log(id, failures);
  }
  return out;
}
