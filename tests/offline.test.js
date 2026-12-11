/* Offline attendance: the 18 acceptance scenarios run against the reference engine (the rules both platforms must follow). */
const L = require('./lib'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v), dir = path.join(L.root, 'docs', 'offline-attendance');
  const mod = await import(pathToFileURL(path.join(dir, 'reference', 'acceptance.mjs')).href);
  const res = await mod.runAll();
  const feat = fs.readFileSync(path.join(dir, 'acceptance', 'offline-attendance.feature'), 'utf8');
  T('the .feature file and the executable suite list the same scenarios', JSON.stringify([...feat.matchAll(/@(A\d\d)/g)].map(m => m[1])) === JSON.stringify(res.map(r => r.id)));
  res.forEach(r => T('offline ' + r.id + (r.ok ? '' : ': ' + r.failures.join('; ')), r.ok));
  ['README.md', 'ARCHITECTURE.md', 'RECORD-AND-RECONCILE.md', 'openapi.yaml', 'local-db-schema.yaml', 'design-tokens.json', 'ACCOUNTS-CHECKLIST.md'].forEach(f => T(f + ' exists', fs.existsSync(path.join(dir, f))));
  T('design tokens parse and define the four states', (() => { const t = JSON.parse(fs.readFileSync(path.join(dir, 'design-tokens.json'), 'utf8')); return ['confirmed', 'pending', 'syncing', 'failed'].every(k => t.state[k] && t.state[k].label); })());
  T('the server SQL stays a draft: nothing under sql/ mentions offline_marks', !fs.readdirSync(path.join(L.root, 'sql')).some(f => /\.sql$/.test(f) && /offline_marks/.test(fs.readFileSync(path.join(L.root, 'sql', f), 'utf8'))));
};
