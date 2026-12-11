/* What ships inside the APK: no upgrade trees, zips, backups, tests, docs, developer scripts or native sources. */
const L = require('./lib'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v);
  const { shouldShip } = await import(pathToFileURL(path.join(L.root, 'scripts', 'ship-rules.mjs')).href);
  ['academic-summit-upgrade-v4', 'academic-summit-upgrade-v5'].forEach(n => T(n + ' (folder) is not shipped', !shouldShip(n, true)));
  ['academic-summit-upgrade-v4 (2).zip', 'index.html.pre-v10.1.bak', 'study-core.js.v1.bak', 'academic-summit.apk', 'ble.test.js', 'deploy.sh', 'apply-now.mjs', 'stable-key.pin', 'README.txt', 'notes.md', 'announcements.sql', 'package.json'].forEach(n => T(n + ' is not shipped', !shouldShip(n, false)));
  ['docs', 'tests', 'tools', 'native', 'sql', 'scripts', '_archive', 'android', 'node_modules', '.git'].forEach(n => T(n + '/ is not shipped', !shouldShip(n, true)));
  ['index.html', 'ble.js', 'sw.js', 'studyhub2.js', 'manifest.webmanifest', 'native-location.js', 'as-theme.css', 'icon.svg', 'supabase.min.js'].forEach(n => T(n + ' is shipped', shouldShip(n, false)));
  ['icons', 'assets'].forEach(n => T(n + '/ is shipped', shouldShip(n, true)));
  const shipped = fs.readdirSync(L.root, { withFileTypes: true }).filter(e => shouldShip(e.name, e.isDirectory())).map(e => e.name);
  T('nothing that would ship looks like a backup, zip or upgrade tree', !shipped.some(n => /\.(bak|zip|apk)$|^academic-summit-upgrade/i.test(n)));
  T('index.html is among the shipped files', shipped.includes('index.html'));
  /* every local file index.html loads must still ship */
  const html = fs.readFileSync(path.join(L.root, 'index.html'), 'utf8'), refs = new Set();
  (html.match(/(?:src|href)="([^"#?:]+)(?:\?[^"]*)?"/g) || []).forEach(m => { const u = m.replace(/^(?:src|href)="/, '').replace(/[?"].*$/, ''); if (u && !/^(https?:|data:|\/\/)/.test(u)) refs.add(u.split('/')[0]); });
  const missing = [...refs].filter(r => fs.existsSync(path.join(L.root, r)) && !shipped.includes(r));
  T('every local file that index.html loads is shipped (' + refs.size + ' checked)' + (missing.length ? ': NOT SHIPPED ' + missing.join(', ') : ''), missing.length === 0);
};
