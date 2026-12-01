// Gera os ícones e a tela de abertura do app Android a partir de assets/icon.svg,
// por cima dos PNGs de exemplo do Capacitor (mesmos nomes e tamanhos).
// Uso (na raiz do projeto): npx electron mobile/scripts/gerar-icones-android.js
//   ic_launcher        ícone inteiro (quadrado arredondado com o fundo do ícone)
//   ic_launcher_round  o mesmo recortado em círculo
//   ic_launcher_foreground  só o desenho (sem o fundo), na área segura do ícone adaptável (fundo em values/ic_launcher_background.xml)
//   splash             fundo escuro com o ícone no meio
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RES = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const SPLASH_BG = '#0d0f13';

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function targets() {
  const list = [];
  for (const dir of fs.readdirSync(RES)) {
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png', 'splash.png']) {
      const file = path.join(RES, dir, name);
      if (fs.existsSync(file)) list.push({ file, kind: name.replace('.png', ''), ...pngSize(file) });
    }
  }
  return list;
}

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(ROOT, 'assets', 'icon.svg'), 'utf8');
  // Cor do fundo = o quadrado de fundo do próprio ícone; "bars" é o desenho sem ele (ícone adaptável).
  const BG = (svg.match(/<rect width="64" height="64"[^>]*fill="(#[0-9a-fA-F]{6})"/) || [])[1] || '#221D33';
  const bars = svg.replace(/<rect width="64" height="64"[^>]*\/>/, ''); // sem o quadrado de fundo
  const list = targets();
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<!doctype html><body></body>');
  const out = await win.webContents.executeJavaScript(`(async () => {
    const load = (text) => new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => ok(img); img.onerror = fail;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
    });
    const full = await load(${JSON.stringify(svg)});
    const bars = await load(${JSON.stringify(bars)});
    return ${JSON.stringify(list)}.map((t) => {
      const c = document.createElement('canvas');
      c.width = t.w; c.height = t.h;
      const g = c.getContext('2d');
      const s = Math.min(t.w, t.h);
      if (t.kind === 'ic_launcher') g.drawImage(full, 0, 0, s, s);
      else if (t.kind === 'ic_launcher_round') {
        g.beginPath(); g.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); g.clip();
        g.fillStyle = ${JSON.stringify(BG)}; g.fillRect(0, 0, s, s);
        g.drawImage(bars, s * 0.12, s * 0.12, s * 0.76, s * 0.76);
      } else if (t.kind === 'ic_launcher_foreground') {
        const d = s * 0.62; // dentro do círculo seguro de 66 dp em 108 dp
        g.drawImage(bars, (s - d) / 2, (s - d) / 2, d, d);
      } else {
        g.fillStyle = ${JSON.stringify(SPLASH_BG)}; g.fillRect(0, 0, t.w, t.h);
        const d = Math.round(s * 0.28);
        g.drawImage(full, (t.w - d) / 2, (t.h - d) / 2, d, d);
      }
      return c.toDataURL('image/png').split(',')[1];
    });
  })()`);
  list.forEach((t, i) => fs.writeFileSync(t.file, Buffer.from(out[i], 'base64')));
  fs.writeFileSync(path.join(RES, 'values', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${BG.toUpperCase()}</color>
</resources>
`);
  console.log(`${list.length} imagens geradas em ${path.relative(ROOT, RES)}`);
  app.quit();
}).catch((err) => {
  console.error(err);
  app.exit(1);
});
