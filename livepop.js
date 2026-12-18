/* Academic Summit - livepop.js v3: when a lecturer starts a class for the student's level, the Mark card pops up on Home by itself.
   - The phone tells the server its level, department, university and courses (live_class_now), so it no longer depends on profile data
     the app could never save. The code is never sent to the phone.
   - While Home is open it looks every 22-30 seconds (every ~50 s on other screens), and at once when the app comes back to the front.
   - The card counts down on the SERVER clock; after the code runs out it keeps a 60-second late check-in window, and it looks again
     every 12 seconds so a new code from the lecturer brings the card back by itself.
   - Also saves university, department (and a student's level) to the server once per change (set_my_profile_basics).
   - Add ?debug=1 to the address to see a one-line status under the Mark button ("last check, found / none / error").
   Undo = drop the script tag. */
(function () {
'use strict';
var W = window;
if (W.__asLivePop) return; W.__asLivePop = '3';
var GRACE = 60000;
function E(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function who() { try { return U && U.role === 'lecturer' ? 'lecturer' : (U ? 'student' : ''); } catch (e) { return ''; } }
function student() { return who() === 'student'; }
function onHome() { try { return view === 'home'; } catch (e) { return false; } }
function prof() { try { return (U && U.profile) || {}; } catch (e) { return {}; } }
function courses() {
  var out = [], ss = (U && U.semesters) || [], s = ss[ss.length - 1];
  if (s && s.courses) s.courses.forEach(function (c) { if (c && c.code) out.push(String(c.code)); });
  return out;
}
function attCount() { try { return (U.attendance || []).length; } catch (e) { return 0; } }
function stamp(ms) { try { return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { return ''; } }
function fmt(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
function debugOn() { try { return /[?&]debug=1/.test(location.search) || localStorage.getItem('as_debug') === '1'; } catch (e) { return false; } }

var S = { row: null, sid: null, offset: 0, busy: false, seen: {}, sqlMissing: false, n0: 0, last: 0, gap: 25000, note: '' };
function nowC() { return Date.now() + S.offset; }
function hourOk() { var h = new Date().getHours(); return h >= 6 && h < 21; }
function dead(row) {
  if (!row || S.seen[row.r_sid]) return true;
  var t = nowC(), exp = +new Date(row.r_expires), open = row.r_open_until ? +new Date(row.r_open_until) : 0;
  return t > exp + GRACE && !(open && t < open);
}
function note(m) { S.note = stamp(Date.now()) + '  ' + m; paintDebug(); }
function paintDebug() {
  var el = document.getElementById('as-live-dbg');
  if (!debugOn() || !student() || !onHome()) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
  if (!el) {
    var h = document.getElementById('as-h36'); if (!h || !h.parentNode) return;
    el = document.createElement('button'); el.id = 'as-live-dbg'; el.type = 'button';
    el.style.cssText = 'display:block;width:100%;text-align:left;border:0;background:none;color:#94a3b8;font:11px/1.4 monospace;padding:2px 4px';
    el.onclick = function () { S.last = 0; poll(true); };
    h.parentNode.insertBefore(el, h.nextSibling);
  }
  el.textContent = 'live check: ' + (S.note || 'waiting...') + '  (tap to check now)';
}

// ---- keep the server copy of university / department / level up to date (once per change)
var basicsBusy = false;
function syncBasics() {
  var role = who(); if (!role || basicsBusy || navigator.onLine === false) return;
  var p = prof(), uidv = (typeof uid !== 'undefined' ? uid : ''); if (!uidv) return;
  var key = [role, p.uni || '', p.program || '', role === 'student' ? (p.level || '') : ''].join('|'), k = 'as_basics_' + uidv;
  try { if (localStorage.getItem(k) === key) return; } catch (e) {}
  if (!p.uni && !p.program && !(role === 'student' && p.level)) return;
  basicsBusy = true;
  Promise.resolve(sb.rpc('set_my_profile_basics', { p_uni: p.uni || null, p_program: p.program || null, p_level: role === 'student' ? String(p.level || '') : null })).then(function (r) {
    basicsBusy = false;
    if (r && !r.error) { try { localStorage.setItem(k, key); } catch (e) {} }
  }, function () { basicsBusy = false; });
}

function poll(force) {
  if (!student() || S.busy || (!force && (document.hidden || !hourOk())) || navigator.onLine === false) { if (force && !student()) note('not a student account'); return; }
  if (S.sqlMissing && !force) return;
  S.busy = true; S.last = Date.now(); S.gap = 22000 + Math.random() * 8000;
  var p = prof();
  Promise.resolve(sb.rpc('live_class_now', { p_courses: courses(), p_level: p.level ? String(p.level) : null, p_program: p.program || null, p_uni: p.uni || null })).then(function (r) {
    S.busy = false;
    if (r && r.error) {
      var m = String(r.error.message || '');
      if (/could not find the function|schema cache|best candidate/i.test(m)) { S.sqlMissing = true; note('server not updated: run sql/38_live_pop_robust.sql'); }
      else note('error: ' + m.slice(0, 80));
      return;
    }
    S.sqlMissing = false;
    var row = (r && r.data && r.data[0]) || null;
    if (row) {
      S.offset = new Date(row.r_now).getTime() - Date.now();
      if (row.r_marked) S.seen[row.r_sid] = 1;
      else if (row.r_sid !== S.sid && !S.seen[row.r_sid]) {
        S.n0 = attCount();
        try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
        toast(row.r_course + ' is live. ' + (onHome() ? 'Mark now.' : 'Open Home to mark.'));
      }
      S.sid = row.r_sid;
      note('found ' + row.r_course + (row.r_marked ? ' (you already marked)' : ''));
    } else note('no live class for level ' + (p.level || '?') + ' / ' + courses().length + ' course(s)');
    S.row = row; paint();
  }, function (e) { S.busy = false; note('no answer from server'); });
}

function cardHtml(row) {
  return '<div class="flex justify-between items-baseline"><b class="text-base" style="color:#fff">' + E(row.r_course) + ' is live now</b>' +
    '<span class="text-[10px] font-extrabold" style="color:#d1fae9">PRIORITY</span></div>' +
    '<div class="text-xs" style="color:#d1fae9">' + E(row.r_lecturer) + ' started class. Mark before the window closes.</div>' +
    '<div id="lp-cd" class="font-mono font-extrabold" style="color:#fff;font-size:22px;padding:4px 0">...</div>' +
    '<button type="button" onclick="(window.h36Mark||function(){go(\'att\')})()" style="width:100%;padding:14px;border-radius:14px;border:0;background:#fff;color:#047857;font-weight:900;font-size:16px">Mark now</button>' +
    '<div id="lp-sub" class="text-[11px]" style="color:#d1fae9;padding-top:6px">No network? Type the code anyway. Your tap is saved with the exact time, to the second.</div>';
}
function paint() {
  var el = document.getElementById('as-livepop'), row = S.row;
  if (dead(row) || !student() || !onHome()) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'as-livepop';
    el.style.cssText = 'border-radius:22px;padding:16px;margin-bottom:12px;background:linear-gradient(135deg,#059669,#0ea5e9);box-shadow:0 10px 26px rgba(16,185,129,.4);animation:rwPulse 1.4s infinite';
    el.innerHTML = cardHtml(row);
    var h36 = document.getElementById('as-h36'), main = document.getElementById('main'), host = main && main.firstElementChild;
    if (h36 && h36.parentNode) h36.parentNode.insertBefore(el, h36);
    else if (host && host.firstElementChild) host.firstElementChild.insertAdjacentElement('afterend', el);
    else if (main) main.insertBefore(el, main.firstChild);
  }
  tick();
}
function tick() {
  var row = S.row; if (!row) return;
  if (!S.seen[row.r_sid] && attCount() > S.n0) S.seen[row.r_sid] = 1;       // the student marked from this phone
  var el = document.getElementById('lp-cd'); if (!el) return;
  if (S.seen[row.r_sid]) { el.textContent = 'Marked'; setTimeout(paint, 2500); return; }
  var t = nowC(), exp = +new Date(row.r_expires), open = row.r_open_until ? +new Date(row.r_open_until) : 0;
  if (t < exp) el.textContent = 'Code window: ' + fmt(exp - t) + ' left';
  else if (t < exp + GRACE) el.textContent = 'Late check-in: ' + Math.ceil((exp + GRACE - t) / 1000) + ' s left';
  else if (open && t < open) el.textContent = 'Check-in open: ' + fmt(open - t) + ' left';
  else return paint();
  try {
    var n = (W.__asOffline && W.__asOffline.pending().length) || 0, sub = document.getElementById('lp-sub');
    if (sub && n) sub.textContent = n + ' check-in' + (n > 1 ? 's' : '') + ' saved on this phone (first at ' + stamp(W.__asOffline.pending()[0].at) + '). Sends by itself when you are online.';
  } catch (e) {}
}
function ensure() {
  var since = Date.now() - S.last;
  if (student() && !document.hidden) {
    if (S.row && !S.seen[S.row.r_sid] && dead(S.row) && since > 12000) poll();        // a new code may have been issued
    else if (since > (onHome() ? S.gap : 50000)) poll();                               // regular look: Home about every 25 s
  }
  if (student() && onHome() && S.row && !dead(S.row)) paint();
  else { var el = document.getElementById('as-livepop'); if (el && !onHome() && el.parentNode) el.parentNode.removeChild(el); }
  paintDebug();
}
var T = null; function soon() { clearTimeout(T); T = setTimeout(ensure, 120); }
try { new MutationObserver(soon).observe(document.getElementById('main') || document.body, { childList: true, subtree: true }); } catch (e) {}
setInterval(tick, 1000); setInterval(ensure, 1500); setInterval(syncBasics, 20000);
W.addEventListener('online', function () { setTimeout(function () { poll(); syncBasics(); }, 400); });
document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(function () { poll(); syncBasics(); }, 300); });
setTimeout(function () { poll(); syncBasics(); }, 1500);
W.__asLive = { poll: function () { return poll(true); }, row: function () { return S.row; }, sync: syncBasics };
})();
