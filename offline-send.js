/* Academic Summit - offline-send.js v2: check in with NO connection, delivered when the phone is back online.
   v1 kept a mark for 90 seconds. v2 keeps a typed-code check-in for up to 30 minutes, together with the evidence captured WHEN the
   student pressed Mark (location, device, time), and sends it through mark_attendance_late. The server still decides: the code must be
   the real code of a class, the claimed time must fall inside that code's life, and every normal rule (device, level, range) still applies.
   This script must load BEFORE attend-guard.js so it sits closest to the network and sees the full evidence. Undo = drop the script tag. */
(function () {
'use strict';
var W = window;
if (W.__asOfflineSend) return; W.__asOfflineSend = '2';
var KEY = 'as_pending_marks', LONG = 30 * 60000, SHORT = 90000, NAMES = { mark_attendance: 1, qa_mark: 1 };
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function isNet(e) { return !!e && /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|timed out|offline/i.test(String(e.message || e)); }
function life(q) { return q && q.name === 'mark_attendance' ? LONG : SHORT; }
function stamp(ms) { try { return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { return ''; } }
function read() {
  try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return (Array.isArray(a) ? a : []).filter(function (q) { return q && q.args && Date.now() - q.at < life(q); }); }
  catch (e) { return []; }
}
function write(a) { try { if (a && a.length) localStorage.setItem(KEY, JSON.stringify(a)); else localStorage.removeItem(KEY); } catch (e) {} paint(); }
function paint() {
  var d = W.document; if (!d || !d.body) return;
  var n = read().length, el = d.getElementById('as-offline-pill');
  if (!n) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
  if (!el) {
    el = d.createElement('button'); el.id = 'as-offline-pill'; el.type = 'button';
    el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 78px);z-index:60;border:0;border-radius:14px;padding:11px 14px;font-weight:800;font-size:13px;color:#fff;background:#b45309;box-shadow:0 6px 18px rgba(0,0,0,.3)';
    el.onclick = function () { toast('Trying to send...'); flush(); };
    d.body.appendChild(el);
  }
  var first = read()[0]; el.textContent = n + (n === 1 ? ' check-in saved at ' : ' check-ins saved, first at ') + (first ? stamp(first.at) : '') + '. Waiting to send - tap to retry';
}

var busy = false, orig = null, client = null;
function done(name, data) {
  if (name === 'mark_attendance') { try { U.attendance.push({ code: data, lecturer: '', date: new Date().toISOString() }); save(); } catch (e) {} toast('Attendance marked for ' + data + '. Sent automatically.'); }
  else toast('Attendance marked. Sent automatically.');
  try { if (typeof track === 'function') track('attendance_submitted', { source: 'auto_resend' }); } catch (e) {}
}
function send(q) {
  if (q.name !== 'mark_attendance') return Promise.resolve(orig.call(client, q.name, q.args));
  var late = Object.assign({}, q.args, { p_marked_at: new Date(q.at).toISOString() });
  return Promise.resolve(orig.call(client, 'mark_attendance_late', late)).then(function (r) {
    if (r && r.error && /could not find the function|schema cache|best candidate|does not exist/i.test(String(r.error.message || ''))) {
      if (Date.now() - q.at < SHORT) return orig.call(client, 'mark_attendance', q.args);   // new SQL not installed yet: old behaviour
      return { data: null, error: { message: 'Invalid or expired code' } };
    }
    return r;
  });
}
function flush() {
  var a = read();
  if (!a.length) { if (localStorage.getItem(KEY)) write(null); return; }
  if (busy || navigator.onLine === false || !orig) return;
  busy = true;
  var q = a[0];
  send(q).then(function (r) {
    busy = false;
    if (r && r.error && isNet(r.error)) return;                         // still no real connection: keep it, try again
    write(read().filter(function (x) { return !(x.at === q.at && x.name === q.name); }));
    if (r && r.error) {
      var m = String(r.error.message || '');
      if (/already marked/i.test(m)) toast('You have already marked this class.');
      else if (/invalid or expired|too late/i.test(m)) toast('This check-in could not be sent in time. Ask your lecturer to add you.', 'error');
      else if (!(W.levelHelp && W.levelHelp(m))) toast(m, 'error');
    } else done(q.name, r && r.data);
    if (read().length) setTimeout(flush, 300);
  }, function () { busy = false; });
}
function wrap() {
  try { client = sb; } catch (e) { return false; }
  if (!client || !client.rpc) return false; if (client.__asOfflineSend) return true; client.__asOfflineSend = 1;
  orig = client.rpc;
  client.rpc = function (name, args) {
    if (!NAMES[name]) return orig.apply(client, arguments);
    var argv = arguments, t0 = Date.now(), keep = function () {
      var a = read(), code = args && args.p_code;
      var dup = name === 'mark_attendance' && a.some(function (q) { return q.name === name && q.args && q.args.p_code === code; });
      if (!dup) a.push({ name: name, args: args || {}, at: t0 });
      write(a.slice(-3));
      var msg = name === 'mark_attendance'
        ? 'No connection. Saved on this phone at ' + stamp(t0) + '. It will be sent when you are back online.'
        : 'No connection. Your check-in will be sent automatically when you are back online.';
      toast(msg);
      return { data: null, error: { message: msg, __queued: true } };
    };
    if (navigator.onLine === false) return Promise.resolve(keep());
    return Promise.resolve(orig.apply(client, argv)).then(function (r) { return r && r.error && isNet(r.error) ? keep() : r; }, function (e) { if (isNet(e)) return keep(); throw e; });
  };
  return true;
}
W.addEventListener('online', function () { setTimeout(flush, 300); });
setInterval(function () { flush(); paint(); }, 4000);
W.__asOffline = { pending: read, flush: flush };
if (!wrap()) { var n = 0, t = setInterval(function () { if (wrap() || ++n > 60) clearInterval(t); }, 50); }
if (W.document) { if (W.document.readyState === 'loading') W.document.addEventListener('DOMContentLoaded', paint); else paint(); }
})();
