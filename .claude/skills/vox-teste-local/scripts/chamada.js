#!/usr/bin/env node
// Chamada de teste do Vox, toda local e descartável: servidor numa pasta temporária, clientes
// (app desktop e/ou site no Edge/Chrome) com microfone simulado (um tom diferente por cliente),
// contas de teste criadas no servidor temporário, todos na mesma voz. Mede se cada um ouve cada
// outro (bytes e energia de áudio chegando) e se o aviso de "navegador bloqueando a voz" apareceu.
// No fim fecha tudo e apaga a pasta (a não ser com --manter). Nunca toca a nuvem nem os dados reais.
//
// Uso (na raiz do repositório):
//   node .claude/skills/vox-teste-local/scripts/chamada.js [--modo app-site|app-app|site-site|app|site]
//        [--espera 8] [--porta 3105] [--manter] [--mudo <n>]
// --mudo <n>: o cliente n (0 = primeiro) aperta o mudo do Vox depois de entrar; serve para
//   conferir que o teste acusa "NÃO" quando alguém não fala.
// Saída: relatório em JSON e uma linha por par "A ouve B: sim/não". Código 0 = todos se ouvem.

const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { evaluate } = require('./cdp');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
const flag = (name) => args.includes('--' + name);
const MODE = opt('modo', 'app-site');
const WAIT_S = Number(opt('espera', 8));
const PORT = Number(opt('porta', 3105));
const KEEP = flag('manter');
const ROOT = process.cwd();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KINDS = { 'app-site': ['app', 'site'], 'app-app': ['app', 'app'], 'site-site': ['site', 'site'], app: ['app'], site: ['site'] }[MODE];
if (!KINDS) { console.error('Modo desconhecido: ' + MODE); process.exit(2); }
if (!fs.existsSync(path.join(ROOT, 'src', 'server', 'cli.js'))) {
  console.error('Rode na raiz do repositório do Vox (falta src/server/cli.js).');
  process.exit(2);
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'vox-teste-'));
const procs = [];
const log = (...a) => console.error('[teste]', ...a);

// WAV mono 48 kHz, 16 bits, com um tom: cada cliente fala numa frequência (com o mesmo som
// em todos, o cancelador de eco apaga a voz e o teste dá falso negativo).
function toneWav(file, hz) {
  const rate = 48000, secs = 4, n = rate * secs;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const on = (i % rate) < rate * 0.7; // 0,7 s de som, 0,3 s de pausa (parece fala, passa pelo gate)
    buf.writeInt16LE(on ? Math.round(Math.sin(2 * Math.PI * hz * i / rate) * 12000) : 0, 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
}

function browserPath() {
  const c = process.platform === 'win32'
    ? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Google/Chrome/Application/chrome.exe']
    : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const found = c.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Nenhum Edge/Chrome encontrado para o cliente do site.');
  return found;
}

function start(cmd, argv, extraEnv) {
  const child = spawn(cmd, argv, { cwd: ROOT, env: { ...process.env, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  procs.push(child);
  return child;
}

async function until(fn, what, timeoutMs = 30000) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeoutMs) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e.message; }
    await sleep(500);
  }
  throw new Error(`tempo esgotado esperando ${what} (${last})`);
}

