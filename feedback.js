/* Academic Summit - feedback.js v1. Profile: "Send feedback". After a successful mark: a short question, at most once in 14 days.
   After a failed mark: "Tell us what happened". Admin screen: the inbox. Needs sql/33. Load after lecstart.js. */
(function () {
'use strict';
var W = window;
if (W.__fb || typeof sb === 'undefined' || !sb || !sb.rpc) return;
W.__fb = 1;
var APP = 'v25', MARK = { mark_attendance: 1, ble_mark: 1, qa_mark: 1 }, lastError = '';
var rpc0 = sb.rpc;
function call(n, a) { return Promise.resolve(rpc0.call(sb, n, a)); }
function $(id) { return document.getElementById(id); }
function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function me() { try { return U || {}; } catch (e) { return {}; } }
function screen() { try { return view; } catch (e) { return ''; } }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }

/* watch attendance results without sending any request twice */
sb.rpc = function (name) {
  var r = rpc0.apply(sb, arguments);
  if (!MARK[name]) return r;
  var p = Promise.resolve(r);
  p.then(function (x) {
    var d = (x && x.data) || {}, bad = x && x.error;
    if (bad && bad.__queued) return;
    if ((bad && !/already marked/i.test(String(bad.message || ''))) || (name === 'qa_mark' && !d.ok)) { lastError = String((bad && bad.message) || d.reason || 'failed').slice(0, 200); setTimeout(offer, 1500); }
    else { var o = $('fb-offer'); if (o) o.remove(); setTimeout(ask, 2500); }
  }, function () {});
  return p;
};

function box(html) {
  close();
  var o = document.createElement('div'); o.id = 'fb-box';
  o.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center';
  o.innerHTML = '<div class="card p-5 space-y-3" style="width:100%;max-width:460px;max-height:85%;overflow:auto">' + html + '</div>';
  document.body.appendChild(o);
}
function close() { var o = $('fb-box'); if (o) o.remove(); }
W.fbClose = close;

var mood = '';
W.fbPick = function (m) {
  mood = m;
  document.querySelectorAll('#fb-box [data-m]').forEach(function (b) { b.className = (b.getAttribute('data-m') === m ? 'btn' : 'btn2') + ' flex-1'; });
  var more = $('fb-more'); if (more) more.style.display = '';
};
W.fbOpen = function (start, title) {
  var full = !title;
  box('<div class="font-extrabold">' + E(title || 'Send feedback') + '</div><div class="flex gap-2">' +
    (full ? ['smooth', 'okay', 'problem', 'idea'] : ['smooth', 'okay', 'problem']).map(function (m) { return '<button class="btn2 flex-1" data-m="' + m + '" onclick="fbPick(\'' + m + '\')">' + m.charAt(0).toUpperCase() + m.slice(1) + '</button>'; }).join('') +
    '</div><div id="fb-more" class="space-y-3" style="display:none"><textarea id="fb-text" class="inp" rows="3" maxlength="1000" placeholder="Tell us more (optional)"></textarea>' +
    '<label class="flex items-center gap-2 text-xs"><input type="checkbox" id="fb-anon"> Do not show my name to the admin</label>' +
    '<button class="btn w-full" id="fb-send" onclick="fbSend()">Send</button></div>' +
    '<button class="btn2 w-full" onclick="fbClose()">' + (full ? 'Close' : 'Not now') + '</button><div id="fb-mine" class="space-y-2"></div>');
  mood = ''; if (start) W.fbPick(start);
  if (full) call('my_feedback').then(function (r) {
    var m = $('fb-mine'); if (!m || r.error || !r.data || !r.data.length) return;
    m.innerHTML = '<div class="font-extrabold text-sm">Your messages</div>' + r.data.map(function (f) {
      return '<div class="text-xs"><b>' + E(f.mood) + '</b> ' + E(f.message) + (f.reply ? '<div style="color:#059669">Reply: ' + E(f.reply) + '</div>' : '') + '</div>';
    }).join('');
  });
};
W.fbSend = function () {
  if (!mood) return;
  var b = $('fb-send'); b.disabled = true;
  call('send_feedback', { p_mood: mood, p_message: $('fb-text').value.trim(), p_anon: $('fb-anon').checked,
    p_context: { app: APP, screen: screen(), online: navigator.onLine, android: !!W.Capacitor, error: mood === 'problem' ? lastError : '' } })
    .then(function (r) {
      if (r.error) { b.disabled = false; return toast(/limit/i.test(r.error.message) ? 'You have sent 3 messages today. Try again tomorrow.' : 'Not sent. Check your connection and try again.', 'error'); }
      close(); toast('Sent. Thank you.');
    }, function () { b.disabled = false; toast('Not sent. Check your connection and try again.', 'error'); });
};
function ask() {
  if (me().role === 'lecturer' || $('fb-box')) return;
  var k = 'as_fb_asked';
  try { if (Date.now() - (+localStorage.getItem(k) || 0) < 14 * 864e5) return; localStorage.setItem(k, String(Date.now())); } catch (e) { return; }
  W.fbOpen('', 'How was marking attendance?');
}
function offer() {
  if ($('fb-offer') || $('fb-box')) return;
  var b = document.createElement('button'); b.id = 'fb-offer'; b.className = 'btn2'; b.textContent = 'Tell us what happened';
  b.style.cssText = 'position:fixed;right:14px;bottom:92px;z-index:9000';
  b.onclick = function () { b.remove(); W.fbOpen('problem'); };
  document.body.appendChild(b); setTimeout(function () { b.remove(); }, 12000);
}

var FILTER = '';
function inbox() {
  var c = $('fb-inbox'); if (!c) return;
  call('admin_feedback', { p_mood: FILTER || null }).then(function (r) {
    if (r.error) { c.innerHTML = '<div class="text-xs">Feedback inbox needs sql/33 and an admin account.</div>'; return; }
    var rows = r.data || [];
    c.innerHTML = '<div class="font-extrabold">Feedback</div><div class="flex gap-2">' + [['', 'All'], ['problem', 'Problem'], ['idea', 'Idea'], ['smooth', 'Praise']].map(function (f) {
      return '<button class="' + (FILTER === f[0] ? 'btn' : 'btn2') + ' flex-1 text-xs" onclick="fbFilter(\'' + f[0] + '\')">' + f[1] + '</button>'; }).join('') + '</div>' +
      (rows.length ? rows.map(function (f) {
        var x = f.context || {}, id = Number(f.id);
        return '<div class="text-xs space-y-2" style="border-top:1px solid var(--bd,#cdd4db);padding-top:8px"><div><b>' + E(f.status) + ' | ' + E(f.mood) + '</b> | ' + E(f.who || 'Name hidden') + '</div><div>' + E(f.message || '(no text)') + '</div>' +
          '<div style="color:var(--mut)">' + E([new Date(f.created_at).toLocaleString(), x.app, x.screen, x.online === false ? 'offline' : '', x.error].filter(Boolean).join(' | ')) + '</div>' +
          (f.reply ? '<div>Reply: ' + E(f.reply) + '</div>' : '') + '<div class="flex gap-2"><button class="btn2 flex-1" onclick="fbMark(' + id + ',\'seen\')">Seen</button><button class="btn2 flex-1" onclick="fbMark(' + id + ',\'done\')">Done</button><button class="btn2 flex-1" onclick="fbReply(' + id + ')">Reply</button></div></div>';
      }).join('') : '<div class="text-xs">Nothing here yet.</div>');
  });
}
function update(id, status, reply) { call('admin_feedback_update', { p_id: id, p_status: status, p_reply: reply }).then(function (r) { if (r.error) return toast(r.error.message, 'error'); inbox(); }); }
W.fbFilter = function (f) { FILTER = f; inbox(); };
W.fbMark = function (id, s) { update(id, s, null); };
W.fbReply = function (id) { var t = prompt('Your reply'); if (t && t.trim()) update(id, 'done', t.trim()); };

setInterval(function () {
  var m = $('main'), v = screen(); if (!m || !m.firstElementChild || !me().name) return;
  if (v === 'prof' && !$('fb-entry')) { var b = document.createElement('button'); b.id = 'fb-entry'; b.className = 'btn2 w-full'; b.style.marginTop = '14px'; b.textContent = 'Send feedback'; b.onclick = function () { W.fbOpen(); }; m.appendChild(b); }
  if (v === 'admin' && !$('fb-inbox')) { var c = document.createElement('div'); c.id = 'fb-inbox'; c.className = 'card p-5 space-y-3'; c.style.marginBottom = '14px'; m.prepend(c); inbox(); }
}, 700);
})();
