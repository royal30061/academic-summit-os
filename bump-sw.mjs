import { readFileSync, writeFileSync } from 'node:fs';
const f = 'sw.js';
let s = readFileSync(f, 'utf8');
const re = /((?:const|let|var)\s+\w*(?:CACHE|VERSION)\w*\s*=\s*)(['"`])([^'"`\n]*)\2/i;
const m = s.match(re);
if (!m) { console.log('NO cache constant found in sw.js. First lines:'); console.log(s.split('\n').slice(0, 25).join('\n')); process.exit(0); }
const base = m[3].replace(/-b[0-9a-z]+$/, '');
const next = base + '-b' + Date.now().toString(36);
s = s.replace(re, m[1] + m[2] + next + m[2]);
writeFileSync(f, s);
console.log('sw.js cache name:', m[3], '->', next);
