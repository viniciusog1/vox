#!/usr/bin/env node
// Imprime, campo por campo, o que o usuário copia e cola em "Draft a new release" no GitHub,
// e os arquivos para anexar com o caminho completo. Não abre navegador nem publica nada.
// Uso (na raiz do repositório): node .claude/skills/vox-release/scripts/campos-release.js --notas <arquivo.md>
// O arquivo de notas é escrito antes (em português, para quem usa o Vox; modelo no SKILL.md).

const fs = require('fs');
const path = require('path');

const i = process.argv.indexOf('--notas');
const notesFile = i >= 0 ? process.argv[i + 1] : null;
if (!notesFile || !fs.existsSync(notesFile)) {
  console.error('Uso: node campos-release.js --notas <arquivo.md>');
  process.exit(2);
}
const V = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const dist = path.resolve('dist');
const files = [`Vox-Setup-${V}.exe`, `Vox-Setup-${V}.exe.blockmap`, 'latest.yml'].map((f) => path.join(dist, f));
const missing = files.filter((f) => !fs.existsSync(f));
if (missing.length) {
  console.error('Faltam arquivos (rode npm run dist e conferir-build.js):\n' + missing.join('\n'));
  process.exit(1);
}
const notes = fs.readFileSync(notesFile, 'utf8').trim();
const line = '-'.repeat(60);
console.log(`Página: https://github.com/viniciusog1/vox/releases/new

${line}
Choose a tag (digite e clique em "Create new tag"):
v${V}

Target:
main

Release title:
Vox ${V}

Description:
${notes}
${line}
Arquivos para anexar (arraste os três para "Attach binaries"):
${files.join('\n')}

Marque "Set as the latest release" e clique em "Publish release".
O APK do Android é anexado sozinho pelo GitHub Actions alguns minutos depois.`);
