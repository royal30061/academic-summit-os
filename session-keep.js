/* Academic Summit - session-keep.js v2: stay signed in on the phone and on the web.
   v2: also a "Keep me signed in on this device" tick on the sign-in form (on by default), and it cooperates with the older v20-style restore flags.
   v1:
   Problem: after a few hours the saved login token has expired and must be refreshed over the network at app start.
   On slow or briefly offline mobile data that refresh failed or took more than 3.5 s, and the app showed the sign-in screen even
   though the phone still held a valid saved login.
   What this does:
     1. The first getSession() at start retries up to 3 more times (2 s, 4 s, 8 s) when the failure is a NETWORK failure and a saved login exists.
        A rejected login (revoked or invalid) is NOT retried: that one correctly goes to sign-in.
     2. If the network never answers, the app shows "No connection - you are still signed in" with Retry, never the password screen.
     3. native-boot's 3.5 s / 6 s / 9 s sign-in watchdogs wait while a saved login is being restored (up to 30 s).
     4. When the app comes back to the front, the token refresh timer is restarted (Android pauses timers in the background).
   The last restore failure is kept in localStorage as_restore_err (shown on the Retry screen) so a screenshot tells us the cause.
   Undo = drop the script tag. */
(function () {
'use strict';
if (window.__asKeep) return; window.__asKeep = '1';
var W = window, T0 = Date.now();
function stored() {
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (/^sb-.+-auth-token$/.test(k)) { var v = JSON.parse(localStorage.getItem(k) || 'null'); if (v && v.refresh_token && v.user) return v; }
    }
  } catch (e) {}
  return null;
}
W.__asStored = stored;
W.__asRestoring = function () { return Date.now() - T0 < 30000 && !!stored() && !W.__asRestored; };
W.AS_sessionKeep = { hasToken: function () { return !!stored(); }, isRestoring: function () { return W.__asRestoring(); } };   /* same names the v20 patch of native-boot looks for */
Object.defineProperty(W, '__asRestoringSession', { configurable: true, get: function () { return W.__asRestoring(); } });
Object.defineProperty(W, '__asRestoreDeadline', { configurable: true, get: function () { return T0 + 30000; } });
function isNet(e) { var m = String((e && e.message) || '') + ' ' + String((e && e.name) || ''); return /AuthRetryableFetchError|failed to fetch|network|timed? ?out|timeout|load failed/i.test(m) || (e && e.status === 0); }
function remember(e) { try { localStorage.setItem('as_restore_err', JSON.stringify({ at: Date.now(), name: e && e.name, msg: String((e && e.message) || e).slice(0, 160) })); } catch (x) {} }
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
var BASE = function () { return W.__asKeepDelay || 2000; };

function wrap() {
  var c; try { c = sb; } catch (e) { return false; }
  if (!c || !c.auth || typeof c.auth.getSession !== 'function') return false;
  if (c.auth.__asKeep) return true; c.auth.__asKeep = 1;
  var orig = c.auth.getSession.bind(c.auth), first = true;
  c.auth.getSession = function () {
    if (!first) return orig();                    // later calls (data requests) must stay fast
    first = false;
    function attempt(n) {
      return orig().then(function (r) {
        if (r && r.data && r.data.session) { W.__asRestored = true; return r; }
        var err = r && r.error;
        if (err) {
          remember(err);
          if (isNet(err) && stored()) { if (n < 3) return wait(BASE() * Math.pow(2, n)).then(function () { return attempt(n + 1); }); err.__asKeep = true; }
        }
        return r;
      }, function (e) {
        remember(e);
        if (isNet(e) && stored()) { if (n < 3) return wait(BASE() * Math.pow(2, n)).then(function () { return attempt(n + 1); }); e.__asKeep = true; }
        throw e;
      });
    }
    return attempt(0);
  };
  return true;
}

