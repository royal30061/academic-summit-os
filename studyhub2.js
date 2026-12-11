/* Academic Summit - studyhub2.js v8 (unified Study Hub). v8: Hub Home = one "do this now" action + this-week snapshot + courses ranked by what needs attention and why (the four equal tiles are gone);
   course page = status strip + one next-step button + tabs Learn / Notes / Plan / Progress; Learn opens the learnflow cycle and returns to the course; the in-hub quick review now has its screen;
   the PDF button uses the Notes tab picker instead of the old Materials screen. Timetable, timed session and course editing stay one tap away under More. Earlier: v6: Practice gateway launches distinct learnflow modes (recall/quiz/plan/resume), shows due revisions.
   v4.1  (unified Study Hub)
   v4.1: "Add or edit courses" opens the classic Courses tab directly (it used to try the Academics screen, which crashed for some accounts).
   v4: the hub now does the work itself. Each course has four working panels - Notes (paste/save), Practice (review due questions or
   make new ones from the notes, with the same spaced-review data the classic screens use), Plan (topics) and Progress.
   PDF upload and timed sessions still use the classic screens.
   v3: every hand-off (materials, practice, plan, add/edit courses) now uses the live go(), checks that the target screen really
   opened, and otherwise falls back to the classic course screen and says why, instead of doing nothing. Courses titled
   "(manual)" show their code only.
   v2: fixes the hub being painted over. studyhub.js listens for taps on the bottom Study button and, 90 ms later, repaints its
   own classic screen over #main. The hub now switches that off while it is showing (and re-paints itself if anything still
   covers it), turns it back on only for the classic screens it hands off to, and retargets the Profile "Open the Study engine"
   button to the hub so the old engine no longer sits behind the profile.
   One home for everything that used to be split between the Study workspace and the Academics engine:
   Study tab -> hub -> (Materials | Practice | Study plan | My progress) -> the SAME course list -> a course page.
   It is a thin layer: it reads your existing data and hands off to the existing screens (nothing is deleted or migrated).
   Course list: asEngineCourses() -> as2Courses() -> h2courses(), the same chain the classic Study screen uses.
   Progress is built only from real records: study log minutes, reading days, and spaced-repetition cards
   (recalled = answered correctly at least once, mastered = passed every spaced review). */
(function () {
'use strict';
var W = window;
if (W.__asHub2) return; W.__asHub2 = '8';

var S = { screen: 'home', fn: 'learn', code: null, classic: false };
var TABS = { learn: 'Learn', notes: 'Notes', plan: 'Plan', progress: 'Progress' };
var ALIAS = { materials: 'notes', practice: 'learn' };   /* old names still work */

/* ---------- small helpers ---------- */
function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function ck(c) { return String(c || '').replace(/\s+/g, '').toUpperCase(); }
function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }

var IC = {
  library: '<path d="M4 5v14M9 5v14M14 6l4.5 13M3 19h18"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16v4zM14 6l4 4"/>',
  flame: '<path d="M12 3c1 3.2 4.5 5 4.5 9.2A4.5 4.5 0 0 1 12 17a4.5 4.5 0 0 1-4.5-4.8c0-1.6.7-2.7 1.6-3.6.2 1.3.9 2 1.7 2.2C10.3 8 10.8 5.4 12 3z"/>',
  book: '<path d="M5 4.5h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3V4.5zM5 17a3 3 0 0 1 3-3h10"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/>'
};
function svg(n, cls) { return '<svg class="' + (cls || 'sx-i') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || '') + '</svg>'; }

/* ---------- data (all read-only) ---------- */
function courses() {
  var list = [];
  try { if (W.asEngineCourses) list = W.asEngineCourses() || []; } catch (e) {}
  if (!list.length) { try { if (W.as2Courses) list = W.as2Courses() || []; } catch (e) {} }
  if (!list.length) { try { if (W.h2courses) list = (W.h2courses() || []).map(function (c) { return { code: c.code, title: c.title || c.name || '', units: c.units }; }); } catch (e) {} }
  var seen = {}, out = [];
  list.forEach(function (c) { if (!c || !c.code) return; var k = ck(c.code); if (seen[k]) return; seen[k] = 1; out.push({ code: String(c.code).trim(), key: k, title: c.title || c.name || '', units: c.units }); });
  return out;
}
function shState() { try { return (W.__sh && W.__sh.state && W.__sh.state()) || {}; } catch (e) { return {}; } }
function cards(key) { try { return ((U.study && U.study.items) || []).filter(function (x) { return ck(x.course) === key; }); } catch (e) { return []; } }
function matWords(code, key) {
  try {
    var uidv = typeof uid === 'function' ? uid() : (typeof uid !== 'undefined' ? uid : 'me');
    var m = JSON.parse(localStorage.getItem('as_mat_' + uidv)) || {}, v = m[code] || m[key] || null;
    if (!v) { Object.keys(m).forEach(function (k) { if (!v && ck(k) === key) v = m[k]; }); }
    return v ? (v.words || (v.text ? String(v.text).trim().split(/\s+/).length : 0)) : 0;
  } catch (e) { return 0; }
}
function stats(c) {
  var st = shState(), log = (st.log || []).filter(function (e) { return ck(e.course) === c.key && e.status === 'done'; });
  var minutes = log.reduce(function (a, e) { return a + (e.focused || 0); }, 0);
  var cs = cards(c.key), total = cs.length;
  var recalled = cs.filter(function (x) { return x.done || (x.phase || 0) >= 1; }).length;
  var mastered = cs.filter(function (x) { return x.done; }).length;
  var due = cs.filter(function (x) { return !x.done && x.due && x.due <= today(); }).length;
  var weak = cs.filter(function (x) { return (x.weak || 0) >= 2 && !x.done; }).sort(function (a, b) { return (b.weak || 0) - (a.weak || 0); }).slice(0, 3);
  var topics = ((st.topics || {})[c.key] || (st.topics || {})[c.code] || []), tdone = topics.filter(function (t) { return t.s === 2; }).length;
  var rd = 0; try { var rl = U.readLog || {}; Object.keys(rl).forEach(function (d) { if ((rl[d] || []).some(function (x) { return ck(x) === c.key; })) rd++; }); } catch (e) {}
  return { minutes: minutes, sessions: log.length, readDays: rd, total: total, recalled: recalled, mastered: mastered, due: due, weak: weak,
           topics: topics.length, tdone: tdone, words: matWords(c.code, c.key) };
}
function ttl(c) { var t = String(c.title || '').trim(); return /^\(?manual\)?$/i.test(t) ? '' : t; }
function pct(a, b) { return b ? Math.round(100 * a / b) : 0; }

