/* Academic Summit - devicefix.js v1: stable device fingerprint for the attendance device-lock.
   The server device lock (sql/09) refuses a mark when p_device is missing or under 16 chars
   ("Device check failed. Refresh the app and try again."). After storage resets some mark paths
   (code, QR, Nearby/BLE) reached the server without it. This overlay guarantees a persisted
   fingerprint on every attendance rpc; the security rule itself is unchanged.
   Load LAST. Undo = remove the <script> tag. */
(function () {
  'use strict';
  if (window.__asDeviceFix) return; window.__asDeviceFix = '1';
  var W = window;
  function hex(n) {
    var a = new Uint8Array(n);
    if (W.crypto && W.crypto.getRandomValues) W.crypto.getRandomValues(a);
    else for (var i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function fp() {
    var k = 'as_dev_fp', v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (v && v.length >= 16) return v;
    var seed = '';
    try { seed = [navigator.userAgent, navigator.language, screen.width + 'x' + screen.height, new Date().getTimezoneOffset(), (W.Capacitor && W.Capacitor.getPlatform ? W.Capacitor.getPlatform() : 'web')].join('|'); } catch (e) {}
    var h = 0; for (var i = 0; i < seed.length; i++) { h = (h * 31 + seed.charCodeAt(i)) >>> 0; }
    v = 'dev-' + h.toString(16) + '-' + hex(12);
    try { localStorage.setItem(k, v); } catch (e) {}
    return v;
  }
  var FP = fp();
  W.ASDeviceFP = FP;
  var c = (typeof sb !== 'undefined') ? sb : null;
  if (c && typeof c.rpc === 'function') {
    var orig = c.rpc.bind(c);
    c.rpc = function (name, params, opts) {
      if ((name === 'mark_attendance' || name === 'ble_mark' || name === 'qa_mark') && params && typeof params === 'object') {
        var d = params.p_device;
        if (d == null || String(d).length < 16) params = Object.assign({}, params, { p_device: FP });
      }
      return orig(name, params, opts);
    };
  }
})();
