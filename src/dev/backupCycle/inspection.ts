import type {RestoredLibraryInspection} from '../../services/storage/backupV2/restore/execution/inspection';
import type {RestoreExecutionRecord} from '../../services/storage/backupV2/restore/execution/contracts';
import {semanticInventory, type FileObservation} from './semantic';

/** Read-only validation observer; byte evidence comes exclusively from the runtime's readback. */
export async function inspectedInventory(value: RestoredLibraryInspection, operations: readonly RestoreExecutionRecord[]) {
  const observations: FileObservation[] = [];
  for (const receipt of operations.find(o => o.operationId === value.operationId)?.receipts ?? []) {
    const i = receipt.intent;
    let decoded: boolean | undefined;
    if (i.kind === 'cover') {
      const blob = value.covers[i.bookUuid];
      if (blob) {
        const url = URL.createObjectURL(blob);
        try {const img = new Image(); img.src = url; await img.decode(); decoded = img.naturalWidth > 0 && img.naturalHeight > 0;}
        catch {decoded = false;} finally {URL.revokeObjectURL(url);}
      }
    }
    observations.push({bookUuid: i.bookUuid, kind: i.kind, type: i.type, format: i.format,
      sizeBytes: i.sizeBytes, sha256: i.sha256, decoded,
      readback: value.integrity === 'verified' && value.availability[i.childId] === 'verified' ? 'verified' : 'unavailable'});
  }
  return {integrity: value.integrity, inventory: semanticInventory(value.catalog, observations),
    identities: value.identities, states: operations.map(o => ({operationId: o.operationId, state: o.state}))};
}
