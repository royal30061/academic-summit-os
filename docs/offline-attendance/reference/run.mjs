import { runAll } from './acceptance.mjs'; import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url)), feature = readFileSync(path.join(here, '../acceptance/offline-attendance.feature'), 'utf8');
const ids = [...feature.matchAll(/@(A\d\d)/g)].map((m) => m[1]); const res = await runAll();
let bad = res.filter((r) => !r.ok); for (const r of res) console.log((r.ok ? 'ok    ' : 'FAIL  ') + r.id + (r.ok ? '' : '  ' + r.failures.join('; ')));
const missing = ids.filter((i) => !res.some((r) => r.id === i)).concat(res.map((r) => r.id).filter((i) => !ids.includes(i)));
if (missing.length) { console.log('FAIL  feature and suite disagree: ' + missing.join(',')); bad = bad.concat([{}]); }
console.log('\n' + (res.length - bad.length) + ' passed, ' + bad.length + ' failed'); process.exit(bad.length ? 1 : 0);
