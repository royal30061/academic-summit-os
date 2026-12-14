/* Academic Summit - learnflow.js v3.2: the complete learning cycle (rebuilt after audit).
   v3.2: (1) the offline quiz refuses headings, numbering and fragments as terms or as sentences to blank out (slide-style notes used to produce junk options);
   (2) optional AI-written questions through ai.js / the study-ai function, only after the student agrees. Every AI question must quote a line that really is
   in the student's notes, or it is thrown away; if the AI is busy, declined or gives too few good questions, the offline quiz is used.
   v3.1: practice time now counts toward the Study Hub hours (Home 'Study activity', weekly total, streak). Only ACTIVE time counts: the screen must be
   visible and the student must have tapped, typed or scrolled in the last 90 seconds. One 'Practice' entry per course per day, capped at 240 min a day,
   and nothing is added while a timed Study session is running (that timer already counts the time).
   READ -> UNDERSTAND -> RECALL -> EXPLAIN -> ASSESS -> IDENTIFY WEAKNESSES -> REVISE -> PROGRESS.
   v3 fixes (see AUDIT.md): reads the real user's materials (as_mat_<uid>), LF.open no longer overwritten by a flag,
   footer lives inside the overlay, typing is never lost, scroll no longer jumps, light+dark themes, per-course progress,
   spaced revision (1/3/7/14/30 days), throttled sync that cannot spam or grow without bound, no alert()/confirm().
   Learning science used: retrieval practice, spaced repetition, interleaving, feedback, confidence calibration, self-explanation.
   Reuses: as_mat_<uid> material text, StudyEngine.gradeAcademic (if present), the app's Supabase client.
   Load LAST. Undo = remove the <script> tag. No paid AI, no second PDF storage. */
