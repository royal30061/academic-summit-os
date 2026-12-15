/* Academic Summit - lecstart.js v1: the lecturer Attendance screen in three plain steps.
   idle: one "Start a class" button. form: course, level, topic. live: the code and the number present.
   Nothing is removed or rebuilt: the same fields and buttons are shown or hidden. Extras sit under "More options".
   Load LAST. */
(function () {
'use strict';
var W = window;
if (W.__lecStart || typeof LECTURER_VIEWS === 'undefined' || !LECTURER_VIEWS.home) return;
W.__lecStart = 1;
var form = false, more = false, done = null;
var st = document.createElement('style');
st.textContent = [
  '#qa-chip{display:none!important}',
  '.ls-root{display:flex;flex-direction:column;gap:14px}.ls-root>*{margin:0!important;order:1}',
  '.ls-root>.ls-start{order:2}.ls-root>.ls-console{order:3}.ls-root>.ls-subs{order:4}.ls-root>.ls-bar{order:5}',
  '.ls-root>.ls-qr,.ls-root>#lu-panel{order:6}',
  '.ls-big{min-height:96px;font-size:1.25rem}.ls-go{min-height:56px;font-size:1.05rem}',
  '.ls-root:not([data-ls=idle])>.ls-start{display:none}',
  '.ls-root[data-ls=idle]>.ls-console,.ls-root:not([data-ls=live])>.ls-subs,.ls-root:not([data-ls=live]) #live-panel{display:none!important}',
  '.ls-root:not([data-ls=live]) .ls-otp,.ls-root:not([data-ls=form]) .ls-fields,.ls-root:not([data-ls=form]) .ls-console button[onclick="startAttendanceSession()"]{display:none!important}',
  '.ls-root:not([data-ls=form]) .ls-back{display:none}.ls-root:not([data-ls=live]) .ls-again{display:none}',
  '.ls-root:not(.ls-more)>.ls-qr,.ls-root:not(.ls-more)>#lu-panel,.ls-root:not(.ls-more)~#lec-extras,.ls-root:not(.ls-more) #as-ble-ctl,.ls-root:not(.ls-more) #att-rad-box{display:none!important}'
].join('\n');
document.head.appendChild(st);

function live() {
  try { var s = typeof liveGet === 'function' ? liveGet() : null; return s && s.id && s.id !== done && Date.now() < s.end + 3 * 3600 * 1000 ? s : null; } catch (e) { return null; }
}
function levelKey() { try { return 'as_lec_level_' + uid; } catch (e) { return 'as_lec_level'; } }
function state() { return live() ? 'live' : form ? 'form' : 'idle'; }
function waiting() {
  var q = document.getElementById('lq-count'), r = document.getElementById('as-reissue-box');
  return !!((q && /[1-9]/.test(q.textContent)) || (r && r.querySelector('button')));
}
function sync() {
  var root = document.querySelector('#main .ls-root'); if (!root) return;
  var s = state();
  if (root.getAttribute('data-ls') !== s) root.setAttribute('data-ls', s);
  root.classList.toggle('ls-more', more);
  var lv = document.getElementById('lec-level');
  if (lv) {
    if (live()) { if (lv.value) try { localStorage.setItem(levelKey(), lv.value); } catch (e) {} }
    else if (!lv.value && !lv.getAttribute('data-ls')) { try { lv.value = localStorage.getItem(levelKey()) || ''; } catch (e) {} lv.setAttribute('data-ls', '1'); }
  }
  var b = root.querySelector('.ls-moreb'), t = (more ? 'Hide options' : 'More options') + (!more && waiting() ? ' (rep request waiting)' : '');
  if (b && b.textContent !== t) b.textContent = t;
}
function locRow() {
  var gen = document.querySelector('#main .ls-console button[onclick="startAttendanceSession()"]');
  if (!gen || !W.__asLecLoc) return;
  W.__asLecLoc().then(function (s) {
    var off = false; try { off = localStorage.getItem('as_lec_loc') === 'off'; } catch (e) {}
    if (s.geo && !(s.optional && off) && W.__asGeo) W.__asGeo.prewarm();   // start finding the position while the form is filled
    var row = document.getElementById('ls-loc');
    if (!(s.geo && s.optional)) { if (row) row.remove(); return; }
    if (row || !gen.isConnected) return;
    row = document.createElement('label'); row.id = 'ls-loc'; row.className = 'flex items-center gap-2 text-sm ls-fields';
    row.innerHTML = '<input type="checkbox"' + (off ? '' : ' checked') + '> Only students near me can mark (uses location)';
    row.firstChild.onchange = function () { try { localStorage.setItem('as_lec_loc', this.checked ? 'on' : 'off'); } catch (e) {} if (this.checked && W.__asGeo) W.__asGeo.prewarm(); };
    gen.parentElement.insertBefore(row, gen);
  });
}
W.lsStart = function () { form = true; sync(); locRow(); };
W.lsBack = function () { form = false; sync(); };
W.lsAgain = function () { var s = live(); if (s) done = s.id; form = true; sync(); locRow(); };
W.lsMore = function () { more = !more; sync(); };

var base = LECTURER_VIEWS.home;
LECTURER_VIEWS.home = function () {
  var html = base.apply(this, arguments);
  try {
    var box = document.createElement('div'); box.innerHTML = html;
    var root = box.firstElementChild, gen = root && root.querySelector('button[onclick="startAttendanceSession()"]');
    if (!gen) return html;
    var card = gen.parentElement, fields = card.querySelector('#lec-course'), otp = card.querySelector('#otp-display'), subs = root.querySelector('#sub-count');
    while (fields && fields.parentElement !== card) fields = fields.parentElement;
    root.classList.add('ls-root'); root.setAttribute('data-ls', state()); if (more) root.classList.add('ls-more');
    card.classList.add('ls-console'); if (fields) fields.classList.add('ls-fields'); if (otp) otp.parentElement.classList.add('ls-otp');
    while (subs && subs.parentElement !== root) subs = subs.parentElement; if (subs) subs.classList.add('ls-subs');
    var h1 = root.querySelector('h1');
    if (h1) { h1.textContent = 'Attendance'; if (h1.nextElementSibling) h1.nextElementSibling.textContent = ''; }
    gen.textContent = 'Show the code'; gen.classList.add('ls-go');
    gen.insertAdjacentHTML('afterend', '<button type="button" class="btn2 w-full ls-back" onclick="lsBack()">Back</button>');
    var re = card.querySelector('button[onclick="reissueCode()"]'); if (re) re.textContent = 'Add more time (same code)';
    var lp = card.querySelector('#live-panel');
    if (lp) lp.insertAdjacentHTML('beforeend', '<button type="button" class="btn2 w-full ls-again" onclick="lsAgain()">Start another class</button>');
    root.insertAdjacentHTML('beforeend',
      '<button type="button" class="btn w-full ls-big ls-start" onclick="lsStart()">Start a class</button>' +
      '<div class="ls-bar"><button type="button" class="btn2 w-full ls-moreb" onclick="lsMore()">' + (more ? 'Hide options' : 'More options') + '</button></div>' +
      '<button type="button" class="btn2 w-full ls-qr" onclick="go(\'qrl\')">Take attendance with a QR code</button>');
    return box.innerHTML;
  } catch (e) { try { console.error('lecstart', e); } catch (_) {} return html; }
};
setInterval(sync, 400);
})();
