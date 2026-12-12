const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
  await page.goto('http://127.0.0.1:4173/waku-bc-converter/v3.html',{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForSelector('#axis8Primary',{state:'attached',timeout:30000});
  await page.waitForFunction(()=>window.RSAAddonHealth?.ready===true,null,{timeout:30000});
  assert.equal(await page.locator('#rsaFocusedView').isVisible(),false,'legacy shell hidden');
  assert.equal(await page.locator('#axis8Primary').isVisible(),false,'idle grade gate');
  // A collapsed input disclosure is valid only if a real user can open it.
  await page.waitForFunction(()=>document.documentElement.classList.contains('mpuReady'),null,{timeout:15000});
  if(!(await page.locator('#csvCard').isVisible())){
    await page.locator('#mpuSetup > summary').waitFor({state:'visible',timeout:10000});
    if(!(await page.locator('#mpuSetup').evaluate(el=>el.open)))await page.locator('#mpuSetup > summary').click();
  }
  await page.locator('#csvCard').waitFor({state:'visible',timeout:10000});
  await page.locator('#csvFile').waitFor({state:'visible',timeout:10000});
  assert.equal(await page.locator('#csvCard').isVisible(),true,'CSV before grade');
  await page.locator('#axisTop3Panel').waitFor({state:'visible',timeout:15000});
  assert.deepEqual((await page.locator('#axisTop3Tabs [role=tab]').allTextContents()).map(x=>x.trim()),['軸馬','相手馬','展開隊列']);
  await page.locator('#axisTop3Mode').click();
  await page.waitForFunction(()=>document.documentElement.dataset.axisTop3Mode==='legacy');
  await page.locator('#fieldSize').fill('16');
  await page.locator('#grade').selectOption('G2');
  await page.locator('#axis8Primary').waitFor({state:'visible',timeout:15000});
  await page.waitForFunction(()=>document.querySelector('#axis8Primary')?.dataset.a8Locked==='0');
  const labels=await page.locator('#axis8Primary [role=tab]').allTextContents();
  assert.deepEqual(labels.map(x=>x.trim()),['軸','相手候補','展開隊列']);
  assert.equal(await page.locator('#axis8Controls').isVisible(),false);
  for(const key of ['partners','formation','axis']){
    await page.locator('#a8Tab-'+key).click();
    assert.equal(await page.locator('#a8Panel-'+key).isVisible(),true);
    for(const other of ['axis','partners','formation'].filter(k=>k!==key))assert.equal(await page.locator('#a8Panel-'+other).isVisible(),false);
  }
  assert.equal(await page.evaluate(()=>window.RSAAxis8SnapshotV1?.getSnapshot()??null),null,'no prediction without input');
  await page.locator('#axis8Ledger > summary').click();
  assert.equal(await page.locator('#a8LedgerFreeze').isDisabled(),true);
  await page.locator('#grade').selectOption('OP');
  await page.locator('#hidb40Panel').waitFor({state:'visible',timeout:15000});
  assert.equal(await page.locator('#axis8Primary').isVisible(),false);
  assert.equal(await page.locator('#hidb40Confirm').isDisabled(),true);
  await page.locator('#fieldSize').fill('11');
  assert.equal(await page.locator('#hidb40Panel').isVisible(),false);
  assert.equal(await page.locator('#analyzeBtn').isVisible(),false);
  assert.equal(await page.locator('#csvCard').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.RSAHIDBNonGradedReadV1?.getSnapshot()??null),null);
  console.log('PASS mobile viewport: idle gate, Axis8 tabs, no save, research scope, excluded field');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
