import {HYBRID_LIMITS} from '../../../../backupHybrid/contracts';
import {readNativeJourney,inspectHybridFolder} from '../../../../backupHybrid/inspection';
import {Capacitor,registerPlugin} from '@capacitor/core';
import type {SQLiteConnection} from '@capacitor-community/sqlite';
import {CURRENT_DB_VERSION,AsyncMutex,NativeSQLiteDatabaseAdapter,nativeSQLiteRegistry} from '../../../../../database/databaseService';
import type {IDatabaseService} from '../../../../../database/types';
import type {DurableRecordStore} from '../../../../web/IndexedDbStore';
import {BackupV2RestorePlanner} from '../../BackupV2RestorePlanner';
import {restoreContent,ANDROID_RESTORE_LIMITS} from '../../contracts';
import type {BackupV2RestoreInspection,BackupV2RestorePlan,RestoreInspectionOptions} from '../../contracts';
import {NativeRestoreInspection,unwrapRestoreNative,inspectNativeRestoreZip} from '../../android/NativeRestoreInspector';
import {BackupV2RestoreExecutor} from '../BackupV2RestoreExecutor';
import {SqlRestoreDomain} from '../domain';
import {RestoreJournal} from '../journal';
import {demand,cancelled,RestoreExecutionFailure} from '../contracts';
import type {RestoreCommitReceipt,RestoreExecutionRecord,RestoreFileIntent,RestoreStagingReceipt} from '../contracts';
import {inspectRestoredLibrary} from '../inspection';
import {ANDROID_BACKUP_CAPACITY,isAndroidLibraryPackage} from '../../../android/capacity';

export const ANDROID_SYNTHETIC_PACKAGE='com.booknookapp.restoretest';
export const ANDROID_SYNTHETIC_LIMIT=ANDROID_BACKUP_CAPACITY.maxBytes;
const nativeConnections=new Map<string,{connection:Awaited<ReturnType<SQLiteConnection['createConnection']>>;sqlite:SQLiteConnection;references:number}>();
const connectionLifecycle=new AsyncMutex();
const sourceConnections = new WeakMap<IDatabaseService, string>();
/** Only live adapters created from a native-validated target may be reused as export catalogs. */
export function assertNativeRestoreSource(runtime: {targetId: string; db: IDatabaseService}) {
  demand(sourceConnections.get(runtime.db) === runtime.targetId, 'ISOLATION_REQUIRED');
}
type Reply<T>={status:'success';value:T}|{status:'error';code:string};
type Target={targetId:string;lease?:string};
interface Proof {applicationId:string;privateAvailableBytes:number;destinationAvailableBytes?:number|null}
interface Bridge {
  restoreStatus():Promise<Reply<{active:boolean;pending:{targetId:string;record:RestoreExecutionRecord}[]}>>;
  capabilities():Promise<Reply<{enabled:boolean;isolated:boolean;applicationId:string;legacyLifecycle?:boolean}>>;
  prepareTarget(r:Target):Promise<Reply<Proof&{databaseName:string;freshDatabase:boolean}>>;
  assertTarget(r:Target):Promise<Reply<Proof>>;
  authorizeAttempt(r:Target&{sourceToken:string;intent:string}):Promise<Reply<{spaceKnown:boolean;limitBytes:number}>>;
  acquire(r:Target&{recoveryOperationId?:string}):Promise<Reply<{lease:string}>>;
  release(r:Target):Promise<Reply<unknown>>;
  readJournal(r:Target&{operationId?:string;list?:boolean}):Promise<Reply<{record?:RestoreExecutionRecord;records?:RestoreExecutionRecord[]}>>;
  writeJournal(r:Target&{operationId:string;record:unknown}):Promise<Reply<unknown>>;
  stage(r:Target&{operationId:string;childId:string;sourceToken:string}):Promise<Reply<{receipt:RestoreStagingReceipt}>>;
  verifyFile(r:Target&{operationId:string;childId:string}):Promise<Reply<unknown>>;
  reconcileFile(r:Target&{operationId:string;childId:string;link?:unknown}):Promise<Reply<unknown>>;
  cancel(r:{childId:string}):Promise<Reply<unknown>>;
  cleanupCancelled(r:Target&{operationId:string}):Promise<Reply<unknown>>;
}
export const NativeRestoreExecution=registerPlugin<Bridge>('BackupRestoreExecution');
export function nativeExecutionValue<T>(r:Reply<T>):T {if(r.status==='success')return r.value;throw new RestoreExecutionFailure(r.code);}

