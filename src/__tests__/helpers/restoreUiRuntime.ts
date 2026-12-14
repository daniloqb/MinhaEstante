import {syntheticRestoreFixture, restoreCapabilities} from './syntheticRestoreBackup';
import {TestFiles, TestRecords, testLocks} from './OpfsTestBackend';
import {WebPersistentDatabaseAdapter} from '../../services/database/webPersistentDatabaseAdapter';
import {WebOpfsStorageProvider} from '../../services/storage/digital/web/WebOpfsStorageProvider';
import {WebRestoreStaging} from '../../services/storage/backupV2/restore/execution/web';
import {WebRestoreDomain} from '../../services/storage/backupV2/restore/execution/domain';
import {RestoreJournal} from '../../services/storage/backupV2/restore/execution/journal';
import {BackupV2RestoreExecutor} from '../../services/storage/backupV2/restore/execution/BackupV2RestoreExecutor';
import {BackupV2RestorePlanner} from '../../services/storage/backupV2/restore/BackupV2RestorePlanner';
import {inspectRestoreZip} from '../../services/storage/backupV2/restore/inspectZip';
import {inspectRestoredLibrary} from '../../services/storage/backupV2/restore/execution/inspection';
import {RestoreProgressTracker, type RestoreUiAdapter, type RestoreUiAnalysis} from '../../dev/backupRestoreUi/model';

export async function restoreUiRuntime(checkpoint?: (point: string) => Promise<void>) {
  const fixture = await syntheticRestoreFixture(), zip = await fixture.zip(), records = new TestRecords();
  class Files extends TestFiles {
    async writeStream(area: 'staging' | 'committed', token: string, stream: ReadableStream<Uint8Array>, max: number, signal?: AbortSignal) {
      const blob = await new Response(stream).blob(); if (blob.size > max) throw Error('limit'); await this.write(area, token, blob, signal);
    }
  }
  const files = new Files(), lock = testLocks(), db = new WebPersistentDatabaseAdapter(records, lock);
  const domain = new WebRestoreDomain(db), journal = new RestoreJournal(records);
  const provider = new WebOpfsStorageProvider({records, files, lock, available: () => true,
    storage: {estimate: async () => ({quota: 1024 ** 3, usage: 0})} as StorageManager});
  await provider.interaction.requestConfiguration({interaction: 'user-initiated'});
  const staging = new WebRestoreStaging(provider, files), tracker = new RestoreProgressTracker();
  let analysis: RestoreUiAnalysis | undefined, abort = new AbortController();
  let progress: Parameters<RestoreUiAdapter['execute']>[0] | undefined;
  const planner = new BackupV2RestorePlanner({catalog: {read: () => domain.read()}, inspect: inspectRestoreZip, capabilities: async () => restoreCapabilities()});
  const executor = new BackupV2RestoreExecutor({planner, domain, staging, lock, assertIsolatedDev: async () => {},
    checkpoint: async point => {progress?.(tracker.checkpoint(point)); await checkpoint?.(point);}}, journal);
  const inspect = () => inspectRestoredLibrary({domain, journal, verify: r => staging.verify(r), readCover: r => staging.readCover(r)});
  const adapter: RestoreUiAdapter = {
    platform: 'web', async select() {return {label: 'synthetic.zip'};},
    async inspect() {abort = new AbortController(); return planner.inspect(zip, {complete: false, signal: abort.signal});},
    async analyze() {abort = new AbortController(); analysis = await planner.analyze(zip, 'ui-test', {signal: abort.signal}); return analysis;},
    async execute(p) {progress = p; abort = new AbortController(); tracker.reset(analysis!.inspection);
      return executor.execute(await executor.authorize(zip, analysis!.plan, {intent: 'restore-synthetic-empty-library', signal: abort.signal}), {signal: abort.signal});},
    cancel() {abort.abort();}, operations: () => journal.list(), recover: id => executor.recover(id), library: inspect,
  };
  return {fixture, zip, records, files, db, domain, journal, staging, planner, executor, adapter, inspect};
}