/* ---------- styles (scoped; follows the app's colour variables, light and dark) ---------- */
(function () {
  if (document.getElementById('sx-css')) return;
  var st = document.createElement('style'); st.id = 'sx-css';
  st.textContent = [
    '.sx{font-family:"Plus Jakarta Sans",system-ui,sans-serif;--sx-g:#10b981;--sx-c:#06b6d4}',
    '.sx-i{width:20px;height:20px;flex:none}.sx-i-s{width:16px;height:16px;flex:none}',
    '.sx-mono{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:var(--mut)}',
    '.sx-h1{font-weight:800;font-size:clamp(1.55rem,6.4vw,1.9rem);line-height:1.1;letter-spacing:-.02em;color:var(--tx)}',
    '.sx-sub{color:var(--mut);font-size:.82rem;line-height:1.45}',
    '.sx-hero{position:relative;border-radius:1.4rem;padding:1px;background:linear-gradient(135deg,rgba(16,185,129,.7),rgba(6,182,212,.35) 55%,rgba(16,185,129,.12))}',
    '.sx-hero>div{border-radius:calc(1.4rem - 1px);padding:18px;background:linear-gradient(180deg,#fff,#eef2f5);position:relative;overflow:hidden}',
    'html.dark .sx-hero>div{background:linear-gradient(180deg,#0a2f23,#06231a)}',
    '.sx-hero>div:before{content:"";position:absolute;right:-60px;top:-70px;width:200px;height:200px;border-radius:50%;background:radial-gradient(circle,rgba(16,185,129,.28),transparent 68%);pointer-events:none}',
    '.sx-bar{height:6px;border-radius:99px;background:rgba(120,140,150,.22);overflow:hidden}',
    '.sx-bar>i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#059669,#10b981 55%,#06b6d4)}',
    '.sx-tile{display:flex;flex-direction:column;gap:12px;text-align:left;width:100%;min-height:132px;padding:16px;border-radius:1.25rem;border:1px solid var(--bd);background:var(--card);box-shadow:var(--sh);position:relative;overflow:hidden;transition:transform .15s ease,border-color .15s ease;-webkit-tap-highlight-color:transparent}',
    ':root:not(.dark) .sx-tile{background:linear-gradient(180deg,#fff,#f0f3f6)}',
    '.sx-tile:active{transform:scale(.975)}',
    '.sx-tile:before{content:"";position:absolute;left:-30px;top:-40px;width:120px;height:120px;border-radius:50%;background:radial-gradient(circle,rgba(16,185,129,.16),transparent 70%);pointer-events:none}',
    'html.dark .sx-tile{border-color:rgba(16,185,129,.22)}',
    '.sx-chip{width:40px;height:40px;border-radius:.9rem;display:flex;align-items:center;justify-content:center;color:#059669;background:linear-gradient(135deg,rgba(16,185,129,.16),rgba(6,182,212,.12));border:1px solid rgba(16,185,129,.28)}',
    'html.dark .sx-chip{color:#34d399}',
    '.sx-t{font-weight:800;font-size:.98rem;color:var(--tx);letter-spacing:-.01em}',
    '.sx-row{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:14px;border-radius:1.1rem;border:1px solid var(--bd);background:var(--card);box-shadow:var(--sh);-webkit-tap-highlight-color:transparent}',
    ':root:not(.dark) .sx-row{background:linear-gradient(180deg,#fff,#f0f3f6)}',
    '.sx-row:active{transform:scale(.985)}',
    '.sx-code{font-family:"JetBrains Mono",ui-monospace,monospace;font-weight:700;font-size:.84rem;letter-spacing:.04em;color:var(--tx)}',
    '.sx-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:99px;font-size:.72rem;font-weight:700;color:#047857;background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.28)}',
    'html.dark .sx-pill{color:#6ee7b7}',
    '.sx-back{display:inline-flex;align-items:center;gap:6px;color:var(--mut);font-weight:700;font-size:.8rem;padding:6px 10px 6px 4px;-webkit-tap-highlight-color:transparent}',
    '.sx-cta{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:.85rem 1rem;border-radius:.95rem;font-weight:800;font-size:.88rem;color:#fff;background:linear-gradient(135deg,#059669,#10b981 55%,#06b6d4);box-shadow:0 8px 20px -8px rgba(16,185,129,.5)}',
    '.sx-cta.sx-dark{background:#05140e;color:#ecfff7;box-shadow:inset 0 0 0 1px rgba(16,185,129,.35)}',
    '.sx-ghost{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:.8rem 1rem;border-radius:.95rem;font-weight:700;font-size:.84rem;color:var(--tx);border:1px dashed var(--bd);background:transparent}',
    '.sx-sec{border-radius:1.25rem;border:1px solid var(--bd);background:var(--card);box-shadow:var(--sh);padding:16px}',
    ':root:not(.dark) .sx-sec{background:linear-gradient(180deg,#fff,#f0f3f6)}',
    '.sx-sec.sx-on{border-color:rgba(16,185,129,.6);box-shadow:0 0 0 3px rgba(16,185,129,.12),var(--sh)}',
    '.sx-stat{border-radius:1rem;padding:12px;background:var(--sub);border:1px solid var(--bd)}',
    '.sx-n{font-weight:800;font-size:1.25rem;letter-spacing:-.02em;color:var(--tx);font-variant-numeric:tabular-nums}',
    '.sx-segs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px;border-radius:1rem;background:var(--sub);border:1px solid var(--bd)}',
    '.sx-seg{padding:9px 2px;border-radius:.75rem;font-weight:700;font-size:.74rem;color:var(--mut);text-align:center;-webkit-tap-highlight-color:transparent}',
    '.sx-seg.on{color:#fff;background:linear-gradient(135deg,#059669,#10b981 55%,#06b6d4);box-shadow:0 6px 16px -8px rgba(16,185,129,.6)}',
    '.sx-pill.warn{color:#b45309;background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.4)}',
    'html.dark .sx-pill.warn{color:#fcd34d}',
    '@media (prefers-reduced-motion:reduce){.sx-tile,.sx-row{transition:none}}'
  ].join('\n');
  document.head.appendChild(st);
})();

