/** Physical restoretest probes. Both UUIDs must name explicitly authorized synthetic sources.
 * No SQL, filesystem path, output picker or source mutation. Native references/session tokens
 * stay in memory; the evidence file contains only probe names and result codes.
 */
import {writeFile} from 'node:fs/promises';
import {validationCdp} from './lib/restoreValidationCdp.mjs';
const [port, a, b] = process.argv.slice(2);
if (!/^\d{4,5}$/.test(port ?? '') || ![a,b].every(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id ?? '')) || a === b) throw Error('Two explicit synthetic UUIDs required');
const output = '/tmp/minhaestante-44a1-exports/native-isolation.json';
const c = await validationCdp(Number(port), t => t.title === 'Restore Android TEST' && t.url === 'https://localhost/');
const native = (plugin, method, args) => c.evaluate(`Capacitor.nativePromise(${JSON.stringify(plugin)},${JSON.stringify(method)},${JSON.stringify(args)})`);
const exportCall = (method, args) => native('SyntheticBackupExport', method, args);
const results = [];
async function expect(name, request, code) {
  const reply = await request;
  const observed = reply.status === 'success' ? 'success' : reply.code;
  results.push({name, expected: code, observed, passed: observed === code});
  if (observed !== code) throw Error('Probe failed: ' + name);
  return reply.value;
}
function descriptor(record) {
  if (record.state !== 'RECONCILED') throw Error('Reconciled source required');
  const receipt = record.receipts.find(r => r.intent.kind === 'media'), i = receipt.intent;
  return {bookId: record.commit.identities.books[i.bookUuid], bookUuid: i.bookUuid,
    attachmentId: record.commit.identities.attachments[i.attachmentId], storageReference: receipt.stored.file.storageReference,
    type: i.type, format: i.format, sizeBytes: i.sizeBytes, sha256: i.sha256};
}
let credentials;
try {
  const available = await c.evaluate(`({synthetic:Capacitor.isPluginAvailable('SyntheticBackupExport'),original:Capacitor.isPluginAvailable('BackupV2Export')})`);
  if (!available.synthetic || available.original) throw Error('Isolated plugin registration required');
  results.push({name: 'original DEV plugin absent in restoretest', passed: true});
  const read = async targetId => {
    const reply = await native('BackupRestoreExecution', 'readJournal', {targetId, list: true});
    if (reply.status !== 'success' || reply.value.records.length !== 1) throw Error('Explicit source journal required');
    return descriptor(reply.value.records[0]);
  };
  // Read both authorized identities BEFORE opening either export source.
  const da = await read(a), db = await read(b);
  if (da.storageReference === db.storageReference || da.bookUuid === db.bookUuid || da.attachmentId === db.attachmentId) throw Error('Independent sources required');
  await expect('nonexistent identity', exportCall('openSource', {targetId: crypto.randomUUID()}), 'ISOLATION_REQUIRED');
  let proof = await expect('open source A', exportCall('openSource', {targetId: a}), 'success');
  credentials = {targetId: a, sessionToken: proof.sessionToken};
  await expect('owned A media', exportCall('validateSources', {...credentials, sources: [da]}), 'success');
  await expect('second source while A active', exportCall('openSource', {targetId: b}), 'CONFLICT');
  await expect('second A session', exportCall('openSource', {targetId: a}), 'CONFLICT');
  await expect('target switch', exportCall('revalidateSource', {...credentials, targetId: b}), 'INVALID_SESSION');
  await expect('invalid session token', exportCall('revalidateSource', {...credentials, sessionToken: crypto.randomUUID()}), 'INVALID_SESSION');
  for (const field of ['tree', 'journalTargetId', 'databaseName', 'sql']) {
    await expect('reject caller ' + field, exportCall('revalidateSource', {...credentials, [field]: b}), 'INVALID_REFERENCE');
  }
  await expect('B file descriptor under A', exportCall('validateSources', {...credentials, sources: [db]}), 'OWNERSHIP_MISMATCH');
  for (const [name, patch] of [['B reference', {storageReference: db.storageReference}], ['B book', {bookUuid: db.bookUuid}],
    ['wrong category', {type: da.type === 'ebook' ? 'audiobook' : 'ebook'}], ['wrong size', {sizeBytes: da.sizeBytes + 1}], ['wrong SHA', {sha256: '0'.repeat(64)}]]) {
    await expect(name, exportCall('validateSources', {...credentials, sources: [{...da, ...patch}]}), 'OWNERSHIP_MISMATCH');
  }
  await expect('restore cannot acquire export lease', native('BackupRestoreExecution', 'acquire', {targetId: a}), 'OPERATION_CONFLICT');
  await expect('source still current', exportCall('revalidateSource', credentials), 'success');
  await exportCall('closeSource', credentials); credentials = undefined;
  const grant = await expect('restore lease before export', native('BackupRestoreExecution', 'acquire', {targetId: b}), 'success');
  await expect('export cannot acquire restore lease', exportCall('openSource', {targetId: b}), 'CONFLICT');
  await native('BackupRestoreExecution', 'release', {targetId: b, lease: grant.lease});
  proof = await expect('open source B', exportCall('openSource', {targetId: b}), 'success');
  credentials = {targetId: b, sessionToken: proof.sessionToken};
  await expect('owned B media', exportCall('validateSources', {...credentials, sources: [db]}), 'success');
  await expect('A file descriptor under B', exportCall('validateSources', {...credentials, sources: [da]}), 'OWNERSHIP_MISMATCH');
  await expect('A journal under B', exportCall('revalidateSource', {...credentials, journalTargetId: a}), 'INVALID_REFERENCE');
  await expect('restore lease is not export session', exportCall('revalidateSource', {...credentials, sessionToken: grant.lease}), 'INVALID_SESSION');
  await writeFile(output, JSON.stringify({synthetic: true, sourceA: a, sourceB: b, results, expiryPending: process.argv.includes('--expiry')}, null, 2));
  console.log(JSON.stringify({probesPassed: results.length, expiryPending: process.argv.includes('--expiry')}));
  if (process.argv.includes('--expiry')) {
    // Process stays asynchronous; the parent continues other validation. No wall-clock override.
    await new Promise(resolve => setTimeout(resolve, proof.expiresInMs + 1000));
    await expect('real five-minute session expiry', exportCall('revalidateSource', credentials), 'SESSION_EXPIRED');
  }
} finally {
  if (credentials) await exportCall('closeSource', credentials);
  await writeFile(output, JSON.stringify({synthetic: true, sourceA: a, sourceB: b, results}, null, 2));
  c.close();
}
