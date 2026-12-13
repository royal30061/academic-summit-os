/* Academic Summit - studyengine.js v10
   Owner: turning notes into practice questions, and marking the answers.
   Pure logic: no screens, no network, no storage. Test it with: node tests/run.js

   v10 (drop-in on v9): broader definition patterns for theory/process notes (IR,
   anatomy, physiology, biochemistry, gametogenesis), slightly longer definitional
   sentences, medical/IR domain synonyms, softer goodQ for short textbook definitions.
   Keeps: PDF layout, tables, academic level policy, OCR confidence, looksBroken,
   adaptive thresholds, importance ranking, semantic marking.

   Replaces StudyCore.questionsFor / checkAnswer / cleanMaterial when loaded after
   studyhub3.js. Stored items keep working. */
(function (root) {
'use strict';

/* ---------- small helpers ---------- */
function words(s) { return (String(s || '').trim().match(/\S+/g) || []).length; }
function clip(s) { return String(s || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim(); }
function stripEnd(s) { return clip(s).replace(/[\s.;,:]+$/, ''); }
function upFirst(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

/* ---------- 1. PDF text with structure ----------
   pdf.js gives a flat list of text pieces with positions. Joining them with spaces (what the
   app did before) throws away line ends, so a slide of bullets becomes one 70-word "sentence".
   Here pieces are put back into lines, big gaps become table cells (separated by a TAB),
   running headers and page numbers are dropped, and headings get blank lines around them. */
var BULLET = /^[\u2022\u00b7\u25aa\u25e6\u2023\u2043\u25cf\u25a0-]$/;
function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.floor(b.length / 2)]; }

function pageToText(items, pageH) {
  var its = [];
  (items || []).forEach(function (it) {
    if (!it || typeof it.str !== 'string') return;
    var s = it.str; if (!s.trim()) return;
    var tr = it.transform || [1, 0, 0, 1, it.x || 0, it.y || 0];
    its.push({ s: s, x: tr[4], y: tr[5], w: it.width || 0, h: Math.abs(it.height || tr[3] || tr[0] || 10) || 10, f: it.fontName || '' });
  });
  if (!its.length) return '';
  /* body font and size = what most characters use */
  var byFont = {}, hs = [];
  its.forEach(function (i) { byFont[i.f] = (byFont[i.f] || 0) + i.s.length; for (var k = 0; k < Math.min(i.s.length, 40); k++) hs.push(i.h); });
  var body = Object.keys(byFont).sort(function (a, b) { return byFont[b] - byFont[a]; })[0], bodyH = median(hs) || 10;
  /* group into lines by baseline */
  its.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
  var lines = [];
  its.forEach(function (i) {
    var L = lines[lines.length - 1];
    if (L && Math.abs(L.y - i.y) <= Math.max(2.5, i.h * 0.3)) L.items.push(i); else lines.push({ y: i.y, items: [i] });
  });
  lines.forEach(function (L) { L.items.sort(function (a, b) { return a.x - b.x; }); });
  /* drop running header, footer and page numbers */
  if (pageH) lines = lines.filter(function (L) { return L.y < pageH * 0.94 && L.y > pageH * 0.05; });
  /* split each line into cells wherever there is a wide gap */
  lines.forEach(function (L) {
    var segs = [], cur = null, h = 0;
    L.items.forEach(function (i, n) {
      h = Math.max(h, i.h);
      var gap = n ? i.x - (L.items[n - 1].x + L.items[n - 1].w) : 0;
      if (!cur || gap > Math.max(9, i.h * 0.9)) { cur = { x: i.x, t: i.s.trim(), f: [i.f] }; segs.push(cur); }
      else { cur.t += (gap > 0.8 ? ' ' : '') + i.s.trim(); cur.f.push(i.f); }
    });
    if (segs.length > 1 && BULLET.test(segs[0].t)) { segs[1].t = '\u2022 ' + segs[1].t; segs[1].x = segs[0].x; segs.shift(); }
    L.segs = segs; L.h = h; L.x = segs[0].x;
  });
  /* table columns: x positions where cells start on lines that really have 2+ cells */
  var xs = [];
  lines.forEach(function (L) { if (L.segs.length > 1) L.segs.forEach(function (s) { xs.push(s.x); }); });
  xs.sort(function (a, b) { return a - b; });
  var cols = [], grp = [];
  xs.forEach(function (x) { if (grp.length && x - grp[grp.length - 1] > 10) { if (grp.length >= 2) cols.push(grp[0]); grp = []; } grp.push(x); });
  if (grp.length >= 2) cols.push(grp[0]);
  function colOf(x) { var c = 0; for (var k = 0; k < cols.length; k++) if (x >= cols[k] - 6) c = k; return c; }
  var pitch = median(lines.slice(1).map(function (L, i) { return lines[i].y - L.y; }).filter(function (d) { return d > 0; })) || bodyH * 1.3;
  /* inside a table, a row that wraps onto a second line sits closer than the next row does */
  var tgaps = [];
  lines.forEach(function (L, i) { L.tab = L.segs.length > 1 || (cols.length > 1 && L.x >= cols[1] - 6); });
  lines.forEach(function (L, i) { if (i && L.tab && lines[i - 1].tab) tgaps.push(lines[i - 1].y - L.y); });
  var tmin = tgaps.length ? Math.min.apply(null, tgaps) : 0, tmax = tgaps.length ? Math.max.apply(null, tgaps) : 0, rowSplit = tmin > 0 && tmax / tmin > 1.35;
  var out = [], prev = null, prevKind = '';
  lines.forEach(function (L) {
    var kind, text;
    if (L.segs.length > 1 || (cols.length > 1 && L.x >= cols[1] - 6)) {
      var cells = [];
      L.segs.forEach(function (s) { cells[colOf(s.x)] = ((cells[colOf(s.x)] || '') + ' ' + s.t).trim(); });
      for (var k = 0; k < cells.length; k++) cells[k] = cells[k] || '';
      text = cells.join('\t'); kind = 'table';
      if (rowSplit && prev && prevKind === 'table' && prev.y - L.y <= tmin * 1.35) text = '\u200b' + text;   /* same row, wrapped */
    } else {
      text = L.segs[0].t; kind = 'text';
      var allFonts = L.segs[0].f, odd = allFonts.every(function (f) { return f !== body; });
      if ((odd || L.h >= bodyH * 1.12) && words(text) <= 12 && !/[.!?;,]$/.test(text)) kind = 'head';
    }
    var gap = prev ? prev.y - L.y : 0;
    var blank = prev && (gap > pitch * 1.7 || kind === 'head' || prevKind === 'head' || (kind === 'table') !== (prevKind === 'table'));
    if (blank) out.push('');
    out.push(text); prev = L; prevKind = kind;
  });
  return fixLigatures(out.join('\n').replace(/\n{3,}/g, '\n\n').trim());
}
function joinPages(pages) {
  var out = '';
  pages.forEach(function (t) {
    if (!t) return;
    if (!out) { out = t; return; }
    var last = out.split('\n').pop(), first = t.split('\n')[0];
    var open = last && !/[.!?:;)\u201d"]$/.test(last) && /^[a-z]/.test(first) && last.indexOf('\t') < 0 && first.indexOf('\t') < 0;
    out += (open ? '\n' : '\n\n') + t;
  });
  return out;
}
function pdfToText(doc, maxPages) {
  var n = Math.min(doc.numPages, maxPages || 200), pages = [], i = 1;
  function next() {
    if (i > n) return Promise.resolve({ text: joinPages(pages), pages: doc.numPages });
    var p = i++;
    return doc.getPage(p).then(function (pg) {
      var vp = pg.getViewport ? pg.getViewport({ scale: 1 }) : { height: 0 };
      return pg.getTextContent().then(function (tc) { pages.push(pageToText(tc.items, vp.height)); return next(); });
    });
  }
  return next();
}

/* ---------- 2. word helpers for key ideas and marking ---------- */
var STOPS = 'a an the and or but nor so yet of in on at to for from by with without within into onto over under about above below between among through during before after as than then that this these those there here it its it\'s they them their theirs he him his she her hers we us our you your i me my is are was were be been being am do does did done have has had having will would shall should can could may might must not no also very more most much many some any each every such which who whom whose what when where why how while if because since although though however thus hence one two three per via etc eg ie both either neither other another same own just only even still already often usually generally mainly largely'.split(' ');
var STOP = {}; STOPS.forEach(function (w) { STOP[w] = 1; });
function tokens(s) { return String(s || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/'s\b/g, '').match(/[a-z0-9]+/g) || []; }
function stem(w) {
  w = String(w).toLowerCase();
  if (/^\d+$/.test(w) || w.length <= 3) return w;
  if (/ies$/.test(w)) w = w.slice(0, -3) + 'y';
  else if (/(sses|xes|ches|shes)$/.test(w)) w = w.slice(0, -2);
  else if (/[^s]s$/.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && /ing$/.test(w)) w = w.slice(0, -3);
  else if (w.length > 4 && /ed$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 5 && /ly$/.test(w)) w = w.slice(0, -2);
  w = w.replace(/(.)\1$/, '$1').replace(/e$/, '').replace(/y$/, 'i');
  return w;
}
/* close alternatives that mean the same in student answers */
var WEAK = {}; 'plus run make made give gave take took use used include includes show shows help lot real many much well way part also just only very'.split(' ').forEach(function (w) { WEAK[w] = 1; });
var SYN_GROUPS = [
  ['origin', 'source', 'root', 'cause', 'reason', 'basis'], ['original', 'first', 'primary', 'initial', 'earliest', 'ultimate', 'fundamental', 'basic'],
  ['study', 'investigate', 'examine', 'explore', 'research', 'deal', 'concern', 'address'], ['show', 'indicate', 'reveal', 'demonstrate', 'illustrate'],
  ['give', 'provide', 'supply', 'offer'], ['need', 'require'], ['part', 'component', 'element', 'constituent'], ['whole', 'entire', 'total', 'complete', 'totality'],
  ['produce', 'create', 'generate', 'form'], ['change', 'alter', 'modify', 'transform'], ['keep', 'maintain', 'preserve', 'retain'], ['prevent', 'stop', 'block', 'hinder'],
  ['allow', 'enable', 'permit'], ['important', 'key', 'major', 'main', 'central', 'crucial'], ['method', 'approach', 'technique', 'procedure'], ['idea', 'concept', 'notion'],
  ['belief', 'view', 'opinion', 'position'], ['argue', 'claim', 'contend', 'assert'], ['reject', 'deny', 'refuse', 'dismiss'], ['meaning', 'significance'],
  ['discipline', 'field', 'branch', 'subject'], ['exist', 'be', 'reality'], ['body', 'organ', 'tissue'], ['fight', 'defend', 'combat', 'resist'], ['harm', 'damage', 'injure'],
  /* general */
  ['sustained', 'continued', 'continuous', 'prolonged'],
  ['country', 'nation', 'state'], ['rise', 'increase', 'grow', 'growth', 'expand'], ['fall', 'decline', 'decrease', 'drop', 'shrink'],
  ['large', 'big', 'huge', 'vast', 'enormous'], ['important', 'significant', 'crucial', 'vital', 'essential', 'key', 'central'],
  ['help', 'assist', 'aid'], ['wealth', 'riches', 'prosperity'], ['buy', 'purchase'], ['begin', 'start'], ['end', 'finish', 'conclude'],
  ['use', 'employ'], ['show', 'demonstrate', 'illustrate'], ['get', 'obtain', 'acquire', 'gain'], ['rule', 'govern'],
  ['conflict', 'war', 'fighting'], ['threat', 'danger'], ['goods', 'commodities', 'products'],
  /* political science / Nigerian politics / IR */
  ['sovereignty', 'independence', 'self-determination'],
  ['federalism', 'federation', 'federal system'],
  ['ethnicity', 'ethnic', 'tribal', 'ethno'],
  ['revenue', 'allocation', 'sharing', 'distribution'],
  ['constitution', 'constitutional'],
  ['colonial', 'colonialism', 'colonial rule', 'indirect rule'],
  ['precolonial', 'pre-colonial', 'traditional'],
  ['nationalism', 'nationalist', 'national consciousness'],
  ['legislature', 'legislative', 'parliament', 'assembly'],
  ['executive', 'presidency', 'president'],
  ['military', 'armed forces', 'army'],
  ['democracy', 'democratic'],
  ['autocracy', 'authoritarian', 'dictatorship'],
  ['soft power', 'influence', 'attraction'],
  ['hard power', 'coercion', 'force'],
  ['legitimacy', 'legitimate', 'authority'],
  ['checks and balances', 'separation of powers'],
  ['local government', 'local admin', 'grassroots'],
  ['civil service', 'bureaucracy', 'public service'],
  /* intro computer science */
  ['algorithm', 'procedure', 'steps', 'instructions'],
  ['processor', 'cpu', 'central processing unit'],
  ['memory', 'storage', 'ram', 'primary memory'],
  ['secondary storage', 'auxiliary storage', 'hard disk', 'ssd'],
  ['input', 'input device', 'data entry'],
  ['output', 'output device', 'display'],
  ['hardware', 'physical components'],
  ['software', 'programs', 'applications'],
  ['volatile', 'temporary', 'primary'],
  ['non-volatile', 'permanent', 'secondary'],
  ['analog', 'continuous'],
  ['digital', 'discrete', 'binary'],
  ['mainframe', 'main frame'],
  ['microcomputer', 'personal computer', 'pc', 'desktop'],
  /* IR theories */
  ['realism', 'realist', 'power politics'],
  ['liberalism', 'liberal', 'neo-liberalism', 'neoliberalism'],
  ['constructivism', 'constructivist'],
  ['marxism', 'marxist'],
  ['anarchy', 'anarchic'],
  ['globalization', 'globalisation', 'interdependence'],
  /* anatomy / physiology / embryology */
  ['homeostasis', 'internal balance', 'stable internal environment'],
  ['spermatogenesis', 'sperm production', 'sperm formation'],
  ['oogenesis', 'egg production', 'oocyte formation'],
  ['meiosis', 'reduction division'],
  ['mitosis', 'cell division'],
  ['proximal', 'closer to attachment'],
  ['distal', 'further from attachment'],
  ['sagittal', 'median plane'],
  ['coronal', 'frontal plane'],
  ['testosterone', 'androgen'],
  ['sertoli', 'nurse cells'],
  ['leydig', 'interstitial cells'],
  /* biochemistry */
  ['metabolism', 'metabolic'],
  ['anabolism', 'synthetic pathway', 'building up'],
  ['catabolism', 'degradative pathway', 'breaking down'],
  ['enzyme', 'catalyst'],
  ['nucleotide', 'nucleic acid building block']
];
var SYN = {};
SYN_GROUPS.forEach(function (g, gi) { g.forEach(function (w) { SYN[stem(w)] = gi; }); });
/* opposite pairs: a wrong-way answer shares the words but means the reverse */
var ANT = [['rise', 'fall'], ['rise', 'decline'], ['increase', 'decrease'], ['grow', 'shrink'], ['strong', 'weak'], ['strengthen', 'weaken'],
  ['friendly', 'hostile'], ['open', 'closed'], ['support', 'oppose'], ['allow', 'prevent'], ['win', 'lose'], ['expand', 'shrink'], ['gain', 'loss'],
  ['wealth', 'poverty'], ['war', 'peace'], ['growth', 'decline'], ['high', 'low'], ['more', 'less'], ['advantage', 'disadvantage'],
  ['strength', 'weakness'], ['cooperate', 'compete'], ['democracy', 'autocracy'], ['stable', 'unstable'],
  ['volatile', 'nonvolatile'], ['volatile', 'permanent'], ['primary', 'secondary'], ['analog', 'digital'],
  ['centralized', 'decentralized'], ['unitary', 'federal'], ['colonial', 'independent'], ['military', 'civilian'],
  ['anabolism', 'catabolism'], ['proximal', 'distal'], ['flexion', 'extension'], ['adduction', 'abduction']
].map(function (p) { return [stem(p[0]), stem(p[1])]; });
var NEG = /\b(not|no|never|none|neither|nor|cannot|without|opposite|isn't|aren't|wasn't|weren't|didn't|doesn't|don't|won't|can't|hasn't|haven't)\b/;

function lev(a, b) {
  var m = a.length, n = b.length, d = [], i, j;
  for (i = 0; i <= m; i++) d[i] = [i];
  for (j = 1; j <= n; j++) d[0][j] = j;
  for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
/* the important words of an answer (words already in the question do not count: they were given) */
function keyIdeas(ans, given, maxIdeas) {
  var inQ = {}, seen = {}, out = [];
  tokens(given || '').forEach(function (t) { inQ[stem(t)] = 1; });
  tokens(ans).forEach(function (t) {
    var num = /^\d+$/.test(t);
    if (STOP[t] || (!num && t.length < 3)) return;
    var s = stem(t); if (seen[s] || inQ[s]) return; seen[s] = 1;
    out.push({ w: t, s: s, wt: num ? (t.length >= 4 ? 2.5 : 1) : (WEAK[t] ? 0.5 : (t.length >= 8 ? 1.2 : 1)), n: out.length });
  });
  if (out.length < 2) {                                                    /* a short exact phrase ("who gets what, when, and how"): weigh every word */
    out = []; seen = {};
    tokens(ans).forEach(function (t) {
      var s = stem(t); if (/^(a|an|the)$/.test(t) || seen[s] || inQ[s]) return; seen[s] = 1;
      out.push({ w: t, s: s, wt: 0.8 });
    });
    if (out.length < 3) out = [];
  }
  maxIdeas = Math.max(3, Math.min(60, Number(maxIdeas) || 10));
  if (out.length > maxIdeas) {
    var keep = out.slice().sort(function (a, b) { return b.wt - a.wt || a.n - b.n; }).slice(0, maxIdeas);
    out = out.filter(function (x) { return keep.indexOf(x) > -1; });
  }
  return out;
}

/* ---------- 3. marking by key ideas (adaptive thresholds) ---------- */
/* Short exact phrases need high precision; long multi-idea answers allow more partial credit. */
function adaptiveThresholds(ideas) {
  var n = ideas.length, totalWt = ideas.reduce(function (s, x) { return s + x.wt; }, 0);
  if (n <= 2 || totalWt <= 2.2) return { pass: 0.78, partial: 0.45 };   /* short definition / exact phrase */
  if (n <= 4 || totalWt <= 4.5) return { pass: 0.68, partial: 0.38 };
  if (n <= 7) return { pass: 0.62, partial: 0.32 };
  return { pass: 0.58, partial: 0.25 };                                 /* long multi-clause answers */
}
function grade(user, ans, given, maxIdeas) {
  var ideas = keyIdeas(ans, given, maxIdeas), ut = tokens(user), us = ut.map(stem);
  var miss = function (list) { return list.map(function (x) { return x.w; }); };
  if (!ut.length) return { score: 0, verdict: 'wrong', hit: [], missed: miss(ideas), flag: 'empty' };
  if (!ideas.length) {
    var same = ut.join(' ') === tokens(ans).join(' ');
    return { score: same ? 1 : 0, verdict: same ? 'correct' : 'wrong', hit: [], missed: [], flag: null };
  }
  var hit = [], missed = [], got = 0, total = 0, usedU = {};
  ideas.forEach(function (id) {
    total += id.wt; var ok = false;
    for (var i = 0; i < us.length && !ok; i++) {
      if (us[i] === id.s || (SYN[id.s] !== undefined && SYN[id.s] === SYN[us[i]])) { ok = true; usedU[i] = 1; }
      else if (!/^\d+$/.test(id.w) && id.w.length >= 6 && lev(ut[i], id.w) <= (id.w.length >= 9 ? 2 : 1)) { ok = true; usedU[i] = 1; }
    }
    if (ok) { got += id.wt; hit.push(id.w); } else missed.push(id.w);
  });
  var score = got / total, flag = null, a = String(ans).toLowerCase().replace(/[\u2019]/g, "'"), u = String(user).toLowerCase().replace(/[\u2019]/g, "'");
  var negU = NEG.test(u), negA = NEG.test(a);
  if (negU && !negA) { score = Math.min(score, 0.3); flag = 'negated'; }
  else if (negA && !negU) { score = Math.min(score, 0.55); flag = 'missing-not'; }
  var aS = {}, uS = {}; tokens(a).forEach(function (t) { aS[stem(t)] = 1; }); us.forEach(function (s) { uS[s] = 1; });
  ANT.forEach(function (p) {
    [[p[0], p[1]], [p[1], p[0]]].forEach(function (q) { if (aS[q[0]] && !aS[q[1]] && uS[q[1]] && !uS[q[0]]) { score = Math.min(score, 0.3); flag = 'reversed'; } });
  });
  var used = Object.keys(usedU).length;
  if (ut.length > Math.max(24, ideas.length * 4) && used / ut.length < 0.12) { score = Math.min(score, 0.55); flag = flag || 'padded'; }
  var th = adaptiveThresholds(ideas);
  var verdict = score >= th.pass ? 'correct' : (score >= th.partial ? 'partial' : 'wrong');
  return { score: Math.round(score * 100) / 100, verdict: verdict, hit: hit, missed: missed, flag: flag, thresholds: th };
}
function checkAnswer(user, ans, given) { return grade(user, ans, given).verdict === 'correct'; }

/* ---------- 4. notes -> structure ---------- */
var ADMIN = [/^Prepared\b.*\bPage\s+\d+(\s+of\s+\d+)?$/i, /^Page\s+\d+(\s+of\s+\d+)?$/i, /^[A-Z]{2,6}\s?\d{3,4}\b.*\b(Lecture\s+Notes?|Page\s+\d+)/i,
  /^(Lecture\s+Notes?|Course\s+Outline)\b/i, /^Section\s+\d+\s+of\s+\d+/i, /^Question\s+\d+\s+of\s+\d+/i, /^Shared by\b/i];
var SKIP_ALL = /^(appendix\b|model\s+answers?\s+\d+\b|(end\s?notes?|foot\s?notes?|works cited|bibliography|references?|reference list|further reading)\s*:?\s*$)/i;
var SKIP_SECTION = /^((sources?|references|bibliography|contents|table of contents|course outline|key terms|likely exam questions|conclusion in three lines|summary and outlook|learning objectives|overview|objectives)\s*$|(exam tip|strategic questions|why this matters|how to write|scope of the lecture)\b|((revision|review|practice|exam|discussion|self[- ]assessment|study|tutor[- ]marked)\s+)?(questions?|quiz|exercises?|mcqs?|multiple choice( questions)?|assignments?|test yourself)\s*:?\s*$|key\s*words?\s*:?)/i;
var SKIP_PARA = /^(next lecture|in this lecture|today,? we|this lecture|in conclusion|to conclude|we will|we are going to|class housekeeping|course guide|course aim|course objectives|working through this course|course materials|study units|textbooks and references|assessment|tutor[- ]marked assignment|facilitators?\/tutors?)\b/i;
var GLOSSARY_HEAD = /\b(key concepts?|key terms?|concepts?|terms?|definitions?|glossary|vocabulary)\b/i;
var BAD_TERM = /^(note|tip|exam tip|for analysis|russian view|western view|question|example|e\.g|link|core idea|why this matters|link to \w+|todo|source|sources|answer)\b|\bview$|^(results?|in return|summary|conclusion|key points?|features|evidence|claim|result|key\s*words?|abstract|introduction)$/i;

function isHeading(line, prevBlank, nextLine) {
  var t = clip(line); if (!t || t.indexOf('\t') > -1) return false;
  var w = words(t);
  if (/^\d+(\.\d+)*\.?\s+\S/.test(t) && w <= 12 && !/[.!?;,]$/.test(t.replace(/^\d+(\.\d+)*\.?\s+/, ''))) return true;
  if (/^(chapter|section|unit|part)\s+\d+\b/i.test(t) && w <= 10) return true;
  if (t === t.toUpperCase() && /[A-Z]{3}/.test(t) && w <= 9 && !/[.!?]$/.test(t)) return true;
  if (!prevBlank || w > 9 || /[.!?;,:]$/.test(t) || /^[\u2022\-*]/.test(t) || !/^[A-Z0-9]/.test(t)) return false;
  if (/\b(and|of|the|to|in|for|on|at|by|with|a|an|or)$/i.test(t)) return false;
  var n = clip(nextLine || ''); if (n && !/^[A-Z0-9\u2022\-*"'(]/.test(n) && n.indexOf('\t') < 0) return false;
  return true;
}
function parseBlocks(text) {
  var raw = String(text || '').replace(/\r/g, '').replace(/\f/g, '\n').replace(/\(cid:127\)/g, '\u2022').replace(/\uF0B4/g, '\n\u2022 ').split('\n');
  var blocks = [], head = '', para = null, bullet = null, table = null, prevBlank = true, skipAll = false, skip = false;
  function flush() {
    if (para && para.t) blocks.push({ type: 'para', text: clip(para.t), head: head });
    if (bullet && bullet.t) blocks.push({ type: 'bullet', text: clip(bullet.t), head: head });
    if (table) blocks.push({ type: 'table', rows: table.rows, head: head, skip: skip });
    para = bullet = table = null;
  }
  for (var i = 0; i < raw.length; i++) {
    var line = raw[i].replace(/\u00a0/g, ' ');
    if (skipAll) break;
    if (!line.trim()) { flush(); prevBlank = true; continue; }
    if (ADMIN.some(function (r) { return r.test(clip(line)); })) continue;
    if (/^\d+\.\s.*\(pp?\.\s*\d/.test(clip(line))) continue;                 /* contents list entries */
    if (/^\s*\d{1,3}\s*$/.test(line) || isCitationLine(line) || /^key\s*words?\s*:/i.test(clip(line))) continue;   /* footnote numbers, citations, keyword lines */
    if (line.indexOf('\t') > -1) {                                         /* table row, or the wrapped rest of one */
      if (para || bullet) flush();
      var wrapped = line.charAt(0) === '\u200b', cells = line.replace(/\u200b/g, '').split('\t').map(clip);
      if (!table) table = { rows: [] };
      var last = table.rows[table.rows.length - 1];
      if ((wrapped || !cells[0]) && last) cells.forEach(function (c, k) { if (c) last[k] = ((last[k] || '') + ' ' + c).trim(); });
      else table.rows.push(cells);
      prevBlank = false; continue;
    }
    if (table) flush();
    var t = clip(line);
    if (isHeading(t, prevBlank, raw[i + 1])) {
      flush(); head = t.replace(/^\d+(\.\d+)*\.?\s+/, '');
      if (SKIP_ALL.test(head)) { skipAll = true; break; }
      skip = SKIP_SECTION.test(head); prevBlank = false; continue;
    }
    prevBlank = false;
    if (skip) continue;
    if (/^[\u2022\u25aa\u25e6\-*]\s+/.test(t)) { flush(); bullet = { t: t.replace(/^[\u2022\u25aa\u25e6\-*]\s+/, '') }; continue; }
    if (bullet) { bullet.t += ' ' + t; continue; }
    if (!para) para = { t: '' };
    para.t += (para.t ? ' ' : '') + t;
  }
  flush();
  return blocks.filter(function (b) { return !b.skip; });
}

/* ---------- 5. questions ---------- */
var PRONOUN = /^(it|its|this|that|these|those|they|their|them|he|she|his|her|we|you|there|here|which|who|what|one|such|both|each|some|many|most|all|another)\b/i;
var ABBR = /\b(e\.g|i\.e|vs|etc|no|dr|mr|mrs|ms|prof|st|pp|fig|cf|approx|c|ch)\.$/i;
function splitSentences(p) {
  var s = clip(p).replace(/\b([A-Z])\.\s(?=[A-Z]\.)/g, '$1.\u0001').replace(/(\d)\.(\d)/g, '$1\u0002$2'), out = [], cur = '';
  s.split(/(?<=[.!?])["'\u201d)\]]*\s+(?=[A-Z0-9"'\u201c(])/).forEach(function (part) {
    cur = cur ? cur + ' ' + part : part;
    if (ABBR.test(part)) return;
    out.push(cur); cur = '';
  });
  if (cur) out.push(cur);
  return out.map(function (x) { return clip(x.replace(/\u0001/g, ' ').replace(/\u0002/g, '.')); }).filter(function (x) { return x.length > 15; });
}
function balanced(s) {
  var o = (s.match(/\(/g) || []).length, c = (s.match(/\)/g) || []).length, q = (s.match(/"/g) || []).length;
  return o === c && q % 2 === 0 && (s.match(/\u201c/g) || []).length === (s.match(/\u201d/g) || []).length;
}
function shout(s) { var w = s.split(/\s+/).filter(function (x) { return /[A-Za-z]{3}/.test(x); }); return w.length >= 3 && w.filter(function (x) { return x === x.toUpperCase(); }).length / w.length > 0.5; }
function goodQ(q, a) {
  var qw = words(q), aw = words(a);
  /* Short textbook definitions (2-3 content words) are valid; long essay dumps are not. */
  if ((qw < 4 && !/^define\s+/i.test(q)) || qw > 48 || aw < 2 || aw > 70) return false;
  if (/\b[A-Z]{2,6}\s*[-/]?\s*[1-4]\d{2}\b/i.test(q)) return false; /* course codes never definition targets */
  if (/[\t|\u2022]|\(cid:/.test(q + a) || shout(q) || shout(a)) return false;
  if (!balanced(q) || !balanced(a)) return false;
  if (/\b(prepared|lecture notes?|course outline|from class|page \d+)\b/i.test(q + ' ' + a) || /\b(INTRO|CONCLUSION|COUNTER|VERDICT)\b/.test(q + ' ' + a)) return false;
  if (/^(and|but|or|so|because|which|whereas|while|by|from|with|to)\b/i.test(a)) return false;
  if (/\b(?:ANSWERS? TO SAES|COURSE ALLOCATIONS|COURSE CONTENTS|LEARNING OUTCOMES)\b/i.test(q + ' ' + a)) return false;
  if (/\b(?:and|or|of|the|a|an|to|in|from|with|between|for|at|by|as|is|are)\s*[?.]?$/i.test(q)) return false;
  if (/\b(I|my|me|myself)\b/.test(q + ' ' + a) || /\b(our|us)\b/i.test(q) && /\b(lecture|class|today)\b/i.test(q)) return false;
  var all = keyIdeas(a, ''), left = keyIdeas(a, q);
  /* Allow short definitional answers (e.g. "the study of the chemistry of life") */
  if (!all.length) return false;
  var minLeft = all.some(function (x) { return /^\d+$/.test(x.w); }) ? 1 : (all.length <= 3 ? 1 : 2);
  if (left.length < minLeft) return false;
  if (all.length >= 4 && left.length / all.length < 0.45) return false;
  return true;
}
function cand(list, q, a, kind, level, src, score, head, subj) {
  q = clip(q); a = stripEnd(a);
  if (!goodQ(q, a)) return;
  list.push({ q: upFirst(q), a: a, kind: kind, level: level, src: clip(src).slice(0, 320), score: score, head: head || '', subj: subj ? subj.toLowerCase() : '' });
}
function nounish(s) {
  s = clip(s).replace(/^(?:the|a|an)\s+/i, '');
  var w = words(s);
  /* Allow up to 8 words for theory names: "Correspondence theory of truth" */
  if (!s || w > 8 || PRONOUN.test(s) || /[,;:()]/.test(s)) return null;
  if (/\b(is|are|was|were|has|have|had|can|will|does|did|that|which|because|when|where|but|while|if|not)\b/i.test(s)) return null;
  return s;
}
function properName(s) { var w = s.split(/\s+/); return w.length >= 2 && w.every(function (x) { return /^[A-Z]/.test(x) || /^(of|the|and|de|von|van)$/.test(x); }); }
function conceptSubject(s) {
  /* Single-word and multi-word academic terms must pass */
  return words(s) >= 2 ||
    /(ism|ity|tion|sion|ment|ness|ship|ics|ogy|acy|esis|osis|asis|itis|oma|ase|ome|ule|ium|eal|ial|ous|ive|ary|ory|ine|one|phy|phy)$/i.test(s) ||
    /^(homeostasis|meiosis|mitosis|anatomy|physiology|biochemistry|metabolism|anabolism|catabolism|spermatogenesis|oogenesis|proximal|distal|medial|lateral|superior|inferior|anterior|posterior|sagittal|coronal|transverse|flexion|extension|adduction|abduction|testosterone|estrogen|inhibin|acrosome|gamete|oocyte|spermatid|spermatozoon|realism|liberalism|constructivism|marxism|globalization|anarchy|sovereignty|federalism|metaphysics|ontology|epistemology|axiology|ethics|aesthetics|logic|fallacy|validity|substance|accident|essence|existence|potency|value|justice|scanning|skimming|comprehension|gerund|infinitive|pronoun)$/i.test(s);
}
var NAME = '[A-Z][a-z]+(?:\\s(?:[A-Z][a-z]+|de|von|van|al)){0,2}';
function fromSentence(s, head, list) {
  var m, t = s.replace(/^(?:However|Moreover|Furthermore|In addition|Also|Thus|Therefore|Additionally|Consequently),?\s+/i, '');
  if (/^[A-Z][^.!?]{0,60}\?$/.test(t) || SKIP_PARA.test(t)) return;
  var w = words(t); if (w < 7 || w > 75) return;   /* allow slightly longer definitional sentences */

  /* theory / thesis holds that / states that / argues that (philosophy, logic, IR) */
  m = t.match(/^(.{3,70}?)\s+(holds? that|states? that|argues? that|claims? that|maintains? that|contends? that|asserts? that|proposes? that)\s+(.{12,220})$/i);
  if (m) {
    var tsubj = nounish(m[1]) || (words(m[1]) <= 8 && !PRONOUN.test(m[1]) ? clip(m[1]) : null);
    if (tsubj && !/^(this|that|it|he|she|they|one|some|many|most)\b/i.test(tsubj)) {
      var vbase = m[2].replace(/\s+that$/i, '').replace(/s$/, ''); /* holds -> hold, argues -> argue */
      cand(list, 'According to the material, what does ' + tsubj + ' ' + vbase + '?', m[3], 'thesis', 'understand', s, 9, head, tsubj); return;
    }
  }
  /* a person's position / attribution */
  m = t.match(new RegExp('^(' + NAME + ')\\s+(looks? at|looked at|was concerned with|was interested in|is concerned with|defines?|defined|sees?|saw|views?|viewed|argues?|argued|believes?|believed|says|said|proposed|introduced|described|developed|discovered|emphasizes?|emphasised)\\s+(.+)$'));
  if (m && !PRONOUN.test(m[1]) && !/^(The|This|That|These|Those|Russia|Moscow|Africa|Nigeria|Europe|Western|People|Man|Men|Society|Someone|Somebody|Everyone|Students|Scholars|Others)\b/.test(m[1]) && !/^(it|them|him|her|this|which)\s+as\b/i.test(m[3])) {
    var vb = m[2], rest = m[3], lead = '', sub = rest.match(/^(\S+(?:\s\S+){0,2}?)\s+(as|that)\s+(.+)$/);
    if (sub) { lead = ' ' + sub[1] + ' ' + sub[2]; rest = sub[3]; }
    cand(list, 'Complete the statement: \u201c' + m[1] + ' ' + vb + lead + ' ____.\u201d', rest, 'attribution', 'understand', s, 9, head); return;
  }
  /* causes */
  m = t.match(/^Because\s+(.{10,140}?),\s+(.{10,160})$/i);
  if (m) { cand(list, 'Complete the statement: \u201cBecause ' + m[1] + ', ____.\u201d', m[2], 'cause', 'analyse', s, 9, head); return; }
  m = t.match(/^(.{8,110}?)\s+(?:is|are)\s+(?:important|significant|vital|essential)\s+because\s+(.{10,150})$/i);
  var subj = m && nounish(m[1]);
  if (subj) { cand(list, 'According to the material, why is ' + subj + ' important?', m[2], 'significance', 'evaluate', s, 9, head); return; }
  m = t.match(/^(.{12,110}?)\s+(because|leads? to|led to|results? in|resulted in|causes?|caused)\s+(.{10,150})$/i);
  if (m && !PRONOUN.test(m[1]) && !/^\s*(?:and|but|unlike|while|although|when|if|since|as)\b/i.test(m[1]) && (/^because$/i.test(m[2]) || !/[,;:]$/.test(m[1]))) { cand(list, 'Complete the statement: \u201c' + m[1].replace(/,$/, '') + ' ' + m[2] + ' ____.\u201d', m[3], 'cause', 'analyse', s, 8, head); return; }
  /* comparison */
  m = t.match(/^(.{3,60}?)\s+differs? from\s+(.{3,60}?)\s+in that\s+(.{10,170})$/i);
  if (m && nounish(m[1]) && nounish(m[2])) { cand(list, 'How does ' + nounish(m[1]) + ' differ from ' + nounish(m[2]) + '?', m[3], 'comparison', 'analyse', s, 10, head); return; }
  /* components / consists of */
  m = t.match(/^(.{3,70}?)\s+(?:consists? of|is composed of|comprises?|is made up of)\s+(.{10,200})$/i);
  subj = m && nounish(m[1]);
  if (subj) { cand(list, 'What does ' + subj + ' consist of?', m[2], 'components', 'understand', s, 9, head); return; }
  /* field / process about: "X studies / examines / deals with ..." */
  m = t.match(/^(.{3,60}?)\s+(studies|examines|analy[sz]es|explains|focuses on|deals with|is interested in|investigates)\s+(.{14,200})$/i);
  subj = m && nounish(m[1]);
  if (subj && conceptSubject(subj) && !properName(subj)) { cand(list, 'Complete the statement: \u201c' + subj + ' ' + m[2] + ' ____.\u201d', m[3], 'definition', 'understand', s, 9, head, subj); return; }
  /* strong definitions: "X is defined as / refers to / means / is the study of / is a science of ..." */
  m = t.match(/^(.{3,70}?)\s+(?:is defined as|are defined as|is known as|is understood as|refers? to|means|denotes|is concerned with|are concerned with|is the study of|is a study of|is the process of|is the relationship between|is the branch of|is a branch of|is a science of|is the science of)\s+(.{10,230})$/i);
  subj = m && nounish(m[1]);
  if (subj) {
    var ans = t.slice(m[1].length).replace(/^\s*(?:is|are)\s+/i, '').replace(/^(?:defined as|known as|understood as|the study of|a study of|the process of|the branch of|a branch of|a science of|the science of)\s+/i, '');
    cand(list, 'According to the material, what is meant by ' + subj + '?', ans, 'definition', 'understand', s, 10, head, subj); return;
  }
  /* "X is a/an [theory|approach|process|...] ..." or "X is one of the ..." */
  m = t.match(/^(.{3,55}?)\s+(?:is|are)\s+((?:(?:a|an|the)\s+(?:theory|approach|perspective|process|system|method|structure|cell|tissue|organ|hormone|enzyme|pathway|cycle|concept|framework|model|principle|mechanism|condition|disorder|disease|phase|stage|barrier|junction)\b|one of the\b).{6,200})$/i);
  subj = m && nounish(m[1]);
  if (subj && conceptSubject(subj) && !properName(subj)) {
    cand(list, 'According to the material, what is ' + subj + '?', m[2], 'definition', 'understand', s, 9, head, subj); return;
  }
  /* general "X is a/an/the ..." definitions (textbook style) */
  m = t.match(/^(.{3,55}?)\s+(?:is|are)\s+((?:a|an|the|that)\s.{8,200})$/i);
  subj = m && nounish(m[1]);
  if (subj && words(m[2]) >= 4 && conceptSubject(subj) && !properName(subj) && !/^(?:the\s)?(?:aim|goal|purpose|result|answer|point|reason|key|problem|case|story|truth|fact|same|only|first|next|last|main)\b/i.test(m[1])) {
    cand(list, 'According to the material, what is ' + subj + '?', m[2], 'definition', 'understand', s, 8, head, subj);
  }
  /* "X occurs in / takes place in / begins at ..." — process location/timing */
  m = t.match(/^(.{3,50}?)\s+(?:occurs? in|takes? place in|begins? at|begins? before|starts? at|is completed at|is completed only at)\s+(.{6,120})$/i);
  subj = m && nounish(m[1]);
  if (subj && conceptSubject(subj)) {
    cand(list, 'According to the material, where or when does ' + subj + ' take place?', m[2], 'process', 'understand', s, 8, head, subj);
  }
  /* "X produce(s) / form(s) / secrete(s) Y" — cell/organ function (anatomy, physio) */
  m = t.match(/^(.{3,40}?)\s+(produces?|forms?|secretes?|releases?|maintains?|nourishes?)\s+(.{6,100})$/i);
  subj = m && nounish(m[1]);
  if (subj && words(m[1]) <= 4 && !PRONOUN.test(m[1])) {
    cand(list, 'According to the material, what do ' + subj + ' ' + m[2].replace(/s$/, '') + '?', m[3], 'function', 'understand', s, 7, head, subj);
  }
}
function fromTerm(term, text, head, list, srcLine) {
  term = String(term || '').replace(/^[^A-Za-z0-9("']+/, '');
  term = stripEnd(term).replace(/^[\u2022\-*\s]+/, '');
  if (!term || words(term) > 7 || BAD_TERM.test(term) || /^\d+\.?$/.test(term) || /[?!]$/.test(term)) return;
  var numeric = /^\d{3,4}(?:\s*[-\u2013]\s*\d{1,4})?\b|^\d{1,2}(?:st|nd|rd|th)?\s+(?:c\.|century)|^(?:Oct|Nov|Dec|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep)\w*\s+\d{4}/i.test(term);
  var q;
  if (!numeric && GLOSSARY_HEAD.test(head)) q = 'According to the material, what is meant by ' + term + '?';
  else if (numeric) q = (head ? 'Under \u201c' + head + '\u201d, what' : 'What') + ' does the material record for ' + term + '?';
  else q = (head ? 'Under \u201c' + head + '\u201d, what' : 'What') + ' does the material say about ' + term + '?';
  cand(list, q, text, numeric ? 'dated-fact' : (GLOSSARY_HEAD.test(head) ? 'definition' : 'term'), numeric ? 'remember' : 'understand', srcLine, numeric ? 7 : 8, head);
}
function fromTable(b, list) {
  var rows = b.rows.filter(function (r) { return r.length > 1; });
  if (rows.length < 2) return;
  var hdr = null, first = rows[0];
  function avg(r) { var c = r.filter(Boolean); return c.length ? c.reduce(function (n, x) { return n + words(x); }, 0) / c.length : 0; }
  if (rows.length >= 3 && first.every(function (c) { return !c || (words(c) <= 8 && !/[.;]$/.test(c)); }) && avg(rows[1]) > avg(first)) { hdr = first; rows = rows.slice(1); }
  if (hdr && /^(strengths?|supporters|case for|pros?|advantages?|for|arguments? for)\b/i.test(hdr[0] || '')) return;   /* side-by-side comparisons: not a label and its meaning */
  rows.forEach(function (r) {
    var label = stripEnd(r[0] || ''), rest = r.slice(1).filter(Boolean);
    if (!label || !rest.length || label === label.toUpperCase() && /[A-Z]{3}/.test(label)) return;   /* ALL CAPS labels (INTRO, POINT 1) are essay structure */
    if (words(label) > 7) return;
    var cols = hdr ? hdr.slice(1, 3).filter(Boolean) : [];
    var under = cols.length ? ' under \u201c' + cols.join('\u201d and \u201c') + '\u201d' : '';
    var q = 'In the table' + (b.head ? ' \u201c' + b.head + '\u201d' : '') + ', what is given' + under + ' for ' + label + '?';
    cand(list, q, rest.join('; '), 'table', 'remember', r.join(' | '), 8, b.head);
  });
}
function lookLikeSection(t) { return /^\s*(?:Question|Structure plan)\s*:/i.test(t); }
function runIn(text) {                                                     /* "Core idea. Marshall's argument is ..." */
  var m = text.match(/^([A-Z][A-Za-z'\u2019 ,&-]{1,38}?)\.\s+(?=[A-Z])/);
  if (m && words(m[1]) <= 5 && !/\b(is|are|was|were|has|have|can|will|does|did|had)\b/i.test(m[1]) && /[.!?]/.test(text.slice(m[0].length))) return { label: m[1], rest: text.slice(m[0].length) };
  return null;
}
function candidates(text) {
  var list = [];
  parseBlocks(text).forEach(function (b) {
    if (b.type === 'table') { fromTable(b, list); return; }
    var t = b.text, head = b.head, m;
    if (lookLikeSection(t) || SKIP_PARA.test(t)) return;
    if (b.type === 'bullet') {
      m = t.match(/^([^:]{2,80}?):\s+(.{14,})$/);
      if (m) { fromTerm(m[1], m[2], head, list, t); return; }
    }
    var ri = runIn(t); if (ri) { t = ri.rest; head = ri.label; }
    m = t.match(/^([^:.]{2,60}?):\s+(.{14,})$/);
    if (m && b.type === 'para' && words(m[1]) <= 4) { fromTerm(m[1], m[2], head, list, t); return; }
    splitSentences(t).forEach(function (s) { fromSentence(s, head, list); });
  });
  return list;
}
/* Importance: terms that appear in headings or repeatedly in the notes are preferred. */
function buildImportance(text) {
  var heads = {}, freq = {}, blocks = parseBlocks(text);
  blocks.forEach(function (b) {
    if (b.head) tokens(b.head).forEach(function (t) { if (t.length >= 4) heads[stem(t)] = (heads[stem(t)] || 0) + 2; });
    tokens(b.text).forEach(function (t) {
      if (t.length < 4 || STOP[t]) return;
      var s = stem(t); freq[s] = (freq[s] || 0) + 1;
    });
  });
  return function (cand) {
    var boost = 0, seen = {};
    tokens(cand.a + ' ' + (cand.subj || '')).forEach(function (t) {
      var s = stem(t); if (seen[s] || t.length < 4) return; seen[s] = 1;
      if (heads[s]) boost += 1.8;
      var f = freq[s] || 0;
      if (f >= 4) boost += 1.4;
      else if (f >= 2) boost += 0.7;
    });
    /* definitional / attribution / comparison kinds are inherently high-value */
    if (cand.kind === 'definition' || cand.kind === 'attribution' || cand.kind === 'comparison') boost += 1.2;
    if (cand.kind === 'table' || cand.kind === 'term') boost += 0.6;
    return boost;
  };
}
function questionsForBase(text, n) {
  n = Math.max(1, Math.min(100, Number(n) || 5));
  var all = candidates(text), seen = {}, uniq = [];
  var imp = buildImportance(text);
  all.forEach(function (c) { c.score = (c.score || 0) + imp(c); });
  all.sort(function (a, b) { return b.score - a.score; });
  all.forEach(function (c) { var k = c.subj ? 'def:' + c.subj : tokens(c.q).join(' '); if (!seen[k]) { seen[k] = 1; uniq.push(c); } });
  var out = [], perHead = {}, perKind = {}, cap = Math.max(1, Math.ceil(n / 2));
  function take(relax) {
    for (var i = 0; i < uniq.length && out.length < n; i++) {
      var c = uniq[i]; if (c.used) continue;
      if (!relax && ((perHead[c.head] || 0) >= 2 || (perKind[c.kind] || 0) >= cap)) continue;
      c.used = 1; out.push(c); perHead[c.head] = (perHead[c.head] || 0) + 1; perKind[c.kind] = (perKind[c.kind] || 0) + 1;
    }
  }
  take(false); take(true);
  return out.map(function (c) { return { q: c.q, a: c.a, kind: c.kind, level: c.level, src: c.src, key: c.subj ? 'def:' + c.subj : '', score: Math.round(c.score * 10) / 10 }; });
}
/* text with page furniture removed, for screens that show or split the notes */
function cleanMaterial(text) {
  return String(text || '').replace(/\r/g, '').split('\n').filter(function (l) { return !ADMIN.some(function (r) { return r.test(clip(l)); }); }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
/* an old stored question that is plainly broken (joined headings, page furniture, tab or bar characters) */
function looksBroken(item) {
  if (item && (!readableLine(item.q) || !readableLine(item.a))) return true;
  var q = String(item && item.q || ''), a = String(item && item.a || '');
  if (/[\t|\u2022]|\(cid:/.test(q + a)) return true;
  if (/^(November 2026|Lecture Today|COURSE OUTLINE)$/i.test(a.trim()) || /\b(COURSE OUTLINE|Lecture Notes)\b|\bLecture Today\b/.test(q + ' ' + a)) return true;
  if (/\b(INTRO|CONCLUSION|COUNTER|VERDICT)\b/.test(q)) return true;     /* essay-structure labels joined into a question */
  if (words(q) > 55 || shout(q) || shout(a)) return true;
  if (/^[A-Z]{3,}\b/.test(a) && a === a.toUpperCase()) return true;
  return false;
}


/* ---------- 7. academic-level policy (course code is authoritative) ---------- */
var POLICY_CONFIG = { studentLevelProvider: null };
function normaliseAcademicLevel(value) {
  if (value == null || value === '') return null;
  var s = String(value).toLowerCase(), m = s.match(/(?:^|\D)([1-4])\s*00(?:\s*level)?\b/);
  if (m) return Number(m[1]) * 100;
  m = s.match(/^\s*([1-4])\s*$/);
  if (m) return Number(m[1]) * 100;
  var n = Number(value);
  return [100, 200, 300, 400].indexOf(n) > -1 ? n : null;
}
function courseLevelFromCode(code) {
  var s = String(code || '').toUpperCase().replace(/[-_]/g, ' ');
  var m = s.match(/(?:^|[^A-Z0-9])(?:[A-Z]{2,6}\s*[-/]?\s*)?([1-4])\d{2}\b/);
  return m ? Number(m[1]) * 100 : null;
}
function configuredStudentLevel(explicit) {
  var v = normaliseAcademicLevel(explicit);
  if (v) return v;
  try {
    if (typeof POLICY_CONFIG.studentLevelProvider === 'function') return normaliseAcademicLevel(POLICY_CONFIG.studentLevelProvider());
  } catch (e) {}
  try { return normaliseAcademicLevel(root.StudyEngineStudentLevel); } catch (e) {}
  return null;
}
function resolveAcademicLevel(courseCode, studentLevel) {
  var course = courseLevelFromCode(courseCode), student = configuredStudentLevel(studentLevel);
  var base = course || student || 200;
  /* The course sets the band. A student's own year changes the threshold by at most 8 points. */
  var adjustment = course && student ? Math.max(-0.08, Math.min(0.08, ((student - course) / 100) * 0.04)) : 0;
  return { level: base, courseLevel: course, studentLevel: student, adjustment: adjustment,
    source: course ? 'course-code' : (student ? 'student-fallback' : 'conservative-default') };
}
function configurePolicy(opts) {
  opts = opts || {};
  if (typeof opts.studentLevelProvider === 'function') POLICY_CONFIG.studentLevelProvider = opts.studentLevelProvider;
  else if (opts.studentLevelProvider === null) POLICY_CONFIG.studentLevelProvider = null;
  return true;
}
var RELATIONS = [
  { name: 'causal', re: /\b(because|since|due to|owing to|as a result of|caused? by|causes?|leads? to|result(?:s|ed)? in|therefore|thus|hence|consequently|as a result|producing|resulting in|thereby|so|when)\b/i },
  { name: 'contrast', re: /\b(whereas|while|unlike|in contrast|by contrast|however|although|though|but|on the other hand|compared with|differs? from)\b/i },
  { name: 'conditional', re: /\b(if|unless|provided that|only when|depends? on|subject to)\b/i },
  { name: 'sequence', re: /\b(first|second|then|afterwards|subsequently|before|after|finally|initially)\b/i }
];
function relationTypes(text) {
  var out = [];
  RELATIONS.forEach(function (r) {
    var value = String(text || '');
    if (r.name === 'sequence' && /\bsecond\s+only\s+to\b/i.test(value)) return;
    if (r.re.test(value)) out.push(r.name);
  });
  return out;
}
function questionDemand(q, kind) {
  var s = String(q || '').toLowerCase();
  if (kind === 'essay' || /\b(evaluate|assess|critically discuss|critically examine)\b/.test(s)) return 'evaluate';
  if (kind === 'comparison' || /\b(compare|contrast|differ|similarit|difference)\b/.test(s)) return 'compare';
  if (kind === 'cause' || kind === 'significance' || /\b(why|cause|effect|consequence|result)\b/.test(s)) return 'analyse';
  if (/\b(explain|how)\b/.test(s)) return 'understand';
  return 'recall';
}
function questionTopic(q) {
  var s = String(q || '').replace(/[?"]+/g, '').trim();
  var m = s.match(/(?:meant by|about|for|of|does|is|are|was|were)\s+(.+)$/i);
  return m ? m[1].replace(/[?.]+$/, '').trim() : s;
}
function qaCandidates(text, level, max) {
  var QA = root.StudyQA;
  if (!QA || typeof QA.generate !== 'function') return [];
  var kinds = level >= 300 ? ['essay'] : ['def', 'row', 'time', 'list', 'cloze'];
  try {
    return QA.generate(text, { max: max, kinds: kinds }).map(function (x) {
      return { q: x.q, a: x.a, kind: x.kind, level: x.level, src: x.src || '', items: x.items || null,
        score: x.score || (x.kind === 'essay' ? 20 : 1), _fromQA: true };
    });
  } catch (e) { return []; }
}
function goodQuestion(q, a) {
  if (goodQ(q, a)) return true;
  var prompt = String(q || '').trim(), answer = String(a || '').trim();
  if (!/^(why|how|explain how|explain why|compare|contrast|evaluate|assess)\b/i.test(prompt)) return false;
  if (words(prompt) < 6 || words(prompt) > 28 || words(answer) < 12 || words(answer) > 75) return false;
  if (/\b(?:course outline|answers? to saes|page \d+|lecture notes)\b/i.test(prompt + ' ' + answer)) return false;
  var rel = relationTypes(answer);
  if (/^(compare|contrast|how does .+ differ)/i.test(prompt)) return rel.indexOf('contrast') > -1;
  return rel.indexOf('causal') > -1 || rel.indexOf('conditional') > -1 || rel.indexOf('sequence') > -1;
}
function detectCourseCode(text) {
  var m = String(text || '').match(/(?:^|[^A-Z0-9])([A-Z]{2,6}\s*[-/]?\s*[1-4]\d{2})\b/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}
function orderedSimilarity(a, b) {
  var x = tokens(a), y = tokens(b);
  if (x.length < 7 || y.length < 7) return 0;
  var i = 0, j = 0, matched = 0;
  while (i < x.length && j < y.length) {
    if (stem(x[i]) === stem(y[j])) { matched++; i++; j++; }
    else if (x.length - i > y.length - j) i++;
    else j++;
  }
  return matched / Math.max(x.length, y.length);
}
function hasCoherentLink(answer, expected, question, demand) {
  var expectedTypes = relationTypes(expected), required = expectedTypes.slice();
  var q = String(question || '').toLowerCase();
  if (demand === 'compare' || /\b(compare|contrast)\b/.test(q)) required.push('contrast');
  if (demand === 'analyse' || /\bwhy\b/.test(q)) required.push('causal');
  var found = relationTypes(answer);
  if (demand === 'evaluate' && !required.length) return { ok: found.length > 0, required: ['any'], found: found };
  required = required.filter(function (x, i) { return required.indexOf(x) === i; });
  if (!required.length) return { ok: true, required: [], found: found };
  return { ok: required.every(function (x) { return found.indexOf(x) > -1; }), required: required, found: found };
}
function ocrConfidenceLabel(value) { var n = Number(value); return !isFinite(n) || n < 0 ? 'unknown' : (n < 55 ? 'low' : (n < 80 ? 'moderate' : 'high')); }


function checkAnswerAcademic(user, expected, opts) { return gradeAcademic(user, expected, opts).verdict === 'correct'; }
/* ---------- v11: repair, readability, sanity ---------- */
/* PDFs often lose the "fi/fl/ff" ligature glyphs, leaving "rst" for "first" or "veriable" for "verifiable".
   Put them back using a list of common words, never by guessing. */
var LIG_LIST = ('first find finding findings final finally finite infinite define defines defined definition definitions definite specific specifically specifics ' +
  'scientific significant significance significantly verified verifiable verify identify identified identification classification classify classified justify justified ' +
  'justification modify modification benefit benefits benefited effect effects effective effectively efficient efficiency efficiently difficult difficulty difficulties ' +
  'different difference differences differentiate differentiation official officially officials affect affected affecting   offer offered offering offerings ' +
  'office officer officers effort efforts suffice sufficient sufficiently artificial certificate conflict conflicts confine confined confirm confirmed field fields filter ' +
  'fixed flow  fluid fluids influence influenced influences influential reflect reflected reflection reflections reflects flat flexible flexibility flag  ' +
  'fluctuate fluctuation diffuse diffusion traffic sacrifice sacrifices afford  suffering suffered buffer offset offspring     ' +
  'fiction fictional fiscal fission  unaffected inefficient insufficient reinforce reinforced reinforcement  refined refinement refinements notification ' +
  'qualification qualifications qualified quantify quantification magnify magnified simplify simplified signify signified satisfy satisfied satisfaction specification ' +
  'fundamental fundamentally profit profits profitable proficient proficiency prefix suffix affix   flaw flaws fleet   flourish flourished ' +
  'inflation inflationary inflict inflicted conflicting trafficking staffing stuffed muffled shuffled baffled  ' +
  'overflow outflow inflow influx reflex reflexes   confluence ' +
  'metaphysical physiology').split(/\s+/);
var LIG_MAP = (function () {
  var map = {}, common = {};
  STOPS.forEach(function (w) { common[w] = 1; });
  ['not', 'rest', 'rest', 'nal', 'net', 'ten', 'tic', 'ice', 'cult'].forEach(function (w) { common[w] = 1; });
  LIG_LIST.forEach(function (w) {
    if (w.length < 5) return;
    var s = w.replace(/ffi|ffl|fi|fl|ff/g, '');
    if (s !== w && s.length >= 3 && !common[s]) map[s] = w;
  });
  return map;
})();
function fixLigatures(text) {
  return String(text || '').replace(/\ufb00/g, 'ff').replace(/\ufb01/g, 'fi').replace(/\ufb02/g, 'fl').replace(/\ufb03/g, 'ffi').replace(/\ufb04/g, 'ffl')
    .replace(/[A-Za-z]{3,}/g, function (w) {
      var low = w.toLowerCase(), fix = LIG_MAP[low];
      if (!fix) return w;
      if (w === w.toUpperCase()) return fix.toUpperCase();
      return /^[A-Z]/.test(w) ? fix.charAt(0).toUpperCase() + fix.slice(1) : fix;
    });
}
/* Is this text real writing? Scans of handwriting come back as unreadable letters with few ordinary words. */
function textQuality(text) {
  var w = String(text || '').toLowerCase().match(/[a-z']+/g) || [], all = String(text || '').replace(/\s/g, '');
  var stop = w.filter(function (x) { return STOP[x]; }).length / Math.max(1, w.length);
  var alpha = (String(text || '').match(/[A-Za-z]/g) || []).length / Math.max(1, all.length);
  var ok = w.length >= 15 && stop >= 0.10 && alpha >= 0.88;
  return { words: w.length, stopShare: Math.round(stop * 100) / 100, letterShare: Math.round(alpha * 100) / 100, ok: ok };
}
function readableLine(s) {
  var w = String(s || '').toLowerCase().match(/[a-z']+/g) || [];
  if (w.length < 6) return true;
  var stop = w.filter(function (x) { return STOP[x]; }).length;
  var alpha = (String(s).match(/[A-Za-z]/g) || []).length / Math.max(1, String(s).replace(/\s/g, '').length);
  return stop >= 1 && alpha >= 0.8;
}
function isCitationLine(t) {
  t = clip(t);
  if (/\b(ibid|opcit|op\.?\s?cit)\b/i.test(t)) return true;
  if (/\b(1[5-9]\d\d|20\d\d)\b/.test(t) && /\bpp?\.\s?\d/.test(t)) return true;
  if (/\b(Press|Publishers?|Publications?|Ltd\.?|Univ\.|Vol\.)\b/.test(t) && /\b(1[5-9]\d\d|20\d\d)\b/.test(t)) return true;
  return false;
}
function cleanTopic(t) {
  t = clip(String(t || '').replace(/[\u201c\u201d"?]/g, ''));
  var w = t.split(/\s+/).filter(Boolean);
  if (!w.length || w.length > 7) return false;
  if (/[^A-Za-z0-9\s'\u2019()\-\/,.&:]/.test(t)) return false;
  if (w.length === 1 && /^(important|key|main|major|common|various|several|general|basic|simple|different|similar|same|following|above|below|other|another|such|many|some)$/i.test(w[0])) return false;
  if (/\b(who|whom|which|that|thus|thereof|herein)\b/i.test(t)) return false;
  if (/^(of|and|or|to|in|by|as|is|are|way|meant|themes?|likes?|from|with|for|on|at|than|so|if)$/i.test(w[0])) return false;
  if (/^(of|and|or|to|in|by|as|is|are|the|a|an|from|with|for|on|at|than)$/i.test(w[w.length - 1])) return false;
  if (/\d/.test(t) && !/[A-Za-z]{3}/.test(t)) return false;
  return true;
}
function saneQuestion(x) {
  var q = String(x.q || ''), a = String(x.a || ''), s = q + ' ' + a, m;
  if (!readableLine(q) || !readableLine(a)) return false;
  if (isCitationLine(s) || /https?:\/\/|www\./i.test(s)) return false;
  if (/\b[A-D]\.\s\S.*\b[B-D]\.\s\S/.test(a)) return false;                                  /* multiple-choice options */
  if (/what is given (?:under .+ )?for\s+\d{1,3}\s*\??$/i.test(q) || /table shows about (?:given for|in )/i.test(q)) return false;
  m = q.match(/what is given (?:under .+ )?for (.+?)\?$/i);
  if (m) {
    var lab = m[1].trim();
    if (!/^(?:[A-Z\u00c0-\u024f]|\d{3,4}(?:\s*[-\u2013]\s*\d{1,4})?\b)/.test(lab) || words(lab) > 6 || /\b(which|about|by|that|whose|degenerates|divide|per)\b/i.test(lab) || /^\d+(?:\.\d+)?\s+(?:to|days?|h|hours?|million|%)/i.test(lab)) return false;   /* not a real row label: columns got mixed */
  }
  m = q.match(/what is given (?:under .+ )?for (.+?)\?$/i);
  if (m && /^(region|number|name|names|bone|bones|structure|structures|description|feature|features|joint|type|types|term|item|items|function|functions|no\.?|s\/n|sn)$/i.test(m[1].trim())) return false;
  var topicLabel = (q.match(/(?:meant by|say about|what is|explain)\s+(.+?)(?:\s+in your own words.*|\?|\.)?$/i) || [])[1];
  if (topicLabel) topicLabel = topicLabel.replace(/^(?:meant by|about)\s+/i, '');
  if (topicLabel && /^(key\s*words?|keywords?|abstract|introduction|conclusion|summary|references?|objectives?|aims?|outline|contents|overview)$/i.test(clip(topicLabel))) return false;   /* a label of the document, not a concept */
  m = q.match(/^Explain (.+?) in your own words/i);
  if (m && !cleanTopic(m[1].replace(/^meant by\s+/i, ''))) return false;
  m = q.match(/meant by (.+?)\?$/i);
  if (m && !cleanTopic(m[1])) return false;
  m = q.match(/^According to the material, what is (.+?)\?$/i);
  if (m && !cleanTopic(m[1])) return false;
  if (/^(thus|that is|namely|i\.e\.?)\s*:/i.test(a) || /\u2026|\.\.\./.test(a)) return false;                  /* a quotation lead-in, not an answer */
  m = q.match(/^Complete the statement: \u201c(.+?)\s*____/);
  if (m && (words(m[1]) < 2 || /^(and|but|or|so|for him|he|she|it|they|this|that|these|those)\b/i.test(m[1]))) return false;
  m = q.match(/^According to the material, what does (.+?) (?:state|hold|say|argue|claim|believe|mean)\?$/i);
  if (m && (!cleanTopic(m[1]) || /^(while|whereas|although|though|since|because|but|and|some|many|most|paper|author|work|study|article|text|chapter|essay|material|it|he|she|they)\b/i.test(m[1]))) return false;
  if (/^what happened in\b/i.test(q) && words(a) < 4) return false;
  if (!/^(complete the statement|fill in the blank)/i.test(q) && (a.match(/[A-Za-z]{3,}/g) || []).length < 2) return false;
  m = q.match(/^Fill in the blank:\s*(.+)$/i);
  if (m && (!/^[A-Z0-9\u201c"(]/.test(m[1]) || !/[.!?\u201d"]$/.test(m[1].trim()) || words(m[1].replace(/_+/g, '')) < 6)) return false;   /* a fragment, not a sentence */
  if (/\b(rst|veriable|denition|signicant|scientic)\b/i.test(s)) return false;                /* ligature damage that was not repaired */
  return true;
}

/* ---------- v11: questions that need no grammar surgery ---------- */
function claimOK(c) {
  c = clip(c);
  if (words(c) < 4 || words(c) > 30 || !readableLine(c)) return false;
  if (/^(it|this|that|these|those|they|he|she|his|her|its|their|there|here|but|and|or|so|for him|for her|however|while|although|which|who)\b/i.test(c)) return false;
  if (/^(be|is|are|was|were|has|have|had|can|will|would|should|could|may|might|given that|added to this|in other words|that is|as such|although|though|if|when|whereas|since)\b/i.test(c)) return false;
  if (/\b(is|are|was|were|the|a|an|and|or|of|that|this|to|in|as|it|for|with|but|by|from|which|whose)$/i.test(stripEnd(c))) return false;   /* cut off mid-sentence */
  if (/[a-z'\u201d)]\s+[A-Z][a-z]+\s+(?:is|are|was|were|calls?|sees?|says?|holds?|argues?|conceives?|states?)\b/.test(c.slice(c.indexOf(' ') + 1)) && words(c) > 12) return false;   /* two sentences run together */
  if (/\u2026|\.\.\./.test(c)) return false;
  return true;
}
function isAdvancedCandidate(item) {
  if (item && item._relationGenerated) return true;
  var q = String(item.q || '').trim(), d = questionDemand(q, item.kind);
  if (/^complete the statement|^fill in the blank|^what is meant by|^according to the material/i.test(q)) return false;
  if (/\b(?:described outcome|this statement|this claim|the material says about)\b/i.test(q)) return false;
  return (d === 'analyse' || d === 'compare' || d === 'evaluate') && /^(why|how|explain how|explain why|compare|contrast|evaluate|assess)\b/i.test(q);
}
function advancedRelationCandidates(text) {
  var out = [], seen = {};
  parseBlocks(text).forEach(function (b) {
    if (b.type === 'table') return;
    splitSentences(b.text || '').forEach(function (sentence) {
      var s = clip(sentence).replace(/^[\u2022\s]+/, '').replace(/^(?:For example|For instance|However|Moreover|Furthermore|In addition|Thus|Therefore|Also|Generally),?\s+/i, ''), q = '', kind = '', m, head = clip(b.head || '');
      s = upFirst(s);
      if (words(s) < 12 || words(s) > 70 || isCitationLine(s) || !readableLine(s)) return;
      m = s.match(/^(.{12,150}?),?\s+(?:because|since|due to|owing to)\s+(.{8,180})$/i);
      if (m && claimOK(m[1])) { q = 'The material states: \u201c' + stripEnd(m[1]) + '\u201d. What reason does it give?'; kind = 'cause'; }
      if (!q) {
        m = s.match(/^(.{5,90}?)\s+(?:is|are|was|were) caused by\s+(.{8,180})$/i);
        if (m && nounish(m[1])) { q = 'What does the material give as the cause of ' + stripEnd(m[1]).replace(/^(?:the|a|an)\s+/i, 'the ') + '?'; kind = 'cause'; }
      }
      if (!q) {
        m = s.match(/^(.{12,120}?)\s+(?:leads? to|led to|results? in|resulted in)\s+(.{8,160})$/i);
        if (m && claimOK(m[1]) && words(m[2]) >= 3) { q = 'Explain the link the material draws between \u201c' + stripEnd(m[1]) + '\u201d and \u201c' + stripEnd(m[2]) + '\u201d.'; kind = 'cause'; }
      }
      if (!q) {
        m = s.match(/^(.{10,140}?),?\s+(?:whereas|while|unlike|in contrast to)\s+(.{10,140})$/i);
        if (m && claimOK(m[1]) && claimOK(m[2])) { q = 'The material contrasts \u201c' + stripEnd(m[1]) + '\u201d with \u201c' + stripEnd(m[2]) + '\u201d. Explain the difference.'; kind = 'comparison'; }
      }
      if (!q) {
        m = s.match(/^(?:if|when)\s+(.{12,120}?),\s+(.{10,150})$/i);
        if (m && claimOK(upFirst(m[1])) && words(m[2]) >= 4 && !/^(it|this|that|they|these|those)\b/i.test(m[2])) { q = 'Explain what the material says happens when \u201c' + stripEnd(m[1]) + '\u201d.'; kind = 'cause'; }
      }
      if (!q || words(q) < 6 || words(q) > 45) return;
      var k = q.toLowerCase();
      if (seen[k]) return; seen[k] = 1;
      out.push({ q: q, a: s, kind: kind, level: 'analyse', src: s, score: 18, head: head, _relationGenerated: true });
    });
  });
  return out;
}
function semanticNormalise(s) {
  s = String(s || '').toLowerCase().replace(/[\u2019\u2018]/g, "'");
  s = s.replace(/\bisn't\b/g, 'is not').replace(/\baren't\b/g, 'are not').replace(/\bcan't\b/g, 'cannot').replace(/\bdon't\b/g, 'do not').replace(/\bdoesn't\b/g, 'does not').replace(/\bwon't\b/g, 'will not');
  s = s.replace(/\b(?:due to|owing to|as a result of|on account of|since)\b/g, 'because').replace(/\beverything\b/g, 'all things').replace(/\banything\b/g, 'any thing').replace(/\bsomething\b/g, 'some thing');
  return s;
}
function explainPrompt(q, kind, ans) {
  var s = String(q || '').trim(), m;
  if (ans !== undefined && words(ans) < 8) return s;                        /* a short fact is recalled, not explained */
  if (kind === 'time' || kind === 'year' || kind === 'dated-fact' || /\bwhen\b/i.test(s)) return s;
  m = s.match(/^Under [\u201c"](.+?)[\u201d"], what does the material say about (.+)\?$/i);
  if (m && cleanTopic(m[2])) return 'Explain ' + m[2].replace(/[?.]+$/, '') + ' in your own words' + (m[1] === m[1].toUpperCase() ? '.' : ', with reference to ' + m[1] + '.');
  m = s.match(/^According to the material, what is (?:meant by )?(.+)\?$/i);
  if (m && cleanTopic(m[1])) return 'Explain ' + m[1].replace(/[?.]+$/, '') + ' in your own words.';
  m = s.match(/^What is meant by (.+)\?$/i);
  if (m && cleanTopic(m[1])) return 'Explain ' + m[1] + ' in your own words.';
  m = s.match(/^What is (.+)\?$/i);
  if (m && cleanTopic(m[1])) return 'Explain ' + m[1] + ' in your own words.';
  return s;                                                                  /* leave it alone rather than build a broken prompt */
}
function questionsForAcademic(text, n, opts) {
  opts = opts || {};
  n = Math.max(1, Math.min(100, Number(n) || 8));
  var raw = String(text || '');
  var resolved = resolveAcademicLevel(opts.courseCode || detectCourseCode(raw), opts.studentLevel), level = resolved.level;
  var out = [], notice = '';
  function done(list) { list.notice = notice; list.academicLevel = level; list.levelResolution = resolved; list.courseCodeUsed = opts.courseCode || detectCourseCode(raw) || ''; return list; }
  var sourceText = fixLigatures(raw.replace(/\uF0B4/g, '\n\u2022 ').replace(/\f/g, '\n'));
  var tq = textQuality(sourceText);
  if (!tq.ok) {
    notice = tq.words < 15 ? 'These notes are too short to make questions from.' : 'This text looks like a scan or handwriting that could not be read reliably, so no questions were made. Check and correct the text first.';
    return done(out);
  }
  var base = questionsForBase(sourceText, Math.min(100, n * 3)), extra = qaCandidates(sourceText, level, Math.min(60, n * 3));
  var advanced = level >= 300 ? advancedRelationCandidates(sourceText) : [];
  var all = [], seen = {};
  base.concat(extra, advanced).forEach(function (x) {
    var k = String(x.q || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!k || seen[k]) return;
    seen[k] = 1; all.push(x);
  });
  all = all.filter(function (x) {
    var q = String(x.q || '').trim(), a = String(x.a || '').trim();
    if (/\b[A-Z]{2,6}\s*[-/]?\s*[1-4]\d{2}\b/i.test(q)) return false;
    if (/\b(?:UNIT|MODULE)\s+\d+\b/i.test(q)) return false;
    if (/\b(?:ANSWERS? TO SAES|COURSE ALLOCATIONS|COURSE CONTENTS|LEARNING OUTCOMES)\b/i.test(q + ' ' + a)) return false;
    if (/\b(?:and|or|of|the|a|an|to|in|from|with|between|for|at|by|as|is|are)\s*[?.]$/i.test(q)) return false;
    return saneQuestion(x);
  });
  all.forEach(function (x) {
    x.academicLevel = level;
    x.demand = questionDemand(x.q, x.kind);
    if (level >= 200 && x.demand === 'recall' && !/^complete the statement|^fill in the blank/i.test(x.q)) {
      var p = explainPrompt(x.q, x.kind, x.a);
      if (p !== x.q) { x.q = p; x.demand = questionDemand(p, x.kind); }
    }
  });
  all = all.filter(saneQuestion);
  if (level === 100) all = all.filter(function (x) { return x.demand === 'recall'; });
  else if (level >= 300) {
    /* Higher levels: reasoning questions first; otherwise explain-in-your-own-words, marked on core ideas and links, never on copying. */
    all = all.filter(function (x) { return isAdvancedCandidate(x) || (x.demand === 'understand' && /^explain\b/i.test(x.q)); });
  }
  all.sort(function (a, b) {
    var aa = (Number(a.score) || 0) + (a.kind === 'essay' ? 25 : 0) + (a.kind === 'comparison' ? 8 : 0) + (level >= 300 && isAdvancedCandidate(a) ? 12 : 0);
    var bb = (Number(b.score) || 0) + (b.kind === 'essay' ? 25 : 0) + (b.kind === 'comparison' ? 8 : 0) + (level >= 300 && isAdvancedCandidate(b) ? 12 : 0);
    return bb - aa;
  });
  out = all.slice(0, n);
  out.forEach(function (x) { x.courseCode = opts.courseCode || detectCourseCode(raw) || ''; });
  if (!out.length) {
    notice = tq.words < 120 ? 'These notes are too short or too much of an outline to make questions from. Add the explanations, not only the headings.' :
      level >= 300 ? 'The notes do not state enough reasons, comparisons or explanations to ask higher-level questions fairly. Add fuller arguments or model answers.' :
      'No statement in these notes was clear enough to turn into a question. Notes with definitions, explanations or full sentences work best.';
  }
  return done(out);
}
function gradeAcademic(user, expected, opts) {
  opts = opts || {};
  var question = typeof opts === 'string' ? opts : (opts.question || '');
  var courseCode = opts.courseCode || detectCourseCode(opts.source || '');
  var resolved = resolveAcademicLevel(courseCode, opts.studentLevel), level = resolved.level;
  var demand = opts.demand || questionDemand(question, opts.kind), base, QA = root.StudyQA;
  if (opts.kind === 'essay' || opts.kind === 'list') {
    try {
      if (QA && typeof QA.grade === 'function') {
        var qr = QA.grade(user, expected, { kind: opts.kind, items: opts.items || [] });
        base = { score: qr.score, hit: qr.hit || [], missed: qr.miss || [], flag: (qr.flags || [])[0] || null, flags: qr.flags || [] };
      }
    } catch (e) {}
  }
  if (!base) {
    var old = grade(semanticNormalise(user), semanticNormalise(expected), question, 10);
    base = { score: old.score, hit: old.hit || [], missed: old.missed || [], flag: old.flag || null };
  }
  var score = Number(base.score) || 0, flag = base.flag || null, policyFlags = base.flags ? base.flags.slice() : [];
  /* The ideas the answer cannot do without: the most important few, not every word. */
  var ideas = keyIdeas(semanticNormalise(expected), question, 10).slice().sort(function (a, b) { return b.wt - a.wt || a.n - b.n; });
  var coreN = Math.min(4, Math.max(1, Math.ceil(ideas.length / 3))), core = ideas.slice(0, coreN).map(function (x) { return x.w; });
  var missedSet = {}; (base.missed || []).forEach(function (w) { missedSet[w] = 1; });
  var coreMissed = core.filter(function (w) { return missedSet[w]; });
  var links = hasCoherentLink(user, expected, question, demand);
  var toks = tokens(user), stopCount = toks.filter(function (t) { return STOP[t]; }).length;
  /* A list of the right words is not an explanation, at any level. */
  var pile = toks.length >= 4 && stopCount / toks.length < 0.08;
  var verbatim = level >= 300 && orderedSimilarity(user, expected) >= 0.82;
  if (verbatim && level >= 400) { score = Math.min(score, 0.65); flag = flag || 'verbatim-recall'; policyFlags.push('verbatim-recall'); }
  else if (verbatim) policyFlags.push('verbatim-recall');
  var T = level === 100 ? { pass: 0.50, partial: 0.25, needCore: false, needLink: false } :
          level === 200 ? { pass: 0.66, partial: 0.30, needCore: false, needLink: false } :
          level === 300 ? { pass: 0.75, partial: 0.45, needCore: true, needLink: true } : { pass: 0.80, partial: 0.50, needCore: true, needLink: true };
  if (level === 200 && tokens(expected).length <= 6) T.partial = 0.38;
  var thresholds = { pass: Math.max(0.35, Math.min(1, T.pass + resolved.adjustment)), partial: 0, needCore: T.needCore, needLink: T.needLink, core: core };
  thresholds.partial = Math.max(0.15, Math.min(thresholds.pass - 0.05, T.partial + resolved.adjustment));
  if (pile) { score = Math.min(score, Math.max(0, thresholds.pass - 0.01)); flag = flag || 'keyword-pile'; policyFlags.push('keyword-pile'); }
  var gates = [];
  if (T.needCore && coreMissed.length) { gates.push('missing-key-ideas'); }
  if (T.needLink && !links.ok) { gates.push('missing-relationship'); }
  gates.forEach(function (g) { flag = flag || g; policyFlags.push(g); });
  var verdict = score >= thresholds.pass ? 'correct' : (score >= thresholds.partial ? 'partial' : 'wrong');
  if (verdict === 'correct' && gates.length) verdict = 'partial';      /* right words, but a required idea or link is missing */
  var credit = score;
  if (level === 100) {
    if (score >= 0.5) credit = 0.75 + (score - 0.5) * 0.5;
    else if (score >= 0.25) credit = 0.25 + (score - 0.25) * 2;
  }
  if (verdict === 'partial' && gates.length) credit = Math.min(credit, 0.6);
  return { score: Math.round(score * 100) / 100, coverage: Math.round((Number(base.score) || 0) * 100) / 100, credit: Math.round(credit * 100) / 100, verdict: verdict,
    hit: base.hit, missed: base.missed, coreMissed: coreMissed, flag: flag, flags: policyFlags.length ? policyFlags : [flag].filter(Boolean),
    level: level, courseLevel: resolved.courseLevel, studentLevel: resolved.studentLevel, levelAdjustment: resolved.adjustment, demand: demand,
    links: links, verbatim: verbatim, thresholds: thresholds,
    needsReview: verdict === 'partial' && level >= 300 && score >= 0.5 };   /* the rules cannot be sure: send to a lecturer or an AI second opinion */
}

var API = { advancedRelationCandidates: advancedRelationCandidates, isAdvancedCandidate: isAdvancedCandidate, fixLigatures: fixLigatures, textQuality: textQuality, saneQuestion: saneQuestion, isCitationLine: isCitationLine, version: 11, pdfToText: pdfToText, pageToText: pageToText, joinPages: joinPages, parseBlocks: parseBlocks, questionsFor: questionsForAcademic, questionsForBase: questionsForBase, questionsForAcademic: questionsForAcademic, grade: gradeAcademic, gradeBase: grade, gradeAcademic: gradeAcademic,
  checkAnswer: checkAnswer, checkAnswerAcademic: checkAnswerAcademic, checkAnswerBase: checkAnswer, keyIdeas: keyIdeas, cleanMaterial: cleanMaterial, looksBroken: looksBroken, goodQuestion: goodQuestion, resolveAcademicLevel: resolveAcademicLevel, courseLevelFromCode: courseLevelFromCode, configurePolicy: configurePolicy, getStudentLevel: configuredStudentLevel, semanticNormalise: semanticNormalise, ocrConfidenceLabel: ocrConfidenceLabel, version: 11 };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else {
  root.StudyEngine = API;
  var C = root.StudyCore;
  if (C) { C.questionsFor = questionsForAcademic; C.questionsForLevel = questionsForAcademic; C.checkAnswer = checkAnswer; C.cleanMaterial = cleanMaterial; C.grade = gradeAcademic; C.looksBroken = looksBroken; C.getStudentLevel = configuredStudentLevel; }
}
})(typeof window !== 'undefined' ? window : this);
