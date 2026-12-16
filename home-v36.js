/* Academic Summit - home-v36.js v1: the student Home starts with attendance.
   1) one big "Mark attendance" button (opens a one-box sheet: type the 5-digit code, tap Mark; works with no connection too)
   2) "My attendance": each course, how many classes attended, and a clear warning when a course is below the exam requirement
   Then the rest of Home (CGPA and the other cards) as before. The old small Attendance card on Home is hidden so nothing is shown twice.
   The report is fetched at most every 5 minutes (or after a new mark) and cached, so Home stays light on the server. Undo = drop the script tag. */
(function () {
'use strict';
var W = window;
if (W.__asHome36) return; W.__asHome36 = '1';
function E(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function student() { try { return !!U && U.role !== 'lecturer'; } catch (e) { return false; } }
function onHome() { try { return view === 'home'; } catch (e) { return false; } }
function mine() {
  var out = [], ss = (U && U.semesters) || [], s = ss[ss.length - 1];
  if (s && s.courses) s.courses.forEach(function (c) { if (c && c.code) out.push(String(c.code)); });
  return out;
}
var KEY = function () { return 'as_attrep_' + (typeof uid !== 'undefined' ? uid : ''); };
var mem = { at: 0, n: -1, rep: null, busy: false };

function rowsHtml(rep) {
  var comp = W.__asAtt && W.__asAtt.compute, rows = comp ? comp(rep, mine()) : [], pass = +rep.pct || 70;
  if (!rows.length) return '<div>No classes recorded for your courses yet. Mark your first class to start your record.</div>';
  var low = rows.filter(function (p) { return !p.ok; });
  var h = low.length
    ? '<div class="text-xs font-bold" style="color:#dc2626">' + low.length + (low.length > 1 ? ' courses are' : ' course is') + ' below ' + pass + '%. You need ' + pass + '% in a course to sit its exam.</div>'
    : '<div class="text-xs font-bold" style="color:#16a34a">All your courses are above ' + pass + '%. Keep it up.</div>';
  h += rows.slice(0, 4).map(function (p) {
    var col = p.ok ? '#16a34a' : (p.pct >= pass - 10 ? '#d97706' : '#dc2626');
    var msg = p.ok ? 'On track' : (p.need ? 'Attend the next ' + p.need + ' class' + (p.need > 1 ? 'es' : '') : 'Below ' + pass + '%');
    return '<div style="padding-top:8px"><div class="flex justify-between items-baseline"><b class="text-sm" style="color:var(--tx,inherit)">' + E(p.c) + '</b><b class="text-sm" style="color:' + col + '">' + p.pct + '%</b></div>' +
      '<div style="height:7px;border-radius:6px;background:var(--sub);overflow:hidden;margin:4px 0"><div style="width:' + Math.min(100, p.pct) + '%;height:100%;background:' + col + '"></div></div>' +
      '<div class="flex justify-between" style="font-size:11px"><span>' + p.att + ' of ' + p.held + ' classes</span><span style="color:' + col + ';font-weight:700">' + E(msg) + '</span></div></div>';
  }).join('');
  if (rows.length > 4) h += '<div style="font-size:11px;padding-top:6px">+ ' + (rows.length - 4) + ' more in Attendance</div>';
  return h;
}
function paintRows(rep, note) {
  var box = document.getElementById('as-h36-rows'); if (!box) return;
  try { box.innerHTML = rowsHtml(rep) + (note ? '<div style="font-size:11px;padding-top:6px">' + note + '</div>' : ''); } catch (e) { box.textContent = 'Open Attendance to see your record.'; }
}
function load() {
  var n = 0; try { n = (U.attendance || []).length; } catch (e) {}
  var fresh = mem.rep && Date.now() - mem.at < 300000 && mem.n === n;
  if (fresh) return paintRows(mem.rep);
  var cached = null; try { cached = JSON.parse(localStorage.getItem(KEY())); } catch (e) {}
  if (cached && cached.marks) paintRows(cached, '');                       // show the saved record at once
  if (mem.busy) return; mem.busy = true;
  Promise.resolve(sb.rpc('my_attendance_report', { p_courses: mine() })).then(function (r) {
    mem.busy = false;
    if (r && !r.error && r.data && Array.isArray(r.data.marks)) {
      mem.rep = r.data; mem.at = Date.now(); mem.n = n;
      try { localStorage.setItem(KEY(), JSON.stringify(r.data)); } catch (e) {}
      paintRows(r.data);
    } else if (cached && cached.marks) paintRows(cached, 'Offline - showing your last saved record.');
    else { var b = document.getElementById('as-h36-rows'); if (b) b.textContent = 'Your attendance will show here when you are online.'; }
  }, function () { mem.busy = false; if (cached && cached.marks) paintRows(cached, 'Offline - showing your last saved record.'); });
}
function build() {
  var d = document.createElement('div'); d.id = 'as-h36'; d.className = 'space-y-3';
  d.innerHTML = '<button type="button" onclick="h36Mark()" style="width:100%;padding:20px 16px;border-radius:22px;border:0;color:#fff;font-weight:900;font-size:20px;letter-spacing:.2px;background:linear-gradient(135deg,#059669,#06b6d4);box-shadow:0 10px 26px rgba(16,185,129,.35)">Mark attendance</button>' +
    '<div class="card p-4 space-y-1"><div class="flex justify-between items-baseline"><b>My attendance</b><button type="button" class="text-xs font-bold" style="color:#10b981;background:none;border:0" onclick="go(\'att\')">See all</button></div>' +
    '<div id="as-h36-rows" class="text-xs" style="color:var(--mut)">Loading...</div></div>';
  return d;
}
function ensure() {
  if (!student() || !onHome()) return;
  var main = document.getElementById('main'); if (!main) return;
  if (!document.getElementById('as-h36')) {
    var host = main.firstElementChild, greet = host && host.firstElementChild, el = build();
    if (host && greet) greet.insertAdjacentElement('afterend', el); else main.insertBefore(el, main.firstChild);
    load();
  }
  [].forEach.call(main.querySelectorAll('.card'), function (c) {                    // the old small Attendance card on Home
    if (c.closest && c.closest('#as-h36')) return;
    var first = ((c.innerText || '').trim().split('\n')[0] || '').trim();
    if (first === 'Attendance' && c.style.display !== 'none') c.style.display = 'none';
  });
}
var T = null; function soon() { clearTimeout(T); T = setTimeout(ensure, 120); }
try { new MutationObserver(soon).observe(document.getElementById('main') || document.body, { childList: true, subtree: true }); } catch (e) {}
setInterval(ensure, 1500);

W.h36Mark = function () {
  var old = document.getElementById('as-h36-sheet'); if (old) old.parentNode.removeChild(old);
  var o = document.createElement('div'); o.id = 'as-h36-sheet';
  o.style.cssText = 'position:fixed;inset:0;z-index:110;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center';
  o.innerHTML = '<div class="card p-5 space-y-3" style="width:100%;max-width:520px;border-radius:24px 24px 0 0;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 20px)">' +
    '<div class="font-extrabold text-lg">Enter the 5-digit code</div>' +
    '<input id="h36-code" class="inp font-mono" inputmode="numeric" maxlength="5" autocomplete="one-time-code" placeholder="_ _ _ _ _" style="font-size:34px;text-align:center;letter-spacing:10px;font-weight:900">' +
    '<button type="button" id="h36-go" class="btn w-full" style="padding:16px;font-size:18px">Mark</button>' +
    '<div class="text-xs" style="color:var(--mut)">No network in the hall? Type the code anyway. It is saved on your phone and sent as soon as you are online.</div>' +
    '<div class="flex gap-2"><button type="button" class="btn2" style="flex:1" id="h36-alt">QR or Nearby</button><button type="button" class="btn2" style="flex:1" id="h36-x">Close</button></div></div>';
  document.body.appendChild(o);
  function close() { if (o.parentNode) o.parentNode.removeChild(o); }
  var inp = o.querySelector('#h36-code'), go = o.querySelector('#h36-go');
  inp.value = ''; setTimeout(function () { try { inp.focus(); } catch (e) {} }, 150);
  inp.addEventListener('input', function () { inp.value = inp.value.replace(/\D/g, '').slice(0, 5); });
  function submit() {
    var pin = inp.value.trim();
    if (!/^\d{5}$/.test(pin)) return toast('Enter the 5-digit code', 'error');
    go.disabled = true; go.textContent = 'Marking...';
    Promise.resolve(markAttendance(pin, '', 'home')).then(function (ok) {
      var queued = false; try { queued = !!(W.__asOffline && W.__asOffline.pending().some(function (q) { return q.args && q.args.p_code === pin; })); } catch (e) {}
      if (ok || queued) { mem.at = 0; close(); setTimeout(function () { load(); }, 400); }
      else { go.disabled = false; go.textContent = 'Mark'; try { inp.select(); } catch (e) {} }
    }, function () { go.disabled = false; go.textContent = 'Mark'; });
  }
  go.onclick = submit;
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  o.querySelector('#h36-x').onclick = close;
  o.querySelector('#h36-alt').onclick = function () { close(); W.go('att'); };
  o.addEventListener('click', function (e) { if (e.target === o) close(); });
};
})();