W.asKeepScreen = function () {
  var a = document.getElementById('auth'); if (!a) return;
  var app = document.getElementById('app'); if (app) app.classList.add('hidden');
  ['splash', 'as-splash'].forEach(function (id) { var s = document.getElementById(id); if (s) s.remove(); });
  a.classList.remove('hidden');
  var d = ''; try { var e = JSON.parse(localStorage.getItem('as_restore_err') || 'null'); if (e) d = (e.name || '') + ' ' + (e.msg || ''); } catch (x) {}
  d = d.replace(/[<>&]/g, '');
  a.innerHTML = '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#021812;font:14px/1.5 system-ui,sans-serif;box-sizing:border-box">' +
    '<div style="width:100%;max-width:380px;background:#07271d;border:1px solid #0d3f2e;border-radius:18px;padding:22px;color:#e7fff5;box-sizing:border-box">' +
    '<div style="font-size:20px;font-weight:800;margin-bottom:6px">Academic Summit</div>' +
    '<div style="color:#8fb8a9;font-size:13px;margin-bottom:14px">No connection right now. You are still signed in on this phone, so you do not need your password. Check your data or Wi-Fi, then tap Retry.</div>' +
    '<button id="ask-retry" style="display:block;width:100%;padding:13px;border-radius:14px;border:none;background:linear-gradient(135deg,#059669,#10b981);color:#fff;font-weight:800;font-size:15px;cursor:pointer">Retry</button>' +
    (d ? '<div style="color:#56616b;font-size:10px;margin-top:12px;word-break:break-word">' + d + '</div>' : '') + '</div></div>';
  var b = document.getElementById('ask-retry'); if (b) b.onclick = function () { location.reload(); };
  W.addEventListener('online', function () { location.reload(); }, { once: true });
};

function resume() { try { sb.auth.startAutoRefresh(); } catch (e) {} }
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') resume(); });
try { var App = W.Capacitor && W.Capacitor.Plugins && W.Capacitor.Plugins.App; if (App && App.addListener) App.addListener('appStateChange', function (s) { if (s && s.isActive) resume(); }); } catch (e) {}

// last resort: a saved login but nothing on screen after 32 s -> Retry screen, never a password prompt
setTimeout(function () {
  try {
    if (!stored()) return;
    var app = document.getElementById('app'), a = document.getElementById('auth');
    var shown = app && !app.classList.contains('hidden');
    var authUp = a && Array.prototype.some.call(a.querySelectorAll('input,button'), function (n) { return n.offsetWidth || n.offsetHeight; });
    if (!shown && !authUp) W.asKeepScreen();
  } catch (e) {}
}, 32000);

/* ---- keep me signed in (default ON). Off = the saved login is cleared when the app or browser tab is closed ---- */
function keepOn() { try { return localStorage.getItem('as_keep') !== '0'; } catch (e) { return true; } }
(function launchRule() {
  try {
    if (!keepOn() && !sessionStorage.getItem('as_live')) {
      for (var i = localStorage.length - 1; i >= 0; i--) { var k = localStorage.key(i); if (k && /^sb-.+-auth-token$/.test(k)) localStorage.removeItem(k); }
    }
    sessionStorage.setItem('as_live', '1');
  } catch (e) {}
})();
function addTick() {
  try {
    var pass = document.getElementById('a-pass'); if (!pass || document.getElementById('as-keep')) return;
    var box = pass.parentNode; if (!box) return;
    var lab = document.createElement('label'); lab.style.cssText = 'display:flex;align-items:center;gap:10px;margin-top:10px;font-size:13px;line-height:1.3;color:inherit;cursor:pointer;min-height:44px';
    lab.innerHTML = '<input type="checkbox" id="as-keep" style="width:20px;height:20px;accent-color:#059669"><span>Keep me signed in on this device</span>';
    box.appendChild(lab); var c = document.getElementById('as-keep'); c.checked = keepOn();
    c.addEventListener('change', function () { try { localStorage.setItem('as_keep', c.checked ? '1' : '0'); } catch (e) {} });
  } catch (e) {}
}
try { new MutationObserver(addTick).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
addTick();

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrap);   /* registered before startSession's listener, so the wrap is in place first */
if (!wrap()) { var n = 0, t = setInterval(function () { if (wrap() || ++n > 80) clearInterval(t); }, 50); }
})();
