import type {IDatabaseService} from '../database/types';
import type {BookAttachment} from '../../types/digitalMedia';
import {BookRepository} from '../database/bookRepository';
import {BookAttachmentRepository} from '../database/bookAttachmentRepository';
import {ReaderPositionRepository} from '../database/readerPositionRepository';
import {readerTrackingCheckpoint} from './ReadingTracking';

export interface EpubLocation {cfi:string;chapter:string;percentage:number|null}
export function validCfi(value:unknown):value is string {
  return typeof value==='string'&&value.length<=8192&&/^epubcfi\(\/[0-9]/.test(value)&&value.endsWith(')')&&!/[\u0000-\u001f]/.test(value);
}
/** Only confirmed engine events reach this model. CFI belongs to this exact attachment revision. */
export class EpubReading {
  private attachment?:BookAttachment;
  private location?:EpubLocation;
  constructor(private db:IDatabaseService,private catalog:()=>string,private identity:{catalogId:string;bookId:number;bookUuid:string}){}
  private async transaction<T>(work:(tx:IDatabaseService)=>Promise<T>):Promise<T> {
    const run=this.db.runIsolatedInTransaction??this.db.runInTransaction;
    return run.call(this.db,async tx=>{
      if(!tx||this.catalog()!==this.identity.catalogId)throw Error('CATALOG_CHANGED');
      const book=await new BookRepository(tx).getById(this.identity.bookId);
      if(book?.uuid!==this.identity.bookUuid)throw Error('BOOK_CHANGED');
      return work(tx);
    }) as Promise<T>;
  }
  async load(){return this.transaction(async tx=>{
    this.attachment=(await new BookAttachmentRepository(tx).getByBookId(this.identity.bookId)).find(a=>a.format==='epub'&&a.type==='ebook');
    if(!this.attachment)throw Error('UNAVAILABLE');
    const position=await new ReaderPositionRepository(tx).getByAttachmentId(this.attachment.id);
    return {attachment:this.attachment,initialCfi:position?.locationType==='epub_cfi'&&validCfi(position.location)?position.location:null};
  });}
  visit(location:EpubLocation) {
    if(!validCfi(location.cfi)||typeof location.chapter!=='string'||location.chapter.length>500
      ||location.percentage!==null&&(!Number.isFinite(location.percentage)||location.percentage<0||location.percentage>100))throw Error('INVALID_LOCATION');
    this.location={...location,chapter:location.chapter.replace(/\s+/g,' ').trim()};
  }
  async checkpoint(){if(!this.location)return;const location={...this.location};await this.transaction(async tx=>{
    const current=this.attachment&&await new BookAttachmentRepository(tx).getById(this.attachment.id);
    if(!current||current.updatedAt!==this.attachment!.updatedAt||current.storageReference!==this.attachment!.storageReference)throw Error('ATTACHMENT_CHANGED');
    await new ReaderPositionRepository(tx).savePosition({attachmentId:current.id,locationType:'epub_cfi',location:location.cfi});
    await readerTrackingCheckpoint(tx,this.identity.bookId,current.id,'epub',location.percentage,location.percentage===null?null:100,location.chapter||null);
  });}
}
