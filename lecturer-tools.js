/* Academic Summit - lecturer-tools.js v1 (needs sql/30 and sql/31)
   1. Home: "Class reps" card, a switch per course: let the class rep issue codes and run Bluetooth from their own phone.
   2. Roster > Your classes: Merge (classes run in the same time frame) and Add names (after the class).
   Without the SQL the cards say so and nothing else changes. Undo = drop the script tag. */
(function () {
'use strict';
if (window.__asLecTools) return; window.__asLecTools = '1';
var W = window, WINDOW_H = 3;
function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function isLec() { try { return !!(U && U.role === 'lecturer'); } catch (e) { return false; } }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function client() { try { if (typeof sb !== 'undefined' && sb && sb.rpc) return sb; } catch (e) {} return null; }
function curView() { try { return view; } catch (e) { return ''; } }
function key(c) { return String(c || '').replace(/\s/g, '').toUpperCase(); }
function msg(r) { var m = (r && r.error && r.error.message) || ''; return /function .* does not exist|could not find the function|schema cache/i.test(m) ? 'Needs the latest database update (sql/30 and sql/31).' : m; }

/* ---------------- 1. class rep switch ---------------- */
var DEL = null, REPS = null, lastHtml = '';
function liveSid() { try { var s = typeof liveGet === 'function' ? liveGet() : null; return s && s.id ? s.id : null; } catch (e) { return null; } }
function loadDel(cb) {
  var c = client(); if (!c) return;
  Promise.all([Promise.resolve(c.rpc('lecturer_reps')), Promise.resolve(c.rpc('lecturer_rep_delegations'))]).then(function (a) {
    var reps = a[0] && !a[0].error && a[0].data || [], dl = a[1];
    if (dl && dl.error) { DEL = { missing: true }; REPS = reps; return cb && cb(); }
    var map = {}; ((dl && dl.data) || []).forEach(function (x) { map[x.course_key] = !!x.allow_codes; });
    DEL = { map: map }; REPS = reps; cb && cb();
  }, function () {});
}
function delegHtml() {
  var h = '<div class="font-extrabold">Let your class rep run check-in</div>';
  if (!DEL) return h + '<p class="text-xs text-slate-500">Loading...</p>';
  if (DEL.missing) return h + '<p class="text-xs text-slate-500">Needs the latest database update (sql/30).</p>';
  var courses = {}; (REPS || []).forEach(function (r) { if (r.r_course) courses[key(r.r_course)] = r.r_course; });
  var keys = Object.keys(courses);
  if (!keys.length) return h + '<p class="text-xs text-slate-500">Appoint a class rep below first. Then you can let them issue codes and run Bluetooth from their own phone.</p>';
  h += '<p class="text-[11px] text-slate-500">When ON, the rep can issue a new code at once and start Nearby check-in from THEIR phone, so the range follows the rep. The class stays yours: records, exports and the level rules do not change. Only one phone broadcasts at a time.</p>';
  h += keys.map(function (k) {
    var on = !!DEL.map[k];
    return '<div class="flex justify-between items-center text-xs p-3 rounded-xl" style="background:var(--sub)"><span><b>' + E(courses[k]) + '</b><br><span class="text-slate-500">' + (on ? 'Rep may issue codes and run Bluetooth' : 'Rep must ask you for each re-issue') + '</span></span>' +
      '<button class="' + (on ? 'btn' : 'btn2') + '" style="min-width:84px" onclick="ltDeleg(\'' + E(k) + '\',' + (on ? 'false' : 'true') + ')">' + (on ? 'ON' : 'OFF') + '</button></div>';
  }).join('');
  if (liveSid()) h += '<button class="btn2 w-full" onclick="ltTakeOver()">Move Bluetooth back to my phone</button>';
  return h;
}
W.ltDeleg = function (k, on) {
  var c = client(); if (!c) return;
  if (on && !confirm('Let the class rep for ' + k + ' issue codes and run Bluetooth check-in from their phone? Students near the rep will be counted as within range. You can switch this off at any time.')) return;
  Promise.resolve(c.rpc('lecturer_set_rep_delegation', { p_course: k, p_on: on })).then(function (r) {
    if (r && r.error) return toast(msg(r), 'error');
    toast(on ? 'Class rep can now run check-in for ' + k : 'Class rep access switched off for ' + k); loadDel(paintDeleg);
  });
};
W.ltTakeOver = function () {
  var c = client(), sid = liveSid(); if (!c || !sid) return;
  Promise.resolve(c.rpc('ble_take_over', { p_session: sid })).then(function (r) {
    if (r && r.error) return toast(msg(r), 'error');
    toast('Bluetooth is free again. Start Nearby check-in on your phone.');
  });
};
function paintDeleg() {
  var host = document.getElementById('lec-extras'); if (!host || curView() !== 'home' || !isLec()) return;
  var box = document.getElementById('lt-deleg');
  if (!box) { box = document.createElement('div'); box.id = 'lt-deleg'; box.className = 'card p-6 space-y-3'; host.insertBefore(box, host.firstChild); lastHtml = ''; }
  var html = delegHtml(); if (html !== lastHtml) { box.innerHTML = html; lastHtml = html; }
}
var tick = 0;
setInterval(function () {
  if (!isLec() || curView() !== 'home' || !document.getElementById('lec-extras')) return;
  if (!DEL || (++tick % 8 === 0)) loadDel(paintDeleg); else paintDeleg();
}, 1500);

/* ---------------- 2. merge + add names on "Your classes" ---------------- */
function rows() { try { return (W.__asClassRows && W.__asClassRows()) || []; } catch (e) { return []; } }
W.luMergeTag = function (c) {
  var t = '';
  if (c.merged_into) t += '<span class="lu-pill lu-idle">Merged into another class</span> ';
  if (c.merged_count) t += '<span class="lu-pill lu-live">Merged \u00b7 ' + (c.merged_count + 1) + ' sessions</span> ';
  if (c.late_added) t += '<span class="lu-pill lu-idle">' + c.late_added + ' added later</span> ';
  return t;
};
W.luMergeBtns = function (c) {
  if (c.cancelled_at) return '';
  var b = '';
  if (c.merged_into) b += '<button class="lu-btn" style="min-height:38px" onclick="ltUnmerge(\'' + E(c.id) + '\')">Unmerge</button>';
  else if (!c.is_test) b += '<button class="lu-btn" style="min-height:38px" onclick="ltMerge(\'' + E(c.id) + '\')">Merge</button>';
  if (!c.merged_into) b += '<button class="lu-btn" style="min-height:38px" onclick="ltAdd(\'' + E(c.id) + '\')">Add names</button>';
  return b;
};
function overlay(inner) {
  var o = document.getElementById('lt-ov'); if (o) o.remove();
  o = document.createElement('div'); o.id = 'lt-ov';
  o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;padding:12px';
  o.innerHTML = '<div style="width:100%;max-width:480px;max-height:85vh;overflow:auto;background:var(--card,var(--bg,#fff));color:var(--fg,inherit);border-radius:20px;padding:18px;box-shadow:0 10px 40px rgba(0,0,0,.4)">' + inner + '</div>';
  o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
  document.body.appendChild(o); return o;
}
W.ltClose = function () { var o = document.getElementById('lt-ov'); if (o) o.remove(); };
function when(iso) { try { var d = new Date(iso); return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ' \u00b7 ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
function reload() { ltClose(); try { W.go('roster'); } catch (e) {} }

W.ltMerge = function (id) {
  var all = rows(), me = all.filter(function (x) { return x.id === id; })[0]; if (!me) return toast('Open the class list again.', 'error');
  var lv = String(me.class_level || '').replace(/\D/g, '');
  var cand = all.filter(function (x) {
    return x.id !== id && !x.cancelled_at && !x.is_test && !x.merged_into && !x.merged_count && key(x.course) === key(me.course) &&
      String(x.class_level || '').replace(/\D/g, '') === lv && Math.abs(new Date(x.created_at) - new Date(me.created_at)) <= WINDOW_H * 3600 * 1000;
  });
  if (!cand.length) return toast('No other ' + (me.course || '') + ' class started within ' + WINDOW_H + ' hours of this one.', 'error');
  var h = '<div class="lu-h">Merge classes</div><p class="lu-s" style="margin:6px 0">Tick the classes that were really the same lecture (for example you started again after the code expired). They are merged INTO this one: ' + E(me.course) + ' \u00b7 ' + E(when(me.created_at)) + '.</p>' +
    cand.map(function (x) { return '<label class="lu-row" style="gap:10px"><span><b>' + E(when(x.created_at)) + '</b><br><span class="lu-s">' + (x.present == null ? '' : x.present + ' present') + '</span></span><input type="checkbox" class="lt-mc" value="' + E(x.id) + '" style="width:22px;height:22px"></label>'; }).join('') +
    '<p class="lu-s" style="margin:8px 0">Nothing is deleted. The merged group counts as ONE class toward exam eligibility, and a student present in any of them counts once. You can unmerge later.</p>' +
    '<div style="display:flex;gap:8px"><button class="lu-btn" onclick="ltMergeGo(\'' + E(id) + '\')">Merge</button><button class="lu-btn" onclick="ltClose()">Cancel</button></div>';
  overlay(h);
};
W.ltMergeGo = function (id) {
  var ids = Array.prototype.map.call(document.querySelectorAll('#lt-ov .lt-mc:checked'), function (i) { return i.value; });
  if (!ids.length) return toast('Tick at least one class.', 'error');
  var c = client(); if (!c) return;
  Promise.resolve(c.rpc('merge_sessions', { p_primary: id, p_ids: ids })).then(function (r) {
    if (r && r.error) return toast(msg(r), 'error');
    toast(ids.length + ' class' + (ids.length === 1 ? '' : 'es') + ' merged. Exam percentages now count them as one class.'); reload();
  });
};
W.ltUnmerge = function (id) {
  if (!confirm('Unmerge this class? It goes back to counting as its own class, so exam percentages change.')) return;
  var c = client(); if (!c) return;
  Promise.resolve(c.rpc('unmerge_session', { p_child: id })).then(function (r) {
    if (r && r.error) return toast(msg(r), 'error'); toast('Unmerged.'); reload();
  });
};
W.ltAdd = function (id) {
  var h = '<div class="lu-h">Add names to this class</div><p class="lu-s" style="margin:6px 0">For students who were in the class but could not mark. Paste matric numbers, one per line or separated by commas. Each is saved as a manual mark with your reason, today\u2019s time and your name, and counts toward exam eligibility.</p>' +
    '<textarea id="lt-m" class="inp font-mono uppercase" rows="5" placeholder="Matric numbers" style="width:100%"></textarea>' +
    '<input id="lt-n" class="inp" placeholder="Reason (required), e.g. arrived late" style="width:100%;margin-top:8px">' +
    '<div id="lt-res" class="lu-s" style="margin:8px 0"></div>' +
    '<div style="display:flex;gap:8px"><button class="lu-btn" onclick="ltAddGo(\'' + E(id) + '\')">Add</button><button class="lu-btn" onclick="ltClose()">Close</button></div>';
  overlay(h);
};
W.ltAddGo = function (id) {
  var list = String((document.getElementById('lt-m') || {}).value || '').split(/[\s,;]+/).filter(Boolean), note = String((document.getElementById('lt-n') || {}).value || '').trim();
  if (!list.length) return toast('Enter at least one matric number.', 'error');
  if (note.length < 3) return toast('Give a short reason.', 'error');
  var c = client(); if (!c) return;
  Promise.resolve(c.rpc('lecturer_add_late', { p_session: id, p_matrics: list, p_note: note })).then(function (r) {
    if (r && r.error) return toast(msg(r), 'error');
    var d = r.data || {}, res = document.getElementById('lt-res'), miss = d.not_found || [];
    if (res) res.innerHTML = '<b>' + (d.added || 0) + ' added</b>' + (d.already ? ', ' + d.already + ' already present' : '') + (miss.length ? '<br>No student found for: ' + E(miss.join(', ')) : '');
    toast((d.added || 0) + ' name' + (d.added === 1 ? '' : 's') + ' added.');
    if (d.added) { var t = document.getElementById('lt-m'); if (t) t.value = miss.join('\n'); try { W.go('roster'); } catch (e) {} }
  });
};
})();