/* ---------- screens ---------- */
/* ---------- what needs attention: ONE model used by Hub Home, the course rows and the course page ---------- */
function info(c) {
  var s = stats(c), mf = matFor(c), has = !!(mf.val && (mf.val.text || mf.val.words)), key = mf.key || c.key, lfDue = 0, resume = null, lf = null;
  try { if (W.LF) { if (W.LF.dueCount) lfDue = W.LF.dueCount(key) || 0; if (W.LF.resumeInfo) resume = W.LF.resumeInfo(key); if (W.LF.courseInfo) lf = W.LF.courseInfo(key); } } catch (e) {}
  var due = lfDue + s.due, started = !!(s.total || s.minutes || (lf && lf.started));
  var o = { c: c, s: s, has: has, key: key, lfDue: lfDue, cardDue: s.due, due: due, resume: resume, lf: lf, started: started, words: mf.val ? (mf.val.words || 0) : 0 };
  if (due) { o.score = 100 + Math.min(due, 50); o.tag = due + ' due'; o.tone = 'warn'; o.act = 'review'; o.why = due + (due === 1 ? ' revision is' : ' revisions are') + ' due. Reviewing now keeps what you learned.'; o.cta = 'Review ' + due + ' due ' + (due === 1 ? 'item' : 'items'); }
  else if (resume) { o.score = 90; o.tag = 'Resume'; o.tone = 'warn'; o.act = 'resume'; o.why = resume.what + '.'; o.cta = 'Resume: ' + resume.what; }
  else if (s.weak.length) { o.score = 70; o.tag = 'Weak spots'; o.tone = 'warn'; o.act = 'start'; o.why = s.weak.length + (s.weak.length === 1 ? ' concept' : ' concepts') + ' you keep missing.'; o.cta = 'Practise your weak spots'; }
  else if (has && !started) { o.score = 60; o.tag = 'Start'; o.tone = 'ok'; o.act = 'start'; o.why = 'Notes are saved but you have not practised yet.'; o.cta = 'Start your first practice'; }
  else if (!has) { o.score = 45; o.tag = 'Add notes'; o.tone = 'ok'; o.act = 'notes'; o.why = 'No notes yet. Add notes or a PDF and the app builds your practice from them.'; o.cta = 'Add notes'; }
  else { o.score = 10; o.tag = 'On track'; o.tone = 'ok'; o.act = 'start'; o.why = lf && lf.avg != null ? 'Average revision score ' + lf.avg + '%.' : (s.total ? 'Recall ' + pct(s.recalled, s.total) + '%.' : 'Nothing is due right now.'); o.cta = 'Practise this course'; }
  return o;
}
function ranked() { return courses().map(info).sort(function (a, b) { return b.score - a.score || (a.c.code < b.c.code ? -1 : 1); }); }
function weekMinutes() {
  var t = new Date(); t.setDate(t.getDate() - 6); var from = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2), m = 0;
  try { (shState().log || []).forEach(function (e) { if (e && e.status === 'done' && String(e.date || '') >= from) m += (e.focused || 0); }); } catch (e) {}
  return Math.round(m);
}
function streakChip() {
  var n = 0; try { n = (U.study && U.study.streak && U.study.streak.count) || 0; } catch (e) {}
  return n > 0 ? '<span class="sx-pill">' + svg('flame', 'sx-i-s') + n + ' day streak</span>' : '';
}
function pill(o) { return '<span class="sx-pill' + (o.tone === 'warn' ? ' warn' : '') + '">' + E(o.tag) + '</span>'; }
/* read-only snapshot for Zuma (zumatalk.js): what the hub is showing and why */
W.__sxInfo = function () {
  var rk = ranked();
  return { screen: S.screen, tab: S.fn, code: S.code, week: weekMinutes(), courses: rk.map(function (o) {
    return { code: o.c.code, key: o.c.key, title: ttl(o.c), tag: o.tag, act: o.act, score: o.score, due: o.due, lfDue: o.lfDue, cardDue: o.cardDue, has: o.has, words: o.words, total: o.s.total, recalled: o.s.recalled, weak: o.s.weak.length, resume: o.resume ? String(o.resume.what || '') : '', avg: o.lf ? o.lf.avg : null, why: o.why };
  }) };
};