(function () {
  'use strict';
  if (window.__asLearnFlow) return; window.__asLearnFlow = '3';
  var W = window, D = document;
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  var now = function () { return new Date().toISOString(); };
  var words = function (s) { return (String(s || '').match(/\S+/g) || []).length; };
  var ck = function (s) { return String(s || '').replace(/\s+/g, '').toUpperCase(); };
  var cap = function (s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };

  /* The app declares `let uid`, `const sb`, `let U` at top level. Those are NOT properties of window, so W.uid / W.sb are
     undefined. Bare identifiers do resolve across classic scripts, so read them that way (v1/v2 read W.uid and fell back to 'me'). */
  function userId() {
    try { if (typeof uid === 'string' && uid) return uid; if (typeof uid === 'function') { var v = uid(); if (v) return String(v); } } catch (e) {}
    try { if (typeof U !== 'undefined' && U && U.id) return String(U.id); } catch (e) {}
    try { if (typeof W.uid === 'string' && W.uid) return W.uid; if (W.U && W.U.id) return String(W.U.id); } catch (e) {}
    return 'me';
  }
  function sbClient() { try { if (typeof sb !== 'undefined' && sb && sb.from) return sb; } catch (e) {} return (W.sb && W.sb.from) ? W.sb : null; }

  /* ---------- language helpers ---------- */
  var STOP = {}; ('a an the and or but of in on at to for from by with is are was were be been it its this that these those they their them he she his her we you i me my as than then so such which who what when where why how not no also very more most can will may might could would should has have had do does did into over under between within through during about against among each other both some any all there here one'.split(' ')).forEach(function (w) { STOP[w] = 1; });
  var SUF = ['ations', 'ation', 'ments', 'ment', 'ness', 'ities', 'ity', 'ingly', 'ings', 'ing', 'edly', 'ed', 'ies', 'ive', 'ors', 'or', 'al', 'es', 'ly', 's'];
  function stemw(w) {
    w = String(w).toLowerCase(); if (w.length < 5) return w;
    for (var i = 0; i < SUF.length; i++) { var x = SUF[i]; if (w.length - x.length >= 3 && w.slice(-x.length) === x) return x === 'ies' ? w.slice(0, -3) + 'y' : w.slice(0, -x.length); }
    return w;
  }
  var tok = function (s) { return String(s || '').toLowerCase().match(/[a-z0-9']+/g) || []; };
  var ideas = function (s) { var seen = {}, out = []; tok(s).forEach(function (t) { var k = stemw(t); if (STOP[t] || t.length < 3 || seen[k]) return; seen[k] = 1; out.push(k); }); return out; };
  var sim = function (a, b) { var x = ideas(a), y = {}; ideas(b).forEach(function (t) { y[t] = 1; }); if (!x.length) return 0; var h = 0; x.forEach(function (t) { if (y[t]) h++; }); return h / x.length; };
  function mulberry(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hashStr(s) { var h = 5381; s = String(s); for (var i = 0; i < s.length; i += Math.max(1, s.length >> 9)) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h >>> 0; }
  function shuffle(a, rnd) { a = a.slice(); var R = rnd || Math.random; for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  var PRON = /^(it|its|this|that|these|those|they|their|them|he|she|his|her|we|you|there|here|which|who|one|such|both|each|some|many|most|all|another)\b/i;
  /* slide-style notes are full of headings, numbering and half lines. These tests keep them out of terms and out of sentences we blank. */
  var GENERIC = /^(?:aim|aims|debate|summary|conclusion|introduction|overview|note|notes|example|examples|question|questions|answer|answers|key|link|part|section|chapter|lecture|week|unit|topic|slide|page|figure|table|still|however|but|and|so|thus|hence|therefore|also|next|first|last|today|then|now|here|there|recap|agenda|outline|objectives?)\b/i;
  function goodTerm(t) {
    t = String(t || '').trim();
    if (t.length < 3 || t.length > 60 || words(t) > 6) return false;
    if (!/^[A-Za-z]/.test(t) || /[:;,()\[\]\/]/.test(t) || GENERIC.test(t)) return false;
    if (/\b(?:and|or|of|the|a|an|to|in|on|with|for|by|at|as|is|are)$/i.test(t)) return false;           // a line cut off mid-phrase
    if (/\d/.test(t.replace(/\b(?:1[0-9]{3}|20[0-9]{2})\b/g, ''))) return false;
    return true;
  }
  function goodSentence(x) {
    x = String(x || '').trim(); var w = words(x);
    if (w < 8 || w > 45 || !/[.!?]["')\]]?$/.test(x)) return false;
    if (/^\s*(?:\d+[.)]|[a-z][.)]\s|part\b|section\b|chapter\b|lecture\b|slide\b|week\b|unit\b)/i.test(x)) return false;
    var up = (x.match(/[A-Z]/g) || []).length, lo = (x.match(/[a-z]/g) || []).length;
    return up <= lo * 0.6;                                                                               // not an ALL-CAPS heading
  }

  /* ---------- materials: the same store the Study Hub writes ---------- */
  function matStore() { return LS.get('as_mat_' + userId(), {}) || {}; }
  function matKeys() { var m = matStore(); return Object.keys(m).filter(function (k) { return m[k] && m[k].text; }); }
  function findKey() {
    var keys = matKeys(); if (!keys.length) return '';
    for (var a = 0; a < arguments.length; a++) {
      var h = ck(arguments[a]); if (!h) continue;
      for (var i = 0; i < keys.length; i++) if (ck(keys[i]) === h) return keys[i];
    }
    for (var b = 0; b < arguments.length; b++) {
      var g = ck(arguments[b]); if (g.length < 3) continue;
      for (var j = 0; j < keys.length; j++) { var kk = ck(keys[j]); if (kk.indexOf(g) >= 0 || g.indexOf(kk) >= 0) return keys[j]; }
    }
    return '';   /* never silently fall back to a different course's notes (v2 used the first material) */
  }
  function metaOf(key) {
    var m = matStore()[key] || {}, text = String(m.text || '');
    return { course: key, filename: m.name || m.filename || m.file || (key + ' notes'), words: m.words || words(text),
      pages: m.pages || Math.max(1, Math.ceil(words(text) / 300)), added: m.added || null, text: text };
  }

  /* ---------- sentences (no look-behind: older Android WebViews reject it and the whole file fails to parse) ---------- */
  var ABBR = /(?:\b(?:e\.g|i\.e|etc|vs|dr|mr|mrs|ms|prof|fig|no|approx|al|cf|inc|ltd)|\b[A-Z])\.$/;
  function sentences(t) {
    var s = String(t || '').replace(/\s+/g, ' ').trim(); if (!s) return [];
    var parts = [], start = 0, re = /[.!?]["')\]]?\s+(?=[A-Z0-9"'(])/g, m;
    while ((m = re.exec(s))) {
      var cut = m.index + m[0].replace(/\s+$/, '').length;
      if (ABBR.test(s.slice(start, m.index + 1))) continue;
      parts.push(s.slice(start, cut)); start = m.index + m[0].length;
    }
    parts.push(s.slice(start));
    var out = [], cur = '';
    parts.forEach(function (p) { cur = cur ? cur + ' ' + p : p; if (words(cur) >= 6) { out.push(cur); cur = ''; } });
    if (cur) { if (out.length) out[out.length - 1] += ' ' + cur; else out.push(cur); }
    return out.filter(function (x) { return words(x) >= 4; });
  }

  /* ---------- structure: headings first, then size. Sections ~250-500 words so every material gets real sections ---------- */
  function isHeading(s) {
    if (words(s) > 9 || s.length > 70 || /[.!?;,]$/.test(s)) return false;
    if (/^#{1,4}\s/.test(s)) return true;
    if (/^(chapter|unit|module|topic|section|lecture|week|part)\s+\w+/i.test(s)) return true;
    if (/^\d+(\.\d+)*[.)]?\s+[A-Z]/.test(s)) return true;
    if (s === s.toUpperCase() && /[A-Z]{3}/.test(s)) return true;
    return words(s) <= 7 && /^[A-Z]/.test(s) && !/\b(is|are|was|were|has|have|can|will)\b/i.test(s);
  }
  function parseBlocks(text) {
    var blocks = [], buf = [];
    var flush = function () { if (buf.length) { blocks.push({ t: 'p', s: buf.join(' ') }); buf = []; } };
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (l) {
      var s = l.trim();
      if (!s) { flush(); return; }
      if (isHeading(s)) { flush(); blocks.push({ t: 'h', s: s.replace(/^#+\s*/, '').replace(/^\d+(\.\d+)*[.)]?\s+/, '').replace(/:$/, '') }); return; }
      buf.push(s);
    });
    flush(); return blocks;
  }
  var MINW = 160, MAXW = 520, MAX_SECTIONS = 200, segCache = {};
  function segment(text, key) {
    var sig = (key || '') + ':' + String(text || '').length + ':' + hashStr(text);
    if (segCache[sig]) return segCache[sig];
    var blocks = parseBlocks(text), secs = [], cur = [], cw = 0, head = '';
    var close = function () { if (cur.length) { secs.push(mkSec(secs.length, cur, head)); cur = []; cw = 0; head = ''; } };
    var FRONT = /\bISBN\b|all rights reserved|catalogu(?:ing|e)[- ]in[- ]publication|british library|library of congress|imprimi potest|imprimatur|typeset by|first published|no part of this publication/i;
    var early = Math.ceil(blocks.length * 0.08);
    blocks.forEach(function (b, at) {
      if (b.t !== 'h' && at < early && FRONT.test(b.s)) { head = ''; return; }
      if (b.t === 'h') { if (cw >= MINW) close(); if (!head) head = b.s; return; }
      var w = words(b.s);
      if (cw >= MAXW && secs.length < MAX_SECTIONS - 1) close();
      cur.push(b.s); cw += w;
    });
    close();
    if (secs.length > 1 && secs[secs.length - 1].words < 90) {           /* fold a tiny tail into the previous section */
      var last = secs.pop(), prev = secs.pop();
      secs.push(mkSec(prev.idx, [prev.text, last.text], prev.head));
    }
    if (!secs.length) secs.push(mkSec(0, [String(text || '')], ''));
    segCache[sig] = secs; return secs;
  }
  function mkSec(i, paras, head) {
    var text = paras.join('\n\n'), w = words(text), ss = sentences(text), cs = extractConcepts(ss, head);
    var title = head || (cs[0] ? cap(cs[0].term) : 'Section ' + (i + 1));
    return { idx: i, title: title, head: head, text: text, paras: paras, words: w, minutes: Math.max(1, Math.round(w / 200)), concepts: cs, sents: ss };
  }
  function pagesOf(sec) {                                   /* reading pages of ~170 words, paragraph breaks kept */
    if (sec._pages) return sec._pages;
    var pages = [], cur = [], cw = 0;
    sec.paras.forEach(function (p, pi) {
      var ss = sentences(p), line = [];
      ss.forEach(function (s) { line.push(s); cw += words(s); if (cw >= 170) { cur.push(line.join(' ')); pages.push(cur.join('\n\n')); cur = []; line = []; cw = 0; } });
      if (line.length) cur.push(line.join(' '));
    });
    if (cur.length) pages.push(cur.join('\n\n'));
    return (sec._pages = pages.length ? pages : [sec.text]);
  }

  /* ---------- concept extraction: definitions, distinctions, causes, lists, examples ---------- */
  function extractConcepts(ss, head) {
    var out = [], prevSubj = head || '', seen = {};
    ss.forEach(function (full, i) {
      var s = full.length > 380 ? full.slice(0, 380) : full;      /* bounded input: the patterns below can backtrack badly on run-on sentences */
      var m, term = '', kind = '', extra = null;
      if ((m = s.match(/^(.{3,80}?)\s+(?:is|are|means|refers to|focuses on|focus on|examines|examine|studies|study|compares|compare|describes|describe|is defined as|can be defined as)\s+(.{12,})$/i)) && !PRON.test(m[1])) { term = m[1]; kind = 'def'; }
      else if ((m = s.match(/^(?:This|It|These|They)\s+(?:is|are|means|refers to)\s+(.{12,})$/i)) && prevSubj) { term = prevSubj; kind = 'def'; }
      else if ((m = s.match(/^(.{3,70}?)\s+(?:whereas|while|unlike|in contrast to|differs from)\s+(.{3,90})$/i))) { term = m[1]; kind = 'dist'; extra = m[2].replace(/[.]$/, ''); }
      else if ((m = s.match(/^(.{3,70}?)\s+(?:leads to|lead to|results in|result in|causes|because of|is caused by)\s+(.{3,90})$/i))) { term = m[1]; kind = 'cause'; extra = m[2].replace(/[.]$/, ''); }
      else if ((m = s.match(/^(.{3,70}?)\s+(?:includes|include|consists of|consist of|are of)\s+(.{6,})$/i))) { term = m[1]; kind = 'list'; extra = m[2]; }
      else if ((m = s.match(/(?:for example|for instance|such as)[,:]?\s+(.{6,})$/i))) { term = prevSubj || head || 'the concept'; kind = 'example'; extra = m[1]; }
      if (!term) { var sm = s.match(/^([A-Z][A-Za-z' -]{3,60}?)[,:]\s+/); if (sm && !PRON.test(sm[1])) { term = sm[1]; kind = 'explain'; } }
      if (!term || PRON.test(term)) { var sub = s.match(/^([A-Z][A-Za-z' -]{3,60}?)\s+(?:is|are|was|were|has|have|can|will|examines|studies|focuses)/); if (sub && !PRON.test(sub[1])) prevSubj = sub[1]; return; }
      var rawTerm = term.trim();
      term = term.split(/\s+(?:focuses|focus|examines|examine|studies|study|compares|compare|describes|describe|looks|look|concerns|concern|deals|deal|is|are|was|were|has|have|can|will|means|refers|emphasises|emphasizes|stresses|happens|happen|results|result|leads|lead|occurs|occur|makes|make|gives|give|shows|show|requires|require|argued|argues|believed|believe|explained|explains|said|says|depends|depend|uses|use|reduces|reduce|increases|increase|exists|arises|arise|comes|come|helps|help|allows|allow|involves|involve|produces|produce|creates|create|causes|cause|measures|measure|determines|determine|grows|grow)\b/i)[0];
      if (kind === 'def' && term.replace(/^(the|a|an)\s+/i, '').trim() !== rawTerm.replace(/^(the|a|an)\s+/i, '').trim()) return;   // the 'is/are' we found is not right after the subject: not a clean definition
      term = term.replace(/^(the|a|an)\s+/i, '').replace(/[.,;:]$/, '').trim();
      if (term.length < 3 || words(term) > 7) return;
      if (!goodTerm(term) || !goodSentence(full)) return;
      var key = term.toLowerCase(); if (seen[key]) return; seen[key] = 1;
      prevSubj = term;
      out.push({ id: 'c' + i + '_' + out.length, term: term, kind: kind, src: full, extra: extra, at: i, ideas: ideas(full).slice(0, 12) });
    });
    return out;
  }

  /* ---------- corpus statistics (idf): rare words carry the meaning, so they weigh more in grading and in cloze blanks ---------- */
  function ctxFor(secs) {
    if (secs._ctx) return secs._ctx;
    var df = {}, N = 0;
    secs.forEach(function (sec) { sec.sents.forEach(function (s) { N++; var seen = {}; ideas(s).forEach(function (k) { if (!seen[k]) { seen[k] = 1; df[k] = (df[k] || 0) + 1; } }); }); });
    return (secs._ctx = { df: df, N: Math.max(N, 1) });
  }
  function idfOf(ctx, k) { return Math.log(1 + ctx.N / (1 + (ctx.df[k] || 0))); }

  /* ---------- active recall prompts ---------- */
  function recallPrompt(c, sec) {
    switch (c.kind) {
      case 'def': return 'In your own words, define "' + c.term + '" and say what it means in this material.';
      case 'dist': return 'How is "' + c.term + '" different from what your notes contrast it with? Explain in your own words.';
      case 'cause': return 'What do your notes say follows from "' + c.term + '", and why? Explain it in your own words.';
      case 'list': return 'Describe the main types or parts of "' + c.term + '" as the material presents them.';
      case 'example': return 'Illustrate "' + c.term + '" with the example the material gives, and say what the example shows.';
      default: return 'What do your notes say about "' + c.term + '"? Explain it in your own words.';
    }
  }
  function maskedSrc(c) {                                  /* hint level 2: the model sentence with its key words blanked */
    var term = {}; ideas(c.term).forEach(function (k) { term[k] = 1; });
    var ctx = ctxFor(LF.secs.length ? LF.secs : [{ sents: [c.src] }]);
    var cand = (c.src.match(/[A-Za-z][A-Za-z'-]{5,}/g) || []).filter(function (w) { return !STOP[w.toLowerCase()] && !term[stemw(w)]; })
      .map(function (w) { return { w: w, s: idfOf(ctx, stemw(w)) }; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 4);
    var out = c.src; cand.forEach(function (x) { out = out.replace(new RegExp('\\b' + x.w.replace(/[^A-Za-z]/g, '') + '\\b'), '_____'); });
    return out;
  }
  function hintAt(q, level) {
    if (level <= 0) return '';
    if (level === 1) {
      var ks = (q.cues || []).slice(0, 3);
      if (q.kind === 'dist') return 'Consider what each side focuses on, then say how they differ.';
      if (q.kind === 'cause') return 'Ask which comes first, and what connects them.';
      if (q.kind === 'list') return 'The material groups them; try to recall the grouping before the items.';
      return 'Think about: ' + (ks.join(', ') || 'the core idea') + '. Now put them into your own sentence.';
    }
    return 'Fill the gaps from memory: ' + (q.masked || '');
  }
  function buildRecall(sec, max, weak) {
    var cs = sec.concepts.slice(), qs = [], covered = {};
    if (weak) cs.sort(function (a, b) { return (weak[b.term] || 0) - (weak[a.term] || 0); });   /* weak concepts first when revising */
    max = max || 10;
    cs.forEach(function (c, i) {
      if (qs.length >= max) return;
      qs.push({ id: 'r' + sec.idx + '_' + i, concept: c.id, term: c.term, kind: c.kind, q: recallPrompt(c, sec), src: c.src, section: sec.idx, cues: c.ideas, masked: maskedSrc(c), integration: false });
      covered[c.id] = 1;
      if ((i + 1) % 4 === 0 && i + 1 < cs.length && qs.length < max) {
        var a = cs[Math.max(0, i - 3)], b = cs[i + 1];
        qs.push({ id: 'ri' + sec.idx + '_' + i, concept: b.id, term: b.term, kind: 'link', q: 'Explain how "' + a.term + '" and "' + b.term + '" relate within this section.', src: a.src + ' ' + b.src, section: sec.idx, cues: [], masked: '', pair: [a.term, b.term], integration: true });
      }
    });
    return { questions: qs, covered: covered, total: cs.length };
  }

  /* ---------- multiple choice: four kinds, no grammar giveaways ---------- */
  var DEF_RE = /^.*?\s(?:is|are|means|refers to|focuses on|focus on|examines|examine|studies|study|compares|compare|describes|describe|is defined as|can be defined as)\s+/i;
  function tailOf(c) { return String(c.src || '').replace(DEF_RE, '').replace(/[.]$/, '').trim(); }
  function listItems(c) {
    return String(c.extra || '').replace(/[.]$/, '').split(/,\s*(?:and\s+|or\s+)?|\s+and\s+|;\s*/).map(function (x) { return x.trim().replace(/^(and|or)\s+/i, ''); })
      .filter(function (x) { return words(x) >= 1 && words(x) <= 6; });
  }
  function prep(secs) {
    if (secs._prep) return secs._prep;
    var vocab = {}, nums = {};
    secs.forEach(function (sec) {
      (sec.text.match(/[A-Za-z][A-Za-z'-]{4,}/g) || []).forEach(function (w) { var k = w.toLowerCase(); if (STOP[k]) return; var v = vocab[k] || (vocab[k] = { w: w, n: 0, cap: 0 }); v.n++; if (/^[A-Z]/.test(w)) v.cap++; });
      (sec.text.match(/\b(?:1[0-9]{3}|20[0-9]{2})s?\b/g) || []).forEach(function (n) { nums[n] = 1; });
    });
    return (secs._prep = { vocab: vocab, nums: Object.keys(nums), ctx: ctxFor(secs) });
  }
  function distractWords(ans, sentence, P, R) {
    if (/^\d{3,4}s?$/.test(ans)) {
      var base = parseInt(ans, 10), suf = /s$/.test(ans) ? 's' : '', out = shuffle(P.nums.filter(function (n) { return parseInt(n, 10) !== base; }), R).slice(0, 3).map(function (n) { return n.replace(/s$/, '') + suf; }), t = 0;
      while (out.length < 3 && t++ < 40) { var d = base + (R() < 0.5 ? -1 : 1) * (Math.floor(R() * 30) + 2), v = String(d) + suf; if (d > 0 && out.indexOf(v) < 0) out.push(v); }
      return out.slice(0, 3);
    }
    var inS = {}; ideas(sentence).forEach(function (k) { inS[k] = 1; });
    var a = ans.toLowerCase(), s3 = a.slice(-3), s2 = a.slice(-2), proper = /^[A-Z]/.test(ans);
    var WEAKD = /^(?:already|today|still|however|therefore|thus|hence|rather|quite|very|really|simply|likely|usually|often|always|never|every|another|either|neither|within|without|among|because|though|although|while|whether|which|those|these|their|there|where|being|having|doing|other|others|about|after|before|again)$/;
    var kind = function (w) { var m = w.match(/(ing|ion|ions|ed|ly|ity|ities|al|ic|ive|ous|ment|ness|ers?|s)$/); return m ? (m[1] === 'ions' ? 'ion' : m[1] === 'ities' ? 'ity' : m[1] === 'ers' ? 'er' : m[1]) : 'other'; }, ak = kind(a);
    var ranked = Object.keys(P.vocab).filter(function (k) { return k !== a && !WEAKD.test(k) && kind(k) === ak && !inS[stemw(k)] && stemw(k) !== stemw(a) && Math.abs(k.length - a.length) <= 4; }).map(function (k) {
      var v = P.vocab[k], ratio = v.cap / v.n, r = (k.slice(-3) === s3 ? 0 : k.slice(-2) === s2 ? 6 : 14) + Math.abs(k.length - a.length) * 2 + R() * 8;
      if (proper && ratio < 0.5) r += 12; if (!proper && ratio >= 0.7) r += 12;
      return { k: k, r: r };
    }).sort(function (x, y) { return x.r - y.r; }).slice(0, 14);
    var picks = [], seen = {};
    shuffle(ranked, R).forEach(function (x) { var st = stemw(x.k); if (picks.length < 3 && !seen[st]) { seen[st] = 1; picks.push(proper ? cap(x.k) : x.k); } });
    return picks;
  }
  function mk(type, stem, correct, wrongs, why, c, sec, R, from) {
    var opts = [{ t: correct, ok: true, f: from ? from[0] : null }].concat(wrongs.map(function (w, i) { return { t: w, ok: false, f: from ? from[i + 1] : null }; }));
    opts = shuffle(opts, R);
    return { type: type, stem: stem.length > 300 ? stem.slice(0, 297) + '...' : stem, options: opts.map(function (o) { return o.t; }), from: opts.map(function (o) { return o.f; }),
      key: opts.findIndex(function (o) { return o.ok; }), explanation: why, concept: c ? c.term : sec.title, conceptId: c ? c.id : 's' + sec.idx, section: sec.idx, sectionTitle: sec.title };
  }
  function byLen(target, R) { return function (a, b) { return (Math.abs(a.len - target) + R() * 6) - (Math.abs(b.len - target) + R() * 6); }; }
  function qDefDesc(p, defs, R) {
    var c = p.c, correct = tailOf(c); if (words(correct) < 3 || words(correct) > 40) return null;
    var pool = defs.filter(function (o) { return o.c.id !== c.id; }).map(function (o) { return { t: tailOf(o.c), term: o.c.term, len: tailOf(o.c).length }; })
      .filter(function (o) { return sim(o.t, correct) < 0.5 && o.t.toLowerCase() !== correct.toLowerCase(); }).sort(byLen(correct.length, R));
    var picks = [], used = [];
    pool.forEach(function (o) { if (picks.length < 3 && !used.some(function (u) { return sim(u, o.t) > 0.6; })) { picks.push(o); used.push(o.t); } });
    if (picks.length < 3) return null;
    return mk('desc', 'Which statement best defines "' + c.term + '"?', correct, picks.map(function (x) { return x.t; }), 'Your material states: "' + c.src + '"', c, p.sec, R, [c.term].concat(picks.map(function (x) { return x.term; })));
  }
  function qDefTerm(p, defs, R) {
    var c = p.c, tail = tailOf(c); if (words(tail) < 4 || words(tail) > 36) return null;
    var terms = shuffle(defs.filter(function (o) { return o.c.id !== c.id; }), R).sort(function (a, b) { return (a.sec.idx === p.sec.idx ? 0 : 1) - (b.sec.idx === p.sec.idx ? 0 : 1); })
      .map(function (o) { return o.c.term; }).filter(function (t) { var x = t.toLowerCase(), y = c.term.toLowerCase(); return x.indexOf(y) < 0 && y.indexOf(x) < 0; });
    var picks = []; terms.forEach(function (t) { if (picks.length < 3 && picks.indexOf(t) < 0) picks.push(t); });
    if (picks.length < 3) return null;
    return mk('term', 'Which term matches this description: "' + cap(tail) + '"?', cap(c.term), picks.map(cap), 'Your material states: "' + c.src + '"', c, p.sec, R, null);
  }
  function qCloze(src, c, sec, P, R) {
    if (!goodSentence(src)) return null;
    var toks = []; src.replace(/[A-Za-z0-9][A-Za-z0-9'-]*/g, function (m, off) { toks.push({ w: m, i: off }); return m; });
    if (toks.length < 8 || toks.length > 45) return null;
    var best = null, bs = 0;
    toks.forEach(function (t, ix) {
      var k = t.w.toLowerCase(); if (STOP[k] || ix < 2) return;
      var num = /^(?:1[0-9]{3}|20[0-9]{2})s?$/.test(t.w); if (!num && t.w.length < 6) return;
      var sc = (num ? 3 : 1) * idfOf(P.ctx, stemw(k)) * (/^[A-Z]/.test(t.w) ? 1.3 : 1) * (0.9 + R() * 0.2);
      if (sc > bs) { bs = sc; best = t; }
    });
    if (!best) return null;
    var wrongs = distractWords(best.w, src, P, R); if (wrongs.length < 3) return null;
    var stem = src.slice(0, best.i) + '_____' + src.slice(best.i + best.w.length);
    return mk('cloze', 'Fill the gap from your notes: "' + stem + '"', best.w, wrongs, 'Your material states: "' + src + '"', c, sec, R, null);
  }
  function qList(p, lists, R) {
    var c = p.c, items = listItems(c); if (items.length < 3) return null;
    var others = [];
    lists.forEach(function (l) { if (l.p.c.id !== c.id) l.items.forEach(function (x) { if (items.indexOf(x) < 0) others.push(x); }); });
    if (!others.length) return null;
    var pickIn = shuffle(items, R).slice(0, 3), out = shuffle(others, R)[0];
    return mk('list', 'Which of these is NOT listed under "' + c.term + '" in your material?', out, pickIn, 'Your material lists: "' + c.src + '"', c, p.sec, R, null);
  }
  /* Questions that are noise in any subject. */
  function junkQ(q) {
    var stem = String(q.stem || ''), quoted = (stem.match(/["\u201c]([\s\S]*)["\u201d]/) || [])[1] || '';
    if (/\?|\b\d{1,2}\/\d{1,2}\/|\b(?:university press|publishers|pp\.\s*\d)|https?:|www\.|\(_{3,}\)|\s[B-D][.)]\s/i.test(quoted)) return true;   /* a question, date stamp or reference copied from the notes */
    var weak = /^(?:if|when|where|there|this|that|these|those|they|their|he|she|his|her|it|its|we|you|your|such|every|some|only|just|for|in|of|on|and|but|so|as|what|how|why|which|who|even|fact|way|main|being\b)/i;
    var terms = q.type === 'term' ? (q.options || []) : [(stem.match(/defines?\s+["\u201c]([^"\u201d]+)/i) || [])[1] || ''];
    if (terms.some(function (t) { return weak.test(String(t).trim()); })) return true;                                                           /* "If you" is not a term */
    return (q.options || []).some(function (x) { return /[A-Za-z]{22,}/.test(x); });                                                            /* words glued together */
  }

  function buildMCQ(secs, count, rnd, o) {
    o = o || {}; var all = o.pool || secs, R = rnd || Math.random, P = prep(all), weak = o.weak || {};
    var cands = [], defs = [], lists = [];
    secs.forEach(function (sec) { sec.concepts.forEach(function (c) { cands.push({ c: c, sec: sec }); }); });
    all.forEach(function (sec) { sec.concepts.forEach(function (c) {
      var p = { c: c, sec: sec };
      if (c.kind === 'def' && words(tailOf(c)) >= 3 && words(tailOf(c)) <= 40) defs.push(p);
      if (c.kind === 'list' && listItems(c).length >= 3) lists.push({ p: p, items: listItems(c) });
    }); });
    var isWeak = function (p) { return (weak[p.c.term] || 0) > 0; };
    var wk = shuffle(cands.filter(isWeak), R), rest = shuffle(cands.filter(function (p) { return !isWeak(p); }), R);
    var queue = o.weakOnly ? wk : wk.slice(0, Math.ceil(count * 0.4)).concat(rest, wk.slice(Math.ceil(count * 0.4)));
    var seenSrc = {}; cands.forEach(function (p) { seenSrc[p.c.src] = 1; });
    var sents = []; secs.forEach(function (sec) { sec.sents.forEach(function (s) { if (!seenSrc[s] && goodSentence(s) && words(s) >= 9 && words(s) <= 40) sents.push({ s: s, sec: sec }); }); });
    var qs = [], usedStem = {}, usedSrc = {}, turn = 0;
    function take(q, src) { if (!q || junkQ(q)) return false; var k = q.stem.toLowerCase(); if (usedStem[k] || usedSrc[src]) return false; usedStem[k] = 1; usedSrc[src] = 1; qs.push(q); return true; }
    queue.forEach(function (p) {
      if (qs.length >= count) return;
      var c = p.c, order = c.kind === 'def' ? (turn % 2 ? ['term', 'desc', 'cloze'] : ['desc', 'term', 'cloze']) : c.kind === 'list' ? ['list', 'cloze'] : ['cloze'];
      for (var i = 0; i < order.length; i++) {
        var v = order[i], q = v === 'desc' ? qDefDesc(p, defs, R) : v === 'term' ? qDefTerm(p, defs, R) : v === 'list' ? qList(p, lists, R) : qCloze(c.src, c, p.sec, P, R);
        if (take(q, c.src)) { turn++; break; }
      }
    });
    if (!o.weakOnly) shuffle(sents, R).forEach(function (x) { if (qs.length < count) take(qCloze(x.s, null, x.sec, P, R), x.s); });
    qs = shuffle(qs, R); qs.forEach(function (q, i) { q.id = 'q' + i; });
    return qs;
  }
  function whyWrong(q, a) {
    if (q.type === 'desc' && q.from && q.from[a]) return 'That option describes "' + q.from[a] + '", not "' + q.concept + '".';
    if (q.type === 'list') return 'That option is actually listed in the material; the odd one out was a different idea.';
    if (q.type === 'term') return 'That term names a different idea in your material.';
    return 'That option does not match what your material says here.';
  }

  /* ---------- recall assessment ----------
     An offline checker cannot truly read meaning, so it compares idea coverage (idf-weighted, stem-aware, paraphrase tolerant),
     detects negation and copy-pasting, then asks the student to self-check against the model answer. Both feed the report. */
  var NEG = /\b(not|no|never|cannot|can't|isn't|aren't|doesn't|don't|without|neither|nor)\b/gi;
  var TIER_LABEL = { understood: 'Correct and sufficiently explained', incomplete: 'Correct but incomplete', partial: 'Partially understood', missing: 'Key ideas missing', misunderstood: 'Contradicts the material', irrelevant: 'Not addressed yet' };
  var TIER_CLASS = { understood: 'well', incomplete: 'clarify', partial: 'clarify', missing: 'weak', misunderstood: 'weak', irrelevant: 'weak' };
  var SELF = [0.15, 0.55, 0.9];
  function tierFromScore(sc) { return sc >= 0.62 ? 'understood' : sc >= 0.4 ? 'incomplete' : sc >= 0.22 ? 'partial' : sc >= 0.1 ? 'missing' : 'irrelevant'; }
  function copied(u, src) {
    var uw = tok(u); if (uw.length < 10) return false; var sw = ' ' + tok(src).join(' ') + ' ';
    for (var i = 0; i + 8 <= uw.length; i++) if (sw.indexOf(' ' + uw.slice(i, i + 8).join(' ') + ' ') >= 0) return true;
    return false;
  }
  function tierOf(user, src, question, course, term) {
    var u = String(user || '').trim();
    if (!u) return { tier: 'irrelevant', score: 0, feedback: 'No response was given. Even one sentence from memory helps: the effort of retrieving is what builds memory. Compare with the model answer below.', hit: [], missed: [], flag: '', copied: false };
    var ctx = ctxFor(LF.secs.length ? LF.secs : [{ sents: [src] }]), disp = {};
    (String(src).match(/[A-Za-z][A-Za-z'-]*/g) || []).forEach(function (w) { var k = stemw(w); if (!disp[k]) disp[k] = w.toLowerCase(); });
    var tI = {}; ideas(term || '').forEach(function (k) { tI[k] = 1; });
    var req = ideas(src).filter(function (k) { return !tI[k]; }); if (req.length < 2) req = ideas(src);
    var uI = {}; ideas(u).forEach(function (k) { uI[k] = 1; });
    var tot = 0, got = 0, hit = [], missed = [];
    req.forEach(function (k) {
      var w = idfOf(ctx, k); tot += w;
      if (uI[k]) { got += w; hit.push(disp[k] || k); return; }
      var near = Object.keys(uI).some(function (x) { return x.length >= 5 && k.length >= 5 && x.slice(0, 5) === k.slice(0, 5); });
      if (near) { got += w * 0.7; hit.push(disp[k] || k); } else missed.push(disp[k] || k);
    });
    var cov = tot ? got / tot : 0, score = cov, flag = '', g = null;
    var SE = W.StudyEngine;                              /* resolved at call time: it may load after this file */
    if (SE && SE.gradeAcademic) { try { g = SE.gradeAcademic(u, src, { question: question, courseCode: course }); } catch (e) {} }
    if (g && typeof g.score === 'number') { score = (cov + g.score) / 2; flag = g.flag || ''; }
    var par = function (s) { return (String(s).match(NEG) || []).length % 2; };
    if (par(u) !== par(src) && cov >= 0.25) flag = flag || 'negated';
    var w = words(u); if (w < 5) score = Math.min(score, 0.35);
    var cp = copied(u, src); if (cp) score *= 0.85;
    var tier = (flag === 'negated' || flag === 'reversed') ? 'misunderstood' : tierFromScore(score);
    if (tier === 'understood' && w < 8) tier = 'incomplete';
    hit = hit.slice(0, 4); missed = missed.slice(0, 4);
    var fb;
    if (tier === 'understood') fb = 'You covered this well in your own words' + (hit.length ? ', including ' + hit.join(', ') : '') + '. ' + (w >= 25 ? 'The explanation is well developed.' : 'One more sentence of detail would make it complete.');
    else if (tier === 'incomplete') fb = 'Good start: you captured ' + (hit.join(', ') || 'the core idea') + '. Also consider ' + (missed.join(', ') || 'the supporting details in the material') + '.';
    else if (tier === 'partial') fb = 'Part of this matches (' + (hit.join(', ') || 'some ideas') + '), but ' + (missed.join(', ') || 'important elements') + ' are missing or unclear.';
    else if (tier === 'misunderstood') fb = 'Your answer seems to ' + (flag === 'reversed' ? 'reverse the relationship' : 'say the opposite of') + ' what the material states. Re-read the model answer below.';
    else if (tier === 'missing') fb = 'The key ideas are not there yet' + (missed.length ? ' (look for ' + missed.join(', ') + ')' : '') + '. Study the model answer, then try again from memory.';
    else fb = 'This does not address the question yet. Look at the model answer and try again in your own words.';
    if (cp) fb += ' It also stays very close to the notes wording; closing the notes and explaining it differently builds stronger memory.';
    return { tier: tier, score: Math.round(score * 100) / 100, feedback: fb, hit: hit, missed: missed, flag: flag, copied: cp, uncertain: tier === 'partial' || tier === 'incomplete' };
  }
  function effScore(r) {
    if (!r) return 0;
    var s = r.self == null ? r.score : r.score * 0.4 + SELF[r.self] * 0.6;
    if (r.tier === 'misunderstood' && r.self == null) s = Math.min(s, 0.3);
    return Math.max(0, Math.min(1, s * (r.hint ? Math.max(0.8, 1 - 0.1 * r.hint) : 1)));
  }
  function effTier(r) { if (!r) return null; if (r.self == null) return r.tier; if (r.tier === 'misunderstood' && r.self < 2) return 'misunderstood'; return tierFromScore(effScore(r)); }

  /* ---------- scoring and report ---------- */
  function scoreQuiz(s) {
    var correct = 0, incorrect = 0, unanswered = 0, sure = 0, bySec = {};
    s.questions.forEach(function (q, i) {
      var a = s.answers[i], b = bySec[q.section] || (bySec[q.section] = { title: q.sectionTitle, n: 0, ok: 0 }); b.n++;
      if (a == null) unanswered++; else if (a === q.key) { correct++; b.ok++; } else { incorrect++; if (s.conf && s.conf[i] === 2) sure++; }
    });
    var total = s.questions.length;
    return { total: total, correct: correct, incorrect: incorrect, unanswered: unanswered, sureWrong: sure, pct: total ? Math.round(correct / total * 100) : 0, bySection: bySec };
  }
  function buildReport(sess, sec) {
    var by = {}, rel = [], miscon = [];
    sess.questions.forEach(function (q, i) {
      var r = sess.results[i]; if (!r) return;
      var t = effTier(r), cls = TIER_CLASS[t];
      if (!by[q.concept] || cls === 'weak') by[q.concept] = { term: q.term, cls: cls, tier: t, feedback: r.feedback };
      if (q.pair) rel.push({ a: q.pair[0], b: q.pair[1], ok: t === 'understood' || t === 'incomplete', q: q.q });
      if (t === 'misunderstood') miscon.push({ term: q.term, said: sess.answers[i] || '', note: r.feedback });
    });
    var well = [], clarify = [], weak = [];
    Object.keys(by).forEach(function (k) { var c = by[k]; (c.cls === 'well' ? well : c.cls === 'clarify' ? clarify : weak).push(c); });
    var vals = sess.results.filter(Boolean).map(effScore);
    var overall = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length * 100) : 0;
    var hints = sess.hints.filter(function (h) { return h > 0; }).length;
    var rec = weak.length ? 'Revisit ' + weak.slice(0, 3).map(function (c) { return c.term; }).join(', ') + ' before the next section. A revision is scheduled so you meet them again at the right time.' : clarify.length ? 'Clarify ' + clarify.slice(0, 3).map(function (c) { return c.term; }).join(', ') + ' with one more written explanation each.' : 'Your understanding is solid. A short exam will confirm it.';
    return { overall: overall, well: well, clarify: clarify, weak: weak, rel: rel, miscon: miscon, hints: hints, recommendation: rec,
      written: (well.length ? 'You explained ' + well.map(function (c) { return c.term; }).join(', ') + ' well. ' : 'No concept was fully explained yet. ') + (weak.length ? 'Needs work: ' + weak.map(function (c) { return c.term; }).join(', ') + '.' : clarify.length ? 'Needs clarification: ' + clarify.map(function (c) { return c.term; }).join(', ') + '.' : 'No major gaps detected.') };
  }

  /* =====================================================================================================
     STATE, PER-COURSE STORAGE, THROTTLED SYNC
     ===================================================================================================== */
  var STEPS = [1, 3, 7, 14, 30];                           /* spaced-repetition ladder, in days */
  var LF = W.__LF = {
    isOpen: false, view: 'overview', course: '', section: 0, page: 0, mode: '', secs: [], meta: null,
    quiz: null, recall: null, report: null, reviewFilter: 'mistakes', _preferView: null,
    settings: { count: 20, shuffle: true, hints: true, clock: true, timed: false, adaptive: true }
  };
  var STORE = null, root = null, modalFn = null;
  var skey = function () { return 'as_learn3_' + userId(); };
  function blankPlan() { return { reading: {}, recall: {}, quiz: {}, concept: {}, revision: {}, completion: {} }; }
  function migrate(s) {                                    /* v2 kept one course at a time under as_learn_<uid> (uid was 'me' by mistake) */
    [userId(), 'me'].forEach(function (u) {
      var o = LS.get('as_learn_' + u, null); if (!o || !o.course || s.courses[o.course]) return;
      var pl = (o.plan && o.plan[o.course]) || blankPlan();
      s.courses[o.course] = { section: o.section || 0, page: 0, quiz: o.quiz || null, recall: o.recall || null, report: o.report || null, plan: pl };
      (o.revisions || []).forEach(function (r) { r.stage = r.stage || 0; s.revisions.push(r); });
      if (o.settings) s.settings = o.settings;
    });
  }
  function store() {
    if (STORE && STORE._uid === userId()) return STORE;
    var s = LS.get(skey(), null);
    if (!s || s.v !== 3) { s = { v: 3, last: null, courses: {}, settings: null, weak: {}, revisions: [] }; migrate(s); }
    s._uid = userId(); STORE = s;
    if (s.settings) for (var k in s.settings) LF.settings[k] = s.settings[k];
    return s;
  }
  function cs() { var st = store(); return st.courses[LF.course] || (st.courses[LF.course] = { section: 0, page: 0, quiz: null, recall: null, report: null, plan: blankPlan() }); }
  function planOf() { var c = cs(); if (!c.plan) c.plan = blankPlan(); return c.plan; }
  function weakOf(course) { var st = store(); return st.weak[course || LF.course] || (st.weak[course || LF.course] = {}); }
  function bumpWeak(term, d) { var w = weakOf(); w[term] = Math.max(0, (w[term] || 0) + d); if (!w[term]) delete w[term]; }
  function mark(kind, idx, val) { planOf()[kind][idx] = val; persist(); }

  var pTimer = 0, warned = false;
  function persist(immediate) { if (immediate) return saveNow(); clearTimeout(pTimer); pTimer = setTimeout(saveNow, 350); }   /* one coalesced write, not one per tap */
  function saveNow() {
    clearTimeout(pTimer); pTimer = 0; if (!LF.course) return;
    var st = store(), c = cs();
    c.section = LF.section; c.page = LF.page; c.quiz = LF.quiz; c.recall = LF.recall; c.report = LF.report;
    st.last = { course: LF.course, view: LF.view, section: LF.section, at: now() }; st.settings = LF.settings;
    var out = {}; for (var k in st) if (k !== '_uid') out[k] = st[k];
    if (!LS.set(skey(), out) && !warned) { warned = true; toast('Phone storage is full: progress could not be saved.'); }
    queueSync();
  }
  W.addEventListener('pagehide', function () { saveNow(); flushTime(); });
  D.addEventListener('visibilitychange', function () { if (D.hidden) { saveNow(); flushTime(); } });

  /* sync: coalesced, backed off, and permanently disabled (local-only) if the tables do not exist, so a missing table can never
     spam the network or grow the queue (v2 retried every failed row on every tap and kept them all). */
  var Q = LS.get('as_learn_queue3', []), syncOff = false, syncTimer = 0, backoff = 4000, flushing = false;
  function canSync() { return !syncOff && userId() !== 'me' && !!sbClient(); }
  function putQ(t, row, key) { Q = Q.filter(function (q) { return !(q.t === t && q.k === key); }); Q.push({ t: t, k: key, row: row }); if (Q.length > 150) Q = Q.slice(-150); }
  function queueSync() {
    if (!canSync() || !LF.course) return;
    var p = planOf();
    putQ('progress', { user_id: userId(), course: LF.course, mat_key: LF.course, sections: LF.secs.map(function (s) { return { idx: s.idx, title: s.title, words: s.words, minutes: s.minutes }; }),
      reading: p.reading, recall: p.recall, quiz: p.quiz, concept: p.concept, revision: p.revision, completion: p.completion,
      last_pos: { section: LF.section, page: LF.page, view: LF.view }, updated_at: now() }, LF.course);
    [['quiz', LF.quiz], ['recall', LF.recall]].forEach(function (x) {
      var s = x[1]; if (!s) return;
      putQ('session', { id: s.id, user_id: userId(), course: LF.course, mat_key: LF.course, mode: x[0], section_idx: s.section, state: s, status: s.status, created_at: s.created, last_activity: now(), submitted_at: s.submitted || null, completed_at: s.completed || null }, s.id);
    });
    LS.set('as_learn_queue3', Q); scheduleFlush(3000);
  }
  function scheduleFlush(ms) { if (syncOff || syncTimer) return; syncTimer = setTimeout(function () { syncTimer = 0; flush(); }, ms); }
  function flush() {
    var cl = sbClient(); if (!canSync() || !cl || !navigator.onLine || !Q.length || flushing) return;
    flushing = true; var batch = Q; Q = []; LS.set('as_learn_queue3', Q);
    var tbl = { progress: ['learn_progress', 'user_id,course,mat_key'], session: ['learn_sessions', 'id'], mistake: ['learn_mistakes', 'id'], revision: ['learn_revisions', 'id'] }, failed = [], dead = false;
    Promise.all(batch.map(function (it) {
      var t = tbl[it.t]; if (!t) return null;
      var fail = function (e) { var msg = String(e && (e.code + ' ' + e.message) || e); if (/42P01|PGRST205|PGRST204|does not exist|schema cache|42501/i.test(msg)) dead = true; else failed.push(it); };
      try { return cl.from(t[0]).upsert(it.row, { onConflict: t[1] }).then(function (r) { if (r && r.error) fail(r.error); }, fail); } catch (e) { fail(e); return null; }
    })).then(function () {
      flushing = false;
      if (dead) { syncOff = true; Q = []; LS.set('as_learn_queue3', Q); return; }     /* local-only until the schema is installed */
      if (failed.length) { Q = failed.concat(Q).slice(-150); LS.set('as_learn_queue3', Q); backoff = Math.min(backoff * 2, 300000); scheduleFlush(backoff); } else backoff = 4000;
    });
  }
  W.addEventListener('online', function () { scheduleFlush(1500); });

  /* =====================================================================================================
     SPACED REVISION
     ===================================================================================================== */
  function addDays(n) { var d = new Date(); d.setDate(d.getDate() + n); d.setHours(8, 0, 0, 0); return d.toISOString(); }
  function dueList(course) {
    var t = Date.now();
    return store().revisions.filter(function (r) { return r.status === 'scheduled' && new Date(r.due_at).getTime() <= t && (!course || ck(r.course) === ck(course)); });
  }
  function scheduleRev(secIdx, terms, o) {
    o = o || {}; var st = store(), id = 'rv_' + LF.course + '_' + secIdx, ex = null;
    st.revisions.forEach(function (r) { if (r.id === id) ex = r; });
    if (ex && !o.force && ex.status === 'scheduled' && new Date(ex.due_at) > new Date()) { if (terms && terms.length) ex.weak = terms; persist(); return ex; }
    var stage = ex ? ex.stage || 0 : 0;
    if (o.advance === true) stage = Math.min(STEPS.length - 1, stage + 1); else if (o.advance === false) stage = 0;
    var row = { id: id, user_id: userId(), course: LF.course, mat_key: LF.course, section_idx: secIdx, due_at: addDays(STEPS[stage]), weak: terms || (ex && ex.weak) || [], stage: stage, status: 'scheduled', created_at: ex ? ex.created_at : now(), last_score: o.score != null ? o.score : (ex ? ex.last_score : null) };
    st.revisions = st.revisions.filter(function (r) { return r.id !== id; }); st.revisions.push(row);
    mark('revision', secIdx, { due: row.due_at, weak: row.weak, status: 'scheduled', stage: stage });
    if (canSync()) { putQ('revision', row, id); LS.set('as_learn_queue3', Q); scheduleFlush(3000); }
    return row;
  }

  /* =====================================================================================================
     SHELL (footer lives INSIDE the overlay: v2 appended it to <body> at z-index 6 under a z-index 70 overlay, so it was never visible)
     ===================================================================================================== */
  function css() {
    if (D.getElementById('lf-css')) return;
    var st = D.createElement('style'); st.id = 'lf-css';
    st.textContent = [
      '#lf-root{--lf-bg:#eef1f4;--lf-card:#fff;--lf-sub:#e6ebef;--lf-bd:#cdd4db;--lf-tx:#0e1217;--lf-mut:#56616b;--lf-bar:#fff;--lf-ok:#047857;--lf-warn:#b45309;--lf-bad:#be123c;--lf-info:#0e7490;--lf-okbg:rgba(16,185,129,.14);--lf-warnbg:rgba(245,158,11,.16);--lf-badbg:rgba(244,63,94,.12);--lf-infobg:rgba(6,182,212,.14)}',
      'html.dark #lf-root{--lf-bg:#02120c;--lf-card:#07271d;--lf-sub:#0b3527;--lf-bd:#0d3f2e;--lf-tx:#e7fff5;--lf-mut:#8fb8a9;--lf-bar:#041b13;--lf-ok:#34d399;--lf-warn:#fbbf24;--lf-bad:#fb7185;--lf-info:#22d3ee;--lf-okbg:rgba(16,185,129,.16);--lf-warnbg:rgba(245,158,11,.16);--lf-badbg:rgba(244,63,94,.16);--lf-infobg:rgba(6,182,212,.16)}',
      '#lf-root{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;background:var(--lf-bg);color:var(--lf-tx);font-family:"Plus Jakarta Sans",system-ui,sans-serif;-webkit-tap-highlight-color:transparent}',
      '#lf-root *{box-sizing:border-box}#lf-root button{font-family:inherit;color:inherit}',
      '#lf-root .lf-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#0d9488 transparent}',
      '#lf-root .lf-wrap{max-width:860px;margin:0 auto;padding:0 14px 28px}',
      '.lf-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 10px;margin:0 -14px 12px;background:var(--lf-bar);border-bottom:1px solid var(--lf-bd)}',
      '.lf-foot{flex:0 0 auto;border-top:1px solid var(--lf-bd);background:var(--lf-bar);padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px))}',
      '.lf-foot>div{display:flex;gap:8px;max-width:860px;margin:0 auto}',
      '.lf-h{font-weight:800;font-size:1.1rem;line-height:1.25}.lf-sub{color:var(--lf-mut);font-size:.76rem;line-height:1.5}.lf-b{font-weight:800}',
      '.lf-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:.68rem;font-weight:800;white-space:nowrap}',
      '.lf-well{background:var(--lf-okbg);color:var(--lf-ok)}.lf-clarify{background:var(--lf-warnbg);color:var(--lf-warn)}.lf-weak{background:var(--lf-badbg);color:var(--lf-bad)}.lf-info{background:var(--lf-infobg);color:var(--lf-info)}',
      '.lf-prog{height:6px;border-radius:999px;background:var(--lf-sub);overflow:hidden;margin:10px 0}.lf-prog>i{display:block;height:100%;background:linear-gradient(90deg,#10b981,#06b6d4);transition:width .3s}',
      '.lf-card{background:var(--lf-card);border:1px solid var(--lf-bd);border-radius:1.15rem;padding:16px;margin-bottom:12px;display:block;width:100%;text-align:left}',
      'button.lf-card{cursor:pointer}button.lf-card:active{transform:scale(.99)}.lf-warncard{border-color:#f59e0b}',
      '.lf-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.lf-grow{flex:1;min-width:0}.lf-between{justify-content:space-between}',
      '.lf-btn,.lf-btn2{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:46px;padding:.65rem 1rem;border-radius:.95rem;font-weight:800;font-size:.84rem;cursor:pointer;border:1px solid transparent;line-height:1.2}',
      '.lf-btn{background:linear-gradient(135deg,#059669,#10b981 55%,#06b6d4);color:#fff!important}.lf-btn2{background:var(--lf-sub);border-color:var(--lf-bd)}',
      '.lf-btn[disabled],.lf-btn2[disabled]{opacity:.45}.lf-sm{min-height:38px;padding:.45rem .8rem;font-size:.76rem}',
      '.lf-back{flex:0 0 auto;width:42px;height:42px;border-radius:12px;border:1px solid var(--lf-bd);background:var(--lf-sub);font-size:1.05rem;cursor:pointer}',
      '.lf-opt{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;padding:12px;margin-bottom:8px;border-radius:14px;border:1px solid var(--lf-bd);background:var(--lf-card);cursor:pointer;font-size:.86rem;line-height:1.45;min-height:48px}',
      '.lf-opt.sel{border-color:#10b981;background:var(--lf-okbg);box-shadow:0 0 0 2px rgba(16,185,129,.25)}.lf-opt.good{border-color:#10b981;background:var(--lf-okbg)}.lf-opt.bad{border-color:#f43f5e;background:var(--lf-badbg)}',
      '.lf-letter{flex:0 0 26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:.72rem;background:var(--lf-sub);color:var(--lf-ok)}',
      '.lf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(40px,1fr));gap:6px}',
      '.lf-grid button{height:40px;border-radius:10px;border:1px solid var(--lf-bd);background:var(--lf-card);color:var(--lf-mut);font-weight:800;font-size:.72rem;cursor:pointer;position:relative}',
      '.lf-grid button.done{background:var(--lf-okbg);color:var(--lf-ok);border-color:#10b981}.lf-grid button.cur{box-shadow:0 0 0 2px #06b6d4}.lf-grid button.flag:after{content:"";position:absolute;top:3px;right:3px;width:8px;height:8px;border-radius:50%;background:#f59e0b}',
      '.lf-tool{display:flex;align-items:center;gap:6px;background:var(--lf-sub);border:1px solid var(--lf-bd);border-radius:12px;padding:6px 10px;font-size:.72rem;font-weight:700;color:var(--lf-mut);min-height:38px}',
      '.lf-tool select,.lf-tool input[type=number]{background:var(--lf-card);color:var(--lf-tx);border:1px solid var(--lf-bd);border-radius:8px;padding:4px 6px;font-size:.74rem;max-width:90px}',
      '.lf-tool input[type=checkbox]{accent-color:#10b981;width:18px;height:18px}',
      '.lf-ta{width:100%;min-height:150px;margin-top:8px;padding:12px;border-radius:14px;border:1px solid var(--lf-bd);background:var(--lf-sub);color:var(--lf-tx);font:inherit;font-size:16px;line-height:1.6;resize:vertical}',
      '.lf-read p{font-size:.95rem;line-height:1.75;margin:0 0 12px}',
      '.lf-conf{display:flex;gap:6px;margin-top:10px}.lf-conf button{flex:1;min-height:40px;border-radius:12px;border:1px solid var(--lf-bd);background:var(--lf-sub);font-size:.72rem;font-weight:800;cursor:pointer}.lf-conf button.on{border-color:#06b6d4;background:var(--lf-infobg);color:var(--lf-info)}',
      '.lf-modal{position:absolute;inset:0;z-index:20;background:rgba(2,18,12,.72);display:grid;place-items:center;padding:18px}.lf-modal .lf-card{max-width:420px;margin:0}',
      '.lf-toast{position:absolute;left:50%;bottom:calc(86px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:30;background:#05140e;color:#ecfff7;border:1px solid rgba(16,185,129,.4);padding:10px 14px;border-radius:12px;font-size:.78rem;font-weight:700;max-width:86%;text-align:center}',
      '.lf-map{width:100%;height:auto;background:var(--lf-sub);border-radius:14px;border:1px solid var(--lf-bd)}',
      '@media (prefers-reduced-motion:reduce){.lf-prog>i{transition:none}}'
    ].join('\n');
    D.head.appendChild(st);
  }
  function shell() {
    if (root && D.body.contains(root)) return root;
    css();
    root = D.createElement('div'); root.id = 'lf-root'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Learning cycle');
    root.innerHTML = '<div class="lf-scroll" id="lf-scroll"></div><div class="lf-foot" id="lf-foot" hidden></div><div class="lf-toast" id="lf-toast" hidden></div>';
    D.body.appendChild(root); bind(); return root;
  }
  var keepNext = false;
  function renderKeep() { keepNext = true; render(); }
  function paint(html, foot, keepScroll) {
    shell(); keepScroll = keepScroll || keepNext; keepNext = false;
    var sc = D.getElementById('lf-scroll'), top = sc.scrollTop;
    sc.innerHTML = '<div class="lf-wrap">' + html + '</div>';
    var f = D.getElementById('lf-foot'); f.hidden = !foot; f.innerHTML = foot ? '<div>' + foot + '</div>' : '';
    sc.scrollTop = keepScroll ? top : 0;
  }
  var toastT = 0;
  function toast(msg) { if (!root) return; var t = D.getElementById('lf-toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 3200); }
  function confirmBox(title, msg, ok, fn) {
    shell(); modalFn = fn; var m = D.createElement('div'); m.className = 'lf-modal'; m.id = 'lf-modal';
    m.innerHTML = '<div class="lf-card"><div class="lf-h" style="font-size:1rem">' + E(title) + '</div><p class="lf-sub" style="margin:8px 0 14px">' + E(msg) + '</p><div class="lf-row"><button class="lf-btn2 lf-grow" data-a="mcancel">Cancel</button><button class="lf-btn lf-grow" data-a="mok">' + E(ok) + '</button></div></div>';
    root.appendChild(m);
  }
  var attrs = function (d) { var s = ''; for (var k in (d || {})) s += ' data-' + k + '="' + E(d[k]) + '"'; return s; };
  var chip = function (c, t) { return '<span class="lf-chip lf-' + c + '">' + t + '</span>'; };
  var btn = function (a, t, o) { o = o || {}; return '<button class="lf-btn' + (o.s ? '2' : '') + (o.g ? ' lf-grow' : '') + (o.sm ? ' lf-sm' : '') + '" data-a="' + a + '"' + attrs(o.d) + (o.off ? ' disabled' : '') + '>' + t + '</button>'; };
  var prog = function (i, n) { return '<div class="lf-prog"><i style="width:' + (n ? Math.round(i / n * 100) : 0) + '%"></i></div>'; };
  function bar(title, sub, back) { return '<div class="lf-bar"><button class="lf-back" data-a="back" data-to="' + (back || 'overview') + '" aria-label="Back">&#8592;</button><div class="lf-grow"><div class="lf-h">' + E(title) + '</div><div class="lf-sub">' + E(sub || '') + '</div></div></div>'; }

  /* =====================================================================================================
     STUDY TIME: practice counts toward the Study Hub hours (U.sh.log is what Home and the weekly totals read)
     ===================================================================================================== */
  var TRK = { course: '', date: '', id: '', base: 0, act: 0, last: 0, lt: 0, t0: 0, timer: 0 }, IDLE_MS = 90000, DAY_CAP = 240;
  function isoLocal() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function shState() { try { if (W.__sh && W.__sh.state) return W.__sh.state(); if (typeof U !== 'undefined' && U) { U.sh = U.sh || {}; U.sh.log = U.sh.log || []; return U.sh; } } catch (e) {} return null; }
  function courseLabel(key) { try { var cs = (W.as2Courses && W.as2Courses()) || []; for (var i = 0; i < cs.length; i++) if (cs[i] && ck(cs[i].code) === ck(key)) return cs[i].code; } catch (e) {} return key; }
  function touch() { TRK.last = Date.now(); }
  function trackBegin(key) {
    if (TRK.course && ck(TRK.course) === ck(key)) { touch(); return; }
    flushTime();
    var s = shState(), today = isoLocal(), id = 'lf_' + today + '_' + ck(key), e = null;
    if (s) (s.log || []).forEach(function (x) { if (x.id === id) e = x; });
    TRK.course = key; TRK.date = today; TRK.id = id; TRK.base = e ? (e.focused || 0) : 0; TRK.act = 0; TRK.t0 = Date.now(); TRK.lt = Date.now(); touch();
    if (!TRK.timer) TRK.timer = setInterval(trackTick, 1000);
  }
  function trackTick() {
    var now = Date.now(), dt = Math.min(Math.max(now - (TRK.lt || now), 0), 2500); TRK.lt = now;   // a sleeping phone must not add a lump of time
    if (!LF.isOpen || !TRK.course || D.hidden) return;
    if (now - TRK.last <= IDLE_MS) { TRK.act += dt; if (Math.floor(TRK.act / 30000) !== Math.floor((TRK.act - dt) / 30000)) flushTime(); }   // saved about every 30 s of real activity
  }
  function flushTime() {
    var t = TRK; if (!t.course) return;
    var mins = Math.round(t.act / 60000); if (mins < 1) return;
    var s = shState(); if (!s) return;
    try { if (typeof U !== 'undefined' && U && U.role === 'lecturer') return; } catch (e) {}
    if (s.active) return;                                          // a timed Study session is running and already counts this time
    var today = t.date, log = s.log = s.log || [], e = null, others = 0;
    log.forEach(function (x) { if (x.id === t.id) e = x; else if (x.date === today && x.method === 'Practice') others += x.focused || 0; });
    var focused = Math.min(t.base + mins, Math.max(0, DAY_CAP - others)); if (focused <= 0) return;
    if (!e) { e = { id: t.id, date: today, course: courseLabel(t.course), topic: 'Practice: quizzes, recall and reading', method: 'Practice', planned: focused, focused: 0, running: 0, status: 'done', valid: false, understanding: 0, met: '', difficulties: '', notes: '', planId: null }; log.push(e); }
    e.focused = focused; e.running = focused; e.planned = Math.max(e.planned || 0, focused); e.valid = focused >= 5;
    if (e.valid) { try { var rl = (U.readLog = U.readLog || {}), d = (rl[today] = rl[today] || []); if (d.indexOf(e.course) < 0) d.push(e.course); } catch (er) {} }
    if (log.length > 400) s.log = log.slice(-400);
    try { if (typeof save === 'function') save(); } catch (er) {}
  }
  function trackEnd() { flushTime(); clearInterval(TRK.timer); TRK.timer = 0; TRK.course = ''; }
  function timeNote() {
    flushTime(); var s = shState(), e = null; if (s) (s.log || []).forEach(function (x) { if (x.id === TRK.id) e = x; });
    if (!e || !e.focused) return '';
    return '<div class="lf-card"><b style="font-size:.85rem">Study time counted</b><p class="lf-sub" style="margin-top:4px">' + e.focused + ' min of practice for this course today now counts toward your study hours' + (e.focused < 5 ? '. A day needs 5 minutes to count toward your streak.' : '.') + '</p></div>';
  }

  /* =====================================================================================================
     OPEN / LAUNCH / NAVIGATION
     ===================================================================================================== */
  var BACK = { gen: 'modes', overview: 'exit', pick: 'exit', empty: 'exit', reading: 'overview', modes: 'overview', quiz: 'modes', quizconfirm: 'quiz', quizresult: 'modes', quizreview: 'quizresult', recall: 'modes', recallreview: 'recall', report: 'recallreview', decision: 'report', plan: 'overview' };
  function openCourse(key) {
    trackBegin(key);
    LF.course = key; LF.meta = metaOf(key); LF.secs = segment(LF.meta.text, key);
    var c = cs(); LF.section = Math.min(Math.max(0, c.section || 0), LF.secs.length - 1); LF.page = c.page || 0;
    LF.quiz = c.quiz || null; LF.recall = c.recall || null; LF.report = c.report || null; LF.mode = '';
    var q = LF.quiz; if (q && q.questions) { var n = q.questions.length; q.conf = q.conf || q.questions.map(function () { return null; }); q.flags = q.flags || q.questions.map(function () { return false; }); q.active = q.active || 0; q.i = Math.max(0, Math.min(n - 1, q.i || 0)); }
    var r = LF.recall; if (r && r.questions) { r.hints = (r.hints || []).map(function (h) { return h ? (+h || 1) : 0; }); r.i = Math.max(0, Math.min(r.questions.length - 1, r.i || 0)); }
  }
  function launch(course, mode, alt) {
    var key = findKey(course, alt);
    LF.isOpen = true; shell(); root.style.display = 'flex';
    if (!key) { LF.course = ''; LF.meta = null; LF.secs = []; LF.view = 'empty'; return render(); }
    openCourse(key);
    var qa = LF.quiz && LF.quiz.status === 'active', ra = LF.recall && LF.recall.status === 'active';
    if (mode === 'quiz') { if (qa) LF.view = 'quiz'; else return startQuiz(false, false); }
    else if (mode === 'recall') { if (ra) LF.view = 'recall'; else return startRecall(); }
    else if (mode === 'resume') LF.view = qa ? 'quiz' : ra ? 'recall' : 'modes';
    else if (mode === 'plan' || mode === 'modes' || mode === 'reading') LF.view = mode;
    else LF.view = 'overview';
    render();
  }
  function open(course) { var v = LF._preferView; LF._preferView = null; launch(course, v || 'overview'); }   /* v2-compatible entry point */
  function close() {
    saveNow(); trackEnd(); LF.isOpen = false; stopTick(); if (root) root.style.display = 'none';
    try { W.dispatchEvent(new CustomEvent('lf:close')); } catch (e) {}
  }
  function goBack(to) { if (!to || to === 'exit') return close(); LF.view = to; render(); }
  function handleBack() { if (!LF.isOpen) return false; goBack(BACK[LF.view]); return true; }
  function render() {
    if (!LF.isOpen) return;
    root.style.display = 'flex';
    var ta = D.getElementById('lf-ans'); if (ta && LF.recall && LF.view === 'recall') LF.recall.answers[LF.recall.i] = ta.value;   /* never lose typing on a re-render */
    var v = LF.view; stopTick();
    if (!LF.course && v !== 'empty' && v !== 'pick') v = LF.view = 'pick';
    var fn = { gen: genView, overview: overview, reading: reading, modes: modes, quiz: quiz, quizconfirm: quizconfirm, quizresult: quizresult, quizreview: quizreview, recall: recall, recallreview: recallreview, report: report, decision: decision, plan: plan, pick: pick, empty: empty }[v] || overview;
    fn();
  }

  /* =====================================================================================================
     SCREENS
     ===================================================================================================== */
  function empty() {
    paint(bar('No notes yet', 'Study Hub', 'exit') + '<div class="lf-card"><b>There is nothing to learn from yet.</b><p class="lf-sub" style="margin-top:6px">Paste lecture notes or upload a PDF in the Materials tab of this course, then come back. The learning cycle is built from your own material.</p></div>', btn('back', 'Back to Study Hub', { g: 1, d: { to: 'exit' } }));
  }
  function pick() {
    var ks = matKeys();
    paint(bar('Choose a course', 'Your saved materials', 'exit') + '<div class="lf-card">' + (ks.length ? ks.map(function (k) { return '<button class="lf-opt" data-a="openCourse" data-k="' + E(k) + '"><span class="lf-letter">' + E(k.slice(0, 2)) + '</span><span>' + E(k) + '<div class="lf-sub">' + metaOf(k).words + ' words</div></span></button>'; }).join('') : '<p class="lf-sub">No material yet. Add notes in the Study Hub first.</p>') + '</div>');
  }
  function dueBanner() {
    var due = dueList(LF.course); if (!due.length) return '';
    return '<div class="lf-card lf-warncard"><b style="color:var(--lf-warn)">Revision due</b><p class="lf-sub" style="margin:4px 0 8px">Reviewing right when you are about to forget is the most efficient way to remember.</p>' +
      due.map(function (r) { return '<div class="lf-row" style="margin-top:6px"><div class="lf-grow"><b style="font-size:.82rem">Section ' + (r.section_idx + 1) + '</b><div class="lf-sub">Focus: ' + E((r.weak || []).slice(0, 4).join(', ') || 'reinforcement') + '</div></div>' + btn('startRev', 'Revise', { sm: 1, d: { id: r.id } }) + '</div>'; }).join('') + '</div>';
  }
  function tools() {
    var s = LF.settings, chk = function (k, label) { return '<label class="lf-tool"><input type="checkbox" data-c="chk" data-k="' + k + '"' + (s[k] ? ' checked' : '') + '> ' + label + '</label>'; };
    return '<label class="lf-tool">Section <select data-c="sec">' + LF.secs.map(function (x) { return '<option value="' + x.idx + '"' + (x.idx === LF.section ? ' selected' : '') + '>' + (x.idx + 1) + '</option>'; }).join('') + '</select></label>' +
      '<label class="lf-tool">Questions <input type="number" min="5" max="20" step="1" value="' + s.count + '" data-c="count"></label>' +
      chk('shuffle', 'Shuffle') + chk('hints', 'Hints') + chk('clock', 'Clock') + chk('timed', 'Timed exam') + chk('adaptive', 'Target weak spots') + (W.AI && W.AI.setConsent ? '<label class="lf-tool"><input type="checkbox" data-c="ai"' + (aiState() === 'yes' ? ' checked' : '') + '> AI-written questions</label>' : '') +
      '<button class="lf-tool" data-a="export">Export</button><button class="lf-tool" data-a="reset">Reset</button>';
  }
  function overview() {
    var m = LF.meta, p = planOf(), done = Object.keys(p.completion).length, mins = LF.secs.reduce(function (a, s) { return a + s.minutes; }, 0);
    paint(bar(m.course, m.filename, 'exit') + dueBanner() +
      '<div class="lf-card"><div class="lf-row">' + chip('info', m.pages + ' pages') + chip('well', LF.secs.length + ' sections') + chip('clarify', '~' + mins + ' min read') + '</div>' +
      '<p class="lf-sub" style="margin-top:10px">' + E(m.filename) + ' &middot; ' + m.words + ' words &middot; added ' + (m.added ? E(m.added) : 'earlier') + '</p>' +
      '<p style="font-size:.84rem;margin-top:8px;line-height:1.55">Read a section, recall it in your own words, then test yourself. Progress below counts real learning activity, not pages opened.</p>' +
      prog(done, LF.secs.length) + '<div class="lf-sub">' + done + ' of ' + LF.secs.length + ' sections completed &middot; last position: Section ' + (LF.section + 1) + '</div></div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Learning sections</div>' + LF.secs.map(function (s) {
        var st = p.completion[s.idx] ? chip('well', 'Completed') : p.reading[s.idx] ? chip('clarify', 'In progress') : chip('info', 'Not started');
        return '<div class="lf-row" style="padding:10px 0;border-top:1px solid var(--lf-bd)"><div class="lf-grow"><b style="font-size:.85rem">Section ' + (s.idx + 1) + ' &mdash; ' + E(s.title) + '</b><div class="lf-sub">' + s.words + ' words &middot; ' + s.minutes + ' min &middot; ' + s.concepts.length + ' concepts</div></div>' + st + btn('openSec', 'Open', { s: 1, sm: 1, d: { i: s.idx } }) + '</div>';
      }).join('') + '</div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Session tools</div><div class="lf-row" style="margin-top:8px">' + tools() + '</div></div>',
      btn('view', 'Continue Reading', { s: 1, g: 1, d: { v: 'reading' } }) + btn('view', 'Start Practice', { g: 1, d: { v: 'modes' } }) + btn('view', 'Plan', { s: 1, d: { v: 'plan' } }));
  }
  function reading() {
    var sec = LF.secs[LF.section]; if (!sec) { LF.view = 'overview'; return render(); }
    var pages = pagesOf(sec), n = pages.length; LF.page = Math.max(0, Math.min(n - 1, LF.page));
    var old = planOf().reading[sec.idx]; mark('reading', sec.idx, { page: LF.page, pages: n, done: LF.page === n - 1 || !!(old && old.done), at: now() });
    var body = pages[LF.page].split('\n\n').map(function (p) { return '<p>' + E(p) + '</p>'; }).join('');
    var last = LF.page >= n - 1, hasNext = LF.section < LF.secs.length - 1;
    paint(bar('Section ' + (sec.idx + 1) + ' \u2014 ' + sec.title, 'Page ' + (LF.page + 1) + ' of ' + n + ' \u00b7 ' + sec.minutes + ' min', 'overview') +
      '<div class="lf-card lf-read"><div class="lf-sub">READING PROGRESS</div>' + prog(LF.page + 1, n) + body + '</div>' +
      '<div class="lf-card"><div class="lf-sub">Concepts in this section</div><div class="lf-row" style="margin-top:8px">' + (sec.concepts.slice(0, 14).map(function (c) { return chip('info', E(c.term)); }).join('') || '<span class="lf-sub">No definitions detected: use Active Recall to explain the main ideas.</span>') + '</div></div>',
      btn('pg', '&#8592; Previous', { s: 1, d: { d: -1 }, off: LF.page === 0 }) +
      (!last ? btn('pg', 'Next page &#8594;', { g: 1, d: { d: 1 } }) : btn('view', 'Test yourself &#8594;', { g: 1, d: { v: 'modes' } })) +
      (last && hasNext ? btn('nextSec', 'Next section', { s: 1 }) : btn('view', 'Overview', { s: 1, d: { v: 'overview' } })));
  }
  function modes() {
    var sec = LF.secs[LF.section] || LF.secs[0], resume = '', weakN = Object.keys(weakOf()).length;
    if (LF.quiz && LF.quiz.status === 'active') resume += '<div class="lf-card lf-row"><div class="lf-grow"><b style="font-size:.85rem">Quiz in progress</b><div class="lf-sub">' + LF.quiz.answers.filter(function (a) { return a != null; }).length + '/' + LF.quiz.questions.length + ' answered</div></div>' + btn('view', 'Resume', { d: { v: 'quiz' } }) + '</div>';
    if (LF.recall && LF.recall.status === 'active') resume += '<div class="lf-card lf-row"><div class="lf-grow"><b style="font-size:.85rem">Active Recall in progress</b><div class="lf-sub">' + LF.recall.results.filter(Boolean).length + '/' + LF.recall.questions.length + ' answered</div></div>' + btn('view', 'Resume', { d: { v: 'recall' } }) + '</div>';
    var card = function (a, d, tags, title, text) { return '<button class="lf-card" data-a="' + a + '"' + attrs(d) + '><div class="lf-row">' + tags + '</div><b style="display:block;margin:8px 0 4px">' + title + '</b><span class="lf-sub">' + text + '</span></button>'; };
    paint(bar('Choose how to practise', 'Section ' + (LF.section + 1) + ' \u2014 ' + (sec ? sec.title : ''), 'overview') + dueBanner() + resume +
      card('startQuiz', { s: '0', c: '0' }, chip('info', 'Quick Quiz') + chip('well', LF.settings.count + ' questions'), 'Mixed exam across all sections', 'Definitions, fill-the-gap and list questions with four options. Mixing topics (interleaving) makes memory last longer. Score, corrections and mistake analysis follow.') +
      card('startQuiz', { s: '1', c: '1' }, chip('info', 'Section exam') + chip('well', '5-10 questions'), 'Just this section', 'A short exam on Section ' + (LF.section + 1) + ' only.') +
      card('startRecall', {}, chip('well', 'Active Recall') + chip('clarify', 'Open-ended'), 'Explain concepts in your own words', 'Retrieval from memory is the strongest study technique. Hints on request, a model answer, a self-check, then a conceptual report.') +
      (weakN ? card('startQuiz', { s: '0', c: '0', w: '1' }, chip('weak', 'Weak spots') + chip('info', weakN + ' concepts'), 'Fix what you got wrong', 'A 10-question quiz built only from concepts you previously missed.') : '') +
      '<div class="lf-card"><div class="lf-sub">Session tools</div><div class="lf-row" style="margin-top:8px">' + tools() + '</div></div>');
  }

  /* ---------- quiz ---------- */

  /* ---------- AI-written questions: optional, only with the student's agreement ---------- */
  var AI_MAX_CHARS = 12000, AI_PER_SEC = 2400, askFn = null;
  function aiState() { try { return W.AI && W.AI.state ? W.AI.state() : (W.AI && W.AI.consent && W.AI.consent() ? 'yes' : null); } catch (e) { return null; } }
  function normTxt(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function aiPickSections(scope) {
    var pool = scope.filter(function (x) { return x && x.words >= 60; }); if (!pool.length) pool = scope.slice(0, 1);
    var pick = [], k = Math.min(6, pool.length), step = pool.length / k;
    for (var i = 0; i < k; i++) pick.push(pool[Math.floor((i + Math.random()) * step)] || pool[pool.length - 1]);
    var per = Math.min(AI_PER_SEC, Math.floor(AI_MAX_CHARS / pick.length)), out = [];
    pick.forEach(function (x) {
      var t = x.text.replace(/\s+/g, ' ').trim(); if (t.length > per) { t = t.slice(0, per); var cut = t.lastIndexOf('. '); if (cut > per * 0.5) t = t.slice(0, cut + 1); }
      out.push({ idx: x.idx, title: x.title, text: t });
    });
    return out;
  }
  function aiPrompt(blocks, n) {
    return 'You write university exam practice questions using ONLY the notes below. Write ' + n + ' multiple-choice questions spread across the sections.\n' +
      'Rules: each question has exactly 4 options and exactly one correct answer; the wrong options must be plausible and about the same topic; never use "all of the above" or "none of the above"; ' +
      'ask about ideas, causes, comparisons, definitions, names and dates, never about headings, slide numbers or layout; each question must make sense on its own without seeing the notes.\n' +
      'For every question include "evidence": an exact quote of at most 25 words copied from the notes that proves the correct answer.\n' +
      'Reply with JSON only, no other text, in this shape: {"questions":[{"section":1,"stem":"...","options":["...","...","...","..."],"answer":0,"evidence":"...","explanation":"one short sentence"}]}\n' +
      '"answer" is the index 0 to 3 of the correct option. "section" is the section number below.\n\nNOTES\n' +
      blocks.map(function (b, i) { return '[Section ' + (i + 1) + ': ' + b.title + ']\n' + b.text; }).join('\n\n');
  }
  function aiSalvage(t) {
    return (t.match(/\{[^{}]*"stem"[^{}]*\}/g) || []).map(function (m) { try { return JSON.parse(m); } catch (e) { return null; } }).filter(Boolean);
  }
  function aiParse(text) {
    var t = String(text || '').replace(/```(?:json)?/gi, ''), a = t.indexOf('{'), z = t.lastIndexOf('}'); if (a < 0 || z <= a) return aiSalvage(t);
    try { var d = JSON.parse(t.slice(a, z + 1)); return Array.isArray(d) ? d : (d && d.questions) || []; } catch (e) { return aiSalvage(String(text || '')); }
  }
  function aiValidate(arr, blocks) {
    var notes = normTxt(blocks.map(function (b) { return b.text; }).join(' ')), out = [], seen = {};
    (arr || []).forEach(function (q) {
      if (!q || typeof q.stem !== 'string' || !Array.isArray(q.options) || q.options.length !== 4) return;
      var stem = q.stem.trim(), opts = q.options.map(function (o) { return String(o == null ? '' : o).trim(); }), ans = Number(q.answer);
      if (stem.length < 15 || stem.length > 300 || !(ans >= 0 && ans <= 3) || ans !== Math.floor(ans)) return;
      if (opts.some(function (o) { return !o || o.length > 180 || /^(?:all|none|both)\s+of\s+the\s+above/i.test(o); })) return;
      var low = {}; opts.forEach(function (o) { low[o.toLowerCase()] = 1; }); if (Object.keys(low).length !== 4) return;
      var ev = String(q.evidence || '').trim(); if (ev.length < 12) return;
      var parts = ev.split(/\.\.\.|\u2026/).map(normTxt).filter(function (x) { return x.length >= 8; });
      if (!parts.length || !parts.every(function (x) { return notes.indexOf(x) >= 0; })) return;           // the proof must really be in the student's notes
      var key = normTxt(stem); if (seen[key]) return; seen[key] = 1;
      var b = blocks[Math.max(0, Math.min(blocks.length - 1, (Number(q.section) || 1) - 1))], pairs = shuffle(opts.map(function (o, i) { return { t: o, ok: i === ans }; }));
      out.push({ type: 'ai', ai: true, stem: stem, options: pairs.map(function (x) { return x.t; }), from: [null, null, null, null], key: pairs.findIndex(function (x) { return x.ok; }),
        explanation: (q.explanation ? String(q.explanation).trim() + ' ' : '') + 'Your notes: "' + ev + '"', concept: stem.slice(0, 60), conceptId: 'ai' + out.length, section: b.idx, sectionTitle: b.title });
    });
    return out;
  }
  function genAI(scope, want) {
    var blocks = aiPickSections(scope); if (!blocks.length) return Promise.resolve({ ok: false, message: 'No notes to use.' });
    return W.AI.ask(aiPrompt(blocks, want), 'quiz').then(function (r) {
      if (!r || !r.ok) return { ok: false, message: r && r.message, reason: r && r.reason };
      var qs = aiValidate(aiParse(r.text), blocks);
      return { ok: qs.length >= 3, questions: qs.slice(0, want), provider: r.provider, got: qs.length };
    }, function () { return { ok: false }; });
  }
  function askBox(title, msg, yes, no, fn) {
    shell(); askFn = fn; var m = D.createElement('div'); m.className = 'lf-modal'; m.id = 'lf-modal';
    m.innerHTML = '<div class="lf-card"><div class="lf-h" style="font-size:1rem">' + E(title) + '</div><p class="lf-sub" style="margin:8px 0 14px;line-height:1.55">' + E(msg) + '</p><div class="lf-row"><button class="lf-btn2 lf-grow" data-a="askno">' + E(no) + '</button><button class="lf-btn lf-grow" data-a="askyes">' + E(yes) + '</button></div></div>';
    root.appendChild(m);
  }
  function genView() {
    paint(bar('Writing your questions', 'AI help', 'modes') + '<div class="lf-card" style="text-align:center"><div class="lf-h">Writing questions from your notes...</div><p class="lf-sub" style="margin-top:8px">This usually takes 5 to 20 seconds. If the AI is busy you get the basic questions instead.</p><div class="lf-prog"><i style="width:60%"></i></div></div>');
  }

  /* A past-question paper with "ANSWER: B" lines is used as it is: real questions, the paper's own answers, no AI. */
  function pastQuestions(text) {
    /* A. or (a) or a)  ...  then ANSWER: B, Answer - b or Ans: (b) */
    var END = '(?!\\bAns(?:wer)?\\s*[:\\-])', gap = '((?:' + END + '[\\s\\S]){1,220}?)', opt = function (l) { return '\\s+\\(?' + l + '\\s*[.)]\\s+'; };
    var re = new RegExp('(?:^|\\s)\\d{1,3}\\s*[.)]\\s*((?:' + END + '[\\s\\S]){8,400}?)' + opt('A') + gap + opt('B') + gap + opt('C') + gap + opt('D') + gap +
      '\\s+Ans(?:wer)?\\s*[:\\-]\\s*\\(?([A-D])(?![A-Za-z])', 'gi'), out = [], seen = {}, m;
    var tidy = function (s) { return s.replace(/\s+/g, ' ').trim(); };
    while ((m = re.exec(String(text || '')))) {
      var stem = tidy(m[1]); if (seen[stem]) continue; seen[stem] = 1;
      out.push({ stem: stem, options: [tidy(m[2]), tidy(m[3]), tidy(m[4]), tidy(m[5])], key: 'ABCD'.indexOf(m[6].toUpperCase()) });
    }
    return out;
  }
  function pastQuiz(list, want, sec) {
    return shuffle(list).slice(0, want).map(function (q, i) {
      return { type: 'ai', past: true, stem: q.stem, options: q.options, from: [null, null, null, null], key: q.key,
        explanation: 'This is the answer marked in your past question paper.', concept: q.stem.slice(0, 60), conceptId: 'past' + i, section: sec.idx, sectionTitle: 'Past questions' };
    });
  }

  function startQuiz(short, sectionOnly, weakOnly) {
    var sec = LF.secs[LF.section], scope = sectionOnly ? [sec] : LF.secs; if (!sec) { LF.isOpen = true; LF.view = 'modes'; render(); return toast('Nothing to quiz yet.'); }
    var want = weakOnly ? 10 : short ? Math.max(5, Math.min(10, LF.settings.count)) : LF.settings.count;
    var rnd = LF.settings.shuffle ? null : mulberry(hashStr(LF.course + ':' + LF.section));
    var offline = buildMCQ(scope, want, rnd, { pool: LF.secs, weak: (LF.settings.adaptive || weakOnly) ? weakOf() : {}, weakOnly: !!weakOnly });
    function launchQuiz(qs, ex) {
      ex = ex || {};
      if (!qs.length) { LF.isOpen = true; LF.view = 'modes'; render(); toast(weakOnly ? 'No weak concepts recorded yet. Take a quiz or an Active Recall first.' : 'These notes do not have enough clear statements for a quiz yet. Try Active Recall or add fuller notes.'); return; }
      LF.quiz = { id: 'qz_' + Date.now(), section: LF.section, scope: sectionOnly ? 'section' : 'material', weakOnly: !!weakOnly, questions: qs, answers: qs.map(function () { return null; }), conf: qs.map(function () { return null; }), flags: qs.map(function () { return false; }),
        i: 0, status: 'active', created: now(), active: 0, limit: LF.settings.timed ? qs.length * 45 : 0, short: !!short, ai: !!ex.ai, aiProvider: ex.provider || '',
        notice: qs.length < want ? 'Only ' + qs.length + ' good questions could be built from this material, so the exam is shorter.' : '' };
      LF.mode = 'quiz'; LF.view = 'quiz'; persist(); render();
    }
    var paper = weakOnly ? [] : pastQuestions((matStore()[findKey(LF.course)] || {}).text);
    if (paper.length >= 5) return launchQuiz(pastQuiz(paper, want, sec));
    var wantAI = !weakOnly && W.AI && W.AI.ask && aiState() !== 'no';
    if (!wantAI) { if (!weakOnly && aiState() === 'no') toast('AI help is off, so these are basic questions. Turn it on under Session tools.'); return launchQuiz(offline); }
    function runAI() {
      LF.view = 'gen'; render(); var my = (LF.genId = Date.now());
      genAI(scope, want).then(function (r) {
        if (LF.genId !== my || !LF.isOpen || LF.view !== 'gen') return;                       // the student went back: drop it
        if (r.ok) return launchQuiz(r.questions.concat(offline).slice(0, Math.max(want, r.questions.length)), { ai: true, provider: r.provider });
        launchQuiz(offline); toast((offline.length ? 'These are basic questions. ' : '') + 'The AI did not answer: ' + (r.message || 'no reason given') + '.');
      });
    }
    if (aiState() === null) {
      LF.isOpen = true; if (LF.view !== 'modes') { LF.view = 'modes'; render(); }
      return askBox('Use AI to write better questions?', 'If you agree, a few sections of your notes are sent to an AI service when you start a quiz. Nothing else is shared, and your name is not sent. You can switch this off any time under Session tools. If you say no, you still get the basic questions.', 'Use AI help', 'Not now',
        function (yes) { try { W.AI.setConsent(!!yes); } catch (e) {} if (yes) runAI(); else launchQuiz(offline); });
    }
    runAI();
  }
  function fmt(sec) { sec = Math.max(0, sec | 0); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); }
  function clockText(s) { return s.limit ? fmt(s.limit - s.active) + ' left' : fmt(s.active); }
  var tickT = 0;
  function stopTick() { clearInterval(tickT); tickT = 0; }
  function startTick() {
    stopTick();
    tickT = setInterval(function () {
      var s = LF.quiz; if (!LF.isOpen || LF.view !== 'quiz' || !s || s.status !== 'active') return stopTick();
      if (!D.hidden) s.active++;
      var el = D.getElementById('lf-clock'); if (el) el.textContent = clockText(s);
      if (s.active % 15 === 0) persist();
      if (s.limit && s.active >= s.limit) { stopTick(); toast("Time is up: your exam was submitted."); submitQuiz(); }
    }, 1000);
  }
  function quiz() {
    var s = LF.quiz; if (!s) { LF.view = 'modes'; return render(); }
    if (s.status !== 'active') { LF.view = 'quizresult'; return render(); }
    var q = s.questions[s.i], n = s.questions.length, a = s.answers[s.i], answered = s.answers.filter(function (x) { return x != null; }).length;
    var clock = (LF.settings.clock || s.limit) ? '<span class="lf-chip lf-info" id="lf-clock">' + clockText(s) + '</span>' : '';
    paint(bar(s.weakOnly ? 'Weak-spot quiz' : s.short ? 'Section exam' : 'Quick Quiz', 'QUESTION ' + String(s.i + 1).padStart(2, '0') + ' OF ' + n + ' \u00b7 ' + answered + ' answered' + (s.ai ? ' \u00b7 AI-written' : ''), 'modes') +
      prog(s.i + 1, n) + '<div class="lf-row lf-between" style="margin-bottom:10px"><span class="lf-sub">' + E(q.sectionTitle) + '</span>' + clock + '</div>' +
      (s.notice ? '<div class="lf-card lf-sub">' + E(s.notice) + '</div>' : '') +
      '<div class="lf-card"><b style="font-size:1rem;line-height:1.55;display:block">' + E(q.stem) + '</b><div style="margin-top:12px" role="group" aria-label="Answer options">' +
      q.options.map(function (o, i) { return '<button class="lf-opt' + (a === i ? ' sel' : '') + '" data-a="qsel" data-i="' + i + '" aria-pressed="' + (a === i) + '"><span class="lf-letter">' + 'ABCD'[i] + '</span><span>' + E(o) + '</span></button>'; }).join('') + '</div>' +
      '<div class="lf-sub" style="margin-top:6px">How sure are you? Honest ratings show where you are guessing.</div><div class="lf-conf">' +
      ['Guessing', 'Fairly sure', 'Certain'].map(function (t, l) { return '<button data-a="qconf" data-l="' + l + '" class="' + (s.conf[s.i] === l ? 'on' : '') + '">' + t + '</button>'; }).join('') + '</div>' +
      '<div class="lf-row" style="margin-top:10px"><button class="lf-btn2 lf-sm" data-a="qflag" id="lf-flag">' + (s.flags[s.i] ? '&#9873; Flagged for review' : '&#9872; Flag for review') + '</button></div></div>' +
      '<div class="lf-card"><div class="lf-sub">Answer status</div><div class="lf-grid" style="margin-top:8px">' + s.questions.map(function (x, i) { return '<button data-a="qgo" data-i="' + i + '" class="' + (s.answers[i] != null ? 'done ' : '') + (i === s.i ? 'cur ' : '') + (s.flags[i] ? 'flag' : '') + '" aria-label="Question ' + (i + 1) + '">' + (i + 1) + '</button>'; }).join('') + '</div></div>',
      btn('qgo', '&#8592; Previous', { s: 1, d: { i: Math.max(0, s.i - 1) }, off: s.i === 0 }) +
      (s.i < n - 1 ? btn('qgo', 'Next question &#8594;', { g: 1, d: { i: s.i + 1 } }) : btn('view', 'Review &amp; submit', { g: 1, d: { v: 'quizconfirm' } })) +
      (s.i < n - 1 ? btn('view', 'Submit', { s: 1, d: { v: 'quizconfirm' } }) : ''));
    if (LF.settings.clock || s.limit) startTick();
  }
  function quizconfirm() {
    var s = LF.quiz, r = scoreQuiz(s), fl = s.flags.filter(Boolean).length;
    paint(bar('Submit examination?', 'You cannot change answers afterwards', 'quiz') +
      '<div class="lf-card"><div class="lf-row lf-between"><span>Total questions</span><b>' + r.total + '</b></div><div class="lf-row lf-between" style="margin-top:8px"><span>Answered</span><b style="color:var(--lf-ok)">' + (r.total - r.unanswered) + '</b></div><div class="lf-row lf-between" style="margin-top:8px"><span>Unanswered</span><b style="color:var(--lf-warn)">' + r.unanswered + '</b></div>' +
      (fl ? '<div class="lf-row lf-between" style="margin-top:8px"><span>Flagged for review</span><b style="color:var(--lf-warn)">' + fl + '</b></div>' : '') +
      '<p class="lf-sub" style="margin-top:12px">Exam tip: an unanswered question can never score. If you must guess, guess.</p></div>',
      btn('view', 'Keep working', { s: 1, g: 1, d: { v: 'quiz' } }) + (r.unanswered ? btn('firstOpen', 'Go to unanswered', { s: 1 }) : '') + btn('qsubmit', 'Submit now', { g: 1 }));
  }
  function submitQuiz() {
    var s = LF.quiz; if (!s || s.status !== 'active') { LF.view = 'quizresult'; return render(); }
    stopTick(); s.status = 'submitted'; s.submitted = now(); s.completed = now(); s.result = scoreQuiz(s);
    var wrongBySec = {}, p = planOf();
    s.questions.forEach(function (q, i) {
      var a = s.answers[i], isConcept = /^c/.test(q.conceptId);
      if (a != null && a !== q.key) {
        if (isConcept) bumpWeak(q.concept, 1);
        wrongBySec[q.section] = (wrongBySec[q.section] || []).concat(isConcept ? [q.concept] : []);
        if (canSync()) putQ('mistake', { id: 'mk_' + s.id + '_' + i, user_id: userId(), course: LF.course, mat_key: LF.course, concept: q.concept, question: q.stem, chosen: q.options[a], correct: q.options[q.key], explanation: q.explanation, why_wrong: whyWrong(q, a), kind: 'quiz', section_idx: q.section, created_at: now() }, 'mk_' + s.id + '_' + i);
      } else if (a === q.key && isConcept) bumpWeak(q.concept, -1);
    });
    Object.keys(s.result.bySection).forEach(function (k) {
      var b = s.result.bySection[k], pct = b.n ? Math.round(b.ok / b.n * 100) : 0;
      p.quiz[k] = { pct: pct, correct: b.ok, total: b.n, at: now() };
      if (b.n >= 3 && pct >= 80 && !p.completion[k]) p.completion[k] = { at: now(), via: 'quiz' };
      if (b.n - b.ok > 0 && pct < 80) { var sch = scheduleRev(+k, (wrongBySec[k] || []).filter(function (t, i, a) { return a.indexOf(t) === i; })); s.scheduled = sch.due_at; }
    });
    LF.view = 'quizresult'; persist(true); render();
  }
  function quizresult() {
    var s = LF.quiz, r = s.result || scoreQuiz(s), mins = Math.round((s.active || 0) / 6) / 10;
    var summary = r.pct >= 80 ? 'Strong performance. You are ready to move on.' : r.pct >= 50 ? 'Fair performance. Review the mistakes before the next section.' : 'This section needs another pass. Review every correction, then retake.';
    var secRows = Object.keys(r.bySection).length > 1 ? '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">By section</div>' + Object.keys(r.bySection).map(function (k) { var b = r.bySection[k]; return '<div class="lf-row lf-between" style="margin-top:8px"><span class="lf-sub">' + E(b.title) + '</span><b>' + b.ok + '/' + b.n + '</b></div>'; }).join('') + '</div>' : '';
    paint(bar('Examination results', s.weakOnly ? 'Weak-spot quiz' : s.short ? 'Section exam' : 'Quick Quiz', 'modes') +
      '<div class="lf-card" style="text-align:center"><div style="font-size:2.4rem;font-weight:800;color:' + (r.pct >= 80 ? 'var(--lf-ok)' : r.pct >= 50 ? 'var(--lf-warn)' : 'var(--lf-bad)') + '">' + r.correct + '/' + r.total + ' &mdash; ' + r.pct + '%</div>' +
      '<div class="lf-row" style="justify-content:center;margin-top:10px">' + chip('well', 'Correct ' + r.correct) + chip('weak', 'Incorrect ' + r.incorrect) + chip('clarify', 'Unanswered ' + r.unanswered) + (mins ? chip('info', mins + ' min') : '') + '</div>' +
      '<p class="lf-sub" style="margin-top:10px">' + summary + '</p></div>' + timeNote() +
      (r.sureWrong ? '<div class="lf-card lf-warncard"><b style="color:var(--lf-warn)">' + r.sureWrong + ' answer' + (r.sureWrong > 1 ? 's' : '') + ' you were certain about, but wrong</b><p class="lf-sub" style="margin-top:4px">These are your most valuable corrections: confident mistakes are the ones that cost marks in a real exam, and correcting them sticks best.</p></div>' : '') + secRows +
      (s.scheduled ? '<div class="lf-card"><b style="font-size:.85rem">Revision scheduled</b><p class="lf-sub" style="margin-top:4px">We will bring the weak sections back on ' + E(new Date(s.scheduled).toLocaleDateString()) + ', when you are about to forget them.</p></div>' : '') +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Review your mistakes</div><p class="lf-sub" style="margin:6px 0 10px">Every question is reviewable, including the ones you got right.</p><div class="lf-row">' + btn('review', 'Review Mistakes', { g: 1, d: { f: 'mistakes' } }) + btn('review', 'Review All', { s: 1, g: 1, d: { f: 'all' } }) + '</div></div>',
      btn('retake', 'Retake', { s: 1 }) + btn('view', 'Return to Material', { g: 1, d: { v: 'overview' } }));
  }
  function quizreview() {
    var s = LF.quiz, list = s.questions.map(function (q, i) { return { q: q, i: i }; }).filter(function (x) { return LF.reviewFilter === 'all' || s.answers[x.i] !== x.q.key; });
    paint(bar('Review ' + (LF.reviewFilter === 'all' ? 'all questions' : 'mistakes'), list.length + ' questions', 'quizresult') +
      (list.length ? list.map(function (x) {
        var q = x.q, a = s.answers[x.i], ok = a === q.key;
        return '<div class="lf-card"><div class="lf-row">' + chip(ok ? 'well' : a == null ? 'clarify' : 'weak', ok ? 'Correct' : a == null ? 'Unanswered' : 'Incorrect') + '<span class="lf-sub">' + E(q.sectionTitle) + '</span></div><b style="display:block;margin:8px 0;font-size:.9rem;line-height:1.5">' + E(q.stem) + '</b>' +
          q.options.map(function (o, i) { return '<div class="lf-opt ' + (i === q.key ? 'good' : i === a ? 'bad' : '') + '" style="cursor:default"><span class="lf-letter">' + 'ABCD'[i] + '</span><span>' + E(o) + (i === a ? ' <b class="lf-sub">(your answer)</b>' : '') + (i === q.key ? ' <b class="lf-sub">(correct)</b>' : '') + '</span></div>'; }).join('') +
          '<p class="lf-sub" style="margin-top:8px"><b style="color:var(--lf-ok)">Explanation:</b> ' + E(q.explanation) + '</p>' +
          (!ok && a != null ? '<p class="lf-sub" style="margin-top:6px"><b style="color:var(--lf-bad)">Why your answer was wrong:</b> ' + E(whyWrong(q, a)) + '</p>' : '') + '</div>';
      }).join('') : '<div class="lf-card lf-sub">No mistakes in this examination. Well done.</div>'),
      btn('view', 'Back to results', { s: 1, g: 1, d: { v: 'quizresult' } }) + btn('view', 'Return to Material', { g: 1, d: { v: 'overview' } }));
  }

  /* ---------- active recall ---------- */
  function startRecall() {
    var sec = LF.secs[LF.section]; if (!sec || !sec.concepts.length) { LF.isOpen = true; LF.view = 'modes'; render(); toast('This section has no clear definitions to recall yet. Read it first or add fuller notes.'); return; }
    var b = buildRecall(sec, 10, LF.settings.adaptive ? weakOf() : null);
    LF.recall = { id: 'rc_' + Date.now(), section: LF.section, questions: b.questions, answers: b.questions.map(function () { return ''; }), results: b.questions.map(function () { return null; }), hints: b.questions.map(function () { return 0; }), i: 0, status: 'active', created: now(), covered: b.covered, totalConcepts: b.total };
    LF.mode = 'recall'; LF.view = 'recall'; persist(); render();
  }
  function tierChip(t) { return chip(TIER_CLASS[t], E(TIER_LABEL[t])); }
  function recall() {
    var s = LF.recall; if (!s) { LF.view = 'modes'; return render(); }
    if (s.status !== 'active') { LF.view = 'report'; return render(); }
    var q = s.questions[s.i], r = s.results[s.i], h = s.hints[s.i] || 0, n = s.questions.length, t = r ? effTier(r) : null;
    paint(bar('Active Recall', 'Section ' + (s.section + 1) + ' \u00b7 QUESTION ' + (s.i + 1) + ' OF ' + n, 'modes') + prog(s.results.filter(Boolean).length, n) +
      '<div class="lf-card"><div class="lf-row">' + chip('well', q.integration ? 'Integration' : 'Explain in your own words') + '<span class="lf-sub">' + E(q.term) + '</span></div><b style="display:block;margin-top:10px;font-size:1rem;line-height:1.55">' + E(q.q) + '</b></div>' +
      '<div class="lf-card"><div class="lf-sub">YOUR RESPONSE</div><textarea id="lf-ans" class="lf-ta" ' + (r ? 'readonly ' : '') + 'placeholder="Close your notes and explain it from memory. Imperfect is fine: the effort of retrieving is what builds memory.">' + E(s.answers[s.i]) + '</textarea>' +
      (LF.settings.hints && !r ? '<div class="lf-row" style="margin-top:10px">' + btn('hint', h >= 2 ? 'Hint (max)' : h ? 'Stronger hint' : 'Hint', { s: 1, sm: 1, off: h >= 2 }) + (h ? '<span class="lf-sub lf-grow">' + E(hintAt(q, h)) + '</span>' : '') + '</div>' : '') + '</div>' +
      (r ? '<div class="lf-card">' + tierChip(t) + (r.copied ? ' ' + chip('clarify', 'Close to notes wording') : '') + (s.hints[s.i] ? ' ' + chip('clarify', 'Hint used') : '') + '<p style="font-size:.84rem;margin-top:8px;line-height:1.6">' + E(r.feedback) + '</p>' +
        '<div class="lf-card" style="margin:10px 0 0;background:var(--lf-sub)"><div class="lf-sub b">MODEL ANSWER FROM YOUR NOTES</div><p style="font-size:.84rem;line-height:1.6;margin-top:4px">' + E(q.src) + '</p></div>' +
        '<div class="lf-sub" style="margin-top:10px">Automatic checks compare ideas, not exact meaning. Judge yourself against the model answer:</div><div class="lf-conf">' +
        ['Missed it', 'Partly', 'Got it'].map(function (x, v) { return '<button data-a="rself" data-v="' + v + '" class="' + (r.self === v ? 'on' : '') + '">' + x + '</button>'; }).join('') + '</div></div>' : ''),
      btn('rgo', '&#8592; Previous', { s: 1, d: { d: -1 }, off: s.i === 0 }) +
      (r ? (s.i < n - 1 ? btn('rgo', 'Next question &#8594;', { g: 1, d: { d: 1 } }) : btn('rfinish', 'See conceptual report', { g: 1 })) : btn('rsubmit', 'Submit response', { g: 1 })) +
      btn('view', 'Responses', { s: 1, d: { v: 'recallreview' } }));
  }
  function submitRecall() {
    var s = LF.recall, q = s.questions[s.i], ta = D.getElementById('lf-ans'); if (ta) s.answers[s.i] = ta.value;
    var r = tierOf(s.answers[s.i], q.src, q.q, LF.course, q.term); r.hint = s.hints[s.i] || 0; r.self = null; s.results[s.i] = r;
    mark('recall', s.section, { done: s.results.filter(Boolean).length, total: s.questions.length, at: now() }); persist(); renderKeep();
  }
  function recallreview() {
    var s = LF.recall;
    paint(bar('Your responses', s.results.filter(Boolean).length + ' assessed', 'recall') + s.questions.map(function (q, i) {
      var r = s.results[i];
      return '<div class="lf-card"><div class="lf-row"><span class="lf-sub">Q' + (i + 1) + ' \u00b7 ' + E(q.term) + '</span>' + (r ? tierChip(effTier(r)) : chip('info', 'Not answered')) + (s.hints[i] ? chip('clarify', 'Hint used') : '') + '</div><b style="display:block;margin:6px 0;font-size:.85rem">' + E(q.q) + '</b><p class="lf-sub" style="white-space:pre-wrap">' + E(s.answers[i] || '(empty)') + '</p>' + (r ? '<p class="lf-sub" style="margin-top:6px">' + E(r.feedback) + '</p>' : '') + btn('rvisit', 'Revisit', { s: 1, sm: 1, d: { i: i } }) + '</div>';
    }).join(''), btn('view', 'Back to recall', { g: 1, d: { v: 'recall' } }));
  }
  function finishRecall() {
    var s = LF.recall, ta = D.getElementById('lf-ans'); if (ta) s.answers[s.i] = ta.value;
    s.questions.forEach(function (q, i) { if (!s.results[i] && String(s.answers[i] || '').trim()) { var r = tierOf(s.answers[i], q.src, q.q, LF.course, q.term); r.hint = s.hints[i] || 0; r.self = null; s.results[i] = r; } });
    s.status = 'submitted'; s.submitted = now(); s.completed = now();
    var sec = LF.secs[s.section]; LF.report = buildReport(s, sec);
    LF.report.weak.forEach(function (c) { bumpWeak(c.term, 1); }); LF.report.well.forEach(function (c) { bumpWeak(c.term, -1); });
    var terms = LF.report.weak.concat(LF.report.clarify).map(function (c) { return c.term; });
    mark('concept', s.section, { pct: LF.report.overall, at: now() }); mark('completion', s.section, { at: now() });
    var rv = s.revisionOf ? store().revisions.filter(function (x) { return x.id === s.revisionOf; })[0] : null;
    LF.revNote = rv ? scheduleRev(rv.section_idx, terms, { advance: LF.report.overall >= 70, force: true, score: LF.report.overall })
                    : scheduleRev(s.section, terms, { score: LF.report.overall });
    LF.view = 'report'; persist(true); render();
  }
  function report() {
    var rp = LF.report, sec = rp && LF.secs[LF.recall ? LF.recall.section : LF.section]; if (!rp || !sec) { LF.view = 'recall'; return render(); }
    var col = rp.overall >= 75 ? 'var(--lf-ok)' : rp.overall >= 50 ? 'var(--lf-warn)' : 'var(--lf-bad)';
    paint(bar('Your conceptual understanding', sec.title, 'recallreview') +
      '<div class="lf-card"><div style="font-size:2.2rem;font-weight:800;color:' + col + '">' + rp.overall + '%</div><div class="lf-sub">Based on how well your explanations covered the ideas in your notes' + (rp.hints ? ', adjusted for ' + rp.hints + ' hint' + (rp.hints > 1 ? 's' : '') : '') + '</div>' + prog(rp.overall, 100) + '</div>' + timeNote() +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Concepts identified</div><div class="lf-row" style="margin-top:8px">' + rp.well.map(function (c) { return chip('well', E(c.term)); }).join('') + rp.clarify.map(function (c) { return chip('clarify', E(c.term)); }).join('') + rp.weak.map(function (c) { return chip('weak', E(c.term)); }).join('') + '</div></div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Understanding assessment</div>' +
      '<div class="lf-row lf-between" style="margin-top:8px"><span style="color:var(--lf-ok)">Well understood</span><b>' + rp.well.length + '</b></div><div class="lf-row lf-between" style="margin-top:6px"><span style="color:var(--lf-warn)">Needs clarification</span><b>' + rp.clarify.length + '</b></div><div class="lf-row lf-between" style="margin-top:6px"><span style="color:var(--lf-bad)">Requires revision</span><b>' + rp.weak.length + '</b></div>' +
      '<p style="font-size:.84rem;margin-top:12px;line-height:1.6">' + E(rp.written) + '</p>' +
      (rp.miscon.length ? '<div class="lf-sub" style="margin-top:10px"><b style="color:var(--lf-bad)">Possible misconceptions:</b> ' + rp.miscon.map(function (m) { return E(m.term) + ' (&ldquo;' + E(String(m.said).slice(0, 90)) + '&rdquo;)'; }).join('; ') + '</div>' : '') +
      (rp.rel.length ? '<div class="lf-sub" style="margin-top:10px"><b style="color:var(--lf-info)">Connections:</b> ' + rp.rel.map(function (r) { return E(r.a) + ' &harr; ' + E(r.b) + (r.ok ? ' (explained)' : ' (not yet explained)'); }).join('; ') + '</div>' : '') +
      '<div class="lf-card" style="margin:12px 0 0;background:var(--lf-sub)"><b style="font-size:.85rem">Recommendation</b><p class="lf-sub" style="margin-top:6px">' + E(rp.recommendation) + '</p></div></div>' +
      '<details class="lf-card"><summary class="lf-sub" style="cursor:pointer;font-weight:800">Concept relationship map</summary>' + mapSVG(rp) + '</details>',
      btn('view', 'Responses', { s: 1, d: { v: 'recallreview' } }) + btn('view', 'Continue &#8594;', { g: 1, d: { v: 'decision' } }) + btn('export', 'Export', { s: 1 }));
  }
  function mapSVG(rp) {
    var nodes = rp.well.concat(rp.clarify, rp.weak).slice(0, 12); if (!nodes.length) return '<p class="lf-sub" style="margin-top:8px">No concepts to map yet.</p>';
    var cols = 3, w = 640, h = 40 + Math.ceil(nodes.length / cols) * 110;
    var pos = nodes.map(function (n, i) { return { x: 110 + (i % cols) * 210, y: 50 + Math.floor(i / cols) * 110, c: n }; });
    var edges = rp.rel.map(function (r) {
      var a = pos.filter(function (p) { return p.c.term === r.a; })[0], b = pos.filter(function (p) { return p.c.term === r.b; })[0]; if (!a || !b) return '';
      return '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="' + (r.ok ? '#10b981' : '#f43f5e') + '" stroke-width="2" stroke-dasharray="' + (r.ok ? '0' : '5 4') + '"/>';
    }).join('');
    return '<svg class="lf-map" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Concept map" style="margin-top:10px">' + edges + pos.map(function (p) {
      var col = p.c.cls === 'well' ? '#10b981' : p.c.cls === 'clarify' ? '#f59e0b' : '#f43f5e', t = p.c.term.length > 22 ? p.c.term.slice(0, 21) + '\u2026' : p.c.term;
      return '<circle cx="' + p.x + '" cy="' + p.y + '" r="26" fill="' + col + '33" stroke="' + col + '" stroke-width="2"/><text x="' + p.x + '" y="' + (p.y + 46) + '" fill="currentColor" font-size="13" text-anchor="middle">' + E(t) + '</text>';
    }).join('') + '</svg>';
  }
  function decision() {
    var next = LF.section + 1, hasNext = next < LF.secs.length, rv = LF.revNote;
    var cardBtn = function (a, d, title, text) { return '<button class="lf-card" data-a="' + a + '"' + attrs(d) + '><b style="font-size:.95rem">' + title + '</b><p class="lf-sub" style="margin-top:4px">' + text + '</p></button>'; };
    paint(bar('Section completed', "You've completed the Active Recall session.", 'report') +
      (rv ? '<div class="lf-card"><b style="font-size:.85rem">Next review: ' + E(new Date(rv.due_at).toLocaleDateString()) + '</b><p class="lf-sub" style="margin-top:4px">Reviews are spaced further apart each time you succeed (1, 3, 7, 14, then 30 days). It will appear in your Study Plan and the Practice tab.</p></div>' : '') +
      cardBtn('startQuiz', { s: '1', c: '1' }, 'Take a quick exam', 'Test your understanding with 5&ndash;10 examination questions on this section. Optional.') +
      (hasNext ? cardBtn('nextSec', {}, 'Read the next section', 'Section ' + (next + 1) + ' \u2014 ' + E(LF.secs[next].title) + '. Your progress is kept.') : cardBtn('startQuiz', { s: '0', c: '0' }, 'Full-material exam', 'You have reached the end of the material. Confirm everything with a mixed exam.')),
      btn('view', 'Study Plan', { s: 1, g: 1, d: { v: 'plan' } }) + btn('view', 'Material overview', { g: 1, d: { v: 'overview' } }));
  }
  function plan() {
    var due = dueList(null), keys = matKeys(), st = store();
    var rows = keys.map(function (k) {
      var secs = segment(metaOf(k).text, k), c = st.courses[k], p = (c && c.plan) || blankPlan(), done = Object.keys(p.completion).length;
      return '<div class="lf-card"><div class="lf-row"><b class="lf-grow" style="font-size:.9rem">' + E(k) + '</b>' + btn('openCourse', 'Open', { s: 1, sm: 1, d: { k: k } }) + '</div>' + prog(done, secs.length) + '<div class="lf-sub">' + done + ' of ' + secs.length + ' sections completed</div>' + secs.map(function (s) {
        var rd = p.reading[s.idx], rc = p.recall[s.idx], qz = p.quiz[s.idx], cp = p.concept[s.idx], rv = p.revision[s.idx], cm = p.completion[s.idx];
        return '<div style="padding:8px 0;border-top:1px solid var(--lf-bd)"><div class="lf-row"><b class="lf-grow" style="font-size:.8rem">Section ' + (s.idx + 1) + ' \u2014 ' + E(s.title) + '</b>' + (cm ? chip('well', 'Completed') : rd ? chip('clarify', 'In progress') : chip('info', 'Not started')) + '</div>' +
          '<div class="lf-sub" style="margin-top:4px">Reading: ' + (rd ? (rd.done ? 'done' : 'page ' + ((rd.page || 0) + 1) + '/' + (rd.pages || 1)) : 'not started') + ' \u00b7 Recall: ' + (rc ? rc.done + '/' + rc.total : '\u2014') + ' \u00b7 Quiz: ' + (qz ? qz.pct + '%' : '\u2014') + ' \u00b7 Understanding: ' + (cp ? cp.pct + '%' : '\u2014') + ' \u00b7 Next review: ' + (rv && rv.status === 'scheduled' ? E(new Date(rv.due).toLocaleDateString()) : '\u2014') + '</div></div>';
      }).join('') + '</div>';
    }).join('');
    paint(bar('Study Plan', 'Progress counts learning activity, not pages opened', LF.course ? 'overview' : 'exit') +
      (due.length ? '<div class="lf-card lf-warncard"><b style="color:var(--lf-warn)">Revision due now</b>' + due.map(function (r) { return '<div class="lf-row" style="margin-top:8px"><div class="lf-grow"><b style="font-size:.82rem">' + E(r.course) + ' \u00b7 Section ' + (r.section_idx + 1) + '</b><div class="lf-sub">Focus: ' + E((r.weak || []).slice(0, 4).join(', ') || 'reinforcement') + '</div></div>' + btn('startRev', 'Revise', { sm: 1, d: { id: r.id } }) + '</div>'; }).join('') + '</div>' : '') +
      (rows || '<div class="lf-card lf-sub">No materials yet.</div>'), btn('view', 'Overview', { s: 1, g: 1, d: { v: 'overview' }, off: !LF.course }) + btn('back', 'Back to Hub', { g: 1, d: { to: 'exit' } }));
  }
  function startRevision(id) {
    var r = store().revisions.filter(function (x) { return x.id === id; })[0]; if (!r) return;
    var key = findKey(r.course); if (!key) return toast('The notes for this revision were removed.');
    if (key !== LF.course) openCourse(key);
    LF.section = Math.min(r.section_idx, LF.secs.length - 1); var sec = LF.secs[LF.section]; if (!sec || !sec.concepts.length) return toast('Nothing to revise in that section.');
    var w = {}; (r.weak || []).forEach(function (t) { w[t] = 5; });
    var b = buildRecall(sec, 8, w);
    LF.recall = { id: 'rc_' + Date.now(), section: LF.section, questions: b.questions, answers: b.questions.map(function () { return ''; }), results: b.questions.map(function () { return null; }), hints: b.questions.map(function () { return 0; }), i: 0, status: 'active', created: now(), revisionOf: id };
    LF.isOpen = true; LF.mode = 'recall'; LF.view = 'recall'; persist(); render();
  }
  function exportJSON() {
    var data = { app: 'Academic Summit', exported: now(), course: LF.course, material: { filename: LF.meta && LF.meta.filename, words: LF.meta && LF.meta.words }, plan: planOf(), quiz: LF.quiz && { result: LF.quiz.result, questions: LF.quiz.questions, answers: LF.quiz.answers }, recall: LF.recall, report: LF.report, revisions: store().revisions, weak: weakOf() };
    var text = JSON.stringify(data, null, 2), native = false;
    try { native = !!(W.Capacitor && W.Capacitor.isNativePlatform && W.Capacitor.isNativePlatform()); } catch (e) {}
    if (!native) { try { var a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = 'academic-summit-learning-' + LF.course + '.json'; D.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200); return toast('Export saved to your downloads.'); } catch (e) {} }
    if (navigator.share) { navigator.share({ title: 'Learning export', text: text }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast('Export copied to the clipboard.'); }, function () { toast('Could not export on this device.'); });
    else toast('Could not export on this device.');
  }

  /* =====================================================================================================
     ACTIONS (one delegated listener: no inline handlers, no quoting bugs, nothing global to collide with)
     ===================================================================================================== */
  var ACT = {
    back: function (d) { goBack(d.to); },
    view: function (d) { LF.view = d.v; render(); },
    openCourse: function (d) { var k = findKey(d.k); if (k) { openCourse(k); LF.view = 'overview'; render(); } },
    openSec: function (d) { LF.section = +d.i; LF.page = 0; LF.view = 'reading'; render(); },
    pg: function (d) { LF.page += +d.d; render(); },
    nextSec: function () { LF.section = Math.min(LF.secs.length - 1, LF.section + 1); LF.page = 0; LF.view = 'reading'; persist(); render(); },
    startQuiz: function (d) { startQuiz(d.s === '1', d.c === '1', d.w === '1'); },
    startRecall: function () { startRecall(); },
    retake: function () { var q = LF.quiz || {}; startQuiz(q.short, q.scope === 'section', q.weakOnly); },
    qsel: function (d) {
      var s = LF.quiz; if (!s || s.status !== 'active') return; var i = +d.i; s.answers[s.i] = s.answers[s.i] === i ? null : i; persist();
      root.querySelectorAll('.lf-opt[data-a="qsel"]').forEach(function (b) { var on = s.answers[s.i] === +b.getAttribute('data-i'); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
      var g = root.querySelector('.lf-grid button[data-i="' + s.i + '"]'); if (g) g.classList.toggle('done', s.answers[s.i] != null);
      var sub = root.querySelector('.lf-bar .lf-sub'); if (sub) sub.textContent = 'QUESTION ' + String(s.i + 1).padStart(2, '0') + ' OF ' + s.questions.length + ' \u00b7 ' + s.answers.filter(function (x) { return x != null; }).length + ' answered';   /* in place: no re-render, no scroll jump */
    },
    qconf: function (d) { var s = LF.quiz; if (!s) return; s.conf[s.i] = s.conf[s.i] === +d.l ? null : +d.l; persist(); root.querySelectorAll('.lf-conf button').forEach(function (b) { b.classList.toggle('on', s.conf[s.i] === +b.getAttribute('data-l')); }); },
    qflag: function () { var s = LF.quiz; if (!s) return; s.flags[s.i] = !s.flags[s.i]; persist(); var f = D.getElementById('lf-flag'); if (f) f.innerHTML = s.flags[s.i] ? '&#9873; Flagged for review' : '&#9872; Flag for review'; var g = root.querySelector('.lf-grid button[data-i="' + s.i + '"]'); if (g) g.classList.toggle('flag', s.flags[s.i]); },
    qgo: function (d) { LF.quiz.i = Math.max(0, Math.min(LF.quiz.questions.length - 1, +d.i)); LF.view = 'quiz'; persist(); render(); },
    firstOpen: function () { var s = LF.quiz, i = s.answers.findIndex(function (a) { return a == null; }); s.i = i < 0 ? 0 : i; LF.view = 'quiz'; render(); },
    qsubmit: function () { submitQuiz(); },
    review: function (d) { LF.reviewFilter = d.f; LF.view = 'quizreview'; render(); },
    hint: function () { var s = LF.recall; if (!s) return; s.hints[s.i] = Math.min(2, (s.hints[s.i] || 0) + 1); persist(); renderKeep(); },
    rsubmit: function () { submitRecall(); },
    rself: function (d) { var s = LF.recall, r = s && s.results[s.i]; if (!r) return; r.self = r.self === +d.v ? null : +d.v; persist(); var sc = D.getElementById('lf-scroll'), t = sc.scrollTop; recall(); sc.scrollTop = t; },
    rgo: function (d) { var s = LF.recall, ta = D.getElementById('lf-ans'); if (ta) s.answers[s.i] = ta.value; s.i = Math.max(0, Math.min(s.questions.length - 1, s.i + +d.d)); persist(); render(); },
    rvisit: function (d) { LF.recall.i = +d.i; LF.view = 'recall'; render(); },
    rfinish: function () { finishRecall(); },
    startRev: function (d) { startRevision(d.id); },
    export: function () { exportJSON(); },
    reset: function () { confirmBox('Reset this material?', 'Your current quiz, recall session and report for this course will be cleared. Progress history and your revision schedule are kept.', 'Reset', function () { LF.quiz = null; LF.recall = null; LF.report = null; LF.view = 'overview'; persist(true); render(); }); },
    askyes: function () { var f = askFn; askFn = null; var m = D.getElementById('lf-modal'); if (m) m.remove(); if (f) f(true); },
    askno: function () { var f = askFn; askFn = null; var m = D.getElementById('lf-modal'); if (m) m.remove(); if (f) f(false); },
    mok: function () { var f = modalFn; modalFn = null; var m = D.getElementById('lf-modal'); if (m) m.remove(); if (f) f(); },
    mcancel: function () { modalFn = null; var m = D.getElementById('lf-modal'); if (m) m.remove(); }
  };
  var CHG = {
    sec: function (t) { LF.section = +t.value; LF.page = 0; persist(); render(); },
    count: function (t) { LF.settings.count = Math.max(5, Math.min(20, parseInt(t.value, 10) || 20)); t.value = LF.settings.count; persist(); },
    ai: function (t) { try { W.AI.setConsent(t.checked); } catch (e) {} toast(t.checked ? 'AI help is on: sections of your notes are sent to an AI service when you start a quiz.' : 'AI help is off. Your notes stay on this phone.'); },
    chk: function (t) { LF.settings[t.getAttribute('data-k')] = t.checked; persist(); if (t.getAttribute('data-k') === 'hints' || t.getAttribute('data-k') === 'clock') render(); }
  };
  function bind() {
    root.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-a]') : null; if (!b || !root.contains(b) || b.disabled) return;
      var fn = ACT[b.getAttribute('data-a')]; if (!fn) return; e.preventDefault();
      try { fn(b.dataset, b); } catch (err) { toast('Something went wrong: ' + (err && err.message || err)); }
    });
    ['pointerdown', 'touchstart', 'keydown', 'input', 'scroll'].forEach(function (ev) { root.addEventListener(ev, touch, true); });   // real activity keeps the study clock running
    root.addEventListener('change', function (e) { var c = e.target.getAttribute && e.target.getAttribute('data-c'); if (c && CHG[c]) CHG[c](e.target); });
    root.addEventListener('input', function (e) { if (e.target.id === 'lf-ans' && LF.recall) { LF.recall.answers[LF.recall.i] = e.target.value; persist(); } });   /* autosave every keystroke (debounced write) */
  }
  D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && LF.isOpen && !D.getElementById('lf-modal')) handleBack(); });

  /* =====================================================================================================
     PUBLIC API
     ===================================================================================================== */
  LF.studyTime = function () { flushTime(); return TRK.course ? Math.round(TRK.act / 1000) : 0; }; LF.open = open; LF.launch = launch; LF.close = close; LF.render = render; LF.persist = persist; LF.flush = flush; LF.handleBack = handleBack;
  LF.startQuiz = startQuiz; LF.startRecall = startRecall; LF.submitQuiz = submitQuiz; LF.finishRecall = finishRecall; LF.startRevision = startRevision; LF.exportJSON = exportJSON;
  LF.dueCount = function (course) { try { return dueList(course || null).length; } catch (e) { return 0; } };
  LF.resumeInfo = function (course) {
    try {
      var key = findKey(course), c = key && store().courses[key]; if (!c) return null;
      if (c.quiz && c.quiz.status === 'active') return { course: key, what: 'Quiz in progress (' + c.quiz.answers.filter(function (a) { return a != null; }).length + '/' + c.quiz.questions.length + ')' };
      if (c.recall && c.recall.status === 'active') return { course: key, what: 'Active Recall in progress (' + c.recall.results.filter(Boolean).length + '/' + c.recall.questions.length + ')' };
    } catch (e) {} return null;
  };
  LF.courseInfo = function (course) {   /* v8: read-only summary for the Study Hub (started?, sections done, revision count and average score) */
    try {
      var key = findKey(course), st = store(), c = key && st.courses[key]; if (!c) return { started: false, sections: 0, revisions: 0, avg: null };
      var p = c.plan || blankPlan(), revs = st.revisions.filter(function (r) { return ck(r.course) === ck(key); }), sc = revs.filter(function (r) { return typeof r.last_score === 'number'; });
      return { started: !!(c.quiz || c.recall || c.report || Object.keys(p.completion || {}).length || Object.keys(p.reading || {}).length), sections: Object.keys(p.completion || {}).length, revisions: revs.length, avg: sc.length ? Math.round(sc.reduce(function (a, r) { return a + r.last_score; }, 0) / sc.length) : null };
    } catch (e) { return { started: false, sections: 0, revisions: 0, avg: null }; }
  };
  LF.api = { segment: segment, sentences: sentences, extractConcepts: extractConcepts, buildMCQ: buildMCQ, buildRecall: buildRecall, tierOf: tierOf, scoreQuiz: scoreQuiz, buildReport: buildReport, userId: userId, findKey: findKey };
  W.__asLearnFlowTest = LF.api;
  W.LF = LF;
  scheduleFlush(2000);
})();
