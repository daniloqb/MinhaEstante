const key='restore-execution-synthetic-43b-id';
const prior=localStorage.getItem(key),id=prior&&/^[a-f0-9-]{36}$/.test(prior)?prior:crypto.randomUUID();
localStorage.setItem(key,id);
const worker=new Worker(new URL('./execution.worker.ts',import.meta.url),{type:'module'});
let peerWorker:Worker|undefined;
let serial=0;const pending=new Map<number,{resolve:(value:any)=>void;reject:(error:Error)=>void}>();
const status=document.querySelector('#result')!;
worker.onmessage=event=>{
  if(event.data.type==='checkpoint'){status.textContent=JSON.stringify({checkpoint:event.data.point,synthetic:true});return;}
  const p=pending.get(event.data.requestId);if(!p)return;pending.delete(event.data.requestId);
  if(event.data.type==='complete')p.resolve(event.data.value);else p.reject(Error(`Diagnóstico: ${event.data.code}`));
};
worker.onerror=()=>{for(const p of pending.values())p.reject(Error('Worker interrompido; consulte recovery'));pending.clear();};
const call=(command:string,name?:string)=>new Promise<any>((resolve,reject)=>{if(pending.size){reject(Error('Diagnóstico em andamento'));return;}const requestId=++serial;pending.set(requestId,{resolve,reject});worker.postMessage({command,id,requestId,name});});
async function concurrentProof() {
  const name=`restore-synthetic-43b-${crypto.randomUUID()}`;
  await call('peer-authorize',name);
  const other=new Worker(new URL('./execution.worker.ts',import.meta.url),{type:'module'});
  peerWorker=other;
  const request=(command:string)=>new Promise<any>((resolve,reject)=>{
    other.onmessage=e=>{if(e.data.type==='checkpoint')return;e.data.type==='complete'?resolve(e.data.value):reject(Error(e.data.code));};
    other.onerror=()=>reject(Error('Peer worker failed'));other.postMessage({command,id,name,requestId:1});
  });
  try {
    await request('peer-authorize');
    const results=await Promise.allSettled([call('peer-execute'),request('peer-execute')]);
    return results.filter(r=>r.status==='fulfilled'&&r.value.state==='RECONCILED').length===1
      &&results.filter(r=>r.status==='rejected').length===1;
  } finally {other.terminate();peerWorker=undefined;}
}
const api={
  async run(){let ticks=0;const timer=setInterval(()=>ticks++,10);try{const r=await call('run'),concurrent=await concurrentProof();
    return {...r,checks:r.checks+1,passed:r.passed+(concurrent?1:0),failures:[...r.failures,...(concurrent?[]:['cross-worker-serialization'])],workerTicks:ticks};}finally{clearInterval(timer);}},
  async proof(){return {...await call('proof'),standalone:matchMedia('(display-mode: standalone)').matches,offline:!navigator.onLine};},
  cancel(){worker.postMessage({type:'cancel'});peerWorker?.postMessage({type:'cancel'});},
};
(window as unknown as {restoreExecutionTest:typeof api}).restoreExecutionTest=api;
document.querySelector('#run')!.addEventListener('click',()=>void api.run().then(r=>{status.textContent=JSON.stringify(r,null,2);}).catch(()=>{status.textContent='Falha no diagnóstico; staging retido para revisão.';}));
document.querySelector('#cancel')!.addEventListener('click',()=>api.cancel());
status.textContent='DEV sintético pronto; nenhum executor público.';
