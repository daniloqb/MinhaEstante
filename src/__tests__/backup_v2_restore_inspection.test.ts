import { beforeAll, describe, expect, it } from 'vitest';
import { inspectRestoreZip } from '../services/storage/backupV2/restore/inspectZip';
import { WEB_RESTORE_LIMITS } from '../services/storage/backupV2/restore/contracts';
import { validateRestoreBooks } from '../services/storage/backupV2/restore/validation';
import { mutateZip, syntheticRestoreFixture, zipFixtureEntries } from './helpers/syntheticRestoreBackup';

let original: Blob;
beforeAll(async () => { original = await (await syntheticRestoreFixture()).zip(); });
const error = async (blob: Blob, code?: string) => {
  const result = await inspectRestoreZip(blob); expect(['failed','incompatible']).toContain(result.validation);
  if (code) expect(result.issues[0].code).toBe(code); return result;
};
describe('4.3A actual ZIP inspection, synthetic bytes, no destination writes', () => {
  it('verifies v2, CRC, SHA, bibliography, cover, EPUB/PDF/MP3 and deliberate history', async () => {
    const result = await inspectRestoreZip(original); expect(result.issues).toEqual([]); expect(result.validation).toBe('verified');
    expect(result.books).toHaveLength(2); expect(result.verifiedEntries).toHaveLength(6); expect(result.reading?.sessions).toHaveLength(1);
    expect(result.source?.sha256).toMatch(/^[a-f0-9]{64}$/); expect(result.manifest?.counts.includedMedia).toBe(3);
    expect(result.books.every(b => b.tenho_fisico === false && b.formato === 'fisico' && b.status_leitura === 'quero_ler')).toBe(true);
  });
  it('separates preliminary inspection from full verification', async () => {
    const result = await inspectRestoreZip(original, { complete: false }); expect(result.validation).toBe('not-verified'); expect(result.verifiedEntries).toEqual([]);
    expect(result.manifest?.counts.books).toBe(2);
  });
  it('recognizes v1 without manufacturing reading data or invoking legacy restoration', async () => {
    const zip = await zipFixtureEntries([['manifest.json',new Blob([JSON.stringify({ version: 1, appId: 'com.booknookapp' })])], ['books.json', new Blob(['[]'])]]);
    expect(await inspectRestoreZip(zip)).toMatchObject({ format: 'legacy', validation: 'incompatible', reading: null, legacyFlow: 'BackupService.restoreFromZip' });
  });
  it.each([3, 99])('rejects unknown version %s explicitly', async backupVersion => {
    const f = await syntheticRestoreFixture(); await f.refresh(); f.payloads.set('manifest.json',new Blob([JSON.stringify({ ...f.manifest, backupVersion })]));
    await error(await zipFixtureEntries([...f.payloads]), 'UNSUPPORTED_VERSION');
  });
  it('rejects a v2 manifest with mixed legacy discriminators', async () => {
    const f = await syntheticRestoreFixture(); await f.refresh(); f.payloads.set('manifest.json',new Blob([JSON.stringify({ ...f.manifest, version: 1, appId: 'com.booknookapp' })]));
    await error(await zipFixtureEntries([...f.payloads]),'INVALID_MANIFEST');
  });
  it.each(['manifest.json','books.json','reading.json','media/ebooks/proof-pdf.pdf'])('rejects missing %s', async name => {
    const f = await syntheticRestoreFixture(); await f.refresh(); f.payloads.delete(name); await error(await zipFixtureEntries([...f.payloads]),'MISSING_ENTRY');
  });
  it.each(['{broken','null','[]'])('rejects malformed manifest %s', async text => {
    const f = await syntheticRestoreFixture(); await f.refresh(); f.payloads.set('manifest.json',new Blob([text])); await error(await zipFixtureEntries([...f.payloads]));
  });
  it('rejects duplicate JSON keys, including escaped aliases, instead of silently choosing a value',async()=>{
    const f=await syntheticRestoreFixture();await f.refresh();
    const text=JSON.stringify(f.manifest).replace('"backupVersion":2','"backupVersion":2,"\\u0062ackupVersion":2');
    f.payloads.set('manifest.json',new Blob([text]));await error(await zipFixtureEntries([...f.payloads]),'INVALID_MANIFEST');
  });
  it('rejects a truncated ZIP', async () => { await error(original.slice(0, original.size-12),'ARCHIVE_INVALID'); });
  it('rejects an invalid central directory offset', async () => {
    await error(await mutateZip(original, bytes => new DataView(bytes.buffer).setUint32(bytes.length-6,1,true)),'ARCHIVE_INVALID');
  });
  it('rejects a duplicate raw name before any Map can hide it', async () => {
    const zip = await zipFixtureEntries([['manifest.json', new Blob(['{}'])], ['manifesz.json',new Blob(['{}'])]]);
    await error(await mutateZip(zip,(bytes,records) => {
      const second = records[1], name = new TextEncoder().encode('manifest.json'); bytes.set(name,second.central+46); bytes.set(name,second.local+30);
    }),'DUPLICATE_ENTRY');
  });
  it('rejects an unexpected extra payload', async () => {
    const f = await syntheticRestoreFixture(); await f.refresh(); f.payloads.set('unknown.bin',new Blob(['extra'])); await error(await zipFixtureEntries([...f.payloads]),'UNEXPECTED_ENTRY');
  });
  it('accepts structural ZIP64 within the explicitly tested small size budget', async () => {
    const result = await inspectRestoreZip(await (await syntheticRestoreFixture()).zip(true)); expect(result.validation).toBe('verified'); expect(result.zip64).toBe(true);
  });
  it('detects CRC corruption from real decompressed bytes', async () => {
    await error(await mutateZip(original,(bytes,records) => {
      const r = records.find(r => r.name.endsWith('.pdf'))!, v = new DataView(bytes.buffer);
      const start = r.local+30+v.getUint16(r.local+26,true)+v.getUint16(r.local+28,true); bytes[start+30] ^= 1;
    }),'INTEGRITY_MISMATCH');
  });
  it('rejects a SHA mismatch even when ZIP CRC remains correct', async () => {
    const f = await syntheticRestoreFixture(); await f.refresh(); Object.assign(f.manifest.media[0],{sha256:'a'.repeat(64)});
    f.payloads.set('manifest.json',new Blob([JSON.stringify(f.manifest)])); await error(await zipFixtureEntries([...f.payloads]),'INTEGRITY_MISMATCH');
  });
  it('rejects a descriptor with the wrong declared size', async () => {
    const f = await syntheticRestoreFixture(); await f.refresh(); Object.assign(f.manifest.media[0],{sizeBytes:1});
    f.payloads.set('manifest.json',new Blob([JSON.stringify(f.manifest)])); await error(await zipFixtureEntries([...f.payloads]),'INVALID_SIZE');
  });
  it('preserves deliberate history when ebooks were intentionally omitted', async () => {
    const f = await syntheticRestoreFixture(0,{includeEbooks:false,includeAudiobooks:true});
    const result=await inspectRestoreZip(await f.zip()); expect(result.validation).toBe('verified'); expect(result.reading?.readerPositions).toEqual([]);
    expect(result.reading?.sessions).toHaveLength(1); expect(result.reading?.progress).toHaveLength(1); expect(result.manifest?.counts.omittedMedia).toBe(2);
  });
  it('accepts a selected category without an attachment', async () => {
    const f = await syntheticRestoreFixture(); f.manifest.media=[]; f.manifest.counts={...f.manifest.counts,eligibleMedia:0,includedMedia:0};
    f.reading.readerPositions=[]; for(const path of f.payloads.keys())if(path.startsWith('media/'))f.payloads.delete(path);
    expect((await inspectRestoreZip(await f.zip())).validation).toBe('verified');
  });
  it('rejects a media extension whose real signature is incompatible, even with matching SHA/CRC', async () => {
    const f = await syntheticRestoreFixture(); f.payloads.set('media/ebooks/proof-pdf.pdf',new Blob(['not a PDF'])); await error(await f.zip(),'UNSUPPORTED_ENTRY');
  });
  it('rejects a cover with a wrong real signature', async () => {
    const f = await syntheticRestoreFixture(); f.payloads.set('covers/proof.png',new Blob(['not PNG'])); await error(await f.zip(),'UNSUPPORTED_ENTRY');
  });
  it('streams a large synthetic media file using bounded slices', async () => {
    const blob = await (await syntheticRestoreFixture(8*1024**2)).zip(); let largest = 0;
    class ReadGuard extends Blob {
      override async arrayBuffer() { largest=Math.max(largest,this.size); if(this.size>256*1024)throw Error('Unbounded read'); return super.arrayBuffer(); }
    }
    class BoundedBlob extends Blob {
      override async arrayBuffer(): Promise<ArrayBuffer> { throw Error('Whole ZIP materialization forbidden'); }
      // Blob slicing is lazy; a large slice.stream() is allowed, a large arrayBuffer() is not.
      override slice(start?: number, end?: number, type?: string) { return new ReadGuard([super.slice(start,end,type)]); }
    }
    const result=await inspectRestoreZip(new BoundedBlob([blob])); expect(result.validation).toBe('verified'); expect(largest).toBeLessThanOrEqual(256*1024);
  }, 15000);
  it('cancels before parsing without a successful inspection', async () => {
    const stop=new AbortController(); stop.abort(); expect((await inspectRestoreZip(original,{signal:stop.signal})).validation).toBe('cancelled');
  });
  it('cancels during byte verification', async () => {
    const stop=new AbortController(); const result=await inspectRestoreZip(await (await syntheticRestoreFixture(2*1024**2)).zip(),
      { signal:stop.signal,onProgress:()=>stop.abort() }); expect(result.validation).toBe('cancelled');
  });
  it.each([['maxEntries',2],['maxEntryBytes',100],['maxTotalBytes',100],['maxZipBytes',100],['maxJsonBytes',10],['maxManifestBytes',10]] as const)
    ('enforces %s before exceeding the configured budget', async (key,value) => {
      const result=await inspectRestoreZip(original,{}, {...WEB_RESTORE_LIMITS,[key]:value}); expect(result.validation).toBe('failed');
    });
  it('rejects a deflate bomb by central size ratio before media inflation', async () => {
    const f=await syntheticRestoreFixture(); f.payloads.set('media/ebooks/proof-pdf.pdf',new Blob([new Uint8Array(4*1024**2)]));
    await f.refresh(); await error(await zipFixtureEntries([...f.payloads],false,9),'LIMIT_EXCEEDED');
  });
  it.each(['../escape.bin','/absolute.bin','covers\\bad.png','covers/é.png','covers/e\u0301.png','covers/%2e.png','covers/a/b/c.png'])('rejects unsafe path %s', async path => {
    const f=await syntheticRestoreFixture(); await f.refresh();
    // Some malicious names are rejected by the writer itself. Patch same-length safe raw bytes where necessary.
    const safe='x'.repeat(new TextEncoder().encode(path).length), zip=await zipFixtureEntries([...f.payloads,[safe,new Blob(['x'])]]);
    await error(await mutateZip(zip,(bytes,rs)=> {const r=rs.find(r=>r.name===safe)!;const n=new TextEncoder().encode(path);bytes.set(n,r.central+46);bytes.set(n,r.local+30);}));
  });
  it.each([0xa000,0x6000])('rejects special Unix file type %s', async type => {
    await error(await mutateZip(original,(bytes,rs)=> {const r=rs[0],v=new DataView(bytes.buffer);v.setUint16(r.central+4,0x0314,true);v.setUint32(r.central+38,type<<16,true);}), 'UNSUPPORTED_ENTRY');
  });
  it('rejects unsupported encryption', async () => {
    await error(await mutateZip(original,(bytes,rs)=> { const v=new DataView(bytes.buffer); v.setUint16(rs[0].central+8,1,true);v.setUint16(rs[0].local+6,1,true); }));
  });
  it('rejects a local header disagreeing with the central directory', async () => {
    await error(await mutateZip(original,(bytes,rs)=> {bytes[rs[0].local+30]^=1;}),'ARCHIVE_INVALID');
  });
  it('reports a read error without a successful plan', async () => {
    class Unreadable extends Blob { override slice(): Blob { throw Error('Private provider error'); } }
    const result=await inspectRestoreZip(new Unreadable([original])); expect(result.validation).toBe('failed'); expect(JSON.stringify(result)).not.toContain('Private provider');
  });
});

