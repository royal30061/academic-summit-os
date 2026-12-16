/* Academic Summit - level-help.js v1: "Your profile says 100 level" no longer ends in a red toast.
   The student gets a short sheet: pick the right level, save it (set_my_level), mark again. Also keeps the server copy of the level in sync
   when a student edits their profile (the profile table itself refuses direct edits from the app, so the old edit never reached the server). */
(function () {
'use strict';
var W = window;
if (W.__asLevelHelp) return; W.__asLevelHelp = '1';
function E(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function student() { try { return !!U && U.role !== 'lecturer'; } catch (e) { return false; } }
function close() { var o = document.getElementById('as-lvl'); if (o && o.parentNode) o.parentNode.removeChild(o); }
function setLevel(lv) {
  return Promise.resolve(sb.rpc('set_my_level', { p_level: String(lv) })).then(function (r) {
    if (r && !r.error) return { ok: true };
    var m = String((r && r.error && r.error.message) || '');
    if (/could not find the function|schema cache|best candidate/i.test(m)) {           // new SQL not installed yet: try the old direct edit
      return Promise.resolve(sb.from('profiles').update({ level: String(lv) }).eq('id', uid)).then(function (x) { return x && x.error ? { ok: false, msg: 'Your level could not be saved. Ask your lecturer to add you.' } : { ok: true }; });
    }
    return { ok: false, msg: m || 'Your level could not be saved.' };
  }, function () { return { ok: false, msg: 'No connection. Try again when you are online.' }; });
}
W.levelSync = function () {
  try { if (student() && U.profile && U.profile.level) setLevel(U.profile.level).then(function () {}); } catch (e) {}
};
W.levelHelp = function (msg) {
  msg = String(msg || '');
  if (!/your profile says|level is not set/i.test(msg) || !student()) return false;
  var notSet = /level is not set/i.test(msg), cur = String((U.profile && U.profile.level) || ''), pick = cur;
  close();
  var o = document.createElement('div'); o.id = 'as-lvl';
  o.style.cssText = 'position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center';
  o.innerHTML = '<div class="card p-5 space-y-3" style="width:100%;max-width:520px;border-radius:24px 24px 0 0;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 20px)">' +
    '<div class="font-extrabold text-lg">' + (notSet ? 'Set your level' : 'Your level does not match this class') + '</div>' +
    '<div class="text-sm" style="color:var(--mut)">' + E(msg) + '</div>' +
    '<div class="text-sm font-bold">What is your level?</div>' +
    '<div id="as-lvl-pills" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' +
    [100, 200, 300, 400, 500, 600].map(function (l) { return '<button type="button" class="btn2" data-l="' + l + '">' + l + '</button>'; }).join('') + '</div>' +
    '<button type="button" id="as-lvl-save" class="btn w-full">Save my level, then mark again</button>' +
    '<div class="text-xs" style="color:var(--mut)">If your profile is already right, you are not in this class list. Ask your lecturer to add you.</div>' +
    '<button type="button" id="as-lvl-x" class="btn2 w-full">Close</button></div>';
  document.body.appendChild(o);
  function paint() { [].forEach.call(o.querySelectorAll('#as-lvl-pills button'), function (b) { var on = b.getAttribute('data-l') === pick; b.style.outline = on ? '3px solid #10b981' : 'none'; b.style.fontWeight = on ? '900' : '600'; }); }
  paint();
  o.querySelector('#as-lvl-pills').addEventListener('click', function (e) { var l = e.target && e.target.getAttribute && e.target.getAttribute('data-l'); if (l) { pick = l; paint(); } });
  o.querySelector('#as-lvl-x').onclick = close;
  o.addEventListener('click', function (e) { if (e.target === o) close(); });
  o.querySelector('#as-lvl-save').onclick = function () {
    if (!pick) return toast('Pick your level first', 'error');
    var b = this; b.disabled = true; b.textContent = 'Saving...';
    setLevel(pick).then(function (r) {
      if (!r.ok) { b.disabled = false; b.textContent = 'Save my level, then mark again'; return toast(r.msg, 'error'); }
      try { U.profile = U.profile || {}; U.profile.level = pick; save(); } catch (e) {}
      close(); toast('Level saved: ' + pick + '. Now mark again.');
    });
  };
  return true;
};
})();
