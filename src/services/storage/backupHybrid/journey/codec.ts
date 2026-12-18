import {IncrementalSha256} from '../../digital/web/sha256';
import {validateEntry,validDate,validUuid} from '../../../journey/validation';
import type {JourneyDescriptor,JourneyFiles,JourneyKind,JourneyPart,JourneyRecord,JourneySink,JourneySummary} from './contracts';
import {JOURNEY_INDEX,JOURNEY_KINDS,journeyPartPath} from './contracts';

export function demandJourney(ok:unknown,code='INTEGRITY_MISMATCH'):asserts ok {if(!ok)throw new Error(code);}
export function cancelJourney(signal?:AbortSignal) {if(signal?.aborted)throw new Error('CANCELLED');}
export function stableJson(v:unknown):string {
  if(Array.isArray(v))return `[${v.map(stableJson).join(',')}]`;
  if(v&&typeof v==='object')return `{${Object.entries(v).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+stableJson(v)).join(',')}}`;
  return JSON.stringify(v);
}
/** Numeric identity uses IEEE-754 bytes, independent of Java/JS exponent formatting. */
export function fingerprintJson(v:unknown):string {
  if(typeof v==='number'){
    demandJourney(Number.isFinite(v),'INVALID_REFERENCE');const data=new DataView(new ArrayBuffer(8));data.setFloat64(0,v===0?0:v,false);
    return '{"$number":"'+data.getUint32(0,false).toString(16).padStart(8,'0')+data.getUint32(4,false).toString(16).padStart(8,'0')+'"}';
  }
  if(Array.isArray(v))return '['+v.map(fingerprintJson).join(',')+']';
  if(v&&typeof v==='object')return '{'+Object.entries(v).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+fingerprintJson(v)).join(',')+'}';
  return JSON.stringify(v);
}
const encoder=new TextEncoder();
export function validateJourneyRecord(row:JourneyRecord) {
  demandJourney(row&&JOURNEY_KINDS.includes(row.kind),'INVALID_REFERENCE');
  const v=row.value;demandJourney(v&&typeof v==='object'&&!Array.isArray(v),'INVALID_REFERENCE');
  if(row.kind==='entries'){validateEntry(v);return;}
  const keys=row.kind==='entryBooks'?['uuid','entryUuid','bookUuid','isPrimary','createdAt']:['uuid','sourceUuid','targetUuid','relation','createdAt'];
  demandJourney(Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k))&&validUuid(v.uuid)&&validDate(v.createdAt),'INVALID_REFERENCE');
  if(row.kind==='entryBooks')demandJourney(validUuid(row.value.entryUuid)&&typeof row.value.bookUuid==='string'&&row.value.bookUuid.length>0&&typeof row.value.isPrimary==='boolean','INVALID_REFERENCE');
  else demandJourney(validUuid(row.value.sourceUuid)&&validUuid(row.value.targetUuid)&&row.value.sourceUuid!==row.value.targetUuid&&['inspired_by','related'].includes(row.value.relation),'INVALID_REFERENCE');
}
export class JourneyFingerprint {
  private readonly sha=new IncrementalSha256();
  private readonly counts={entries:0,entryBooks:0,entryLinks:0};
  private kindIndex=0;private last='';
  add(row:JourneyRecord) {
    validateJourneyRecord(row);const position=JOURNEY_KINDS.indexOf(row.kind);
    demandJourney(position>=this.kindIndex,'INVALID_REFERENCE');if(position!==this.kindIndex){this.kindIndex=position;this.last='';}
    demandJourney(row.value.uuid>this.last,'DUPLICATE_ENTRY');this.last=row.value.uuid;
    demandJourney(Number.isSafeInteger(++this.counts[row.kind]),'INVALID_SIZE');
    this.sha.update(encoder.encode(row.kind+'\n'+fingerprintJson(row.value)+'\n'));
  }
  finish():JourneySummary {return {...this.counts,contentSha256:this.sha.hex()};}
}
export function validateJourneyDescriptor(value:unknown):asserts value is JourneyDescriptor {
  const v=value as JourneyDescriptor;
  const keys=['archivePath','sizeBytes','sha256','entries','entryBooks','entryLinks','contentSha256','parts','totalBytes'];
  demandJourney(v&&typeof v==='object'&&Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k)),'INVALID_MANIFEST');
  demandJourney(v.archivePath===JOURNEY_INDEX,'INVALID_PATH');
  for(const key of ['sizeBytes','entries','entryBooks','entryLinks','parts','totalBytes'] as const)demandJourney(Number.isSafeInteger(v[key])&&v[key]>=0,'INVALID_SIZE');
  demandJourney(v.sizeBytes>0&&v.totalBytes>=v.sizeBytes&&/^[a-f0-9]{64}$/.test(v.sha256)&&/^[a-f0-9]{64}$/.test(v.contentSha256),'INVALID_HASH');
  demandJourney((v.entries+v.entryBooks+v.entryLinks===0)===(v.parts===0),'INVALID_MANIFEST');
}
/** Target bytes are a rollover preference, never a rejection threshold. A large record occupies its own part. */
export async function writeJourney(rows:AsyncIterable<JourneyRecord>,files:JourneyFiles,signal?:AbortSignal,targetBytes=256*1024):Promise<JourneyDescriptor> {
  demandJourney(Number.isSafeInteger(targetBytes)&&targetBytes>0,'INVALID_SIZE');
  let index:JourneySink|undefined,part:JourneySink|undefined,partSha=new IncrementalSha256(),indexSha=new IncrementalSha256();
  let ordinal=0,partBytes=0,records=0,indexBytes=0,totalBytes=0,kind:JourneyKind='entries';
  const fingerprint=new JourneyFingerprint();
  const indexLine=async(value:unknown)=>{const bytes=encoder.encode(stableJson(value)+'\n');await index!.write(bytes);indexSha.update(bytes);indexBytes+=bytes.length;};
  const closePart=async()=>{if(!part)return;await part.close();part=undefined;
    await indexLine({archivePath:journeyPartPath(kind,ordinal),kind,records,sizeBytes:partBytes,sha256:partSha.hex()});totalBytes+=partBytes;
  };
  try {
    cancelJourney(signal);index=await files.create(JOURNEY_INDEX);await indexLine({format:'booknook-journey',version:1});
    for await(const row of rows){cancelJourney(signal);fingerprint.add(row);const bytes=encoder.encode(stableJson(row.value)+'\n');
      if(part&&(kind!==row.kind||partBytes>=targetBytes||partBytes+bytes.length>targetBytes))await closePart();
      if(!part){kind=row.kind;part=await files.create(journeyPartPath(kind,++ordinal));partBytes=0;records=0;partSha=new IncrementalSha256();}
      // Bounded writes also let cancellation interrupt a single very long reflection.
      for(let p=0;p<bytes.length;p+=65536){cancelJourney(signal);const chunk=bytes.subarray(p,p+65536);await part.write(chunk);partSha.update(chunk);partBytes+=chunk.length;}
      records++;
    }
    await closePart();cancelJourney(signal);await index.close();index=undefined;
    const result:JourneyDescriptor={archivePath:JOURNEY_INDEX,sizeBytes:indexBytes,sha256:indexSha.hex(),parts:ordinal,totalBytes:totalBytes+indexBytes,...fingerprint.finish()};
    validateJourneyDescriptor(result);return result;
  } catch(error){await part?.abort();await index?.abort();throw error;}
}
/** Lines may exceed any part target. Memory is proportional to the largest record, never the entire diary. */
async function* lines(chunks:AsyncIterable<Uint8Array>,expected:{sizeBytes:number;sha256:string},signal?:AbortSignal) {
  const sha=new IncrementalSha256(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0;let fragments:string[]=[];
  for await(const chunk of chunks){cancelJourney(signal);size+=chunk.length;demandJourney(size<=expected.sizeBytes);sha.update(chunk);
    const text=decoder.decode(chunk,{stream:true});let start=0,newline:number;
    while((newline=text.indexOf('\n',start))!==-1){fragments.push(text.slice(start,newline));const line=fragments.join('');fragments=[];start=newline+1;demandJourney(line.length>0);yield line;}
    if(start<text.length)fragments.push(text.slice(start));
  }
  const tail=decoder.decode();if(tail)fragments.push(tail);
  demandJourney(fragments.length===0&&size===expected.sizeBytes&&sha.hex()===expected.sha256);
}
export async function* readJourney(descriptor:JourneyDescriptor,files:Pick<JourneyFiles,'read'>,signal?:AbortSignal):AsyncGenerator<JourneyRecord> {
  validateJourneyDescriptor(descriptor);const fingerprint=new JourneyFingerprint();let ordinal=0,total=descriptor.sizeBytes,header=false,lastKind=0;
  for await(const line of lines(files.read(JOURNEY_INDEX),descriptor,signal)){
    let value:any;try{value=JSON.parse(line);}catch{throw new Error('INVALID_MANIFEST');}
    if(!header){demandJourney(stableJson(value)===stableJson({format:'booknook-journey',version:1}),'INVALID_MANIFEST');header=true;continue;}
    const p=value as JourneyPart;const order=JOURNEY_KINDS.indexOf(p.kind);
    demandJourney(Object.keys(p).sort().join(',')==='archivePath,kind,records,sha256,sizeBytes'&&order>=lastKind,'INVALID_MANIFEST');lastKind=order;
    demandJourney(p.archivePath===journeyPartPath(p.kind,++ordinal)&&Number.isSafeInteger(p.records)&&p.records>0&&Number.isSafeInteger(p.sizeBytes)&&p.sizeBytes>0&&/^[a-f0-9]{64}$/.test(p.sha256),'INVALID_REFERENCE');
    demandJourney(ordinal<=descriptor.parts&&Number.isSafeInteger(total+p.sizeBytes)&&total+p.sizeBytes<=descriptor.totalBytes);
    let records=0;
    for await(const text of lines(files.read(p.archivePath),p,signal)){
      let record:JourneyRecord;try{record={kind:p.kind,value:JSON.parse(text)} as JourneyRecord;}catch{throw new Error('INVALID_MANIFEST');}
      fingerprint.add(record);records++;yield record;
    }
    demandJourney(records===p.records);total+=p.sizeBytes;demandJourney(Number.isSafeInteger(total)&&ordinal<=descriptor.parts&&total<=descriptor.totalBytes);
  }
  demandJourney(header&&ordinal===descriptor.parts&&total===descriptor.totalBytes&&stableJson(fingerprint.finish())===stableJson({entries:descriptor.entries,entryBooks:descriptor.entryBooks,entryLinks:descriptor.entryLinks,contentSha256:descriptor.contentSha256}));
}
export async function verifyJourney(descriptor:JourneyDescriptor,files:Pick<JourneyFiles,'read'>,signal?:AbortSignal) {
  for await(const _row of readJourney(descriptor,files,signal)){ /* validate every line without collecting records */ }
}
