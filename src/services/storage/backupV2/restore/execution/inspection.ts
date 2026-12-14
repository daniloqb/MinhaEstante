import {canonical, digestBlob} from '../../export/prepare';
import {restoreCatalogDigest} from '../digest';
import type {RestoreCatalogSnapshot} from '../catalog';
import type {RestoreDomain, RestoreExecutionRecord, RestoreStagingReceipt, RestoreIdentities} from './contracts';
import {RestoreExecutionFailure} from './contracts';
import type {RestoreJournal} from './journal';
import {stagingDigest} from './receiptDigest';

export type RestoreCheck = 'verified' | 'divergent' | 'unavailable' | 'pending';
export interface RestoredLibraryInspection {
  catalog: RestoreCatalogSnapshot;
  covers: Record<string, Blob>;
  integrity: RestoreCheck;
  operationId?: string;
  identities?: RestoreIdentities;
  checks: {receipt: RestoreCheck; catalog: RestoreCheck; files: RestoreCheck; covers: RestoreCheck};
  availability: Record<string, RestoreCheck>;
}

/** Read-only audit under the existing runtime lock; never recovery or domain replay.
 * The atomic receipt fingerprints imported content after logical IDs were remapped.
 * A closing snapshot detects edits by other catalog writers during file readback.
 */
export async function inspectRestoredLibrary(ports: {
  domain: RestoreDomain; journal: RestoreJournal;
  verify: (receipt: RestoreStagingReceipt) => Promise<void>;
  readCover: (receipt: RestoreStagingReceipt) => Promise<Blob>;
}): Promise<RestoredLibraryInspection> {
  const catalog = await ports.domain.read(), records = await ports.journal.list();
  const result: RestoredLibraryInspection = {catalog, covers: {}, integrity: records.length ? 'pending' : 'unavailable',
    checks: {receipt: 'pending', catalog: 'pending', files: 'pending', covers: 'pending'}, availability: {}};
  if (records.length !== 1) return result;
  const record: RestoreExecutionRecord = records[0];
  result.operationId = record.operationId;
  if (record.state !== 'RECONCILED') return result;
  const mismatch = () => { result.integrity = 'divergent' as const; return result; };
  const marker = await ports.domain.marker(record.operationId);
  if (!marker || !record.commit || canonical(marker) !== canonical(record.commit)
    || marker.operationId !== record.operationId || marker.planDigest !== record.planDigest
    || (marker.sourceVersion ?? 2) !== (record.sourceVersion ?? 2)
    || canonical(marker.source) !== canonical(record.source)
    || record.files.length !== record.receipts.length || await stagingDigest(record) !== marker.stagingDigest) {
    result.checks.receipt = 'divergent'; return mismatch();
  }
  result.checks.receipt = 'verified';
  result.identities = marker.identities;
  if (await restoreCatalogDigest(catalog) !== marker.domainDigest) {
    result.checks.catalog = 'divergent'; return mismatch();
  }
  result.checks.catalog = 'verified';
  result.checks.files = 'verified'; result.checks.covers = 'verified';
  for (const receipt of record.receipts) {
    let check: RestoreCheck = 'verified';
    try {
      await ports.verify(receipt);
      if (receipt.intent.kind === 'cover') {
        const blob = await ports.readCover(receipt);
        if (blob.size !== receipt.intent.sizeBytes || await digestBlob(blob) !== receipt.intent.sha256)
          throw new RestoreExecutionFailure('INTEGRITY_MISMATCH');
        result.covers[receipt.intent.bookUuid] = blob;
        for (const book of catalog.books) if (book.uuid && book.capaLocalPath === receipt.coverReference) result.covers[book.uuid] = blob;
      }
    } catch (error) {
      check = error instanceof RestoreExecutionFailure && ['INTEGRITY_MISMATCH', 'INVALID_RECEIPT'].includes(error.code)
        ? 'divergent' : 'unavailable';
    }
    result.availability[receipt.intent.childId] = check;
    if (receipt.intent.attachmentId) result.availability[marker.identities.attachments[receipt.intent.attachmentId]] = check;
    const key = receipt.intent.kind === 'cover' ? 'covers' : 'files';
    if (check === 'divergent' || result.checks[key] === 'verified') result.checks[key] = check;
  }
  if (await restoreCatalogDigest(await ports.domain.read()) !== marker.domainDigest
    || canonical(await ports.domain.marker(record.operationId)) !== canonical(marker)) {
    result.checks.catalog = 'divergent'; return mismatch();
  }
  const checks = Object.values(result.checks);
  result.integrity = checks.includes('divergent') ? 'divergent' : checks.every(x => x === 'verified') ? 'verified' : 'unavailable';
  return result;
}
