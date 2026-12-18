import {describe,expect,it} from 'vitest';
import {withHybridPicker,cancelHybridWhenInactive} from '../services/storage/backupHybrid/lifecycle';
import {exportLock} from '../services/storage/backupV2/export/BackupV2ExportCoordinator';

describe('Hybrid lifecycle: system transitions and the existing exclusive operation lock',()=>{
  it('allows the SAF transition, but cancels a real background transition after the picker returns or fails',async()=>{
    let cancelled=0;
    await withHybridPicker(async()=>{cancelHybridWhenInactive(false,()=>cancelled++);});expect(cancelled).toBe(0);
    cancelHybridWhenInactive(true,()=>cancelled++);expect(cancelled).toBe(0);
    cancelHybridWhenInactive(false,()=>cancelled++);expect(cancelled).toBe(1);
    await expect(withHybridPicker(async()=>{throw Error('picker refused');})).rejects.toThrow('picker refused');
    cancelHybridWhenInactive(false,()=>cancelled++);expect(cancelled).toBe(2);
  });
  it('keeps a new backup or restore excluded while the first operation is draining cleanup',async()=>{
    let finish!:()=>void,entered!:()=>void;
    const drain=new Promise<void>(resolve=>{finish=resolve;}),started=new Promise<void>(resolve=>{entered=resolve;});
    const first=exportLock(async()=>{entered();await drain;});await started;
    await expect(exportLock(async()=>{})).rejects.toMatchObject({code:'CONFLICT'});
    finish();await first;await expect(exportLock(async()=> 'next')).resolves.toBe('next');
  });
});
