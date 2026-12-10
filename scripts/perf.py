import sys, asyncio
from playwright.async_api import async_playwright
async def main():
    url = sys.argv[1]; w=int(sys.argv[2]); h=int(sys.argv[3])
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = await b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=int(sys.argv[4]) if len(sys.argv)>4 else 1)
        await pg.goto(url); await pg.wait_for_timeout(2500)
        r = await pg.evaluate("""() => new Promise(res => { const ts=[]; let last=performance.now(); let n=0; const f=(t)=>{ ts.push(t-last); last=t; if(++n<120) requestAnimationFrame(f); else { ts.sort((a,b)=>a-b); res({median: ts[60], p90: ts[108], fps: 1000/ts[60]}); } }; requestAnimationFrame(f); })""")
        st = await pg.evaluate("() => { const s = window.__su.sim; return { minute: s.s.minute, agents: s.s.agents.length } }")
        print(r, st)
        await b.close()
asyncio.run(main())
