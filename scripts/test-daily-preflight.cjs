const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PW || 'playwright');
const root=path.resolve(__dirname,'..');
const output=process.env.QA_OUTPUT || path.join(root,'output/playwright');fs.mkdirSync(output,{recursive:true});
const entries=JSON.parse(fs.readFileSync(path.join(root,'site-data.json')));
const url=date=>'https://review.test/'+entries.find(item=>item.date_iso===date).page_path.replaceAll('\\','/');
const key='a-share-operation-plan-2026-11-27-v2';
const rows=[{stock:'测试甲 000001',theme:'测试',mode:'允许模式',budget:'10%'},{stock:'测试乙 000002',theme:'测试',mode:'允许模式',budget:'10%'}];
async function route(page,block=false){await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname!=='review.test'||block&&u.pathname.endsWith('daily-preflight.js'))return r.abort();const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.abort();});}
async function change(p,k,v){const n=p.locator('[data-preflight-field="'+k+'"]');await n.evaluate(e=>{const editor=e.closest('.preflight-editor');if(editor)editor.hidden=false;});if(await n.evaluate(e=>e.tagName)==='SELECT')await n.selectOption(v);else {await n.fill(v);await n.dispatchEvent('change');await n.blur();}}
const budgets=p=>p.locator('[data-operation-plan] [data-field="budget"]').allTextContents();
async function all(p,value){const b=await budgets(p);assert(b.length>0);if(!b.every(x=>x===value))console.error(await p.evaluate(()=>({notice:document.querySelector('[data-preflight-result]')?.textContent,state:localStorage.getItem('a-share-daily-preflight-2026-11-27-v2'),rows:localStorage.getItem('a-share-operation-plan-2026-11-27-v2')})));assert(b.every(x=>x===value),JSON.stringify(b));}
async function approve(p){
  for(const [k,v] of Object.entries({targetDate:'2026-11-25',openingNav:'1',peakNav:'1.1',currentNav:'1.08',navAsOf:'2026-11-25',navBasis:'测试单位净值台账；出入金份额调整、费用已计入',cashflowStatus:'verified',feeStatus:'verified',weekHistoryStatus:'verified',navStatus:'verified',legacyStatus:'reviewed',monthStatus:'clear',accountStatus:'clear',retreatStatus:'clear',stricterCap:'30',riskBasis:'测试全部更严风控及已有占用已核',stricterStatus:'reviewed',mindsetBasis:'测试本人确认',mindsetStatus:'steady',marketStage:'stabilizing',marketBasis:'测试当日企稳',themeContinuity:'sustained',themeReflow:'confirmed',themeBasis:'测试实际回流',contextBasis:'测试允许模式与失效',contextStatus:'supported',checklistBasis:'测试逐票归类、禁忌剔除',checklistStatus:'reviewed'}))await change(p,k,v);
  await change(p,'historyTriggerStatus','clear');await change(p,'navStatus','verified');
}
async function csvEquals(p){const wait=p.waitForEvent('download');await p.locator('[data-export-plan]').click();const d=await wait;const csv=fs.readFileSync(await d.path(),'utf8');const parse=l=>Array.from(l.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g),m=>m[1].replaceAll('""','"'));const lines=csv.trim().split(/\r?\n/).map(parse),i=lines[0].indexOf('仓位预算');assert(i>=0);assert.deepEqual(lines.slice(1).map(r=>r[i]),await budgets(p));}
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const errors=[];
try{
const context=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:1000}});const p=await context.newPage();await route(p);p.on('pageerror',e=>errors.push(e.message));
await p.addInitScript(({key,rows})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(rows));window.testNow=Date.parse('2026-11-25T08:55:00+08:00');Date.now=()=>window.testNow;},{key,rows});
await p.goto(url('2026-11-27'));await all(p,'待核');assert.equal(await p.locator('[data-preflight-field="openingNav"]').inputValue(),'');
await approve(p);await all(p,'10%');await csvEquals(p);
const draft=await p.evaluate(k=>localStorage.getItem(k),key);
await change(p,'exceptionDefinition','测试盘前：冰点转暖组合与失效线，禁止临时改模式');
await p.locator('[data-exception-choice="0"]').check();await p.locator('[data-exception-choice="1"]').check();
await p.locator('[data-exception-percent="0"]').fill('10');await p.locator('[data-exception-percent="1"]').fill('10');await p.locator('[data-exception-prepare]').click();
assert.match(await p.locator('[data-exception-record]').textContent(),/盘前记录/);
await change(p,'currentNav','1.045');await change(p,'navStatus','verified');await all(p,'0');await csvEquals(p);
assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),draft);
await change(p,'exceptionSignalBasis','测试盘前不能确认盘中信号');await change(p,'exceptionSignalStatus','confirmed');
assert.equal(await p.locator('[data-preflight-field="exceptionSignalStatus"]').inputValue(),'');
await change(p,'exceptionStrictBasis','测试盘前不能完成最终复核');await change(p,'exceptionStrictStatus','reviewed');
assert.equal(await p.locator('[data-preflight-field="exceptionStrictStatus"]').inputValue(),'');
await p.evaluate(()=>window.testNow=Date.parse('2026-11-25T10:00:00+08:00'));
await csvEquals(p);await all(p,'0');
await change(p,'exceptionSignalBasis','测试10点实际强信号');await change(p,'exceptionSignalStatus','confirmed');await change(p,'exceptionStrictBasis','测试无独立红线，已有占用核实，合计20%');await change(p,'exceptionOccupied','0');await change(p,'exceptionStrictStatus','reviewed');
await all(p,'10%');await csvEquals(p);
await change(p,'accountStatus','hit');await all(p,'0');
await change(p,'accountStatus','clear');await all(p,'0');await change(p,'exceptionStrictStatus','reviewed');await all(p,'10%');
await change(p,'currentNav','1.1');await change(p,'navStatus','verified');await all(p,'0');
await p.reload();await all(p,'0');
assert((await p.evaluate(()=>JSON.parse(localStorage.getItem('a-share-weekly-nav-stop-2026-11-23-v2')).records)).some(r=>r.currentNav==='1.045'));
await change(p,'targetDate','2026-11-26');await all(p,'0');assert.equal(await p.locator('[data-preflight-field="exceptionRecord"]').inputValue(),'');
await change(p,'targetDate','2026-11-30');await all(p,'待核');await csvEquals(p);
await p.locator('[data-add-row]').first().click();await all(p,'待核');await p.locator('[data-reset-plan]').click();await all(p,'待核');
await p.addStyleTag({content:'html{scroll-behavior:auto!important} *{transition:none!important}'});
for(const width of [1440,390]){await p.setViewportSize({width,height:1000});await p.locator('[data-weekly-risk-rule]').scrollIntoViewIfNeeded();await p.waitForTimeout(300);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:path.join(output,'nav-v2-'+width+'.png')});}
const isolated=async(init,block=false,date='2026-11-27')=>{const c=await browser.newContext();const q=await c.newPage();await route(q,block);q.on('pageerror',e=>errors.push(e.message));if(init)await q.addInitScript(init);await q.goto(url(date));return q;};
const old=await isolated(()=>localStorage.setItem('a-share-daily-preflight-2026-11-27-v1',JSON.stringify({weeklyStatus:'clear',weeklyReturn:'0'})));await all(old,'待核');assert.match(await old.locator('[data-preflight-migration]').textContent(),/旧v1/);assert.equal(await old.locator('[data-preflight-field="openingNav"]').inputValue(),'');
const historical=await isolated(null,false,'2026-11-19');await all(historical,'待核');assert.equal(await historical.evaluate(()=>localStorage.getItem('a-share-weekly-nav-stop-2026-11-16-v2')),null);
const blocked=await isolated(null,true);await all(blocked,'待核');assert.equal(await blocked.locator('[data-preflight-budget-draft]').count(),0);
const broken=await isolated(()=>localStorage.setItem('a-share-weekly-nav-stop-2026-11-30-v2','{}'));await all(broken,'待核');assert.match(await broken.locator('[data-preflight-storage]').textContent(),/失败|损坏/);
const unavailable=await isolated(()=>{Storage.prototype.setItem=()=>{throw new Error('test quota');};});await all(unavailable,'待核');
const corrupt=await isolated(()=>{const k='a-share-daily-preflight-2026-11-27-v2';if(!localStorage.getItem(k))localStorage.setItem(k,'{CORRUPT_JSON');});
for(let i=0;i<2;i++){await all(corrupt,'待核');assert.match(await corrupt.locator('[data-preflight-storage]').textContent(),/失败|损坏/);assert.equal(await corrupt.evaluate(()=>localStorage.getItem('a-share-daily-preflight-2026-11-27-v2')),'{CORRUPT_JSON');await corrupt.reload();}
const ready=async()=>{const q=await isolated(()=>{window.testNow=Date.parse('2026-11-25T08:55:00+08:00');Date.now=()=>window.testNow;});await q.evaluate(({key,rows})=>localStorage.setItem(key,JSON.stringify(rows)),{key,rows});await q.reload();await approve(q);await all(q,'10%');return q;};
const lateQuota=await ready();await lateQuota.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error('late quota');};});
await lateQuota.locator('[data-preflight-budget-draft]').first().fill('20');await lateQuota.locator('[data-preflight-budget-draft]').first().dispatchEvent('change');await all(lateQuota,'待核');await csvEquals(lateQuota);assert.match(await lateQuota.locator('[data-preflight-storage]').textContent(),/失败|损坏/);
const stale=await ready();const exitCell=stale.locator('[data-operation-plan] [contenteditable][data-field="exit"]').first();await exitCell.focus();await exitCell.fill('新的退出条件');assert(await exitCell.evaluate(n=>document.activeElement===n));assert.equal(await stale.locator('[data-preflight-field="checklistStatus"]').inputValue(),'');await all(stale,'待核');
await approve(stale);await all(stale,'10%');await stale.locator('[data-reset-plan]').click();assert.equal(await stale.locator('[data-preflight-field="checklistStatus"]').inputValue(),'');await all(stale,'待核');
const legacyLatch=await ready();await legacyLatch.evaluate(()=>localStorage.setItem('a-share-daily-preflight-2026-11-27-v1','{"weeklyStatus":"clear"}'));await legacyLatch.reload();await change(legacyLatch,'legacyStatus','');await change(legacyLatch,'currentNav','1.045');await change(legacyLatch,'navStatus','verified');await all(legacyLatch,'0');
assert(await legacyLatch.evaluate(()=>JSON.parse(localStorage.getItem('a-share-weekly-nav-stop-2026-11-23-v2')).records.some(r=>r.currentNav==='1.045')));await change(legacyLatch,'targetDate','2026-11-26');await all(legacyLatch,'0');
const conflict=await ready();await change(conflict,'openingNav','1.05');await change(conflict,'currentNav','0.99');await change(conflict,'navStatus','verified');await all(conflict,'0');assert(await conflict.evaluate(()=>JSON.parse(localStorage.getItem('a-share-weekly-nav-stop-2026-11-23-v2')).records.some(r=>r.currentNav==='0.99')));
const disabled=await isolated(()=>localStorage.setItem('a-share-operation-plan-2026-06-10-v3','[{"stock":"保留原草稿","budget":"20%","note":"不要覆盖"}]'),false,'2026-06-10');
assert(await disabled.locator('[data-operation-plan]').evaluate(n=>n.inert));assert.equal(await disabled.evaluate(()=>localStorage.getItem('a-share-operation-plan-2026-06-10-v3')),'[{"stock":"保留原草稿","budget":"20%","note":"不要覆盖"}]');
await assert.rejects(()=>disabled.locator('[data-operation-plan] [data-export-plan]').click({timeout:800}));
assert.deepEqual(errors,[]);console.log('PASS browser: regular/exceptions, confirmed-at time, CSV parity, redlines/latches, legacy pending trigger, opening conflict, corrupt/quota/missing-JS, reset and focused input, disabled legacy preservation, desktop/mobile');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
