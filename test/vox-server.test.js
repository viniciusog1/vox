// Servidor do Vox separado do Electron (src/server/vox-server.js): roda em Node puro, como na nuvem.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { createVoxServer } = require('../src/server/vox-server.js');
const { PROTOCOL_VERSION } = require('../src/shared/protocol.js');

const ROOT_DIR = path.join(__dirname, '..');
const relayOff = { iceServers: async () => [], status: () => ({ mode: 'off' }) };

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vox-servidor-'));
}

async function start(dataDir) {
  const vox = createVoxServer({ dataDir, rootDir: ROOT_DIR, relay: relayOff, log: () => {} });
  await vox.listen(0, '127.0.0.1');
  return { vox, port: vox.server.address().port };
}

// Cliente mínimo do protocolo Socket.io v4 (Engine.IO 4 por WebSocket): só o que o teste usa.
function connect(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    const acks = new Map();
    let nextId = 1;
    const client = {
      emit(event, payload) {
        const id = nextId++;
        return new Promise((done) => {
          acks.set(id, done);
          ws.send('42' + id + JSON.stringify([event, payload]));
        });
      },
      close() { ws.close(); }
    };
    ws.on('message', (raw) => {
      const msg = raw.toString();
      if (msg.startsWith('0')) ws.send('40');            // abriu: entra no namespace /
      else if (msg.startsWith('40')) resolve(client);     // conectado
      else if (msg === '2') ws.send('3');                 // ping → pong
      else if (msg.startsWith('43')) {                    // resposta (ack)
        const m = /^43(\d+)(.*)$/s.exec(msg);
        const done = acks.get(Number(m[1]));
        acks.delete(Number(m[1]));
        if (done) done(JSON.parse(m[2])[0]);
      }
    });
    ws.on('error', reject);
  });
}

test('roda em Node puro: entrega o site e aceita Socket.io', async () => {
  const dataDir = tempDir();
  const { vox, port } = await start(dataDir);
  try {
    const page = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<title>Vox<\/title>/);
    const handshake = await fetch(`http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`);
    assert.equal(handshake.status, 200);
    assert.match(await handshake.text(), /"sid"/);
    // Nada fora das rotas conhecidas
    assert.equal((await fetch(`http://127.0.0.1:${port}/users.json`)).status, 404);
  } finally {
    await vox.close();
  }
});

test('cadastro e login gravam na pasta de dados e sobrevivem a reiniciar o servidor', async () => {
  const dataDir = tempDir();
  let { vox, port } = await start(dataDir);
  try {
    let c = await connect(port);
    const reg = await c.emit('register', { username: 'ana', password: 'senha-teste-1', protocol: PROTOCOL_VERSION });
    assert.equal(reg.success, true, reg.message);
    assert.equal(reg.username, 'ana');
    assert.ok(reg.token);
    c.close();
    const usersFile = JSON.parse(fs.readFileSync(path.join(dataDir, 'users.json'), 'utf8'));
    assert.ok(usersFile.ana && usersFile.ana.hash && !JSON.stringify(usersFile).includes('senha-teste-1'));
    // A primeira conta cria a Casa dos Amigos e entra nela.
    const servers = JSON.parse(fs.readFileSync(path.join(dataDir, 'servers.json'), 'utf8'));
    assert.ok(Object.values(servers.servers).some((s) => s.owner === 'ana' && s.members.includes('ana')));

    await vox.close();
    ({ vox, port } = await start(dataDir));
    c = await connect(port);
    const wrong = await c.emit('login', { username: 'ana', password: 'errada', protocol: PROTOCOL_VERSION });
    assert.equal(wrong.success, false);
    const ok = await c.emit('login', { username: 'ana', password: 'senha-teste-1', protocol: PROTOCOL_VERSION });
    assert.equal(ok.success, true, ok.message);
    const resumed = await c.emit('resume', { token: reg.token, protocol: PROTOCOL_VERSION });
    assert.equal(resumed.success, true, 'a sessão de antes do reinício continua valendo');
    c.close();
  } finally {
    await vox.close();
  }
});

test('npm run server: sobe sozinho com a pasta de dados das variáveis de ambiente', async () => {
  const { spawn } = require('node:child_process');
  const dataDir = tempDir();
  const child = spawn(process.execPath, [path.join(ROOT_DIR, 'src', 'server', 'cli.js')], {
    env: { ...process.env, VOX_DATA_DIR: dataDir, PORT: '0', HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const port = await new Promise((resolve, reject) => {
      let out = '';
      const timer = setTimeout(() => reject(new Error('não subiu: ' + out)), 10000);
      child.stdout.on('data', (d) => {
        out += d;
        const m = /Rodando em http:\/\/127\.0\.0\.1:(\d+)/.exec(out);
        if (m) { clearTimeout(timer); resolve(Number(m[1])); }
      });
      child.on('exit', (code) => reject(new Error('saiu com ' + code + ': ' + out)));
    });
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
    assert.ok(fs.existsSync(path.join(dataDir, 'uploads')), 'cria as pastas de dados');
  } finally {
    child.kill();
  }
});

test('o módulo do servidor não depende do Electron', () => {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'src', 'server', 'vox-server.js'), 'utf8');
  assert.doesNotMatch(src, /require\(['"]electron['"]\)/);
  const cli = fs.readFileSync(path.join(ROOT_DIR, 'src', 'server', 'cli.js'), 'utf8');
  assert.doesNotMatch(cli, /require\(['"]electron['"]\)/);
});
