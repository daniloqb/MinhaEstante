import {beforeEach,describe,expect,it,vi} from 'vitest';

const fake=vi.hoisted(()=>({
  applicationId:'com.booknookapp.restoretest',
  databases:new Map<string,boolean>(),
  consistency:vi.fn(),create:vi.fn(),close:vi.fn(),
}));
vi.mock('@capacitor/core',async importOriginal=>{
  const actual=await importOriginal<typeof import('@capacitor/core')>();
  return {...actual,Capacitor:{...actual.Capacitor,getPlatform:()=> 'android',isPluginAvailable:()=>true},
    registerPlugin:(name:string)=>name==='BackupRestoreExecution'?{
      capabilities:async()=>({status:'success',value:{legacyLifecycle:true}}),
      prepareTarget:async({targetId}:{targetId:string})=>({status:'success',value:{applicationId:fake.applicationId,
        databaseName:`${fake.applicationId==='com.booknookapp.restoretest'?'restore_synthetic_43b1_':'restore_dev_46_'}${targetId.replaceAll('-','')}`}}),
    }:actual.registerPlugin(name)};
});
vi.mock('@capacitor-community/sqlite',async importOriginal=>{
  const actual=await importOriginal<typeof import('@capacitor-community/sqlite')>();
  const available=(name:string)=>{if(!fake.databases.has(name))throw Error('Connection unavailable');};
  return {...actual,CapacitorSQLite:{
    // Preserve the native plugin's relevant behavior; exercise the real SDK registry.
    checkConnectionsConsistency:async({dbNames}:{dbNames:string[]})=>{
      fake.consistency(dbNames);
      if(!dbNames.length){fake.databases.clear();return{result:false};}
      return{result:dbNames.every(name=>fake.databases.has(name))};
    },
    createConnection:async({database}:{database:string})=>{
      if(fake.databases.has(database))throw Error('Duplicate connection');
      fake.create(database);fake.databases.set(database,false);
    },
    open:async({database}:{database:string})=>{available(database);fake.databases.set(database,true);},
    isDBOpen:async({database}:{database:string})=>{available(database);return{result:fake.databases.get(database)};},
    execute:async({database}:{database:string})=>{available(database);return{changes:{changes:0}};},
    query:async({database,statement}:{database:string;statement:string})=>{
      available(database);
      return{values:statement.startsWith('PRAGMA')?[
        {name:'operation_id',type:'TEXT',notnull:1,pk:1},
        {name:'receipt_json',type:'TEXT',notnull:1,pk:0},
      ]:[{database}]};
    },
    close:async({database}:{database:string})=>{available(database);fake.databases.set(database,false);},
    closeConnection:async({database}:{database:string})=>{available(database);fake.close(database);fake.databases.delete(database);},
  }};
});

