#!/data/data/com.termux/files/usr/bin/bash
# studydesk v1: Study Hub responds to wide screens. Idempotent; undo = remove the script tag + file.
set -e
cd "$(dirname "$0")"

cat > studydesk.js <<'EOF'
/* Academic Summit - studydesk.js v1: Study Hub answers wide screens.
   Root cause: studyhub2.js paints home/list/course inside .sx.max-w-md (448px),
   so on desktop / Chrome Desktop-site mode the hub stays a phone column while
   #main is already max-w-6xl with a sidebar at lg. This layer only tags the
   live hub root and adds media-query CSS. No render strings, data or go() touched.
   >=768px: wide hub, hero|tiles home, 2-col course list. >=1024px: drop phone
   padding. >=1280px: 3-col list, notes|PDF split. Undo: remove this script tag. */
(function () {
'use strict';
var W = window, D = document;
if (W.__asStudyDesk) return; W.__asStudyDesk = '1';

function tag() {
  try {
    var root = D.querySelector('#main .sx');
    if (!root) return;
    var screen = root.querySelector('.sx-segs') ? 'course' : (root.querySelector('.sx-hero') ? 'home' : 'list');
    root.setAttribute('data-sx-screen', screen);
    if (screen === 'course') {
      var on = root.querySelector('.sx-seg.on');
      var t = on ? String(on.textContent || '').trim().toLowerCase() : '';
      var panel = t.indexOf('practice') === 0 ? 'practice' : t.indexOf('study plan') === 0 ? 'plan' : t.indexOf('progress') === 0 ? 'progress' : 'materials';
      root.setAttribute('data-sx-panel', panel);
      if (root.querySelector('.as3-pdf-box')) root.setAttribute('data-sx-pdf', '1');
      else root.removeAttribute('data-sx-pdf');
    } else {
      root.removeAttribute('data-sx-panel');
      root.removeAttribute('data-sx-pdf');
    }
  } catch (e) {}
}

var css = D.createElement('style');
css.id = 'as-desk-css';
css.textContent = [
'@media (min-width:768px){',
'  #main .sx{max-width:56rem!important}',
'  #main .sx[data-sx-screen="course"]{max-width:48rem!important}',
'  #main .sx .sx-h1{font-size:1.85rem}',
'  #main .sx[data-sx-screen="home"]{display:grid;grid-template-columns:1.05fr .95fr;gap:16px;align-content:start}',
'  #main .sx[data-sx-screen="home"]>*{margin-top:0!important}',
'  #main .sx[data-sx-screen="home"]>:nth-child(1){grid-column:1/-1}',
'  #main .sx[data-sx-screen="home"]>.sx-hero{grid-column:1;grid-row:2}',
'  #main .sx[data-sx-screen="home"]>.grid{grid-column:2;grid-row:2;grid-auto-rows:1fr}',
'  #main .sx[data-sx-screen="home"]>.sx-ghost{grid-column:1/-1}',
'  #main .sx[data-sx-screen="list"]>div:nth-child(3):not(.sx-sec){display:grid;grid-template-columns:1fr 1fr;gap:10px}',
'  #main .sx[data-sx-screen="list"]>div:nth-child(3):not(.sx-sec)>*{margin-top:0!important}',
'  #main .sx[data-sx-screen="course"] .sx-segs{max-width:30rem}',
'  #main .sx[data-sx-panel="materials"] #sx-notes{min-height:230px}',
'}',
'@media (min-width:1024px){',
'  #main .sx{padding-bottom:2.5rem!important}',
'}',
'@media (min-width:1280px){',
'  #main .sx[data-sx-screen="list"]>div:nth-child(3):not(.sx-sec){grid-template-columns:1fr 1fr 1fr}',
'  #main .sx[data-sx-panel="materials"][data-sx-pdf] .sx-sec{display:grid;grid-template-columns:1.15fr .85fr;column-gap:20px}',
'  #main .sx[data-sx-panel="materials"][data-sx-pdf] .sx-sec>*{grid-column:1;min-width:0}',
'  #main .sx[data-sx-panel="materials"][data-sx-pdf] .sx-sec>.as3-pdf-box{grid-column:2;grid-row:1/span 30;align-self:start;margin-top:0}',
'}',
'@media (hover:hover) and (min-width:768px){',
'  #main .sx .sx-tile:hover,#main .sx .sx-row:hover{border-color:rgba(16,185,129,.55)}',
'  #main .sx .sx-seg:hover:not(.on){color:var(--tx)}',
'}',
'#main .sx .sx-cta:focus-visible,#main .sx .sx-seg:focus-visible,#main .sx .sx-tile:focus-visible,#main .sx .sx-row:focus-visible{outline:2px solid #10b981;outline-offset:2px}'
].join('\n');
D.head.appendChild(css);

var q = 0;
try {
  new MutationObserver(function () {
    if (q) return;
    q = setTimeout(function () { q = 0; tag(); }, 60);
  }).observe(D.getElementById('main') || D.body, { childList: true, subtree: true });
} catch (e) {}
tag();
setTimeout(tag, 400);
setTimeout(tag, 1200);
})();
EOF

# 1) register the overlay once, after profilehub.js (fallback: before </html>)
if ! grep -q 'studydesk\.js' index.html; then
  sed -i -E 's#<script src="profilehub\.js\?v=[0-9]+"></script>#&<script src="studydesk.js?v=1"></script>#' index.html
fi
if ! grep -q 'studydesk\.js' index.html; then
  sed -i 's#</html>#<script src="studydesk.js?v=1"></script></html>#' index.html
fi
grep -q 'studydesk\.js' index.html || { echo 'ERROR: overlay not registered in index.html'; exit 1; }

# 2) bump the SW cache stamp so every device pulls the new page
cur=$(grep -oE 'summit-v[0-9]+' sw.js | head -1 | grep -oE '[0-9]+$')
if [ -n "$cur" ]; then
  sed -i -E "s/summit-v[0-9]+/summit-v$((cur+1))/" sw.js
  echo "sw.js stamp -> summit-v$((cur+1))"
fi

command -v node >/dev/null 2>&1 && node --check studydesk.js && echo 'studydesk.js syntax OK'
grep -n 'studydesk.js' index.html
echo 'studydesk v1 applied.'
