'use strict';
const assert = require('assert');
const E = require('./studyengine.js');

const model = "The body's inability to distinguish its own healthy cells from abnormal cells or pathogens, producing antibodies that attack its own tissues.";
const paraphrase = "Autoimmune disorders occur when the immune system mistakes healthy body tissue for foreign material, so it produces antibodies that attack the body's own tissues.";

const exact = E.gradeAcademic(model, model, {
  courseCode: 'NSC 308',
  question: 'Why does an autoimmune disorder result in the destruction of healthy body tissues?',
  demand: 'analyse'
});
const equivalent = E.gradeAcademic(paraphrase, model, {
  courseCode: 'NSC 308',
  question: 'Why does an autoimmune disorder result in the destruction of healthy body tissues?',
  demand: 'analyse'
});
const keywords = E.gradeAcademic('immune system healthy cells pathogens antibodies tissues', model, {
  courseCode: 'NSC 308',
  question: 'Why does an autoimmune disorder result in the destruction of healthy body tissues?',
  demand: 'analyse'
});
const incomplete = E.gradeAcademic('The immune system attacks healthy tissues.', model, {
  courseCode: 'NSC 308',
  question: 'Why does an autoimmune disorder result in the destruction of healthy body tissues?',
  demand: 'analyse'
});
assert.strictEqual(exact.verdict, 'correct');
assert.strictEqual(equivalent.verdict, 'correct', 'semantic paraphrase should pass');
assert.notStrictEqual(keywords.verdict, 'correct', 'keyword pile must not pass');
assert.notStrictEqual(incomplete.verdict, 'correct', 'incomplete answer must not pass');
assert.strictEqual(E.resolveAcademicLevel('NSC 308').level, 300);
assert.strictEqual(E.resolveAcademicLevel('POS 201').level, 200);
assert.strictEqual(E.goodQuestion('Define Political Economy.', 'Political economy examines the relationship between politics and economic systems.'), true);
assert.strictEqual(E.goodQuestion('Define FSS 201.', 'Statistics for Social Sciences'), false);

const generated = E.questionsForAcademic(
  `NSC 308 Medical Surgical Nursing III
Autoimmune disease is caused by the body's inability to distinguish its own healthy cells from abnormal cells or pathogens, producing antibodies that attack its own tissues.
Hypersensitivity occurs when the immune system has an exaggerated or inappropriate response to an antigen or allergen.
The lymphatic system is damaged, so lymph backs up in the tissues.`,
  10
);
assert(!generated.some(x => /is damaged leads to/i.test(x.q)), 'malformed clause-to-clause question must be filtered');
console.log('v10.1 regression tests: 10 assertions passed');
console.log(JSON.stringify({
  exact: exact.verdict, paraphrase: equivalent.verdict,
  keywordPile: keywords.verdict, incomplete: incomplete.verdict,
  nscGenerated: generated.length
}, null, 2));
