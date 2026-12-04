/* devicefix: every attendance rpc carries a persisted >=16 char device fingerprint. */
const L = require('./lib');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v);
  const calls = [];
  const ctx = L.world();
  ctx.navigator = { userAgent: 'test', language: 'en' };
  ctx.screen = { width: 360, height: 800 };
  ctx.crypto = { getRandomValues: function (a) { for (var i = 0; i < a.length; i++) a[i] = i; return a; } };
  ctx.sb = { rpc: function (n, p) { calls.push([n, p]); return Promise.resolve({ data: true, error: null }); } };
  ctx.load('devicefix.js');
  T('fingerprint persisted and long enough', String(ctx.localStorage.getItem('as_dev_fp')).length >= 16);
  await ctx.sb.rpc('ble_mark', { p_session: 's1' });
  await ctx.sb.rpc('mark_attendance', { p_code: '12345', p_device: 'short' });
  await ctx.sb.rpc('admin_team', {});
  T('ble_mark gains a device', calls[0][1].p_device && calls[0][1].p_device.length >= 16);
  T('short device replaced', calls[1][1].p_device.length >= 16);
  T('other rpcs untouched', calls[2][1].p_device === undefined);
  const again = ctx.localStorage.getItem('as_dev_fp');
  T('stable across calls', calls[0][1].p_device === again && calls[1][1].p_device === again);
};
