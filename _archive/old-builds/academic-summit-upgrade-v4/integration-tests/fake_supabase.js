(function(){
  var DB = window.__FAKE_DB = window.__FAKE_DB || { calls: [], rpc: {}, tables: { profiles: [{ id: 'lec-1', role: 'lecturer', name: 'Dr Test', uni: 'Test Uni' }] } };
  function chain(table){
    var st = { single: false };
    var p = new Proxy({}, { get: function(_, k){
      if (k === 'then') return function(res, rej){ var rows = (DB.tables[table] || []).slice(); var d = st.single ? (rows[0] || null) : rows; return Promise.resolve({ data: d, error: null }).then(res, rej); };
      if (k === 'single' || k === 'maybeSingle') return function(){ st.single = true; return p; };
      return function(){ return p; };
    }});
    return p;
  }
  var client = {
    auth: {
      getSession: function(){ return Promise.resolve({ data: { session: { user: { id: 'lec-1', email: 'lec@test.edu', user_metadata: { name: 'Dr Test' } } } }, error: null }); },
      getUser: function(){ return Promise.resolve({ data: { user: { id: 'lec-1', email: 'lec@test.edu' } }, error: null }); },
      onAuthStateChange: function(){ return { data: { subscription: { unsubscribe: function(){} } } }; },
      signOut: function(){ return Promise.resolve({}); }, signInWithPassword: function(){ return Promise.resolve({ data: {}, error: null }); }
    },
    from: function(t){ DB.calls.push(['from', t]); return chain(t); },
    rpc: function(name, args){ DB.calls.push(['rpc', name, args]); var h = DB.rpc[name]; var out = typeof h === 'function' ? h(args) : h; return Promise.resolve(out === undefined ? { data: null, error: null } : out); },
    storage: { from: function(){ return { upload: function(){ return Promise.resolve({ error: null }); }, download: function(){ return Promise.resolve({ error: null, data: null }); } }; } },
    channel: function(){ var c = { on: function(){ return c; }, subscribe: function(){ return c; } }; return c; }, removeChannel: function(){}
  };
  window.supabase = { createClient: function(){ return client; } };
})();
