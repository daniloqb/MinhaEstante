import {syntheticRestoreFixture, zipFixtureEntries} from './syntheticRestoreBackup';
import {digestBlob} from '../../services/storage/backupV2/export/prepare';
import type {RestoreInspectionEvidence} from '../../services/storage/backupV2/restore/contracts';

export async function syntheticLegacyRestoreFixture(options:{mirroredCoverUrl?:boolean}={}) {
  const f=await syntheticRestoreFixture();
  const cover=f.payloads.get(f.manifest.covers[0].archivePath)!;
  const books=[
    {...f.books[0], id:27, uuid:'preserved-uuid', titulo:'Same title', formatos:['ebook'], formato:'ebook', tenho_fisico:false,
      status_leitura:'lido', nota:0, capaLocalPath:'covers/shared.cover.png', dataCadastro:0, dataAtualizacao:1700000001000},
    {...f.books[0], id:28, uuid:undefined, titulo:'Same title', formatos:['audiolivro'], formato:'audiolivro', tenho_fisico:true,
      status_leitura:'nenhum', nota:4.5, capaLocalPath:'covers/shared.cover.png', dataCadastro:1700000000001, dataAtualizacao:1700000001001},
  ];
  if(options.mirroredCoverUrl)for(const book of books)book.capaUrl=book.capaLocalPath;
  const json={'manifest.json':JSON.stringify({version:1,appId:'com.booknookapp',createdAt:'2023-11-14T22:13:20Z'}),'books.json':JSON.stringify(books)};
  const payloads=new Map<string,Blob>([...Object.entries(json).map(([p,v])=>[p,new Blob([v])] as const),['covers/shared.cover.png',cover]]);
  const zip=await zipFixtureEntries([...payloads]);
  const evidence:RestoreInspectionEvidence={source:{sizeBytes:zip.size,sha256:await digestBlob(zip)},zip64:false,json,complete:true,
    inventory:[...payloads].map(([rawPath,b])=>({rawPath,kind:'file',uncompressedBytes:b.size,compressedBytes:b.size,compression:'store',encrypted:false})),
    entries:await Promise.all([...payloads].map(async([archivePath,b])=>({archivePath,sizeBytes:b.size,sha256:await digestBlob(b),crcVerified:true,payloadSignatureVerified:true,head:[],tail:[]})))};
  return {zip,evidence,books,payloads};
}
