/** Isolated Chrome PWA validation via the official CDP pipe (PWA commands require it).
 * Start the cross-platform preview server first. Profiles and test media are retained.
 * stdin commands after initial checks: update, close.
 */
import {spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]??'http://127.0.0.1:3214').origin;
// Optional Phase 3 UI validation, using the same installed-PWA lifecycle runner.
const management=process.argv.includes('--attachments');
const backupExport=process.argv.includes('--backup-export');
const backupRestore=process.argv.includes('--backup-restore');
const restoreExecution=process.argv.includes('--backup-restore-execution');
const restoreUi=restoreExecution&&process.argv.includes('--restore-ui');
const cycleArtifactRoot = process.env.CYCLE_EXPORT_ROOT ?? '/tmp/minhaestante-44a-exports';
if (!/^\/tmp\/minhaestante-44a1?-exports$/.test(cycleArtifactRoot)) throw Error('Synthetic artifact root required');
const cycleExport = process.argv.find(a => a.startsWith('--cycle-export='))?.split('=')[1];
let cycleSource, cycleBase64, cycleCompare;
if (cycleExport) {
 if (!restoreUi || !/^(chrome|firefox|android-a(?:-fixed)?|android-b)-both$/.test(cycleExport)) throw Error('Synthetic cycle UI required');
 const file = readFileSync(`${cycleArtifactRoot}/${cycleExport}.zip`);
 cycleSource = JSON.parse(readFileSync(`${cycleArtifactRoot}/${cycleExport}.json`, 'utf8'));
 if (file.length > 8*1024**2 || createHash('sha256').update(file).digest('hex') !== cycleSource.transferSha256) throw Error('Synthetic transfer mismatch');
 cycleBase64 = file.toString('base64');
 cycleCompare = (await import('../src/dev/backupCycle/semantic.ts')).compareInventories;
}
const externalBackup=backupExport&&process.argv.includes('--external-backup');
const externalCycle=restoreUi&&process.argv.includes('--external-cycle');
if(externalCycle&&!cycleSource)throw Error('External cycle requires an explicit synthetic coordinator artifact');
const diagnostic=restoreExecution?'/diagnostics/backup-restore-execution.html':backupRestore?'/diagnostics/backup-restore.html':backupExport?'/diagnostics/backup-export.html':management?'/diagnostics/attachments-management.html':'/diagnostics/cross-platform.html';
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw new Error('Only isolated local test origins are allowed');
const profile=mkdtempSync('/tmp/minhaestante-pwa-installed-');
const chrome=spawn(process.env.CHROME_BIN??'/opt/google/chrome/chrome',[...(externalBackup||externalCycle?[]:['--headless=new']),'--no-sandbox','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check',`--user-data-dir=${profile}`,'--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let serial=0,buffer='',session,appTarget,baseline;
const waiting=new Map(),attachments=[];
chrome.stdio[4].on('data',bytes=>{buffer+=bytes.toString();let end;while((end=buffer.indexOf('\0'))>=0){const message=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);if(message.method==='Target.attachedToTarget')attachments.push(message);const w=waiting.get(message.id);if(w){waiting.delete(message.id);clearTimeout(w.timer);message.error?w.reject(new Error(message.error.message)):w.resolve(message.result);}}});
const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++serial;const timer=setTimeout(()=>{waiting.delete(id);reject(new Error(`Timeout: ${method}`));},120000);waiting.set(id,{resolve,reject,timer});chrome.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},session);if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function ready(){for(let i=0;i<100;i++){try{if(await evaluate(restoreExecution?"!!window.restoreExecutionTest && !!document.querySelector('[data-testid=refresh]:not(:disabled)') && !!document.querySelector('[data-testid=library]')":backupRestore?'!!window.restorePlanningTest':backupExport?'!!window.backupExportTest':management?'!!window.attachmentManagement':'!!window.opfsDiagnostic')){
 if(management&&baseline)await evaluate(`window.attachmentManagement.start(${JSON.stringify(baseline.snapshot.book.uuid)})`);
 if(backupExport&&baseline)await evaluate('window.backupExportTest.resume()');
 return;
}}catch{}await delay(100);}throw new Error('Diagnostic page unavailable');}
async function launch(){
 const r=await call('PWA.launch',{manifestId:origin+'/',url:origin+diagnostic});appTarget=r.targetId;
 const parent=(await call('Target.attachToTarget',{targetId:appTarget,flatten:true})).sessionId;
 const info=(await call('Target.getTargetInfo',{targetId:appTarget})).targetInfo;
 session=parent;
 if(info.type==='tab'){
   await call('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},parent);
   let attached;
   for(let i=0;i<100;i++){attached=attachments.find(e=>e.sessionId===parent&&e.params.targetInfo.type==='page');if(attached)break;await delay(50);}
   if(!attached)throw new Error('Installed tab did not expose its page target');session=attached.params.sessionId;
 }
 await call('Page.navigate',{url:origin+diagnostic},session);await ready();
}

const proof=restoreUi?`(async()=>{const r=await window.restoreExecutionUi.library();return {snapshot:r.catalog,verified:r.integrity,preserved:r.integrity==='verified',standalone:matchMedia('(display-mode: standalone)').matches,offline:!navigator.onLine};})()`:restoreExecution?'window.restoreExecutionTest.proof()':backupRestore?'window.restorePlanningTest.proof()':backupExport?`(async()=>{const a=window.backupExportTest;await a.prepare();const r=await a.export(false);return {snapshot:await a.stateDigest(),verified:r.report.status,preserved:r.preserved,standalone:matchMedia('(display-mode: standalone)').matches,offline:!navigator.onLine}})()`:management?`(async()=>{const a=window.attachmentManagement;return {snapshot:await a.snapshot(),verified:await a.verifyAll(),standalone:matchMedia('(display-mode: standalone)').matches,offline:!navigator.onLine}})()`:`(async()=>{const a=window.opfsDiagnostic,s=await a.snapshot(),ebook=s.attachments.find(a=>a.type==='ebook');const listed=await a.list(),op=listed.value.find(o=>o.stored?.file.storageReference===ebook.storageReference);const verified=await a.library.service.verifyIntegrity(op.stored.file,op.stored.integrity);return {snapshot:s,verified:verified.status,standalone:matchMedia('(display-mode: standalone)').matches,offline:!navigator.onLine,build:document.querySelector('meta[name="digital-test-build"]')?.content};})()`;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function assertProof(value, expected) {
 assert.equal(value.standalone,true,'Installed window must be standalone');
 assert.ok(backupExport||backupRestore||restoreExecution?value.verified==='verified'&&value.preserved:management?value.verified.length===2&&value.verified.every(r=>r.status==='success'):value.verified==='success','File integrity must pass');
 if(expected)assert.ok(same(expected.snapshot,value.snapshot),'Persisted snapshot changed');
}
async function assertCycle(stage) {
 if (!cycleSource) return;
 const observed = await evaluate('window.restoreExecutionUi.inventory()');
 const comparison = cycleCompare(cycleSource.expected, observed.inventory);
 assert.equal(observed.integrity, 'verified'); assert.equal(comparison.status, 'equivalent');
 writeFileSync(`${cycleArtifactRoot}/${cycleExport}-pwa-${stage}.json`, JSON.stringify({stage, observed, comparison, transferSha256: cycleSource.transferSha256}, null, 2));
}
async function online(value){await call('Network.enable',{},session);await call('Network.emulateNetworkConditions',{offline:!value,latency:0,downloadThroughput:-1,uploadThroughput:-1},session);}
async function close(){try{await call('Browser.close');}catch{}process.stdin.pause();process.exitCode??=0;}
try{
 const first=await call('Target.createTarget',{url:backupRestore||restoreExecution?origin+diagnostic:origin+'/'});session=(await call('Target.attachToTarget',{targetId:first.targetId,flatten:true})).sessionId;
 await delay(700);
 await call('PWA.install',{manifestId:origin+'/',installUrlOrBundleUrl:backupRestore||restoreExecution?origin+diagnostic:origin+'/'});
 await call('PWA.changeAppUserSettings',{manifestId:origin+'/',displayMode:'standalone'});
 await call('PWA.getOsAppState',{manifestId:origin+'/'});
 await launch();
 const configured=await evaluate("(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;return {standalone:matchMedia('(display-mode: standalone)').matches};})()");
 if(!configured.standalone)throw new Error('Installed app did not open standalone');
 if(restoreUi)await call('Page.setInterceptFileChooserDialog',{enabled:true},session);
 const conformance=await evaluate(restoreUi?`(async()=>{
 const wait=async test=>{for(let i=0;i<1200;i++){if(test())return;await new Promise(r=>setTimeout(r,100));}throw Error('Restore UI timeout');};
 const el=id=>document.querySelector('[data-testid='+id+']');
 await wait(()=>el('select')&&!el('select').disabled&&el('library'));
 const file=${cycleBase64 ? `new File([Uint8Array.from(atob(${JSON.stringify(cycleBase64)}),c=>c.charCodeAt(0))],'synthetic-coordinator-44a.zip',{type:'application/zip'})` : 'await window.restoreExecutionUi.fixture()'};el('select').click();await wait(()=>el('zip-input'));
 const transfer=new DataTransfer();transfer.items.add(file);el('zip-input').files=transfer.files;el('zip-input').dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>!el('inspect').disabled);el('inspect').click();await wait(()=>!el('verify').disabled);el('verify').click();
 await wait(()=>document.querySelectorAll('.books img').length===3&&[...document.querySelectorAll('.books img')].every(x=>x.complete&&x.naturalWidth>0));
 await wait(()=>el('consent')&&!el('consent').disabled);el('consent').click();await wait(()=>!el('execute').disabled);el('execute').click();
 await wait(()=>document.querySelector('[role=status]').dataset.phase==='complete'&&!el('refresh').disabled);
 await wait(()=>document.querySelectorAll('[data-testid=library] img').length===3&&[...document.querySelectorAll('[data-testid=library] img')].every(x=>x.complete&&x.naturalWidth>0));
 return {passed:1,total:1,failures:[]};})()`:restoreExecution?'window.restoreExecutionTest.run()':backupRestore?'window.restorePlanningTest.webMatrix()':backupExport?'window.backupExportTest.seed()':management?'window.attachmentManagement.run()':'window.runDigitalConformance()');
 if(conformance.failures?.length)throw new Error('Diagnostic matrix failed');
 if(management){
  await evaluate(`(async()=>{await window.attachmentManagement.choose('epub');[...document.querySelectorAll('button')].find(b=>b.textContent==='Adicionar e-book').click();await new Promise(r=>setTimeout(r,80));await window.attachmentManagement.idle();await window.attachmentManagement.seedPosition('ebook');await window.attachmentManagement.seedPosition('audiobook');})()`);
 }
 baseline=await evaluate(proof);
 assertProof(baseline);
 await assertCycle('installed');
 console.log(JSON.stringify({stage:'installed',passed:conformance.passed,total:conformance.total??conformance.passed,standalone:baseline.standalone,verified:baseline.verified,profile}));
 if(externalBackup) {
   await evaluate('window.backupExportTest.prepare()');
   const external=await evaluate('window.backupExportTest.export(true)');
   assert.equal(external.report.status,'verified');assert.equal(external.preserved,true);
   console.log(JSON.stringify({stage:'external-backup',standalone:baseline.standalone,preserved:external.preserved,receipt:external.report.receipt}));
 }
 if(externalCycle) {
   await call('Page.navigate',{url:origin+'/diagnostics/backup-cycle.html'},session);
   for(let i=0;i<200;i++){if(await evaluate('!!window.backupCycle'))break;await delay(100);}
   assert.equal(await evaluate("matchMedia('(display-mode: standalone)').matches"),true);
   await evaluate("document.getElementById('external-ebooks').click();document.getElementById('external-audio').click();document.getElementById('external-prepare').click();true");
   for(let i=0;i<200;i++){if(await evaluate("!document.getElementById('external-save').disabled"))break;await delay(100);}
   // Invoke the actual picker from the prepared UI; never replace it or fill a file input.
   await evaluate("document.getElementById('external-save').click();true");
   let external;
   for(let i=0;i<1200;i++){
     external=await evaluate('window.externalExportEvidence');
     if(external)break;
     await delay(100);
   }
   assert.equal(external?.report.status,'verified');assert.equal(external.report.receipt.destination,'web-external');
   writeFileSync(`${cycleArtifactRoot}/${cycleExport}-pwa-external.json`,JSON.stringify({standalone:true,
     picker:await evaluate('showSaveFilePicker.toString()'),selection:'native picker returned; final dialog interaction not independently observed',...external},null,2));
   console.log(JSON.stringify({stage:'external-cycle',standalone:true,receipt:external.report.receipt}));
 }
 await call('Target.closeTarget',{targetId:appTarget});await launch();const reopened=await evaluate(proof);
 assertProof(reopened,baseline);
 if(cycleSource){for(let i=0;i<2;i++){await evaluate("document.querySelector('[data-testid=recover]').click()");await ready();}await assertCycle('reopened-recovery');}
 console.log(JSON.stringify({stage:'reopened-installed-app',sameMetadata:same(baseline.snapshot,reopened.snapshot),verified:reopened.verified,standalone:reopened.standalone}));
 await online(false);await call('Page.reload',{ignoreCache:false},session);await ready();const offline=await evaluate(proof);
 assertProof(offline,baseline);assert.equal(offline.offline,true);
 await assertCycle('offline');
 console.log(JSON.stringify({stage:'offline-reload',sameMetadata:same(baseline.snapshot,offline.snapshot),verified:offline.verified,offline:offline.offline,standalone:offline.standalone}));
 if(process.argv.includes('--once')) { await close(); }
 else {
 process.stdin.setEncoding('utf8');process.stdin.on('data',async input=>{try{if(input.trim()==='close'){await close();return;}if(input.trim()==='update'){
   await online(true);await evaluate("(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();for(let i=0;i<80&&(r.installing||r.waiting);i++){r.waiting?.postMessage({type:'SKIP_WAITING'});await new Promise(v=>setTimeout(v,100));}return true;})()");
   await call('Page.reload',{ignoreCache:true},session);await ready();const updated=await evaluate(proof);
   assertProof(updated,baseline);
   console.log(JSON.stringify({stage:'service-worker-update',sameMetadata:same(baseline.snapshot,updated.snapshot),verified:updated.verified,build:updated.build}));
 }}catch(error){console.log(JSON.stringify({error:error.message}));process.exitCode=1;}});
 console.log(JSON.stringify({awaiting:'update or close'}));
 }
}catch(error){console.error(JSON.stringify({error:error.message}));await close();process.exitCode=1;}
