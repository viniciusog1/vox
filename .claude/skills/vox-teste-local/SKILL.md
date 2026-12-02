---
name: vox-teste-local
description: Testa o Vox de verdade nesta máquina, sem tocar a nuvem nem os dados reais - sobe um servidor temporário, abre o app desktop e/ou o site (Edge/Chrome) com microfone simulado, cria contas de teste descartáveis, entra na mesma voz e mede se todos se ouvem. Use antes de PR/release que mexa em voz, WebRTC, login, servidor ou site, e para reproduzir bugs de chamada ("não escuto ninguém", "site não conecta").
---

# Teste local do Vox

Tudo roda numa pasta temporária (`%TEMP%\vox-teste-*`) que é apagada no fim: servidor, perfis e contas de teste. **Nunca** use o servidor da nuvem para isso (ver `vox-producao`).

## Chamada automática (o comum)

Na raiz do repositório (o worktree em que você está trabalhando), com o Node no PATH (`$env:Path = 'C:\Program Files\nodejs;' + $env:Path` no Windows):

```bash
node .claude/skills/vox-teste-local/scripts/chamada.js --modo app-site
```

- `--modo`: `app-site` (padrão, app desktop ↔ site), `app-app`, `site-site`, `app` ou `site` (um cliente só: confere entrar e conectar).
- `--espera 8`: segundos na voz antes de medir.
- `--mudo 1`: o cliente 1 aperta o mudo do Vox. Use para provar que o teste acusa falha (deve sair `NÃO` para quem ouve o mudo).
- `--manter`: não fecha nada; imprime a pasta e as portas CDP para você mexer à mão. O script fica rodando (os clientes fecham se ele sair): rode em segundo plano e, no fim, mate o script, os processos com `vox-teste-` na linha de comando e apague a pasta.
- `--porta 3105`: porta do servidor temporário.

Saída: JSON com cada cliente (microfone, `<audio>` tocando, aviso de bloqueio, estado das conexões) e uma linha por par `A ouve B: sim/NÃO`. Código de saída 0 só se todos se ouvem. "Ouve" = conexão `connected` **e** bytes e energia de áudio novos chegando entre duas leituras com 3 s de intervalo.

Como funciona: servidor com `node src/server/cli.js` (`VOX_DATA_DIR` temporário); app com o Electron do `node_modules` (`--user-data-dir` próprio, `vox-server-url` apontado para o servidor temporário); site no Edge (ou Chrome) com perfil próprio; cada cliente com um tom diferente como microfone (`--use-file-for-fake-audio-capture`). O mesmo som em todos faz o cancelador de eco apagar a voz e dá falso negativo.

Leva ~20 s. Funciona com o app e o Vox instalado abertos (perfis e portas separados). Exige o código da 1.7.0 ou mais novo: antes disso o app sobe o servidor embutido na porta 3000.

## Mexer à mão numa página

`scripts/cdp.js` avalia JavaScript numa página aberta com `--remote-debugging-port`:

```bash
node .claude/skills/vox-teste-local/scripts/cdp.js 9341 "({ user: currentUser, voz: currentVoiceRoom, conexoes: [...peerConn.values()].map(c => c.state) })"
```

Variáveis úteis do `renderer.js`: `socket`, `currentUser`, `servers`, `currentVoiceRoom`, `peers` (socketId → RTCPeerConnection), `peerConn` (estado e ping), `userMap` (socketId → nome), `localStream`, `micEnabled`, `joinVoice(id)`, `leaveVoice()`, `toggleMic()`.

Para print da tela: `Page.captureScreenshot` pelo mesmo WebSocket (veja `cdp.js`).

## Navegadores reais (Brave etc.)

Testes que dependem do navegador da pessoa (ex.: Brave bloqueando WebRTC) não dá para automatizar com perfil novo. Rode o servidor temporário com `--manter`, abra `http://127.0.0.1:3105` no navegador dela e confira, por exemplo, quantos caminhos a voz tem: `VoxIce.countRoutes(() => new RTCPeerConnection(peerConfig()))` (0 = bloqueado; a faixa `#webrtc-banner` deve aparecer ao entrar na voz).

## Limites (diga no relatório)

- Rede: tudo é local (`host`/127.0.0.1). Não prova nada sobre NAT, operadoras ou retransmissão (TURN) entre redes diferentes.
- Som: mede áudio chegando e o `<audio>` tocando, não o que sai na caixa de som. Para som real, veja "Para testar som de verdade" no AGENTS.md.
- Celular: não cobre o app Android.
