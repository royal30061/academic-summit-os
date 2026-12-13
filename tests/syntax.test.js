/* Every script the app loads must parse. A single stray character in one file (for example native-boot.js) breaks that whole file on every phone. */
const L = require('./lib'), fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v), root = L.root;
  const files = fs.readdirSync(root).filter(f => /\.js$/.test(f) && !/\.test\.js$/.test(f) && !/\.min\.js$/.test(f));
  let bad = [];
  files.forEach(f => { try { new vm.Script(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f }); } catch (e) { bad.push(f + ': ' + e.message); } });
  T('all ' + files.length + ' scripts in the app folder parse' + (bad.length ? ' - BROKEN: ' + bad.join(' | ') : ''), bad.length === 0);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), blocks = html.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/g) || [];
  let badInline = [];
  blocks.forEach((b, i) => { const m = b.match(/^<script([^>]*)>([\s\S]*?)<\/script>$/); if (!m || /type\s*=\s*["']?(application\/json|text\/template|importmap)/i.test(m[1]) || !m[2].trim()) return; try { new vm.Script(m[2], { filename: 'index.html#' + i }); } catch (e) { badInline.push('#' + i + ': ' + e.message); } });
  T('all inline scripts in index.html parse' + (badInline.length ? ' - BROKEN: ' + badInline.join(' | ') : ''), badInline.length === 0);
  const tags = [...html.matchAll(/<script src="([^"?:]+\.js)(?:\?[^"]*)?"/g)].map(m => m[1]).filter(f => !fs.existsSync(path.join(root, f)));
  T('every script tag in index.html points at a file that exists' + (tags.length ? ' - MISSING: ' + tags.join(', ') : ''), tags.length === 0);
};
