import fs from 'node:fs';
const report = [];
function patch(file, find, repl, label) {
  if (!fs.existsSync(file)) { report.push('SKIP (file missing)  ' + label); return; }
  let s = fs.readFileSync(file, 'utf8');
  const n = s.split(find).length - 1;
  if (n !== 1) { report.push('SKIP (' + n + ' matches)  ' + label); return; }
  fs.writeFileSync(file, s.replace(find, () => repl));
  report.push('OK    ' + label);
}

/* 1. the study timer keeps counting while the app is in the background */
patch('studyhub.js',
  "if (document.hidden) { if (!A.pauseAt && !A.hidAt && !(window.asMed && asMed() === 'phone')) A.hidAt = Date.now(); }",
  "if (document.hidden) { /* time away from the app still counts */ }",
  'studyhub.js: time away now counts');
patch('study-sessions.js',
  "if (document.visibilityState === 'hidden') { if (!(window.asMed && asMed() === 'phone')) hiddenAt = Date.now(); }",
  "if (document.visibilityState === 'hidden') { /* time away from the app still counts */ }",
  'study-sessions.js: time away now counts');

/* 2. take the Book/Phone picker out again */
patch('studyhub.js',
  '<div class="lbl">Reading on</div><select class="inp" onchange="asSetMed(this.value)"><option value="book"\' + asMedSel(\'book\') + \'>Book or paper</option><option value="phone"\' + asMedSel(\'phone\') + \'>Phone or tablet</option></select><div class="text-[11px] text-slate-500 mt-1">Phone or tablet: the timer keeps counting while you switch apps. Book: it pauses when you leave the app.</div></div><div><div class="lbl">Study method</div>',
  '<div class="lbl">Study method</div>',
  'studyhub.js: picker removed');
patch('studyhub.js',
  "\n;window.asMed = function () { try { return localStorage.getItem('as_study_medium') || 'book'; } catch (e) { return 'book'; } };\nwindow.asSetMed = function (v) { try { localStorage.setItem('as_study_medium', v); } catch (e) {} };\nwindow.asMedSel = function (v) { return window.asMed() === v ? ' selected' : ''; };\n",
  "\n",
  'studyhub.js: picker helpers removed');

/* 3. fresh script addresses and cache name */
if (fs.existsSync('index.html')) {
  let h = fs.readFileSync('index.html', 'utf8'), changed = [];
  for (const f of ['studyhub.js', 'study-sessions.js']) {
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
