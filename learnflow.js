/* Academic Summit - learnflow.js v1: the complete learning cycle.
   READ -> UNDERSTAND -> RECALL -> EXPLAIN -> ASSESS -> IDENTIFY WEAKNESSES -> REVISE -> PROGRESS.
   Owns: Material Overview, Reading, Practice Mode selection, Quick Quiz (20 MCQ exam),
   Active Recall (open-ended, progressive), Conceptual Understanding Report,
   End-of-section decision, Study Plan integration, revision scheduling, session persistence.
   Reuses: existing as_mat_<uid> material text, StudyEngine v11 grading, sb client, visual tokens.
   Load LAST. Undo = remove the <script> tag. No paid AI, no second PDF storage. */
(function () {
  'use strict';
  if (window.__asLearnFlow) return; window.__asLearnFlow = '1';
  var W = window, D = document;
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var SE = W.StudyEngine || null;
  var who = function () { try { var u = (typeof uid !== 'undefined' && uid) ? uid : ''; if (!u && typeof U !== 'undefined' && U && U.id) u = U.id; return u || 'me'; } catch (e) { return 'me'; } };
  var LS = { get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  var now = function () { return new Date().toISOString(); };
  var words = function (s) { return (String(s || '').match(/\S+/g) || []).length; };
  var tok = function (s) { return String(s || '').toLowerCase().match(/[a-z0-9']+/g) || []; };
  var STOP = {}; ('a an the and or but of in on at to for from by with is are was were be been it its this that these those they their them he she his her we you i me my as than then so such which who what when where why how not no also very more most').split(' ').forEach(function (w) { STOP[w] = 1; });
  var ideas = function (s) { var seen = {}, out = []; tok(s).forEach(function (t) { if (STOP[t] || t.length < 3 || seen[t]) return; seen[t] = 1; out.push(t); }); return out; };
  var sim = function (a, b) { var x = ideas(a), y = {}; ideas(b).forEach(function (t) { y[t] = 1; }); if (!x.length) return 0; var h = 0; x.forEach(function (t) { if (y[t]) h++; }); return h / x.length; };
  var shuffle = function (a, rnd) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor((rnd ? rnd() : Math.random()) * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  var PRON = /^(it|its|this|that|these|those|they|their|them|he|she|his|her|we|you|there|here|which|who|one|such|both|each|some|many|most|all|another)\b/i;

  /* ---------- material access (existing storage only) ---------- */
  function matKeys() { var m = LS.get('as_mat_' + who(), {}); return Object.keys(m || {}); }
  function ck(c) { return String(c || '').replace(/\s+/g, '').toUpperCase(); }
  function matOf(course) { var m = LS.get('as_mat_' + who(), {}) || {}, key = null; Object.keys(m).forEach(function (k) { if (!key && (k === course || ck(k) === ck(course))) key = k; }); return key ? m[key] : null; }
  function putMat(course, obj) { var m = LS.get('as_mat_' + who(), {}) || {}; m[course] = obj; LS.set('as_mat_' + who(), m); }
  function metaOf(course) {
    var m = matOf(course) || {}, text = m.text || '';
    return { course: course, filename: m.name || m.filename || m.file || (course + ' material'), words: m.words || words(text),
      pages: m.pages || Math.max(1, Math.ceil(words(text) / 300)), added: m.added || null, text: text };
  }

  /* ---------- segmentation: 2-3 sections by density / reading time ---------- */
  function sentences(t) {
    var s = String(t || '').replace(/\s+/g, ' ').trim(), out = [], cur = '';
    s.split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/).forEach(function (p) { cur = cur ? cur + ' ' + p : p; if (words(cur) >= 6) { out.push(cur); cur = ''; } });
    if (cur) out.push(cur); return out.filter(function (x) { return words(x) >= 4; });
  }
  function segment(text) {
    var ss = sentences(text), total = words(text), target = total > 1400 ? 3 : (total > 500 ? 2 : 1);
    var per = Math.max(180, Math.ceil(total / target)), secs = [], cur = [], cw = 0, title = '';
    ss.forEach(function (s) {
      var head = s.length < 70 && !/[.!?]$/.test(s) && /^[A-Z0-9]/.test(s);
      if (head && !title) title = s;
      if (cw >= per && cur.length && secs.length < target - 1) { secs.push(mkSec(secs.length, cur, title)); cur = []; cw = 0; title = ''; }
      cur.push(s); cw += words(s);
    });
    if (cur.length) secs.push(mkSec(secs.length, cur, title));
    if (!secs.length) secs.push(mkSec(0, ss, ''));
    return secs;
  }
  function mkSec(i, ss, title) {
    var text = ss.join(' '), w = words(text);
    return { idx: i, title: title || ('Section ' + (i + 1)), text: text, words: w, minutes: Math.max(1, Math.round(w / 200)), concepts: extractConcepts(ss, title) };
  }

  /* ---------- concept extraction: definitions, distinctions, causes, lists, examples ---------- */
  function extractConcepts(ss, head) {
    var out = [], prevSubj = head || '', seen = {};
    ss.forEach(function (s, i) {
      var m, term = '', kind = '', src = s, extra = null;
      if ((m = s.match(/^(.{3,80}?)\s+(?:is|are|means|refers to|focuses on|focus on|examines|examine|studies|study|compares|compare|describes|describe|is defined as|can be defined as)\s+(.{12,})$/i)) && !PRON.test(m[1])) { term = m[1]; kind = 'def'; }
      else if ((m = s.match(/^(?:This|It|These|They)\s+(?:is|are|means|refers to)\s+(.{12,})$/i)) && prevSubj) { term = prevSubj; kind = 'def'; }
      else if ((m = s.match(/^(.{3,70}?)\s+(?:whereas|while|unlike|in contrast to|differs from)\s+(.{3,90})$/i))) { term = m[1]; kind = 'dist'; extra = m[2].replace(/[.]$/, ''); }
      else if ((m = s.match(/^(.{3,70}?)\s+(?:leads to|results in|causes|because of|is caused by)\s+(.{3,90})$/i))) { term = m[1]; kind = 'cause'; extra = m[2].replace(/[.]$/, ''); }
      else if ((m = s.match(/^(.{3,70}?)\s+(?:includes|include|consists of|are of|types of|levels of|kinds of)\s+(.{6,})$/i))) { term = m[1]; kind = 'list'; extra = m[2]; }
      else if ((m = s.match(/(?:for example|for instance|such as)[,:]?\s+(.{6,})$/i))) { term = prevSubj || head || 'the concept'; kind = 'example'; extra = m[1]; }
      if (!term) { var sm = s.match(/^([A-Z][A-Za-z' -]{3,60}?)[,:]\s+/); if (sm && !PRON.test(sm[1])) { term = sm[1]; kind = 'explain'; } }
      if (!term || PRON.test(term)) { var sub = s.match(/^([A-Z][A-Za-z' -]{3,60}?)\s+(?:is|are|was|were|has|have|can|will|examines|studies|focuses)/); if (sub && !PRON.test(sub[1])) prevSubj = sub[1]; return; }
      term = term.split(/\s+(?:focuses|focus|examines|examine|studies|study|compares|compare|describes|describe|looks|look|concerns|concern|deals|deal|is|are|was|were|has|have|can|will|means|refers)\b/i)[0];
      term = term.replace(/^(the|a|an)\s+/i, '').replace(/[.,;:]$/, '').trim();
      if (term.length < 3 || words(term) > 9) return;
      var key = term.toLowerCase(); if (seen[key]) return; seen[key] = 1;
      prevSubj = term;
      out.push({ id: 'c' + i + '_' + out.length, term: term, kind: kind, src: src, extra: extra, at: i, ideas: ideas(src).slice(0, 10) });
    });
    return out;
  }

  /* ---------- recall prompts follow material order ---------- */
  function recallPrompt(c, sec) {
    switch (c.kind) {
      case 'def': return 'In your own words, define "' + c.term + '" and say what it means in this material.';
      case 'dist': return 'In your own words, explain the difference between "' + c.term + '" and "' + c.extra + '".';
      case 'cause': return 'Explain the relationship the material draws between "' + c.term + '" and "' + c.extra + '".';
      case 'list': return 'Describe the main types or levels of "' + c.term + '" as the material presents them.';
      case 'example': return 'Illustrate "' + c.term + '" with the example the material gives, and say what the example shows.';
      default: return 'Explain "' + c.term + '" as you understand it, and why it matters in ' + (sec.title || 'this section') + '.';
    }

  }
  function buildRecall(sec, max) {
    var cs = sec.concepts, qs = [], covered = {};
    cs.forEach(function (c, i) {
      if (qs.length >= (max || 10)) return;
      qs.push({ id: 'r' + sec.idx + '_' + i, concept: c.id, term: c.term, kind: c.kind, q: recallPrompt(c, sec), src: c.src, section: sec.idx, hint: hintFor(c), integration: false });
      covered[c.id] = 1;
      if ((i + 1) % 4 === 0 && i + 1 < cs.length && qs.length < (max || 10)) {
        var a = cs[Math.max(0, i - 3)], b = cs[i + 1];
        qs.push({ id: 'ri' + sec.idx + '_' + i, concept: b.id, term: b.term, kind: 'link', q: 'Explain how "' + a.term + '" and "' + b.term + '" relate within this section.', src: a.src + ' ' + b.src, section: sec.idx, hint: 'Think about how each one affects or explains the other.', integration: true });
      }
    });
    return { questions: qs, covered: covered, total: cs.length };
  }
  function hintFor(c) {
    var ks = c.ideas.slice(0, 3);
    if (c.kind === 'dist') return 'Consider what each side focuses on: one looks at ' + (ks[0] || 'the first idea') + ', the other at ' + (ks[1] || 'the second') + '.';
    if (c.kind === 'cause') return 'Ask yourself which one comes first, and what connects them.';
    if (c.kind === 'list') return 'The material groups them; try to recall the grouping before the items.';
    return 'Think about: ' + ks.join(', ') + '. Now put them into your own sentence.';
  }

  /* ---------- MCQ generation: one correct key, material-sourced distractors ---------- */
  function buildMCQ(secs, count, rnd) {
    var pool = [];
    secs.forEach(function (sec) { sec.concepts.forEach(function (c) { pool.push({ c: c, sec: sec }); }); });
    var qs = [], used = {};
    var order = shuffle(pool, rnd);
    order.forEach(function (p) {
      if (qs.length >= count) return;
      var c = p.c, sec = p.sec, stem = '', correct = '', why = '', distract = [];
      if (c.kind === 'def') { stem = 'What is meant by "' + c.term + '"?'; correct = c.src.replace(/^.*?\s(?:is|are|means|refers to)\s+/i, '').replace(/[.]$/, ''); why = 'The material defines ' + c.term + ' directly: "' + c.src + '"'; }
      else if (c.kind === 'dist') { stem = 'Which statement best distinguishes "' + c.term + '" from "' + c.extra + '"?'; correct = c.src.replace(/[.]$/, ''); why = 'The contrast is stated in the material: "' + c.src + '"'; }
      else if (c.kind === 'cause') { stem = 'According to the material, what is the relationship between "' + c.term + '" and "' + c.extra + '"?'; correct = c.src.replace(/[.]$/, ''); why = 'The material states this link: "' + c.src + '"'; }
      else if (c.kind === 'list') { var items = String(c.extra || '').split(/,|;| and /).map(function (x) { return x.trim(); }).filter(function (x) { return words(x) >= 1 && words(x) <= 8; }); if (!items.length) return; correct = items[0]; stem = 'Which of the following is one of the ' + (/(level|type|kind)/i.test(c.src) ? 'levels/types' : 'items') + ' of "' + c.term + '" listed in the material?'; why = 'It appears in the material list: "' + c.src + '"'; distract = items.slice(1); }
      else if (c.kind === 'example') { stem = 'The material illustrates "' + c.term + '" with which example?'; correct = String(c.extra || '').replace(/[.]$/, ''); why = 'The example given is: "' + c.src + '"'; }
      else { stem = 'Which statement about "' + c.term + '" matches the material?'; correct = c.src.replace(/[.]$/, ''); why = 'The material states: "' + c.src + '"'; }
      correct = String(correct || '').trim(); if (words(correct) < 2 || words(correct) > 40) return;
      var key = stem.toLowerCase(); if (used[key]) return; used[key] = 1;
      var others = shuffle(pool.filter(function (o) { return o.c.id !== c.id; }), rnd);
      var opts = [{ t: correct, ok: true, from: c.term }];
      others.forEach(function (o) {
        if (opts.length >= 4) return;
        var t = o.c.src.replace(/^.*?\s(?:is|are|means|refers to)\s+/i, '').replace(/[.]$/, '').trim();
        if (words(t) < 2 || words(t) > 40) return;
        if (sim(t, correct) > 0.55 || t.toLowerCase() === correct.toLowerCase()) return;
        if (opts.some(function (x) { return sim(x.t, t) > 0.7; })) return;
        opts.push({ t: t, ok: false, from: o.c.term });
      });
      if (opts.length < 4) return;
      opts = shuffle(opts, rnd);
      qs.push({ id: 'q' + qs.length, stem: stem, options: opts.map(function (o) { return o.t; }), from: opts.map(function (o) { return o.from; }), key: opts.findIndex(function (o) { return o.ok; }), explanation: why, concept: c.term, conceptId: c.id, section: sec.idx, sectionTitle: sec.title });
    });
    return shuffle(qs, rnd);
  }

  /* ---------- recall assessment: meaning, not keywords ---------- */
  function tierOf(user, src, question, course) {
    var u = String(user || '').trim();
    if (!u) return { tier: 'irrelevant', score: 0, feedback: 'No response was given. Try to write even one sentence from memory.', hit: [], missed: [] };
    var g = null;
    if (SE && SE.gradeAcademic) { try { g = SE.gradeAcademic(u, src, { question: question, courseCode: course }); } catch (e) {} }
    if (!g) { var s = sim(src, u); g = { score: s, hit: ideas(u).filter(function (t) { return ideas(src).indexOf(t) > -1; }), missed: ideas(src).filter(function (t) { return ideas(u).indexOf(t) < 0; }).slice(0, 5), flag: null }; }
    var score = Number(g.score) || 0, flag = g.flag || '', w = words(u);
    var tier;
    if (score < 0.12) tier = 'irrelevant';
    else if (flag === 'negated' || flag === 'reversed' || score < 0.3) tier = 'misunderstood';
    else if (score < 0.55) tier = 'partial';
    else if (score < 0.72 || w < 10) tier = 'incomplete';
    else tier = 'understood';
    var hit = (g.hit || []).slice(0, 4), missed = (g.missed || []).slice(0, 4);
    var fb;
    if (tier === 'understood') fb = 'You explained this correctly in your own words' + (hit.length ? ', including ' + hit.join(', ') : '') + '. ' + (w >= 25 ? 'Your explanation is sufficiently developed.' : 'Add one more sentence of detail to make it fully developed.');
    else if (tier === 'incomplete') fb = 'You correctly identified ' + (hit.join(', ') || 'the core idea') + '. However, your explanation should also consider ' + (missed.join(', ') || 'the supporting details in the material') + '.';
    else if (tier === 'partial') fb = 'Part of your answer matches the material (' + (hit.join(', ') || 'some key ideas') + '), but ' + (missed.join(', ') || 'important elements') + ' are missing or unclear. Your answer touches the right ideas; I cannot be fully certain from wording alone, so compare with the excerpt below.';
    else if (tier === 'misunderstood') fb = 'Your answer points in a different direction from the material' + (flag === 'reversed' ? ' (it reverses the relationship)' : flag === 'negated' ? ' (it negates what the material states)' : '') + '. Re-read: "' + src + '"';
    else fb = 'This response does not address the question yet. Return to the excerpt and try again in your own words.';
    return { tier: tier, score: Math.round(score * 100) / 100, feedback: fb, hit: hit, missed: missed, flag: flag, uncertain: tier === 'partial' };
  }
  var TIER_LABEL = { understood: 'Correct and sufficiently explained', incomplete: 'Correct but incomplete', partial: 'Partially understood', misunderstood: 'Misunderstood', irrelevant: 'Irrelevant response' };
  var TIER_CLASS = { understood: 'well', incomplete: 'clarify', partial: 'clarify', misunderstood: 'weak', irrelevant: 'weak' };

  /* ---------- quiz scoring ---------- */
  function scoreQuiz(sess) {
    var correct = 0, incorrect = 0, unanswered = 0;
    sess.questions.forEach(function (q, i) { var a = sess.answers[i]; if (a == null) unanswered++; else if (a === q.key) correct++; else incorrect++; });
    var total = sess.questions.length;
    return { total: total, correct: correct, incorrect: incorrect, unanswered: unanswered, pct: total ? Math.round(correct / total * 100) : 0 };
  }

  /* ---------- conceptual report ---------- */
  function buildReport(sess, sec) {
    var byConcept = {}, rel = [], miscon = [];
    sess.questions.forEach(function (q, i) {
      var r = sess.results[i]; if (!r) return;
      var cls = TIER_CLASS[r.tier];
      if (!byConcept[q.concept] || cls === 'weak') byConcept[q.concept] = { term: q.term, cls: cls, tier: r.tier, feedback: r.feedback };
      if (q.kind === 'link' || q.kind === 'cause' || q.kind === 'dist') rel.push({ a: q.term, b: (q.src.match(/"([^"]+)"/g) || [])[1] || '', ok: r.tier === 'understood' || r.tier === 'incomplete', q: q.q });
      if (r.tier === 'misunderstood') miscon.push({ term: q.term, said: sess.answers[i] || '', note: r.feedback });
    });
    var well = [], clarify = [], weak = [];
    Object.keys(byConcept).forEach(function (k) { var c = byConcept[k]; (c.cls === 'well' ? well : c.cls === 'clarify' ? clarify : weak).push(c); });
    sec.concepts.forEach(function (c) { if (!byConcept[c.term]) weak.push({ term: c.term, cls: 'weak', tier: 'uncovered', feedback: 'Not adequately explained during recall.' }); });
    var vals = sess.results.filter(Boolean).map(function (r) { return r.score; });
    var overall = vals.length ? Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length * 100) : 0;
    var rec = weak.length ? 'Revisit ' + weak.slice(0, 3).map(function (c) { return c.term; }).join(', ') + ' before proceeding to the next section.' : clarify.length ? 'Clarify ' + clarify.slice(0, 3).map(function (c) { return c.term; }).join(', ') + ' with one more written explanation each.' : 'Your understanding is solid. A short exam will confirm it.';
    var strengths = well.length ? 'You explained ' + well.map(function (c) { return c.term; }).join(', ') + ' correctly in your own words.' : 'No concept was fully explained yet.';
    var weaknesses = weak.length ? 'Weak or unexplained: ' + weak.map(function (c) { return c.term; }).join(', ') + '.' : clarify.length ? 'Needs clarification: ' + clarify.map(function (c) { return c.term; }).join(', ') + '.' : 'No major gaps detected.';
    return { overall: overall, well: well, clarify: clarify, weak: weak, rel: rel, miscon: miscon, recommendation: rec, written: strengths + ' ' + weaknesses, concepts: byConcept };
  }

  /* ---------- persistence: localStorage mirror + queued Supabase sync ---------- */
  var KEY = function () { return 'as_learn_' + who(); };
  var LF = W.__LF = {
    open: false, view: 'overview', course: '', section: 0, page: 0, mode: '', secs: [], meta: null,
    quiz: null, recall: null, report: null, plan: {}, revisions: [], settings: { count: 20, shuffle: true, hints: true, clock: true, level: 200 },
    queue: LS.get('as_learn_queue', []), init: false
  };
  W.LFResume = function (c) { open(c); };
  function persist() {
    LS.set(KEY(), { course: LF.course, view: LF.view, section: LF.section, page: LF.page, mode: LF.mode, quiz: LF.quiz, recall: LF.recall, report: LF.report, plan: LF.plan, revisions: LF.revisions, settings: LF.settings, at: now() });
    enqueue();
  }
  function enqueue() {
    if (!LF.course) return;
    var row = { user_id: who(), course: LF.course, mat_key: LF.course, sections: LF.secs.map(function (s) { return { idx: s.idx, title: s.title, words: s.words, minutes: s.minutes }; }),
      reading: planOf().reading, recall: planOf().recall, quiz: planOf().quiz, concept: planOf().concept, revision: planOf().revision, completion: planOf().completion,
      last_pos: { section: LF.section, page: LF.page, view: LF.view }, updated_at: now() };
    LF.queue = LF.queue.filter(function (q) { return !(q.t === 'progress' && q.row.course === row.course); });
    LF.queue.push({ t: 'progress', row: row });
    if (LF.quiz) upsertSession('quiz', LF.quiz);
    if (LF.recall) upsertSession('recall', LF.recall);
    LS.set('as_learn_queue', LF.queue);
    flush();
  }
  function upsertSession(mode, s) {
    var row = { id: s.id, user_id: who(), course: LF.course, mat_key: LF.course, mode: mode, section_idx: s.section, state: s, status: s.status, created_at: s.created, last_activity: now(), submitted_at: s.submitted || null, completed_at: s.completed || null };
    LF.queue = LF.queue.filter(function (q) { return !(q.t === 'session' && q.row.id === row.id); });
    LF.queue.push({ t: 'session', row: row });
  }
  function flush() {
    var SB = (typeof sb !== 'undefined') ? sb : null;
    if (!SB || !navigator.onLine || !LF.queue.length) return;
    var q = LF.queue.slice(); LF.queue = []; LS.set('as_learn_queue', LF.queue);
    q.forEach(function (item) {
      var p;
      if (item.t === 'progress') p = SB.from('learn_progress').upsert(item.row, { onConflict: 'user_id,course,mat_key' });
      else if (item.t === 'session') p = SB.from('learn_sessions').upsert(item.row, { onConflict: 'id' });
      else if (item.t === 'mistake') p = SB.from('learn_mistakes').upsert(item.row, { onConflict: 'id' });
      else if (item.t === 'revision') p = SB.from('learn_revisions').upsert(item.row, { onConflict: 'id' });
      if (p && p.then) p.then(function (r) { if (r && r.error) { LF.queue.push(item); LS.set('as_learn_queue', LF.queue); } }, function () { LF.queue.push(item); LS.set('as_learn_queue', LF.queue); });
    });
  }
  if (W.addEventListener) W.addEventListener('online', flush);
  function planOf() {
    var p = LF.plan[LF.course] || (LF.plan[LF.course] = { reading: {}, recall: {}, quiz: {}, concept: {}, revision: {}, completion: {} });
    return p;
  }
  function mark(kind, idx, val) { planOf()[kind][idx] = val; LF.persist(); }

  /* ---------- UI shell ---------- */
  var root = null;
  function shell() {
    if (root) return root;
    root = D.createElement('div'); root.id = 'lf-root';
    root.innerHTML = '<div class="lf-scroll" id="lf-scroll"></div>';
    D.body.appendChild(root);
    var st = D.createElement('style');
    st.textContent = '#lf-root{position:fixed;inset:0;z-index:70;background:var(--bg,#02120c);color:var(--tx,#e7fff5);display:flex;flex-direction:column}' +
      '#lf-root .lf-scroll{flex:1;overflow-y:auto;overflow-x:hidden;padding:14px 14px calc(96px + env(safe-area-inset-bottom,0px));max-width:860px;margin:0 auto;width:100%;scrollbar-width:thin;scrollbar-color:#0d9488 #07271d}' +
      '#lf-root .lf-scroll::-webkit-scrollbar{width:8px}#lf-root .lf-scroll::-webkit-scrollbar-track{background:#07271d}#lf-root .lf-scroll::-webkit-scrollbar-thumb{background:linear-gradient(#10b981,#06b6d4);border-radius:8px}#lf-root .lf-scroll::-webkit-scrollbar-thumb:hover{background:#34d399}' +
      '#lf-root textarea{scrollbar-width:thin;scrollbar-color:#0d9488 #0b3527}#lf-root textarea::-webkit-scrollbar{width:8px}#lf-root textarea::-webkit-scrollbar-track{background:#0b3527}#lf-root textarea::-webkit-scrollbar-thumb{background:#0d9488;border-radius:8px}' +
      '.lf-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;padding:10px 12px;background:linear-gradient(180deg,#07271d,#041b13);border-bottom:1px solid var(--bd,#0d3f2e)}' +
      '.lf-foot{position:fixed;left:0;right:0;bottom:0;z-index:6;display:flex;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));background:linear-gradient(0deg,#041b13,rgba(4,27,19,.92));border-top:1px solid var(--bd,#0d3f2e);max-width:860px;margin:0 auto}' +
      '.lf-h{font-weight:800;font-size:1.15rem;line-height:1.25}.lf-sub{color:var(--mut,#8fb8a9);font-size:.75rem}' +
      '.lf-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:.68rem;font-weight:800}' +
      '.lf-well{background:rgba(16,185,129,.16);color:#34d399}.lf-clarify{background:rgba(245,158,11,.16);color:#fbbf24}.lf-weak{background:rgba(244,63,94,.16);color:#fb7185}.lf-info{background:rgba(6,182,212,.16);color:#22d3ee}' +
      '.lf-prog{height:6px;border-radius:999px;background:#0b3527;overflow:hidden}.lf-prog>i{display:block;height:100%;background:linear-gradient(90deg,#10b981,#06b6d4);transition:width .3s}' +
      '.lf-opt{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;padding:12px;border-radius:14px;border:1px solid var(--bd,#0d3f2e);background:var(--card,#07271d);color:var(--tx,#e7fff5);cursor:pointer;font-size:.85rem;line-height:1.45}' +
      '.lf-opt.sel{border-color:#10b981;background:rgba(16,185,129,.12);box-shadow:0 0 0 2px rgba(16,185,129,.25)}' +
      '.lf-opt.good{border-color:#10b981;background:rgba(16,185,129,.16)}.lf-opt.bad{border-color:#f43f5e;background:rgba(244,63,94,.12)}' +
      '.lf-letter{flex:0 0 26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:.72rem;background:#0b3527;color:#6ee7b7}' +
      '.lf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:6px}' +
      '.lf-grid button{height:38px;border-radius:10px;border:1px solid var(--bd,#0d3f2e);background:var(--card,#07271d);color:var(--mut,#8fb8a9);font-weight:800;font-size:.72rem;cursor:pointer}' +
      '.lf-grid button.done{background:rgba(16,185,129,.18);color:#34d399;border-color:#10b981}.lf-grid button.cur{box-shadow:0 0 0 2px #06b6d4;color:#22d3ee}' +
      '.lf-card{background:var(--card,#07271d);border:1px solid var(--bd,#0d3f2e);border-radius:1.25rem;padding:16px;margin-bottom:12px}' +
      '.lf-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.lf-grow{flex:1;min-width:0}' +
      '.lf-tool{display:flex;align-items:center;gap:6px;background:#0b3527;border:1px solid #0d3f2e;border-radius:12px;padding:6px 8px;font-size:.7rem;font-weight:700;color:#8fb8a9}' +
      '.lf-tool select,.lf-tool input[type=number]{background:#07271d;color:#e7fff5;border:1px solid #0d3f2e;border-radius:8px;padding:4px 6px;font-size:.72rem;max-width:110px}' +
      '.lf-tool input[type=checkbox]{accent-color:#10b981;width:16px;height:16px}' +
      '.lf-modal{position:fixed;inset:0;z-index:90;background:rgba(2,18,12,.78);display:grid;place-items:center;padding:18px}' +
      '.lf-modal .lf-card{max-width:420px;width:100%;margin:0}' +
      '.lf-map{width:100%;height:auto;background:#041b13;border-radius:14px;border:1px solid #0d3f2e}' +
      '.lf-back{flex:0 0 auto;width:38px;height:38px;border-radius:12px;border:1px solid #0d3f2e;background:#0b3527;color:#6ee7b7;font-size:1rem;cursor:pointer}' +
      '@media(max-width:480px){.lf-foot .btn,.lf-foot .btn2{font-size:.74rem;padding:.6rem .7rem}}';
    D.head.appendChild(st);
    return root;
  }
  function paint(html, foot) {
    shell();
    var sc = D.getElementById('lf-scroll');
    sc.innerHTML = html;
    var old = D.getElementById('lf-foot'); if (old) old.remove();
    if (foot) { var f = D.createElement('div'); f.id = 'lf-foot'; f.className = 'lf-foot'; f.innerHTML = foot; D.body.appendChild(f); }
    sc.scrollTop = 0;
  }
function bar(title, sub, back) {
    return '<div class="lf-bar"><button class="lf-back" onclick="LF.back(\'' + (back || '') + '\')" aria-label="Back">&#8592;</button><div class="lf-grow"><div class="lf-h">' + E(title) + '</div><div class="lf-sub">' + E(sub || '') + '</div></div></div>';
  }
  function prog(i, n) { return '<div class="lf-prog" style="margin:10px 0"><i style="width:' + (n ? Math.round(i / n * 100) : 0) + '%"></i></div>'; }

  /* ---------- screens ---------- */
  function open(course) {
    LF.course = course || LF.course; LF.meta = metaOf(LF.course);
    LF.secs = LF.meta.text ? segment(LF.meta.text) : [];
    var saved = LS.get(KEY(), null);
    if (saved && saved.course === LF.course) { LF.view = saved.view || 'overview'; LF.section = saved.section || 0; LF.page = saved.page || 0; LF.mode = saved.mode || ''; LF.quiz = saved.quiz || null; LF.recall = saved.recall || null; LF.report = saved.report || null; LF.plan = saved.plan || {}; LF.revisions = saved.revisions || []; LF.settings = saved.settings || LF.settings; }
    LF.open = true; shell(); LF.render();
  }
  function close() { LF.open = false; LF.persist(); if (root) root.style.display = 'none'; var f = D.getElementById('lf-foot'); if (f) f.remove(); }

  function render() {
    if (!LF.open) return;
    root.style.display = 'flex';
    var v = LF.view;
    if (v === 'overview') return overview();
    if (v === 'reading') return reading();
    if (v === 'modes') return modes();
    if (v === 'quiz') return quiz();
    if (v === 'quiznav') return quiznav();
    if (v === 'quizconfirm') return quizconfirm();
    if (v === 'quizresult') return quizresult();
    if (v === 'quizreview') return quizreview();
    if (v === 'recall') return recall();
    if (v === 'recallreview') return recallreview();
    if (v === 'report') return report();
    if (v === 'decision') return decision();
    if (v === 'plan') return plan();
    if (v === 'pick') return pick();
    overview();
  }
  function pick() {
    var ks = matKeys();
    paint(bar('Choose a course', 'Your uploaded materials', 'exit') + '<div class="lf-card">' + (ks.length ? ks.map(function (k) { return '<button class="lf-opt" style="margin-bottom:8px" onclick="LF.open(\'' + E(k) + '\')"><span class="lf-letter">' + E(k.slice(0, 2)) + '</span><span>' + E(k) + '<div class="lf-sub">' + metaOf(k).words + ' words</div></span></button>'; }).join('') : '<p class="lf-sub">No material yet. Upload a PDF in the Study Hub first, then return here.</p>') + '</div>');
  }
  function overview() {
    var m = LF.meta, p = planOf(), done = Object.keys(p.completion).length;
    var last = LF.section || 0;
    paint(bar(m.course, m.filename, 'exit') + (LF.notice ? '<div class="lf-card" style="border-color:#f59e0b"><p style="font-size:.82rem;color:#fbbf24">' + E(LF.notice) + '</p><div class="lf-row" style="margin-top:8px"><button class="btn2" onclick="LF.notice=null;LF.gotoNotes()">Open Materials</button><button class="btn2" onclick="LF.notice=null;LF.render()">Dismiss</button></div></div>' : '') +
      '<div class="lf-card"><div class="lf-row"><span class="lf-chip lf-info">' + m.pages + ' pages</span><span class="lf-chip lf-well">' + LF.secs.length + ' sections</span><span class="lf-chip lf-clarify">~' + LF.secs.reduce(function (a, s) { return a + s.minutes; }, 0) + ' min read</span></div>' +
      '<p class="lf-sub" style="margin-top:10px">' + E(m.filename) + ' &middot; ' + m.words + ' words &middot; added ' + (m.added ? new Date(m.added).toLocaleDateString() : 'earlier') + '</p>' +
      '<p style="font-size:.82rem;margin-top:8px">Learn the objectives section by section: read, recall in your own words, then test yourself. Progress below reflects real learning activity, not pages opened.</p>' +
      prog(done, LF.secs.length) + '<div class="lf-sub">' + done + ' of ' + LF.secs.length + ' sections completed &middot; last position: Section ' + (last + 1) + '</div></div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Learning sections</div>' + LF.secs.map(function (s) {
        var st = p.completion[s.idx] ? '<span class="lf-chip lf-well">Completed</span>' : p.reading[s.idx] ? '<span class="lf-chip lf-clarify">In progress</span>' : '<span class="lf-chip lf-info">Not started</span>';
        return '<div class="lf-row" style="padding:10px 0;border-top:1px solid var(--bd,#0d3f2e)"><div class="lf-grow"><b style="font-size:.85rem">Section ' + (s.idx + 1) + ' &mdash; ' + E(s.title) + '</b><div class="lf-sub">' + s.words + ' words &middot; ' + s.minutes + ' min &middot; ' + s.concepts.length + ' concepts</div></div>' + st + '<button class="btn2" onclick="LF.section=' + s.idx + ';LF.page=0;LF.view=\'reading\';LF.render()">Open</button></div>';
      }).join('') + '</div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Session tools</div><div class="lf-row" style="margin-top:8px">' + tools() + '</div></div>',
      '<button class="btn2 lf-grow" onclick="LF.view=\'reading\';LF.render()">Continue Reading</button><button class="btn lf-grow" onclick="LF.view=\'modes\';LF.render()">Start Practice</button><button class="btn2" onclick="LF.view=\'plan\';LF.render()">Plan</button>');
  }
  function tools() {
    var s = LF.settings;
    return '<label class="lf-tool">Section <select onchange="LF.section=+this.value;LF.page=0;LF.persist();LF.render()">' + LF.secs.map(function (x) { return '<option value="' + x.idx + '"' + (x.idx === LF.section ? ' selected' : '') + '>' + (x.idx + 1) + '</option>'; }).join('') + '</select></label>' +
      '<label class="lf-tool">Questions <input type="number" min="5" max="20" step="1" value="' + s.count + '" onchange="LF.settings.count=Math.max(5,Math.min(20,+this.value||20));LF.persist()"></label>' +
      '<label class="lf-tool"><input type="checkbox" ' + (s.shuffle ? 'checked' : '') + ' onchange="LF.settings.shuffle=this.checked;LF.persist()"> Shuffle</label>' +
      '<label class="lf-tool"><input type="checkbox" ' + (s.hints ? 'checked' : '') + ' onchange="LF.settings.hints=this.checked;LF.persist();LF.render()"> Hints</label>' +
      '<label class="lf-tool"><input type="checkbox" ' + (s.clock ? 'checked' : '') + ' onchange="LF.settings.clock=this.checked;LF.persist();LF.render()"> Clock</label>' +
      '<label class="lf-tool">Level <select onchange="LF.settings.level=+this.value;LF.persist()">' + [100, 200, 300, 400].map(function (l) { return '<option' + (l === s.level ? ' selected' : '') + '>' + l + '</option>'; }).join('') + '</select></label>' +
      '<button class="lf-tool" onclick="LF.exportJSON()">Export</button>' +
      '<button class="lf-tool" onclick="if(confirm(\'Reset this material\\\'s learning sessions? Reports and mistakes are kept.\')){LF.quiz=null;LF.recall=null;LF.report=null;LF.view=\'overview\';LF.persist();LF.render();}">Reset</button>';
  }
  function reading() {
    var sec = LF.secs[LF.section]; if (!sec) { LF.view = 'overview'; return LF.render(); }
    var ss = sentences(sec.text), per = 6, pages = Math.max(1, Math.ceil(ss.length / per));
    LF.page = Math.max(0, Math.min(pages - 1, LF.page));
    var body = ss.slice(LF.page * per, LF.page * per + per).join(' ');
    mark('reading', sec.idx, { page: LF.page, pages: pages, at: now() });
    paint(bar('Section ' + (sec.idx + 1) + ' — ' + sec.title, 'Page ' + (LF.page + 1) + ' of ' + pages + ' · ' + sec.minutes + ' min', 'overview') +
      '<div class="lf-card"><div class="lf-sub">READING PROGRESS</div>' + prog(LF.page + 1, pages) + '<p style="font-size:.9rem;line-height:1.7;white-space:pre-wrap">' + E(body) + '</p></div>' +
      '<div class="lf-card"><div class="lf-sub">Concepts in this section</div><div class="lf-row" style="margin-top:8px">' + sec.concepts.slice(0, 12).map(function (c) { return '<span class="lf-chip lf-info">' + E(c.term) + '</span>'; }).join('') + '</div></div>',
      '<button class="btn2" onclick="LF.page=Math.max(0,LF.page-1);LF.render()">&#8592; Previous</button>' +
      (LF.page < pages - 1 ? '<button class="btn lf-grow" onclick="LF.page++;LF.render()">Next page &#8594;</button>' :
        LF.section < LF.secs.length - 1 ? '<button class="btn lf-grow" onclick="LF.section++;LF.page=0;LF.render()">Next section &#8594;</button>' :
          '<button class="btn lf-grow" onclick="LF.view=\'modes\';LF.render()">Start Practice &#8594;</button>') +
      '<button class="btn2" onclick="LF.view=\'overview\';LF.render()">Overview</button>');
  }
  function modes() {
    var sec = LF.secs[LF.section] || LF.secs[0];
    var resume = '';
    if (LF.quiz && LF.quiz.status === 'active' && LF.quiz.section === LF.section) resume += '<div class="lf-card lf-row"><div class="lf-grow"><b style="font-size:.85rem">Quiz in progress</b><div class="lf-sub">' + LF.quiz.answers.filter(function (a) { return a != null; }).length + '/' + LF.quiz.questions.length + ' answered</div></div><button class="btn" onclick="LF.mode=\'quiz\';LF.view=\'quiz\';LF.render()">Resume</button></div>';
    if (LF.recall && LF.recall.status === 'active' && LF.recall.section === LF.section) resume += '<div class="lf-card lf-row"><div class="lf-grow"><b style="font-size:.85rem">Active Recall in progress</b><div class="lf-sub">' + LF.recall.results.filter(Boolean).length + '/' + LF.recall.questions.length + ' answered</div></div><button class="btn" onclick="LF.mode=\'recall\';LF.view=\'recall\';LF.render()">Resume</button></div>';
    paint(bar('Choose how to practise', 'Section ' + (LF.section + 1) + ' — ' + (sec ? sec.title : ''), 'overview') + resume +
      '<button class="lf-card" style="width:100%;text-align:left;cursor:pointer" onclick="LF.startQuiz(false)"><div class="lf-row"><span class="lf-chip lf-info">Quick Quiz</span><span class="lf-chip lf-well">' + LF.settings.count + ' questions</span></div><b style="display:block;margin:8px 0 4px">Examination-style multiple choice</b><span class="lf-sub">Test your knowledge with four options per question, then get your score, corrections and mistake analysis.</span></button>' +
      '<button class="lf-card" style="width:100%;text-align:left;cursor:pointer" onclick="LF.startRecall()"><div class="lf-row"><span class="lf-chip lf-well">Active Recall</span><span class="lf-chip lf-clarify">Open-ended</span></div><b style="display:block;margin:8px 0 4px">Explain concepts in your own words</b><span class="lf-sub">Progressive questions across the whole section, hints on request, and a conceptual understanding report at the end.</span></button>' +
      '<div class="lf-card"><div class="lf-sub">Session tools</div><div class="lf-row" style="margin-top:8px">' + tools() + '</div></div>');
  }
  /* ---------- quiz ---------- */
  function startQuiz(short, sectionOnly) {
    var scope = sectionOnly ? [LF.secs[LF.section]] : LF.secs;
    var want = short ? Math.max(5, Math.min(10, LF.settings.count)) : LF.settings.count;
    var qs = buildMCQ(scope, want, LF.settings.shuffle ? null : function () { return 0.5; });
    if (!qs.length) { LF.notice = 'Not enough clear statements for an examination yet. Add fuller notes in Materials, or choose Active Recall.'; LF.view = 'overview'; LF.render(); return; }
    var notice = qs.length < want ? 'Only ' + qs.length + ' meaningful questions could be built from this material, so the examination is shorter.' : '';
    LF.notice = null;
    LF.quiz = { id: 'qz_' + Date.now(), section: LF.section, scope: sectionOnly ? 'section' : 'material', questions: qs, answers: qs.map(function () { return null; }), i: 0, status: 'active', created: now(), started: Date.now(), notice: notice, short: !!short };
    LF.mode = 'quiz'; LF.view = 'quiz'; LF.persist(); LF.render();
}
  function quiz() {
    var s = LF.quiz; if (!s) { LF.view = 'modes'; return LF.render(); }
    if (s.status !== 'active') { LF.view = 'quizresult'; return LF.render(); }
    var q = s.questions[s.i], elapsed = Math.floor((Date.now() - s.started) / 1000);
    var clock = LF.settings.clock ? '<span class="lf-chip lf-info">' + String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0') + '</span>' : '';
    paint(bar(s.short ? 'Section Quick Exam' : 'Quick Quiz', 'QUESTION ' + String(s.i + 1).padStart(2, '0') + ' OF ' + s.questions.length, 'modes') +
      '<div class="lf-row">' + prog(s.i + 1, s.questions.length) + '</div><div class="lf-row" style="justify-content:space-between"><span class="lf-sub">' + E(q.sectionTitle) + ' · ' + E(q.concept) + '</span>' + clock + '</div>' +
      (s.notice ? '<div class="lf-card lf-sub">' + E(s.notice) + '</div>' : '') +
      '<div class="lf-card"><b style="font-size:1rem;line-height:1.5">' + E(q.stem) + '</b><div style="margin-top:12px">' +
      q.options.map(function (o, i) { return '<button class="lf-opt' + (s.answers[s.i] === i ? ' sel' : '') + '" style="margin-bottom:8px" onclick="LF.quiz.answers[' + s.i + ']=' + i + ';LF.persist();LF.render()"><span class="lf-letter">' + 'ABCD'[i] + '</span><span>' + E(o) + '</span></button>'; }).join('') + '</div></div>' +
      '<div class="lf-card"><div class="lf-sub">Answer status</div><div class="lf-grid" style="margin-top:8px">' + s.questions.map(function (x, i) { return '<button class="' + (s.answers[i] != null ? 'done ' : '') + (i === s.i ? 'cur' : '') + '" onclick="LF.quiz.i=' + i + ';LF.render()">' + (i + 1) + '</button>'; }).join('') + '</div></div>',
      '<button class="btn2" onclick="LF.quiz.i=Math.max(0,LF.quiz.i-1);LF.render()">&#8592; Previous</button>' +
      (s.i < s.questions.length - 1 ? '<button class="btn lf-grow" onclick="LF.quiz.i++;LF.render()">Next question &#8594;</button>' : '<button class="btn lf-grow" onclick="LF.view=\'quizconfirm\';LF.render()">Submit Examination</button>') +
      '<button class="btn2" onclick="LF.view=\'quizconfirm\';LF.render()">Submit</button>');
  }
  function quiznav() { LF.view = 'quiz'; LF.render(); }
  function quizconfirm() {
    var s = LF.quiz, r = scoreQuiz(s);
    paint(bar('Submit examination?', 'This cannot be undone', 'quiz') +
      '<div class="lf-card"><div class="lf-row" style="justify-content:space-between"><span>Total questions</span><b>' + r.total + '</b></div><div class="lf-row" style="justify-content:space-between;margin-top:8px"><span>Answered</span><b style="color:#34d399">' + (r.total - r.unanswered) + '</b></div><div class="lf-row" style="justify-content:space-between;margin-top:8px"><span>Unanswered</span><b style="color:#fbbf24">' + r.unanswered + '</b></div><p class="lf-sub" style="margin-top:12px">Your examination is about to be submitted and scored against the answer key. Saved responses are kept either way.</p></div>',
      '<button class="btn2 lf-grow" onclick="LF.view=\'quiz\';LF.render()">Keep writing</button><button class="btn lf-grow" onclick="LF.submitQuiz()">Submit now</button>');
  }
  function submitQuiz() {
    var s = LF.quiz; if (!s || s.status !== 'active') { LF.view = 'quizresult'; return LF.render(); }
    s.status = 'submitted'; s.submitted = now(); s.completed = now(); s.result = scoreQuiz(s);
    s.questions.forEach(function (q, i) {
      var a = s.answers[i];
      if (a != null && a !== q.key) {
        var row = { id: 'mk_' + s.id + '_' + i, user_id: who(), course: LF.course, mat_key: LF.course, concept: q.concept, question: q.stem, chosen: q.options[a], correct: q.options[q.key], explanation: q.explanation, why_wrong: 'This option describes ' + q.from[a] + ', not ' + q.concept + '.', kind: 'quiz', section_idx: q.section, created_at: now() };
        LF.queue.push({ t: 'mistake', row: row });
        var p = planOf(); p.quiz[q.section] = { pct: s.result.pct, at: now() };
      }
    });
    mark('quiz', s.section, { pct: s.result.pct, correct: s.result.correct, total: s.result.total, at: now() });
    LF.view = 'quizresult'; LF.persist(); LF.render();
  }
  function quizresult() {
    var s = LF.quiz, r = s.result || scoreQuiz(s);
    var summary = r.pct >= 80 ? 'Strong performance. You are ready to move on.' : r.pct >= 50 ? 'Fair performance. Review the mistakes below before the next section.' : 'This section needs another pass. Review every correction, then retake.';
    paint(bar('Examination results', s.short ? 'Section quick exam' : 'Quick Quiz', 'modes') +
      '<div class="lf-card" style="text-align:center"><div style="font-size:2.4rem;font-weight:800;color:' + (r.pct >= 80 ? '#34d399' : r.pct >= 50 ? '#fbbf24' : '#fb7185') + '">' + r.correct + '/' + r.total + ' &mdash; ' + r.pct + '%</div>' +
      '<div class="lf-row" style="justify-content:center;margin-top:10px"><span class="lf-chip lf-well">Correct ' + r.correct + '</span><span class="lf-chip lf-weak">Incorrect ' + r.incorrect + '</span><span class="lf-chip lf-clarify">Unanswered ' + r.unanswered + '</span></div>' +
      '<p class="lf-sub" style="margin-top:10px">' + summary + ' Completed ' + new Date(s.completed || now()).toLocaleString() + '</p></div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Review your mistakes</div><p class="lf-sub" style="margin:6px 0 10px">Every question is reviewable, including the ones you got right.</p>' +
      '<div class="lf-row"><button class="btn lf-grow" onclick="LF.reviewFilter=\'mistakes\';LF.view=\'quizreview\';LF.render()">Review Mistakes</button><button class="btn2 lf-grow" onclick="LF.reviewFilter=\'all\';LF.view=\'quizreview\';LF.render()">Review All Questions</button></div></div>',
      '<button class="btn2" onclick="LF.startQuiz(LF.quiz.short,LF.quiz.scope===\'section\')">Retake</button><button class="btn lf-grow" onclick="LF.view=\'overview\';LF.render()">Return to Material</button>' + (LF.recall && LF.recall.status === 'submitted' ? '<button class="btn2" onclick="LF.view=\'decision\';LF.render()">Next step</button>' : ''));
  }
  function quizreview() {
    var s = LF.quiz, list = s.questions.map(function (q, i) { return { q: q, i: i }; }).filter(function (x) { return LF.reviewFilter === 'all' || s.answers[x.i] !== x.q.key; });
    paint(bar('Review ' + (LF.reviewFilter === 'all' ? 'all questions' : 'mistakes'), list.length + ' questions', 'quizresult') +
      (list.length ? list.map(function (x) {
        var q = x.q, a = s.answers[x.i], ok = a === q.key;
        return '<div class="lf-card"><div class="lf-row"><span class="lf-chip ' + (ok ? 'lf-well' : a == null ? 'lf-clarify' : 'lf-weak') + '">' + (ok ? 'Correct' : a == null ? 'Unanswered' : 'Incorrect') + '</span><span class="lf-sub">' + E(q.sectionTitle) + ' · ' + E(q.concept) + '</span></div>' +
          '<b style="display:block;margin:8px 0;font-size:.9rem">' + E(q.stem) + '</b>' +
          q.options.map(function (o, i) { return '<div class="lf-opt ' + (i === q.key ? 'good' : i === a ? 'bad' : '') + '" style="margin-bottom:6px;cursor:default"><span class="lf-letter">' + 'ABCD'[i] + '</span><span>' + E(o) + (i === a ? ' <b class="lf-sub">(your answer)</b>' : '') + (i === q.key ? ' <b class="lf-sub">(correct)</b>' : '') + '</span></div>'; }).join('') +
          '<p class="lf-sub" style="margin-top:8px"><b style="color:#34d399">Explanation:</b> ' + E(q.explanation) + '</p>' +
          (!ok && a != null ? '<p class="lf-sub" style="margin-top:6px"><b style="color:#fb7185">Why your answer was wrong:</b> This option describes ' + E(q.from[a]) + ', not ' + E(q.concept) + '.</p>' : '') + '</div>';
      }).join('') : '<div class="lf-card lf-sub">No mistakes in this examination. Well done.</div>'),
      '<button class="btn2 lf-grow" onclick="LF.view=\'quizresult\';LF.render()">Back to results</button><button class="btn lf-grow" onclick="LF.view=\'overview\';LF.render()">Return to Material</button>');
  }
  /* ---------- recall ---------- */
  function startRecall() {
    var sec = LF.secs[LF.section]; if (!sec || !sec.concepts.length) { LF.notice = 'This section has no clear concepts to recall yet. Read it first or add fuller notes in Materials.'; LF.view = 'overview'; LF.render(); return; }
    var b = buildRecall(sec, 10);
    LF.notice = null;
    LF.recall = { id: 'rc_' + Date.now(), section: LF.section, questions: b.questions, answers: b.questions.map(function () { return ''; }), results: b.questions.map(function () { return null; }), hints: b.questions.map(function () { return false; }), i: 0, status: 'active', created: now(), covered: b.covered, totalConcepts: b.total };
    LF.mode = 'recall'; LF.view = 'recall'; LF.persist(); LF.render();
  }
  function recall() {
    var s = LF.recall; if (!s) { LF.view = 'modes'; return LF.render(); }
    if (s.status !== 'active') { LF.view = 'report'; return LF.render(); }
    var q = s.questions[s.i], r = s.results[s.i];
    paint(bar('Active Recall', 'Section ' + (s.section + 1) + ' · QUESTION ' + (s.i + 1) + ' OF ' + s.questions.length, 'modes') +
      prog(s.results.filter(Boolean).length, s.questions.length) +
      '<div class="lf-card"><div class="lf-row"><span class="lf-chip lf-well">' + (q.integration ? 'Integration' : 'Explain in your own words') + '</span><span class="lf-sub">' + E(q.term) + '</span></div><b style="display:block;margin-top:10px;font-size:1rem;line-height:1.5">' + E(q.q) + '</b></div>' +
      '<div class="lf-card"><div class="lf-sub">YOUR RESPONSE</div><textarea id="lf-ans" class="inp" style="margin-top:8px;min-height:150px;font-size:16px;line-height:1.6;resize:vertical" placeholder="Express your understanding freely. Explain the concept as you understand it...">' + E(s.answers[s.i]) + '</textarea>' +
      (LF.settings.hints ? '<div class="lf-row" style="margin-top:10px"><button class="btn2" onclick="LF.recall.hints[' + s.i + ']=!LF.recall.hints[' + s.i + '];LF.persist();LF.render()">Hint</button>' + (s.hints[s.i] ? '<span class="lf-sub lf-grow">' + E(q.hint) + '</span>' : '') + '</div>' : '') +
      (r ? '<div class="lf-card" style="margin:12px 0 0;background:var(--sub,#0b3527)"><span class="lf-chip ' + (TIER_CLASS[r.tier] === 'well' ? 'lf-well' : TIER_CLASS[r.tier] === 'clarify' ? 'lf-clarify' : 'lf-weak') + '">' + TIER_LABEL[r.tier] + '</span><p style="font-size:.82rem;margin-top:8px;line-height:1.6">' + E(r.feedback) + '</p><details style="margin-top:8px"><summary class="lf-sub" style="cursor:pointer">Study reference (optional)</summary><p class="lf-sub" style="margin-top:6px;line-height:1.6">' + E(q.src) + '</p></details></div>' : '') + '</div>',
      '<button class="btn2" onclick="LF.saveAns();LF.recall.i=Math.max(0,LF.recall.i-1);LF.render()">&#8592; Previous</button>' +
      (r ? (s.i < s.questions.length - 1 ? '<button class="btn lf-grow" onclick="LF.saveAns();LF.recall.i++;LF.render()">Next question &#8594;</button>' : '<button class="btn lf-grow" onclick="LF.finishRecall()">See conceptual report</button>') :
        '<button class="btn lf-grow" onclick="LF.submitRecall()">Submit response</button>') +
      '<button class="btn2" onclick="LF.saveAns();LF.view=\'recallreview\';LF.render()">Responses</button>');
  }
  function saveAns() { var t = D.getElementById('lf-ans'); if (t && LF.recall) { LF.recall.answers[LF.recall.i] = t.value; LF.persist(); } }
  function submitRecall() {
    LF.saveAns(); var s = LF.recall, q = s.questions[s.i];
    s.results[s.i] = tierOf(s.answers[s.i], q.src, q.q, LF.course);
    s.results[s.i].hint = s.hints[s.i];
    mark('recall', s.section, { done: s.results.filter(Boolean).length, total: s.questions.length, at: now() });
    LF.persist(); LF.render();
  }
  function finishRecall() {
    LF.saveAns(); var s = LF.recall;
    s.questions.forEach(function (q, i) { if (!s.results[i] && String(s.answers[i] || '').trim()) s.results[i] = tierOf(s.answers[i], q.src, q.q, LF.course); });
    s.status = 'submitted'; s.submitted = now(); s.completed = now();
    LF.report = buildReport(s, LF.secs[s.section]);
    mark('concept', s.section, { pct: LF.report.overall, at: now() });
    mark('completion', s.section, { at: now() });
    LF.view = 'report'; LF.persist(); LF.render();
  }
  function recallreview() {
    var s = LF.recall;
    paint(bar('Your responses', s.results.filter(Boolean).length + ' assessed', 'recall') +
      s.questions.map(function (q, i) {
        var r = s.results[i];
        return '<div class="lf-card"><div class="lf-row"><span class="lf-sub">Q' + (i + 1) + ' · ' + E(q.term) + '</span>' + (r ? '<span class="lf-chip ' + (TIER_CLASS[r.tier] === 'well' ? 'lf-well' : TIER_CLASS[r.tier] === 'clarify' ? 'lf-clarify' : 'lf-weak') + '">' + TIER_LABEL[r.tier] + '</span>' : '<span class="lf-chip lf-info">Not answered</span>') + (s.hints[i] ? '<span class="lf-chip lf-clarify">Hint used</span>' : '') + '</div><b style="display:block;margin:6px 0;font-size:.85rem">' + E(q.q) + '</b><p class="lf-sub" style="white-space:pre-wrap">' + E(s.answers[i] || '(empty)') + '</p>' + (r ? '<p class="lf-sub" style="margin-top:6px">' + E(r.feedback) + '</p>' : '') + '<button class="btn2" style="margin-top:8px" onclick="LF.recall.i=' + i + ';LF.view=\'recall\';LF.render()">Revisit</button></div>';
      }).join(''),
      '<button class="btn lf-grow" onclick="LF.view=\'recall\';LF.render()">Back to recall</button>');
  }
  function report() {
    var rp = LF.report; if (!rp) { LF.view = 'recall'; return LF.render(); }
    var sec = LF.secs[LF.recall.section];
    paint(bar('Your conceptual understanding', sec.title, 'recallreview') +
      '<div class="lf-card"><div style="font-size:2.2rem;font-weight:800;color:' + (rp.overall >= 75 ? '#34d399' : rp.overall >= 50 ? '#fbbf24' : '#fb7185') + '">' + rp.overall + '%</div><div class="lf-sub">Conceptual understanding · based on the quality of your explanations, not keyword counts</div>' + prog(rp.overall, 100) + '</div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Concepts identified</div><div class="lf-row" style="margin-top:8px">' +
      rp.well.map(function (c) { return '<span class="lf-chip lf-well">' + E(c.term) + '</span>'; }).join('') +
      rp.clarify.map(function (c) { return '<span class="lf-chip lf-clarify">' + E(c.term) + '</span>'; }).join('') +
      rp.weak.map(function (c) { return '<span class="lf-chip lf-weak">' + E(c.term) + '</span>'; }).join('') + '</div></div>' +
      '<div class="lf-card"><div class="lf-h" style="font-size:.95rem">Understanding assessment</div>' +
      '<div class="lf-row" style="justify-content:space-between;margin-top:8px"><span style="color:#34d399">Well understood</span><b>' + rp.well.length + ' concepts</b></div>' +
      '<div class="lf-row" style="justify-content:space-between;margin-top:6px"><span style="color:#fbbf24">Needs clarification</span><b>' + rp.clarify.length + ' concepts</b></div>' +
      '<div class="lf-row" style="justify-content:space-between;margin-top:6px"><span style="color:#fb7185">Requires revision</span><b>' + rp.weak.length + ' concepts</b></div>' +
      '<p style="font-size:.82rem;margin-top:12px;line-height:1.6">' + E(rp.written) + '</p>' +
      (rp.miscon.length ? '<div class="lf-sub" style="margin-top:10px"><b style="color:#fb7185">Misconceptions:</b> ' + rp.miscon.map(function (m) { return E(m.term) + ' ("' + E(String(m.said).slice(0, 90)) + '")'; }).join('; ') + '</div>' : '') +
      (rp.rel.length ? '<div class="lf-sub" style="margin-top:10px"><b style="color:#22d3ee">Relationships:</b> ' + rp.rel.map(function (r) { return E(r.a) + ' ↔ ' + E(r.b || 'related idea') + (r.ok ? ' (explained)' : ' (not yet explained)'); }).join('; ') + '</div>' : '') +
      '<div class="lf-card" style="margin:12px 0 0;background:var(--sub,#0b3527)"><b style="font-size:.85rem">Recommendation</b><p class="lf-sub" style="margin-top:6px;line-height:1.6">' + E(rp.recommendation) + '</p></div></div>' +
      '<details class="lf-card"><summary class="lf-sub" style="cursor:pointer;font-weight:800">Concept relationship map</summary>' + mapSVG(rp) + '</details>',
      '<button class="btn2" onclick="LF.view=\'recallreview\';LF.render()">Responses</button><button class="btn lf-grow" onclick="LF.view=\'decision\';LF.render()">Continue &#8594;</button><button class="btn2" onclick="LF.exportJSON()">Export</button>');
  }
  function mapSVG(rp) {
    var nodes = rp.well.concat(rp.clarify, rp.weak).slice(0, 10);
    if (!nodes.length) return '<p class="lf-sub" style="margin-top:8px">No concepts to map yet.</p>';
    var w = 640, h = 90 + Math.ceil(nodes.length / 2) * 70;
    var pos = nodes.map(function (n, i) { return { x: 90 + (i % 2) * 300 + (i % 3) * 40, y: 60 + Math.floor(i / 2) * 70, c: n }; });
    var edges = rp.rel.slice(0, 8).map(function (r) {
      var a = pos.find(function (p) { return p.c.term === r.a; }), b = pos.find(function (p) { return p.c.term === r.b; });
      if (!a || !b) return '';
      return '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="' + (r.ok ? '#10b981' : '#f43f5e') + '" stroke-width="2" stroke-dasharray="' + (r.ok ? '0' : '5 4') + '"/>';
    }).join('');
    return '<svg class="lf-map" viewBox="0 0 ' + w + ' ' + h + '" style="margin-top:10px">' + edges + pos.map(function (p) {
      var col = p.c.cls === 'well' ? '#10b981' : p.c.cls === 'clarify' ? '#f59e0b' : '#f43f5e';
      return '<circle cx="' + p.x + '" cy="' + p.y + '" r="24" fill="' + col + '22" stroke="' + col + '" stroke-width="2"/><text x="' + p.x + '" y="' + (p.y + 40) + '" fill="#8fb8a9" font-size="11" text-anchor="middle">' + E(p.c.term.slice(0, 22)) + '</text>';
    }).join('') + '</svg>';
  }
  function decision() {
    var next = LF.section + 1, hasNext = next < LF.secs.length;
    paint(bar('Section completed', "You've completed the Active Recall session.", 'report') +
      '<button class="lf-card" style="width:100%;text-align:left;cursor:pointer" onclick="LF.startQuiz(true,true)"><b style="font-size:.95rem">Take a quick exam</b><p class="lf-sub" style="margin-top:4px">Test your understanding with 5&ndash;10 examination questions on this section. Optional.</p></button>' +
      (hasNext ? '<button class="lf-card" style="width:100%;text-align:left;cursor:pointer" onclick="LF.section=' + next + ';LF.page=0;LF.view=\'reading\';LF.persist();LF.render()"><b style="font-size:.95rem">Read the next section</b><p class="lf-sub" style="margin-top:4px">Section ' + (next + 1) + ' — ' + E(LF.secs[next].title) + '. Your previous progress is kept.</p></button>' :
        '<div class="lf-card"><b style="font-size:.95rem">You have completed the available material</b><p class="lf-sub" style="margin-top:4px">Take a full-material assessment to confirm everything.</p><button class="btn" style="margin-top:8px" onclick="LF.startQuiz(false,false)">Full-material exam</button></div>') +
      '<button class="lf-card" style="width:100%;text-align:left;cursor:pointer" onclick="LF.scheduleRevision()"><b style="font-size:.95rem">Come back tomorrow</b><p class="lf-sub" style="margin-top:4px">Schedule a spaced-repetition review of this section, prioritising your weak concepts.</p></button>',
      '<button class="btn2 lf-grow" onclick="LF.view=\'plan\';LF.render()">Study Plan</button><button class="btn lf-grow" onclick="LF.view=\'overview\';LF.render()">Material overview</button>');
  }
  function scheduleRevision() {
    var rp = LF.report || { weak: [], clarify: [] };
    var weak = rp.weak.concat(rp.clarify).map(function (c) { return c.term; });
    var due = new Date(); due.setDate(due.getDate() + 1); due.setHours(8, 0, 0, 0);
    var row = { id: 'rv_' + LF.course + '_' + LF.section, user_id: who(), course: LF.course, mat_key: LF.course, section_idx: LF.section, due_at: due.toISOString(), weak: weak, status: 'scheduled', created_at: now() };
    LF.revisions = LF.revisions.filter(function (r) { return r.id !== row.id; }); LF.revisions.push(row);
    LF.queue.push({ t: 'revision', row: row });
    mark('revision', LF.section, { due: due.toISOString(), weak: weak, status: 'scheduled' });
    LF.persist();
    alert('Revision scheduled for ' + due.toLocaleString() + '. It will appear in your Study Plan.');
    LF.view = 'plan'; LF.render();
  }
  function plan() {
    var due = LF.revisions.filter(function (r) { return r.status === 'scheduled' && new Date(r.due_at) <= new Date(); });
    var rows = matKeys().map(function (k) {
      var p = LF.plan[k] || {}, secs = (k === LF.course ? LF.secs : segment(metaOf(k).text));
      return '<div class="lf-card"><div class="lf-row"><b class="lf-grow" style="font-size:.9rem">' + E(k) + '</b><button class="btn2" onclick="LF.open(\'' + E(k) + '\')">Open</button></div>' +
        secs.map(function (s) {
          var rd = p.reading && p.reading[s.idx], rc = p.recall && p.recall[s.idx], qz = p.quiz && p.quiz[s.idx], cp = p.concept && p.concept[s.idx], rv = p.revision && p.revision[s.idx], cm = p.completion && p.completion[s.idx];
          return '<div style="padding:8px 0;border-top:1px solid var(--bd,#0d3f2e)"><div class="lf-row"><b class="lf-grow" style="font-size:.8rem">Section ' + (s.idx + 1) + ' — ' + E(s.title) + '</b>' + (cm ? '<span class="lf-chip lf-well">Completed</span>' : rd ? '<span class="lf-chip lf-clarify">In progress</span>' : '<span class="lf-chip lf-info">Not started</span>') + '</div>' +
            '<div class="lf-sub" style="margin-top:4px">Reading: ' + (rd ? 'page ' + ((rd.page || 0) + 1) + '/' + (rd.pages || 1) : 'not started') + ' · Recall: ' + (rc ? rc.done + '/' + rc.total : '—') + ' · Quiz: ' + (qz ? qz.pct + '%' : '—') + ' · Understanding: ' + (cp ? cp.pct + '%' : '—') + ' · Revision: ' + (rv ? rv.status : '—') + '</div></div>';
        }).join('') + '</div>';
    }).join('');
    paint(bar('Study Plan', 'Progress reflects learning activity, not pages opened', 'overview') +
      (due.length ? '<div class="lf-card" style="border-color:#f59e0b"><b style="font-size:.9rem;color:#fbbf24">Revision due now</b>' + due.map(function (r) { return '<div class="lf-row" style="margin-top:8px"><div class="lf-grow"><b style="font-size:.82rem">' + E(r.course) + ' · Section ' + (r.section_idx + 1) + '</b><div class="lf-sub">Focus: ' + E((r.weak || []).slice(0, 4).join(', ') || 'reinforcement') + '</div></div><button class="btn" onclick="LF.startRevision(\'' + E(r.id) + '\')">Revise</button></div>'; }).join('') + '</div>' : '') +
      (rows || '<div class="lf-card lf-sub">No materials yet.</div>'),
      '<button class="btn2 lf-grow" onclick="LF.view=\'overview\';LF.render()">Overview</button><button class="btn lf-grow" onclick="LF.close()">Back to Hub</button>');
  }
  function startRevision(id) {
    var r = LF.revisions.find(function (x) { return x.id === id; }); if (!r) return;
    LF.course = r.course; LF.meta = metaOf(r.course); LF.secs = segment(LF.meta.text); LF.section = r.section_idx;
    var sec = LF.secs[LF.section]; if (!sec) return;
    var weak = {}; (r.weak || []).forEach(function (t) { weak[t.toLowerCase()] = 1; });
    var cs = sec.concepts.slice().sort(function (a, b) { return (weak[b.term.toLowerCase()] ? 1 : 0) - (weak[a.term.toLowerCase()] ? 1 : 0); });
    var qs = shuffle(cs.slice(0, 8)).map(function (c, i) { return { id: 'rvq' + i, concept: c.id, term: c.term, kind: c.kind, q: recallPrompt(c, sec), src: c.src, section: sec.idx, hint: hintFor(c), integration: false }; });
    LF.recall = { id: 'rc_' + Date.now(), section: LF.section, questions: qs, answers: qs.map(function () { return ''; }), results: qs.map(function () { return null; }), hints: qs.map(function () { return false; }), i: 0, status: 'active', created: now(), revisionOf: id };
    LF.mode = 'recall'; LF.view = 'recall'; LF.persist(); LF.render();
  }
  function exportJSON() {
    var data = { app: 'Academic Summit', exported: now(), course: LF.course, material: LF.meta, plan: planOf(), quiz: LF.quiz && { result: LF.quiz.result, questions: LF.quiz.questions, answers: LF.quiz.answers }, recall: LF.recall, report: LF.report, revisions: LF.revisions };
    var a = D.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'academic-summit-learning-' + LF.course + '.json'; D.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
  }
  /* finishRecall marks revision done when it was a revision session */
  var _finish = finishRecall;
  finishRecall = function () { _finish(); if (LF.recall && LF.recall.revisionOf) { var r = LF.revisions.find(function (x) { return x.id === LF.recall.revisionOf; }); if (r) { r.status = 'completed'; mark('revision', r.section_idx, { status: 'completed', at: now() }); LF.persist(); } } };

  /* ---------- entry interception: Practice & Study plan tabs route into the flow ---------- */
  function courseFromDom() {
    var m = (D.getElementById('main') || {}).textContent || '';
    var c = m.match(/\b([A-Z]{2,6})\s?(\d{3})\b/);
    return c ? (c[1] + ' ' + c[2]) : (matKeys()[0] || '');
  }
  D.addEventListener('click', function (ev) {
    if (!LF.open && ev.target.closest && ev.target.closest('#lf-root')) return;
    var b = ev.target.closest && ev.target.closest('button,[role=tab],a');
    if (!b || LF.open) return;
    var t = (b.textContent || '').trim().toLowerCase();
    if (t === 'practice') { ev.preventDefault(); ev.stopPropagation(); var c = courseFromDom(); if (!c) { open(''); LF.view = 'pick'; LF.render(); } else open(c), LF.view = 'modes', LF.render(); }
    else if (t === 'study plan' || t === 'plan') { ev.preventDefault(); ev.stopPropagation(); open(courseFromDom() || matKeys()[0] || ''); LF.view = 'plan'; LF.render(); }
  }, true);
  /* resume banner inside the hub */
  setInterval(function () {
    if (LF.open) return;
    var saved = LS.get(KEY(), null); if (!saved || !saved.course) return;
    var main = D.getElementById('main'); if (!main || D.getElementById('lf-resume')) return;
    if (!/practice|study|material/i.test(main.textContent || '')) return;
    var d = D.createElement('div'); d.id = 'lf-resume'; d.className = 'card'; d.style.cssText = 'margin-bottom:12px;display:flex;gap:10px;align-items:center';
    d.innerHTML = '<div style="flex:1"><b style="font-size:.85rem">Resume your learning session</b><div class="lf-sub">' + E(saved.course) + ' · ' + E(saved.view) + '</div></div><button class="btn" onclick="LF.open(\'' + E(saved.course) + '\')">Resume</button>';
    main.insertBefore(d, main.firstChild);
  }, 1500);
  W.__asLearnFlowTest = { segment: segment, sentences: sentences, extractConcepts: extractConcepts, buildMCQ: buildMCQ, buildRecall: buildRecall, tierOf: tierOf, scoreQuiz: scoreQuiz, buildReport: buildReport, matOf: matOf, ck: ck, who: who };
  LF.back = function (to) { if (to === 'exit') return close(); LF.view = to || 'overview'; LF.LF.render(); };
  LF.open = open; LF.close = close; LF.flush = flush;
  LF.render = render; LF.persist = persist; LF.startQuiz = startQuiz; LF.startRecall = startRecall;
  LF.submitQuiz = submitQuiz; LF.saveAns = saveAns; LF.submitRecall = submitRecall; LF.finishRecall = finishRecall;
  LF.scheduleRevision = scheduleRevision; LF.startRevision = startRevision; LF.exportJSON = exportJSON;
  LF.api = { segment: segment, sentences: sentences, extractConcepts: extractConcepts, buildMCQ: buildMCQ, buildRecall: buildRecall, tierOf: tierOf, scoreQuiz: scoreQuiz, buildReport: buildReport };
  LF.gotoNotes = function () { close(); try { if (W.sxOpen) W.sxOpen(ck(LF.course)); if (W.sxTab) W.sxTab('materials'); } catch (e) {} };
  /* v3 shim: lexical globals, hub-normalised material keys, navigation, inline notices */
  W.sb = W.sb || (typeof sb !== 'undefined' ? sb : null);
  var CK = function (c) { return String(c || '').replace(/\s+/g, '').toUpperCase(); };
  var WHO = function () { try { var u = (typeof uid === 'string' && uid) ? uid : ''; if (!u && typeof U !== 'undefined' && U && U.id) u = U.id; return u || 'me'; } catch (e) { return 'me'; } };
  var MAT = function (course) { var m = LS.get('as_mat_' + WHO(), {}) || {}, key = null; Object.keys(m).forEach(function (k) { if (!key && (k === course || CK(k) === CK(course))) key = k; }); return key ? m[key] : null; };
  var uid = WHO; var matOf = MAT; var ck = CK;
  var CLOSE0 = close; close = function () { CLOSE0(); try { if (typeof W.go === 'function') W.go('study'); } catch (e) {} };
  var BACK0 = LF.back; LF.back = function (to) { try { BACK0(to); } catch (e) { LF.view = 'overview'; LF.render(); } };
  var SQ0 = startQuiz, SR0 = startRecall;
  startQuiz = function (short, sectionOnly) { var scope = sectionOnly ? [LF.secs[LF.section]] : LF.secs, pool = []; (scope || []).forEach(function (x) { ((x && x.concepts) || []).forEach(function (c) { pool.push(c); }); }); if (pool.length < 4) { LF.notice = 'Not enough clear statements for an examination yet. Add fuller notes in Materials, or choose Active Recall.'; LF.view = 'overview'; LF.render(); return; } LF.notice = null; SQ0(short, sectionOnly); };
  startRecall = function () { var sec = LF.secs[LF.section]; if (!sec || !sec.concepts.length) { LF.notice = 'This section has no clear concepts to recall yet. Read it first or add fuller notes in Materials.'; LF.view = 'overview'; LF.render(); return; } LF.notice = null; SR0(); };
  var OV0 = overview; overview = function () { OV0(); if (!LF.notice) return; var sc = D.getElementById('lf-scroll'); if (!sc) return; var d = D.createElement('div'); d.className = 'lf-card'; d.style.borderColor = '#f59e0b'; d.innerHTML = '<p style="font-size:.82rem;color:#fbbf24">' + E(LF.notice) + '</p><div class="lf-row" style="margin-top:8px"><button class="btn2" onclick="LF.notice=null;LF.gotoNotes()">Open Materials</button><button class="btn2" onclick="LF.notice=null;LF.render()">Dismiss</button></div>'; sc.insertBefore(d, sc.children[1] || null); };
  LF.gotoNotes = function () { close(); try { if (W.sxOpen) W.sxOpen(CK(LF.course)); if (W.sxTab) W.sxTab('materials'); } catch (e) {} };
  LF.startQuiz = startQuiz; LF.startRecall = startRecall;
  LF.api = LF.api || {}; LF.api.ck = CK; LF.api.matOf = MAT; LF.api.who = WHO;
  W.LF = LF;
  flush();
})();
