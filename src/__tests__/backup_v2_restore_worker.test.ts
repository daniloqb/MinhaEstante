import { afterEach, describe, expect, it, vi } from 'vitest';
import { inspectWebRestoreZip } from '../services/storage/backupV2/restore/web/WebRestoreInspector';
import { failedRestoreInspection, RestoreFailure } from '../services/storage/backupV2/restore/validation';

class WorkerDouble {
  terminate=vi.fn();postMessage=vi.fn();onmessage:((event:MessageEvent)=>void)|null=null;
  onerror:(()=>void)|null=null;onmessageerror:(()=>void)|null=null;
  asWorker(){return this as unknown as Worker;}
}
afterEach(()=>vi.useRealTimers());
describe('4.3A Worker lifecycle protocol doubles; real browsers have separate evidence',()=>{
  it('terminates the Worker after completing a preliminary inspection',async()=>{
    const worker=new WorkerDouble(),result={...failedRestoreInspection(new RestoreFailure('IO_FAILED')),validation:'not-verified' as const};
    worker.postMessage.mockImplementation(()=>queueMicrotask(()=>worker.onmessage?.({data:{type:'complete',inspection:result}} as MessageEvent)));
    expect(await inspectWebRestoreZip(new Blob(['synthetic']),{complete:false},()=>worker.asWorker())).toEqual(result);
    expect(worker.terminate).toHaveBeenCalledOnce();expect(worker.postMessage.mock.calls[0][0]).toMatchObject({complete:false});
  });
  it('does not start a Worker for an already cancelled request',async()=>{
    const start=vi.fn(),stop=new AbortController();stop.abort();expect((await inspectWebRestoreZip(new Blob(),{signal:stop.signal},start)).validation).toBe('cancelled');expect(start).not.toHaveBeenCalled();
  });
  it('does not accept a verified completion arriving after cancellation',async()=>{
    const worker=new WorkerDouble(),stop=new AbortController(),pending=inspectWebRestoreZip(new Blob(),{signal:stop.signal},()=>worker.asWorker());stop.abort();
    worker.onmessage?.({data:{type:'complete',inspection:{validation:'verified'}}} as MessageEvent);
    expect((await pending).validation).toBe('cancelled');expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it('terminates a nonresponsive Worker on cancellation within the bounded grace period',async()=>{
    vi.useFakeTimers();const worker=new WorkerDouble(),stop=new AbortController(),pending=inspectWebRestoreZip(new Blob(),{signal:stop.signal},()=>worker.asWorker());stop.abort();
    await vi.advanceTimersByTimeAsync(1000);expect((await pending).validation).toBe('cancelled');expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it.each(['onerror','onmessageerror'] as const)('settles a broken Worker via %s',async key=>{
    const worker=new WorkerDouble(),pending=inspectWebRestoreZip(new Blob(),{},()=>worker.asWorker());worker[key]?.();
    expect((await pending).issues[0].code).toBe('IO_FAILED');expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it.each(['onerror','onmessageerror'] as const)('keeps cancellation authoritative when %s arrives during shutdown',async key=>{
    const worker=new WorkerDouble(),stop=new AbortController();
    const pending=inspectWebRestoreZip(new Blob(),{signal:stop.signal},()=>worker.asWorker());
    stop.abort();worker[key]?.();
    const result=await pending;expect(result.validation).toBe('cancelled');expect(result.issues[0].code).toBe('CANCELLED');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it('settles a structured-clone failure without provider details',async()=>{
    const worker=new WorkerDouble();worker.postMessage.mockImplementation(()=>{throw Error('Private clone error');});
    const result=await inspectWebRestoreZip(new Blob(),{},()=>worker.asWorker());expect(result.validation).toBe('failed');expect(JSON.stringify(result)).not.toContain('Private clone');
  });
  it('limits total Worker runtime even if the codec never responds',async()=>{
    vi.useFakeTimers();const worker=new WorkerDouble(),pending=inspectWebRestoreZip(new Blob(),{},()=>worker.asWorker());await vi.advanceTimersByTimeAsync(125001);
    expect((await pending).issues[0].code).toBe('LIMIT_EXCEEDED');expect(worker.terminate).toHaveBeenCalledOnce();
  });
});
