/* go() hooks: one wrapper, ordered, isolated, no double wrapping; and a ratchet so new go() wrappers cannot creep back in. */
const L = require('./lib'), fs = require('fs'), path = require('path');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v);
  const w = L.world(); const log = []; w.go = function (v) { log.push('base:' + v); return 'R'; };
  w.load('go-hooks.js');
  w.AS_afterGo(function (v) { log.push('h1:' + v); }); w.AS_afterGo(function () { throw new Error('boom'); }); w.AS_afterGo(function (v) { log.push('h3:' + v); });
  const r = w.go('admin');
  T('hooks run after the screen opens, in the order they were added', log.join() === 'base:admin,h1:admin,h3:admin');
  T('go() still returns what it returned before', r === 'R');
  T('a hook that throws does not stop the other hooks or the screen', log.includes('h3:admin'));
  const before = w.go; w.load('go-hooks.js'); T('loading the file twice does not wrap twice', w.go === before && w.AS_goHookCount() === 3);
  const w2 = L.world(); delete w2.go; w2.load('go-hooks.js'); T('with no go() on the page it does nothing and does not crash', typeof w2.AS_afterGo === 'undefined');
  /* ratchet: wrappers that replace go(). Lower this number when you remove one; it must never go up. */
  const MAX = 34;   /* was 45 before v16 (attendance-upgrade.js alone had 12) */
  const root = L.root; let n = 0, where = [];
  fs.readdirSync(root).filter(f => /\.js$/.test(f) && !/\.test\.js$/.test(f) && !/^(native-location|supabase\.min)\.js$/.test(f)).forEach(f => {
    const t = fs.readFileSync(path.join(root, f), 'utf8'), m = t.match(/\b(?:W|window)\.go\s*=\s*function|\b(?:W|window)\.go\s*=\s*function|\bgo\s*=\s*function\s*\(v\)/g);
    if (m && f !== 'go-hooks.js') { n += m.length; where.push(f + ':' + m.length); }
  });
  T('go() wrappers in the app: ' + n + ' (limit ' + MAX + '). Add new "after a screen opens" code with AS_afterGo instead.', n <= MAX);
  if (n > MAX) console.log('        wrappers by file: ' + where.join(', '));
  const au = fs.readFileSync(path.join(root, 'attendance-upgrade.js'), 'utf8');
  T('attendance-upgrade.js uses AS_afterGo for its after-screen work', (au.match(/AS_afterGo\(/g) || []).length >= 10);
  try { new (require('vm').Script)(au); T('attendance-upgrade.js still parses', true); } catch (e) { T('attendance-upgrade.js still parses: ' + e.message, false); }
};
