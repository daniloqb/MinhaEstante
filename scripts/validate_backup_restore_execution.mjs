/** Exclusive local DEV target/profile only. Reports contain counts/checks, never private staging receipts. */
import {writeFile} from 'node:fs/promises';
const [engine='chrome',port='9450',label='chrome']=process.argv.slice(2);
if(!['chrome','firefox'].includes(engine)||!/^\d+$/.test(port)||!/^\w[\w-]*$/.test(label))throw Error('Invalid arguments');
const url='http://127.0.0.1:3427/diagnostics/backup-restore-execution.html';
let target,socket;
if(engine==='firefox')socket=new WebSocket(`ws://127.0.0.1:${port}/session`);
else {const tabs=await(await fetch(`http://127.0.0.1:${port}/json`)).json(),tab=tabs.find(t=>t.url===url);if(!tab)throw Error('Exclusive DEV tab required');socket=new WebSocket(tab.webSocketDebuggerUrl);}
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
let serial=0;const pending=new Map();
socket.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}};
const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
async function evaluate(expression) {
 if(engine==='firefox'){const r=await call('script.evaluate',{expression:`(async()=>JSON.stringify(await (${expression})))()`,target:{context:target},awaitPromise:true,userActivation:true});if(r.type==='exception')throw Error(JSON.stringify(r.exceptionDetails));return JSON.parse(r.result.value);}
 const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;
}
try {
 if(engine==='firefox'){await call('session.new',{capabilities:{}});target=(await call('browsingContext.create',{type:'tab'})).context;await call('browsingContext.navigate',{context:target,url,wait:'complete'});}
 await evaluate("(localStorage.setItem('restore-execution-synthetic-43b-id',crypto.randomUUID()),true)");
 await evaluate('delete window.restoreExecutionTest');
 if(engine==='firefox')await call('browsingContext.navigate',{context:target,url,wait:'complete'});else await call('Page.reload');
 for(let i=0;i<100;i++){if(await evaluate("!!window.restoreExecutionTest && !!document.querySelector('[data-testid=refresh]:not(:disabled)') && !!document.querySelector('[data-testid=library]')"))break;await new Promise(r=>setTimeout(r,100));}
 const report=await evaluate('window.restoreExecutionTest.run()'),proof=await evaluate('window.restoreExecutionTest.proof()');
 await writeFile(`/tmp/minhaestante-43b-${label}.json`,JSON.stringify({report,proof},null,2));console.log(JSON.stringify({report,proof}));
 if(report.failures.length||proof.verified!=='verified'||!proof.preserved)process.exitCode=1;
}finally{if(engine==='firefox')await call('session.end').catch(()=>{});socket.close();}
