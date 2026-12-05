/* PDF ingestion: studyhub3 now uses StudyEngine's page reconstruction (before: items joined with spaces), reports page quality,
   never silently truncates, and does not append the same PDF twice. Uses the real PDF text fixtures. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const L = require('./lib'), T = L.check;
const FX = f => path.join(__dirname, 'fixtures', f), ROOT = path.join(__dirname, '..');
module.exports = async function () {
  const win = {}; try { win.StudyQA = require('../studyqa.js'); } catch (e) {}
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'studyengine.js'), 'utf8'), { window: win });
  const SE = win.StudyEngine;
  const fixture = f => JSON.parse(fs.readFileSync(FX(f), 'utf8'));
  const fakeDoc = (j, blankFrom) => ({ numPages: j.pages.length, getPage: async n => {
    const p = j.pages[n - 1], blank = blankFrom && n >= blankFrom;
    return { getViewport: () => ({ height: p.h }),
      getTextContent: async () => ({ items: blank ? [] : p.it.map(r => ({ str: r[0], transform: [1, 0, 0, 1, r[1], r[2]], width: r[3], height: r[4], fontName: j.fonts[r[5]] })) }) };
  } });
  const store = {}, toasts = [];
  function boot(withEngine, doc) {
    const ctx = { U: {}, uid: 'u1', localStorage: { getItem: k => store[k] || null, setItem(k, v) { if (ctx.full) throw new Error('QuotaExceededError'); store[k] = v; } },
      document: { createElement: () => ({ style: {}, appendChild() {} }), head: { appendChild() {} }, getElementById: () => null, body: { appendChild() {} } },
      setTimeout: () => 1, clearTimeout() {}, console, Date, Math, Number, String, Array, Object, RegExp, Promise, JSON, isFinite, Uint8Array,
      showToast: m => toasts.push(m) };
    ctx.window = ctx; ctx.W = ctx; ctx.StudyCore = {}; ctx.h2courses = () => []; ctx.save = () => {};
    if (withEngine) ctx.StudyEngine = SE;
    ctx.pdfjsLib = { getDocument: () => ({ promise: Promise.resolve(doc) }), GlobalWorkerOptions: {} };
    vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(ROOT, 'studyhub3.js'), 'utf8'), ctx);
    return ctx;
  }
  const blob = { arrayBuffer: async () => new ArrayBuffer(8) };
  const j = fixture('phi201.items.json');

  /* 1. structure survives: the new reader keeps line/paragraph breaks, the old flat join cannot */
  const smart = await boot(true, fakeDoc(j)).__as3Test.extractPdf(blob);
  const flat = await boot(false, fakeDoc(j)).__as3Test.extractPdf(blob);
  T('with the study engine the text keeps line breaks', (smart.text.match(/\n/g) || []).length > 20);
  T('without it the fallback still works but is flat', (flat.text.match(/\n/g) || []).length < (smart.text.match(/\n/g) || []).length);
  T('reader reports it used layout analysis', smart.structured === true && flat.structured === false);
  T('page count and word count are reported', smart.pages === j.pages.length && smart.words > 200);
  T('a normal text PDF is not flagged as scanned', smart.scanned === false);

  /* 2. scanned / partly empty documents are detected, not silently accepted */
  const scanned = await boot(true, fakeDoc(j, 1)).__as3Test.extractPdf(blob);
  T('an all-image PDF is detected as scanned', scanned.scanned === true && scanned.words === 0);
  const half = await boot(true, fakeDoc(j, Math.ceil(j.pages.length / 2) + 1)).__as3Test.extractPdf(blob);
  T('pages with no text are listed', half.thinPages.length > 0 && half.thinPages[0] === Math.ceil(j.pages.length / 2) + 1);

  /* 3. saving: whole text, no silent cut, no double append, full-phone is reported */
  const h = boot(true, fakeDoc(j)).__as3Test, key = h.materialStoreKey();
  const r1 = h.saveExtractedText('POS 213', smart.text);
  T('first save succeeds and keeps every word', r1.ok && !r1.truncated && JSON.parse(store[key])['POS 213'].words === smart.words);
  const r2 = h.saveExtractedText('POS 213', smart.text);
  T('the same PDF added again is not appended twice', r2.ok && r2.duplicate === true && JSON.parse(store[key])['POS 213'].words === smart.words);
  const big = ('Word ' + 'alpha beta gamma delta epsilon. ').repeat(14000);
  const r3 = h.saveExtractedText('POS 215', big);
  T('over-limit text is cut but the loss is reported with a word count', r3.ok && r3.truncated && r3.lostWords > 0);
  const hf = boot(true, fakeDoc(j)); hf.full = true;
  const r4 = hf.__as3Test.saveExtractedText('POS 301', 'Some real course notes. '.repeat(40));
  T('a full phone is reported, not swallowed', r4.ok === false && r4.error === 'storage');
};
