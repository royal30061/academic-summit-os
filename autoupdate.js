/* Academic Summit - autoupdate.js v1: tells the student when a newer version of the app is ready, instead of leaving an old page on screen.
   Why: to be fast on slow networks the app shows its saved page first and downloads the new one for the NEXT visit, so after every update
   people kept seeing the old screens until they opened the app twice.
   What it does: while online and on screen it looks (at most every 10 minutes) at the live page; if the live page uses newer script versions
   than the page on screen, a green bar appears: "A new version is ready. Tap to update". Tapping loads the new version at once
   (nothing is lost: saved data and queued check-ins stay on the phone). Nothing is shown when there is no update, or offline.
   Undo = drop the script tag. */
(function () {
'use strict';
var W = window;
if (W.__asAutoUpdate) return; W.__asAutoUpdate = '1';
var last = 0, ready = false;
function relative(s) { return !/^https?:|^\/\//i.test(s || ''); }
function listFromHtml(html) {
  var out = {}, re = /<script[^>]*\bsrc="([^"]+)"/g, m;
  while ((m = re.exec(html))) { if (relative(m[1])) out[m[1].split('?')[0]] = m[1]; }
  return out;
}
function listFromDom() {
  var out = {};
  [].forEach.call(document.querySelectorAll('script[src]'), function (s) { var a = s.getAttribute('src') || ''; if (relative(a)) out[a.split('?')[0]] = a; });
  return out;
}
function pill() {
  if (document.getElementById('as-upd') || !document.body) return;
  var b = document.createElement('button'); b.id = 'as-upd'; b.type = 'button';
  b.textContent = 'A new version is ready. Tap to update';
  b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 78px);z-index:59;border:0;border-radius:14px;padding:11px 14px;font-weight:800;font-size:13px;color:#fff;background:#047857;box-shadow:0 6px 18px rgba(0,0,0,.3)';
  b.onclick = function () { b.textContent = 'Updating...'; location.replace(location.pathname + '?u=' + Date.now()); };
  document.body.appendChild(b);
}
function check(force) {
  if (ready || navigator.onLine === false || document.hidden) return;
  if (!force && Date.now() - last < 600000) return;
  last = Date.now();
  fetch('/index.html?chk=1', { cache: 'no-store' }).then(function (r) { return r && r.ok ? r.text() : ''; }).then(function (html) {
    if (!html) return;
    var fresh = listFromHtml(html), dom = listFromDom(), diff = false;
    Object.keys(fresh).forEach(function (n) { if (dom[n] !== fresh[n]) diff = true; });
    if (diff) { ready = true; pill(); }
  }).catch(function () {});
}
W.__asUpd = { check: function () { check(true); } };
setTimeout(check, 20000);
setInterval(function () { check(false); }, 300000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(function () { check(false); }, 1500); });
W.addEventListener('online', function () { setTimeout(function () { check(false); }, 2000); });
})();
