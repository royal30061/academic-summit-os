/* Academic Summit - lecturer-ui.js v1
   Lecturer screens, mobile first. Adds to what is already there; nothing is removed or re-implemented.
   1. Timetable tab (reads the weekly slots from the teaching profile; flags overlapping classes).
   2. Attendance home: a live summary above the existing console - current class, four counts, Bluetooth/window status, how students were
      verified, and the latest check-ins. Fed by attendance_breakdown (sql/24); if that is not installed yet it shows the plain total only.
   3. Roster: "Session accounting" - everyone accounted for (verified by Bluetooth / GPS in range / outside / location unconfirmed / location off /
      corrected / tried and failed / no attempt), a full export, and Cancel class / Mark as test class (these do not count toward exam eligibility).
   4. A link from Roster to Records and Exam eligibility (they left the bottom bar so it fits five tabs).
   Load after lect2.js, attendance-upgrade.js, ble.js and lecconsole.js. */
(function () {
'use strict';
var W = window;
if (W.__asLecUI) return; W.__asLecUI = '1';

function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function isLec() { try { return !!(U && U.role === 'lecturer'); } catch (e) { return false; } }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function client() { try { if (typeof sb !== 'undefined' && sb && sb.rpc) return sb; } catch (e) {} return null; }
function curView() { try { return view; } catch (e) { return ''; } }
function main() { return document.getElementById('main'); }

/* ---------- styles (own prefix, uses the app's CSS variables so light and dark both work) ---------- */
(function () {
  if (document.getElementById('lu-css')) return;
  var st = document.createElement('style'); st.id = 'lu-css';
  st.textContent = [
    '.lu-card{background:var(--card,#fff);border:1px solid var(--bd,#cdd4db);border-radius:1.1rem;padding:14px}',
    '.lu-h{font-weight:800;font-size:.95rem;color:var(--tx)}.lu-s{font-size:.74rem;line-height:1.45;color:var(--mut)}',
    '.lu-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}',
    '.lu-stat{background:var(--sub,#e6ebef);border-radius:1rem;padding:12px}.lu-n{font-size:1.7rem;font-weight:800;line-height:1.1;color:var(--tx)}.lu-l{font-size:.7rem;color:var(--mut);margin-top:2px}',
    '.lu-bar{display:flex;height:10px;border-radius:99px;overflow:hidden;background:var(--sub,#e6ebef)}.lu-bar i{display:block;height:100%}',
    '.lu-key{display:flex;flex-wrap:wrap;gap:10px;margin-top:8px;font-size:.7rem;color:var(--mut)}.lu-key b{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}',
    '.lu-row{display:flex;align-items:center;gap:10px;justify-content:space-between;padding:8px 0;border-top:1px solid var(--bd,#cdd4db);font-size:.8rem}',
    '.lu-pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:99px;font-size:.68rem;font-weight:800}',
    '.lu-live{background:rgba(16,185,129,.16);color:#059669}html.dark .lu-live{color:#34d399}.lu-idle{background:var(--sub,#e6ebef);color:var(--mut)}',
    '.lu-warn{background:rgba(245,158,11,.16);color:#b45309}html.dark .lu-warn{color:#fbbf24}',
    '.lu-btn{display:flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:.55rem .9rem;border-radius:.95rem;font-weight:800;font-size:.8rem;border:1px solid var(--bd,#cdd4db);background:var(--sub,#e6ebef);color:var(--tx);width:100%}',
    '.lu-btn.p{background:linear-gradient(135deg,#059669,#10b981 55%,#06b6d4);color:#fff;border:0}.lu-btn.d{color:#e11d48}',
    '.lu-day{font-size:.7rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);margin:14px 0 6px}'
  ].join('\n');
  document.head.appendChild(st);
})();

/* =====================================================================================
   1. TIMETABLE
   ===================================================================================== */
var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function mins(t) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; }
function slots() {
  var L = (typeof U !== 'undefined' && U && U.lec) || {};
  return (L.sched || []).filter(function (s) { return s && mins(s.start) != null && mins(s.end) != null && s.day >= 0 && s.day <= 6; })
    .map(function (s) { return { day: +s.day, start: s.start, end: s.end, code: s.code || '', a: mins(s.start), b: mins(s.end) }; });
}
function conflicts(list) {
  var out = [];
  for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++) {
    var x = list[i], y = list[j];
    if (x.day === y.day && x.a < y.b && y.a < x.b) out.push([x, y]);
  }
  return out;
}
function nextClass(list, now) {
  var d = (now.getDay() + 6) % 7, m = now.getHours() * 60 + now.getMinutes(), best = null, bestGap = 1e9;
  list.forEach(function (s) {
    var gap = ((s.day - d + 7) % 7) * 1440 + (s.a - m); if (gap < 0) gap += 7 * 1440;
    if (m >= s.a && m <= s.b && s.day === d) { gap = -1; }
    if (gap < bestGap) { bestGap = gap; best = s; }
  });
  return best ? { s: best, now: bestGap === -1 } : null;
}
function timetableHtml() {
  var list = slots(), today = (new Date().getDay() + 6) % 7, cf = conflicts(list), nx = nextClass(list, new Date());
  var clash = {}; cf.forEach(function (p) { clash[p[0].day + p[0].start + p[0].code] = 1; clash[p[1].day + p[1].start + p[1].code] = 1; });
  var h = '<div class="space-y-3"><div><h1 class="text-2xl font-extrabold">Timetable</h1><p class="lu-s">Your weekly lectures. Change them in your teaching profile.</p></div>';
  if (!list.length) {
    return h + '<div class="lu-card"><div class="lu-h">No weekly lectures yet</div><p class="lu-s" style="margin:6px 0 12px">Add the days and times you teach once, and this screen and the attendance console fill in your course for you.</p>' +
      '<button class="lu-btn p" onclick="lecSetup()">Set up my teaching profile</button></div></div>';
  }
  if (nx) h += '<div class="lu-card"><span class="lu-pill ' + (nx.now ? 'lu-live' : 'lu-idle') + '">' + (nx.now ? 'Happening now' : 'Next class') + '</span><div class="lu-h" style="margin-top:8px;font-size:1.15rem">' + E(nx.s.code) + '</div><div class="lu-s">' + DAYS[nx.s.day] + ', ' + E(nx.s.start) + ' to ' + E(nx.s.end) + '</div></div>';
  if (cf.length) h += '<div class="lu-card" style="border-color:#f59e0b"><span class="lu-pill lu-warn">Overlap</span><p class="lu-s" style="margin-top:8px">' + cf.map(function (p) { return E(p[0].code) + ' and ' + E(p[1].code) + ' overlap on ' + DAYS[p[0].day]; }).join('<br>') + '</p></div>';
  for (var d = 0; d < 7; d++) {
    var ds = list.filter(function (s) { return s.day === d; }).sort(function (a, b) { return a.a - b.a; });
    if (!ds.length) continue;
    h += '<div class="lu-day">' + DAYS[d] + (d === today ? ' &middot; today' : '') + '</div><div class="lu-card" style="padding:4px 14px">' +
      ds.map(function (s, i) { return '<div class="lu-row" style="' + (i === 0 ? 'border-top:0' : '') + '"><div><b>' + E(s.code) + '</b></div><div class="lu-s">' + E(s.start) + ' to ' + E(s.end) + (clash[s.day + s.start + s.code] ? ' <span class="lu-pill lu-warn">overlap</span>' : '') + '</div></div>'; }).join('') + '</div>';
  }
  return h + '<button class="lu-btn" onclick="ls2Open()">Edit teaching profile</button></div>';
}
if (typeof LECTURER_VIEWS !== 'undefined') LECTURER_VIEWS.tt = timetableHtml;

