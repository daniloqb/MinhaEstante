import {describe,it,expect,vi} from 'vitest';
import {validateNativeRestoreSchema,validateBoundedNativePlan,nativeExecutionValue} from '../services/storage/backupV2/restore/execution/android/runtime';
import {NativeSQLiteDatabaseAdapter} from '../services/database/databaseService';
import {TransactionalSqliteTestDatabase} from './helpers/TransactionalSqliteTestDatabase';
import {ISOLATED_RESTORE_MARKER_SCHEMA,SqlRestoreDomain} from '../services/storage/backupV2/restore/execution/domain';
import {BackupV2RestorePlanner} from '../services/storage/backupV2/restore/BackupV2RestorePlanner';
import {restoreCapabilities,syntheticRestoreFixture,emptyCatalog} from './helpers/syntheticRestoreBackup';
import {inspectRestoreZip} from '../services/storage/backupV2/restore/inspectZip';
import type {BackupV2RestorePlan} from '../services/storage/backupV2/restore/contracts';
import {ANDROID_BACKUP_CAPACITY} from '../services/storage/backupV2/android/capacity';

async function plan(destinationAvailableBytes:number|null=null){
  const fixture=await syntheticRestoreFixture(),zip=await fixture.zip();
  const planner=new BackupV2RestorePlanner({catalog:{read:async()=>emptyCatalog()},inspect:inspectRestoreZip,
    capabilities:async()=>({...restoreCapabilities(),platform:'android',cacheRequired:true,destinationAvailableBytes})});
  return planner.analyze(zip,'native-policy');
}
describe('4.3B.1 native composition prerequisites (desktop SQLite and bridge doubles)',()=>{
  it.each(['absent','wrong-type','nullable','missing-pk','extra-column'])('rejects %s receipt schema without repairing it',async variant=>{
    const db=new TransactionalSqliteTestDatabase();
    try{
      const definitions:Record<string,string>={
        'wrong-type':'operation_id INTEGER PRIMARY KEY NOT NULL, receipt_json TEXT NOT NULL',
        nullable:'operation_id TEXT PRIMARY KEY NOT NULL, receipt_json TEXT',
        'missing-pk':'operation_id TEXT NOT NULL, receipt_json TEXT NOT NULL',
        'extra-column':'operation_id TEXT PRIMARY KEY NOT NULL, receipt_json TEXT NOT NULL, other TEXT',
      };
      if(variant!=='absent')db.sql.exec(`CREATE TABLE restore_commit_receipts (${definitions[variant]});`);
      const before=db.sql.prepare("SELECT sql FROM sqlite_master WHERE name='restore_commit_receipts'").all();
      await expect(validateNativeRestoreSchema(db)).rejects.toMatchObject({code:'ATOMIC_MARKER_UNAVAILABLE'});
      expect(db.sql.prepare("SELECT sql FROM sqlite_master WHERE name='restore_commit_receipts'").all()).toEqual(before);
    }finally{await db.close();}
  });
  it('accepts the exact existing SQL receipt contract and global empty table check',async()=>{
    const db=new TransactionalSqliteTestDatabase();try{
      db.sql.exec(ISOLATED_RESTORE_MARKER_SCHEMA);await validateNativeRestoreSchema(db);await new SqlRestoreDomain(db).assertEmpty();
      db.sql.exec("PRAGMA foreign_keys=OFF; INSERT INTO reading_sessions (id,book_id,status,started_at,updated_at) VALUES ('orphan',99,'completed',1,2)");
      await expect(new SqlRestoreDomain(db).assertEmpty()).rejects.toMatchObject({code:'TARGET_NOT_EMPTY'});
    }finally{await db.close();}
  });
  it('retains UNKNOWN_SPACE and requires independent explicit consent at runtime',async()=>{
    const {plan:p,inspection}=await plan();expect(p.blockers.some(b=>b.code==='UNKNOWN_SPACE')).toBe(true);
    expect(p.space.destinationBudgetState).toBe('unknown');validateBoundedNativePlan(p,inspection);
    expect(p.executable).toBe(false);expect(p.readyToCommit).toBe(false);expect(p.readiness).toBe('blocked');
  });
  it('allows known sufficient capacity but never permits known insufficient capacity',async()=>{
    const sufficient=await plan(1024**3);validateBoundedNativePlan(sufficient.plan,sufficient.inspection);
    const insufficient=await plan(0);expect(()=>validateBoundedNativePlan(insufficient.plan,insufficient.inspection)).toThrow('PLAN_BLOCKED');
  });
  it.each(['size','total','conflict','policy','private'])('rejects %s beyond bounded-attempt policy',async variant=>{
    const {plan:p,inspection}=await plan();
    const changed:BackupV2RestorePlan={...p,...({size:{source:{...p.source!,sizeBytes:ANDROID_BACKUP_CAPACITY.maxZipBytes+1}},total:{totalUncompressedBytes:ANDROID_BACKUP_CAPACITY.maxBytes+1},
      conflict:{conflicts:[{}] as never},policy:{blockers:[{code:'POLICY_NOT_IMPLEMENTED',at:'mode'}]},
      private:{space:{...p.space,privateBudgetState:'insufficient'}}}[variant] as Partial<BackupV2RestorePlan>)};
    expect(()=>validateBoundedNativePlan(changed,inspection)).toThrow();
  });
  it('keeps provider error details out of portable failures',()=>{
    expect(()=>nativeExecutionValue({status:'error',code:'IO_FAILED'})).toThrow('IO_FAILED');
  });
  it('queues unrelated writes, reads and transactions outside the isolated transaction context',async()=>{
    let release!:()=>void;const pending=new Promise<void>(r=>release=r),events:string[]=[];
    const connection={beginTransaction:async()=>{events.push('begin');},isTransactionActive:async()=>({result:true}),commitTransaction:async()=>{events.push('commit');},
      rollbackTransaction:async()=>{},execute:async()=>{events.push('scoped-write');return{};},run:async()=>{events.push('write');return{};},query:async()=>{events.push('read');return{values:[]};}};
    const db=NativeSQLiteDatabaseAdapter.fromIsolatedConnection(connection as never);
    const first=db.runIsolatedInTransaction(async tx=>{events.push('entered');await pending;await tx!.execute('INSERT',[]);});
    await vi.waitFor(()=>expect(events).toContain('entered'));
    const write=db.execute('INSERT',[1]),read=db.query('SELECT'),second=db.runInTransaction(async()=>{events.push('other');});
    await Promise.resolve();expect(events).toEqual(['begin','entered']);release();await Promise.all([first,write,read,second]);
    expect(events.indexOf('other')).toBeGreaterThan(events.indexOf('commit'));expect(events.indexOf('read')).toBeGreaterThan(events.indexOf('commit'));
  });
});
