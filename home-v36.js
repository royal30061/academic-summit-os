/* Academic Summit - home-v36.js v2: only the one-box "Enter the 5-digit code" sheet (h36Mark), used by the live-class card.
   v1 also put a big Mark attendance button and a My attendance card on Home. That is removed: Home is the original Home again, and
   marking lives in the Attendance tab and in the live-class card that pops up when a lecturer starts a class.
   Undo = drop the script tag. */
(function () {
'use strict';
var W = window;
if (W.__asHome36) return; W.__asHome36 = '2';
function toast(m, t) { try { showToast(m, t); } catch (e) {} }
W.h36Mark = function () {
  var old = document.getElementById('as-h36-sheet'); if (old && old.parentNode) old.parentNode.removeChild(old);
  var o = document.createElement('div'); o.id = 'as-h36-sheet';
  o.style.cssText = 'position:fixed;inset:0;z-index:110;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center';
  o.innerHTML = '<div class="card p-5 space-y-3" style="width:100%;max-width:520px;border-radius:24px 24px 0 0;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 20px)">' +
    '<div class="font-extrabold text-lg">Enter the 5-digit code</div>' +
    '<input id="h36-code" class="inp font-mono" inputmode="numeric" maxlength="5" autocomplete="one-time-code" placeholder="_ _ _ _ _" style="font-size:34px;text-align:center;letter-spacing:10px;font-weight:900">' +
    '<button type="button" id="h36-go" class="btn w-full" style="padding:16px;font-size:18px">Mark</button>' +
    '<div class="text-xs" style="color:var(--mut)">No network in the hall? Type the code anyway. It is saved on your phone and sent as soon as you are online.</div>' +
    '<div class="flex gap-2"><button type="button" class="btn2" style="flex:1" id="h36-alt">QR or Nearby</button><button type="button" class="btn2" style="flex:1" id="h36-x">Close</button></div></div>';
  document.body.appendChild(o);
  function close() { if (o.parentNode) o.parentNode.removeChild(o); }
  var inp = o.querySelector('#h36-code'), btn = o.querySelector('#h36-go');
  inp.value = ''; setTimeout(function () { try { inp.focus(); } catch (e) {} }, 150);
  inp.addEventListener('input', function () { inp.value = inp.value.replace(/\D/g, '').slice(0, 5); });
  function submit() {
    var pin = inp.value.trim();
    if (!/^\d{5}$/.test(pin)) return toast('Enter the 5-digit code', 'error');
    btn.disabled = true; btn.textContent = 'Marking...';
    Promise.resolve(markAttendance(pin, '', 'home')).then(function (ok) {
      var queued = false; try { queued = !!(W.__asOffline && W.__asOffline.pending().some(function (q) { return q.args && q.args.p_code === pin; })); } catch (e) {}
      if (ok || queued) close();
      else { btn.disabled = false; btn.textContent = 'Mark'; try { inp.select(); } catch (e) {} }
    }, function () { btn.disabled = false; btn.textContent = 'Mark'; });
  }
  btn.onclick = submit;
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  o.querySelector('#h36-x').onclick = close;
  o.querySelector('#h36-alt').onclick = function () { close(); W.go('att'); };
  o.addEventListener('click', function (e) { if (e.target === o) close(); });
};
})();
