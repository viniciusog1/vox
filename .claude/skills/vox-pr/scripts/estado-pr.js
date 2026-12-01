#!/usr/bin/env node
// Estado de um PR (ou do PR de uma branch) pela API pública do GitHub, sem navegador nem login.
// Uso: node estado-pr.js <número>   |   node estado-pr.js --branch <nome>
// Saída: "aberto", "juntado" ou "fechado" (e o link). Código 0 só se estiver aberto.
// Rode antes de cada push numa branch que já tem PR: PRs já foram juntados antes de commits chegarem.

const REPO = 'viniciusog1/vox';
const api = (p) => fetch(`https://api.github.com/repos/${REPO}/${p}`, { headers: { 'User-Agent': 'vox-pr-skill', Accept: 'application/vnd.github+json' } })
  .then((r) => { if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`); return r.json(); });

(async () => {
  const i = process.argv.indexOf('--branch');
  let pr;
  if (i >= 0) {
    const list = await api(`pulls?state=all&head=viniciusog1:${encodeURIComponent(process.argv[i + 1])}&per_page=5`);
    if (!list.length) { console.log('sem PR para essa branch'); process.exit(1); }
    pr = list[0];
  } else if (/^\d+$/.test(process.argv[2] || '')) {
    pr = await api(`pulls/${process.argv[2]}`);
  } else {
    console.error('Uso: node estado-pr.js <número> | --branch <nome>');
    process.exit(2);
  }
  const state = pr.merged_at ? 'juntado' : pr.state === 'open' ? 'aberto' : 'fechado';
  console.log(`#${pr.number} ${state}: ${pr.title}\n${pr.html_url}`);
  process.exit(state === 'aberto' ? 0 : 1);
})().catch((e) => { console.error('Erro: ' + e.message); process.exit(2); });
