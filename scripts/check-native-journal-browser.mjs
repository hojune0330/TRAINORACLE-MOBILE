// Run against an opt-in build of the pinned app. Chromium gets an isolated in-memory
// browser profile, an intercepted local origin, and one synthetic Android workout.
// No real account, credentials, OS permission request, or outside network traffic.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve, relative, extname, isAbsolute, sep} from 'node:path';
import {chromium} from 'playwright-core';
const root = resolve(process.argv[2] || 'www');
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}), headless:true});
try {
  const context = await browser.newContext({serviceWorkers:'block'});
  const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml'};
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if(url.origin !== 'https://localhost') return route.abort();
    const file = resolve(root,'.'+decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    const rel = relative(root,file);
    if (isAbsolute(rel) || rel.startsWith('..'+sep) || rel === '..') return route.abort();
    try {return await route.fulfill({body:await readFile(file), contentType:types[extname(file)] || 'application/octet-stream'});}
    catch {return route.fulfill({status:404});}
  });
  await context.addInitScript(()=>{
    window.androidBridge = {};
    window.TrainOracleHealthPreview = {postMessage(raw){
      const msg=JSON.parse(raw);
      if(msg.method==='invalidate') return;
      const end=Date.now()-1000, start=end-30*60*1000;
      const result=msg.method==='open' ? {token:'mock',epoch:1}
        : msg.method==='readRunningWorkouts' ? {provider:'health-connect',sessions:[{sourcePackage:'com.sec.android.app.shealth',sourceRecordId:'synthetic-browser-test',exerciseType:'running',startTime:new Date(start).toISOString(),endTime:new Date(end).toISOString()}]} : {};
      setTimeout(()=>this.onmessage({data:JSON.stringify({...msg,epoch:1,ok:true,result})}),0);
    }};
  });
  const page=await context.newPage(); await page.goto('https://localhost/');
  const imports = () => page.evaluate(()=>{
    // Count records in this fresh synthetic context's active journal only, not original snapshots.
    const matches = [];
    for(let i=0;i<localStorage.length;i++) {
      const key=localStorage.key(i); if(key !== 'to-local-journal.journal.v2')continue;
      try {const value=JSON.parse(localStorage.getItem(key));if(Array.isArray(value))
        matches.push(...value.filter(x=>typeof x?.id==='string' && x.id.startsWith('native-android-')).map(x=>({id:x.id,duration:x.durationMin})));}catch{}
    }return matches;
  });
  const dialog=page.locator('[data-offline-health-preview] dialog');
  const readAndConfirm = async(retry) => {
    await page.locator('[data-offline-health-preview] > button').click();
    await dialog.getByRole('button',{name:'최근 7일 달리기 읽기'}).click();
    const save = dialog.getByRole('button',{name:'건강 기록 1번을 일지로 저장'});
    await save.click();
    if(!retry)assert.equal((await imports()).length,0,'first tap must not write');
    await save.click();
    await dialog.getByRole('status').filter({hasText:retry ? /이미/ : /저장했습니다/}).waitFor({timeout:10000});
    const rows=await imports(); assert.equal(rows.length,1);assert.equal(rows[0].duration,'30');return rows[0].id;
  };
  const id=await readAndConfirm(false);await page.reload();assert.equal(await readAndConfirm(true),id);
  console.log('Pass: actual health UI + synthetic Android exercise => canonical journal; reload and explicit retry still one entry.');
} finally {await browser.close();}
