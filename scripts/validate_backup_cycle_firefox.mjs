/** Real Firefox coordinator/Worker/OPFS and UI restore. DataTransfer selection is explicit. */
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {compareInventories} from '../src/dev/backupCycle/semantic.ts';
const artifactRoot = process.env.CYCLE_EXPORT_ROOT ?? '/tmp/minhaestante-44a-exports';
if (!/^\/tmp\/minhaestante-44a1?-exports$/.test(artifactRoot)) throw Error('Exclusive synthetic artifact root required');
const socket = new WebSocket(`ws://127.0.0.1:${Number(process.argv[2] ?? 9472)}/session`);
await new Promise((resolve, reject) => {socket.onopen = resolve; socket.onerror = reject;});
let serial = 0, context; const pending = new Map();
socket.onmessage = e => {const m = JSON.parse(e.data), p = pending.get(m.id); if (p) {pending.delete(m.id); m.type === 'error' ? p.reject(Error(m.error)) : p.resolve(m.result);}};
const call = (method, params = {}) => new Promise((resolve, reject) => {const id = ++serial; pending.set(id, {resolve, reject}); socket.send(JSON.stringify({id, method, params}));});
async function evaluate(expression) {
  const r = await call('script.evaluate', {expression: `(async()=>JSON.stringify(await (${expression})))()`, target: {context}, awaitPromise: true, userActivation: true});
  if (r.type === 'exception') throw Error('Synthetic page evaluation failed'); return JSON.parse(r.result.value ?? 'null');
}
async function until(expression) {for (let i = 0; i < 1200; i++) {if (await evaluate(`!!(${expression})`)) return; await new Promise(r => setTimeout(r, 100));} throw Error('Synthetic state timeout');}
const click = id => evaluate(`(()=>{const e=document.querySelector('[data-testid=${id}]');if(!e||e.disabled)throw Error('Unavailable control');e.click();return true})()`);
const phase = p => until(`document.querySelector('[role=status]')?.dataset.phase==='${p}'&&!document.querySelector('[data-testid=refresh]').disabled`);
try {
  await call('session.new', {capabilities: {}}); context = (await call('browsingContext.create', {type: 'tab'})).context;
  const sourceOnly = process.argv[3];
  if (sourceOnly && !/^(android-a(?:-fixed)?|android-b)-both$/.test(sourceOnly)) throw Error('Synthetic source required');
  if (!sourceOnly) {
  await call('browsingContext.navigate', {context, url: 'http://127.0.0.1:3427/diagnostics/backup-cycle.html', wait: 'complete'});
  await until('window.backupCycle');
  const exported = await evaluate('window.backupCycle.export({includeEbooks:true,includeAudiobooks:true})');
  const bytes = Buffer.from(await evaluate(`window.backupCycle.bytes(${JSON.stringify(exported.report.operationId)})`), 'base64');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== exported.report.receipt.zipSha256) throw Error('TRANSFER_MISMATCH');
  await writeFile(`${artifactRoot}/firefox-both.zip`, bytes);
  await writeFile(`${artifactRoot}/firefox-both.json`, JSON.stringify({...exported, transferSha256: sha256}, null, 2));
  }
  for (const name of sourceOnly ? [sourceOnly] : ['chrome-both', 'firefox-both']) {
    const source = JSON.parse(await readFile(`${artifactRoot}/${name}.json`, 'utf8'));
    const input = await readFile(`${artifactRoot}/${name}.zip`);
    if (createHash('sha256').update(input).digest('hex') !== source.transferSha256) throw Error('TRANSFER_MISMATCH');
    await call('browsingContext.navigate', {context, url: 'http://127.0.0.1:3427/diagnostics/backup-restore-execution.html', wait: 'complete'});
    await until('window.restoreExecutionUi');
    const target = await evaluate(`(()=>{const id=crypto.randomUUID();localStorage.setItem('restore-execution-synthetic-43b-id',id);return id})()`);
    await call('browsingContext.reload', {context, wait: 'complete'}); await phase('empty');
    await click('select'); await until(`document.querySelector('[data-testid=zip-input]')`);
    await evaluate(`(()=>{const data=atob(${JSON.stringify(input.toString('base64'))}), bytes=Uint8Array.from(data,c=>c.charCodeAt(0)),dt=new DataTransfer();dt.items.add(new File([bytes],'synthetic-44a.zip',{type:'application/zip'}));const e=document.querySelector('[data-testid=zip-input]');e.files=dt.files;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
    await phase('selected'); await click('inspect'); await phase('preliminary'); await click('verify'); await phase('verified');
    await click('consent'); await click('execute'); await phase('complete');
    const before = await evaluate('window.restoreExecutionUi.inventory()'), comparison = compareInventories(source.expected, before.inventory);
    if (comparison.status !== 'equivalent' || before.integrity !== 'verified') throw Error('SEMANTIC_DIVERGENCE');
    await call('browsingContext.reload', {context, wait: 'complete'}); await phase('complete');
    for (let i = 0; i < 2; i++) {await click('recover'); await phase('complete');}
    const after = await evaluate('window.restoreExecutionUi.inventory()'), reopened = compareInventories(before.inventory, after.inventory);
    if (reopened.status !== 'equivalent' || JSON.stringify(before.identities) !== JSON.stringify(after.identities)) throw Error('RECOVERY_CHANGED_DOMAIN');
    await writeFile(`${artifactRoot}/${name}-firefox-restore.json`, JSON.stringify({source: name, target, selection: 'DataTransfer into file input', before, after, comparison, reopened, status: 'equivalent'}, null, 2));
    console.log(JSON.stringify({source: name, destination: 'firefox', status: 'equivalent', counts: after.inventory.counts}));
  }
} finally {await call('session.end').catch(() => {}); socket.close();}
