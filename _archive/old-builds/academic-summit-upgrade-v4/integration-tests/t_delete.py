import asyncio, json
from playwright.async_api import async_playwright
from run_app import open_app
def setup(missing):
    return """window.__FAKE_DB={calls:[],state:{del:false},tables:{profiles:[{id:'lec-1',role:'student',name:'Owner',uni:'U'}]},rpc:{
 is_app_admin:{data:true,error:null}, admin_team:{data:{me_owner:true,admins:[],owner:'royal30061@gmail.com'},error:null},
 lecturer_delete_on:function(){ return %s },
 admin_set_lecturer_delete:function(a){ if(%s) return {data:null,error:{message:'Could not find the function public.admin_set_lecturer_delete(p_on) in the schema cache'}}; __FAKE_DB.state.del=a.p_on; return {data:a.p_on,error:null}; },
 admin_wipe_preview:function(){ return %s }
}};""" % ("{data:null,error:{message:'Could not find the function public.lecturer_delete_on in the schema cache'}}" if missing else "{data:__FAKE_DB.state.del,error:null}",
          'true' if missing else 'false',
          "{data:null,error:{message:'Could not find the function public.admin_wipe_preview in the schema cache'}}" if missing else "{data:{attendance:12,sessions:3,qr_sessions:1,clearance_reports:2},error:null}")
async def run(p, missing):
    b,pg,errs=await open_app(p,setup=setup(missing))
    await pg.evaluate("window.__toasts=[];var _t=window.showToast;window.showToast=function(m,t){window.__toasts.push(m);try{_t&&_t(m,t)}catch(e){}}")
    await pg.evaluate("go('admin')"); await pg.wait_for_timeout(5200)
    R={'role':await pg.evaluate("U.role"),'toggle present':await pg.evaluate("!!document.getElementById('wp-tog')")}
    if R['toggle present']:
        R['label before']=await pg.evaluate("document.getElementById('wp-tog').textContent")
        await pg.evaluate("document.getElementById('wp-tog').click()"); await pg.wait_for_timeout(1500)
        R['toasts']=await pg.evaluate("window.__toasts.slice(-2)")
        R['label after']=await pg.evaluate("(document.getElementById('wp-tog')||{}).textContent")
        R['server flag']=await pg.evaluate("__FAKE_DB.state.del")
        R['rpc seen']=await pg.evaluate("__FAKE_DB.calls.filter(c=>/delete|wipe/.test(c[1]||'')).map(c=>c[1])")
        await pg.evaluate("(document.getElementById('wp-clear')||document.querySelector('#as-wipe-box button:last-of-type')||{click(){}}).click()"); await pg.wait_for_timeout(800)
        R['toasts after clear']=await pg.evaluate("window.__toasts.slice(-1)")
    R['errors']=errs; await b.close(); return R
async def main():
    async with async_playwright() as p:
        print('--- functions installed (sql/23 applied)'); print(json.dumps(await run(p,False),indent=1))
        print('--- functions missing (sql/23 not applied)'); print(json.dumps(await run(p,True),indent=1))
asyncio.run(main())
