import fs from 'node:fs';
const report = [];
function patch(file, find, repl, label) {
  if (!fs.existsSync(file)) { report.push('SKIP (file missing)  ' + label); return false; }
  let s = fs.readFileSync(file, 'utf8');
  const n = s.split(find).length - 1;
  if (n !== 1) { report.push('SKIP (' + n + ' matches)  ' + label); return false; }
  s = s.replace(find, () => repl);
  fs.writeFileSync(file, s);
  report.push('OK    ' + label);
  return true;
}

/* 1. studyhub.js: Phone mode keeps the clock running while the app is in the background */
const a = patch('studyhub.js',
  "if (document.hidden) { if (!A.pauseAt && !A.hidAt) A.hidAt = Date.now(); }",
  "if (document.hidden) { if (!A.pauseAt && !A.hidAt && !(window.asMed && asMed() === 'phone')) A.hidAt = Date.now(); }",
  'studyhub.js timer rule');

/* 2. studyhub.js: "Reading on" choice on the start-session form */
const b = patch('studyhub.js',
  '<div class="lbl">Study method</div>',
  '<div class="lbl">Reading on</div><select class="inp" onchange="asSetMed(this.value)"><option value="book"\' + asMedSel(\'book\') + \'>Book or paper</option><option value="phone"\' + asMedSel(\'phone\') + \'>Phone or tablet</option></select><div class="text-[11px] text-slate-500 mt-1">Phone or tablet: the timer keeps counting while you switch apps. Book: it pauses when you leave the app.</div></div><div><div class="lbl">Study method</div>',
  'studyhub.js "Reading on" choice');

/* 3. helpers (only if one of the above applied) */
if (a || b) {
  let s = fs.readFileSync('studyhub.js', 'utf8');
  if (!/window\.asMed\s*=/.test(s)) {
    s += "\n;window.asMed = function () { try { return localStorage.getItem('as_study_medium') || 'book'; } catch (e) { return 'book'; } };\n" +
         "window.asSetMed = function (v) { try { localStorage.setItem('as_study_medium', v); } catch (e) {} };\n" +
         "window.asMedSel = function (v) { return window.asMed() === v ? ' selected' : ''; };\n";
    fs.writeFileSync('studyhub.js', s);
    report.push('OK    helpers added to studyhub.js');
  }
}

/* 4. study-sessions.js: same rule for the older session clock */
patch('study-sessions.js',
  "if (document.visibilityState === 'hidden') hiddenAt = Date.now();",
  "if (document.visibilityState === 'hidden') { if (!(window.asMed && asMed() === 'phone')) hiddenAt = Date.now(); }",
  'study-sessions.js timer rule');

/* 5. new script addresses so phones fetch the changed files */
if (fs.existsSync('index.html')) {
  let h = fs.readFileSync('index.html', 'utf8'), changed = [];
  for (const f of ['studyhub.js', 'study-sessions.js']) {
    const re = new RegExp(f.replace('.', '\\.') + '\\?v=(\\d+)');
    h = h.replace(re, (m, n) => { changed.push(f + ' v' + n + '->v' + (+n + 1)); return f + '?v=' + (+n + 1); });
  }
  fs.writeFileSync('index.html', h);
  report.push((changed.length ? 'OK    ' : 'NOTE  no ?v= tags found: ') + changed.join(', '));
}

/* 6. service-worker cache name */
if (fs.existsSync('sw.js')) {
  let s = fs.readFileSync('sw.js', 'utf8');
  const re = /const C = 'summit-v[0-9a-z]+'/;
  if (re.test(s)) { s = s.replace(re, "const C = 'summit-v" + Date.now().toString(36) + "'"); fs.writeFileSync('sw.js', s); report.push('OK    sw.js cache name bumped'); }
  else report.push('SKIP  sw.js cache name not found');
}

/* 7. build log: print which key signed the APK (diagnostic only, never fails the build) */
const wf = '.github/workflows/android.yml';
if (fs.existsSync(wf)) {
  let y = fs.readFileSync(wf, 'utf8');
  if (y.includes('Verify signing key (diagnostic)')) report.push('NOTE  diagnostic step already present');
  else if (y.split('\n  release:\n').length === 2) {
    const step = [
      '      - name: Verify signing key (diagnostic)',
      '        if: always()',
      '        continue-on-error: true',
      '        run: |',
      '          SDK="${ANDROID_HOME:-/usr/local/lib/android/sdk}"',
      '          BT=$(ls -d "$SDK"/build-tools/* | tail -1)',
      '          APK=android/app/build/outputs/apk/debug/app-debug.apk',
      '          echo "== APK signed by:"; "$BT/apksigner" verify --print-certs "$APK" | grep "SHA-256" || true',
      '          echo "== Keystore file on the runner:"; ls -la "$HOME/.android" || true',
      '          keytool -list -v -keystore "$HOME/.android/debug.keystore" -storepass android 2>/dev/null | grep "SHA256:" || echo "no keystore file"',
      '          echo "== Overrides:"; env | grep -i "ANDROID_USER_HOME\\|ANDROID_SDK_HOME\\|ANDROID_PREFS_ROOT" || echo "none"',
      ''
    ].join('\n');
    y = y.replace('\n  release:\n', () => '\n' + step + '\n  release:\n');
    fs.writeFileSync(wf, y);
    report.push('OK    diagnostic step added to the build workflow');
  } else report.push('SKIP  workflow: could not find the release job');
}
console.log('\n' + report.join('\n') + '\n');
