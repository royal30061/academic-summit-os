import fs from 'node:fs';
const report = [];
function patch(file, find, repl, label) {
  if (!fs.existsSync(file)) { report.push('SKIP (file missing)  ' + label); return false; }
  let s = fs.readFileSync(file, 'utf8');
  const n = s.split(find).length - 1;
  if (n !== 1) { report.push('SKIP (' + n + ' matches)  ' + label); return false; }
  fs.writeFileSync(file, s.replace(find, () => repl));
  report.push('OK    ' + label);
  return true;
}

/* 1. Study tab: course list = the engine's own list; otherwise current level only, passed courses hidden, carryovers kept */
const NEW_COURSES = `function asLvFilter(arr) {
  try {
    var lv = parseInt(((U.profile || {}).level) || U.level, 10);
    if (!lv) return arr;
    if (lv < 10) lv = lv * 100;
    var want = Math.floor(lv / 100), rec = {};
    (U.semesters || []).forEach(function (s) {
      (s.courses || []).forEach(function (c) {
        var k = String(c.code || '').replace(/\\s+/g, '').toUpperCase(); if (!k) return;
        var r = rec[k] || (rec[k] = { passed: false, failed: false });
        var sc = parseFloat(c.score);
        if (c.sup || (!isNaN(sc) && sc >= 40)) r.passed = true;
        else if (!isNaN(sc) && sc < 40) r.failed = true;
      });
    });
    var out = [], seen = {};
    arr.forEach(function (c) {
      var k = String(c.code || '').replace(/\\s+/g, '').toUpperCase(); if (!k || seen[k]) return;
      var r = rec[k] || {}, m = k.match(/(\\d)/), dig = m ? +m[1] : want;
      if (r.passed) return;
      if (dig !== want && !(r.failed && !r.passed)) return;
      seen[k] = 1; out.push(c);
    });
    return out;
  } catch (e) { return arr; }
}
function asNormCourses(a) {
  return (a || []).filter(function (c) { return c && c.code; }).map(function (c) { return { code: c.code, title: c.title || c.name || '', units: c.units || c.unit || 1 }; });
}
function courses() {
  var eng = [];
  try { if (window.asEngineCourses) eng = asNormCourses(window.asEngineCourses()); } catch (e) {}
  if (eng.length) return eng;
  var base = asLvFilter(courses0());
  if (base.length) return base;
  var best = [], bestScore = -1, f = [];
  try { f = scan('U', 0, 7); } catch (e) {}
  f.forEach(function (it) {
    var l = asLvFilter(asNormCourses(it.list)), sc = (/reg|current|course/i.test(it.path) ? 1000 : 0) + l.length;
    if (l.length && sc > bestScore) { best = l; bestScore = sc; }
  });
  return best;
}
function courses0() {`;
patch('studyhub.js', 'function courses() {', NEW_COURSES, 'studyhub.js: course list filtered by level, passed courses hidden');

/* 2. let the Study tab read the engine's course list */
patch('acad2.js', 'function courses() {',
  'window.asEngineCourses = function () { return courses(); };\nfunction courses() {',
  'acad2.js: engine course list shared with the Study tab');

/* 3. the note under the session form is no longer true */
patch('studyhub.js',
  'Time counts only while the app is open and the timer is running.',
  'Time keeps counting while you switch apps, as long as the timer is running.',
  'studyhub.js: timer note updated');

/* 4. fresh script addresses and cache name */
if (fs.existsSync('index.html')) {
  let h = fs.readFileSync('index.html', 'utf8'), changed = [];
  for (const f of ['studyhub.js', 'acad2.js']) {
    const re = new RegExp(f.replace('.', '\\.') + '\\?v=(\\d+)');
    h = h.replace(re, (m, n) => { changed.push(f + ' v' + n + '->v' + (+n + 1)); return f + '?v=' + (+n + 1); });
  }
  fs.writeFileSync('index.html', h);
  report.push((changed.length ? 'OK    ' : 'NOTE  no ?v= tags: ') + changed.join(', '));
}
if (fs.existsSync('sw.js')) {
  let s = fs.readFileSync('sw.js', 'utf8');
  const re = /const C = 'summit-v[0-9a-z]+'/;
  if (re.test(s)) { fs.writeFileSync('sw.js', s.replace(re, "const C = 'summit-v" + Date.now().toString(36) + "'")); report.push('OK    sw.js cache name bumped'); }
}
console.log('\n' + report.join('\n') + '\n');
