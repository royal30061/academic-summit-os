/* learnflow: segmentation, coverage, MCQ keys, recall tiers, scoring, revision. */
const L = require('./lib');
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'learnflow.js'), 'utf8');
const vm = require('vm');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v);
  const ctx = { window: {}, document: { addEventListener() {}, createElement: () => ({ style: {} }), head: { appendChild() {} }, body: { appendChild() {} }, getElementById: () => null }, localStorage: { getItem: () => null, setItem() {} }, navigator: { onLine: false }, setInterval: () => 1, alert() {}, console };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(src.replace("if (window.__asLearnFlow) return; window.__asLearnFlow = '1';", ''), ctx);
  const text = 'Political analysis is the systematic study of political actors, institutions and processes. Individual level analysis focuses on the beliefs and perceptions of leaders, whereas group level analysis focuses on organized collections of people. The state level examines domestic institutions. Regional analysis compares neighbouring states. International system analysis studies the distribution of power among states. For example, the balance of power illustrates system-level constraints.';
  const secs = ctx.segment(text);
  T('segmentation yields 1-3 sections', secs.length >= 1 && secs.length <= 3);
  T('concepts spread beyond the first heading', secs.some(s => s.concepts.some(c => /group level|Regional|International/i.test(c.term))));
  T('pronoun subjects never become concepts', secs.every(s => s.concepts.every(c => !/^(this|it|these|they)\b/i.test(c.term))));
  const qs = ctx.buildMCQ(secs, 20, null);
  T('MCQs have four options and one key', qs.every(q => q.options.length === 4 && q.key >= 0 && q.key < 4));
  T('MCQ stems are unique', new Set(qs.map(q => q.stem)).size === qs.length);
  T('short material yields a shorter honest exam', ctx.buildMCQ([{ idx: 0, title: 't', concepts: secs[0].concepts.slice(0, 2) }], 20, null).length < 20);
  const rc = ctx.buildRecall(secs[0], 10);
  T('recall covers concepts in material order', rc.questions.length >= 2 && rc.questions[0].term === secs[0].concepts[0].term);
  const good = ctx.tierOf('Political analysis is the systematic study of political actors, institutions and processes, examining causes rather than merely describing events.', 'Political analysis is the systematic study of political actors, institutions and processes.', 'Define political analysis', 'POS 203');
  T('paraphrase with meaning is not marked wrong', good.tier === 'understood' || good.tier === 'incomplete');
  const bad = ctx.tierOf('Banana football television.', 'Political analysis is the systematic study of political actors.', 'Define political analysis', 'POS 203');
  T('irrelevant response classified irrelevant', bad.tier === 'irrelevant');
  const sess = { questions: [{ key: 1 }, { key: 0 }, { key: 2 }], answers: [1, 0, null] };
  const r = ctx.scoreQuiz(sess);
  T('scoring counts correct/incorrect/unanswered', r.correct === 2 && r.incorrect === 0 && r.unanswered === 1 && r.pct === 67);
  T('overlay guards against double load', /__asLearnFlow/.test(src));
};
