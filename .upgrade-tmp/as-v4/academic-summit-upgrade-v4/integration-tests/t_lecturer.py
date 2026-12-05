import asyncio, json, time
from playwright.async_api import async_playwright
from run_app import open_app
SETUP = """window.__FAKE_DB={calls:[],tables:{profiles:[{id:'lec-1',role:'lecturer',name:'Dr Test',uni:'Test Uni'}]},rpc:{
 attendance_breakdown:{data:{session_id:'s1',course:'POS201',counts:{ble_verified:4,gps_in_range:6,gps_outside:1,location_unconfirmed:2,location_disabled:1,attempt_failed:1,no_attempt:5},
   rows:[{name:'Ada Obi',matric:'P/1',category:'ble_verified',method:'ble',geo_status:'not_used',at:new Date().toISOString()},
         {name:'Bayo K',matric:'P/2',category:'location_disabled',method:'code',geo_status:'disabled',at:new Date(Date.now()-60000).toISOString()},
         {name:'Chi N',matric:'P/3',category:'no_attempt',method:null,geo_status:null,at:null}]},error:null},
 clearance_report:function(a){return {data:{id:'r1',course:a.p_course,cutoff:a.p_cutoff,held:10,rows:[
   {name:'Ada Obi',matric:'P/1',attended:9,held:10,pct:90,ble:5,gps_in:3,gps_out:0,unconfirmed:1,manual:0},
   {name:'Bayo K',matric:'P/2',attended:5,held:10,pct:50,ble:0,gps_in:4,gps_out:1,unconfirmed:0,manual:0},
   {name:'Chi N',matric:'P/3',attended:2,held:10,pct:20,ble:0,gps_in:1,gps_out:0,unconfirmed:1,manual:0},
   {name:'Dee A',matric:'P/4',attended:0,held:10,pct:0,ble:0,gps_in:0,gps_out:0,unconfirmed:0,manual:0}]},error:null};}
}};"""
async def main():
    async with async_playwright() as p:
        b,pg,errs=await open_app(p,setup=SETUP)
        R={}
        await pg.evaluate("""()=>{U.lec={setupDone:true,courses:[{code:'POS 201',level:'200'}],sched:[{day:0,start:'08:00',end:'10:00',code:'POS 201'},{day:0,start:'09:00',end:'11:00',code:'GST 101'},{day:2,start:'12:00',end:'13:00',code:'POS 201'}]};save&&save();}""")
        # --- timetable
        await pg.evaluate("go('tt')"); await pg.wait_for_timeout(500)
        R['tt tab active/nav']=await pg.evaluate("[...document.querySelectorAll('.bn')].map(x=>x.textContent.trim()+(x.className.includes('violet')?'*':''))")
        R['tt overlap flagged']=await pg.evaluate("document.querySelector('#main').innerText.includes('POS 201 and GST 101 overlap on Monday')")
        await pg.screenshot(path='tt.png')
        # --- live panel on home
        await pg.evaluate("localStorage.setItem('as_live_'+uid, JSON.stringify({id:'s1',code:'12345',end:Date.now()+80000,count:3}))")
        await pg.evaluate("go('home')"); await pg.wait_for_timeout(3200)
        R['panel text']=await pg.evaluate("(document.getElementById('lu-panel')||{}).innerText")
        R['panel is above console']=await pg.evaluate("(()=>{const p=document.getElementById('lu-panel'),g=document.querySelector('button[onclick=\"startAttendanceSession()\"]');return !!p&&!!g&&(p.compareDocumentPosition(g)&4)>0})()")
        R['console buttons still there']=await pg.evaluate("!!document.getElementById('otp-display')&&!!document.querySelector('button[onclick=\"startAttendanceSession()\"]')")
        await pg.screenshot(path='home_live.png', full_page=False)
        # --- roster accounting
        await pg.evaluate("window._rosterSid='s1'; go('roster')"); await pg.wait_for_timeout(3200)
        R['acct']=await pg.evaluate("(document.getElementById('lu-acct')||{}).innerText")
        R['roster filter has ble/disabled']=await pg.evaluate("[...(document.getElementById('roster-filter')||{options:[]}).options].map(o=>o.value)")
        # --- records + exam eligibility
        await pg.evaluate("go('records')"); await pg.wait_for_timeout(1200)
        R['slider']=await pg.evaluate("(()=>{const s=document.getElementById('lc-cut');return s?[s.min,s.max,s.value,document.getElementById('lc-cutv').textContent]:null})()")
        R['nav roster highlighted on records']=await pg.evaluate("[...document.querySelectorAll('.bn')].filter(x=>x.className.includes('violet')).map(x=>x.textContent.trim())")
        await pg.evaluate("document.getElementById('lc-cut').value=0;lcCut(0)")
        await pg.evaluate("lcRun()"); await pg.wait_for_timeout(600)
        R['rpc cutoff sent for 0%']=await pg.evaluate("__FAKE_DB.calls.filter(c=>c[1]==='clearance_report').slice(-1)[0][2]")
        R['0% tiles']=await pg.evaluate("document.getElementById('lc-out').innerText.replace(/\\s+/g,' ').slice(0,90)")
        await pg.evaluate("document.getElementById('lc-cut').value=60;lcCut(60)")
        R['60% split (eligible/below)']=await pg.evaluate("(()=>{const s=__asClearance.split(60);return [s.ok.length,s.no.length]})()")
        R['export buttons']=await pg.evaluate("[...document.querySelectorAll('#lc-out button')].map(b=>b.textContent.trim()).filter(t=>/Export/.test(t))")
        R['verification mix shown']=await pg.evaluate("document.getElementById('lc-out').innerText.includes('BLE 5')")
        await pg.screenshot(path='exam.png')
        R['page errors']=errs
        print(json.dumps(R,indent=1)); await b.close()
if __name__=="__main__": asyncio.run(main())
