import asyncio, json
from playwright.async_api import async_playwright
from run_app import open_app
async def main():
    async with async_playwright() as p:
        b,pg,errs=await open_app(p)
        info=await pg.evaluate("({u: typeof U!=='undefined'&&U?U.role:null, view: typeof view!=='undefined'?view:null, nav:[...document.querySelectorAll('.bn')].map(x=>x.textContent.trim()), h1:(document.querySelector('#main h1')||{}).textContent, bodyStart:document.body.innerText.slice(0,160)})")
        print(json.dumps(info,indent=1)); print('page errors:',errs[:6])
        await pg.screenshot(path='boot.png'); await b.close()
asyncio.run(main())