/** Strict receipt prerequisites in this new native target; never repairs an existing schema. */
export async function validateNativeRestoreSchema(db:IDatabaseService) {
  const rows=await db.query<{name:string;type:string;notnull:number;pk:number}>('PRAGMA table_info(restore_commit_receipts);');
  demand(rows.length===2 && rows[0].name==='operation_id' && rows[0].type.toUpperCase()==='TEXT' && rows[0].pk===1 && rows[0].notnull===1
    && rows[1].name==='receipt_json' && rows[1].type.toUpperCase()==='TEXT' && rows[1].notnull===1,'ATOMIC_MARKER_UNAVAILABLE');
}
/** Unknown external space remains visible in the plan. This is permission for a bounded attempt, not capacity evidence. */
export function validateBoundedNativePlan(plan:BackupV2RestorePlan,i:BackupV2RestoreInspection) {
  demand(plan.mode==='empty-library' && plan.validation==='verified' && i.validation==='verified' && plan.conflicts.length===0,'PLAN_BLOCKED');
  demand(plan.blockers.every(b=>b.code==='UNKNOWN_SPACE') && plan.space.privateBudgetState==='sufficient'
    && plan.space.destinationBudgetState!=='insufficient','PLAN_BLOCKED');
  const content=restoreContent(i);
  demand(plan.source && plan.source.sizeBytes<=ANDROID_BACKUP_CAPACITY.maxZipBytes && plan.totalUncompressedBytes<=((content?.sourceVersion??0)>=3?HYBRID_LIMITS.maxTotalBytes:ANDROID_SYNTHETIC_LIMIT)
    && content && content.fileCount<=ANDROID_BACKUP_CAPACITY.maxFiles,'LIMIT_EXCEEDED');
}

