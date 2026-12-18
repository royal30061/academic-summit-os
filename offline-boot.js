/* Academic Summit - offline-boot.js v1: the app opens and stays signed in with no connection.
   Problem seen on a phone: opening the app with no network showed the splash for ~30 s (the login token needs a refresh over the network,
   and supabase-js keeps retrying), then the sign-in screen; after the network came back the student had to sign in again.
   What this does (loads right after session-keep.js):
     1. No connection: getSession() answers at once with the saved sign-in, so the app opens on the saved data. Check-ins made now are
        queued by offline-send.js and sent later.
     2. Slow connection at start: the app opens after 5 seconds on the saved sign-in while the token refresh keeps going in the background.
     3. When the connection comes back: if a sign-in screen got shown while a saved sign-in exists, the page reloads once and restores it;
        otherwise the token is refreshed quietly.
     4. If the server later says the saved sign-in is really finished (signed out / revoked), the sign-in screen is shown once.
   Undo = drop the script tag. */
(function () {
'use strict';
var W = window;
if (W.__asOfflineBoot) return; W.__asOfflineBoot = '1';
var optimistic = false;
function stored() { try { return W.__asStored ? W.__asStored() : null; } catch (e) { return null; } }
function sessionOf(v) {
  if (!v || !v.user) return null;
  return { access_token: v.access_token, refresh_token: v.refresh_token, expires_at: v.expires_at, expires_in: v.expires_in, token_type: v.token_type || 'bearer', user: v.user };
}
function wrap() {
  var c; try { c = sb; } catch (e) { return false; }
  if (!c || !c.auth || typeof c.auth.getSession !== 'function') return false;
  if (c.auth.__asOB) return true; c.auth.__asOB = 1;
  var inner = c.auth.getSession.bind(c.auth), started = false, settled = false;
  function done() { settled = true; }
  c.auth.getSession = function () {
    var s = sessionOf(stored());
    if (s && navigator.onLine === false) { optimistic = true; return Promise.resolve({ data: { session: s }, error: null }); }
    if (!started) {
      started = true;
      var p = inner(); p.then(done, done);
      if (s) {
        return Promise.race([
          p,
          new Promise(function (res) { setTimeout(function () { optimistic = true; res({ data: { session: s }, error: null }); }, 5000); })
        ]);
      }
      return p;
    }
    // while the first (slow) token refresh is still running, data requests must not queue behind it
    if (!settled && s) { optimistic = true; return Promise.resolve({ data: { session: s }, error: null }); }
    return inner();
  };
  try {
    c.auth.onAuthStateChange(function (ev) {
      if (ev === 'SIGNED_OUT' && optimistic && !W.__asLoggingOut) {
        optimistic = false;
        try { authUI('login', 'Your sign-in has ended. Please sign in again.'); } catch (e) {}
      }
      if (ev === 'TOKEN_REFRESHED' || ev === 'SIGNED_IN') optimistic = false;
    });
  } catch (e) {}
  return true;
}
function loginShowing() {
  var a = document.getElementById('auth');
  return !!(a && a.offsetHeight > 0 && /Enter Campus Portal/i.test(a.innerText || ''));
}
W.addEventListener('online', function () {
  setTimeout(function () {
    if (!stored()) return;
    try {
      if (loginShowing()) {
        var n = +(sessionStorage.getItem('as_ob_reload') || 0);
        if (n < 2) { sessionStorage.setItem('as_ob_reload', String(n + 1)); location.reload(); }
        return;
      }
      sb.auth.getSession();
    } catch (e) {}
  }, 800);
});
if (!wrap()) { var n = 0, t = setInterval(function () { if (wrap() || ++n > 80) clearInterval(t); }, 25); }
})();