async function cleanup() {
  if (KEEP) return;
  for (const p of procs) { try { p.kill(); } catch (e) { /* já saiu */ } }
  // Electron e navegadores abrem processos filhos: fecha tudo que tem a pasta temporária na linha de comando.
  if (process.platform === 'win32') {
    try {
      execFileSync('powershell', ['-NoProfile', '-Command',
        `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(TMP)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
      { stdio: 'ignore', timeout: 20000 });
    } catch (e) { /* nada para fechar */ }
  } else {
    try { execFileSync('pkill', ['-f', path.basename(TMP)], { stdio: 'ignore' }); } catch (e) { /* nada */ }
  }
  await sleep(1500);
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { log('não apagou ' + TMP + ': ' + e.message); }
}

// Estado de áudio visto por um cliente: o que chega de cada pessoa da voz.
const AUDIO_EXPR = `(async () => {
  const out = {};
  for (const [id, pc] of peers) {
    const name = (userMap.get(id) || {}).username || id;
    const st = await pc.getStats();
    let bytes = 0, energy = 0;
    st.forEach((r) => { if (r.type === 'inbound-rtp' && r.kind === 'audio') { bytes += r.bytesReceived || 0; energy += r.totalAudioEnergy || 0; } });
    out[name] = { state: (peerConn.get(id) || {}).state || pc.connectionState, bytes, energy };
  }
  return {
    me: currentUser, voice: currentVoiceRoom, mic: !!localStream,
    tocando: [...document.querySelectorAll('audio.voice-audio')].filter((a) => !a.paused && a.srcObject).length,
    avisoBloqueio: !!document.getElementById('webrtc-banner') && !document.getElementById('webrtc-banner').classList.contains('hidden'),
    peers: out
  };
})()`;

(async () => {
  let code = 1;
  try {
    // 1. Servidor temporário
    const data = path.join(TMP, 'dados');
    fs.mkdirSync(data);
    const srv = start(process.execPath, ['src/server/cli.js'], { VOX_DATA_DIR: data, PORT: String(PORT), HOST: '127.0.0.1' });
    let srvLog = '';
    srv.stdout.on('data', (d) => { srvLog += d; });
    srv.stderr.on('data', (d) => { srvLog += d; });
    await until(() => /Rodando em/.test(srvLog) || (srv.exitCode !== null ? Promise.reject(new Error('saiu: ' + srvLog.trim())) : false), 'o servidor', 20000);
    const URL_SRV = `http://127.0.0.1:${PORT}`;
    log('servidor em ' + URL_SRV + ', dados em ' + data);

    // 2. Clientes
    const electron = KINDS.includes('app') ? require(path.join(ROOT, 'node_modules', 'electron')) : null;
    const clients = [];
    for (let i = 0; i < KINDS.length; i++) {
      const kind = KINDS[i];
      const cdp = 9341 + i;
      const wav = path.join(TMP, `tom-${i}.wav`);
      toneWav(wav, [440, 660, 880][i] || 550);
      const profile = path.join(TMP, `perfil-${i}`);
      const media = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
      media.push('--use-file-for-fake-audio-capture=' + wav);
      if (kind === 'app') {
        start(electron, ['.', `--user-data-dir=${profile}`, `--remote-debugging-port=${cdp}`, ...media]);
        await until(() => evaluate(cdp, 'typeof socket !== "undefined"'), `o app ${i}`);
        await evaluate(cdp, `localStorage.setItem('vox-server-url', '${URL_SRV}'); localStorage.setItem('vox-server-local-migrado', '1'); location.reload(); true`).catch(() => {});
      } else {
        start(browserPath(), [`--user-data-dir=${profile}`, `--remote-debugging-port=${cdp}`, '--no-first-run',
          '--no-default-browser-check', '--disable-features=Translate', ...media, URL_SRV + '/']);
      }
      const prefix = kind === 'site' ? URL_SRV : undefined;
      await until(() => evaluate(cdp, 'typeof socket !== "undefined" && socket.connected', { urlPrefix: prefix }), `o ${kind} ${i} conectar`);
      const user = `t${i}-${Math.random().toString(36).slice(2, 7)}`;
      await evaluate(cdp, `switchAuthTab('register'); regUser.value='${user}'; regPass.value='teste123'; regPass2.value='teste123'; btnRegister.click(); true`, { urlPrefix: prefix });
      await until(() => evaluate(cdp, `currentUser === '${user}' && servers.length > 0`, { urlPrefix: prefix }), `a conta ${user}`);
      clients.push({ kind, cdp, user, prefix });
      log(`${kind} ${i}: ${user} (CDP ${cdp})`);
    }

    // 3. Todos na mesma voz
    const room = await evaluate(clients[0].cdp, `servers[0].channels.find((c) => c.type === 'voice').id`, { urlPrefix: clients[0].prefix });
    for (const c of clients) await evaluate(c.cdp, `joinVoice('${room}').then(() => true)`, { urlPrefix: c.prefix });
    const mute = opt('mudo', null);
    if (mute !== null && clients[Number(mute)]) {
      const c = clients[Number(mute)];
      await evaluate(c.cdp, 'micEnabled && toggleMic(); !micEnabled', { urlPrefix: c.prefix });
      log(`${c.kind} ${mute} (${c.user}) no mudo`);
    }
    log(`todos em ${room}; esperando ${WAIT_S} s`);
    await sleep(WAIT_S * 1000);

    // 4. Duas leituras com 3 s de intervalo: o que conta é o áudio que continua chegando
    const read = () => Promise.all(clients.map((c) => evaluate(c.cdp, AUDIO_EXPR, { urlPrefix: c.prefix })));
    const a = await read();
    await sleep(3000);
    const b = await read();

    const report = { modo: MODE, servidor: URL_SRV, clientes: [], pares: [] };
    let allOk = true;
    clients.forEach((c, i) => {
      report.clientes.push({ tipo: c.kind, conta: c.user, microfone: b[i].mic, audiosTocando: b[i].tocando, avisoBloqueio: b[i].avisoBloqueio, conexoes: b[i].peers });
      for (const other of clients) {
        if (other === c) continue;
        const p1 = a[i].peers[other.user] || {}, p2 = b[i].peers[other.user] || {};
        const ok = p2.state === 'connected' && (p2.bytes - (p1.bytes || 0)) > 0 && (p2.energy - (p1.energy || 0)) > 0.001;
        if (!ok) allOk = false;
        report.pares.push({ ouvinte: `${c.kind} ${c.user}`, fala: `${other.kind} ${other.user}`, ouve: ok, estado: p2.state || 'sem conexão',
          bytesNovos: (p2.bytes || 0) - (p1.bytes || 0), energiaNova: +((p2.energy || 0) - (p1.energy || 0)).toFixed(4) });
      }
    });
    console.log(JSON.stringify(report, null, 1));
    for (const p of report.pares) console.log(`${p.ouvinte} ouve ${p.fala}: ${p.ouve ? 'sim' : 'NÃO'} (${p.estado}, +${p.bytesNovos} bytes, energia +${p.energiaNova})`);
    if (KEEP) console.log(`--manter: tudo continua aberto. Pasta: ${TMP}. CDP: ${clients.map((c) => c.cdp).join(', ')}. Feche os processos e apague a pasta depois.`);
    code = clients.length < 2 || allOk ? 0 : 1;
  } catch (e) {
    console.error('Falhou: ' + e.message);
    code = 1;
  } finally {
    if (KEEP) {
      // Fica vivo para os processos filhos não fecharem junto; Ctrl+C (ou matar este processo) encerra.
      console.log('--manter: este processo fica aberto segurando o teste. Rode-o em segundo plano.');
      setInterval(() => {}, 60000);
      return;
    }
    await cleanup();
    process.exit(code);
  }
})();
