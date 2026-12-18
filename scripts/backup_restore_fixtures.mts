/** Fresh synthetic archives only. No personal library/provider initialization. */
import { mkdir, writeFile, readdir, readFile, lstat } from 'node:fs/promises';
import { createWriteStream, openAsBlob } from 'node:fs';
import { Writable } from 'node:stream';
import path from 'node:path';
import { syntheticProofInput } from '../src/services/storage/backupV2/experimental/syntheticDataset';
import { writeBackupZip } from '../src/services/storage/backupV2/zip/streamingZip';
import { inspectRestoreZip } from '../src/services/storage/backupV2/restore/inspectZip';
import { createRestorePlan } from '../src/services/storage/backupV2/restore/planning';
import { WEB_RESTORE_LIMITS } from '../src/services/storage/backupV2/restore/contracts';
const [mode,root]=process.argv.slice(2);
if(!root || !/^\/tmp\/minhaestante-4-3a-[a-z0-9-]+$/.test(root))throw Error('Exclusive synthetic restore root required');
if(mode==='prepare') {
  await mkdir(root); await writeFile(path.join(root,'synthetic-restore-root.json'),JSON.stringify({version:1,synthetic:true}));
  for(const [name,padding,zip64] of [['web-small.zip',0,false],['web-zip64.zip',0,true],['web-streaming.zip',8*1024**2,false]] as const) {
    await writeBackupZip(await syntheticProofInput(padding),Writable.toWeb(createWriteStream(path.join(root,name),{flags:'wx'})) as WritableStream<Uint8Array>,{forceZip64:zip64,level:0});
  }
  console.log('Prepared 3 fresh synthetic ZIP fixtures');
} else if(mode==='verify') {
  if((await lstat(root)).isSymbolicLink() || !JSON.parse(await readFile(path.join(root,'synthetic-restore-root.json'),'utf8')).synthetic)throw Error('Invalid synthetic root');
  const reports=[];
  const files=await readdir(root);
  const groups=[{root,files:['web-small.zip','web-zip64.zip','web-streaming.zip',...files.filter(n=>/^kotlin-(store|deflate)\.zip$/.test(n))]}];
  // Fresh browser exports are opt-in; never assume a historical /tmp directory still exists.
  const external=process.env.BACKUP_EXPORT_ARTIFACT_ROOT;
  if(external) {
    if(!/^\/tmp\/minhaestante-4-2b-[a-z0-9-]+$/.test(external) || (await lstat(external)).isSymbolicLink()
      || !JSON.parse(await readFile(path.join(external,'synthetic-export-root.json'),'utf8')).synthetic)throw Error('Invalid synthetic export root');
    groups.push({root:external,files:(await readdir(external)).filter(n=>/^backup-[a-f0-9-]{36}\.zip$/.test(n))});
  }
  for(const group of groups)for(const name of group.files) {
    const inspection=await inspectRestoreZip(await openAsBlob(path.join(group.root,name)));
    if(inspection.validation!=='verified')throw Error(`Synthetic inspection failed: ${inspection.issues[0]?.code}`);
    const plan=await createRestorePlan({planId:'fixture-plan',inspection,target:{books:[],attachments:[],positions:[],sessions:[],progress:[]},capabilities:{
      platform:'web',randomAccess:true,incrementalSha256:true,destinationAccessible:true,stagingSupported:true,maxEntryBytes:WEB_RESTORE_LIMITS.maxEntryBytes,
      maxTotalBytes:WEB_RESTORE_LIMITS.maxTotalBytes,cacheRequired:false,privateAvailableBytes:1024**3,destinationAvailableBytes:1024**3}});
    reports.push({name,status:inspection.validation,counts:plan.counts,readiness:plan.readiness,entries:inspection.verifiedEntries});
  }
  // Cross-check the native observations with the descriptors validated by the Web inspector.
  if(files.includes('kotlin-restore-read.json')) {
    const native=JSON.parse(await readFile(path.join(root,'kotlin-restore-read.json'),'utf8')) as {name:string;entries:{archivePath:string;sizeBytes:number;sha256:string}[]}[];
    for(const report of native) {
      const web=reports.find(r=>r.name===report.name);if(!web)throw Error('Missing Web verification');
      for(const expected of web.entries) {
        const observed=report.entries.find(e=>e.archivePath===expected.archivePath);
        if(!observed || observed.sizeBytes!==expected.sizeBytes || observed.sha256!==expected.sha256)throw Error('Kotlin/Web integrity mismatch');
      }
    }
  }
  await writeFile(path.join(root,'web-restore-verification.json'),JSON.stringify(reports,null,2));
  console.log(JSON.stringify({verifiedArchives:reports.length,executablePlans:0}));
} else throw Error('Use prepare or verify');
