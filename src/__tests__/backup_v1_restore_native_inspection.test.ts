import {beforeEach, describe, expect, it, vi} from 'vitest';
import {syntheticLegacyRestoreFixture} from './helpers/isolatedLegacyRestoreFixture';
import {inspectNativeRestoreZip} from '../services/storage/backupV2/restore/android/NativeRestoreInspector';

const bridge=vi.hoisted(()=>({prepare:vi.fn(),verify:vi.fn(),cancel:vi.fn()}));
vi.mock('@capacitor/core',async original=>{
  const actual=await original<typeof import('@capacitor/core')>();
  return {...actual,registerPlugin:(name:string)=>name==='BackupV2RestoreInspection'?bridge:actual.registerPlugin(name)};
});
beforeEach(()=>vi.resetAllMocks());
describe('v1 native inspection bridge (synthetic observations, not SAF)',()=>{
  it('retains public legacy routing unless the isolated lifecycle is explicitly requested',async()=>{
    const {evidence}=await syntheticLegacyRestoreFixture();bridge.prepare.mockResolvedValue({status:'success',value:{...evidence,complete:false}});
    expect(await inspectNativeRestoreZip('synthetic-token')).toMatchObject({format:'legacy',validation:'incompatible',manifest:null});
    expect(bridge.verify).not.toHaveBeenCalled();
  });
  it('shows a preliminary v1 without declaring its cover verified',async()=>{
    const {evidence}=await syntheticLegacyRestoreFixture();bridge.prepare.mockResolvedValue({status:'success',value:{...evidence,complete:false}});
    expect(await inspectNativeRestoreZip('synthetic-token',{isolatedLegacy:true,complete:false})).toMatchObject({format:'legacy',validation:'not-verified',manifest:null,verifiedEntries:[]});
    expect(bridge.verify).not.toHaveBeenCalled();
  });
  it('verifies v1 through the native complete reader and keeps the same source fingerprint',async()=>{
    const {evidence}=await syntheticLegacyRestoreFixture();
    bridge.prepare.mockResolvedValue({status:'success',value:{...evidence,complete:false}});bridge.verify.mockResolvedValue({status:'success',value:evidence});
    const result=await inspectNativeRestoreZip('synthetic-token',{isolatedLegacy:true});
    expect(result).toMatchObject({format:'legacy',validation:'verified',source:evidence.source,manifest:null});expect(result.books).toHaveLength(2);
    expect(bridge.verify).toHaveBeenCalledWith({operationId:bridge.prepare.mock.calls[0][0].operationId});
  });
  it.each(['source','crc','permission'] as const)('refuses %s failure without returning an executable v1',async fault=>{
    const {evidence}=await syntheticLegacyRestoreFixture();
    bridge.prepare.mockResolvedValue({status:'success',value:{...evidence,complete:false}});
    const changed=structuredClone(evidence) as any;
    if(fault==='source')changed.source.sha256='f'.repeat(64);
    if(fault==='crc')changed.entries[2].crcVerified=false;
    bridge.verify.mockResolvedValue(fault==='permission'?{status:'error',code:'PERMISSION_REQUIRED'}:{status:'success',value:changed});
    expect(await inspectNativeRestoreZip('synthetic-token',{isolatedLegacy:true})).toMatchObject({format:'unknown',validation:'failed',manifest:null});
  });
});
