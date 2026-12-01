// Avalia uma expressão JavaScript numa página aberta com --remote-debugging-port.
// Uso: node cdp.js <porta> "<expressão>" [filtro-de-url]
// A expressão pode ser async (o resultado da Promise é devolvido). Imprime o valor em JSON.
// Também é módulo: require('./cdp').evaluate(porta, expr, { urlPrefix }).

async function pageTarget(port, urlPrefix) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const pages = list.filter((t) => t.type === 'page' && (!urlPrefix || t.url.startsWith(urlPrefix)));
  if (!pages.length) throw new Error(`nenhuma página${urlPrefix ? ' em ' + urlPrefix : ''} na porta ${port}`);
  return pages[0];
}

async function evaluate(port, expression, { urlPrefix, timeoutMs = 60000 } = {}) {
  const page = await pageTarget(port, urlPrefix);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('CDP: não abriu o WebSocket')), { once: true });
  });
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP: sem resposta')), timeoutMs);
      ws.addEventListener('message', (m) => {
        const d = JSON.parse(m.data);
        if (d.id !== 1) return;
        clearTimeout(timer);
        if (d.error) return reject(new Error(d.error.message));
        const r = d.result;
        if (r.exceptionDetails) return reject(new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
        resolve(r.result.value);
      });
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
  } finally {
    ws.close();
  }
}

module.exports = { evaluate, pageTarget };

if (require.main === module) {
  const [port, expression, urlPrefix] = process.argv.slice(2);
  if (!port || !expression) {
    console.error('Uso: node cdp.js <porta> "<expressão>" [filtro-de-url]');
    process.exit(2);
  }
  evaluate(port, expression, { urlPrefix })
    .then((v) => { console.log(JSON.stringify(v, null, 1)); })
    .catch((e) => { console.error('Erro:', e.message); process.exit(1); });
}
