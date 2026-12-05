/* Academic Summit - attempt-log.js v1
   Tells the server what happened when a student tried to check in, so the lecturer can tell "location turned off" and "tried but failed"
   from "never tried". Needs sql/24_attendance_evidence.sql; without it every call here fails quietly and check-in behaves exactly as before.
   What it does:
     - before a check-in (code, QR or Bluetooth) it reads the location PERMISSION state. Only when location is denied or unavailable does it
       tell the server first (waits at most 1.2 s), so the mark that follows is stored as "location off" instead of "unconfirmed".
     - after a check-in that the server refuses, it records the refusal reason (never the position).
   Successful check-ins are logged by the database itself. No position is ever sent or stored by this file.
   Load AFTER attend-guard.js and attendance-upgrade.js so it is the outermost wrapper of sb.rpc. */
(function () {
'use strict';
var W = window;
if (W.__asAttemptLog) return; W.__asAttemptLog = '1';
var METHOD = { mark_attendance: 'code', ble_mark: 'ble', qa_mark: 'qr' };

function client() { try { if (typeof sb !== 'undefined' && sb && sb.rpc) return sb; } catch (e) {} return null; }
function platform() { try { var C = W.Capacitor; if (C && C.getPlatform) return String(C.getPlatform()).slice(0, 20); } catch (e) {} return 'web'; }
function nativeGeo() { try { var C = W.Capacitor; return (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Geolocation && C.Plugins.Geolocation.checkPermissions) ? C.Plugins.Geolocation : null; } catch (e) { return null; } }
/* resolves to granted | denied | prompt | unavailable | unknown, and never rejects */
function permission() {
  return new Promise(function (done) {
    var fin = false, finish = function (v) { if (!fin) { fin = true; done(v); } };
    setTimeout(function () { finish('unknown'); }, 800);
    try {
      var g = nativeGeo();
      if (g) { Promise.resolve(g.checkPermissions()).then(function (r) { var s = r && (r.location || r.coarseLocation); finish(s === 'granted' || s === 'denied' || s === 'prompt' ? s : 'unknown'); }, function () { finish('unknown'); }); return; }
      if (navigator.permissions && navigator.permissions.query) { navigator.permissions.query({ name: 'geolocation' }).then(function (r) { finish(r.state === 'granted' || r.state === 'denied' || r.state === 'prompt' ? r.state : 'unknown'); }, function () { finish('unknown'); }); return; }
      finish(navigator.geolocation ? 'unknown' : 'unavailable');
    } catch (e) { finish('unknown'); }
  });
}
function report(prev, method, outcome, perm, reason, args) {
  try {
    return Promise.resolve(prev('record_attempt', { p_method: method, p_outcome: outcome, p_loc_permission: perm, p_reason: reason ? String(reason).slice(0, 200) : null,
      p_platform: platform(), p_code: (args && args.p_code) || null, p_session: (args && args.p_session) || null })).then(function () {}, function () {});
  } catch (e) { return Promise.resolve(); }
}
function wrap() {
  var c = client(); if (!c || c.__asAttemptWrapped) return !!c;
  c.__asAttemptWrapped = true;
  var prev = c.rpc.bind(c);
  c.rpc = function (name, args) {
    var method = METHOD[name];
    if (!method) return prev(name, args);
    var a = args || {};
    return permission().then(function (perm) {
      var denied = perm === 'denied' || perm === 'unavailable';
      var pre = denied && method !== 'ble' ? Promise.race([report(prev, method, 'started', perm, 'location ' + perm, a), new Promise(function (ok) { setTimeout(ok, 1200); })]) : Promise.resolve();
      return pre.then(function () {
        return Promise.resolve(prev(name, args)).then(function (r) {
          if (r && r.error) report(prev, method, 'rejected', perm, r.error.message || 'refused', a);
          else if (r && r.data && r.data.ok === false) report(prev, method, 'rejected', perm, r.data.reason || 'refused', a);        // qa_mark answers with {ok:false,reason}
          return r;
        }, function (e) { report(prev, method, 'error', perm, e && e.message, a); throw e; });
      });
    });
  };
  return true;
}
if (!wrap()) { var n = 0, t = setInterval(function () { if (wrap() || ++n > 40) clearInterval(t); }, 250); }
W.__asAttemptLogTest = { permission: permission, report: report };
})();
