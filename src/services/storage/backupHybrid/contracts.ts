import type {HybridManifest,BackupArchiveFile} from '../backupV2/contracts';
import type {PreparedExport} from '../backupV2/export/types';
import {DEFAULT_BACKUP_LIMITS} from '../backupV2/contracts';

/** Policy ceilings, not promises about the space/provider/device. All counters fit JS integers and native Long. */
export const HYBRID_LIMITS=Object.freeze({...DEFAULT_BACKUP_LIMITS,maxZipBytes:104*1024**2,maxJsonBytes:1024**2,maxCoverBytes:2*1024**2,maxManifestBytes:1024**2,maxEntries:1024,maxEntryBytes:8*1024**3,maxTotalBytes:64*1024**3,maxProcessingMs:24*60*60*1000});
export interface PreparedHybrid extends Omit<PreparedExport,'manifest'> {manifest:HybridManifest}
export interface CompletionFile {id:string;relativePath:string;sizeBytes:number;sha256:string;type:'ebook'|'audiobook';format:string;bookUuid:string}
export interface BackupCompletion {
 format:'minhaestante-backup';formatVersion:3|4;journey?:import('./journey/contracts').JourneyDescriptor;backupId:string;createdAt:string;
 data:{relativePath:'dados.zip';sizeBytes:number;sha256:string};files:CompletionFile[];setSha256:string;
}
export const hybridDataFiles=(m:HybridManifest):readonly BackupArchiveFile[]=>[m.bibliography,m.reading,...m.covers];
/** Fixed tuple encoding: ASCII identifiers/paths, integer sizes, UTF-8, no locale-dependent key sorting. */
export function completionTuple(c:Omit<BackupCompletion,'setSha256'>|BackupCompletion){return JSON.stringify([c.format,c.formatVersion,c.backupId,c.createdAt,
 [c.data.relativePath,c.data.sizeBytes,c.data.sha256], [...c.files].sort((a,b)=>a.relativePath<b.relativePath?-1:a.relativePath>b.relativePath?1:a.id<b.id?-1:a.id>b.id?1:0)
 .map(f=>[f.id,f.relativePath,f.sizeBytes,f.sha256,f.type,f.format,f.bookUuid]), ...(c.formatVersion===4?[journeyTuple(c.journey!)]:[])]);
}
export function journeyTuple(j:import('./journey/contracts').JourneyDescriptor){return [j.archivePath,j.sizeBytes,j.sha256,j.entries,j.entryBooks,j.entryLinks,j.contentSha256,j.parts,j.totalBytes];}