/* ---------- Level 1: Hub Home ---------- */
function home() {
  var rk = ranked(), top = rk[0], hero, need = rk.filter(function (o) { return o.score >= 40; }).length, dueAll = rk.reduce(function (a, o) { return a + o.due; }, 0);
  if (top) {
    var urgent = top.score >= 40;
    hero = '<div class="sx-hero"><div>' +
      '<div class="flex items-center justify-between"><span class="sx-mono">' + (urgent ? 'Do this now' : 'You are on track') + '</span><span class="sx-mono" style="color:var(--sx-g)">' + E(top.c.code) + '</span></div>' +
      '<div class="mt-2" style="font-weight:800;font-size:1.3rem;line-height:1.2;letter-spacing:-.015em;color:var(--tx)">' + E(urgent ? top.cta : 'Nothing is urgent. A short practice keeps it fresh.') + '</div>' +
      '<div class="sx-sub mt-1">' + E((ttl(top.c) ? ttl(top.c) + '. ' : '') + (urgent ? top.why : 'Pick any course below, or practise ' + top.c.code + '.')) + '</div>' +
      '<button class="sx-cta sx-dark mt-4" onclick="sxDo(\'' + E(top.c.key) + '\',\'' + (urgent ? top.act : 'start') + '\')"><span>' + E(urgent ? top.cta : 'Practise ' + top.c.code) + '</span>' + svg('arrow') + '</button></div></div>';
  } else {
    hero = '<div class="sx-hero"><div><span class="sx-mono">Get started</span>' +
      '<div class="mt-2" style="font-weight:800;font-size:1.25rem;line-height:1.2;color:var(--tx)">Add your courses to begin</div>' +
      '<div class="sx-sub mt-1">Your registered courses appear here once added. Then add notes and the app tells you what to do each day.</div>' +
      '<button class="sx-cta mt-4" onclick="sxCourses()"><span>Add courses</span>' + svg('plus') + '</button></div></div>';
  }
  var snap = rk.length ? '<div class="grid grid-cols-3 gap-2">' +
    '<div class="sx-stat"><div class="sx-mono">Due now</div><div class="sx-n mt-1">' + dueAll + '</div></div>' +
    '<div class="sx-stat"><div class="sx-mono">This week</div><div class="sx-n mt-1">' + weekMinutes() + '<span class="sx-sub" style="font-size:.7rem;font-weight:600"> min</span></div></div>' +
    '<div class="sx-stat"><div class="sx-mono">Need you</div><div class="sx-n mt-1">' + need + '</div></div></div>' : '';
  var rows = rk.map(function (o) {
    return '<button class="sx-row" onclick="sxOpen(\'' + E(o.c.key) + '\')"><span class="flex-1 min-w-0"><span class="flex items-center gap-2"><span class="sx-code">' + E(o.c.code) + '</span>' + pill(o) + '</span>' +
      '<span class="block truncate mt-0.5" style="font-size:.85rem;font-weight:600;color:var(--tx)">' + E(ttl(o.c) || 'Course added manually') + '</span>' +
      '<span class="sx-sub block" style="font-size:.74rem">' + E(o.why) + '</span></span><span style="color:var(--mut)">' + svg('arrow', 'sx-i-s') + '</span></button>';
  }).join('');
  return '<div class="sx max-w-md mx-auto space-y-4 pb-28">' +
    '<div class="flex items-start justify-between gap-3 pt-1"><div><div class="sx-mono">Academic Summit</div><h1 class="sx-h1 mt-1">Study</h1><div class="sx-sub mt-1">What to do next, and why</div></div><div class="pt-1">' + streakChip() + '</div></div>' +
    hero + snap + (rows ? '<div><div class="sx-mono mb-2">Your courses</div><div class="space-y-2.5">' + rows + '</div></div>' : '') +
    '<div><div class="sx-mono mb-2">More</div><div class="space-y-2">' +
      more('Timetable and campus', 'Your weekly lectures and campus events', 'sxClassicTab(\'timetable\')', 'calendar') +
      more('Timed study session', 'Focus timer for one course and topic', 'sxClassicTab(\'today\')', 'flame') +
      more('Add or edit courses', 'Registered courses and units', 'sxCourses()', 'edit') + '</div></div></div>';
}
function more(t, d, js, ic) {
  return '<button class="sx-row" style="padding:12px" onclick="' + js + '"><span class="sx-chip" style="width:36px;height:36px">' + svg(ic, 'sx-i-s') + '</span><span class="flex-1 min-w-0"><span class="sx-t block" style="font-size:.9rem">' + t + '</span><span class="sx-sub block" style="font-size:.72rem">' + d + '</span></span><span style="color:var(--mut)">' + svg('arrow', 'sx-i-s') + '</span></button>';
}
function meter(label, hint, a, b) {
  return '<div class="sx-stat"><div class="sx-mono">' + label + '</div><div class="sx-n mt-1">' + (b ? pct(a, b) + '%' : '0%') + '</div>' +
    '<div class="sx-bar mt-2"><i style="width:' + (b ? Math.max(3, pct(a, b)) : 0) + '%"></i></div><div class="sx-sub mt-1.5" style="font-size:.7rem">' + hint + '</div></div>';
}
/* ---------- in-hub engine: notes, practice, plan (uses the same stored data as the classic screens) ---------- */
function core() { return W.StudyCore || (typeof SC !== 'undefined' ? SC : null); }
function SCok() { var k = core(); return !!(k && k.questionsFor && k.checkAnswer && k.newItem && k.advance); }
function ST() { try { U.study = U.study || {}; U.study.items = U.study.items || []; return U.study; } catch (e) { return { items: [] }; } }
function isoDay() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function persist() { try { if (typeof save === 'function') save(); } catch (e) {} }
function matStore() {
  var uidv = 'me'; try { uidv = typeof uid === 'function' ? uid() : (typeof uid !== 'undefined' ? uid : 'me'); } catch (e) {}
  var k = 'as_mat_' + uidv;
  return { key: k, get: function () { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } },
           set: function (m) { try { localStorage.setItem(k, JSON.stringify(m)); return true; } catch (e) { toast('Not enough space on this phone', 'error'); return false; } } };
}
function matFor(c) {
  var m = matStore().get(), key = null;
  Object.keys(m).forEach(function (k) { if (!key && ck(k) === c.key) key = k; });
  return { all: m, key: key || c.code, val: key ? m[key] : null };
}
function wordsOf(t) { try { return core().words(t); } catch (e) { return String(t).trim().split(/\s+/).length; } }
function sectionsOf(t) { try { return (core().splitSections(t, 350) || []).map(function (s) { return typeof s === 'string' ? s : (s.text || ''); }); } catch (e) { return []; } }
function cur() { return courses().filter(function (x) { return x.key === S.code; })[0] || null; }
function dueItems(c) { var t = isoDay(); return cards(c.key).filter(function (x) { return !x.done && x.due && x.due <= t; }).sort(function (a, b) { return (b.weak || 0) - (a.weak || 0) || (a.due < b.due ? -1 : 1); }); }

/* notes */
W.sxMatSave = function (append) {
  var c = cur(); if (!c) return;
  var el = document.getElementById('sx-notes'), txt = el ? String(el.value || '').trim() : '';
  if (txt.length < 40) return toast('Write or paste a little more first (at least a couple of sentences).', 'error');
  var mf = matFor(c), store = matStore(), base = append && mf.val && mf.val.text ? mf.val.text + '\n\n' : '', all = (base + txt).slice(0, 250000);
  mf.all[mf.key] = { text: all, words: wordsOf(all), added: isoDay() };
  if (!store.set(mf.all)) return;
  toast('Notes saved. Questions can now be made from them.'); repaint();
};
W.sxMatDel = function () {
  var c = cur(); if (!c) return; if (!confirm('Delete the saved notes for ' + c.code + '? Your questions are kept.')) return;
  var mf = matFor(c); if (mf.val) { delete mf.all[mf.key]; matStore().set(mf.all); } repaint();
};

