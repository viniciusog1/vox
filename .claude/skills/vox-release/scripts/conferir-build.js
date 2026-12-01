#!/usr/bin/env node
// Confere o build final do Windows antes de publicar (depois de `npm run dist`):
//  1. os três arquivos da release existem e o latest.yml bate com o .exe (versão, tamanho, sha512);
//  2. o pacote (app.asar) não leva dados, ferramentas nem pastas de fora do app;
//  3. o código empacotado roda: abre o app.asar com o Electron num perfil temporário e confere que
//     ele entra sozinho no servidor padrão (link fixo da nuvem) e mostra a versão certa.
// Não abre o Vox.exe empacotado: na primeira execução ele registraria o "iniciar com o Windows"
// apontando para dist\win-unpacked (mesmo nome de entrada do Vox instalado).
// Uso (na raiz do repositório): node .claude/skills/vox-release/scripts/conferir-build.js [--sem-rodar]

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const V = pkg.version;
const DIST = path.join(ROOT, 'dist');
const problems = [];
const ok = (msg) => console.log('ok   ' + msg);
const bad = (msg) => { problems.push(msg); console.log('ERRO ' + msg); };

// 1. Arquivos e latest.yml
const exe = path.join(DIST, `Vox-Setup-${V}.exe`);
const blockmap = exe + '.blockmap';
const yml = path.join(DIST, 'latest.yml');
for (const f of [exe, blockmap, yml]) (fs.existsSync(f) ? ok : bad)(`${path.basename(f)} ${fs.existsSync(f) ? 'existe' : 'não existe (rode npm run dist)'}`);
if (fs.existsSync(exe) && fs.existsSync(yml)) {
  const text = fs.readFileSync(yml, 'utf8');
  const field = (k) => { const m = text.match(new RegExp('^\\s*' + k + ':\\s*(.+)$', 'm')); return m ? m[1].trim().replace(/^'|'$/g, '') : null; };
  const buf = fs.readFileSync(exe);
  const sha = crypto.createHash('sha512').update(buf).digest('base64');
  (field('version') === V ? ok : bad)(`latest.yml versão ${field('version')} (package.json ${V})`);
  (field('path') === path.basename(exe) ? ok : bad)(`latest.yml aponta para ${field('path')}`);
  (field('sha512') === sha ? ok : bad)('sha512 do latest.yml bate com o .exe');
  (Number(field('size')) === buf.length ? ok : bad)(`tamanho ${buf.length} bytes (${(buf.length / 1048576).toFixed(1)} MB)`);
  if (/\s/.test(path.basename(exe))) bad('nome do .exe com espaço: o GitHub troca por ponto e o atualizador não acha');
}

// 2. Conteúdo do app.asar
const asarFile = path.join(DIST, 'win-unpacked', 'resources', 'app.asar');
if (!fs.existsSync(asarFile)) bad('dist/win-unpacked/resources/app.asar não existe');
else {
  let list = [];
  try {
    const asar = require(path.join(ROOT, 'node_modules', '@electron', 'asar'));
    list = asar.listPackage(asarFile).map((f) => f.replace(/\\/g, '/'));
  } catch (e) { bad('não consegui ler o app.asar: ' + e.message); }
  const forbidden = [
    /^\/(users|messages|servers|friends|sessions|music-history|soundboard|sessao|sessao-dev|link-fixo|retransmissao)\.json$/,
    /^\/(uploads|avatars|soundboard|dados|deploy|tools|test|mobile|pages|dist|\.claude|\.github)\//,
    /^\/(AGENTS\.md|IniciarTunelVox\.bat)$/
  ];
  const found = list.filter((f) => forbidden.some((re) => re.test(f)));
  if (list.length) (found.length ? bad : ok)(found.length ? `o pacote leva o que não devia: ${found.slice(0, 8).join(', ')}` : `pacote sem dados nem pastas de fora (${list.length} arquivos)`);
  for (const must of ['/src/main/main.js', '/src/renderer/index.html', '/src/renderer/renderer.js', '/assets/icon.png']) {
    if (list.length && !list.includes(must)) bad('falta no pacote: ' + must);
  }
}

// 3. Rodar o código empacotado
async function runPacked() {
  const electron = require(path.join(ROOT, 'node_modules', 'electron'));
  const { evaluate } = require(path.join(ROOT, '.claude', 'skills', 'vox-teste-local', 'scripts', 'cdp.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vox-release-'));
  const port = 9361;
  const child = spawn(electron, [asarFile, `--user-data-dir=${path.join(tmp, 'perfil')}`, `--remote-debugging-port=${port}`], { stdio: 'ignore', windowsHide: true });
  try {
    let r = null;
    for (let i = 0; i < 40 && !(r && r.connected); i++) {
      await new Promise((res) => setTimeout(res, 500));
      r = await evaluate(port, `({ connected: typeof socket !== 'undefined' && socket.connected, input: typeof SERVER_INPUT !== 'undefined' ? SERVER_INPUT : null,
        status: (document.getElementById('server-status') || {}).textContent, version: (document.getElementById('app-version-corner') || {}).textContent })`).catch(() => null);
    }
    if (!r) return bad('o app empacotado não abriu (sem página no CDP)');
    (r.connected ? ok : bad)(`app empacotado conectou: ${r.status}`);
    ((r.version || '').includes(V) ? ok : bad)(`versão na tela: ${r.version}`);
    ok(`servidor padrão: ${r.input}`);
  } finally {
    try { child.kill(); } catch (e) { /* saiu */ }
    if (process.platform === 'win32') {
      try {
        execFileSync('powershell', ['-NoProfile', '-Command',
          `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${path.basename(tmp)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { stdio: 'ignore' });
      } catch (e) { /* nada */ }
    }
    await new Promise((res) => setTimeout(res, 1500));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

(async () => {
  if (!process.argv.includes('--sem-rodar') && fs.existsSync(asarFile)) await runPacked();
  console.log(problems.length ? `\n${problems.length} problema(s): não publique.` : `\nBuild ${V} conferido.`);
  process.exit(problems.length ? 1 : 0);
})();
