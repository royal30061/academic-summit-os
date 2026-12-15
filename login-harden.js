/* Academic Summit - login-harden.js v33 final
   The login button shows "Signing in...", cannot be double-tapped, gives up after 20 s with a plain message,
   retries ONE time on a dropped connection, and explains the server's sign-in limit (429).
   Load after auth.js. Undo = remove the script tag. */
(function () {
  'use strict';
  var W = window, busy = false;
  if (W.__asLoginHarden || typeof W.doLogin !== 'function') return;
  W.__asLoginHarden = '33f';
  function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
  function isNet(e) { return !!e && (e.name === 'AuthRetryableFetchError' || /failed to fetch|load failed|networkerror|network request failed/i.test(e.message || '')); }
  function button() { return document.querySelector('#auth button[onclick="doLogin()"]'); }
  function setBusy(on) {
    busy = on; var b = button(); if (!b) return;
    if (on) { b.dataset.t = b.textContent; b.textContent = 'Signing in…'; } else if (b.dataset.t) b.textContent = b.dataset.t;
    b.disabled = on; b.style.opacity = on ? '0.6' : '';
  }
  function fail(msg, em, pw) {
    busy = false; authUI('login', msg);
    var a = document.getElementById('a-email'), p = document.getElementById('a-pass');
    if (a) a.value = em; if (p) p.value = pw;
  }
  function explain(e) {
    if (e.slow) return 'The server is taking too long. Wait one minute, then try again.';
    if (e.status === 429 || /rate limit/i.test(e.message || '')) return 'Too many sign-ins from this network right now. Wait one minute, then try again.';
    if (isNet(e) || e.status >= 500) return 'Could not reach the server. Check your connection, wait a few seconds, then try again.';
    return e.message || 'Sign-in failed. Try again.';
  }
  function attempt(em, pw) {
    return new Promise(function (done) {
      var t = setTimeout(function () { done({ error: { slow: true } }); }, W.__asLoginTimeout || 20000);
      sb.auth.signInWithPassword({ email: em, password: pw }).then(
        function (r) { clearTimeout(t); done(r); }, function (e) { clearTimeout(t); done({ error: e }); });
    });
  }
  W.doLogin = async function () {
    if (busy) return;
    var em = val('a-email').trim().toLowerCase(), pw = val('a-pass');
    if (!em || !pw) return authUI('login', 'Enter email and password.');
    setBusy(true);
    var r = await attempt(em, pw);
    if (r.error && isNet(r.error)) {
      await new Promise(function (d) { setTimeout(d, 1500 + Math.random() * 1500); });
      r = await attempt(em, pw);
    }
    if (r.error) return fail(explain(r.error), em, pw);
    sb.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', r.data.user.id).then(function () {});
    busy = false;
    boot(r.data.user);
  };
})();
