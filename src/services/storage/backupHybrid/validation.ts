import {validateJourneyDescriptor,stableJson} from './journey/codec';
import type {BackupCompletion} from './contracts';
import {HYBRID_LIMITS,completionTuple,hybridDataFiles} from './contracts';
import {digestBlob} from '../backupV2/export/prepare';
import {validateHybridManifest,validateBackupReadingData,hybridMediaPath,isBackupLogicalId,validateBackupFileIntegrity} from '../backupV2/validation';
import {requireRestore,requireValid,parseRestoreJson,validateRestoreBooks,validateRestoreInventory} from '../backupV2/restore/validation';
import type {BackupV2RestoreInspection,RestoreInspectionEvidence} from '../backupV2/restore/contracts';
import type {BackupArchiveFile} from '../backupV2/contracts';

function exact(value:any,keys:string[]){requireRestore(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&Object.keys(value).every(k=>keys.includes(k)),'INVALID_MANIFEST','completion');}
function descriptor(value:any,max:number){requireRestore(Number.isSafeInteger(value.sizeBytes)&&value.sizeBytes>0&&value.sizeBytes<=max&&/^[a-f0-9]{64}$/.test(value.sha256),'INVALID_SIZE','completion.file');}
export async function validateCompletion(value:unknown):Promise<BackupCompletion>{
 const c=value as BackupCompletion;
 exact(c,['format','formatVersion','backupId','createdAt','data','files','setSha256',...(c.formatVersion===4?['journey']:[])]);
 if(c.formatVersion===4)validateJourneyDescriptor(c.journey);
 requireRestore(c.format==='minhaestante-backup'&&(c.formatVersion===3||c.formatVersion===4),'UNSUPPORTED_VERSION','formatVersion');
 requireRestore(isBackupLogicalId(c.backupId)&&typeof c.createdAt==='string'&&Number.isFinite(Date.parse(c.createdAt))&&new Date(c.createdAt).toISOString()===c.createdAt,'INVALID_MANIFEST','completion');
 exact(c.data,['relativePath','sizeBytes','sha256']);requireRestore(c.data.relativePath==='dados.zip','INVALID_PATH','completion.data');descriptor(c.data,HYBRID_LIMITS.maxZipBytes);
 requireRestore(Array.isArray(c.files)&&c.files.length<=HYBRID_LIMITS.maxEntries,'LIMIT_EXCEEDED','completion.files');
 const ids=new Set<string>(),paths=new Map<string,string>();let total=c.data.sizeBytes;
 for(const f of c.files){exact(f,['id','relativePath','sizeBytes','sha256','type','format','bookUuid']);descriptor(f,HYBRID_LIMITS.maxEntryBytes);
  requireRestore(isBackupLogicalId(f.id)&&isBackupLogicalId(f.bookUuid)&&!ids.has(f.id),'DUPLICATE_ENTRY','completion.files');ids.add(f.id);
  requireRestore(f.relativePath===hybridMediaPath(f.id,f.type,f.format as never,f.sha256),'INVALID_PATH','completion.path');
  const key=`${f.sizeBytes}:${f.sha256}:${f.type}:${f.format}`;
  requireRestore(!paths.has(f.relativePath)||paths.get(f.relativePath)===key,'DUPLICATE_ENTRY','completion.path');
  if(!paths.has(f.relativePath))total+=f.sizeBytes;paths.set(f.relativePath,key);
 }
 requireRestore(Number.isSafeInteger(total)&&total<=HYBRID_LIMITS.maxTotalBytes,'LIMIT_EXCEEDED','completion.total');
 requireRestore(await digestBlob(new Blob([completionTuple(c)]))===c.setSha256,'INTEGRITY_MISMATCH','completion.set');return c;
}
export interface HybridEvidence {zip:RestoreInspectionEvidence;completion:BackupCompletion;external:readonly BackupArchiveFile[];markerVerified:boolean;journeyVerified?:boolean}
/** No v1/v2 dispatch or conversion. ZIP inventory contains only metadata/covers. */
export async function validateHybridEvidence(e:HybridEvidence):Promise<BackupV2RestoreInspection>{
 const c=await validateCompletion(e.completion);requireRestore(e.markerVerified,'INTEGRITY_MISMATCH','completion.readback');
 requireRestore(e.zip.source.sha256===c.data.sha256&&e.zip.source.sizeBytes===c.data.sizeBytes,'INTEGRITY_MISMATCH','data');
 const limits={...HYBRID_LIMITS,maxEntryBytes:HYBRID_LIMITS.maxZipBytes,maxTotalBytes:101*1024**2};
 validateRestoreInventory(e.zip.inventory,limits);
 const books=validateRestoreBooks(parseRestoreJson(e.zip.json['books.json'],limits),limits),uuids=books.map(b=>b.uuid!);
 const manifest=requireValid(validateHybridManifest(parseRestoreJson(e.zip.json['manifest.json'],limits),uuids,HYBRID_LIMITS));
 requireRestore(manifest.backupId===c.backupId&&manifest.createdAt===c.createdAt&&manifest.formatVersion===c.formatVersion,'INTEGRITY_MISMATCH','completion.identity');
 if(c.formatVersion===4){requireRestore(stableJson(manifest.journey)===stableJson(c.journey),'INTEGRITY_MISMATCH','journey');if(e.zip.complete)requireRestore(e.journeyVerified===true,'INTEGRITY_MISMATCH','journey.files');}
 const reading=requireValid(validateBackupReadingData(parseRestoreJson(e.zip.json['reading.json'],limits),manifest,uuids,HYBRID_LIMITS));
 for(const s of reading.sessions)requireRestore(s.updatedAt>=s.startedAt&&(s.completedAt==null||s.completedAt>=s.startedAt)&&(s.abandonedAt==null||s.abandonedAt>=s.startedAt),'INVALID_MANIFEST','sessions.dates');
 const expected=new Map(hybridDataFiles(manifest).map(f=>[f.archivePath,f]));
 requireRestore(e.zip.inventory.length===expected.size+1&&e.zip.inventory.every(f=>f.kind==='file'&&(f.rawPath==='manifest.json'||expected.has(f.rawPath))),'UNEXPECTED_ENTRY','data.inventory');
 requireRestore(e.zip.entries.length===expected.size+1&&new Set(e.zip.entries.map(f=>f.archivePath)).size===expected.size+1,'DUPLICATE_ENTRY','data.entries');
 requireRestore(e.zip.entries.find(f=>f.archivePath==='manifest.json')?.crcVerified,'INTEGRITY_MISMATCH','manifest.crc');
 const used=new Set(books.flatMap(b=>b.capaLocalPath?[b.capaLocalPath]:[]));requireRestore(used.size===manifest.covers.length&&manifest.covers.every(f=>used.has(f.archivePath)),'INVALID_REFERENCE','covers');
 for(const file of expected.values()){const actual=e.zip.entries.find(f=>f.archivePath===file.archivePath);requireRestore(actual?.crcVerified&&actual.payloadSignatureVerified,'INTEGRITY_MISMATCH','data.entry');requireValid(validateBackupFileIntegrity(file,{...actual!,checksum:{algorithm:'sha256',value:actual!.sha256}}));}
 const included=manifest.media.filter(m=>m.state==='included');
 requireRestore(c.files.length===included.length&&included.every(m=>c.files.some(f=>f.id===m.id&&f.bookUuid===m.bookUuid&&f.type===m.type&&f.format===m.format&&f.relativePath===m.archivePath&&f.sizeBytes===m.sizeBytes&&f.sha256===m.sha256)),'INTEGRITY_MISMATCH','completion.references');
 const unique=new Map(included.map(m=>[m.archivePath,m]));
 if(e.zip.complete){requireRestore(e.external.length===unique.size&&new Set(e.external.map(f=>f.archivePath)).size===unique.size,'MISSING_ENTRY','external');
  for(const file of unique.values()){const actual=e.external.find(f=>f.archivePath===file.archivePath);requireRestore(actual,'MISSING_ENTRY','external');requireValid(validateBackupFileIntegrity(file,{...actual!,checksum:{algorithm:'sha256',value:actual!.sha256}}));}}
 return {format:'hybrid',validation:e.zip.complete?'verified':'not-verified',source:{sizeBytes:c.data.sizeBytes,sha256:c.setSha256},zip64:e.zip.zip64,manifest,books,reading,issues:[],verifiedEntries:[...expected.values(),...e.external]};
}
