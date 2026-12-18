import {restoreContent} from '../contracts';
import type { BackupV2RestoreInspection, BackupV2RestorePlan } from '../contracts';
import { verifyRestorePlanDigest } from '../planning';
import { restoreCatalogDigest } from '../digest';
import { RestoreJournal } from './journal';
import type { RestoreExecutionPorts, RestoreExecutionRecord, RestoreFileIntent } from './contracts';
import { cancelled, demand, restoreResolved, RestoreExecutionFailure } from './contracts';
import { stagingDigest } from './receiptDigest';

interface Authorization<Source> { source:Source; plan:BackupV2RestorePlan; inspection:BackupV2RestoreInspection }
/** Session objects are capabilities. A serialized plan, including a correctly recomputed digest, is never authorization. */
export class BackupV2RestoreExecutor<Source> {
  private readonly authorizations=new WeakMap<object,Authorization<Source>>();
  constructor(private readonly ports:RestoreExecutionPorts<Source>,private readonly journal:RestoreJournal) {}
  async authorize(source:Source,prior:BackupV2RestorePlan,request:{intent:'restore-synthetic-empty-library';signal?:AbortSignal}) {
    if(this.ports.authorizeLock)return this.ports.authorizeLock(()=>this.authorizeUnlocked(source,prior,request));
    return this.authorizeUnlocked(source,prior,request);
  }
  private async authorizeUnlocked(source:Source,prior:BackupV2RestorePlan,request:{intent:'restore-synthetic-empty-library';signal?:AbortSignal}) {
    await this.ports.assertIsolatedDev();cancelled(request.signal);
    demand((await this.journal.list()).every(restoreResolved),'RECOVERY_REQUIRED');
    demand(request.intent==='restore-synthetic-empty-library','EXPLICIT_INTENT_REQUIRED');
    demand(prior.mode==='empty-library','MODE_BLOCKED');
    demand(verifyRestorePlanDigest(prior) && prior.executable===false && prior.readyToCommit===false,'PLAN_MODIFIED');
    demand(prior.validation==='verified','VERIFICATION_REQUIRED');
    await this.ports.domain.assertAvailable();await this.ports.domain.assertEmpty();
    demand((await this.ports.planner.revalidate(prior,source,{signal:request.signal})).current,'PLAN_STALE');
    const fresh=await this.ports.planner.analyze(source,prior.planId,{signal:request.signal});cancelled(request.signal);
    demand(fresh.plan.mode==='empty-library' && fresh.plan.conflicts.length===0,'PLAN_BLOCKED');
    if (this.ports.assertPlanReadiness) await this.ports.assertPlanReadiness(fresh.plan, fresh.inspection);
    else demand(fresh.plan.blockers.length===0 && fresh.plan.readiness==='eligible-for-future-empty-library-executor','PLAN_BLOCKED');
    const authorization=Object.freeze({session:crypto.randomUUID()});
    this.authorizations.set(authorization,{source,plan:fresh.plan,inspection:structuredClone(fresh.inspection)});
    return authorization;
  }
  async execute(authorization:object,options:{signal?:AbortSignal}={}) {
    const granted=this.authorizations.get(authorization);demand(granted,'AUTHORIZATION_REQUIRED');
    this.authorizations.delete(authorization); // single-use, including cancellation/failure
    return this.ports.lock('backup-restore-execution',async()=>{
      await this.ports.assertIsolatedDev();cancelled(options.signal);
      demand((await this.journal.list()).every(restoreResolved),'RECOVERY_REQUIRED');
      const {source,plan,inspection:i}=granted;
      await this.ports.domain.assertAvailable();await this.ports.domain.assertEmpty();
      demand((await this.ports.planner.revalidate(plan,source,{signal:options.signal})).current,'PLAN_STALE');
      const operationId=`restore-${crypto.randomUUID()}`;
      const content=restoreContent(i);demand(content,'UNSUPPORTED_VERSION');
      const files:RestoreFileIntent[]=[];
      for(const cover of content.covers) {
        const owner=i.books.find(b=>b.capaLocalPath===cover.archivePath);demand(owner,'INVALID_COVER');
        files.push({...cover,kind:'cover',childId:crypto.randomUUID(),bookUuid:owner.uuid!,
          filename:`cover.${cover.archivePath.split('.').pop()}`,format:cover.archivePath.split('.').pop()!});
      }
      for(const m of content.media) if(m.state==='included') files.push({archivePath:m.archivePath,sizeBytes:m.sizeBytes,sha256:m.sha256,
        childId:crypto.randomUUID(),kind:'media',bookUuid:m.bookUuid,attachmentId:m.id,type:m.type,format:m.format,filename:m.filename});
      let record:RestoreExecutionRecord={version:1,operationId,backupId:content.backupId,sourceVersion:content.sourceVersion,source:i.source!,planDigest:plan.planDigest,
        targetDigest:plan.targetDigest,targetRevision:plan.targetRevision,state:'INTENT_DURABLE',files,receipts:[]};
      const save=async(state:RestoreExecutionRecord['state'])=>{record={...record,state};await this.journal.save(record);};
      await this.ports.checkpoint?.('before-intent');
      await this.journal.start(record);
      try {
        await this.ports.checkpoint?.('after-intent');
        for(const intent of files) {
          cancelled(options.signal);await save('STAGING');await this.ports.checkpoint?.('before-staging');
          const receipt=await this.ports.staging.stage(source,intent,options.signal);
          demand(receipt.intent.childId===intent.childId && receipt.intent.sha256===intent.sha256,'INVALID_RECEIPT');
          // Retain the receipt before subsequent verification can fail.
          record={...record,receipts:[...record.receipts,receipt]};await this.journal.save(record);
          await this.ports.checkpoint?.('after-copy');
          await this.ports.checkpoint?.('before-file-verification');
          await this.ports.staging.verify(receipt,options.signal);
          await this.ports.checkpoint?.('after-file-verification');
        }
        await save('FILES_VERIFIED');await this.ports.checkpoint?.('after-files');
        demand((await this.ports.planner.revalidate(plan,source,{signal:options.signal})).current,'PLAN_STALE');
        await this.ports.domain.assertEmpty();
        for(const receipt of record.receipts) await this.ports.staging.verify(receipt,options.signal);
        cancelled(options.signal);await this.ports.checkpoint?.('before-commit');cancelled(options.signal);
        await save('DOMAIN_COMMITTING');
        cancelled(options.signal);
        // Journey streaming remains cancellable inside its transaction. After the receipt commits, reconcile instead of cancelling.
        const commit=await this.ports.domain.commit(record,i,async point=>{
          if(point==='commit-start'||point==='commit-journey'||point==='commit-journey-verified')cancelled(options.signal);
          await this.ports.checkpoint?.(point);
        });
        await this.ports.checkpoint?.('after-commit');
        record={...record,commit};await save('DOMAIN_COMMITTED');
        return await this.reconcile(record);
      } catch(error) {
        // A lost acknowledgement must be resolved using the atomic domain receipt, never by replaying INSERTs.
        let marker;
        try { marker=await this.ports.domain.marker(operationId); }
        catch { record={...record,state:'NEEDS_REVIEW',error:'COMMIT_OUTCOME_UNKNOWN'};await this.journal.save(record);return record; }
        if(marker) {
          // Do not reenter a failing checkpoint; recovery can finish independently after reopening.
          record={...record,commit:marker,state:'NEEDS_REVIEW',error:'RECONCILIATION_REQUIRED'};
        } else if(options.signal?.aborted) {
          // stage/verify promises have settled before this branch; never acknowledge a pending writer.
          try {await this.ports.domain.assertEmpty();await this.ports.cleanupCancelled?.(record);record=this.cancelledRecord(record);}
          catch {record={...record,state:'NEEDS_REVIEW',error:'CANCELLATION_REQUIRES_REVIEW'};}
        } else record={...record,state:'FAILED',error:error instanceof RestoreExecutionFailure?error.code:'OPERATION_FAILED'};
        await this.journal.save(record);return record;
      }
    });
  }
  private cancelledRecord(record:RestoreExecutionRecord):RestoreExecutionRecord {
    return {...record,state:'CANCELLED',error:'CANCELLED_WITH_FILES_RETAINED',
      cancellation:{version:1,noCommit:true,emptyDomain:true,confirmedAt:Date.now()}};
  }
  /** Precommit interruptions can be ended, not replayed. A real commit is reconciled instead. */
  cancelInterrupted(id:string) {
    return this.ports.lock('backup-restore-execution',async()=>{
      await this.ports.assertIsolatedDev();await this.ports.domain.assertAvailable();
      const record=await this.journal.get(id);demand(record,'OPERATION_NOT_FOUND');
      try {
        if(await this.ports.domain.marker(id))return await this.reconcile(record);
        demand(!record.commit && record.state!=='RECONCILED' && record.state!=='DOMAIN_COMMITTED','COMMIT_RECEIPT_MISSING');
        await this.ports.domain.assertEmpty();
        if(restoreResolved(record))return record;
        await this.ports.cleanupCancelled?.(record);
        const done=this.cancelledRecord(record);await this.journal.save(done);return done;
      } catch {
        const review={...record,state:'NEEDS_REVIEW' as const,error:'CANCELLATION_REQUIRES_REVIEW'};
        await this.journal.save(review);return review;
      }
    });
  }
  private async reconcile(record:RestoreExecutionRecord) {
    const commit=await this.ports.domain.marker(record.operationId);
    demand(commit?.version===1 && commit.operationId===record.operationId && commit.planDigest===record.planDigest
      && (commit.sourceVersion??2)===(record.sourceVersion??2)
      && commit.source.sha256===record.source.sha256 && commit.source.sizeBytes===record.source.sizeBytes,'COMMIT_RECEIPT_MISMATCH');
    demand(record.receipts.length===record.files.length,'INVALID_RECEIPT');
    demand(await stagingDigest(record)===commit.stagingDigest,'INVALID_RECEIPT');
    demand(await restoreCatalogDigest(await this.ports.domain.read())===commit.domainDigest,'COMMITTED_DOMAIN_CHANGED');
    for(const receipt of record.receipts) await this.ports.staging.verify(receipt);
    for(const receipt of record.receipts) await this.ports.staging.reconcile(receipt,commit);
    await this.ports.checkpoint?.('reconciling');
    const done={...record,commit,state:'RECONCILED' as const,error:undefined};await this.journal.save(done);
    return done;
  }
  recover(id:string) {
    return this.ports.lock('backup-restore-execution',async()=>{
      await this.ports.assertIsolatedDev();await this.ports.domain.assertAvailable();
      const record=await this.journal.get(id);demand(record,'OPERATION_NOT_FOUND');
      try {
        const commit=await this.ports.domain.marker(id);
        if(commit) return await this.reconcile(record);
        demand(record.state!=='DOMAIN_COMMITTED' && record.state!=='RECONCILED','COMMIT_RECEIPT_MISSING');
        if(restoreResolved(record)){await this.ports.domain.assertEmpty();return record;}
        const state='INTERRUPTED' as const;
        const retained={...record,state,error:'STAGING_RETAINED_NO_AUTOMATIC_REPLAY'};await this.journal.save(retained);return retained;
      } catch {
        const review={...record,state:'NEEDS_REVIEW' as const,error:'RECOVERY_REQUIRES_REVIEW'};await this.journal.save(review);return review;
      }
    });
  }
}
