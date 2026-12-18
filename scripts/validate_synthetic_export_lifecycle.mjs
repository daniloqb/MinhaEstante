/** Negative physical session probes against one explicitly authorized synthetic target.
 * The user cancels the real SAF picker; no output bytes, SQL, URI or path is supplied.
 * Credentials remain in the page closure. Polling avoids an awaitPromise timeout
 * while Android suspends JavaScript callbacks behind the external picker.
 */
import {writeFile} from 'node:fs/promises';
import {validationCdp} from './lib/restoreValidationCdp.mjs';
const [port,targetId,mode]=process.argv.slice(2);
if(!/^\d{4,5}$/.test(port??'')||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(targetId??'')||!['cancel','expiry','auto','idle-expiry'].includes(mode))throw Error('Explicit synthetic target and cancel|expiry|auto|idle-expiry required');
const c=await validationCdp(Number(port),t=>t.title==='Restore Android TEST'&&t.url==='https://localhost/');
if(!await c.evaluate("document.visibilityState==='visible'")){c.close();throw Error('Foreground Restore TEST required before opening a native session');}
const output=`/tmp/minhaestante-44a1-exports/native-lifecycle-${mode}-${crypto.randomUUID()}.json`;
const started=performance.now();
await c.evaluate(`void (async()=>{
  if(window.__syntheticExportLifecycle?.phase&&!['complete','failed'].includes(window.__syntheticExportLifecycle.phase))throw Error('Probe already active');
  const report=window.__syntheticExportLifecycle={phase:'opening',mode:${JSON.stringify(mode)},targetId:${JSON.stringify(targetId)},results:[]};
  const native=(method,args)=>Capacitor.nativePromise('SyntheticBackupExport',method,args);
  const expect=async(name,promise,expected)=>{const r=await promise,observed=r.status==='success'?'success':r.code;report.results.push({name,expected,observed,passed:observed===expected});if(observed!==expected)throw Error('Unexpected probe result');return r.value;};
  let credentials,operation,failed=false;
  try{
    const proof=await expect('open source',native('openSource',{targetId:report.targetId}),'success');
    credentials={targetId:report.targetId,sessionToken:proof.sessionToken};
    const operationId='backup-'+crypto.randomUUID();report.operationId=operationId;report.expiresInMs=proof.expiresInMs;
    operation={...credentials,operationId};
    if(report.mode==='idle-expiry'){
      report.operationStarted=false;
      await expect('fresh native session valid',native('revalidateSource',credentials),'success');
      report.phase='waiting-expiry';
      await new Promise(resolve=>setTimeout(resolve,proof.expiresInMs+1000));
      await expect('real five-minute native expiry',native('revalidateSource',credentials),'SESSION_EXPIRED');
      report.scenario='expiry';
    }else{
      report.phase='picker';
      const selected=await native('selectDestination',{...operation,interaction:'user-initiated'});
      const observed=selected.status==='success'?'success':selected.code;
      // Auto classifies the actual native result when human interaction takes longer
      // than the session limit. It never counts an expired dialog as immediate cancel.
      report.scenario=observed==='SESSION_EXPIRED'?'expiry':'cancel';
      const expected=report.mode==='auto'&&['SESSION_EXPIRED','CANCELLED'].includes(observed)?observed:report.mode==='expiry'?'SESSION_EXPIRED':'CANCELLED';
      await expect('real SAF picker result',Promise.resolve(selected),expected);
    }
    if(report.scenario==='expiry'){
      await expect('expired source read rejected',native('inspectSource',credentials),'SESSION_EXPIRED');
      await expect('expired write rejected',native('write',operation),'SESSION_EXPIRED');
      await expect('expired confirmation rejected',native('confirm',operation),'SESSION_EXPIRED');
      await expect('foreign token cannot clean expired operation',native('abandon',{...operation,sessionToken:crypto.randomUUID()}),'INVALID_SESSION');
      if(report.mode!=='idle-expiry')await expect('owner abandons expired operation',native('abandon',operation),'success');
    }else{
      const unfinished=await expect('read cancelled journal',native('unfinished',credentials),'success');
      const own=unfinished.operations.find(o=>o.operationId===operationId);
      report.results.push({name:'journal cancelled without writing',observed:own?.stage,expected:'cancelled',passed:own?.stage==='cancelled'});
      if(own?.stage!=='cancelled')throw Error('Unexpected journal');
    }
    await expect('owner closes source',native('closeSource',credentials),'success');
    const closed=credentials;credentials=undefined;
    await expect('closed session read rejected',native('revalidateSource',closed),'INVALID_SESSION');
    await expect('closed session write rejected',native('write',operation),'INVALID_SESSION');
    const reopened=await expect('new source session acquires released lease',native('openSource',{targetId:report.targetId}),'success');
    credentials={targetId:report.targetId,sessionToken:reopened.sessionToken};
    report.sourceRevisionUnchanged=proof.revision===reopened.revision;
    if(!report.sourceRevisionUnchanged)throw Error('Source changed');
    await expect('close new session',native('closeSource',credentials),'success');credentials=undefined;
  }catch(error){failed=true;report.error=error?.name??'Error';}
  finally{
    report.phase='finishing';
    if(credentials){
      report.cleanup=[];
      // An unexpected positive picker result still owns an empty destination.
      // Cancel/abandon that operation before closing its authenticated source.
      for(const method of operation?['cancel','abandon','closeSource']:['closeSource']){
        try{const r=await native(method,method==='closeSource'?credentials:operation);report.cleanup.push({method,observed:r.status==='success'?'success':r.code});}
        catch{report.cleanup.push({method,observed:'bridge-error'});}
      }
      if(report.cleanup.at(-1)?.observed!=='success'){failed=true;report.cleanupFailed=true;}
    }
    report.phase=failed?'failed':'complete';
  }
})()`);
let pickerSince,announced=false;
try{
  for(;;){
    const report=await c.evaluate('window.__syntheticExportLifecycle');
    if(['picker','waiting-expiry'].includes(report?.phase)&&!pickerSince){pickerSince=performance.now();console.log(JSON.stringify({phase:report.phase==='picker'?'picker-open':'session-expiry-wait',mode,operationId:report.operationId,output}));}
    if(['expiry','idle-expiry'].includes(mode)&&pickerSince&&!announced&&performance.now()-pickerSince>=report.expiresInMs+1000){announced=true;console.log(JSON.stringify({phase:'expiry-wait-complete',elapsedMs:Math.round(performance.now()-pickerSince)}));}
    if(report&&['complete','failed'].includes(report.phase)){
      report.synthetic=true;report.hostPickerElapsedMs=mode==='idle-expiry'?null:pickerSince?Math.round(performance.now()-pickerSince):null;
      report.hostElapsedMs=Math.round(performance.now()-started);
      if(report.scenario==='expiry'&&report.hostElapsedMs<report.expiresInMs){report.phase='failed';report.error='Expiry before measured session limit';}
      await writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
      if(report.phase!=='complete')throw Error('Physical lifecycle probe failed; see sanitized evidence');break;
    }
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
}finally{c.close();}
