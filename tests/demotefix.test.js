/* demotefix: Demote uses the admin_demote_lecturer RPC, never a direct profiles write. */
const L = require('./lib');
module.exports = async function () {
  const T = (l, v) => L.check(l, !!v);
  const mk = (res) => {
    const c = L.world();
    c.rpcCalls = []; c.tableWrites = 0; c.reloads = 0;
    c.sb = { rpc: (n, a) => { c.rpcCalls.push([n, a]); return Promise.resolve(res); },
             from: () => { c.tableWrites++; return { update: () => ({ eq: () => Promise.resolve({ error: null }) }) }; } };
    c.adminLoadLecturers = () => { c.reloads++; };
    c.load('demotefix.js');
    return c;
  };
  let c = mk({ data: { ok: true }, error: null });
  await c.adminDemote('test@example.com');
  T('demote calls the server function with the email', c.rpcCalls.length === 1 && c.rpcCalls[0][0] === 'admin_demote_lecturer' && c.rpcCalls[0][1].p_email === 'test@example.com');
  T('demote never writes profiles directly', c.tableWrites === 0);
  T('success reloads the lecturer list', c.reloads === 1);
  c = mk({ data: null, error: { message: 'Admins only' } });
  await c.adminDemote('x@y.z');
  T('server refusal is shown and nothing is reloaded', c.toasts.some(m => /Admins only/.test(m)) && c.reloads === 0);
  c = mk({ data: { ok: true }, error: null }); c.confirm = () => false;
  await c.adminDemote('x@y.z');
  T('cancel does nothing', c.rpcCalls.length === 0);
};
