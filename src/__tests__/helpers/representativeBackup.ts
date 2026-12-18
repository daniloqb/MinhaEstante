import {syntheticRestoreFixture} from './syntheticRestoreBackup';

/** One reproducible 24 MiB payload plus small covers/EPUBs. No personal bibliography/media. */
export async function representativeBackupFixture() {
  const fixture=await syntheticRestoreFixture(24*1024**2);
  const cover=fixture.manifest.covers[0];
  const ebook=fixture.manifest.media.find(m=>m.format==='epub' && m.state==='included')!;
  if(ebook.state!=='included')throw Error('Synthetic EPUB required');
  for(let i=0;i<6;i++) {
    const uuid=`50000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`;
    const coverPath=`covers/${uuid}.png`,mediaPath=`media/ebooks/synthetic-epub-${i}.epub`;
    fixture.books.push({...fixture.books[0],id:i+3,uuid,titulo:`Homologação sintética ${i+1}`,capaLocalPath:coverPath});
    fixture.payloads.set(coverPath,fixture.payloads.get(cover.archivePath)!);
    fixture.manifest.covers=[...fixture.manifest.covers,{...cover,archivePath:coverPath}];
    fixture.payloads.set(mediaPath,fixture.payloads.get(ebook.archivePath)!);
    fixture.manifest.media=[...fixture.manifest.media,{...ebook,id:`synthetic-epub-${i}`,bookUuid:uuid,archivePath:mediaPath}];
  }
  fixture.manifest.counts={...fixture.manifest.counts,books:fixture.books.length,covers:fixture.manifest.covers.length,
    eligibleMedia:fixture.manifest.media.length,includedMedia:fixture.manifest.media.length};
  return fixture;
}