describe('4.3A portable media slots and reading references',()=>{
  it.each(['pdf_page','audio_seconds'] as const)('accepts a compatible %s position',async locationType=>{
    const f=await syntheticRestoreFixture();f.reading.readerPositions=[{id:'synthetic-position',attachmentId:locationType==='pdf_page'?'proof-pdf':'proof-mp3',
      locationType,location:'2',updatedAt:2}];expect((await inspectRestoreZip(await f.zip())).validation).toBe('verified');
  });
  it.each(['missing-book','second-ebook','second-audio','bad-format','local-token'] as const)('rejects invalid media relation: %s',async kind=>{
    const f=await syntheticRestoreFixture();
    if(kind==='missing-book')Object.assign(f.manifest.media[0],{bookUuid:'absent-book'});
    if(kind==='second-ebook')Object.assign(f.manifest.media[1],{bookUuid:f.manifest.media[0].bookUuid});
    if(kind==='second-audio'){
      const second={...f.manifest.media[2],id:'second-audio',archivePath:'media/audiobooks/second-audio.mp3'};
      f.manifest.media=[...f.manifest.media,second];f.manifest.counts={...f.manifest.counts,eligibleMedia:4,includedMedia:4};
      f.payloads.set(second.archivePath,f.payloads.get('media/audiobooks/proof-mp3.mp3')!);
    }
    if(kind==='bad-format')Object.assign(f.manifest.media[0],{format:'mp3'});
    if(kind==='local-token')Object.assign(f.manifest.media[0],{storageReference:'content://private'});
    await error(await f.zip());
  });
  it.each(['missing-attachment','wrong-format','duplicate-position','missing-book','duplicate-session','missing-session','duplicate-progress','bad-dates'] as const)
    ('rejects invalid reading data: %s',async kind=>{
      const f=await syntheticRestoreFixture();
      if(kind==='missing-attachment')f.reading.readerPositions[0].attachmentId='absent';
      if(kind==='wrong-format')f.reading.readerPositions[0].attachmentId='proof-pdf';
      if(kind==='duplicate-position')f.reading.readerPositions.push({...f.reading.readerPositions[0]});
      if(kind==='missing-book')f.reading.sessions[0]={...f.reading.sessions[0],bookUuid:'absent'};
      if(kind==='duplicate-session')f.reading.sessions.push({...f.reading.sessions[0]});
      if(kind==='missing-session')f.reading.progress[0].sessionId='absent';
      if(kind==='duplicate-progress')f.reading.progress.push({...f.reading.progress[0],id:'different-progress'});
      if(kind==='bad-dates')f.reading.sessions[0]={...f.reading.sessions[0],startedAt:3,updatedAt:1};
      await error(await f.zip());
    });
  it('rejects an active position attached to intentionally omitted media',async()=>{
    const f=await syntheticRestoreFixture(0,{includeEbooks:false,includeAudiobooks:true});f.reading.readerPositions=[{id:'invalid-position',attachmentId:'proof-epub',locationType:'epub_cfi',location:'epubcfi(/6/2)',updatedAt:2}];
    await error(await f.zip(),'INVALID_REFERENCE');
  });
  it('distinguishes explicitly acknowledged unavailable media from opt-out',async()=>{
    const f=await syntheticRestoreFixture();const {archivePath:_path,...first}=f.manifest.media[0] as typeof f.manifest.media[number]&{archivePath:string};
    f.manifest.media=[{...first,state:'omitted',reason:'file-not-found'},...f.manifest.media.slice(1)];
    f.manifest.counts={...f.manifest.counts,includedMedia:2,omittedMedia:1,unavailableMedia:1};f.manifest.acknowledgedOmissions=[first.id];
    f.reading.readerPositions=[];f.payloads.delete('media/ebooks/proof-epub.epub');
    const r=await inspectRestoreZip(await f.zip());expect(r.validation).toBe('verified');expect(r.manifest?.media[0]).toMatchObject({state:'omitted',reason:'file-not-found'});
  });
});

