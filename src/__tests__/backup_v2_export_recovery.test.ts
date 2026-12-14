import {describe,expect,it,vi} from 'vitest';
import {createExportRecovery,type ExportRecoveryOperation} from '../services/storage/backupV2/android/ExportRecovery';
import {exportRecoveryMessages} from '../dev/backupRestoreAndroid/exportRecoveryMessages';
import {restoreLocales} from '../dev/backupRestoreUi/messages';

describe('4.4B.1 recovery bridge (simulated; native decisions covered separately)', () => {
  const row: ExportRecoveryOperation = {operationId:'backup-new-case',stage:'selecting',createdAt:0,destination:'unknown',integrity:'unknown',
    active:false,lease:'free',reason:'SELECTION_ABANDONED',actions:['close'],journalSha256:'a'.repeat(64),auditCount:0,decidedAt:0};
  function setup() {
    const review={targetId:'synthetic-new',operations:[row],newExportAllowed:false,reason:'RECOVERY_REQUIRED'};
    const bridge={reviewExportOperations:vi.fn(async () => ({status:'success' as const,value:review})),
      recoverExportOperation:vi.fn(async () => ({status:'success' as const,value:review}))};
    return {review,bridge,service:createExportRecovery('synthetic-new',bridge)};
  }
  it('inspects without opening an export session or requiring export authorization', async () => {
    const t=setup();expect(await t.service.review()).toEqual(t.review);
    expect(t.bridge.reviewExportOperations).toHaveBeenCalledWith({targetId:'synthetic-new'});
    expect(t.bridge.recoverExportOperation).not.toHaveBeenCalled();
  });
  it('requires explicit confirmation and only calls runtime-authorized actions', async () => {
    const t=setup();await expect(t.service.act(row,'close')).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
    await expect(t.service.act(row,'reconcile',true)).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
    expect(t.bridge.recoverExportOperation).not.toHaveBeenCalled();
    await t.service.act(row,'close',true);
    expect(t.bridge.recoverExportOperation).toHaveBeenCalledWith({targetId:'synthetic-new',operationId:row.operationId,action:'close',expectedJournalSha256:row.journalSha256,confirmed:true});
  });
  it('allows read-only observation without consent but requires a separate explicit administrative decision',async()=>{
    const t=setup(),ended={...row,stage:'failed',destination:'selected' as const,actions:['inspect','retire'] as const};
    const operation={...ended,actions:[...ended.actions]};
    await t.service.act(operation,'inspect');
    await expect(t.service.act(operation,'retire')).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
    await t.service.act(operation,'retire',true);
    expect(t.bridge.recoverExportOperation).toHaveBeenLastCalledWith(expect.objectContaining({action:'retire',confirmed:true,expectedJournalSha256:row.journalSha256}));
    await expect(t.service.act({...operation,actions:[]},'retire',true)).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
  });
  it('never accepts a review from another catalog and does not carry a previous session token', async () => {
    const t=setup();t.review.targetId='foreign';await expect(t.service.review()).rejects.toMatchObject({code:'RECOVERY_REQUIRED'});
    expect(JSON.stringify(t.bridge.reviewExportOperations.mock.calls)).not.toContain('sessionToken');
  });
  it('retains a safe native failure reason without exposing arbitrary bridge error text',async()=>{
    const native={reviewExportOperations:async()=>({status:'error' as const,code:'PERMISSION_REQUIRED'}),recoverExportOperation:async()=>({status:'error' as const,code:'private-provider-detail'})};
    const service=createExportRecovery('synthetic-new',native);
    await expect(service.review()).rejects.toMatchObject({code:'RECOVERY_REQUIRED',reason:'PERMISSION_REQUIRED'});
    await expect(service.act(row,'close',true)).rejects.toMatchObject({code:'RECOVERY_REQUIRED',reason:'RECOVERY_REQUIRED'});
  });
  it('provides explicit closure and blocked-state messages in all existing locales', () => {
    for(const locale of restoreLocales) {
      const text=exportRecoveryMessages[locale];expect(text.close.length).toBeGreaterThan(5);expect(text.notice.length).toBeGreaterThan(50);expect(text.retireNotice.length).toBeGreaterThan(100);expect(text.stages['closed-unconfirmed']).toBeTruthy();
      for(const reason of ['ACTIVE_OPERATION','HISTORICAL_READ_ONLY','SELECTION_ABANDONED','VERIFICATION_REQUIRED','VERIFIED_NOW','NEEDS_REVIEW','READY','ENDED_UNCONFIRMED','VERIFIED_OUTPUT_ONLY']) expect(text.reasons[reason]).toBeTruthy();
    }
  });
});