/* practice */
function makeNew(c, want) {
  var mf = matFor(c); if (!mf.val || !mf.val.text) return [];
  var secs = sectionsOf(mf.val.text), have = {}, out = [], round = 0;
  cards(c.key).forEach(function (x) { have[String(x.q)] = 1; });
  var per = secs.map(function (t, i) { var q = []; try { q = core().questionsFor(t, 4) || []; } catch (e) {} return q.map(function (x) { return { course: c.code, section: i, q: x.q, a: x.a, kind: x.kind || 'name' }; }); });
  while (out.length < want && round < 6) {                  // spread across sections, one from each in turn
    var added = false;
    for (var i = 0; i < per.length && out.length < want; i++) {
      var q = per[i][round]; if (q && !have[q.q]) { have[q.q] = 1; out.push(q); added = true; }
    }
    if (!added && round > 3) break; round++;
  }
  return out;
}
W.sxPrStart = function (mode) {
  var c = cur(); if (!c) return;
  if (!SCok()) return toast('The question engine is not loaded in this version.', 'error');
  var q = mode === 'review' ? dueItems(c).slice(0, 12) : makeNew(c, 8);
  if (!q.length) {
    toast(mode === 'review' ? 'Nothing is due right now.' : 'I could not find dates or names to ask about in these notes. Add more detailed notes.', 'error'); return;
  }
  S.pr = { mode: mode, q: q, i: 0, ok: 0, bad: 0, t0: Date.now(), done: false, res: null, wrong: [] };
  repaint();
};
W.sxPrCheck = function () {
  var P = S.pr, c = cur(); if (!P || P.done || P.res || !c) return;
  var el = document.getElementById('sx-ans'), u = el ? String(el.value || '') : '', it = P.q[P.i], ms = Date.now() - P.t0, ok = false;
  if (!u.trim()) return toast('Type your answer first.', 'error');
  try { ok = !!core().checkAnswer(u, it.a); } catch (e) {}
  var st = ST(), t = isoDay();
  if (P.mode === 'review') {
    var adv = core().advance(it, ok, ms, t), idx = -1; st.items.forEach(function (x, j) { if (x.id === it.id) idx = j; });
    if (idx > -1) st.items[idx] = adv;
  } else { st.items.push(core().newItem({ course: it.course, section: it.section, q: it.q, a: it.a, kind: it.kind, weak: ok ? 0 : 1 }, t)); }
  persist();
  if (ok) P.ok++; else { P.bad++; P.wrong.push(it); }
  P.res = { ok: ok, said: u, a: it.a }; repaint();
};
W.sxPrNext = function () {
  var P = S.pr; if (!P || !P.res) return;
  P.res = null; P.i++; P.t0 = Date.now(); if (P.i >= P.q.length) P.done = true; repaint();
};
W.sxPrEnd = function () { S.pr = null; repaint(); };

/* plan */
W.sxTopicAdd = function () { var c = cur(); if (!c || !W.shTopicAdd) return; var el = document.getElementById('sh-nt'); if (!el || !String(el.value || '').trim()) return toast('Type the topic first.', 'error'); try { W.shTopicAdd(c.key); } catch (e) { return toast('Could not add the topic: ' + (e && e.message || e), 'error'); } repaint(); };
W.sxTopicTap = function (i) { var c = cur(); if (!c || !W.shTopic) return; try { W.shTopic(c.key, i); } catch (e) { return toast('Could not update the topic', 'error'); } repaint(); };
W.sxTopicDel = function (i) { var c = cur(); if (!c || !W.shTopicDel) return; try { W.shTopicDel(c.key, i); } catch (e) { return toast('Could not remove the topic', 'error'); } repaint(); };

