// Browser regression: node tools/test_default_views.cjs [URL] (requires Playwright and Chromium).
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const site = process.argv[2] || pathToFileURL(path.resolve(__dirname, '../docs/index.html')).href;
const routes = [
  ['kanto', '', '.kanto-home'],
  ['mtl', '?area=japan&place=mtl', '[data-follow=mtl]'],
  ['istl', '?area=japan&place=istl', '[data-follow=istl]'],
];
const custom = '?area=japan&place=custom&lon=139.8&lat=35.7&span=85&view=free&yaw=71&pitch=38&z=20'
  + '&face=bottom&coast=0&sea=0&coastCurtain=0&outer=0&mtl=0&istl=0&curtain=0&variants=1&mappedOnly=1&drag=orbit';

async function settled(page, key) {
  await page.waitForFunction(k => history.state?.scene?.key === k, key);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function displayed(page) {
  return page.evaluate(() => ({
    scene: history.state.scene,
    plane: document.querySelector('[name=plane]:checked').value,
    drag: document.querySelector('[name=drag-action]:checked').value,
    view: document.querySelector('.km-view').value,
    scale: document.querySelector('.km-vertical').value,
    layers: Object.fromEntries([...document.querySelectorAll('.tools input[type=checkbox]')].map(c => [c.className,c.checked])),
    lineKeys: ['.key-mtl','.key-istl'].map(key => document.querySelector(key).getBoundingClientRect().width > 0),
  }));
}

async function verify(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: width < 800 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(site+'?lon=139.89348&lat=35.62848&span=84&alt=10.04&view=free&yaw=9&pitch=19&z=1');
  await settled(page,'kanto');
  const initialCamera = await page.evaluate(() => history.state.scene.cam);
  for (const scale of [5,10,20,1,30,1]) {
    if (scale===30 || (await page.locator('#vertical').inputValue())==='30') {
      await page.locator('#vertical').press(scale===30?'End':'Home');
    } else {
      await page.locator('[data-scale="'+scale+'"]').click();
    }
    await settled(page,'kanto');
    const state = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      const pixel = c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data;
      return {cam:history.state.scene.cam, scale:history.state.scene.scale, alpha:pixel[3]};
    });
    assert.equal(state.scale,String(scale));
    assert.ok(state.alpha>0,'terrain remains at the centre at '+scale+'×');
    const {alt,...horizontal} = state.cam;
    assert.deepEqual(horizontal,{lon:initialCamera.lon,lat:initialCamera.lat,span:initialCamera.span});
    if (scale===1) assert.ok(Math.abs(alt-initialCamera.alt)<1e-8,'scale round trip restores the view');
  }
  for (const [key, query, button] of routes) {
    await page.goto(site + query);
    await settled(page, key);
    const normal = await displayed(page);
    const national = key !== 'kanto';
    assert.deepEqual(normal.lineKeys, [national,true]);
    assert.equal(normal.plane, 'both');
    assert.equal(normal.scale, national ? '10' : '5');
    assert.equal(normal.drag, national ? 'pan' : 'orbit');
    assert.equal(normal.layers['km-curtain'], true);
    assert.equal(normal.layers['km-mapped-only'], false);

    await page.goto(site + custom);
    await settled(page, 'custom');
    const prior = await displayed(page);
    await page.locator(button).click();
    await settled(page, key);
    assert.deepEqual(await displayed(page), normal, 'default from a customized view: '+key);
    const redPixels = await page.locator('canvas').evaluate(c => {
      const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let count=0;
      for(let i=0;i<rgba.length;i+=4)if(rgba[i]===182&&rgba[i+1]===54&&rgba[i+2]===44)count++;
      return count;
    });
    assert.equal(redPixels>0,national,'actual MTL trace on '+key);
    const index = await page.evaluate(() => history.state.index);
    await page.locator(button).click();
    await settled(page, key);
    assert.equal(await page.evaluate(() => history.state.index), index, 'repeat default does not add a history entry');
    await page.goBack();
    await settled(page, 'custom');
    assert.deepEqual(await displayed(page), prior);
    await page.goForward();
    await settled(page, key);
    assert.deepEqual(await displayed(page), normal);
    // Same camera and zoom, customized layers: the reset still changes the scene.
    await page.locator('.km-sea').uncheck();
    await page.locator('.km-mtl').setChecked(!national);
    assert.equal(await page.locator(button).getAttribute('aria-current'), null);
    await page.locator(button).click();
    await settled(page, key);
    assert.equal(await page.evaluate(() => history.state.index), index+1);
    assert.deepEqual(await displayed(page), normal);
    await page.reload();
    await settled(page, key);
    assert.deepEqual(await displayed(page), normal);
    if(national){
      const curtain=page.locator('.km-curtain'),canvas=page.locator('canvas');
      await curtain.uncheck();
      await settled(page,key);
      assert.equal(new URL(page.url()).searchParams.get('curtain'),'0');
      await page.reload();
      await settled(page,key);
      assert.equal(await curtain.isChecked(),false);
      await canvas.evaluate(c=>{window.withoutCurtain=c.getContext('2d').getImageData(0,0,c.width,c.height).data;});
      await page.locator(button).click();
      await settled(page,key);
      assert.deepEqual(await displayed(page),normal);
      const changed=await canvas.evaluate(c=>{
        const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let n=0;
        for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-window.withoutCurtain[i])>3||Math.abs(data[i+2]-window.withoutCurtain[i+2])>3)n++;
        delete window.withoutCurtain;
        return n;
      });
      assert.ok(changed>10,'visible curtain on reset: '+key);
    }
  }

  await page.goto(site);
  await settled(page,'kanto');
  await page.locator('[data-follow=istl]').click();
  await settled(page,'istl');
  assert.deepEqual((await displayed(page)).lineKeys,[true,true]);
  await page.locator('.km-mtl').uncheck();
  await page.locator('[data-trace-step="1"]').click();
  await settled(page,'istl:itoigawa');
  assert.equal((await displayed(page)).layers['km-mtl'],false);
  await page.reload();
  await settled(page,'istl:itoigawa');
  assert.equal((await displayed(page)).layers['km-mtl'],false);

  await page.goto(site+'?view=top');
  await settled(page,'kanto');
  assert.equal((await displayed(page)).layers['km-mtl'],false);
  await page.locator('[data-model=japan]').click();
  await settled(page,'all');
  assert.deepEqual((await displayed(page)).lineKeys,[true,true]);
  assert.ok(await page.locator('.km-curtain').isChecked());
  await page.locator('[data-model=kanto]').click();
  await settled(page,'kanto');
  assert.equal((await displayed(page)).layers['km-mtl'],false);
  await page.locator('.compare-here').click();
  await settled(page,'match:wide');
  assert.equal((await displayed(page)).layers['km-mtl'],true);
  await page.locator('.compare-here').click();
  await settled(page,'kanto');
  assert.equal((await displayed(page)).layers['km-mtl'],false);
  await page.goto(site);
  await settled(page,'kanto');
  for(let i=0;i<10 && !(await page.evaluate(()=>history.state.scene.national));i++){
    await page.locator('[data-zoom=out]').click();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  }
  await settled(page,'custom');
  assert.equal((await displayed(page)).layers['km-mtl'],true,'zoom into the national dataset');
  await page.goto(site+'?mtl=1');
  await settled(page,'kanto');
  assert.equal((await displayed(page)).layers['km-mtl'],true);
  // An earlier release remembered curtains off in the untouched national
  // overview. Revisiting that dataset from an already-open tab upgrades it.
  await page.goto(site+'?area=japan');
  await settled(page,'all');
  await page.locator('.kanto-home').click();
  await settled(page,'kanto');
  await page.evaluate(()=>{
    const old=history.state;
    history.replaceState({...old,openingVersion:7,memo:{...old.memo,japan:{...old.memo.japan,curtain:false}}},'');
  });
  await page.reload();
  await settled(page,'kanto');
  await page.locator('[data-model=japan]').click();
  await settled(page,'all');
  assert.ok(await page.locator('.km-curtain').isChecked());
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width+'px: verified rendered MTL and curtains, all presets, model switching, URL overrides and back/forward.');
}
async function main() {
  const browser = await chromium.launch(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {});
  try {
    for (const width of [1150,375]) await verify(browser,width);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode=1; });
