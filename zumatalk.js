/* Academic Summit - zumatalk.js v1: Zuma talks.
   When the student opens Zuma (the "?" button) he now explains the screen they are on, in plain words, using their REAL data
   (what is due, which course comes first and why, their CGPA), types it as a speech bubble, can read it aloud (off until the student
   taps Read aloud; the choice is remembered), and offers to do the next step for them. Once a day, on the Study screen, he can
   point out that something is due. Everything below the bubble (search, answers, Take me there) is zumaguide.js, unchanged.
   Needs zumaguide.js. Undo = drop this script tag. No network, no AI call, nothing leaves the phone. */
(function () {
'use strict';
var W = window;
if (W.__asZumaTalk) return; W.__asZumaTalk = '1';
if (typeof document === 'undefined') return;

function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
function sx(js, label) { return { label: label, js: js }; }

/* ---------- what Zuma says: pure function of the screen and the student's data (tested in tests/zumatalk.test.js) ---------- */
function explain(c, d) {
  d = d || {}; var hub = d.hub || null, lines = [], acts = [], name = d.name ? d.name + ', ' : '';
  if (c === 'study' && hub) {
    var cs = hub.courses || [];
    if (hub.screen === 'course' && hub.code) {
      var me = cs.filter(function (x) { return x.key === hub.code; })[0];
      if (me) {
        var tab = hub.tab || 'learn';
        if (tab === 'learn') {
          lines.push('This is the Learn tab for ' + me.code + '. The learning cycle has five steps: read, recall, explain, assess and revise. You can start at the beginning or jump to the part you need.');
          if (me.due) lines.push(plural(me.due, 'revision is', 'revisions are') + ' due here. Do those first.');
          else if (!me.has) lines.push('There are no notes for this course yet, so there is nothing to practise from. Open the Notes tab and add some.');
        } else if (tab === 'notes') {
          lines.push('Your notes for ' + me.code + ' live here. Paste them, or upload a PDF that has selectable text.');
          lines.push(me.has ? 'You have ' + me.words.toLocaleString() + ' words saved. Adding more makes the questions better.' : 'Nothing is saved yet. Pictures of text, like a scanned handout, cannot be read, so paste the words in that case.');
        } else if (tab === 'plan') {
          lines.push('Plan is for the topics in ' + me.code + '. List what the course covers, then mark each one not started, in progress or done. It keeps you honest about what is left.');
        } else if (tab === 'progress') {
          lines.push('Progress shows three things. Exposure is the time you spent studying. Recall is answering correctly. Mastery is getting it right again and again over several days, and that is the one that counts in an exam.');
          if (me.total) lines.push('For ' + me.code + ' you have recalled ' + me.recalled + ' of ' + me.total + ' questions so far.');
        }
        if (me.act && me.score >= 40 && tab !== 'learn') lines.push('When you are ready, the Next step button at the top will take you to the right place.');
        if (me.score >= 40) acts.push(sx("sxDo('" + me.key + "','" + me.act + "')", 'Start it for me'));
        return { lines: lines, actions: acts };
      }
    }
    if (!cs.length) {
      lines.push('You have not added any courses yet.', 'Tap Add or edit courses at the bottom of this screen. Once they are in, I will tell you every day what to do first, and why.');
      acts.push(sx('sxCourses()', 'Add my courses'));
      return { lines: lines, actions: acts };
    }
    var top = cs[0], urgent = top.score >= 40, why;
    if (urgent) {
      if (top.act === 'review') why = plural(top.due, 'revision is', 'revisions are') + ' due. A revision is a question you already learned, brought back just before you would forget it. Doing it now is the quickest way to make it stick.';
      else if (top.act === 'resume') why = 'you stopped in the middle of something: ' + top.resume + '. Finishing it is easier than starting again.';
      else if (top.act === 'notes') why = 'it has no notes yet. Paste your notes or upload a PDF, and I will build your practice from them.';
      else if (top.weak) why = 'you keep missing ' + plural(top.weak, 'concept', 'concepts') + '. Practising those is where your marks are hiding.';
      else why = 'your notes are saved but you have not practised yet. The first practice is what turns notes into memory.';
      lines.push(name.replace(/, $/, '') ? 'Here is what I see, ' + name.replace(/, $/, '') + '. ' + top.code + ' comes first because ' + why : top.code + ' comes first because ' + why);
      var more = cs.slice(1).filter(function (x) { return x.score >= 40; }).map(function (x) { return x.code; });
      if (more.length) lines.push('After that, ' + (more.length === 1 ? 'one more course needs' : more.length + ' more courses need') + ' you: ' + list(more.slice(0, 3)) + (more.length > 3 ? ' and others' : '') + '.');
      acts.push(sx("sxDo('" + top.key + "','" + top.act + "')", 'Start it for me'));
    } else {
      lines.push('Nothing is urgent right now. That is a good place to be.', 'A short practice in ' + top.code + ' keeps it fresh, or add notes for a course that has none.');
      acts.push(sx("sxDo('" + top.key + "','start')", 'Practise ' + top.code));
    }
    lines.push(hub.week > 0 ? 'This week you have studied ' + plural(hub.week, 'minute', 'minutes') + '.' : 'You have not logged any study time this week yet. Even fifteen minutes counts.');
    return { lines: lines, actions: acts };
  }
  if (c === 'attend') {
    lines.push('To mark attendance, type the 5 digit code your lecturer shows, scan their QR code, or use Nearby check-in in the Android app. The code only lasts about a minute, so be ready.');
    lines.push('Your lecturer\'s class has to match your level and department. A 200 level student cannot mark a 300 level class.');
    lines.push('If your location says unconfirmed, turn on precise location and try again. You are still counted present, and your lecturer sees the difference.');
    return { lines: lines, actions: [] };
  }
  if (c === 'results') {
    if (typeof d.cgpa === 'number' && isFinite(d.cgpa) && d.cgpa > 0) {
      lines.push('Your CGPA is ' + d.cgpa.toFixed(2) + ', worked out from the results you saved. Each grade is worth points, from 5 for an A down to 0 for an F, multiplied by the course units.');
      lines.push('Trajectory shows how each course moved it, and Target tells you what average you need next semester.');
    } else {
      lines.push('You have not saved any results yet, so I have nothing to work out your CGPA from.', 'Copy your results page from the school portal and paste it into Upload. Then I can show your trajectory and your risk honestly.');
      acts.push(sx("zgGo('upload')", 'Open Upload'));
    }
    return { lines: lines, actions: acts };
  }
  if (c === 'home') {
    lines.push('This is your Home. The green card shows your CGPA from the results you saved, and below it are the things that need you today.');
    lines.push('Study tells you which course to work on first and why. Attend is where you mark your class.');
    return { lines: lines, actions: [] };
  }
  lines.push('I can explain any screen in this app. Ask me a question below, or tap one of the questions and I will show you the steps.');
  return { lines: lines, actions: [] };
}

/* ---------- reading the live app ---------- */
function ctxName() { try { return (W.__zg && W.__zg.ctx && W.__zg.ctx()) || 'any'; } catch (e) { return 'any'; } }
function firstName() { try { return (((typeof U !== 'undefined' && U && (U.name || (U.profile && U.profile.name))) || '') + '').trim().split(/\s+/)[0] || ''; } catch (e) { return ''; } }
function data() {
  var d = { name: firstName(), hub: null, cgpa: null };
  try { if (typeof W.__sxInfo === 'function') d.hub = W.__sxInfo(); } catch (e) {}
  try { if (typeof cum === 'function') { var c = cum(); d.cgpa = c && c.g != null ? +c.g : null; } } catch (e) {}
  return d;
}

/* ---------- voice (off until the student taps Read aloud) ---------- */
var VKEY = 'as_zt_voice', speaking = false;
function canSpeak() { return !!(W.speechSynthesis && W.SpeechSynthesisUtterance); }
function pickVoice() {
  try { var vs = W.speechSynthesis.getVoices() || [], pref = ['en-NG', 'en-GB', 'en-US', 'en']; for (var i = 0; i < pref.length; i++) { var v = vs.filter(function (x) { return String(x.lang || '').replace('_', '-').indexOf(pref[i]) === 0; })[0]; if (v) return v; } } catch (e) {}
  return null;
}
function stopSpeech() { speaking = false; try { if (canSpeak()) W.speechSynthesis.cancel(); } catch (e) {} talkingOn(false); setBtn(); }
function speak(text) {
  if (!canSpeak() || !text) return false;
  try {
    W.speechSynthesis.cancel(); var u = new W.SpeechSynthesisUtterance(text), v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB';
    u.rate = 0.98; u.pitch = 1.05; u.onend = u.onerror = function () { speaking = false; talkingOn(false); setBtn(); };
    speaking = true; talkingOn(true); W.speechSynthesis.speak(u); setBtn(); return true;
  } catch (e) { return false; }
}
function pref() { try { return localStorage.getItem(VKEY) === '1'; } catch (e) { return false; } }
function setPref(on) { try { localStorage.setItem(VKEY, on ? '1' : '0'); } catch (e) {} }

/* ---------- the speech bubble ---------- */
var CUR = null, typer = 0;
function css() {
  if (document.getElementById('zt-css')) return;
  var s = document.createElement('style'); s.id = 'zt-css';
  s.textContent = '.zt-bub{position:relative;margin-top:10px;padding:12px 14px;border-radius:16px;background:var(--sub);border:1px solid var(--bd);font-size:14px;line-height:1.5;color:var(--tx)}' +
    '.zt-bub:before{content:"";position:absolute;left:22px;top:-7px;width:12px;height:12px;background:var(--sub);border-left:1px solid var(--bd);border-top:1px solid var(--bd);transform:rotate(45deg)}' +
    '.zt-bub p{margin:0 0 8px}.zt-bub p:last-child{margin:0}.zt-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.zt-row button{min-height:44px}' +
    '.zt-ico{width:18px;height:18px;vertical-align:-4px;margin-right:6px}' +
    '@keyframes zt-bob{from{transform:translateY(0)}to{transform:translateY(-3px)}}.zt-talk img,.zt-talk svg{animation:zt-bob .45s ease-in-out infinite alternate}' +
    '@media (prefers-reduced-motion:reduce){.zt-talk img,.zt-talk svg{animation:none}}' +
    '#zt-nudge{position:fixed;right:70px;bottom:calc(92px + env(safe-area-inset-bottom,0px));max-width:230px;z-index:9999;padding:10px 12px;border-radius:14px;background:var(--card);border:1px solid var(--bd);box-shadow:var(--sh);font-size:13px;line-height:1.4;color:var(--tx)}';
  document.head.appendChild(s);
}
var SPK = '<svg class="zt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7"/></svg>';
var STP = '<svg class="zt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function talkingOn(on) { var h = document.querySelector('#zg-panel > div'); if (h) h.classList[on ? 'add' : 'remove']('zt-talk'); }
function setBtn() { var b = document.getElementById('zt-voice'); if (b) b.innerHTML = (speaking ? STP + 'Stop' : SPK + 'Read aloud'); }
function plain() { return CUR ? CUR.lines.join(' ') : ''; }
function reduced() { try { return W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

function typeOut(lines, done) {
  var box = document.getElementById('zt-say'); if (!box) return;
  clearInterval(typer); box.innerHTML = ''; var li = 0, ci = 0, p = null;
  if (reduced()) { box.innerHTML = lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join(''); if (done) done(); return; }
  talkingOn(true);
  typer = setInterval(function () {
    if (!document.getElementById('zt-say')) { clearInterval(typer); return; }
    if (li >= lines.length) { clearInterval(typer); if (!speaking) talkingOn(false); if (done) done(); return; }
    if (!p) { p = document.createElement('p'); box.appendChild(p); }
    var step = Math.max(2, Math.ceil(lines[li].length / 60)); ci = Math.min(lines[li].length, ci + step); p.textContent = lines[li].slice(0, ci);
    if (ci >= lines[li].length) { li++; ci = 0; p = null; }
  }, 22);
}
W.ztSkip = function () { if (!CUR) return; clearInterval(typer); var b = document.getElementById('zt-say'); if (b) b.innerHTML = CUR.lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join(''); if (!speaking) talkingOn(false); };
W.ztVoice = function () { if (speaking) { stopSpeech(); setPref(false); return; } setPref(true); speak(plain()); };
W.ztDo = function (i) { var a = CUR && CUR.actions[i]; if (!a) return; stopSpeech(); try { W.zgClose(); } catch (e) {} setTimeout(function () { try { (new Function(a.js))(); } catch (e) { try { showToast('Could not do that: ' + (e && e.message || e), 'error'); } catch (x) {} } }, 120); };
W.ztExplain = function () {
  CUR = explain(ctxName(), data()); stopSpeech();
  var acts = document.getElementById('zt-acts');
  if (acts) acts.innerHTML = CUR.actions.map(function (a, i) { return '<button class="btn" onclick="ztDo(' + i + ')">' + esc(a.label) + '</button>'; }).join('');
  typeOut(CUR.lines);
  if (pref() && canSpeak()) speak(plain());
};

/* ---------- plug into the Zuma panel ---------- */
var zo = W.zgOpen;
if (typeof zo === 'function') {
  W.zgOpen = function () {
    zo.apply(this, arguments); css();
    try {
      var panel = document.getElementById('zg-panel'), form = panel && panel.querySelector('form'); if (!panel || !form || document.getElementById('zt-box')) return;
      var box = document.createElement('div'); box.id = 'zt-box';
      box.innerHTML = '<div id="zt-say" class="zt-bub" aria-live="polite" onclick="ztSkip()" style="min-height:44px"></div><div class="zt-row" id="zt-acts"></div>' +
        '<div class="zt-row"><button class="btn2" onclick="ztExplain()">Explain this screen again</button>' + (canSpeak() ? '<button class="btn2" id="zt-voice" onclick="ztVoice()">' + SPK + 'Read aloud</button>' : '') + '</div>';
      form.parentNode.insertBefore(box, form); W.ztExplain();
    } catch (e) {}
  };
  var zc = W.zgClose;
  W.zgClose = function () { clearInterval(typer); stopSpeech(); return zc && zc.apply(this, arguments); };
}

/* ---------- one gentle nudge a day on the Study screen when something is due ---------- */
function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function nudge() {
  try {
    if (document.getElementById('zg-panel') || document.getElementById('zt-nudge')) return;
    if (localStorage.getItem('as_zt_nudge') === today()) return;
    if (typeof view !== 'undefined' && view !== 'study') return;
    var h = typeof W.__sxInfo === 'function' ? W.__sxInfo() : null; if (!h || h.screen !== 'home' || !h.courses.length || h.courses[0].act !== 'review') return;
    var el = document.createElement('div'); el.id = 'zt-nudge'; el.setAttribute('role', 'status');
    el.innerHTML = '<b>' + esc(plural(h.courses[0].due, 'revision is', 'revisions are')) + ' due in ' + esc(h.courses[0].code) + '.</b> Tap the ? and I will explain.';
    document.body.appendChild(el); localStorage.setItem('as_zt_nudge', today());
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 9000);
    el.onclick = function () { if (el.parentNode) el.parentNode.removeChild(el); try { W.zgOpen(); } catch (e) {} };
  } catch (e) {}
}
setInterval(nudge, 4000);
W.__zt = { explain: explain, data: data };
})();