/** No DatabaseService singleton, default connection, production provider, or initialization/migration of an existing database. */
export async function createIsolatedAndroidRestore(targetId:string,checkpoint?:(point:string)=>Promise<void>,environment:'restoretest'|'dev-isolated'='restoretest',sourceMode:'zip'|'hybrid'='zip') {
  demand(__ATTACHMENTS_DEV_BUILD__ && Capacitor.getPlatform()==='android' && Capacitor.isPluginAvailable('BackupRestoreExecution'),'ISOLATION_REQUIRED');
  demand(/^[a-f0-9-]{36}$/.test(targetId),'INVALID_TARGET');
  const base={targetId};let lease:string|undefined;let recoveryOperationId:string|undefined;
  const request=()=>({...base,lease});
  const packageMatches=(id:string)=>environment==='dev-isolated'?isAndroidLibraryPackage(id):id===ANDROID_SYNTHETIC_PACKAGE;
  const databasePrefix=environment==='dev-isolated'?'restore_dev_46_':'restore_synthetic_43b1_';
  const assertIsolatedDev=async()=>{const p=nativeExecutionValue(await NativeRestoreExecution.assertTarget(base));demand(packageMatches(p.applicationId),'ISOLATION_REQUIRED');};
  const proof=nativeExecutionValue(await NativeRestoreExecution.prepareTarget(base));
  demand(packageMatches(proof.applicationId) && proof.databaseName===`${databasePrefix}${targetId.replaceAll('-','')}`,'ISOLATION_REQUIRED');
  const shared=await connectionLifecycle.runExclusive(async()=>{
    let current=nativeConnections.get(proof.databaseName);
    if(!current) {
      // The SDK consistency check closes native connections absent from its own
      // registry. Reconcile orphaned connections only before the first live target;
      // every subsequent target uses this same registry without closing its peers.
      const sqliteConnections=nativeSQLiteRegistry();
      if(nativeConnections.size===0)await sqliteConnections.checkConnectionsConsistency();
      const existing=(await sqliteConnections.isConnection(proof.databaseName,false)).result;
      const connection=existing
        ? await sqliteConnections.retrieveConnection(proof.databaseName,false)
        : await sqliteConnections.createConnection(proof.databaseName,false,'no-encryption',CURRENT_DB_VERSION,false);
      if(!(await connection.isDBOpen()).result)await connection.open();
      await connection.execute('PRAGMA foreign_keys = ON;',false);
      current={connection,sqlite:sqliteConnections,references:0};nativeConnections.set(proof.databaseName,current);
    }
    current.references++;
    return current;
  });
  const db=NativeSQLiteDatabaseAdapter.fromIsolatedConnection(shared.connection);
  await validateNativeRestoreSchema(db);
  sourceConnections.set(db,targetId);
  class NativeDomain extends SqlRestoreDomain {override async assertAvailable(){await assertIsolatedDev();await validateNativeRestoreSchema(db);await super.assertAvailable();}}
  let journeySignal:AbortSignal|undefined;
  const domain=new NativeDomain(db,i=>{demand(i.journeySource,'JOURNEY_SOURCE_REQUIRED');return readNativeJourney(i.journeySource,journeySignal);});
  const journalKey=(key:string)=>{demand(/^backup-restore:v1:restore-[a-f0-9-]{36}$/.test(key),'INVALID_OPERATION');return key.slice('backup-restore:v1:'.length);};
  const records:DurableRecordStore={
    async get<T>(key:string){return nativeExecutionValue(await NativeRestoreExecution.readJournal({...base,operationId:journalKey(key)})).record as T|undefined;},
    async put<T>(key:string,record:T){nativeExecutionValue(await NativeRestoreExecution.writeJournal({...request(),operationId:journalKey(key),record}));},
    async list<T>(prefix:string){demand(prefix==='backup-restore:v1:','INVALID_OPERATION');return nativeExecutionValue(await NativeRestoreExecution.readJournal({...base,list:true})).records as T[];},
    async compareAndSet(){throw new RestoreExecutionFailure('UNSUPPORTED_OPERATION');},
  };
  const journal=new RestoreJournal(records);
  const lock=async<T>(_name:string,work:()=>Promise<T>)=>{
    const grant=nativeExecutionValue(await NativeRestoreExecution.acquire({...base,recoveryOperationId}));lease=grant.lease;
    try{return await work();}finally{try{nativeExecutionValue(await NativeRestoreExecution.release(request()));}finally{lease=undefined;}}
  };
  const operationFor=async(childId:string)=>{
    const rows=await journal.list();const found=rows.filter(r=>r.files.some(f=>f.childId===childId));
    demand(found.length===1,'INVALID_RECEIPT');return found[0].operationId;
  };
  const withCancellation=async<T>(childId:string,signal:AbortSignal|undefined,work:()=>Promise<T>)=>{
    cancelled(signal);let cancellation:Promise<unknown>|undefined;
    const abort=()=>{cancellation=NativeRestoreExecution.cancel({childId}).catch(()=>undefined);};
    signal?.addEventListener('abort',abort,{once:true});
    // Await the native writer even after abort; retain an acknowledged receipt before cancellation.
    try {return await work();}finally{signal?.removeEventListener('abort',abort);await cancellation;}
  };
  const staging={
    async stage(sourceToken:string,intent:RestoreFileIntent,signal?:AbortSignal){return withCancellation(intent.childId,signal,async()=>
      nativeExecutionValue(await NativeRestoreExecution.stage({...request(),operationId:await operationFor(intent.childId),childId:intent.childId,sourceToken})).receipt);},
    async verify(r:RestoreStagingReceipt,signal?:AbortSignal){await withCancellation(r.intent.childId,signal,async()=>{
      nativeExecutionValue(await NativeRestoreExecution.verifyFile({...request(),operationId:await operationFor(r.intent.childId),childId:r.intent.childId}));});},
    async reconcile(r:RestoreStagingReceipt,c:RestoreCommitReceipt){
      const attachmentId=r.intent.attachmentId?c.identities.attachments[r.intent.attachmentId]:undefined;
      nativeExecutionValue(await NativeRestoreExecution.reconcileFile({...request(),operationId:c.operationId,childId:r.intent.childId,
        ...(attachmentId?{link:{attachmentId,bookId:c.identities.books[r.intent.bookUuid],type:r.intent.type,format:r.intent.format}}:{})}));
    },
  };
  const hybridProofs=new Map<string,BackupV2RestoreInspection>();
  const inspect=async(source:string,options:RestoreInspectionOptions)=>{
    if(sourceMode!=='hybrid')return inspectNativeRestoreZip(source,{...options,isolatedLegacy:nativeExecutionValue(await NativeRestoreExecution.capabilities()).legacyLifecycle===true});
    const previous=hybridProofs.get(source);
    // Verify external bytes once per execution context. Later checks freshly bind marker + data ZIP + folder inventory;
    // every managed copy is hashed at ingress and readback before SQL. No repeated multi-GiB source pass per planner call.
    const fresh=await inspectHybridFolder(source,{...options,...(previous?{complete:false}:{})});
    if(previous&&fresh.format==='hybrid'&&fresh.validation==='not-verified'&&fresh.source?.sha256===previous.source?.sha256)
      return {...fresh,validation:'verified' as const,verifiedEntries:previous.verifiedEntries};
    if(fresh.validation==='verified')hybridProofs.set(source,fresh);
    return fresh;
  };
  const plannerCore=new BackupV2RestorePlanner({catalog:{read:()=>domain.read()},inspect,capabilities:async()=>{
    const p=nativeExecutionValue(await NativeRestoreExecution.assertTarget(base));
    return {platform:'android' as const,randomAccess:true,incrementalSha256:true,destinationAccessible:true,stagingSupported:true,cacheRequired:true,
      maxEntryBytes:sourceMode==='hybrid'?HYBRID_LIMITS.maxEntryBytes:ANDROID_RESTORE_LIMITS.maxEntryBytes,maxTotalBytes:sourceMode==='hybrid'?HYBRID_LIMITS.maxTotalBytes:ANDROID_RESTORE_LIMITS.maxTotalBytes,
      privateAvailableBytes:p.privateAvailableBytes,destinationAvailableBytes:p.destinationAvailableBytes??null};
  }});
  let consentSource:string|undefined;
  const planner={
    inspect:plannerCore.inspect.bind(plannerCore),
    analyze:(...args:Parameters<typeof plannerCore.analyze>)=>lock('backup-restore-planning',()=>plannerCore.analyze(...args)),
    revalidate:(...args:Parameters<typeof plannerCore.revalidate>)=>lock('backup-restore-planning',()=>plannerCore.revalidate(...args)),
  };
  const executor=new BackupV2RestoreExecutor({planner:plannerCore,domain,staging,lock,authorizeLock:work=>lock('backup-restore-authorization',work),assertIsolatedDev,checkpoint,
    ...(sourceMode==='hybrid'?{cleanupCancelled:async(record:RestoreExecutionRecord)=>{nativeExecutionValue(await NativeRestoreExecution.cleanupCancelled({...request(),operationId:record.operationId}));}}:{}),
    assertPlanReadiness:async(plan,i)=>{validateBoundedNativePlan(plan,i);demand(consentSource,'EXPLICIT_INTENT_REQUIRED');
      nativeExecutionValue(await NativeRestoreExecution.authorizeAttempt({...base,sourceToken:consentSource,
        intent:'allow-bounded-synthetic-attempt-with-unknown-saf-space'}));}},journal);
  let closed=false;
  return {targetId,db,domain,journal,planner,executor,
    select:()=>NativeRestoreInspection.selectSource({interaction:'user-initiated'}).then(unwrapRestoreNative),
    async authorize(source:string,plan:BackupV2RestorePlan,intent:'allow-bounded-synthetic-attempt-with-unknown-saf-space',signal?:AbortSignal){
      demand(intent==='allow-bounded-synthetic-attempt-with-unknown-saf-space','EXPLICIT_INTENT_REQUIRED');consentSource=source;journeySignal=signal;
      try{return await executor.authorize(source,plan,{intent:'restore-synthetic-empty-library',signal});}finally{consentSource=undefined;}
    },
    async cancelInterrupted(id:string){recoveryOperationId=id;try{return await executor.cancelInterrupted(id);}finally{recoveryOperationId=undefined;}},
    async recover(id:string){recoveryOperationId=id;try{return await executor.recover(id);}finally{recoveryOperationId=undefined;}},
    async inspectLibrary(readCover:(r:RestoreStagingReceipt)=>Promise<Blob>){
      const rows=await journal.list();
      recoveryOperationId=rows.length===1?rows[0].operationId:undefined;
      try{return await lock('backup-restore-inspection',()=>inspectRestoredLibrary({domain,journal,verify:r=>staging.verify(r),readCover}));}
      finally{recoveryOperationId=undefined;}
    },
    async close(){if(closed)return;closed=true;sourceConnections.delete(db);await connectionLifecycle.runExclusive(async()=>{
      const current=nativeConnections.get(proof.databaseName);if(!current)return;
      current.references--;if(current.references===0){nativeConnections.delete(proof.databaseName);await db.close();await current.sqlite.closeConnection(proof.databaseName,false);}
    });},
  };
}
