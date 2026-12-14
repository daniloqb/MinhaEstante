/** CDP UI exercise against a fresh loopback-only Chrome profile and synthetic ZIPs.
 * Uses the file input and visible controls. Never clears storage or calls execute through a diagnostic bridge.
 */
import {writeFile} from 'node:fs/promises';
const port = process.argv[2] ?? '9460', root = '/tmp/minhaestante-43c-fixtures';
const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const tab = tabs.find(t => t.url === 'http://127.0.0.1:3427/diagnostics/backup-restore-execution.html');
if (!tab) throw Error('Exclusive loopback DEV tab required');
const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {socket.onopen = resolve; socket.onerror = reject;});
let serial = 0, loaded; const pending = new Map();
socket.onmessage = e => {const m = JSON.parse(e.data); if(m.method==='Page.loadEventFired') loaded?.(); const p = pending.get(m.id); if (p) {pending.delete(m.id); m.error ? p.reject(Error(p.method + ': ' + m.error.message)) : p.resolve(m.result);}};
const call = (method, params = {}) => new Promise((resolve, reject) => {const id = ++serial; pending.set(id, {resolve, reject, method}); socket.send(JSON.stringify({id, method, params}));});
const evaluate = async expression => {const r = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true, userGesture: true}).catch(e=>{throw Error(e.message+' at '+expression.slice(0,100));}); if (r.exceptionDetails) throw Error('Page evaluation failed'); return r.result.value;};
const delay = () => new Promise(r => setTimeout(r, 100));
async function until(expression) {for (let i = 0; i < 1200; i++) {if (await evaluate('!!(' + expression + ')')) return; await delay();} throw Error('UI wait timed out');}
const checks = [];
const check = (name, pass) => {checks.push({name, pass}); if (!pass) throw Error(`UI check failed: ${name}`);};
async function click(testid) {
  const point = await evaluate(`(()=>{const e=document.querySelector('[data-testid="${testid}"]');if(!e||e.disabled)throw Error('Control unavailable');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent', {type: 'mousePressed', button: 'left', clickCount: 1, ...point});
  await call('Input.dispatchMouseEvent', {type: 'mouseReleased', button: 'left', clickCount: 1, ...point});
}
async function reload() {
  const event=new Promise(resolve=>{loaded=resolve;}); await call('Page.reload',{ignoreCache:true}); await event; loaded=undefined;
}
async function fresh() {
  await evaluate("localStorage.setItem('restore-execution-synthetic-43b-id',crypto.randomUUID())");
  await reload(); await until("!!document.querySelector('[data-testid=select]:not(:disabled)') && !!document.querySelector('[data-testid=library]')");
}
async function select(filename) {
  await click('select'); await until("!!document.querySelector('[data-testid=zip-input]')");
  const {root: documentRoot} = await call('DOM.getDocument'), {nodeId} = await call('DOM.querySelector', {nodeId: documentRoot.nodeId, selector: '[data-testid=zip-input]'});
  await call('DOM.setFileInputFiles', {nodeId, files: [`${root}/${filename}`]});
  await until("document.querySelector('[role=status]').dataset.phase==='selected' && !document.querySelector('[data-testid=inspect]').disabled");
}
try {
  await call('Page.enable'); await call('Page.setInterceptFileChooserDialog', {enabled: true});
  await fresh(); check('initial-empty', await evaluate("document.querySelector('[role=status]').dataset.phase==='empty'"));
  await select('valid.zip'); await click('inspect'); await until("document.querySelector('[role=status]').dataset.phase==='preliminary'");
  check('preliminary-not-integral', await evaluate("!document.querySelector('[data-testid=execute]')"));
  await click('verify'); await until("document.querySelector('[role=status]').dataset.phase==='verified'");
  await until("document.querySelectorAll('.books img').length===1 && [...document.querySelectorAll('.books img')].every(x=>x.complete&&x.naturalWidth>0)"); check('source-cover-preview',true);
  check('authorization-required', await evaluate("document.querySelector('[data-testid=execute]').disabled"));
  await evaluate("document.querySelector('[data-testid=consent]').focus()");
  await call('Input.dispatchKeyEvent', {type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32});
  await call('Input.dispatchKeyEvent', {type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32});
  await until("!document.querySelector('[data-testid=execute]').disabled"); check('keyboard-consent', true);
  await click('execute'); await until("document.querySelector('[role=status]').dataset.phase==='complete'");
  await until("[...document.querySelectorAll('[data-testid=library] img')].length===1 && [...document.querySelectorAll('[data-testid=library] img')].every(x=>x.complete&&x.naturalWidth>0)");
  check('covers-decoded', true); check('focus-after-completion', await evaluate("document.activeElement.getAttribute('role')==='status'"));
  const library = await evaluate('window.restoreExecutionUi.library()');
  check('integral-readback', library.integrity === 'verified' && library.catalog.books.length === 2 && library.catalog.attachments.length === 3);
  check('history-preserved', library.catalog.positions.length === 1 && library.catalog.sessions.length === 1 && library.catalog.progress.length === 1);
  for (const locale of ['pt-BR', 'en-US', 'es-ES', 'fr-FR', 'de-DE', 'it-IT']) {
    await evaluate(`(()=>{const e=document.querySelector('[data-testid=language]');e.value='${locale}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await until(`document.documentElement.lang==='${locale}'`); check(`language-${locale}`, await evaluate("document.querySelector('h1').textContent.trim().length>0"));
  }
  await call('Emulation.setDeviceMetricsOverride', {width: 360, height: 800, deviceScaleFactor: 1, mobile: false});
  check('mobile-width', await evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth'));
  await evaluate("(document.documentElement.style.zoom='2',true)");
  check('css-zoom-200-percent', await evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth'));
  await evaluate("(document.documentElement.style.zoom='1',true)"); await call('Emulation.clearDeviceMetricsOverride');
  await writeFile('/tmp/minhaestante-43c-ui.png', Buffer.from((await call('Page.captureScreenshot', {captureBeyondViewport: true})).data, 'base64'));
  await reload(); await until("document.querySelector('[role=status]')?.dataset.phase==='complete'");
  await click('recover'); await until("document.querySelector('[data-testid=refresh]:not(:disabled)')");
  const reopened = await evaluate('window.restoreExecutionUi.library()'); check('reopened-no-duplicates', reopened.integrity === 'verified' && reopened.catalog.books.length === 2);
  await select('valid.zip'); await click('inspect'); await until("document.querySelector('[role=status]').dataset.phase==='preliminary'");
  await click('verify'); await until("document.querySelector('[role=status]').dataset.phase==='blocked'"); check('occupied-library-blocked', await evaluate("document.querySelector('[data-testid=execute]').disabled"));
  for (const [file, expected] of [['legacy.zip', 'blocked'], ['invalid.zip', 'failed'], ['unknown.zip', 'failed']]) {
    await fresh(); await select(file); await click('inspect'); await until(`document.querySelector('[role=status]').dataset.phase==='${expected}'`);
    check(file, await evaluate("!document.querySelector('[data-testid=execute]')"));
  }
  await fresh(); await click('select'); await evaluate("document.querySelector('[data-testid=zip-input]').dispatchEvent(new Event('cancel'))");
  await until("document.querySelector('[role=status]').dataset.phase==='cancelled'"); check('picker-cancel-and-focus', await evaluate("document.activeElement.getAttribute('role')==='status'"));
  check('accessible-status', await evaluate("!!document.querySelector('[role=status][aria-live=polite]')"));
} finally {
  const result = {checks, passed: checks.filter(x => x.pass).length, total: checks.length};
  await writeFile('/tmp/minhaestante-43c-chrome-ui.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result)); socket.close();
}
