---
name: vox-pr
description: Leva uma mudança do Vox até um PR do jeito deste projeto - branch nova a partir da main atualizada num worktree próprio, commits em português com a atribuição, conferência de que o PR ainda está aberto antes de cada push e o link do PR já preenchido para o usuário abrir (sem acessar o navegador). Use sempre que for commitar, fazer push ou abrir PR no repositório viniciusog1/vox.
---

# PR do Vox

Repositório público `viniciusog1/vox`. Não há `gh` no PC Windows. **Não abra o navegador do usuário** para criar o PR: mande o link pronto e ele cria.

## Branch

- Sempre a partir da `origin/main` atualizada, numa branch nova (`feat/…`, `fix/…`, `docs/…`, `build/…`), em português.
- Use um worktree próprio (`git worktree add ../vox-<assunto> -b <branch> origin/main`, ou reaproveite um worktree limpo com `git checkout -b <branch> origin/main`). A pasta principal `Documents\vox` pode ter trabalho de outra sessão (ex.: branch `fix/fantasmas-na-voz` com mudanças não commitadas): não mexa nela.
- Um assunto por PR. Se dois PRs mexem no mesmo trecho (ex.: tabela do AGENTS.md), junte ou faça um sobre o outro para não dar conflito.

## Antes de commitar

- `npm test` e `node --check` dos arquivos mexidos (seção 8 do AGENTS.md).
- Mudança em voz, login, servidor ou site: `vox-teste-local`.
- Atualize o AGENTS.md (mapa de arquivos, arquitetura, medições) e o README quando o comportamento mudar. Escreva **Medido** só para o que foi medido e **Não verificado** para o resto.
- Nunca commitar dados (`users.json`, `messages.json`, `servers.json`, `friends.json`, `sessions.json`, `uploads/`…, já no `.gitignore`), `dist/`, segredos ou `.claude/worktrees/`.

## Commit

Mensagem em português no formato `tipo: o que muda`, corpo com o porquê e o que foi medido, e a linha de atribuição que o sistema indicar no fim. Sem mudar a configuração do Git: `git -c user.name=Claude -c user.email=noreply@anthropic.com commit …` (no Windows o autor não está configurado).

## Push

Antes de **cada** push numa branch que já tem PR, confira se ele ainda está aberto (PRs já foram juntados antes de commits chegarem, e os commits ficaram de fora):

```bash
node .claude/skills/vox-pr/scripts/estado-pr.js 49              # ou --branch <nome>
```

Código 0 = aberto. Juntado ou fechado: crie uma branch nova a partir da `main` com os commits que faltam e abra outro PR.

## Abrir o PR

Escreva a descrição num arquivo temporário (fora do repositório):

```markdown
## Por quê
<o problema, como o usuário viu>

## O que muda
- <mudanças, com os arquivos principais>

## Verificado
- `npm test`: N passando.
- <medições reais: o que, como, resultado>

## Não verificado
- <o que ficou sem medir>

<linha de atribuição de PR que o sistema indicar>
```

Depois do push:

```bash
node .claude/skills/vox-pr/scripts/link-pr.js --titulo "feat: ..." --corpo <arquivo.md>
```

O script confere que a branch está no GitHub com o mesmo commit do HEAD e imprime o link (`compare/main...<branch>?quick_pull=1&title=…&body=…`). Mande o link para o usuário. Se a descrição for longa demais para o link, ele imprime um link só com o título e a descrição separada para colar.

Depois que o usuário criar, confira com `estado-pr.js --branch <nome>` e use o número nas próximas mensagens como link completo (`https://github.com/viniciusog1/vox/pull/<n>`).

## Depois do merge

- Mexeu em `src/server`, `src/shared`, `src/renderer`, `assets` ou `package.json`? A nuvem precisa do código novo: `vox-producao`.
- Release só quando o usuário pedir: `vox-release`. Se a release vier logo depois, suba a versão já neste PR; nunca abra um PR só para a versão (o usuário não quer).