/* =====================================================================================
   2. ATTENDANCE HOME: live summary
   ===================================================================================== */
var CAT = { ble_verified: 'Within range (Bluetooth)', gps_in_range: 'Within range (GPS)', gps_outside: 'Outside range', location_unconfirmed: 'Location unconfirmed',
  location_disabled: 'Location turned off', lecturer_correction: 'Lecturer correction', attempt_failed: 'Tried, did not succeed', no_attempt: 'No attempt' };
var PRESENT = { ble_verified: 1, gps_in_range: 1, gps_outside: 1, location_unconfirmed: 1, location_disabled: 1, lecturer_correction: 1 };
function liveSession() {
  try { var s = typeof liveGet === 'function' ? liveGet() : null; if (s && s.id && isFinite(s.end) && Date.now() < s.end + 3 * 3600 * 1000) return s; } catch (e) {} return null;
}
function n(c, k) { return (c && c[k]) || 0; }
function fmtTime(iso) { try { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
function bleOn() { try { return !!(W.ASBle && W.ASBle.available && W.ASBle.available()); } catch (e) { return false; } }
function windowLeft() { try { var t = W.ASBleWindowEndsAt ? W.ASBleWindowEndsAt() : 0; return t ? Math.max(0, Math.round((t - Date.now()) / 1000)) : null; } catch (e) { return null; } }
function mmss(sec) { return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
var LASTB = null, panelT = null, busy = false;

function panelHtml(s, b) {
  var c = (b && b.counts) || null, rows = (b && b.rows) || [];
  var course = (document.getElementById('lec-course') || {}).value || s && s.course || '';
  var topic = (document.getElementById('lec-topic') || {}).value || s && s.topic || '';
  var head = '<div class="flex items-center justify-between"><div><div class="lu-h">' + (s ? E(course || 'Current class') : 'No class running') + '</div><div class="lu-s">' + (s ? E(topic || 'Class in progress') : 'Start a class below and check-ins will appear here.') + '</div></div><span class="lu-pill ' + (s ? 'lu-live' : 'lu-idle') + '">' + (s ? 'Live' : 'Idle') + '</span></div>';
  if (!s) return head;
  var lvl = String(s.level || '').replace(/\D/g, ''), dept = ''; try { dept = (U.profile && U.profile.program) || ''; } catch (e) {}
  head += '<div class="lu-s" style="margin-top:6px">Open to: ' + (lvl ? E(lvl) + ' level' : 'every level') + (dept ? ' &middot; ' + E(dept) : '') + '. Students from other levels are refused automatically.</div>';
  var wl = windowLeft(), ble = bleOn();
  var bt = '<div class="lu-row" style="margin-top:10px"><div><div class="lu-h" style="font-size:.85rem">Nearby check-in</div><div class="lu-s">' +
    (!ble ? 'Works in the Android app. Students use the code here.' : wl == null ? 'Not broadcasting for this class.' : wl > 0 ? 'Open for ' + mmss(wl) : 'Window closed. Reopen it to let more students check in.') +
    '</div></div>' + (ble ? '<div style="min-width:120px"><button class="lu-btn" onclick="luReopen()">' + (wl > 0 ? 'Extend 2 min' : 'Open 2 min') + '</button></div>' : '') + '</div>';
  if (!c) return head + '<div class="lu-grid" style="margin-top:10px"><div class="lu-stat"><div class="lu-n">' + (s.count || 0) + '</div><div class="lu-l">Present</div></div><div class="lu-stat"><div class="lu-n">&ndash;</div><div class="lu-l">Breakdown needs the latest database update</div></div></div>' + bt;
  var total = 0; Object.keys(PRESENT).forEach(function (k) { total += n(c, k); });
  var unc = n(c, 'location_unconfirmed') + n(c, 'location_disabled');
  var seg = [['#06b6d4', n(c, 'ble_verified'), 'Bluetooth'], ['#10b981', n(c, 'gps_in_range'), 'GPS in range'], ['#f59e0b', n(c, 'gps_outside'), 'GPS outside'], ['#94a3b8', unc, 'Location unconfirmed'], ['#8b5cf6', n(c, 'lecturer_correction'), 'Corrected']];
  var stat = function (num, label, sub) { return '<div class="lu-stat"><div class="lu-n">' + num + '</div><div class="lu-l">' + label + (sub ? ' &middot; ' + sub : '') + '</div></div>'; };
  var feed = rows.filter(function (r) { return r.at; }).sort(function (a, z) { return String(z.at).localeCompare(String(a.at)); }).slice(0, 6);
  return head + '<div class="lu-grid" style="margin-top:10px">' + stat(total, 'Verified') + stat(n(c, 'gps_in_range') + n(c, 'ble_verified'), 'Within range') + stat(n(c, 'gps_outside'), 'Outside range') + stat(unc, 'Location unconfirmed', n(c, 'location_disabled') ? n(c, 'location_disabled') + ' off' : '') + '</div>' + bt +
    '<div style="margin-top:12px"><div class="lu-h" style="font-size:.85rem;margin-bottom:6px">How students were verified</div><div class="lu-bar">' +
    seg.map(function (x) { return total ? '<i style="width:' + (100 * x[1] / total) + '%;background:' + x[0] + '"></i>' : ''; }).join('') + '</div><div class="lu-key">' +
    seg.map(function (x) { return '<span><b style="background:' + x[0] + '"></b>' + x[2] + ' ' + x[1] + '</span>'; }).join('') + '</div></div>' +
    ((n(c, 'attempt_failed') || n(c, 'no_attempt')) ? '<div class="lu-s" style="margin-top:10px">' + (n(c, 'attempt_failed') ? n(c, 'attempt_failed') + ' tried and did not succeed. ' : '') + (n(c, 'no_attempt') ? n(c, 'no_attempt') + ' registered students have not tried yet.' : '') + '</div>' : '') +
    '<div style="margin-top:12px"><div class="lu-h" style="font-size:.85rem">Recent activity</div>' +
    (feed.length ? feed.map(function (r) { return '<div class="lu-row"><div style="min-width:0"><b>' + E(r.name || r.matric || 'Student') + '</b><div class="lu-s">' + E(CAT[r.category] || r.category) + '</div></div><div class="lu-s">' + E(fmtTime(r.at)) + '</div></div>'; }).join('') : '<div class="lu-s" style="margin-top:6px">Nobody has checked in yet.</div>') + '</div>';
}
function mountPanel() {
  if (!isLec() || curView() !== 'home') return;
  var m = main(); if (!m || !m.firstElementChild) return;
  var box = document.getElementById('lu-panel');
  if (!box) {
    box = document.createElement('div'); box.id = 'lu-panel'; box.className = 'lu-card';
    var root = m.firstElementChild, kids = root.children, at = null;
    for (var i = 0; i < kids.length; i++) if (/Lecturer Attendance Console|Attendance/.test((kids[i].textContent || '').slice(0, 60)) && kids[i].querySelector && kids[i].querySelector('h1')) { at = kids[i]; break; }
    var h1 = root.querySelector('h1'); if (h1) { h1.textContent = 'Attendance'; var sub = h1.nextElementSibling; if (sub) sub.textContent = 'Start a class, then watch check-ins arrive.'; }
    if (at && at.nextSibling) root.insertBefore(box, at.nextSibling); else root.insertBefore(box, root.firstChild);
  }
  var s = liveSession(); box.innerHTML = panelHtml(s, LASTB);
  if (s && !busy) refreshBreakdown(s.id);
}
function refreshBreakdown(id) {
  var c = client(); if (!c) return; busy = true;
  Promise.resolve(c.rpc('attendance_breakdown', { p_session: id })).then(function (r) {
    busy = false; if (r && !r.error && r.data) { LASTB = r.data; var box = document.getElementById('lu-panel'); if (box && liveSession()) box.innerHTML = panelHtml(liveSession(), LASTB); }
  }, function () { busy = false; });
}
W.luReopen = function () {
  if (!W.ASBleReopenWindow) return toast('Nearby check-in is not available here.');
  W.ASBleReopenWindow().then(function (u) { toast(u ? 'Check-in is open for 2 more minutes.' : 'Could not open the window. Is the database update installed?', u ? undefined : 'error'); mountPanel(); });
};
function tick() { if (curView() === 'home' && isLec()) { var box = document.getElementById('lu-panel'); if (!box) mountPanel(); else { var s = liveSession(); box.innerHTML = panelHtml(s, LASTB); } } }
setInterval(tick, 1000);
setInterval(function () { var s = liveSession(); if (s && curView() === 'home' && isLec() && !busy) refreshBreakdown(s.id); }, 8000);

/* =====================================================================================
   3. ROSTER: session accounting, cancel / test
   ===================================================================================== */
var ACCT = null;
function acctHtml(b) {
  if (!b) return '<div class="lu-s">Loading...</div>';
  var c = b.counts || {}, order = ['ble_verified', 'gps_in_range', 'gps_outside', 'location_unconfirmed', 'location_disabled', 'lecturer_correction', 'attempt_failed', 'no_attempt'];
  var present = 0; Object.keys(PRESENT).forEach(function (k) { present += n(c, k); });
  return '<div class="lu-h">Session accounting</div><p class="lu-s" style="margin:4px 0 8px">Everyone registered for this course, sorted by what actually happened. Students whose location was off or unconfirmed are <b>not</b> counted absent.</p>' +
    '<div class="lu-row"><span><b>Within range</b><div class="lu-s">Bluetooth ' + n(c, 'ble_verified') + ' &middot; GPS ' + n(c, 'gps_in_range') + '</div></span><b>' + (n(c, 'ble_verified') + n(c, 'gps_in_range')) + '</b></div>' +
    ['gps_outside', 'location_unconfirmed', 'location_disabled', 'lecturer_correction', 'attempt_failed', 'no_attempt'].map(function (k) { return '<div class="lu-row"><span>' + E(CAT[k]) + '</span><b>' + n(c, k) + '</b></div>'; }).join('') +
    '<div class="lu-row"><span><b>Counted present</b></span><b>' + present + '</b></div>' +
    '<div style="display:grid;gap:8px;margin-top:10px"><button class="lu-btn p" onclick="luAcctExport()">Export full accounting</button>' +
    '<button class="lu-btn" onclick="luTest()">Mark as test class</button><button class="lu-btn d" onclick="luCancel()">Cancel this class</button>' +
    '<button class="lu-btn" onclick="go(\'records\')">Class records and exam eligibility</button></div>';
}
function mountAcct() {
  if (!isLec() || curView() !== 'roster') return;
  var m = main(); if (!m || !m.firstElementChild) return;
  var box = document.getElementById('lu-acct');
  if (!box) { box = document.createElement('div'); box.id = 'lu-acct'; box.className = 'lu-card'; m.firstElementChild.appendChild(box); }
  var sid = W._rosterSid, c = client();
  if (!sid || !c) { box.innerHTML = '<div class="lu-h">Session accounting</div><div class="lu-s">Open a class to see everyone accounted for.</div><button class="lu-btn" style="margin-top:10px" onclick="go(\'records\')">Class records and exam eligibility</button>'; return; }
  box.innerHTML = acctHtml(ACCT && ACCT.session_id === sid ? ACCT : null);
  Promise.resolve(c.rpc('attendance_breakdown', { p_session: sid })).then(function (r) {
    if (!r || r.error || !r.data) { box.innerHTML = '<div class="lu-h">Session accounting</div><div class="lu-s">Needs the latest database update (sql/24).</div><button class="lu-btn" style="margin-top:10px" onclick="go(\'records\')">Class records and exam eligibility</button>'; return; }
    ACCT = r.data; box.innerHTML = acctHtml(ACCT);
  }, function () {});
}
function OUT(r) { return (r.category === 'ble_verified' || r.category === 'gps_in_range') ? 'Within range' : (CAT[r.category] || r.category); }
W.luAcctExport = function () {
  var D = W.__asDocs; if (!ACCT || !D || !D.choose) return toast('Nothing to export', 'error');
  var rows = ACCT.rows || [], via = function (r) { return r.method ? W.asVia({ method: r.method }) : ''; };
  var geo = function (r) { return r.method ? W.asGeo({ method: r.method, geo_status: r.geo_status }) : ''; };
  var m = { title: 'Session accounting - ' + ACCT.course, sub: rows.length + ' students  |  ' + D.stamp(), cols: ['No', 'Matric', 'Name', 'Outcome', 'Verified by', 'Location evidence'], w: [0.5, 2, 2.6, 2.2, 1.1, 1.5],
    rows: rows.map(function (r, i) { return [i + 1, r.matric || '', r.name || '', OUT(r), via(r), geo(r)]; }) };
  var csv = function () {
    var cell = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var lines = ['No,Matric,Name,Outcome,Verified by,Location evidence,Distance (m),Time,Reason'].concat(rows.map(function (r, i) {
      return [i + 1, r.matric, r.name, OUT(r), via(r), geo(r), r.distance_m == null ? '' : r.distance_m, r.at || '', r.reason || ''].map(cell).join(',');
    }));
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' })); a.download = D.slug(ACCT.course) + '-accounting-' + D.day() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  };
  D.choose(m, csv, D.slug(ACCT.course) + '-accounting');
};
W.luCancel = function () {
  var sid = W._rosterSid, c = client(); if (!sid || !c) return;
  var why = prompt('Why is this class cancelled? (kept in the audit record)'); if (why === null) return;
  Promise.resolve(c.rpc('cancel_session', { p_id: sid, p_reason: why })).then(function (r) { if (r.error) return toast(r.error.message, 'error'); toast('Class cancelled. It will not count toward exam eligibility.'); });
};
W.luTest = function () {
  var sid = W._rosterSid, c = client(); if (!sid || !c) return;
  if (!confirm('Mark this as a test class? It will not count toward exam eligibility.')) return;
  Promise.resolve(c.rpc('set_session_test', { p_id: sid, p_on: true })).then(function (r) { if (r.error) return toast(r.error.message, 'error'); toast('Marked as a test class.'); });
};


/* =====================================================================================
   3b. "YOUR CLASSES": every class the lecturer ran, at the top of the Roster tab
   ===================================================================================== */
var CLS = null, CLS_SHOW = 6, DEL_ON = null, DEL_AT = 0;
var EFFECT = 'This class counts toward exam eligibility. Cancelling it or deleting it removes it from every student\u2019s total, so their percentages change. Exam lists you already saved do not change.';
function classDate(iso) { try { var d = new Date(iso); return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ' \u00b7 ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
function delAllowed(cb) {
  if (DEL_ON !== null && Date.now() - DEL_AT < 30000) return cb(DEL_ON);
  var c = client(); if (!c) return cb(false);
  Promise.resolve(c.rpc('lecturer_delete_on')).then(function (r) { DEL_ON = !!(r && !r.error && r.data === true); DEL_AT = Date.now(); cb(DEL_ON); }, function () { cb(false); });
}
function classesHtml() {
  if (!CLS) return '<div class="lu-h">Your classes</div><div class="lu-s">Loading...</div>';
  var pick = W._rosterPick, list = CLS.rows, shown = list.slice(0, CLS_SHOW);
  var h = '<div class="lu-h">Your classes</div><p class="lu-s" style="margin:4px 0 6px">Every class you have run. Tap one to see who was present. Cancelled and test classes do not count toward exam eligibility.</p>';
  if (pick) h += '<button class="lu-btn" style="margin:6px 0" onclick="luBackToLatest()">Back to the latest class</button>';
  if (!list.length) return h + '<div class="lu-s" style="margin-top:8px">No classes yet. Start a class on the Attendance tab and it will appear here.</div>';
  h += shown.map(function (c) {
    var viewing = pick === c.id, tags = (c.cancelled_at ? '<span class="lu-pill lu-warn">Cancelled</span> ' : '') + (c.is_test ? '<span class="lu-pill lu-idle">Test</span> ' : '') + (viewing ? '<span class="lu-pill lu-live">Viewing</span>' : '') + (W.luMergeTag ? W.luMergeTag(c) : '');
    return '<div class="lu-row" style="align-items:flex-start;flex-wrap:wrap"><div style="min-width:0;flex:1"><b>' + E(c.course || 'Class') + (c.class_level ? ' \u00b7 ' + E(String(c.class_level).replace(/\D/g, '')) + ' level' : '') + '</b>' +
      '<div class="lu-s">' + E(classDate(c.created_at)) + (c.topic && c.topic !== 'Class Session' ? ' \u00b7 ' + E(c.topic) : '') + '</div>' + (tags ? '<div style="margin-top:4px">' + tags + '</div>' : '') + '</div>' +
      '<div style="text-align:right"><b>' + (c.present == null ? '' : c.present) + '</b><div class="lu-s">' + (c.present == null ? '' : 'present') + '</div></div>' +
      '<div style="display:flex;gap:6px;width:100%;margin-top:6px"><button class="lu-btn" style="min-height:38px" onclick="luOpenClass(\'' + E(c.id) + '\')">Open</button>' +
      (c.cancelled_at ? '<button class="lu-btn" style="min-height:38px" onclick="luRestoreClass(\'' + E(c.id) + '\')">Restore</button>' : '<button class="lu-btn" style="min-height:38px" onclick="luCancelClass(\'' + E(c.id) + '\')">Cancel</button>') +
      (W.luMergeBtns ? W.luMergeBtns(c) : '') + (DEL_ON ? '<button class="lu-btn d" style="min-height:38px" onclick="luDeleteClass(\'' + E(c.id) + '\')">Delete</button>' : '') + '</div></div>';
  }).join('');
  if (list.length > CLS_SHOW) h += '<button class="lu-btn" style="margin-top:8px" onclick="luShowAll()">Show all ' + list.length + ' classes</button>';
  return h;
}
function loadClasses(done) {
  var c = client(); if (!c) return;
  Promise.resolve(c.rpc('my_classes', { p_limit: 100 })).then(function (r) {
    if (r && !r.error && Array.isArray(r.data)) { CLS = { rows: r.data }; return done && done(); }
    // sql/29 not installed yet: read the table directly (no present counts)
    return Promise.resolve(c.from('sessions').select('id,course,topic,class_level,created_at,cancelled_at,is_test').eq('lecturer_id', uid).order('created_at', { ascending: false }).limit(100)).then(function (q) {
      var rows = (q && q.data) || []; if (q && q.error && /cancelled_at|is_test/.test(q.error.message || '')) { /* older table: nothing more to try */ }
      CLS = { rows: rows.map(function (x) { x.present = null; return x; }) }; done && done();
    });
  }, function () { CLS = { rows: [] }; done && done(); });
}
function paintClasses() { var box = document.getElementById('lu-classes'); if (box) box.innerHTML = classesHtml(); }
function mountClasses() {
  if (!isLec() || curView() !== 'roster') return;
  var m = main(); if (!m || !m.firstElementChild) return;
  var box = document.getElementById('lu-classes');
  if (!box) { box = document.createElement('div'); box.id = 'lu-classes'; box.className = 'lu-card'; m.firstElementChild.insertBefore(box, m.firstElementChild.firstChild); }
  box.innerHTML = classesHtml();
  delAllowed(function () { paintClasses(); });
  loadClasses(paintClasses);
}
function refreshAfter() { CLS = null; paintClasses(); loadClasses(paintClasses); ACCT = null; mountAcct(); }
W.__asClassRows = function () { return (CLS && CLS.rows) || []; };
W.luShowAll = function () { CLS_SHOW = 1000; paintClasses(); };
W.luOpenClass = function (id) {
  W._rosterPick = id; W._rosterSid = id; ACCT = null; paintClasses();
  try { if (typeof W.loadRoster === 'function') W.loadRoster(); } catch (e) {}
  setTimeout(mountAcct, 600); var t = document.getElementById('roster-body'); if (t && t.scrollIntoView) setTimeout(function () { t.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 700);
};
W.luBackToLatest = function () { W._rosterPick = null; W._rosterSid = null; ACCT = null; paintClasses(); try { W.loadRoster(); } catch (e) {} setTimeout(mountAcct, 600); };
W.luCancelClass = function (id) {
  var c = client(); if (!c) return;
  if (!confirm(EFFECT + '\n\nCancelling keeps the record and can be undone. Continue?')) return;
  var why = prompt('Why is this class cancelled? (kept in the audit record)'); if (why === null) return;
  Promise.resolve(c.rpc('cancel_session', { p_id: id, p_reason: why })).then(function (r) { if (r.error) return toast(r.error.message, 'error'); toast('Class cancelled. It no longer counts toward exam eligibility.'); refreshAfter(); });
};
W.luRestoreClass = function (id) {
  var c = client(); if (!c) return;
  if (!confirm('Restore this class? It will count toward exam eligibility again.')) return;
  Promise.resolve(c.rpc('restore_session', { p_id: id })).then(function (r) { if (r.error) return toast(/function/i.test(r.error.message) ? 'Restoring needs the latest database update (sql/29).' : r.error.message, 'error'); toast('Class restored.'); refreshAfter(); });
};
W.luDeleteClass = function (id) {
  var c = client(); if (!c) return;
  if (!confirm(EFFECT + '\n\nDeleting also destroys every attendance mark in it and cannot be undone. Cancel the class instead if you only want it not to count. Delete anyway?')) return;
  Promise.resolve(c.rpc('delete_my_session', { p_id: id })).then(function (r) {
    if (r.error) return toast(r.error.message, 'error');
    toast('Class deleted.'); if (W._rosterPick === id) { W._rosterPick = null; W._rosterSid = null; try { W.loadRoster(); } catch (e) {} } refreshAfter();
  });
};

/* ---------- wire into navigation ---------- */
var goB = W.go;
W.go = function (v) {
  var r = goB.apply(this, arguments);
  if (isLec()) {
    if (v === 'home') [250, 900].forEach(function (ms) { setTimeout(mountPanel, ms); });
    if (v === 'roster') { [700, 1600].forEach(function (ms) { setTimeout(mountAcct, ms); }); [400, 1400].forEach(function (ms) { setTimeout(mountClasses, ms); }); }
  }
  return r;
};
W.__asLecUITest = { slots: slots, conflicts: conflicts, nextClass: nextClass, timetableHtml: timetableHtml, panelHtml: panelHtml, acctHtml: acctHtml };
})();