const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
beforeEach(()=>{vi.resetModules();vi.stubGlobal('__ATTACHMENTS_DEV_BUILD__',true);fake.applicationId='com.booknookapp.restoretest';fake.databases.clear();vi.clearAllMocks();});
describe('synthetic Android connection lifecycle (real SDK, simulated native plugin)',()=>{
  it.each(['com.booknookapp.homolog','com.booknookapp'])('resolves %s through the same owned SQLite contracts and rejects foreign identity',async(applicationId)=>{
    fake.applicationId=applicationId;
    const {createIsolatedAndroidRestore}=await import('../services/storage/backupV2/restore/execution/android/runtime');
    const runtime=await createIsolatedAndroidRestore(A,undefined,'dev-isolated');
    try {expect(fake.create).toHaveBeenCalledWith(`restore_dev_46_${A.replaceAll('-','')}`);expect(await runtime.db.query('SELECT database')).toHaveLength(1);
      expect(runtime).not.toHaveProperty('withEmptyTarget');}
    finally {await runtime.close();}
    fake.applicationId='com.foreign.app';
    await expect(createIsolatedAndroidRestore(B,undefined,'dev-isolated')).rejects.toMatchObject({code:'ISOLATION_REQUIRED'});
    expect(fake.databases.size).toBe(0);
  });
  it('keeps the active DEV connection in the same SDK registry when opening an isolated catalog',async()=>{
    const {nativeSQLiteRegistry}=await import('../services/database/databaseService');
    const sdk=nativeSQLiteRegistry(),active=await sdk.createConnection('minha_estante_db',false,'no-encryption',2,false);await active.open();
    const {createIsolatedAndroidRestore}=await import('../services/storage/backupV2/restore/execution/android/runtime');
    const isolated=await createIsolatedAndroidRestore(A);
    try {expect((await active.query('SELECT database')).values).toHaveLength(1);await isolated.close();expect((await active.query('SELECT database')).values).toHaveLength(1);}
    finally {await isolated.close();await active.close();await sdk.closeConnection('minha_estante_db',false);}
    expect(fake.databases.size).toBe(0);
  });
  it('keeps the displayed catalog readable while opening and closing another export source',async()=>{
    const {createIsolatedAndroidRestore,assertNativeRestoreSource}=await import('../services/storage/backupV2/restore/execution/android/runtime');
    const a=await createIsolatedAndroidRestore(A),b=await createIsolatedAndroidRestore(B);
    try{
      expect(await a.db.query('SELECT database')).toHaveLength(1);
      expect(await b.db.query('SELECT database')).toHaveLength(1);
      await b.close();
      expect(await a.db.query('SELECT database')).toHaveLength(1);
      expect(()=>assertNativeRestoreSource(b)).toThrow('ISOLATION_REQUIRED');
      expect(()=>assertNativeRestoreSource(a)).not.toThrow();
      expect(fake.consistency).toHaveBeenCalledOnce();
    }finally{await b.close();await a.close();}
    expect(fake.databases.size).toBe(0);
  });
  it('serializes concurrent opens and closes without losing a live reference',async()=>{
    const {createIsolatedAndroidRestore}=await import('../services/storage/backupV2/restore/execution/android/runtime');
    const [a,anotherA,b]=await Promise.all([createIsolatedAndroidRestore(A),createIsolatedAndroidRestore(A),createIsolatedAndroidRestore(B)]);
    try{
      expect(fake.create).toHaveBeenCalledTimes(2);
      await Promise.all([a.close(),b.close()]);
      expect(await anotherA.db.query('SELECT database')).toHaveLength(1);
      expect(fake.databases.size).toBe(1);
      expect(fake.consistency).toHaveBeenCalledOnce();
    }finally{await a.close();await anotherA.close();await b.close();}
    expect(fake.close).toHaveBeenCalledTimes(2);
    expect(fake.databases.size).toBe(0);
  });
  it('shares the transaction mutex between adapters of the same physical connection',async()=>{
    const {NativeSQLiteDatabaseAdapter}=await import('../services/database/databaseService');
    const events:string[]=[];let release!:()=>void;
    const connection={beginTransaction:async()=>{events.push('begin');},commitTransaction:async()=>{events.push('commit');},
      isTransactionActive:async()=>({result:true}),rollbackTransaction:async()=>{},query:async()=>{events.push('query');return{values:[{id:1}]};}};
    const a=NativeSQLiteDatabaseAdapter.fromIsolatedConnection(connection as any),b=NativeSQLiteDatabaseAdapter.fromIsolatedConnection(connection as any);
    const transaction=a.readInSnapshot(async tx=>{await new Promise<void>(resolve=>{release=resolve;});return tx.query('SELECT id');});
    await vi.waitFor(()=>expect(events).toEqual(['begin']));
    const queued=b.query('SELECT id');await Promise.resolve();expect(events).toEqual(['begin']);
    release();await transaction;await queued;expect(events).toEqual(['begin','query','commit','query']);
  });

});
