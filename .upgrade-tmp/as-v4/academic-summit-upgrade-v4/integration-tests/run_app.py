import asyncio, json, sys
from playwright.async_api import async_playwright
ROOT='/home/claude/as/academic-summit-os-master'
FAKE=open('/home/claude/itest/fake_supabase.js').read()
async def open_app(p, role='lecturer', setup=None, viewport=(390,780)):
    b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':viewport[0],'height':viewport[1]}); pg=await ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    async def route(r):
        u=r.request.url
        if u.startswith('file://'): return await r.continue_()
        if 'supabase' in u: return await r.fulfill(status=200,content_type='application/javascript',body=FAKE)
        if 'tailwind' in u: return await r.fulfill(status=200,content_type='application/javascript',body='window.tailwind={config:{}};')
        return await r.abort()
    await pg.route('**/*', route)
    if setup: await pg.add_init_script(setup)
    await pg.goto('file://'+ROOT+'/index.html'); await pg.wait_for_timeout(2500)
    return b,pg,errs
