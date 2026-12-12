/* Academic Summit - lightfix.js v1: a properly defined light theme, and flat Admin sections.
   Measured problems in light mode: muted text was 3.6:1 on the page (needs 4.5:1), card and box borders were 1.3:1 (nearly invisible),
   and tiles were the same cream as the page, so Study, Zuma and the cards had no edges.
   This is one CSS layer for LIGHT mode only (dark mode is untouched). It sets the tokens (muted text 6.1:1, borders 1.8:1, input borders 3.5:1),
   gives cards and tiles a visible edge, and tints Zuma's speech bubble.
   Admin: the sections that fold cards into boxes (Class notices and so on) now show the inner card flat, and drop the repeated title.
   Delete the script tag to undo. */
(function () {
'use strict';
if (window.__asLightFix) return; window.__asLightFix = '1';
if (typeof document === 'undefined') return;
var css =
  'html:not(.dark){--mut:#655b4b;--bd:#c4b79c;--sub:#f0e6d3}' +
  'html:not(.dark) .card{border:1px solid var(--bd);box-shadow:0 1px 2px rgba(60,45,20,.08),0 10px 22px -16px rgba(60,45,20,.38)}' +
  'html:not(.dark) .inp,html:not(.dark) input:not([type=checkbox]):not([type=radio]):not([type=range]),html:not(.dark) textarea,html:not(.dark) select{border-color:#8f8168}' +
  'html:not(.dark) .inp:focus,html:not(.dark) input:focus,html:not(.dark) textarea:focus,html:not(.dark) select:focus{border-color:#059669;outline:2px solid rgba(5,150,105,.35);outline-offset:1px}' +
  'html:not(.dark) .btn2{border:1px solid #b9ab90}' +
  /* Study hub */
  'html:not(.dark) .sx-stat{background:#fffdf9;border:1px solid var(--bd)}' +
  'html:not(.dark) .sx-row{border:1px solid var(--bd);background:#fffdf9}' +
  'html:not(.dark) .sx-sec{border:1px solid var(--bd)}' +
  'html:not(.dark) .sx-pill{border-color:#7fc9ac;color:#065f46}' +
  /* Zuma */
  'html:not(.dark) .zt-bub{background:#ecfdf5;border-color:#6ee7b7;color:#1c1917}' +
  'html:not(.dark) .zt-bub:before{background:#ecfdf5;border-color:#6ee7b7}' +
  'html:not(.dark) #zt-nudge{background:#fffdf9;border-color:#7fc9ac}' +
  /* Admin: cards folded into a section are shown flat, separated by a line */
  '.as-acc-body>.card{background:transparent !important;box-shadow:none !important;border-color:transparent !important;border-radius:0 !important;padding-left:0 !important;padding-right:0 !important}' +
  '.as-acc-body>.card+.card{border-top:1px solid var(--bd) !important;padding-top:14px !important}' +
  '.as-acc-body>.card.as-dup-first>.font-extrabold:first-child{display:none}';
var st = document.createElement('style'); st.id = 'as-lightfix'; st.textContent = css; document.head.appendChild(st);

/* the section title already says "Class notices": hide the same title repeated inside */
function dedupe() {
  try {
    Array.prototype.forEach.call(document.querySelectorAll('details.as-acc'), function (d) {
      var s = d.querySelector('summary'); if (!s) return;
      var title = (s.firstChild && s.firstChild.textContent || '').trim().toLowerCase();
      var first = d.querySelector('.as-acc-body > .card, .as-acc-body > div'); if (!first || first.classList.contains('as-dup-first')) return;
      var h = first.querySelector('.font-extrabold:first-child, .font-extrabold'); if (h && (h.textContent || '').trim().toLowerCase() === title) first.classList.add('as-dup-first');
    });
  } catch (e) {}
}
setInterval(dedupe, 1500);
})();
