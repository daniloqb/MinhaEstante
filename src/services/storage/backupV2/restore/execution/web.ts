import { BlobReader,ZipReader,configure } from '@zip.js/zip.js';
import type { AttachmentFormat } from '../../../../../types/digitalMedia';
import type { OpfsFiles } from '../../../digital/web/OpfsFiles';
import { WebOpfsStorageProvider } from '../../../digital/web/WebOpfsStorageProvider';
import { DigitalFileStorageService } from '../../../digital/DigitalFileStorageService';
import { digestBlob } from '../../export/prepare';
import { validateRestorePayloadSignature } from '../validation';
import type { RestoreCommitReceipt,RestoreFileIntent,RestoreStaging,RestoreStagingReceipt } from './contracts';
import { cancelled,demand,RestoreExecutionFailure } from './contracts';
import type { StorageResult } from '../../../digital/contracts';
function unwrap<T>(r:StorageResult<T>):T {
  if(r.status==='success')return r.value;
  throw new RestoreExecutionFailure(r.status==='error'?r.error.code:'CANCELLED');
}
/** Completion is published only AFTER the codec's CRC/signature acknowledgement. One chunk in flight. */
export async function openRestoreZipEntry(blob:Blob,path:string,signal?:AbortSignal):Promise<ReadableStream<Uint8Array>> {
  cancelled(signal);configure({chunkSize:65536,useWebWorkers:false});
  const zip=new ZipReader(new BlobReader(blob),{strictness:'strict',checkSignature:true,useWebWorkers:false});
  try {
    const entries=await zip.getEntries(),entry=entries.find(e=>e.filename===path);
    demand(entry&&!entry.directory&&entry.getData,'MISSING_ENTRY');
    const pipe=new TransformStream<Uint8Array,Uint8Array>(),writer=pipe.writable.getWriter();
    void entry.getData(new WritableStream<Uint8Array>({write:chunk=>writer.write(chunk)}),
      {signal,strictness:'strict',checkSignature:true,checkOverlappingEntry:true,useWebWorkers:false})
      .then(()=>writer.close(),()=>writer.abort(new RestoreExecutionFailure('ZIP_READ_FAILED')))
      .catch(()=>undefined).finally(()=>zip.close().catch(()=>undefined));
    return pipe.readable;
  } catch(error) {await zip.close().catch(()=>undefined);throw error;}
}
export class WebRestoreStaging implements RestoreStaging<Blob> {
  private readonly service:DigitalFileStorageService;
  constructor(private readonly provider:WebOpfsStorageProvider,private readonly files:OpfsFiles) {
    this.service=new DigitalFileStorageService([provider],provider.id);
  }
  async stage(source:Blob,intent:RestoreFileIntent,signal?:AbortSignal):Promise<RestoreStagingReceipt> {
    cancelled(signal);
    if(intent.kind==='media') {
      demand(intent.type,'INVALID_REFERENCE');
      const stored=unwrap(await this.provider.importStream({operationId:intent.childId,filename:intent.filename,type:intent.type,
        format:intent.format as AttachmentFormat,expected:{sizeBytes:intent.sizeBytes,checksum:{algorithm:'sha256',value:intent.sha256}},
        open:()=>openRestoreZipEntry(source,intent.archivePath,signal)},{signal}));
      return {intent,stored};
    }
    demand(intent.sizeBytes<=2*1024**2&&this.files.writeStream,'COVER_LIMIT');
    await this.files.writeStream('staging',intent.childId,await openRestoreZipEntry(source,intent.archivePath,signal),intent.sizeBytes,signal);
    await this.verifyCover(intent,'staging',signal);
    let committedExists=false;
    try {await this.files.read('committed',intent.childId);committedExists=true;}
    catch(error){if(!(error instanceof DOMException&&error.name==='NotFoundError'))throw error;}
    demand(!committedExists,'DESTINATION_ALREADY_EXISTS');
    await this.files.write('committed',intent.childId,await this.files.read('staging',intent.childId),signal);
    await this.verifyCover(intent,'committed',signal);
    return {intent,coverReference:`covers/restore-${intent.childId}.${intent.format}`};
  }
  private async verifyCover(i:RestoreFileIntent,area:'staging'|'committed',signal?:AbortSignal) {
    const blob=await this.files.read(area,i.childId);
    demand(blob.size===i.sizeBytes&&await digestBlob(blob,signal)===i.sha256,'INTEGRITY_MISMATCH');
    validateRestorePayloadSignature(i.archivePath,{...i,crcVerified:true,payloadSignatureVerified:false,
      head:[...new Uint8Array(await blob.slice(0,65536).arrayBuffer())],tail:[]});
    cancelled(signal);return blob;
  }
  async verify(r:RestoreStagingReceipt,signal?:AbortSignal) {
    if(r.intent.kind==='cover') {
      demand(r.coverReference===`covers/restore-${r.intent.childId}.${r.intent.format}`,'INVALID_RECEIPT');
      await this.verifyCover(r.intent,'committed',signal);return;
    }
    const s=r.stored;demand(s&&s.operationId===r.intent.childId&&s.metadata.format===r.intent.format
      &&s.integrity.checksum.value===r.intent.sha256&&s.integrity.sizeBytes===r.intent.sizeBytes,'INVALID_RECEIPT');
    unwrap(await this.service.verifyIntegrity(s.file,s.integrity,{signal}));
  }
  async reconcile(r:RestoreStagingReceipt,commit:RestoreCommitReceipt) {
    if(r.intent.kind==='cover')return;
    const id=r.intent.attachmentId!,bookUuid=r.intent.bookUuid;
    demand(r.stored&&r.intent.type&&commit.identities.attachments[id]&&commit.identities.books[bookUuid],'INVALID_REFERENCE');
    unwrap(await this.provider.beginAttachmentLink(r.intent.childId,{version:1,intent:'attach',bookUuid,
      bookId:commit.identities.books[bookUuid],type:r.intent.type,attachmentId:commit.identities.attachments[id]}));
    unwrap(await this.provider.completeImportOperation(r.intent.childId));
  }
  /** DEV cover resolver. No remote request, Base64, localStorage or public UI integration. */
  async readCover(r:RestoreStagingReceipt) {demand(r.intent.kind==='cover','INVALID_COVER');await this.verify(r);return this.files.read('committed',r.intent.childId);}
}