/* ---------- panels ---------- */
function panelNotes(c, s) {
  var mf = matFor(c), has = !!(mf.val && mf.val.text), secs = has ? sectionsOf(mf.val.text).length : 0;
  return '<div class="sx-sec sx-on"><div class="flex items-center gap-2">' + svg('library') + '<span class="sx-t">Notes for this course</span></div>' +
    '<div class="sx-sub mt-1">' + (has ? mf.val.words.toLocaleString() + ' words saved, in ' + secs + ' reading sections. Added ' + E(mf.val.added || '') + '.' : 'Paste your lecture notes here. Practice questions are made from them.') + '</div>' +
    '<textarea id="sx-notes" class="inp mt-3" rows="7" placeholder="Paste or type your notes. Dates, names and key terms make the best questions."></textarea>' +
    '<div class="grid grid-cols-2 gap-2 mt-3"><button class="sx-cta" onclick="sxMatSave(false)"><span>' + (has ? 'Replace notes' : 'Save notes') + '</span>' + svg('arrow') + '</button>' +
    (has ? '<button class="sx-ghost" style="margin:0" onclick="sxMatSave(true)">Add to notes</button>' : '<button class="sx-ghost" style="margin:0" onclick="sxPdfPick()">Upload a PDF</button>') + '</div>' +
    (has ? '<div class="grid grid-cols-2 gap-2 mt-2"><button class="sx-ghost" style="margin:0" onclick="sxPdfPick()">Upload a PDF</button><button class="sx-ghost" style="margin:0" onclick="sxMatDel()">Delete notes</button></div>' : '') +
    '<div class="sx-sub mt-3" style="font-size:.72rem">Your notes stay on this phone.</div></div>';
}
function panelLearn(c, o) {
  /* Learn tab: the entry to the learning cycle (owned by learnflow). One path, three ways in. */
  var s = o.s, k = encodeURIComponent(o.key), cd = encodeURIComponent(c.code || c.key || '');
  var go = function (mode) { return 'sxLearnOpen(decodeURIComponent(\'' + k + '\'),decodeURIComponent(\'' + cd + '\'),\'' + mode + '\')'; };
  var row = function (mode, t, d) { return '<button class="sx-row" style="width:100%;text-align:left;padding:14px" onclick="' + go(mode) + '"><div class="flex-1 min-w-0"><div style="font-weight:800;font-size:.92rem;color:var(--tx)">' + t + '</div><div class="sx-sub mt-0.5" style="font-size:.72rem">' + d + '</div></div><span style="color:var(--sx-g)">' + svg('arrow', 'sx-i-s') + '</span></button>'; };
  var revBtn = o.cardDue ? '<button class="sx-ghost mt-3" onclick="sxPrStart(\'review\')"><span>Review ' + Math.min(o.cardDue, 12) + ' due question' + (o.cardDue > 1 ? 's' : '') + '</span></button>' : '';
  if (!o.has) {
    return '<div class="sx-sec sx-on"><div class="flex items-center gap-2">' + svg('book') + '<span class="sx-t">Learn</span></div>' +
      '<div class="sx-sub mt-1">Add your notes or a PDF first. Then the app reads them with you, tests you, and brings the hard parts back at the right time.</div>' +
      '<button class="sx-cta mt-3" onclick="sxTab(\'notes\')"><span>Add notes</span>' + svg('arrow') + '</button>' + revBtn + '</div>';
  }
  return '<div class="sx-sec sx-on"><div class="flex items-center gap-2">' + svg('book') + '<span class="sx-t">Learning cycle</span></div>' +
    '<div class="sx-sub mt-1">Read, recall, explain, assess, then revise. Start at the beginning, or jump to the part you need.</div>' +
    '<div class="space-y-2 mt-3">' +
      row('overview', 'Open the learning cycle', 'Read your notes section by section, then practise and revise.') +
      row('recall', 'Active Recall', 'Explain concepts in your own words. Hints, a model answer and a self-check.') +
      row('quiz', 'Quick Quiz', 'Up to 20 mixed questions from your notes, with mistake review.') +
      row('plan', 'Revisions and progress', 'Reviews at 1, 3, 7, 14 and 30 days, and progress per section.') +
    '</div>' +
    revBtn + '</div>';
}
function panelReview(c) {
  var P = S.pr; if (!P) return '';
  var head = '<div class="flex items-center gap-2">' + svg('target') + '<span class="sx-t">Quick review</span></div>';
  if (P.done) {
    return '<div class="sx-sec sx-on">' + head + '<div class="mt-1" style="font-weight:800;font-size:1.1rem;color:var(--tx)">Session complete</div><div class="sx-sub mt-1">' + P.ok + ' of ' + P.q.length + ' right</div>' +
      '<div class="grid grid-cols-2 gap-2 mt-3"><div class="sx-stat"><div class="sx-mono">Right</div><div class="sx-n mt-1">' + P.ok + '</div></div><div class="sx-stat"><div class="sx-mono">To revisit</div><div class="sx-n mt-1">' + P.bad + '</div></div></div>' +
      (P.wrong.length ? '<div class="sx-mono mt-4">Missed</div><div class="space-y-1.5 mt-2">' + P.wrong.slice(0, 5).map(function (x) { return '<div class="sx-stat" style="padding:10px 12px;font-size:.8rem;color:var(--tx)">' + E(String(x.q || '').slice(0, 140)) + '<div class="sx-sub mt-1" style="font-size:.72rem">Answer: ' + E(String(x.a || '').slice(0, 120)) + '</div></div>'; }).join('') + '</div>' : '') +
      '<button class="sx-cta mt-4" onclick="sxPrEnd()"><span>Done</span>' + svg('arrow') + '</button></div>';
  }
  var it = P.q[P.i], n = P.q.length;
  return '<div class="sx-sec sx-on">' + head + '<div class="sx-mono mt-2">Question ' + (P.i + 1) + ' of ' + n + '</div>' +
    '<div class="mt-2" style="font-weight:700;font-size:.95rem;line-height:1.4;color:var(--tx)">' + E(it.q) + '</div>' +
    (P.res
      ? '<div class="sx-stat mt-3"><div class="sx-mono">' + (P.res.ok ? 'Correct' : 'Not quite') + '</div><div class="sx-sub mt-1">You said: ' + E(String(P.res.said).slice(0, 200)) + '</div>' + (P.res.ok ? '' : '<div class="mt-1" style="font-size:.85rem;font-weight:600;color:var(--tx)">Answer: ' + E(String(P.res.a).slice(0, 200)) + '</div>') + '</div>' +
        '<button class="sx-cta mt-3" onclick="sxPrNext()"><span>' + (P.i + 1 >= n ? 'Finish' : 'Next question') + '</span>' + svg('arrow') + '</button>'
      : '<textarea id="sx-ans" class="inp mt-3" rows="3" placeholder="Type your answer"></textarea><button class="sx-cta mt-3" onclick="sxPrCheck()"><span>Check answer</span>' + svg('arrow') + '</button>') +
    '<button class="sx-ghost mt-2" onclick="sxPrEnd()">End review</button></div>';
}

/* Launch the learnflow overlay. mode: overview | recall | quiz | plan | resume | modes. Waits briefly if the script is still loading. */
W.sxLearnOpen = function (key, code, mode) {
  var tries = 0;
  (function go() {
    try { if (W.LF && typeof W.LF.launch === 'function') { W.LF.launch(key || code || '', mode || 'overview', code); return; } }
    catch (err) { toast('Could not open the learning cycle: ' + (err && err.message || err), 'error'); return; }
    if (++tries < 8) setTimeout(go, 150); else toast('Learning engine is still loading. Try again in a moment.', 'error');
  })();
};
/* refresh the Practice panel (due counts, resume card) when the overlay closes */
window.addEventListener('lf:close', function () { try { if (S.screen === 'course' && stillHub()) repaint(); } catch (e) {} });

