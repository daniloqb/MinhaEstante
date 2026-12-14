import type { DurableRecordStore } from '../../../web/IndexedDbStore';
import type { RestoreExecutionRecord } from './contracts';
import { demand, restoreResolved } from './contracts';
const prefix = 'backup-restore:v1:';
export class RestoreJournal {
  constructor(private readonly records: DurableRecordStore) {}
  async get(id: string): Promise<RestoreExecutionRecord | undefined> {
    demand(/^restore-[a-f0-9-]{36}$/.test(id),'INVALID_OPERATION');
    const r = await this.records.get<RestoreExecutionRecord>(prefix+id);
    if (r) demand(r.version===1 && r.operationId===id && Array.isArray(r.files) && Array.isArray(r.receipts),'NEEDS_REVIEW');
    return r;
  }
  async start(r: RestoreExecutionRecord) {
    demand((await this.list()).every(restoreResolved),'RECOVERY_REQUIRED');
    demand(!await this.get(r.operationId),'OPERATION_EXISTS'); await this.save(r);
  }
  async save(r: RestoreExecutionRecord) { await this.records.put(prefix+r.operationId,structuredClone(r)); }
  list() { return this.records.list<RestoreExecutionRecord>(prefix); }
}
