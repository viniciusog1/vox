// Monta mobile/www com a mesma interface do app do Windows e da versão web:
// src/renderer → www/, src/shared → www/shared/, assets (svg/png) → www/assets/.
// O index.html usa "../shared/…" e "../../assets/…"; a partir de https://localhost/index.html
// esses caminhos param na raiz, igual ao servidor web do host (src/main/web-app.js).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const WWW = path.join(__dirname, '..', 'www');

function copyDir(from, to, keep = () => true) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dst, keep);
    else if (keep(entry.name)) fs.copyFileSync(src, dst);
  }
}

fs.rmSync(WWW, { recursive: true, force: true });
copyDir(path.join(ROOT, 'src', 'renderer'), WWW);
copyDir(path.join(ROOT, 'src', 'shared'), path.join(WWW, 'shared'), (n) => n.endsWith('.js'));
copyDir(path.join(ROOT, 'assets'), path.join(WWW, 'assets'), (n) => /\.(svg|png)$/.test(n));

const version = require(path.join(ROOT, 'package.json')).version;
fs.writeFileSync(path.join(WWW, 'version.json'), JSON.stringify({ version }) + '\n');
console.log(`www pronto (Vox ${version})`);
