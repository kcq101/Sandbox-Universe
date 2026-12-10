# Scripted UI tour with screenshots. Usage: python3 scripts/tour.py BASEURL OUTDIR WIDTH HEIGHT
import sys, asyncio, os
from playwright.async_api import async_playwright
async def main():
    base, out, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    os.makedirs(out, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = await b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=w < 700)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and '404' not in m.text and errs.append(m.text))
        await pg.goto(base + '?fresh=1&nowelcome=1&speed=0&days=3&hour=14')
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path=f'{out}/01-world.png')
        # tap a villager via the people list
        await pg.click('[data-testid=tab-observe]'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{out}/02-people.png')
        await pg.click('.person >> nth=3'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path=f'{out}/03-character.png')
        for t in ['Bonds', 'Mind', 'Life']:
            await pg.click(f'.subtabs button:has-text("{t}")'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'{out}/04-char-{t.lower()}.png')
        await pg.click('[data-testid=tab-chronicle]'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{out}/05-chronicle.png')
        await pg.click('.lead'); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{out}/06-event.png')
        await pg.click('[data-testid=tab-village]'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{out}/07-village.png')
        await pg.click('[data-testid=tab-build]'); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{out}/08-build.png')
        await pg.click('[data-testid=tab-influence]'); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{out}/09-influence.png')
        await pg.click('[data-testid=tab-lab]'); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{out}/10-lab.png')
        print('errors:', errs[:10])
        await b.close()
asyncio.run(main())
