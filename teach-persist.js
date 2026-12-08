/* Academic Summit - teach-persist.js: teaching profile survives web <-> native. */
(function () {
  'use strict';
  var W = window;
  if (W.__teachPersist) return; W.__teachPersist = 1;

  function mirror() {
    try { localStorage.setItem('as_teach_' + uid, JSON.stringify({ lec: U.lec || null, seen: !!U.lec2Seen, profile: U.profile || null })); } catch (e) {}
  }
  function push() {
    try { if (uid && U) sb.from('user_data').upsert({ id: uid, data: U, updated_at: new Date().toISOString() }).then(function () {}, function () {}); } catch (e) {}
  }
  function hasSetup() {
    if (U.lec && U.lec.setupDone) return true;
    if (U.lec2Seen) return true;
    if (U.lec && U.lec.courses && U.lec.courses.length) { U.lec.setupDone = true; mirror(); push(); return true; }
    return false;
  }
  async function hydrate() {
    try {
      var m = JSON.parse(localStorage.getItem('as_teach_' + uid) || 'null');
      if (m) {
        if (m.lec) U.lec = Object.assign(U.lec || {}, m.lec);
        if (m.seen) U.lec2Seen = true;
        if (m.profile) U.profile = Object.assign(U.profile || {}, m.profile);
        save();
      }
    } catch (e) {}
    try {
      var r = await sb.from('user_data').select('data').eq('id', uid).maybeSingle();
      var d = r && r.data && r.data.data;
      if (d) {
        if (d.lec) U.lec = Object.assign(U.lec || {}, d.lec);
        if (d.lec2Seen) U.lec2Seen = true;
        if (d.profile) U.profile = Object.assign(U.profile || {}, d.profile);
        save(); mirror();
      }
    } catch (e) {}
  }

  ['ls2Save', 'ls2Skip'].forEach(function (k) {
    var b = W[k]; if (typeof b !== 'function') return;
    W[k] = function () { var r = b.apply(this, arguments); try { mirror(); push(); } catch (e) {} return r; };
  });

  var baseHome = W.onHomeShown;
  W.onHomeShown = function () {
    var sh = $('sheet'), held = false;
    if (U && U.role === 'lecturer' && !((U.lec && U.lec.setupDone) || U.lec2Seen)) {
      if (sh && !sh.innerHTML.trim()) { sh.innerHTML = '<div id="teach-hold" style="display:none"></div>'; held = true; }
    }
    baseHome.apply(this, arguments);
    if (!U || U.role !== 'lecturer') { if (held) sh.innerHTML = ''; return; }
    if ((U.lec && U.lec.setupDone) || U.lec2Seen) { if (held) sh.innerHTML = ''; return; }
    hydrate().then(function () {
      if (held) { var h = $('teach-hold'); if (h) h.remove(); }
      if (hasSetup()) return;
      var s2 = $('sheet'); if (s2 && !s2.innerHTML.trim()) W.ls2Open();
    });
  };
})();
