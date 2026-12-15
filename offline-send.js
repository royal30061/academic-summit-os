/* Academic Summit - offline-send.js v1: marking attendance while the connection drops.
   Before: with no connection a code check-in failed and the student had to type the code again, and an "offline" banner stayed on screen.
   Now:
     - A code or QR check-in made with no connection (or a network error) is kept for up to 90 seconds and is SENT AUTOMATICALLY the moment the
       connection is back. No second tap. The server still decides: if the code expired meanwhile, the student gets ONE plain message.
     - "Waiting for connection" and "Attendance marked" show for a few seconds, then go. Nothing stays on screen.
   Not a full offline mode: the code and the QR token are only valid for about a minute, so a long offline period cannot be saved by the app.
   Offline capture with later verification is specified in docs/offline-attendance. Undo = drop the script tag. */
(function () {
'use strict';
var W = window;
if (W.__asOfflineSend) return; W.__asOfflineSend = '1';
var KEY = 'as_pending_mark', MAX_AGE = 90000, NAMES = { mark_attendance: 1, qa_mark: 1 };
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function isNet(e) { return !!e && /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|timed out|offline/i.test(String(e.message || e)); }
function read() { try { var q = JSON.parse(localStorage.getItem(KEY) || 'null'); return q && Date.now() - q.at < MAX_AGE ? q : null; } catch (e) { return null; } }
function write(q) { try { if (q) localStorage.setItem(KEY, JSON.stringify(q)); else localStorage.removeItem(KEY); } catch (e) {} }

var busy = false, orig = null, client = null;
function done(name, data) {
  if (name === 'mark_attendance') { try { U.attendance.push({ code: data, lecturer: '', date: new Date().toISOString() }); save(); } catch (e) {} toast('Attendance marked for ' + data + '. Sent automatically.'); }
  else toast('Attendance marked. Sent automatically.');
  try { if (typeof track === 'function') track('attendance_submitted', { source: 'auto_resend' }); } catch (e) {}
}
function flush() {
  var q = read(); if (!q) { write(null); return; }
  if (busy || navigator.onLine === false || !orig) return;
  busy = true;
  Promise.resolve(orig.call(client, q.name, q.args)).then(function (r) {
    busy = false;
    if (r && r.error && isNet(r.error)) return;                       // still no real connection: keep it, try again
    write(null);
    if (r && r.error && /already marked/i.test(String(r.error.message || ''))) toast('You have already marked this class.');
    else if (r && r.error) toast('You were offline when the code expired. Ask your lecturer to add you.', 'error');
    else done(q.name, r && r.data);
  }, function () { busy = false; });
}
function wrap() {
  try { client = sb; } catch (e) { return false; }
  if (!client || !client.rpc) return false; if (client.__asOfflineSend) return true; client.__asOfflineSend = 1;
  orig = client.rpc;
  client.rpc = function (name, args) {
    if (!NAMES[name]) return orig.apply(client, arguments);
    var self = this, argv = arguments, keep = function () {
      write({ name: name, args: args || {}, at: Date.now() });
      toast('No connection. Your check-in will be sent automatically when you are back online.');
      return { data: null, error: { message: 'No connection. Your check-in will be sent automatically when you are back online.', __queued: true } };
    };
    if (navigator.onLine === false) return Promise.resolve(keep());
    return Promise.resolve(orig.apply(client, argv)).then(function (r) { return r && r.error && isNet(r.error) ? keep() : r; }, function (e) { if (isNet(e)) return keep(); throw e; });
  };
  return true;
}
W.addEventListener('online', function () { setTimeout(flush, 300); });
setInterval(flush, 4000);
W.__asOffline = { pending: read, flush: flush };
if (!wrap()) { var n = 0, t = setInterval(function () { if (wrap() || ++n > 60) clearInterval(t); }, 50); }
})();
