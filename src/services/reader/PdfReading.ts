import type {IDatabaseService} from '../database/types';
import {BookRepository} from '../database/bookRepository';
import {BookAttachmentRepository} from '../database/bookAttachmentRepository';
import {ReaderPositionRepository} from '../database/readerPositionRepository';
import {ReadingSessionRepository} from '../database/readingSessionRepository';
import {ReadingProgressRepository} from '../database/readingProgressRepository';
import {readerTrackingCheckpoint} from './ReadingTracking';
import type {BookAttachment} from '../../types/digitalMedia';

export class PdfReadingError extends Error {
  constructor(readonly code:'unavailable'|'catalog'|'save') {super(code);}
}
const demand=(ok:unknown,code:PdfReadingError['code']='unavailable')=>{if(!ok)throw new PdfReadingError(code);};
async function transaction<T>(db:IDatabaseService,work:(tx:IDatabaseService)=>Promise<T>):Promise<T> {
  const run=db.runIsolatedInTransaction??db.runInTransaction;
  return run.call(db,async tx=>{demand(tx,'save');return work(tx!);}) as Promise<T>;
}
/** Reader-owned interrupted segments have a durable progress checkpoint in the SAME transaction as their start.
 * Complete at that checkpoint, never at the next app launch; no time measurement or automatic book completion.
 */
export async function reconcilePdfSessions(db:IDatabaseService,bookIds:readonly number[]) {
  await transaction(db,async tx=>{
    const sessions=new ReadingSessionRepository(tx),progress=new ReadingProgressRepository(tx);
    for(const id of bookIds) {
      const active=await sessions.getActiveSession(id);
      if(!active)continue;
      const p=await progress.getBySessionId(active.id);
      if(p?.source==='reader_device'&&p.unit==='pages'&&p.updatedAt>=active.startedAt)
        await sessions.complete(active.id,p.updatedAt);
    }
  });
}

/** Repositories stay bound to one process/catalog. No file URI or caller-selected repository is accepted by the UI. */
export class PdfReading {
  private attachment?:BookAttachment;
  private page=1;private total=0;private persistedPage=0;
  constructor(private readonly db:IDatabaseService,private readonly catalog:()=>string,
    readonly identity:{catalogId:string;bookId:number;bookUuid:string}) {}
  private async book(tx:IDatabaseService) {
    demand(this.catalog()===this.identity.catalogId,'catalog');
    const book=await new BookRepository(tx).getById(this.identity.bookId);
    demand(book?.uuid===this.identity.bookUuid);
    return book!;
  }
  private async binding(tx:IDatabaseService) {
    await this.book(tx);
    const current=this.attachment&&await new BookAttachmentRepository(tx).getById(this.attachment.id);
    demand(current?.bookId===this.identity.bookId&&current?.format==='pdf'&&current.type==='ebook'
      &&current.storageReference===this.attachment?.storageReference&&current.updatedAt===this.attachment?.updatedAt);
  }
  async load() {
    demand(this.catalog()===this.identity.catalogId,'catalog');
    return transaction(this.db,async tx=>{
      const book=await this.book(tx);
      const attachments=await new BookAttachmentRepository(tx).getByBookId(book.id);
      const pdf=attachments.find(a=>a.type==='ebook'&&a.format==='pdf');demand(pdf);
      this.attachment=pdf;
      const p=await new ReaderPositionRepository(tx).getByAttachmentId(pdf!.id);
      this.page=p?.locationType==='pdf_page'&&Number.isSafeInteger(Number(p.location))?Math.max(1,Number(p.location)):1;
      this.persistedPage=p?this.page:0;
      return {attachment:pdf!,title:book.titulo,initialPage:this.page};
    });
  }
  visit(page:number,total:number) {
    demand(Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(page)&&page>=1&&page<=total);
    this.page=page;this.total=total;
  }
  private async save(tx:IDatabaseService) {
    if(!this.total)return;
    await this.binding(tx);
    if(this.persistedPage!==this.page) {
      await new ReaderPositionRepository(tx).savePosition({attachmentId:this.attachment!.id,locationType:'pdf_page',location:String(this.page)});
    }
    await readerTrackingCheckpoint(tx,this.identity.bookId,this.attachment!.id,'pdf',this.page,this.total);
  }
  async checkpoint() {
    await transaction(this.db,tx=>this.save(tx));
    if(this.total)this.persistedPage=this.page;
  }
  async finish() {
    await transaction(this.db,async tx=>{
      await this.book(tx);
      // Replacement may already have invalidated the old attachment's position. Never recreate it.
      const current=this.attachment&&await new BookAttachmentRepository(tx).getById(this.attachment.id);
      if(current&&current.updatedAt===this.attachment?.updatedAt&&current.storageReference===this.attachment.storageReference)await this.save(tx);

    });
    if(this.total)this.persistedPage=this.page;
  }
}
