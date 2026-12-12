/* Staying signed in: static checks the repo runner can make (the behaviour is covered by the browser test t_session.py). */
const L = require('./lib'), fs = require('fs'), path = require('path');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v), rd = (f) => fs.readFileSync(path.join(L.root, f), 'utf8');
  const h = rd('index.html'), nb = rd('native-boot.js'), sk = rd('session-keep.js');
  T('index.html loads session-keep.js exactly once', (h.match(/<script src="session-keep\.js\?v=\d+"><\/script>/g) || []).length === 1);
  T('a network failure with a saved login shows the Retry screen, not the sign-in form', /e\.__asKeep && window\.asKeepScreen\) \? window\.asKeepScreen\(\)/.test(h));
  T('every sign-in watchdog in native-boot waits while a saved login is restored', /function stuck\(\) \{[^}]*(__asRestoring|asRestoring\(\))/.test(nb) && /function white\(\) \{[^}]*(__asRestoring|asRestoring\(\))/.test(nb));
  T('session-keep.js does not start the app a second time', !/\bstartSession\(\)|\bboot\(/.test(sk.replace(/\/\*[\s\S]*?\*\//g, '')));
  T('session-keep.js has a "Keep me signed in" option and clears the login only when it is off', /as_keep/.test(sk) && /!keepOn\(\) && !sessionStorage\.getItem\('as_live'\)/.test(sk));
  T('session-keep.js never retries a rejected login (only network failures)', /isNet\(err\) && stored\(\)/.test(sk));
  try { new (require('vm').Script)(sk); T('session-keep.js parses', true); } catch (e) { T('session-keep.js parses: ' + e.message, false); }
};
