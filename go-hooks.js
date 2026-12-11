/* Academic Summit - go-hooks.js v1: ONE place for "run this after a screen opens".
   Why: more than forty files each wrapped go() (every one calls the one before it, so load order decides behaviour, and a file loaded twice wraps twice).
   Now: this file wraps go() once. A file that only needs to do something AFTER a screen opens calls
       AS_afterGo(function (v) { ... })        // v = the screen name, same arguments go() received
   Hooks run in the order they were added. A hook that throws is logged and skipped, so one broken overlay cannot stop the others or the screen.
   go() still returns what it always returned. Load this file BEFORE attendance-upgrade.js. */
(function () {
'use strict';
var W = window;
if (W.__asGoHooks) return; W.__asGoHooks = '1';
var hooks = [], base = W.go;
if (typeof base !== 'function') return;                    /* nothing to wrap: leave the app alone */
W.go = function () {
  var r = base.apply(this, arguments), args = arguments, self = this;
  for (var i = 0; i < hooks.length; i++) { try { hooks[i].apply(self, args); } catch (e) { try { console.error('[go hook]', e); } catch (x) {} } }
  return r;
};
W.AS_afterGo = function (fn) { if (typeof fn === 'function') hooks.push(fn); return fn; };
W.AS_goHookCount = function () { return hooks.length; };
})();
