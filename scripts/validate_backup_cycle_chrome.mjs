/** 4.4A: real UI restoration of an artifact produced by the coordinator source harness.
 * Input is a bounded, synthetic /tmp export. Every run uses a new namespace; no deletion.
 */
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validationCdp} from './lib/restoreValidationCdp.mjs';
const artifactRoot = process.env.CYCLE_EXPORT_ROOT ?? '/tmp/minhaestante-44a-exports';
if (!/^\/tmp\/minhaestante-44a1?-exports$/.test(artifactRoot)) throw Error('Exclusive synthetic artifact root required');
import {compareInventories} from '../src/dev/backupCycle/semantic.ts';
const port = Number(process.argv[2] ?? 9471), name = process.argv[3] ?? 'chrome-both';
if (!/^(chrome|firefox|android-a(?:-fixed)?|android-b)-(both|ebook|audio)$/.test(name)) throw Error('Synthetic coordinator export required');
const file = `${artifactRoot}/${name}.zip`;
const exported = JSON.parse(await readFile(file.replace(/zip$/, 'json'), 'utf8'));
const sha256 = createHash('sha256').update(await readFile(file)).digest('hex');
if (sha256 !== exported.transferSha256) throw Error('TRANSFER_MISMATCH');
const c = await validationCdp(port, t => t.url.startsWith('http://127.0.0.1:3427/'));
const output = `${artifactRoot}/${name}-chrome-restore.json`;
const report = {source: name, sha256, selection: 'CDP file input', stages: []};
const click = id => c.evaluate(`(()=>{const e=document.querySelector('[data-testid=${id}]');if(!e||e.disabled)throw Error('Unavailable control');e.click();return true})()`);
const phase = p => c.wait(`document.querySelector('[role=status]')?.dataset.phase==='${p}'&&!document.querySelector('[data-testid=refresh]').disabled`);
try {
  await c.call('Page.enable'); await c.call('Page.setInterceptFileChooserDialog', {enabled: true});
  await c.call('Page.navigate', {url: 'http://127.0.0.1:3427/diagnostics/backup-restore-execution.html'});
  await c.wait('window.restoreExecutionUi');
  report.target = await c.evaluate(`(()=>{const id=crypto.randomUUID();localStorage.setItem('restore-execution-synthetic-43b-id',id);return id})()`);
  await c.call('Page.reload', {ignoreCache: true}); await phase('empty');
  await click('select'); await c.wait(`document.querySelector('[data-testid=zip-input]')`);
  const {root} = await c.call('DOM.getDocument'), {nodeId} = await c.call('DOM.querySelector', {nodeId: root.nodeId, selector: '[data-testid=zip-input]'});
  await c.call('DOM.setFileInputFiles', {nodeId, files: [file]}); await phase('selected'); report.stages.push('selection');
  await click('inspect'); await phase('preliminary'); report.stages.push('preliminary');
  await click('verify'); await phase('verified'); report.stages.push('verified-plan');
  await click('consent'); await click('execute'); await phase('complete'); report.stages.push('reconciled');
  await c.wait(`document.querySelectorAll('[data-testid=library] img').length===3&&[...document.querySelectorAll('[data-testid=library] img')].every(i=>i.complete&&i.naturalWidth>0)`);
  report.before = await c.evaluate('window.restoreExecutionUi.inventory()');
  report.comparison = compareInventories(exported.expected, report.before.inventory);
  if (report.comparison.status !== 'equivalent' || report.before.integrity !== 'verified') throw Error('SEMANTIC_DIVERGENCE');
  await c.call('Page.reload', {ignoreCache: true}); await phase('complete');
  for (let i = 0; i < 2; i++) {await click('recover'); await phase('complete');}
  report.after = await c.evaluate('window.restoreExecutionUi.inventory()');
  report.reopened = compareInventories(report.before.inventory, report.after.inventory);
  if (report.reopened.status !== 'equivalent' || JSON.stringify(report.before.identities) !== JSON.stringify(report.after.identities)) throw Error('RECOVERY_CHANGED_DOMAIN');
  report.stages.push('reopened', 'recovery-twice'); report.status = 'equivalent';
} finally {await writeFile(output, JSON.stringify(report, null, 2)); c.close();}
console.log(JSON.stringify({source: name, status: report.status, stages: report.stages, counts: report.after?.inventory.counts}));
