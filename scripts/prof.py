import sys, asyncio, json
from playwright.async_api import async_playwright
async def main():
    url = sys.argv[1]; w=int(sys.argv[2]); h=int(sys.argv[3]); dpr=int(sys.argv[4])
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = await b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=dpr)
        await pg.goto(url); await pg.wait_for_timeout(2000)
        await pg.evaluate("() => { window.__su.renderer.prof = {}; }")
        await pg.wait_for_timeout(3000)
        r = await pg.evaluate("() => window.__su.renderer.prof")
        print(json.dumps({k: round(v,2) for k,v in r.items()}))
        await b.close()
asyncio.run(main())
