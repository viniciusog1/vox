#!/usr/bin/env node
// Monta o link do GitHub que abre o formulário do PR já preenchido (título e descrição), para o
// usuário abrir e clicar em "Create pull request". Não abre navegador.
// Uso: node link-pr.js --titulo "feat: ..." --corpo <arquivo.md> [--branch <nome>] [--base main]
// Confere antes que a branch está no GitHub com o mesmo commit do HEAD local.

const fs = require('fs');
const { execFileSync } = require('child_process');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : d; };
const title = arg('titulo');
const bodyFile = arg('corpo');
const base = arg('base', 'main');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const branch = arg('branch', git('rev-parse', '--abbrev-ref', 'HEAD'));
if (!title || !bodyFile || !fs.existsSync(bodyFile)) {
  console.error('Uso: node link-pr.js --titulo "<título>" --corpo <arquivo.md> [--branch <nome>] [--base main]');
  process.exit(2);
}
if (branch === 'HEAD' || branch === base) { console.error(`Branch inválida para PR: ${branch}`); process.exit(2); }

const remote = git('ls-remote', 'origin', 'refs/heads/' + branch).split(/\s+/)[0];
const local = git('rev-parse', branch);
if (!remote) { console.error(`A branch ${branch} não está no GitHub: faça o push antes.`); process.exit(1); }
if (remote !== local) { console.error(`O GitHub tem outro commit em ${branch} (${remote.slice(0, 7)}; local ${local.slice(0, 7)}): faça o push antes.`); process.exit(1); }

const body = fs.readFileSync(bodyFile, 'utf8').trim();
const url = `https://github.com/viniciusog1/vox/compare/${base}...${encodeURIComponent(branch).replace(/%2F/g, '/')}` +
  `?quick_pull=1&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
// Navegadores e o GitHub cortam URLs muito longas: acima disso, o corpo vai para o usuário colar.
if (url.length > 7500) {
  const short = `https://github.com/viniciusog1/vox/compare/${base}...${branch}?quick_pull=1&title=${encodeURIComponent(title)}`;
  console.log(short);
  console.error(`\nO texto é longo demais para o link (${url.length} caracteres): mande o link acima e, à parte, a descrição para colar:\n\n${body}`);
} else {
  console.log(url);
}
