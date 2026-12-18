/** Talks only to an explicitly selected localhost diagnostic target. Never opens personal browser profiles. */
import { writeFile } from 'node:fs/promises';
const [engine='chrome',port='9444',label='chrome',mode='matrix']=process.argv.slice(2);
if(!['chrome','firefox','native'].includes(engine)||!/^\d+$/.test(port)||!/^\w[\w-]*$/.test(label))throw Error('Invalid diagnostic arguments');
const origin='http://127.0.0.1:3424',page='/diagnostics/backup-restore.html';
let socket,target;
if(engine==='firefox')socket=new WebSocket(`ws://127.0.0.1:${port}/session`);
else {
  const tabs=await(await fetch(`http://127.0.0.1:${port}/json`)).json();
  const tab=tabs.find(t=>engine==='native' ? t.url.startsWith('https://localhost') : t.url===origin+page);
  if(!tab)throw Error('Open only the isolated restore diagnostic first');socket=new WebSocket(tab.webSocketDebuggerUrl);
}
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
let sequence=0;const pending=new Map();
socket.onmessage=event=>{const m=JSON.parse(event.data);const p=pending.get(m.id);if(p){pending.delete(m.id);if(m.error)p.reject(Error(JSON.stringify(m.error)));else p.resolve(m.result);}};
const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{
  if(engine==='firefox') {
    const r=await call('script.evaluate',{expression:`(async()=>JSON.stringify(await (${expression})))()`,target:{context:target},awaitPromise:true,userActivation:true});
    if(r.type==='exception')throw Error(JSON.stringify(r.exceptionDetails));return JSON.parse(r.result.value);
  }
  const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;
};
try {
  if(engine==='firefox'){await call('session.new',{capabilities:{}});target=(await call('browsingContext.create',{type:'tab'})).context;await call('browsingContext.navigate',{context:target,url:origin+page,wait:'complete'});}
  for(let i=0;i<100;i++){if(await evaluate('!!window.restorePlanningTest'))break;await new Promise(resolve=>setTimeout(resolve,100));}
  let report;
  if(mode==='ready')report=await evaluate('({ready:!!window.restorePlanningTest,status:document.querySelector("#result")?.textContent})');
  else if(mode==='select') {report=await evaluate('window.restorePlanningTest.selectNative()');}
  else if(mode==='analyze')report=await evaluate('window.restorePlanningTest.analyze()');
  else if(mode==='cancel')report=await evaluate('window.restorePlanningTest.cancelNative()');
  else report=await evaluate('window.restorePlanningTest.webMatrix()');
  await writeFile(`/tmp/minhaestante-43a-${label}.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  if(report.failures?.length)process.exitCode=1;
} finally{socket.close();}
