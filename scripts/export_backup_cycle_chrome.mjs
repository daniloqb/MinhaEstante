/** Run with an exclusive Chrome profile at the DEV cycle page; bounded synthetic exports only. */
import {mkdir, writeFile, access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validationCdp} from './lib/restoreValidationCdp.mjs';
const artifactRoot = process.env.CYCLE_EXPORT_ROOT ?? '/tmp/minhaestante-44a-exports';
if (!/^\/tmp\/minhaestante-44a1?-exports$/.test(artifactRoot)) throw Error('Exclusive synthetic artifact root required');
const artifactPrefix = process.env.CYCLE_EXPORT_PREFIX ?? 'chrome';
if (!/^(chrome|web-b)$/.test(artifactPrefix)) throw Error('Synthetic source prefix required');
const c = await validationCdp(Number(process.argv[2] ?? 9471), t => t.url.startsWith('http://127.0.0.1:3427/diagnostics/backup-cycle.html'));
try {
  await c.wait('window.backupCycle');
  await mkdir(artifactRoot, {recursive: true});
  for (const [name, includeEbooks, includeAudiobooks] of [['legacy', false, false], ['ebook', true, false], ['audio', false, true], ['both', true, true]]) {
    if (await access(`${artifactRoot}/${artifactPrefix}-${name}.zip`).then(() => true, () => false)) throw Error('Previous synthetic evidence must be retained; choose a new artifact prefix/root');
    const result = await c.evaluate(`window.backupCycle.export(${JSON.stringify({includeEbooks, includeAudiobooks})})`);
    const bytes = Buffer.from(await c.evaluate(`window.backupCycle.bytes(${JSON.stringify(result.operationId ?? result.report.operationId)})`), 'base64');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== (result.sha256 ?? result.report.receipt.zipSha256)) throw Error('TRANSFER_MISMATCH');
    await writeFile(`${artifactRoot}/${artifactPrefix}-${name}.zip`, bytes, {flag: 'wx'});
    await writeFile(`${artifactRoot}/${artifactPrefix}-${name}.json`, JSON.stringify({...result, transferSha256: sha256}, null, 2), {flag: 'wx'});
    console.log(JSON.stringify({name, bytes: bytes.length, sha256, counts: result.expected?.counts}));
  }
} finally {c.close();}
