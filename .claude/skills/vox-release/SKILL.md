---
name: vox-release
description: Prepara e confere uma release do Vox para o Windows - sobe a versão, roda os testes, gera o instalador, mede o build final (latest.yml x .exe, conteúdo do pacote, app empacotado entrando na nuvem), entrega ao usuário os campos da release para copiar e colar e confere depois de publicada se o atualizador acha a versão nova. Use quando o usuário pedir release, versão nova ou "publicar".
---

# Release do Vox

O usuário publica a release ele mesmo no GitHub. **Não abra o navegador** (nem o Brave, nem o embutido): entregue o texto de cada campo e os caminhos dos arquivos.

## Antes

1. Tudo o que entra precisa estar **juntado na `main`** (PRs merged). Trabalhe num worktree com `git checkout --detach origin/main` atualizado (a pasta principal `Documents\vox` pode ter trabalho de outra sessão).
2. Versão: `package.json` (`npm version <x.y.z> --no-git-tag-version`). **Não abra um PR só para a versão** (o usuário não quer, 2026-12-02): de preferência ela sobe no próprio PR da funcionalidade; se a `main` ainda está na versão antiga, faça um commit só com `package.json`, `package-lock.json` e a linha de versão da seção 9 do AGENTS.md e mande direto para a `main` (`git push origin HEAD:main`, que precisa avançar sem merge). Nada além da versão vai por esse caminho.
   - Correção: patch (1.7.0 → 1.7.1). Recurso ou mudança de comportamento: minor (1.7.x → 1.8.0).
   - Mudou evento ou payload de forma incompatível? Suba também `PROTOCOL_VERSION` (`src/shared/protocol.js`) e avise nas notas que todos precisam atualizar.
3. `npm test` passando.
4. Mudança em voz, login, servidor ou site: rode `vox-teste-local` (`--modo app-site`) e anote o resultado.

## Gerar e conferir o build

No Windows, com o Node no PATH (`$env:Path = 'C:\Program Files\nodejs;' + $env:Path`):

```bash
npm run dist
node .claude/skills/vox-release/scripts/conferir-build.js
```

`conferir-build.js` (código 0 = pode publicar):
- `Vox-Setup-<v>.exe`, `.blockmap` e `latest.yml` existem; `latest.yml` tem a mesma versão, nome, tamanho e **sha512** do `.exe` (release com `latest.yml` de outro build quebra o atualizador de todos);
- o `app.asar` não leva dados (`users.json`, `uploads/`…), `deploy/`, `pages/`, `test/`, `mobile/`, `.claude/`;
- **roda o código empacotado** (o `app.asar` no Electron, perfil temporário) e confere que entra sozinho na nuvem pelo link fixo e mostra a versão certa. Não abre o `Vox.exe` de `win-unpacked`: ele registraria o "iniciar com o Windows" apontando para lá.

Isso é a medição do build final. Um teste no console ou no código fonte não substitui (caso da 1.6.0: a correção do Xiaomi foi "verificada" num nó manual e o build não tinha o mesmo comportamento).

## Notas da release

Escreva em português, para quem usa o Vox (não para programador), num arquivo temporário (fora do repositório):

```markdown
## Novidades

### <emoji> <Assunto>
- O que mudou para a pessoa, em uma ou duas frases.

## Atualizar
- Windows: os Vox instalados avisam sozinhos; clique em **Reiniciar e atualizar**. Ou baixe `Vox-Setup-<v>.exe` abaixo.
- Protocolo continua na versão <n>: <quem ainda pode entrar>.
- Android: <o que fazer, se mudou algo; enquanto não houver chave de assinatura (secrets VOX_KEYSTORE_*), cada APK tem assinatura diferente e precisa desinstalar o antigo antes>.
```

Só afirme o que foi medido; o que não foi verificado não vai como promessa.

## Entregar os campos

```bash
node .claude/skills/vox-release/scripts/campos-release.js --notas <arquivo.md>
```

Mande a saída para o usuário como está: página, tag (`v<versão>`), alvo (`main`), título (`Vox <versão>`), descrição e os três arquivos com o caminho completo para arrastar. Lembre: "Set as the latest release" e não marcar pre-release (o atualizador só olha a mais recente). O APK do Android é anexado pelo GitHub Actions depois de publicar.

## Depois que o usuário publicar

```bash
bash .claude/skills/vox-release/scripts/conferir-publicada.sh
```

Confere que a mais recente é a nova, que o `latest.yml` publicado é o deste build e que `.exe`, `.blockmap` e o APK baixam. Se faltar o `latest.yml`, peça para editar a release e anexar (até lá o atualizador de todos dá 404).

Atualize a seção 9 do AGENTS.md no mesmo commit da versão (não em PR separado). Em seguida, se a release mexeu em `src/server`, `src/shared`, `src/renderer` ou `assets`, atualize a nuvem com `vox-producao` (a nuvem entrega o site). 
