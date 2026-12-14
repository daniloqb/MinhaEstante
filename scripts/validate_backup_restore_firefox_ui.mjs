/** Firefox BiDi UI validation in an explicitly started exclusive synthetic profile.
 * File selection is injected through DataTransfer; no claim of OS picker validation.
 */
import {writeFile} from 'node:fs/promises';
const origin=process.env.RESTORE_UI_ORIGIN??'http://127.0.0.1:3427';
if(!/^http:\/\/127\.0\.0\.1:(3427|3429)$/.test(origin))throw Error('Exclusive loopback origin required');
const socket = new WebSocket(`ws://127.0.0.1:${process.argv[2] ?? '9462'}/session`);
await new Promise((resolve, reject) => {socket.onopen = resolve; socket.onerror = reject;});
let serial = 0, context; const pending = new Map(), checks = [];
socket.onmessage = e => {const m = JSON.parse(e.data), p = pending.get(m.id); if (p) {pending.delete(m.id); m.type === 'error' ? p.reject(Error(m.error)) : p.resolve(m.result);}};
const call = (method, params = {}) => new Promise((resolve, reject) => {const id = ++serial; pending.set(id, {resolve, reject}); socket.send(JSON.stringify({id, method, params}));});
async function evaluate(expression) {
  const r = await call('script.evaluate', {expression: `(async()=>JSON.stringify(await (${expression})))()`, target: {context}, awaitPromise: true, userActivation: true});
  if (r.type === 'exception') throw Error('Synthetic page evaluation failed'); return JSON.parse(r.result.value ?? 'null');
}
async function until(test) {for (let i = 0; i < 1200; i++) {if (await evaluate(`!!(${test})`)) return; await new Promise(r => setTimeout(r, 100));} throw Error('UI wait timed out');}
const click = id => evaluate(`(()=>{const e=document.querySelector('[data-testid=${id}]');if(!e||e.disabled)throw Error('Unavailable control');e.click();return true;})()`);
const check = (name, pass) => {checks.push({name, pass}); if (!pass) throw Error(`UI check failed: ${name}`);};
try {
  await call('session.new', {capabilities: {}}); context = (await call('browsingContext.create', {type: 'tab'})).context;
  await call('browsingContext.navigate', {context, url: `${origin}/diagnostics/backup-restore-execution.html?ui=${crypto.randomUUID()}`, wait: 'complete'});
  await until("window.restoreExecutionUi && document.querySelector('[data-testid=library]') && !document.querySelector('[data-testid=refresh]').disabled");
  await evaluate("(localStorage.setItem('restore-execution-synthetic-43b-id',crypto.randomUUID()),true)");
  await call('browsingContext.reload',{context,wait:'complete'});
  await until("window.restoreExecutionUi && document.querySelector('[data-testid=library]') && !document.querySelector('[data-testid=refresh]').disabled");
  await evaluate('(async()=>{window.__syntheticSource=await window.restoreExecutionUi.fixture();return true;})()');
  await click('select'); await until("document.querySelector('[data-testid=zip-input]')");
  await evaluate("(()=>{const input=document.querySelector('[data-testid=zip-input]'),dt=new DataTransfer();dt.items.add(window.__syntheticSource);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));delete window.__syntheticSource;return true;})()");
  await until("!document.querySelector('[data-testid=inspect]').disabled"); await click('inspect');
  await until("!document.querySelector('[data-testid=refresh]').disabled");
  check('preliminary', await evaluate("document.querySelector('[role=status]').dataset.phase==='preliminary'"));
  await click('verify'); await until("!document.querySelector('[data-testid=refresh]').disabled");
  const phase = await evaluate("document.querySelector('[role=status]').dataset.phase");
  if (phase !== 'verified') {console.log(JSON.stringify({inspectionPhase: phase, codes: await evaluate("[...document.querySelectorAll('code')].map(e=>e.textContent)")}));}
  check('integral-verification', phase === 'verified');
  await until("document.querySelectorAll('.books img').length===3&&[...document.querySelectorAll('.books img')].every(x=>x.complete&&x.naturalWidth>0)"); check('source-cover-previews',true);
  check('explicit-consent-required', await evaluate("document.querySelector('[data-testid=execute]').disabled"));
  await click('consent'); await click('execute'); await until("!document.querySelector('[data-testid=refresh]').disabled");
  check('reconciled', await evaluate("document.querySelector('[role=status]').dataset.phase==='complete'"));
  await until("document.querySelectorAll('[data-testid=library] img').length===3&&[...document.querySelectorAll('[data-testid=library] img')].every(e=>e.complete&&e.naturalWidth>0)");
  check('decoded-covers', true);
  const library = await evaluate('window.restoreExecutionUi.library()');
  check('catalog-media-history', library.integrity === 'verified' && library.catalog.books.length === 3 && library.catalog.attachments.length === 3 && library.catalog.sessions.length === 3);
  await call('browsingContext.reload', {context, wait: 'complete'});
  await until("document.querySelector('[role=status]')?.dataset.phase==='complete'&&!document.querySelector('[data-testid=refresh]').disabled");
  await click('recover'); await until("!document.querySelector('[data-testid=refresh]').disabled");
  check('reopen-recovery-no-duplicates', (await evaluate('window.restoreExecutionUi.library()')).catalog.books.length === 3);
} finally {
  const report = {checks, passed: checks.filter(x => x.pass).length, total: checks.length}; console.log(JSON.stringify(report));
  await writeFile('/tmp/minhaestante-43c-firefox-ui.json', JSON.stringify(report, null, 2));
  await call('session.end').catch(() => {}); socket.close();
}
