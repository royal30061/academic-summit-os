/* Academic Summit - ai.js v1
   The app's one door to the study AI. It calls the Supabase Edge Function "study-ai" (see DEPLOY-AI.md); API keys never touch the app.
   window.AI.ask(prompt, taskType) always resolves (never throws):  { ok:true, text, provider }  or  { ok:false, reason, message }.
   reason: offline | consent | busy | too_long | not_installed | error. Callers must handle ok:false by falling back to the built-in offline engine.
   PRIVACY: the text you send leaves the phone for a third-party AI service. Nothing is sent until the student has agreed once (AI.setConsent(true));
   the screen that asks must say plainly that their notes are sent to an AI provider. Nothing here stores prompts or answers.
   Also adds a "Test AI engine" button to the owner's Technical tools card. */
(function () {
'use strict';
var W = window;
if (W.AI) return;
var FN = 'study-ai', TIMEOUT = 35000, CONSENT = 'as_ai_consent_v1';
function client() { try { if (typeof sb !== 'undefined' && sb && sb.functions) return sb; } catch (e) {} return null; }
function consent() { try { return localStorage.getItem(CONSENT) === '1'; } catch (e) { return false; } }
function setConsent(v) { try { localStorage.setItem(CONSENT, v ? '1' : '0'); } catch (e) {} }
function bodyOf(err) {                      // supabase-js hides the server's JSON body inside error.context (a Response)
  if (!err || !err.context || typeof err.context.json !== 'function') return Promise.resolve({});
  return err.context.json().catch(function () { return {}; });
}
function ask(prompt, taskType, opts) {
  opts = opts || {};
  prompt = String(prompt || '').trim();
  if (!prompt) return Promise.resolve({ ok: false, reason: 'error', message: 'Nothing to send.' });
  if (!opts.skipConsent && !consent()) return Promise.resolve({ ok: false, reason: 'consent', message: 'Please agree to AI help first.' });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve({ ok: false, reason: 'offline', message: 'You are offline. Your notes still work without AI.' });
  var c = client(); if (!c) return Promise.resolve({ ok: false, reason: 'error', message: 'AI help is not available right now.' });
  var call = c.functions.invoke(FN, { body: { prompt: prompt, task_type: taskType || 'quiz' } });
  var timer = new Promise(function (res) { setTimeout(function () { res({ error: { name: 'Timeout' } }); }, TIMEOUT); });
  return Promise.race([call, timer]).then(function (r) {
    if (r && !r.error && r.data && r.data.output) return { ok: true, text: String(r.data.output), provider: r.data.provider_used };
    var err = r && r.error;
    if (!err) return { ok: false, reason: 'error', message: 'The AI gave no answer.' };
    if (err.name === 'Timeout') return { ok: false, reason: 'busy', message: 'The AI took too long. Try again in a moment.' };
    return bodyOf(err).then(function (b) {
      var st = err.context && err.context.status;
      if (st === 404) return { ok: false, reason: 'not_installed', message: 'AI help is not switched on yet.' };
      if (st === 413) return { ok: false, reason: 'too_long', message: b.error || 'That is too long for one request.' };
      if (st === 429) return { ok: false, reason: 'busy', message: b.student_message || 'The free study engine is busy. Try again in a minute.', details: b.details || {} };
      return { ok: false, reason: 'error', message: 'AI help is not available right now.' };
    });
  }, function () { return { ok: false, reason: 'error', message: 'AI help is not available right now.' }; });
}
function state() { try { var v = localStorage.getItem(CONSENT); return v === '1' ? 'yes' : v === '0' ? 'no' : null; } catch (e) { return null; } }   // null = never asked
W.AI = { ask: ask, consent: consent, setConsent: setConsent, state: state };

/* owner diagnostic: which providers have a key, and does one actually answer? Sends one tiny harmless prompt. */
W.aiSelfTest = function () {
  var out = document.getElementById('ai-test-out'); if (!out) return;
  var c = client(); if (!c) { out.textContent = 'Not logged in.'; return; }
  out.textContent = 'Checking each provider...';
  Promise.resolve(c.functions.invoke(FN, { body: { probe: true } })).then(function (h) {
    if (h.error) { var st = h.error.context && h.error.context.status; out.textContent = st === 404 ? 'The study-ai function is not deployed yet.' : 'Could not reach it (' + (st || 'network') + ').'; return; }
    var p = (h.data && h.data.probe) || null;
    if (!p) { out.textContent = 'The deployed function is an older version. Paste the latest index.ts into Supabase and deploy again.'; return; }
    var names = Object.keys(p);
    if (!names.length) { out.textContent = 'Deployed, but no API key is set yet. Add secrets in Supabase.'; return; }
    var why = { http_400: 'rejected the request (check the key and model)', http_401: 'key not accepted', http_403: 'key blocked or API not enabled', http_404: 'model not found',
      http_402: 'needs billing or the free plan switched on at that provider', http_429: 'out of free quota for now', unreachable: 'could not be reached' };
    out.innerHTML = names.map(function (n) {
      var e = p[n], ok = e.status === 'ok';
      return (ok ? 'OK: ' : 'PROBLEM: ') + n + ': ' + (ok ? 'working' + (e.model && e.model !== 'default' ? ' with ' + e.model : '') : (why[e.status] || e.status)) +
        (e.available && e.available.length ? '. This key can use: ' + e.available.join(', ') : '') + ' (key ' + e.key_chars + ' characters' + (e.cleaned ? ', quotes or spaces removed' : '') + ')';
    }).join('<br>');
  }, function () { out.textContent = 'Could not reach it.'; });
};
function addButton() {
  var box = document.getElementById('as-instdiag-box'); if (!box || document.getElementById('ai-test-btn')) return;
  var b = document.createElement('button'); b.id = 'ai-test-btn'; b.className = 'btn2 w-full'; b.textContent = 'Test AI engine'; b.onclick = W.aiSelfTest;
  var o = document.createElement('div'); o.id = 'ai-test-out'; o.className = 'text-[11px]'; o.style.color = 'var(--mut)';
  box.appendChild(b); box.appendChild(o);
}
setInterval(function () { try { if (view === 'admin') addButton(); } catch (e) {} }, 1500);
W.__asAITest = { ask: ask };
})();