function panelPlan(c, s) {
  var tl = ((shState().topics || {})[c.key]) || [], names = ['Not started', 'In progress', 'Done'];
  var rows = tl.map(function (t, i) {
    return '<div class="flex items-center gap-2"><button class="sx-row" style="padding:10px 12px" onclick="sxTopicTap(' + i + ')"><span class="flex-1 min-w-0" style="font-size:.88rem;font-weight:600;color:var(--tx)">' + E(t.t) + '</span><span class="sx-pill" style="' + (t.s === 0 ? 'opacity:.6' : '') + '">' + names[t.s] + '</span></button>' +
      '<button class="sx-back" style="padding:10px" aria-label="Remove topic" onclick="sxTopicDel(' + i + ')">' + svg('plus', 'sx-i-s').replace('<path d="M12 5v14M5 12h14"/>', '<path d="M6 6l12 12M18 6L6 18"/>') + '</button></div>';
  }).join('');
  return '<div class="sx-sec sx-on"><div class="flex items-center gap-2">' + svg('calendar') + '<span class="sx-t">Study plan</span></div>' +
    '<div class="sx-sub mt-1">' + (tl.length ? s.tdone + ' of ' + tl.length + ' topics done. Tap a topic to change its status.' : 'List the topics in this course, then mark them as you go.') + '</div>' +
    (tl.length ? '<div class="sx-bar mt-3"><i style="width:' + Math.max(4, pct(s.tdone, tl.length)) + '%"></i></div>' : '') +
    '<div class="space-y-2 mt-3">' + rows + '</div>' +
    '<div class="flex gap-2 mt-3"><input id="sh-nt" class="inp" style="flex:1" placeholder="Add a topic" onkeydown="if(event.key===\'Enter\')sxTopicAdd()"><button class="sx-cta" style="width:auto;padding:.75rem 1rem" onclick="sxTopicAdd()" aria-label="Add topic">' + svg('plus', 'sx-i-s') + '</button></div>' +
    '<div class="grid grid-cols-2 gap-2 mt-3"><button class="sx-ghost" style="margin:0" onclick="sxResume(\'' + E(c.key) + '\')">Timed session</button><button class="sx-ghost" style="margin:0" onclick="sxSchedule(\'' + E(c.key) + '\')">Schedule</button></div></div>';
}
function panelProgress(c, s) {
  return '<div class="sx-sec sx-on"><div class="flex items-center gap-2">' + svg('chart') + '<span class="sx-t">Progress</span></div>' +
    '<div class="sx-sub mt-1">Exposure is studying. Recall is answering correctly. Mastery is getting it right again and again over several days.</div>' +
    '<div class="grid grid-cols-3 gap-2 mt-3">' +
    '<div class="sx-stat"><div class="sx-mono">Exposure</div><div class="sx-n mt-1">' + s.minutes + '<span class="sx-sub" style="font-size:.7rem;font-weight:600"> min</span></div><div class="sx-sub mt-2" style="font-size:.7rem">' + s.sessions + ' sessions, ' + s.readDays + ' reading days</div></div>' +
    meter('Recall', s.recalled + ' of ' + s.total + ' answered right', s.recalled, s.total) + meter('Mastery', s.mastered + ' of ' + s.total + ' fully retained', s.mastered, s.total) + '</div>' +
    (s.topics ? '<div class="sx-mono mt-4">Topics</div><div class="sx-bar mt-2"><i style="width:' + Math.max(3, pct(s.tdone, s.topics)) + '%"></i></div><div class="sx-sub mt-1" style="font-size:.72rem">' + s.tdone + ' of ' + s.topics + ' done</div>' : '') +
    (s.weak.length ? '<div class="sx-mono mt-4">Weak concepts</div><div class="space-y-1.5 mt-2">' + s.weak.map(function (x) { return '<div class="sx-stat" style="padding:10px 12px;font-size:.8rem;color:var(--tx)">' + E(String(x.q || '').slice(0, 110)) + '</div>'; }).join('') + '</div>' : '') + '</div>';
}
/* ---------- Level 2: Course page ---------- */
function course() {
  var c = cur();
  if (!c) { S.screen = 'home'; return home(); }
  var o = info(c), s = o.s;
  var tabs = Object.keys(TABS).map(function (k) { return '<button class="sx-seg' + (S.fn === k ? ' on' : '') + '" onclick="sxTab(\'' + k + '\')" aria-pressed="' + (S.fn === k) + '">' + TABS[k] + '</button>'; }).join('');
  var body = S.fn === 'notes' ? panelNotes(c, s) : S.fn === 'plan' ? panelPlan(c, s) : S.fn === 'progress' ? panelProgress(c, s) : (S.pr ? panelReview(c) : panelLearn(c, o));
  var strip = '<div class="grid grid-cols-3 gap-2">' +
    '<div class="sx-stat"><div class="sx-mono">Due now</div><div class="sx-n mt-1">' + o.due + '</div></div>' +
    '<div class="sx-stat"><div class="sx-mono">Recall</div><div class="sx-n mt-1">' + (s.total ? pct(s.recalled, s.total) + '%' : '\u2013') + '</div></div>' +
    '<div class="sx-stat"><div class="sx-mono">Notes</div><div class="sx-n mt-1" style="font-size:1.05rem">' + (o.has ? (o.words || s.words).toLocaleString() + '<span class="sx-sub" style="font-size:.66rem;font-weight:600"> words</span>' : 'None') + '</div></div></div>';
  var cta = S.pr ? '' : '<div class="sx-sec" style="padding:14px"><div class="flex items-center justify-between gap-2"><span class="sx-mono">Next step</span>' + pill(o) + '</div>' +
    '<div class="sx-sub mt-1">' + E(o.why) + '</div><button class="sx-cta mt-3" onclick="sxDo(\'' + E(c.key) + '\',\'' + o.act + '\')"><span>' + E(o.cta) + '</span>' + svg('arrow') + '</button></div>';
  return '<div class="sx max-w-md mx-auto space-y-4 pb-28">' +
    '<button class="sx-back" onclick="sxHome()">' + svg('back', 'sx-i-s') + 'Study</button>' +
    '<div><div class="sx-mono">' + E(c.code) + (c.units ? ' / ' + E(c.units) + ' units' : '') + '</div><h1 class="sx-h1 mt-1">' + E(ttl(c) || c.code) + '</h1></div>' +
    strip + cta + '<div class="sx-segs">' + tabs + '</div>' + body + '</div>';
}
function render() { return S.screen === 'course' ? course() : home(); }

