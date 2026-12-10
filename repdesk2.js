/* Academic Summit - repdesk2.js v1: class rep runs check-in from the rep's own phone (needs sql/30).
   When the lecturer has switched "Let class rep run check-in" ON for the course:
     - the rep's Re-issue button issues a new code at once (no approval),
     - a "Nearby check-in" control starts/stops the Bluetooth beacon on the REP'S phone (Android app).
   When it is OFF nothing changes: the old one-request, lecturer-approves flow stays. Undo = drop the script tag. */
(function () {
'use strict';
if (window.__asRepDesk2) return; window.__asRepDesk2 = '1';
var W = window, ST = {}, ACTIVE = null;   // ST[sid] = { at, allowed, ble }

function client() { try { if (typeof sb !== 'undefined' && sb && sb.rpc) return sb; } catch (e) {} return null; }
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
function inRepView() { try { return view === 'rep'; } catch (e) { return false; } }
function status(sid, force) {
  var c = client(); if (!c || !sid) return Promise.resolve({ allowed: false, ble: 'off' });
  var s = ST[sid]; if (!force && s && Date.now() - s.at < 6000) return Promise.resolve(s);
  return Promise.resolve(c.rpc('rep_delegation_status', { p_session_id: sid })).then(function (r) {
    var d = (r && !r.error && r.data) || {};
    ST[sid] = { at: Date.now(), allowed: !!d.allowed, ble: d.ble || 'off' };
    return ST[sid];
  }, function () { return { allowed: false, ble: 'off' }; });
}

/* 1. Re-issue: free when delegated, otherwise the old request flow */
var prevReissue = W.repReissue;
W.repReissue = function (i) {
  var card = document.getElementById('rc-' + i), sid = card && card.dataset.sid;
  if (!sid) return prevReissue && prevReissue.apply(this, arguments);
  var args = arguments, self = this;
  status(sid, true).then(function (st) {
    if (!st.allowed) return prevReissue && prevReissue.apply(self, args);
    Promise.resolve(client().rpc('rep_issue_code', { p_session: sid })).then(function (r) {
      if (r && r.error) return toast(r.error.message, 'error');
      toast('New code ' + r.data + ' is live');
      try { if (typeof W.go === 'function' && inRepView()) W.go('rep'); } catch (e) {}
    });
  });
};

/* the old approval gate must not relabel the button while delegation is on */
function wrapRpc() {
  var c = client(); if (!c || c.__asRepDesk2) return; c.__asRepDesk2 = 1;
  var orig = c.rpc;
  c.rpc = function (name, args) {
    if (name === 'rep_reissue_status' && args) {
      var s = ST[args.p_session_id];
      if (s && s.allowed && Date.now() - s.at < 30000) return Promise.resolve({ data: 'none', error: null });
    }
    return orig.apply(c, arguments);
  };
}

/* 2. Bluetooth on the rep's phone */
function bleHere() { try { return !!(W.ASBle && W.ASBle.available && W.ASBle.available() && W.ASBleRepStart); } catch (e) { return false; } }
W.repBleToggle = function (i) {
  var card = document.getElementById('rc-' + i), sid = card && card.dataset.sid; if (!sid) return;
  if (ACTIVE === sid) { try { W.ASBleLecturerStop(); } catch (e) {} ACTIVE = null; paint(); return; }
  status(sid, true).then(function (st) {
    if (!st.allowed) return toast('Your lecturer has not allowed class reps to run check-in for this class.', 'error');
    if (st.ble === 'other') return toast('Bluetooth is already running on another phone for this class.', 'error');
    Promise.resolve(W.ASBleRepStart(sid)).then(function (ok) {
      if (!ok) return toast('Nearby check-in is not available on this phone. Use the code.', 'error');
      ACTIVE = sid; toast('Nearby check-in is on. Walk around the hall with your phone.'); paint();
    });
  });
};
W.repBleExtend = function (i) {
  var card = document.getElementById('rc-' + i), sid = card && card.dataset.sid; if (!sid || ACTIVE !== sid) return;
  Promise.resolve(W.ASBleReopenWindow()).then(function (u) { toast(u ? 'Check-in is open for 2 more minutes.' : 'Could not open check-in. Ask your lecturer.', u ? undefined : 'error'); });
};

function paint() {
  if (!inRepView()) { return; }
  wrapRpc();
  Array.prototype.forEach.call(document.querySelectorAll('#rep-root [id^="rc-"]'), function (card) {
    var sid = card.dataset.sid, idx = card.id.slice(3);
    var box = card.querySelector('.rc-deleg');
    if (!sid) { if (box) box.remove(); return; }
    status(sid, false).then(function (st) {
      var el = card.querySelector('.rc-deleg');
      if (!st.allowed) { if (el) el.remove(); if (ACTIVE === sid) { try { W.ASBleLecturerStop(); } catch (e) {} ACTIVE = null; } return; }
      var mine = ACTIVE === sid, other = st.ble === 'other';
      var html = '<div class="p-4 rounded-2xl space-y-2" style="background:var(--sub)"><div class="lbl">Your lecturer lets you run check-in</div>' +
        '<p class="text-[11px] text-slate-500">Re-issue gives a new code at once. ' + (bleHere() ? 'Nearby check-in uses YOUR phone: students close to you can mark without typing the code.' : 'Nearby check-in works in the Android app. Students use the code.') + '</p>' +
        (bleHere() ? (other ? '<div class="text-xs font-bold" style="color:#d97706">Bluetooth is running on another phone for this class.</div>'
          : '<div class="flex gap-2"><button class="btn ' + (mine ? 'btn2 ' : '') + 'flex-1" onclick="repBleToggle(' + idx + ')">' + (mine ? 'Stop Nearby check-in' : 'Start Nearby check-in') + '</button>' +
            (mine ? '<button class="btn2 flex-1" onclick="repBleExtend(' + idx + ')">Open 2 min</button>' : '') + '</div>') : '') + '</div>';
      if (!el) { el = document.createElement('div'); el.className = 'rc-deleg'; var live = card.querySelector('.rc-live'); if (live && live.nextSibling) card.insertBefore(el, live.nextSibling); else card.appendChild(el); }
      if (el.getAttribute('data-h') !== html) { el.innerHTML = html; el.setAttribute('data-h', html); }
    });
  });
}
setInterval(paint, 2500);
var g0 = W.go;
W.go = function (v) { var r = g0.apply(this, arguments); if (v !== 'rep' && ACTIVE) { /* keep broadcasting while the rep looks at other screens */ } if (v === 'rep') setTimeout(paint, 700); return r; };
})();
