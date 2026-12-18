/** Test-only loopback CDP client. Callers select their own synthetic browser/app target. */
export async function validationCdp(port, predicate) {
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const tab = tabs.find(predicate); if (!tab) throw Error('Exclusive synthetic target required');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {socket.onopen = resolve; socket.onerror = reject;});
  let serial = 0; const pending = new Map();
  socket.onmessage = event => {const m = JSON.parse(event.data), p = pending.get(m.id); if (p) {pending.delete(m.id); clearTimeout(p.timer); m.error ? p.reject(Error('CDP request failed: ' + p.method)) : p.resolve(m.result);}};
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++serial, timer = setTimeout(() => {pending.delete(id); reject(Error('CDP timeout: ' + method));}, 120000);
    pending.set(id, {resolve, reject, timer, method}); socket.send(JSON.stringify({id, method, params}));
  });
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true, userGesture: true});
    if (result.exceptionDetails) throw Error('Synthetic evaluation failed'); return result.result.value;
  };
  const wait = async expression => {for (let i = 0; i < 1200; i++) {if (await evaluate('!!(' + expression + ')')) return; await new Promise(r => setTimeout(r, 100));} throw Error('Synthetic state timeout');};
  return {call, evaluate, wait, close: () => socket.close()};
}