/* ---------- navigation ---------- */
var goB = W.go, keep = false;
function G(v) { return (typeof W.go === 'function' ? W.go : goB).call(W, v); }
function repaint() { keep = true; try { G('study'); } finally { keep = false; } }
function shActive(on) { try { if (W.__sh && W.__sh.setActive) W.__sh.setActive(!!on); } catch (e) {} }
function classic(then) {
  S.classic = true; shActive(true); keep = true;
  try { G('study'); } finally { keep = false; }
  setTimeout(function () { try { if (W.__sh && W.__sh.mount) W.__sh.mount(); } catch (e) {} if (then) setTimeout(then, 60); }, 90);
}
function fail(m) { toast('Could not open that screen: ' + m, 'error'); try { W.__sxLast = { ok: false, why: m, at: Date.now() }; } catch (e) {} }
function stillHub() { var m = document.getElementById('main'); return !!(m && m.querySelector('.sx')); }
/* open a screen, run an optional step, then CHECK it really left the hub; otherwise explain and use the fallback */
function hand(view, then, fallback) {
  try { if (view !== 'acad' && typeof V !== 'undefined' && !V[view]) { fail(view + ' is not loaded in this version'); if (fallback) fallback(); return; } } catch (e) {}
  keep = true;
  try { G(view); } catch (e) { keep = false; fail(e && e.message || 'error'); if (fallback) fallback(); return; }
  keep = false;
  setTimeout(function () {
    try { if (then) then(); } catch (e) { toast('Opened, but the next step failed: ' + (e && e.message || e), 'error'); }
    setTimeout(function () { if (stillHub() && !S.classic) { fail('nothing happened'); if (fallback) fallback(); } }, 260);
  }, 90);
}
W.sxHome = function () { S.screen = 'home'; S.classic = false; S.pr = null; repaint(); };
W.sxList = W.sxHome;                                   /* older links: the course list is now the hub home */
W.sxPick = function () { W.sxHome(); };
W.sxOpen = function (key, tab) { S.code = key; S.screen = 'course'; S.fn = ALIAS[tab] || tab || 'learn'; S.pr = null; repaint(); };
/* the one entry for every "do this" button (hero, course page): always lands on the course first, so the learning cycle returns there */
W.sxDo = function (key, act) {
  var c = courses().filter(function (x) { return x.key === key; })[0]; if (!c) return;
  var o = info(c); S.code = key; S.screen = 'course'; S.pr = null;
  if (act === 'notes') { S.fn = 'notes'; return repaint(); }
  S.fn = 'learn'; repaint();
  if (act === 'review') { if (o.lfDue) return W.sxLearnOpen(o.key, c.code, 'plan'); return W.sxPrStart('review'); }
  if (act === 'resume') return W.sxLearnOpen(o.key, c.code, 'resume');
  return W.sxLearnOpen(o.key, c.code, 'overview');
};
/* PDF: the course Notes tab hosts the upload (studyhub3 adds the file picker there); no hand-off to the old Materials screen */
W.sxPdfPick = function () { var i = document.getElementById('as3-pdf-input'); if (i) { try { i.scrollIntoView({ block: 'center' }); } catch (e) {} i.click(); } else toast('The PDF picker is still loading. Try again in a moment.', 'error'); };
W.sxClassicTab = function (t) { classic(function () { if (W.shTab) W.shTab(t); else toast('Could not open that screen', 'error'); }); };
W.sxTab = function (fn) { S.fn = ALIAS[fn] || fn; if (S.fn !== 'learn') S.pr = null; repaint(); };
W.sxCourses = function () {
  /* The classic Courses tab (with its + Add button) is the real place to add and edit courses. The Academics courses screen this used to
     open crashes for some accounts, which showed as a shake and a jump to Home. */
  classic(function () { if (W.shTab) W.shTab('courses'); else toast('Could not open the course list', 'error'); });
};
W.sxResume = function (key) { classic(function () { if (W.shStudy) W.shStudy(key); }); };
W.sxMaterials = function (key) {
  var c = courses().filter(function (x) { return x.key === key; })[0]; if (!c) return;
  hand('acad2', function () { if (W.as2StartCourse) W.as2StartCourse(c.code); }, function () { classic(function () { if (W.shOpen) W.shOpen(key); }); });
};
W.sxPractice = function (key) {
  var c = courses().filter(function (x) { return x.key === key; })[0]; if (!c) return;
  var due = stats(c).due;
  hand('acad2', function () { if (due && W.as2Reviews) W.as2Reviews(); else if (W.as2StartCourse) W.as2StartCourse(c.code); }, function () { classic(function () { if (W.shOpen) W.shOpen(key); }); });
};
W.sxSchedule = function (key) { classic(function () { if (W.shSchedule) W.shSchedule(key); else if (W.shOpen) W.shOpen(key); }); };
W.sxPlan = function (key) { classic(function () { if (W.shOpen) W.shOpen(key); }); };

/* the Study tab always lands on the hub; classic screens open only through the hub (or legacy shortcuts below) */
if (typeof goB === 'function') W.go = function (v) {
  if (v === 'study' && !keep) { S.screen = 'home'; S.classic = false; }
  return goB.apply(this, arguments);
};
var vOrig = (typeof V !== 'undefined') ? V.study : null;
if (typeof V !== 'undefined') V.study = function () {
  if (S.classic && typeof vOrig === 'function') return vOrig.apply(this, arguments);
  shActive(false);
  return render();
};
/* older shortcuts (home cards) that call the classic course page directly keep working */
['shOpen', 'shStudy'].forEach(function (n) {
  var o = W[n]; if (typeof o !== 'function') return;
  W[n] = function () {
    var a = arguments, self = this;
    if (!S.classic) { classic(function () { o.apply(self, a); }); return; }
    return o.apply(this, a);
  };
});

/* ---------- tapping the bottom Study button: land on the hub and keep it there ---------- */
function onStudy() { return typeof view !== 'undefined' && view === 'study'; }
function guard() {
  var tries = 0;
  (function check() {
    if (S.classic) return;
    var m = document.getElementById('main');
    if (m && !m.querySelector('.sx')) { if (onStudy() || tries === 0) { shActive(false); try { repaint(); } catch (e) {} } }
    if (++tries < 4) setTimeout(check, tries === 1 ? 180 : 450);
  })();
}
W.__sxGuard = guard;
document.addEventListener('click', function (e) {
  try {
    var b = e.target && e.target.closest ? e.target.closest('button,a,[role=button]') : null; if (!b || W.__shSkip) return;
    var r = b.getBoundingClientRect();
    if (!(r.width > 0 && r.top > (W.innerHeight || 800) * 0.7)) return;
    if (String(b.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() === 'study') {
      S.screen = 'home'; S.classic = false; shActive(false); setTimeout(guard, 60);   // runs after studyhub.js has armed its repaint
    }
  } catch (err) {}
}, true);

/* ---------- Profile: the old "Study engine" card now opens the hub ---------- */
function retarget() {
  var m = document.getElementById('main'); if (!m) return;
  var bs = m.querySelectorAll('button');
  for (var i = 0; i < bs.length; i++) {
    var b = bs[i], t = String(b.textContent || '').replace(/\s+/g, ' ').trim();
    if (t === 'Open the Study engine' && !b.getAttribute('data-sx')) {
      b.setAttribute('data-sx', '1'); b.removeAttribute('onclick'); b.textContent = 'Open Study Hub';
      b.onclick = function (ev) { ev.preventDefault(); S.screen = 'home'; S.classic = false; keep = true; try { G('study'); } finally { keep = false; } };
      var card = b.parentNode, h = card && card.querySelectorAll ? card.querySelectorAll('div,h2,h3,span') : [];
      for (var j = 0; j < h.length; j++) { if (!h[j].children.length && String(h[j].textContent).trim() === 'Study engine') h[j].textContent = 'Study Hub'; }
    }
  }
}
var tq = 0;
try { new MutationObserver(function () { if (tq) return; tq = setTimeout(function () { tq = 0; retarget(); }, 120); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
})();
