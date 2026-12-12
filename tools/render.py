import asyncio, json, sys, time, os
from playwright.async_api import async_playwright
a,b=int(sys.argv[1]),int(sys.argv[2]); os.makedirs('frames',exist_ok=True)
F=json.load(open('feats.json'))
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'])
        pg = await br.new_page(viewport={'width':540,'height':960}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8768/index.html?v=rec#clean&rec&t0=180'); await pg.wait_for_timeout(2500)
        await pg.evaluate("window.__rec.setView(4.55)")
        t=time.time()
        # replay from the start up to a so the state (signal, envelopes, segments) is exactly continuous
        for f in range(b):
            x=F[f]; await pg.evaluate("([u,ff,st])=>window.__rec.step(1000/30,u,ff,st)", [x['u'],x['fft'],x['st']])
            if f>=a: await pg.screenshot(path=f'frames/f{f:04d}.jpg', type='jpeg', quality=94)
        print(errs[:3], round((time.time()-t)/(b),2),'s/frame'); await br.close()
asyncio.run(main())