describe('4.3A strict Book validation preserves source fields without inference',()=> {
  it.each(['tenho_fisico','status_leitura','formato','formatos','nota','dataCadastro','emprestimo','capaLocalPath','storageReference','uuid','id','titulo','autores'])(
    'rejects invalid %s',async key=>{
      const f=await syntheticRestoreFixture(); const b=f.books[0] as unknown as Record<string,unknown>;
      const invalid:Record<string,unknown>={tenho_fisico:1,status_leitura:'automatic',formato:'kindle',formatos:[],nota:11,dataCadastro:-1,
        emprestimo:{nomePessoa:'x',dataEmprestimo:'2026-02-30',dataDevolucao:'2026-03-01'},capaLocalPath:'content://private',storageReference:'opfs-private',uuid:'../id',id:1.5,titulo:' ',autores:'x'};
      b[key]=invalid[key]; expect(()=>validateRestoreBooks(f.books,WEB_RESTORE_LIMITS)).toThrow();
    });
  it('rejects duplicate UUIDs inside books.json',async()=>{const f=await syntheticRestoreFixture();f.books[1].uuid=f.books[0].uuid; await error(await f.zip(),'DUPLICATE_ENTRY');});
  it('rejects duplicate numeric IDs with different UUIDs',async()=>{const f=await syntheticRestoreFixture();f.books[1].id=f.books[0].id;await error(await f.zip(),'DUPLICATE_ENTRY');});
  it('rejects cover descriptors with no owning book',async()=>{const f=await syntheticRestoreFixture();f.books[0].capaLocalPath=null;await error(await f.zip(),'INVALID_REFERENCE');});
  it('preserves all independent modalities, possession, rating, loan and status',async()=>{
    const f=await syntheticRestoreFixture();Object.assign(f.books[0],{formatos:['fisico','ebook','audiolivro'],tenho_fisico:false,status_leitura:'lido',nota:7.5,
      emprestimo:{nomePessoa:'Pessoa sintética',dataEmprestimo:'2026-01-01',dataDevolucao:'2026-02-01',devolvido:false}});
    const r=await inspectRestoreZip(await f.zip());expect(r.validation).toBe('verified');expect(r.books).toEqual(f.books);
  });
});
