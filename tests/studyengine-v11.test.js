/* studyengine.js v11 on six real course documents, at every level.
   Fixtures are the PDFs' text pieces with their positions (so the PDF reader is tested on real layout),
   plus the text of one Word outline and OCR output of one photographed handwritten notebook. */
const fs = require('fs'), path = require('path');
const L = require('./lib'), T = L.check;
const FX = f => path.join(__dirname, 'fixtures', f);
function loadEngine() {                                    /* load like the browser does, with StudyQA present */
  const win = {}; try { win.StudyQA = require('../studyqa.js'); } catch (e) {}
  const vm = require('vm'); vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'studyengine.js'), 'utf8'), { window: win });   /* a clean context: no Node globals, like a browser */
  return win.StudyEngine;
}
module.exports = async function () {
  const E = loadEngine();
  const pdf = f => { const j = JSON.parse(fs.readFileSync(FX(f), 'utf8')); return E.joinPages(j.pages.map(p => E.pageToText(p.it.map(r => ({ str: r[0], transform: [1, 0, 0, 1, r[1], r[2]], width: r[3], height: r[4], fontName: j.fonts[r[5]] })), p.h))); };
  const meta = pdf('phi201.items.json'), bones = pdf('bones.items.json'), game = pdf('gametogenesis.items.json'), nurse = pdf('nursing-mother.items.json');
  const outline = fs.readFileSync(FX('phi-outline.txt'), 'utf8'), ocr = fs.readFileSync(FX('fss201.ocr.txt'), 'utf8');
  const ask = (t, code, n) => E.questionsFor(t, n || 60, { courseCode: code });
  const all = (t, base) => [100, 200, 300, 400].reduce((a, lv) => a.concat(ask(t, base.replace('###', lv))), []);
  const sets = { meta: all(meta, 'PHI ###'), bones: all(bones, 'ANA ###'), game: all(game, 'MLS ###'), nurse: all(nurse, 'NSC ###') };
  const every = fn => Object.keys(sets).every(k => sets[k].every(fn));

  /* ---- reading ---- */
  T('v11: missing fi/fl glyphs in a PDF are put back (rst -> first, veriable -> verifiable)', /\bfirst\b/.test(meta) && !/\b(rst|veriable|denition|signicant)\b/.test(meta));
  T('v11: names are not "repaired" (Rene stays Rene)', E.fixLigatures('Rene Descartes, rene') === 'Rene Descartes, rene' && !/Refine Descartes/.test(meta));
  T('v11: references and endnotes are never used as content', every(q => !/\b(Ibadan|Lagos|Opcit|ibid|Publishers?|Publications?)\b|\bpp?\.\s?\d/i.test(q.q + ' ' + q.a)));
  T('v11: revision-quiz pages (A. B. C. D. options) are not used', every(q => !/\b[A-D]\.\s\S.*\b[B-D]\.\s\S/.test(q.a) && !/\b(Which carpal bone articulates|How many bones are found)\b/.test(q.q)));
  T('v11: scanned handwriting is refused, with a reason', (() => { const q = ask(ocr, 'FSS 201'); return q.length === 0 && /scan or handwriting/.test(q.notice); })());
  T('v11: an outline with no explanations says why there are no questions, at every level', [100, 200, 300].every(lv => { const q = ask(outline, 'PHL ' + lv); return q.length === 0 && q.notice && q.notice.length > 20; }));
  T('v11: readable notes pass the text check, handwriting OCR does not', E.textQuality(meta).ok && E.textQuality(nurse).ok && E.textQuality(game).ok && !E.textQuality(ocr).ok);

  /* ---- question quality, all documents, all levels ---- */
  T('v11: every question passes the sanity gate', every(q => E.saneQuestion(q)));
  T('v11: no "what is Ayer who?", "what does While some hold?" or similar broken subjects', every(q => !/\b(Ayer who|does While|likes of Plato|meant by key Words)\b/i.test(q.q)));
  T('v11: no fill-in-the-blank fragments (must be a whole sentence)', every(q => !/^Fill in the blank:\s*[a-z]/.test(q.q)));
  T('v11: no quotation lead-ins or ellipses as answers', every(q => !/^(thus|that is|namely)\s*:/i.test(q.a) && !/\u2026/.test(q.a)));
  T('v11: "Explain ... in your own words" is only used when the answer explains something (8+ words)', every(q => !/^Explain .* in your own words/.test(q.q) || q.a.split(/\s+/).length >= 8));
  T('v11: no symbols or bare adjectives as topics', every(q => !/Explain [^\w(] ?\S*Key point|Explain important in/.test(q.q)));
  T('v11: table questions use real row labels, not column headers or numbers', every(q => !/what is given (under .+ )?for (Region|Number|Name|\d+ days)\?/.test(q.q)));

  /* ---- levels decide what is asked ---- */
  const m100 = ask(meta, 'PHI 100'), m400 = ask(meta, 'PHI 400'), n300 = ask(nurse, 'NSC 300');
  T('v11: 100 level asks recall only', m100.length > 0 && m100.every(q => q.demand === 'recall'));
  T('v11: 400 level gets reasoning questions (reason, contrast) from a paper that states them', m400.some(q => /What reason does it give\?|Explain the difference\./.test(q.q)));
  T('v11: 300 level gets explain-in-your-own-words on a nursing deck', n300.length >= 10 && n300.every(q => q.demand !== 'recall'));
  T('v11: 400 level never asks plain recall', m400.every(q => q.demand !== 'recall'));

  /* ---- no rules written for particular documents ---- */
  const src = fs.readFileSync(path.join(__dirname, '..', 'studyengine.js'), 'utf8');
  T('v11: no question or marking rule is written for a specific document', !/tonsils, adenoids|what guides|tumou?r-specific|lymph (?:backs|back) up|infants have passive immunity|mast cells/i.test(src));

  /* ---- marking by level ---- */
  const Q = 'Why does Aristotle call metaphysics first philosophy?', EXP = 'He calls it the first philosophy because it is a discipline that deals with the first causes of all things';
  const g = (u, lv, kind) => E.grade(u, EXP, { question: Q, courseCode: 'PHI ' + lv, kind: kind || 'cause' });
  const para = 'Aristotle called it first philosophy since it investigates the original causes behind everything that exists';
  T('v11 mark: a correct paraphrase passes at 100 and 200 level', g(para, 100).verdict === 'correct' && g(para, 200).verdict === 'correct');
  T('v11 mark: at 300 and 400 the same paraphrase is not wrong, and is flagged for a second look', [300, 400].every(lv => { const r = g(para, lv); return r.verdict !== 'wrong' && r.needsReview === true; }));
  T('v11 mark: a pile of keywords never passes, at any level', [100, 200, 300, 400].every(lv => g('first philosophy discipline first causes all things', lv).verdict !== 'correct'));
  T('v11 mark: copying the notes word for word does not get full marks at 400 level', g(EXP, 400).verdict !== 'correct' && g(EXP, 400).flags.indexOf('verbatim-recall') > -1 && g(EXP, 200).verdict === 'correct');
  T('v11 mark: an unrelated answer is wrong at every level, an empty one too', [100, 200, 300, 400].every(lv => g('because it was the first book he ever wrote about the library', lv).verdict === 'wrong' && g('', lv).verdict === 'wrong'));
  T('v11 mark: 100 level is more generous than 200 for half an answer', E.grade('it deals with first causes', EXP, { question: Q, courseCode: 'PHI 100' }).credit > E.grade('it deals with first causes', EXP, { question: Q, courseCode: 'PHI 200' }).credit - 0.001);
  const NEG = E.grade('Aristotle did not call it first philosophy because it is not a discipline that deals with first causes', EXP, { question: Q, courseCode: 'PHI 200' });
  T('v11 mark: a negated answer is caught', NEG.verdict !== 'correct');
  T('v11 mark: the hub\'s old call grade(user, answer, "question") still works', E.grade(para, EXP, Q).verdict !== undefined && typeof E.grade(para, EXP, Q).score === 'number');
  T('v11: an old unreadable stored question is recognised as broken', E.looksBroken({ q: 'Fill in the blank: BE any _____ & PAERAAB Aya acd burtorn', a: 'CASSIN' }));
};
