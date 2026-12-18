import {ExportFailure} from '../export/types';
import {Capacitor} from '@capacitor/core';

export type ExportRecoveryAction = 'inspect' | 'verify' | 'reconcile' | 'close' | 'retire';
export interface ExportRecoveryOperation {
  operationId: string; stage: string; createdAt: number; destination: 'selected' | 'unknown';
  integrity: 'unknown' | 'recorded' | 'verified'; active: boolean; lease: 'free' | 'busy';
  reason: string; actions: ExportRecoveryAction[]; journalSha256: string; auditCount: number; decidedAt: number;
  hasReceipt?: boolean; externalState?: string;
}
export interface ExportRecoveryReview {targetId: string; operations: ExportRecoveryOperation[]; newExportAllowed: boolean; reason: string}
type Reply = {status: 'success'; value: ExportRecoveryReview} | {status: 'error'; code: string};
const safeReasons=new Set(['CONFLICT','PERMISSION_REQUIRED','SOURCE_REVIEW_REQUIRED','HISTORICAL_READ_ONLY','INTEGRITY_MISMATCH','CONFIRMATION_REQUIRED','IO_FAILED','RECOVERY_REQUIRED']);
export class ExportRecoveryFailure extends ExportFailure {
  readonly reason:string;
  constructor(reason:string){super(reason==='CONFLICT'?'CONFLICT':'RECOVERY_REQUIRED');this.reason=safeReasons.has(reason)?reason:'RECOVERY_REQUIRED';}
}
export interface ExportRecoveryBridge {
  reviewExportOperations(request: {targetId: string}): Promise<Reply>;
  recoverExportOperation(request: {targetId: string; operationId: string; action: ExportRecoveryAction; expectedJournalSha256: string; confirmed: boolean}): Promise<Reply>;
}
export async function activeExportRecovery() {
  if(Capacitor.getPlatform()!=='android')return undefined;
  const {NativeBackupExport}=await import('./NativeExportDestination');
  return createExportRecovery('active-dev',NativeBackupExport);
}
/** Separate from openSource: inspection must remain available when the export gate is blocked. */
export function createExportRecovery(targetId: string, bridge: ExportRecoveryBridge) {
  const unwrap = (r: Reply) => {
    if (r.status !== 'success') throw new ExportRecoveryFailure(r.code);
    if (r.value.targetId !== targetId) throw new ExportFailure('RECOVERY_REQUIRED');
    return r.value;
  };
  return {
    review: async () => unwrap(await bridge.reviewExportOperations({targetId})),
    act: async (operation: ExportRecoveryOperation, action: ExportRecoveryAction, confirmed = false) => {
      if (!operation.actions.includes(action) || (!['inspect','verify'].includes(action) && !confirmed)) throw new ExportFailure('RECOVERY_REQUIRED');
      return unwrap(await bridge.recoverExportOperation({targetId, operationId: operation.operationId, action,
        expectedJournalSha256: operation.journalSha256, confirmed}));
    },
  };
}
