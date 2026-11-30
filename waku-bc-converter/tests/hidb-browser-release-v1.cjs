'use strict';
// Requires Node 20+, playwright, and the requested browser installed.
// Usage: node waku-bc-converter/tests/hidb-browser-release-v1.cjs chromium
// Uses a temporary browser profile and loopback origin. NEVER run against production.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const src=read('tests/hidb-forward-bridge-v1.test.cjs');
const fixture=new Function('read',src.slice(src.indexOf('const test='),src.indexOf('const r=test('))+'\nreturn test(read);')(read);
const copy=x=>JSON.parse(JSON.stringify(x)),a=fixture.candidate,b=copy(fixture.skipped);
function withId(p,id){const q=copy(p);q.race.race_id=id;q.id='hidb-'+id+'-'+q.captured_at;return q}
const b2=withId(b,'2027010406010112'),c=withId(a,'2027010406010110'),d=withId(a,'2027010406010109');
const changed=copy(c);changed.horses[0].odds=2;
const doc=(...records)=>({schema:'hidb-forward-v1',records});
const engine=process.argv[2]||'chromium';if(!['chromium','webkit'].includes(engine))throw Error('Use chromium or webkit');
const browserType=engine==='chromium'?chromium:webkit;
const html='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HIDB isolated TEST ONLY</title><main class="view"><div id="axis8Primary"></div></main><script src="/annual-scope-2027-v1.js"></script><script src="/hidb-forward-bridge-v1.js"></script></html>';
const server=http.createServer((req,res)=>{const p=req.url.split('?')[0];if(p==='/__hidb_test__'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)}if(!['/annual-scope-2027-v1.js','/hidb-forward-bridge-v1.js'].includes(p)){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'application/javascript; charset=utf-8'});res.end(read(p.slice(1)))});
const passed=[],stamp=new Date('2027-02-01T00:00:00Z');
let context,profile;
async function run(){
 profile=await fsp.mkdtemp(path.join(os.tmpdir(),'hidb-release-test-'));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const origin='http://127.0.0.1:'+server.address().port;
 const launch=()=>browserType.launchPersistentContext(profile,{headless:true,viewport:{width:390,height:844},timezoneId:'Asia/Tokyo',acceptDownloads:true});
 const visit=async(p)=>{await p.clock.setFixedTime(stamp);await p.goto(origin+'/__hidb_test__');await p.locator('#hidb24Receipt > summary').click();await p.locator('#hidb24Receipt details > summary').click()};
 const wait=async(p,id,value)=>{await p.waitForFunction(({id,value})=>document.getElementById(id)?.textContent.includes(value),{id,value},{timeout:10000})};
 const upload=async(p,value)=>{await p.locator('#hidb37File').setInputFiles({name:'test-only.json',mimeType:'application/json',buffer:Buffer.from(typeof value==='string'?value:JSON.stringify(value))})};
 const prepare=async(p,value,msg)=>{await upload(p,value);await wait(p,'hidb37Preview',msg);await p.locator('#hidb37Confirm').check()};
 const restore=async(p,msg)=>{await p.locator('#hidb37Restore').click();await wait(p,'hidb37Preview',msg)};
 const mark=(n)=>{passed.push(n);console.log('PASS '+n)};
 context=await launch();let p=context.pages()[0]||await context.newPage();await visit(p);
 await wait(p,'hidb36Stored','端末内 0件');mark('empty real IndexedDB');
 await prepare(p,doc(a,b2),'追加候補 2件');await restore(p,'追加 2件');await wait(p,'hidb36Stored','端末内 2件');mark('candidate and skip restored');
 await prepare(p,doc(a,b2),'同一記録 2件');await restore(p,'追加 0件／同一 2件');mark('idempotent restore');
 const downloadPromise=p.waitForEvent('download');await p.locator('#hidb24Export').click();const download=await downloadPromise;assert.match(download.suggestedFilename(),/^hidb_predictions_.*\.json$/);const exported=JSON.parse(await fsp.readFile(await download.path(),'utf8'));assert.deepEqual(exported.records,[a,b2].sort((x,y)=>x.race.race_id.localeCompare(y.race.race_id)));mark('download exact record content');
 await upload(p,'{broken');await p.waitForFunction(()=>{const v=document.getElementById('hidb37Preview').textContent;return v!=='検証中…'&&v!=='ファイルを選択してください。'});assert.equal(await p.locator('#hidb37Restore').isDisabled(),true);mark('malformed JSON rejected');
 await p.reload();await p.locator('#hidb24Receipt > summary').click();await wait(p,'hidb36Stored','端末内 2件');mark('reload persistence');
 await context.close();context=await launch();p=context.pages()[0]||await context.newPage();await visit(p);await wait(p,'hidb36Stored','端末内 2件');mark('browser restart persistence');
 const p2=await context.newPage();await visit(p2);
 await prepare(p,doc(c,d),'追加候補 2件');await prepare(p2,doc(changed),'追加候補 1件');await restore(p2,'追加 1件');await p.locator('#hidb37Restore').click();await wait(p,'hidb24Status','全件中止');await wait(p,'hidb36Stored','端末内 3件');mark('cross-tab conflict rechecked and entire batch blocked');
 await upload(p,doc(d));await wait(p,'hidb37Preview','追加候補 1件');mark('conflicting batch did not partially insert');
 const dl2=p.waitForEvent('download');await p.locator('#hidb24Export').click();const final=JSON.parse(await fsp.readFile(await (await dl2).path(),'utf8'));assert.equal(final.records.length,3);assert.deepEqual(final.records.find(x=>x.race.race_id===c.race.race_id),changed);assert.deepEqual(final.records.find(x=>x.race.race_id===a.race.race_id),a);mark('existing records preserved after conflict');
}
run().then(()=>console.log(JSON.stringify({engine,scope:'isolated UI + real IndexedDB; not production or iPhone Safari',passed},null,2))).catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(context)await context.close();server.close();if(profile)await fsp.rm(profile,{recursive:true,force:true})});
