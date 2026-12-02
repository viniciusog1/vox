# AGENTS.md — Vox

Guia para agentes de IA que forem alterar este projeto. Leia antes de editar.

## 1. Contexto

- Aplicativo desktop para Windows 11 de chat, voz, vídeo e compartilhamento de tela.
- Nome do produto: **Vox**. Antes se chamava Concord.
- Stack: **Electron 45 + Node.js + Socket.io 4 + WebRTC**.
- Interface em português.
- Não há banco de dados: usuários e mensagens ficam em arquivos JSON.
- O servidor Socket.io (`src/server/`) roda sozinho, 24/7, numa máquina Always Free da Oracle Cloud (`https://163-176-78-237.sslip.io`, passo a passo em `deploy/oracle/LEIAME.md`). Desde a 1.7.0 o app do Windows **não** hospeda servidor: entra no da nuvem pelo link fixo (padrão `VoxAddress.DEFAULT_LINK`).
- Até a 1.6.x o PC do host era o servidor (embutido no Electron, porta 3000, túnel da Cloudflare e link fixo publicado pelo app); tudo isso saiu na 1.7.0.
- Repositório: https://github.com/viniciusog1/vox (público). Trabalho em branch própria a partir da `main` atualizada e entra por PR; antes de cada push, confira se o PR da branch ainda está aberto (PRs já foram juntados antes de commits chegarem).
- Desenvolvimento acontece também no macOS (`~/Documents/vox`); o Windows é o alvo do instalador.

Caminhos no PC com Windows (`C:\Users\Usuario\discord-clone-windows` é uma cópia antiga, parada no Concord 1.1.0: não use):

```text
Projeto:              C:\Users\Usuario\Documents\vox
App instalado:        C:\Users\Usuario\AppData\Local\Programs\Vox\Vox.exe  (versões antigas: ...\Programs\Concord\Concord.exe)
Dados do instalado:   C:\Users\Usuario\AppData\Roaming\Vox  (copiados de ...\Roaming\Concord na primeira execução)
Instalador gerado:    C:\Users\Usuario\Documents\vox\dist\Vox-Setup-<versão>.exe
Backup da nuvem no PC: C:\Users\Usuario\Documents\vox-backups  (tarefa agendada "Vox - copiar backup da nuvem")
```

## 2. Comandos rápidos

O Node.js **não está no PATH** deste ambiente. Use o caminho completo ou ajuste o PATH:

```powershell
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
```

### Rodar em desenvolvimento

```powershell
cd C:\Users\Usuario\Documents\vox
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
npm start
```

Alternativa sem `npm`:

```powershell
Start-Process -FilePath 'C:\Users\Usuario\Documents\vox\node_modules\electron\dist\electron.exe' `
  -ArgumentList '.' -WorkingDirectory 'C:\Users\Usuario\Documents\vox'
```

### Testes

```powershell
npm test
```

### Verificar sintaxe

```powershell
& 'C:\Program Files\nodejs\node.exe' --check src\main\main.js
& 'C:\Program Files\nodejs\node.exe' --check src\renderer\renderer.js
```

### Gerar instalador

```powershell
cd C:\Users\Usuario\Documents\vox
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
npm run dist
```

Saída: `dist\Vox-Setup-<versão>.exe`, `.blockmap` e `latest.yml` (versão de `package.json`). Para a atualização automática, os três vão numa release publicada do GitHub com a tag `v<versão>` (passo a passo no README). O nome com hífens é de propósito: o GitHub troca espaços por pontos ao subir o arquivo e o `latest.yml` deixaria de achar o instalador.

### Instalar/testar o pacote

- O app (de desenvolvimento ou instalado) entra no servidor da nuvem. Para testar mudanças no servidor: `npm run server` (pasta `dados/`) e, no login, *Trocar de servidor* → `http://127.0.0.1:3000`.
- Para testar sem instalar: `dist\win-unpacked\Vox.exe`.
- O app instalado é um snapshot; alterações no código só aparecem depois de rodar `npm run dist` e reinstalar.

### Skills do projeto (`.claude/skills/`)

- `vox-teste-local`: chamada de teste local e descartável (servidor temporário, app e/ou site com microfone simulado, mede se todos se ouvem). `node .claude/skills/vox-teste-local/scripts/chamada.js --modo app-site`.
- `vox-producao`: saúde da nuvem (`saude.sh`) e atualização com backup e volta automática (`atualizar.sh [--simular]`).
- `vox-release`: build conferido (`conferir-build.js`), campos da release para o usuário copiar (`campos-release.js`) e conferência depois de publicada (`conferir-publicada.sh`).
- `vox-pr`: branch, commits, `estado-pr.js` antes de cada push e `link-pr.js` com o PR preenchido. PRs e releases: mandar link e texto, nunca abrir o navegador do usuário.

## 3. Mapa de arquivos

O código fica em `src/`, em três pastas:

- `src/main/`: processo principal do Electron (janela, bandeja, atualização, login mantido, LoL Arena, `preload.js`; `sessions.js` e `web-app.js` são usados pelo servidor).
- `src/server/`: o servidor do Vox (`vox-server.js`, `relay.js`) e `cli.js` para rodá-lo sem o Electron (`npm run server`, é o que roda na nuvem).
- `src/renderer/`: a tela (`index.html` + `renderer.js`) e módulos que só rodam no navegador; `vendor/` tem o Socket.io do cliente.
- `src/shared/`: regras puras usadas por `main.js`, pelo `index.html` (carregadas com `../shared/…`) e pelos testes.

Na raiz ficam só `assets/`, `build/`, `deploy/`, `docs/`, `mobile/`, `pages/`, `scripts/`, `src/`, `test/`, `package.json`, os `.md` e os dados de desenvolvimento (fora do Git).

| Arquivo | Responsabilidade |
| --- | --- |
| `src/main/main.js` | Processo principal do Electron: cópia única dos dados do antigo Concord (`migrateLegacyUserData`), janela, permissões, `desktopCapturer` e seletor de tela, bandeja, início com o Windows, atualização, login mantido, LoL Arena (captura) e o `Referer` injetado nas requisições do YouTube. Não sobe servidor (desde a 1.7.0). |
| `src/server/vox-server.js` | O servidor do Vox, sem nada do Electron: `createVoxServer({ dataDir, rootDir, relay, log })` → `{ server, listen(port, host), close(), sendIceServers }`. Dados em JSON (`users.json`, `messages.json`, `servers.json`, …), autenticação, presença, membros (`buildServerMembers`), salas, servidores e amigos (`roomAudience`, `canSeeRoom`, `canUseText`, `canUseVoice`; `evictFromRooms`, `deleteRoomData`), mensagens, retenção, música (`musicByRoom`), soundboard, eventos do LoL Arena, rotas `/uploads`, `/avatars`, `/soundboard` e o site (`web-app.js`). Timers registrados em `every` para `close()` parar tudo. Usado por `main.js` e `cli.js`. |
| `src/server/cli.js` | Servidor sozinho (`npm run server`, nuvem/VPS): `VOX_DATA_DIR` (padrão `./dados`, fora do Git e do instalador), `PORT` (3000), `HOST` (0.0.0.0); TURN por `VOX_CF_TURN_KEY_ID` + `VOX_CF_TURN_API_TOKEN` (Cloudflare) ou `VOX_TURN_URLS` + `VOX_TURN_USERNAME` + `VOX_TURN_CREDENTIAL`; segredos do TURN em `retransmissao.json` sem cifra (proteger a pasta). Desliga limpo com SIGTERM/SIGINT. |
| `src/renderer/renderer.js` | Interface e lógica do cliente: login, barra de servidores, coluna de canais montada pelo código (`renderSidebar`), painel de amigos e conversas diretas, chat, WebRTC, estado da conexão e ping por pessoa, grade de tiles (`layoutTiles`), câmera/microfone, compartilhamento de tela, música, status, membros, configurações em abas. |
| `src/main/web-app.js` | Versão web: `createWebApp(ROOT_DIR)` entrega a interface pelo mesmo servidor HTTP da porta 3000 (depois de `/uploads`, `/avatars`, `/soundboard`). `/` → `src/renderer`, `/shared/` → `src/shared`, `/assets/` → `assets` (só `svg`/`png`), espelhando os caminhos relativos do `index.html`. `resolveWebFile` recusa `..`, nomes com ponto no começo e extensões fora da lista; `Cache-Control: no-cache`. Testado em `test/web-app.test.js`. |
| `src/renderer/web-shim.js` | Primeiro script do `index.html`. Sem `window.electronAPI` (navegador), cria um substituto: recursos só do Windows (LoL Arena, atualização, início com o Windows) devolvem promessas que nunca resolvem (a tela não recebe status); login mantido em `localStorage['vox-web-login']` (sem cifra), seletor de tela nativo do navegador; pede permissão de notificação no primeiro toque. Marca `data-platform="web"` (e `data-mobile="1"` em tela de toque) e `window.VOX_WEB`. No Electron não faz nada. |
| `src/renderer/mobile.css`, `src/renderer/mobile-nav.js`, `src/renderer/manifest.webmanifest` | Layout de celular (até 760 px, também na janela estreita do navegador): uma coluna; rail + canais numa gaveta à esquerda (`#btn-nav`) e Membros à direita (`#btn-members-toggle`), com `#nav-backdrop`; escolher canal fecha a gaveta. Fora da voz a área da chamada some. Manifesto para "Adicionar à tela inicial" (PWA, sem service worker). |
| `mobile/` | App Android (Capacitor 8.6.2): `capacitor.config.json` (`appId` `io.github.viniciusog1.vox`, `androidScheme: https`, `cleartext` e `allowMixedContent` para hosts `http://` da rede local), `scripts/build-www.js` (copia `src/renderer` → `www/`, `src/shared` → `www/shared/`, `assets` → `www/assets/`, grava `www/version.json`), `scripts/gerar-icones-android.js` (`npx electron --no-sandbox mobile/scripts/gerar-icones-android.js`: ícones e tela de abertura a partir de `assets/icon.svg`) e o projeto nativo `android/` (gerado por `npx cap add android`; permissões de microfone/câmera e do serviço em primeiro plano no `AndroidManifest.xml`; `CallService.java` (serviço `microphone` com a notificação fixa “Em chamada no Vox”, canal `chamada`; para ao arrastar o app dos recentes) e `VoxCallPlugin.java` (plugin `VoxCall`: `start`/`stop`, registrado em `MainActivity`); build `debug` com `applicationIdSuffix '.teste'` e nome “Vox teste” (`app/src/debug/res`), que instala ao lado do Vox de verdade e libera o console do WebView pelo adb; `app/build.gradle` lê a versão do `package.json` da raiz e assina com `VOX_KEYSTORE*` se existirem). `www/`, `node_modules/` e `android/app/src/main/assets/` ficam fora do Git e do instalador. |
| `.github/workflows/android.yml` | Gera o APK no GitHub Actions a cada push que mexe na interface ou em `mobile/` (artefato `vox-android`) e anexa `Vox-<versão>.apk` a cada release publicada. Sem os segredos `VOX_KEYSTORE_BASE64`/`VOX_KEYSTORE_PASSWORD`/`VOX_KEY_ALIAS`/`VOX_KEY_PASSWORD`, sai com a chave de depuração do runner (muda a cada execução: atualizar exige desinstalar). |
| `src/renderer/themes.js` | Os 20 temas (paletas, id padrão `escuro`) e os grupos do seletor (`THEME_GROUPS`: Escuros, Neon, Anime, Especiais, Claros; cada tema tem `group`), leitura/gravação em `localStorage['vox-theme']`, `applyTheme`, opção "Reduzir animações" (`vox-reduce-motion`, `data-reduce-motion` no `<html>`) e `migrateLegacyStorage` (copia `concord-*` → `vox-*`). Carregado no `<head>` antes do CSS para aplicar o tema antes da primeira pintura. Também é módulo Node (testes). |
| `src/renderer/azulejo.css`, `src/renderer/azulejo.js` | Tema Azulejo (grupo Especiais): o CSS muda a disposição da tela; o JS desenha o mural (`Mural`), o azulejo de cada pessoa (`pieceSvg`) e a troca animada (`VoxAzulejo.transition`). Liga e desliga sozinho conforme `data-theme`. As funções puras também são módulo Node (testes). |
| `src/renderer/radio.css`, `src/renderer/radio.js` | Tema Rádio (grupo Especiais): o CSS muda a disposição da tela; o JS cria o visor (`Dial`), o olho mágico (`MagicEye`), a frente do rádio no login e a vibração dos alto-falantes. Liga e desliga sozinho conforme `data-theme`. As funções puras (`nearest`, `eyeShadow`, `follow`) também são módulo Node (testes). |
| `src/renderer/profile-card.js` | Cartão de perfil (`VoxProfile.open/close`): clique na linha da lista da voz ou de Membros, no avatar/nome do quadro da chamada e da mensagem, ou no avatar em Amigos e nas configurações do servidor. Foto (amplia), status, cargo, voz atual, servidores em comum, amizade, mensagem, ligar e volumes. Carregado depois de `renderer.js`, cujo estado usa. As funções puras (`profileOf`, `placeCard`) também são módulo Node (testes). |
| `src/renderer/app-call.js` | Chamada em segundo plano no app Android (`VoxAppCall`): `update(nomeDaSala)` liga o serviço nativo (`Capacitor.nativePromise('VoxCall', 'start', { title, text })`) ao entrar na voz, depois que o microfone abriu, troca o texto ao mudar de sala e desliga com `update(null)` (só manda quando muda: `createAppCall`). `keepAwake(audioContext)` põe um seno de 30 Hz a -48 dB (`KEEP_AWAKE_HZ` 30, `KEEP_AWAKE_LEVEL` 0.004) na saída do contexto da chamada (ver “App Android”). Fora do app (`VOX_APP`) não faz nada. Também é módulo Node (testes). |
| `src/renderer/volume-boost.js` | Volume por pessoa de 0 a 200% (`VoxVolumeBoost`): `readVolume`, `softClipCurve` e `createBooster`. Até 100% toca o `<audio>` original; acima, um amplificador Web Audio toca em outro `<audio class="remote-audio boost-audio">` e o original fica mudo (só enquanto o amplificador toca de verdade). Também é módulo Node (testes). |
| `src/renderer/voice-levels.js` | Nível de voz por pessoa para os temas que reagem à voz (`VoxVoiceLevels.read`, `tileOf`, `markSpeaking`). Só lê os medidores de `renderer.js`. |
| `src/renderer/icons.js` | Ícones SVG do Lucide (lucide-static 0.460.0, licença ISC) usados na interface: `icon(name, size)`, `setIcon(el, name, text, size)` e `hydrate(root)`, que troca `<i data-icon="…">` pelo SVG. Só os ícones usados estão no arquivo; para um novo, copie de `lucide-static/icons/*.svg`. Também é módulo Node (testes). |
| `src/renderer/mic-gate.js` | Sensibilidade do microfone: `createGate` (gate com nível RMS, histerese, espera e limite automático pelo ruído de fundo; roda dentro do AudioWorklet), `gateParams`, `meterPercent` e `clampNumber`. Usado por `renderer.js` (`VoxMicGate`). Também é módulo Node (testes). |
| `src/renderer/speaking.js` | Detecção de "falando" com histerese (liga ≥ 0.12, desliga após 250 ms abaixo) para o anel do avatar. |
| `src/renderer/remote-video.js` | Decide se a outra pessoa está mandando vídeo (`createRemoteVideo`, `updateRemoteVideo`), pelos quadros decodificados: liga no primeiro quadro, desliga após 1,5 s sem quadros novos (menos enquanto ela compartilha a tela, que pode estar parada). Usado por `renderer.js` (`VoxRemoteVideo`). Também é módulo Node (testes). |
| `src/renderer/sounds.js` | Efeitos sonoros gerados com Web Audio (sem arquivos), em estilo desenho animado (deslize de altura, vibrato, ruído filtrado): `SOUNDS` (`join` bolhas subindo, `leave` apito descendo, `mute`/`unmute` tampa e rolha, `mention` kalimba, `ring` marimba), `playSound`, `rosterSound` (decide o som pela diferença entre a lista anterior e a nova da voz) e `isEnabled` (`vox-sound-effects`). Usado por `renderer.js`. Também é módulo Node (testes). |
| `src/shared/servers-state.js` | Regras puras dos servidores (estilo Discord, na mesma instalação): nome, dono, administradores, membros, canais de texto/voz com ids, convites por código `VOX-XXXXXXXX`. `createServer`, `renameServer`, `deleteServer`, `createChannel`/`renameChannel`/`deleteChannel` (o servidor mantém ao menos 1 canal de texto), `createInvite`/`revokeInvite`/`joinByInvite`, `leaveServer`, `kickMember`, `setAdmin`, `transferOwnership`, `roleOf`, `isManager`, `findChannel` e `publicServer` (convites só para quem administra; canais privados só para quem pode vê-los). Canal privado (`private: true`, `allowed: [membros]`): `canAccessChannel` (dono, administradores e liberados), `channelAudience`, `setChannelAccess` (só quem administra; devolve quem perdeu o acesso). O servidor mantém pelo menos 1 canal de texto aberto a todos. `migrateLegacy` transforma a antiga Casa dos Amigos no servidor `casa` (ids `geral`, `jogos`, `musica`, `voz-sala`, `voz-jogos`, `voz-musica` mantidos; dono = conta mais antiga; todas as contas como membros). Usado por `main.js`. Também é módulo Node (testes). |
| `src/shared/friends-state.js` | Amizades, pedidos e chaves de conversa: `dmKey` (`dm:a|b`), `callKey` (`call:a|b`), `sendRequest`, `acceptRequest`, `dropRequest`, `removeFriend`, `friendsOf`, `areFriends`, `requestsFor`, `canReadDm`, `canWriteDm`. Usado por `main.js`. Também é módulo Node (testes). |
| `src/shared/chat-state.js` | Regras puras do chat: `cleanText` (até 2000), imagens (`MAX_IMAGE_BYTES` 2 MB, `imageExtension`, `isUploadName`), `ensureIds`, `editMessage`/`deleteMessage` (só o autor), menções (`splitMentions`, `mentionsOf`), não lidas (`addUnread`, `clearUnread`) e `shouldNotify`. Usado por `main.js` e `renderer.js` (`VoxChat`). Também é módulo Node (testes). |
| `src/main/sessions.js` | Tokens de sessão: `createSessionStore` (`issue`, `resolve`, `renew`, `revoke`, `prune`), grava só o hash em `sessions.json`, validade de 30 dias renovada a cada uso. Usado por `main.js`. |
| `src/main/saved-login.js` | Login mantido entre aberturas: `createSavedLogin` (`get`, `set`, `clear`), um por servidor, token cifrado com `safeStorage` em `sessao.json` (`sessao-dev.json` em desenvolvimento, que divide a pasta com o app instalado) na `userData`. Usado por `main.js`. |
| `src/shared/fixed-address.js` | Regras puras do link fixo: `parseGistRef` (link do Gist, link raw ou só o id), `gistLink`, `apiUrl`, `rawUrl`, `buildPayload`/`readPayloadText`/`readGistResponse` (arquivo `vox-endereco.json` com `{ app: 'vox', url, updatedAt }`; só aceita origem http(s)), `findVoxGist`, `looksLikeToken` e `TOKEN_PAGE`; link do site: `SITE_PAGE` (`https://viniciusog1.github.io/vox/`), `siteRef` (`#dono/id`), `siteLink`, `siteTarget` (endereço do servidor + `?fixo=dono/id`) e `sameServer`; `DEFAULT_LINK` (link fixo do servidor da nuvem, padrão do app) e `isLocalAddress` (127.0.0.1/localhost: o antigo servidor embutido). `buildPayload`, `findVoxGist`, `looksLikeToken` e `TOKEN_PAGE` sobraram do publicador do Gist (saiu na 1.7.0). Usado por `pages/index.html` e `renderer.js` (`VoxAddress`). Também é módulo Node (testes). |
| `pages/`, `.github/workflows/pages.yml` | Página fixa do Vox para o navegador, publicada no GitHub Pages pelo workflow *Página fixa* (push no `main` que mexe em `pages/`, `fixed-address.js` ou no ícone; o workflow copia `fixed-address.js` e o ícone para junto do `index.html`). O link é `https://viniciusog1.github.io/vox/#<dono>/<id do Gist>`: o Gist vai depois do `#` (não vai ao GitHub Pages nem fica no repositório público). A página lê o Gist (API, reserva no raw), testa se o servidor responde (`/socket.io/?EIO=4&transport=polling`) e só então leva a `siteTarget`; sem resposta, espera e tenta a cada 10 s (endereço novo do túnel leva até 1 min no DNS). `?de=<endereço>` = o site perdeu esse servidor; `?instalar` = não sai sozinha (para adicionar o ícone; o `#` fica em `localStorage['vox-site-ref']`). Precisa de **Settings → Pages → Source: GitHub Actions** ligado uma vez no repositório. |
| `src/server/relay.js` | Retransmissão do servidor (TURN): `createRelay` (`status`, `configure`, `iceServers`). Modos `off`, `cloudflare` (Turn Token ID + API Token; gera credenciais de 24 h em `rtc.live.cloudflare.com/v1/turn/keys/<id>/credentials/generate-ice-servers` e renova 2 h antes de vencer) e `manual` (endereços `turn:`/`turns:`, usuário e senha). Configurada por variáveis de ambiente em `cli.js` (o app do Windows não configura mais). O status nunca devolve segredos. |
| `src/shared/ice-servers.js` | Regras puras dos servidores ICE (`VoxIce`): `DEFAULT_STUN`, `cleanIceServers` (só `stun:`/`turn:`/`turns:`, sem a porta 53, TURN só com usuário e senha), `withDefaults`, `hasRelay`, `parseManual` e `usesRelay` (o par escolhido passa pela retransmissão). Usado por `relay.js` e `renderer.js`. Também é módulo Node (testes). |
| `src/shared/lol-arena.js`, `src/main/lol-arena-watcher.js` | **Teste temporário** (pedido do usuário, para tirar depois): prints do dano da rodada no LoL Arena. Regras puras (`VoxArena`): canal `dano-arena-lol` na Casa dos Amigos com `ttlMinutes: 30` (`ensureArenaChannel`), `retentionMs`, mortes do jogador na API local e oficial da Riot (`newDeaths`, `sameRiotName`, Live Client Data em `https://127.0.0.1:2999`), `gameClock` e recorte em frações da tela (`cleanCrop`, `cropRect`). O vigia (`createArenaWatcher`) consulta a API a cada 1 s só quando ligado e tira o print 1,5 s depois da morte; guarda ligado/recorte em `lol-arena.json` na `userData`. Para tirar: apagar os dois arquivos, `test/lol-arena.test.js` e os trechos marcados com "LoL Arena" em `main.js`, `preload.js`, `renderer.js` e `index.html`. |
| `src/shared/protocol.js` | `PROTOCOL_VERSION` (hoje `6`), mensagem de versão incompatível e `isCompatible`. Usado por `main.js` e `renderer.js`. Também é módulo Node (testes). |
| `src/shared/youtube.js` | `parseYouTubeId` (aceita links `youtu.be`, `watch?v=`, `shorts`, `embed`), `thumbnailUrl` e `lookupVideo` (oEmbed público, sem chave, timeout de 4 s). Usado por `main.js`. Também é módulo Node (testes). |
| `src/shared/music-state.js` | Regras puras da fila de música: `MAX_QUEUE` (50), `SYNC_TOLERANCE_MS` (2000), `RESYNC_INTERVAL_MS` (15000), `SEEK_COOLDOWN_MS` (5000), `shouldCorrectSeek`, adicionar/remover, pular ou terminar só se o item ainda é o atual, alternar pausa e posição atual. Usado por `main.js` e `renderer.js`. Também é módulo Node (testes). |
| `src/shared/music-history.js` | Histórico de músicas pedidas por servidor (ou por chamada direta) para a aba Sugestões: `recordRequest` (até 300 por servidor), `suggestionsFor` (`recent` sem repetir e `top` com 2+ pedidos, 12 cada, marcando `inQueue`) e `dropScope`. Gravado em `music-history.json` (fora do Git e do instalador; apagado junto com o servidor). Usado por `main.js` (evento `music-suggestions`). Também é módulo Node (testes). |
| `src/shared/soundboard-state.js` | Soundboard por servidor: `addSound` (qualquer membro; nome até 24, arquivo até 1 MB, até 8 s, 40 sons por servidor), `deleteSound` (quem enviou ou dono/admin), `dropServer`, `canPlay` (1,5 s entre toques da mesma pessoa), `audioExtension` (MP3, OGG, WAV, WebM) e `isSoundFile`. Gravado em `soundboard.json`; arquivos em `soundboard/`. Usado por `main.js` e `renderer.js` (`VoxSoundboard`). Também é módulo Node (testes). |
| `src/shared/soundboard-synth.js` | Sons de fábrica do soundboard, sintetizados com Web Audio (sem arquivos nem direitos autorais), todos em estilo 8-bit — o usuário achou as versões "realistas" ruins: Buzina, Ba dum tss, Tchan tchan tchaaan, Aplausos, Vitória 8-bit, Trombone triste, Sino e Boing. Só ondas de console: pulso (`duty` 12,5/25/50%, via `createPeriodicWave`), quadrada, triângulo e `chipnoise` (ruído ±1 que troca `rate` vezes por segundo). O envelope começa em silêncio desde `currentTime`: o ganho padrão é 1 e o primeiro valor do ruído escapava cheio (medido). `BUILTIN`, `isBuiltin`, `durationOf` e `playBuiltin(ctx, dest, id, volume)`. Usado por `main.js` e `renderer.js` (`VoxSoundboardSynth`). Também é módulo Node (testes). |
| `src/shared/voice-fx.js` | Efeitos de voz do microfone (Robô, Vilão espacial, Grave, Esquilo, Rádio, Megafone, Caverna, Alien), gerados com Web Audio, sem arquivos: `EFFECTS`, `isVoiceFx`, `nameOf`, `createPitchShifter` (muda o tom sem mudar a velocidade; o worklet recebe o texto da função), `makeDriveCurve`, `makeCaveImpulse` e `buildEffect` (monta o grafo e devolve `{ input, output, dispose }`). Usado por `renderer.js` (`VoxVoiceFx`) e por `room-state.js` (valida o id). Também é módulo Node (testes). |
| `src/shared/presence.js` | Regras de status: modo escolhido (`online`, `away`, `busy`, `invisible`), ausente automático só a partir de Online e atividade que desfaz só o automático. Também é módulo Node (testes). |
| `src/shared/room-state.js` | Estado público do usuário na sala de voz (`publicUser`, `applyStatePatch`: `muted`, `status`, `sharing`, `voiceFx`) e troca de canais (`joinVoiceRoom`, `leaveVoiceRoom`, `canUseTextRoom`, `socketRoomsToLeave`); `canUseTextRoom` não depende de lista de canais (quem decide o acesso é `main.js`). Usado por `main.js`. |
| `test/` | Testes `node:test` (`npm test`): paletas e contraste, CSS sem cores fixas, estrutura das configurações, estado da sala, servidores (`servers-state`), amigos (`friends-state`), presença, protocolo, detecção de fala, YouTube, fila de música, efeitos sonoros, chat (menções, editar/apagar, não lidas, notificações), sessões e endereço do túnel. Fora do instalador. |
| `src/main/preload.js` | Ponte segura `contextBridge` para o IPC do seletor de tela, do login mantido, da atualização (`updateStatus`/`onUpdateStatus`/`installUpdate`), da bandeja, do LoL Arena e das notificações (`focusWindow`, `flashFrame`). Ainda expõe `minimize`/`maximize`/`close`, sem uso desde que a janela passou a usar os botões nativos. |
| `assets/icon.svg`, `assets/icon-small.svg`, `assets/icon.png` | Ícone do Vox (desde 2026-12-01): a grade de um alto-falante, fundo `#221D33` com aro fino, 5×5 furos `#4A4266` e os furos acesos em coral `#FF7A59` formando um V. `icon-small.svg` (até 24 px) só tem os 5 furos do V, grossos, e 3 furos apagados. Até a 1.7.0 eram barras de equalizador roxas. Depois de mudar os SVGs: `npx electron scripts/gerar-icone.js` (Windows) e `npx electron mobile/scripts/gerar-icones-android.js` (Android; a cor de fundo vem do SVG). O ícone da notificação Android (`ic_stat_vox.xml`) é desenhado à mão: os 5 furos do V. `icon.png` (256 px, gerado) é o ícone da janela; `icon.svg` aparece na tela de login. |
| `build/icon.ico` | Ícone do instalador e do `Vox.exe` (16 a 256 px, entradas BMP 32 bits), gerado por `scripts/gerar-icone.js`. Não editar à mão. |
| `scripts/gerar-icone.js` | `npx electron scripts/gerar-icone.js`: desenha os SVGs num canvas escondido e grava `build/icon.ico` e `assets/icon.png`. Fora do instalador. |
| `scripts/after-pack.js` | Hook `afterPack` do electron-builder: grava ícone e versão no `Vox.exe` com `rcedit` (necessário porque `signAndEditExecutable` está desligado). Fora do instalador. |
| `src/renderer/index.html` | Layout e CSS de toda a interface; também contém os modais e a tela de login. |
| `package.json` | Scripts, dependências e configuração do electron-builder. |
| `src/renderer/vendor/socket.io.min.js` | Bundle do cliente Socket.io copiado pelo `postinstall`; **não editar à mão**. |
| `users.json` | Dados de desenvolvimento das contas. Não faz parte do instalador. |
| `messages.json` | Dados de desenvolvimento das mensagens (canais e conversas diretas `dm:a|b`). Não faz parte do instalador. |
| `servers.json`, `friends.json` | Dados de desenvolvimento dos servidores e das amizades/pedidos. Ficam ao lado de `users.json`, fora do Git e do instalador. |
| `README.md` | Documentação para o usuário final. |
| `AGENTS.md` | Este guia. |
| `deploy/oracle/` | Servidor 24/7 na Oracle Cloud Always Free (`https://163-176-78-237.sslip.io`): `vox.service`, `Caddyfile`, backup diário (`vox-backup.sh` + `.timer`, 14 em `/var/backups/vox`; `copiar-backup.ps1` copia para `Documentsox-backups` no PC do host, tarefa agendada) e `vox-ativo.service` (carga leve de CPU para a Oracle não recuperar a máquina por ociosidade). Passo a passo e medições em `LEIAME.md`. Fora do instalador. |

## 4. Arquitetura

### Processo principal (`main.js`) e servidor (`src/server/vox-server.js`)

- `main.js` cria a `BrowserWindow`, carrega `index.html` e configura permissões de câmera, microfone, tela e clipboard.
- O servidor (`createVoxServer`) monta `http.createServer()` + `new Server(server, { cors: { origin: '*' } })`. Roda pelo `cli.js` (nuvem: `127.0.0.1:3000` atrás do Caddy com https). O app do Windows não o usa mais.
- **Medido** (separação do servidor): `npm test` inclui `vox-server.test.js`, que sobe o servidor em Node puro, cadastra e entra por Socket.io real, reinicia na mesma pasta e confere que a sessão continua; `npm run server` com pasta vazia na porta 3100: cadastro, Casa dos Amigos criada, mensagem gravada em `messages.json` e entrada na voz pelo site. App do Windows abre normalmente com o servidor separado (testado com a porta 3000 ocupada; o servidor em si foi testado em Node).
- O servidor mantém em memória:
  - `authenticated`: `socket.id -> username`;
  - `roomUsers`: `voiceRoom -> Map(socket.id -> { username, muted, status, sharing, voiceFx })`, só para canais de voz (ids de canal são únicos entre servidores);
  - `socket.data.textRoom` e `socket.data.voiceRoom`: canal de texto e de voz atuais do socket (`null` quando não há);
  - `users`: objeto carregado de `users.json`;
  - `servers` e `friends`: carregados de `servers.json` e `friends.json` (na primeira carga, `migrateLegacy` cria o servidor `casa`);
  - `messages`: objeto carregado de `messages.json`.
- Usa `desktopCapturer` + `session.setDisplayMediaRequestHandler` para o seletor de tela personalizado.

### Versão web e celular

- O servidor HTTP também entrega a interface (`web-app.js`): o amigo abre o link do site (que leva ao endereço https da nuvem) no navegador (PC ou celular) e usa o Vox sem instalar. É o mesmo `index.html`/`renderer.js`; o que muda vem de `web-shim.js` e `IS_WEB` em `renderer.js` (o servidor é sempre `location.origin`, o campo Servidor some).
- `:root[data-platform="web"] .desktop-only` e `[data-desktop-only]` escondem o que só existe no app do Windows (campo Servidor, aba Jogos, bandeja e início com o Windows). Elemento novo que dependa do Electron precisa de um desses.
- Microfone e câmera exigem contexto seguro: funciona por https (nuvem) e em `http://127.0.0.1`; por `http://<IP da rede>` não (aviso `#web-insecure` no login). Sem `getDisplayMedia` (celulares) o botão Tela some. `new Notification` lança erro no Chrome do Android: use `showNotification`.
- O link fixo (Gist) não serve no navegador: a página precisa vir do endereço do servidor (a página fixa do GitHub Pages leva até ele).
- **Brave bloqueia a voz** com "WebRTC IP handling policy" em *Disable non-proxied UDP*: nenhum candidato ICE, a chamada mostra todos e ninguém se ouve (o app desktop não tem essa trava). Ao entrar na voz, `checkVoiceRoute` (`VoxIce.countRoutes`, uma vez por página) conta os caminhos; com zero, `#webrtc-banner` explica como liberar. **Medido** (2026-12-01): Brave do usuário 0 candidatos e faixa visível; Chromium 2, sem faixa; site no Edge (microfone simulado) ↔ app desktop num servidor local: conectado e áudio nos dois sentidos. Uma retransmissão TURN por TCP/TLS (`turns:…:443`) daria caminho mesmo assim (**não verificado**).
- **App Android** (`mobile/`): a mesma interface dentro do Capacitor, servida de `https://localhost` no próprio celular. `web-shim.js` detecta `Capacitor.isNativePlatform()` e marca `data-platform="app"` + `window.VOX_APP`: o substituto do `electronAPI` é o mesmo da web, mas `IS_WEB` fica falso e o campo Servidor aparece (`.web-hidden` some só na web; `.desktop-only` some na web e no app), com link fixo e tudo. Versão na tela vem de `www/version.json`. Gerar o APK exige o Android SDK (este container não alcança `dl.google.com`): use o GitHub Actions ou o Android Studio (`cd mobile && npm ci && npm run sync`, depois abrir `mobile/android`). Depois de mexer na interface, `npm run sync` em `mobile/` antes de compilar.
- **Medido** (Chromium com `window.Capacitor` simulado, interface de `mobile/www` em `localhost:8080`, host em `127.0.0.1:3000`): modo app, campo Servidor, conexão com outro host (CORS), cadastro, voz, configurações sem as abas do host, login mantido. **Não verificado:** música do YouTube com origem `https://localhost`.
- **Chamada em segundo plano** (`app-call.js` + `CallService`): o Android congela o app fora da tela e corta o microfone em segundo plano; o serviço `microphone` evita (precisa ser ligado com o app na tela: ligado em segundo plano, o Android recusa). No Xiaomi (MIUI/HyperOS) ainda havia outra trava: o PowerKeeper pausa uma saída de áudio que só toca “zeros” por ~28 s (`pause zero data process` no logcat), e a cadeia do microfone roda no `audioContext` da chamada, cuja saída é silêncio; com a saída pausada, o relógio do contexto para e a voz congela. `keepAwake` põe um seno de 30 Hz a -48 dB nessa saída (abaixo do limiar da audição nessa frequência; o alto-falante do celular quase não reproduz 30 Hz). **Corrente contínua não serve:** o detector do MIUI nunca a conta como som, nem a -36 dB; a 1.6.0 saiu assim e a voz caía ~60 s depois de apagar a tela (medido no APK da release). Como medir: o logcat do MIUI escreve `[audioTrackData][zero|fine] Ns(f:<ms de som> … z:<ms de silêncio>)` por sessão de áudio do app; no contexto da chamada, só seno contou (30 Hz a 0.001 não; 0.002 sim; 0.004 com folga, `f` = 100%). **Medido** no Redmi Note 15 Pro 5G (HyperOS), Vox teste com o código final em chamada real com o Vox do PC: 2 min com a tela apagada, 52 pacotes/s enviados o tempo todo, conexão `connected`, nenhum `pause zero data`. Sair da voz tira o serviço e a notificação. **Não verificado:** chamadas longas (>2 min), outros fabricantes, e com o app parado por economia de bateria agressiva (README orienta “Sem restrições”).
- **Gerar o APK neste PC** (Windows): JDK 21 em `%LOCALAPPDATA%\Android\jdk\jdk-21.0.13.1+2`, SDK em `%LOCALAPPDATA%\Android\Sdk` (plataforma 36, build-tools 35), adb em `%LOCALAPPDATA%\Android\platform-tools`. `cd mobile; npm ci; npm run sync`; em `mobile/android` crie `local.properties` com `sdk.dir=…` e rode `gradlew.bat assembleDebug` com `JAVA_HOME` apontando para o JDK 21 (o JDK 25 do PATH é novo demais para o Gradle 8.14). Xiaomi pede **Instalar via USB** nas opções do desenvolvedor e confirmação na tela. Console do WebView (só no debug): `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>`.
- **Medido** (Chromium headless, Playwright, `npm start` aqui): cadastro, chat, gavetas, login mantido após recarregar, e chamada entre um "Pixel 7" emulado e um navegador de PC (Conectado, áudio tocando nos dois). App do Electron continua igual (sem `data-platform`, campo Servidor visível). **Não verificado:** celular de verdade (Android/iPhone), Safari, pelo túnel real, música do YouTube no navegador.
- iPhone nativo exige conta paga da Apple (US$ 99/ano), contra "Não usar serviços pagos": no iPhone fica a versão web na tela de início.

### Bandeja (`main.js`)

- `createTray` põe o ícone `assets/tray.ico` (16 a 48 px, gerado por `scripts/gerar-icone.js`) ao lado do relógio. Clique abre a janela; o menu tem Abrir o Vox, Mutar/Ativar microfone (só com voz; o renderer recebe `tray-toggle-mic`) e Sair do Vox. A dica do ícone mostra as mensagens não lidas.
- O renderer manda `tray-state` (`pushTrayState`: mudo, na voz, não lidas) e `set-close-to-tray` (opção `vox-close-to-tray`, padrão ligada).
- `close` da janela: com a opção ligada, `preventDefault` + `hide` (o servidor continua no ar) e, na primeira vez, um balão avisando. `quitting` (Sair do Vox, `before-quit`, `update-install`) deixa fechar de verdade.
- Iniciar com o Windows (`setAutostart`/`autostartState`): `app.setLoginItemSettings({ openAtLogin, args: ['--hidden'] })`, só no app instalado (em desenvolvimento registraria o `electron.exe` solto; a opção aparece desabilitada). Com `--hidden` a janela nasce escondida (`show: !startHidden`) e o Vox fica só na bandeja. Ligado por padrão: na primeira execução instalada liga uma vez e grava `.inicio-automatico-configurado` na `userData`; depois vale a escolha da pessoa (Configurações → Conta), lida do próprio Windows (`autostart-get`/`autostart-set`). Desinstalar não remove a entrada do registro (fica apontando para um `Vox.exe` que não existe; o Windows ignora).
- `requestSingleInstanceLock`: abrir o Vox de novo com o mesmo perfil só mostra a janela (`second-instance`). Perfis diferentes (`--user-data-dir` nos testes) continuam independentes.
- **Medido** (clique no X simulado com `CloseMainWindow`): a janela some, o processo e a porta 3000 continuam; abrir de novo encerra a segunda cópia e mostra a janela; com a opção desligada o X fecha o Vox. O Windows 11 põe ícones novos na área escondida (seta ^) até a pessoa fixá-los.

### Renderer (`renderer.js`)

- Conexão Socket.io no topo:
  ```js
  let SERVER_INPUT = localStorage.getItem('vox-server-url') || DEFAULT_SERVER; // último usado
  let GIST_REF = VoxAddress.parseGistRef(SERVER_INPUT); // link fixo?
  let SERVER_URL = GIST_REF ? '' : SERVER_INPUT;           // com link fixo, vem do Gist
  const socket = io(GIST_REF ? 'http://127.0.0.1:3000' : SERVER_INPUT, { autoConnect: !GIST_REF });
  ```
- Campos da tela de login: `#server-url`, `#server-apply`, `#server-status`. Aplicar, Enter no campo, **Entrar** e **Criar conta** salvam o endereço e trocam de servidor sem recarregar a tela (`applyServerUrl`, `connectTo`, `ensureServer`). Até a 1.5.6 só Aplicar salvava: quem digitava o endereço e ia direto em Entrar caía no 127.0.0.1 e o endereço se perdia.
- WebRTC:
  - Topologia **P2P mesh**: um `RTCPeerConnection` por participante.
  - STUN do Google sempre; retransmissão (TURN) opcional, configurada no servidor por variáveis de ambiente (`src/server/relay.js`, `cli.js`; até a 1.6.x era em Configurações → Servidor do app do host). O host manda a lista em `ice-servers` (no login e quando muda; a da Cloudflare de novo a cada 6 h, antes de vencer). O cliente monta `peerConfig()` com ela e atualiza as conexões abertas com `setConfiguration`, que valem no próximo reinício do ICE. A rota direta continua preferida (`iceTransportPolicy: 'all'`); `localStorage['vox-ice-policy'] = 'relay'` força a retransmissão (só para testes). Membros mostra "Conectado · N ms · retransmitido" quando a rota passa por ela. Evento novo e opcional: não mudou o protocolo.
  - **Medido** com duas instâncias, um TURN local de teste (node-turn) e a rota forçada: conectou só pela retransmissão (candidato `relay`), voz e som nos dois sentidos; sem a retransmissão, a mesma rota forçada não conectou. O Chromium não usa um TURN em 127.0.0.1: o teste precisa do IP da rede local. **Não verificado:** com a Cloudflare de verdade e entre redes diferentes.
  - Aviso de volume zerado (`silencedIcon`, `VoxVolumeBoost.silencedFor`): ícone de volume cortado na lista da voz, em Membros e no nome do quadro quando a voz de alguém está a 0% (ou a transmissão, enquanto a pessoa transmite) só neste PC; clicar abre o cartão de perfil. `refreshSilenced` atualiza ao mexer nas barras sem redesenhar a grade.
  - Um transceiver de vídeo é criado mesmo com a câmera desligada, para permitir `replaceTrack` depois sem renegociação.
  - A voz de cada pessoa toca num `<audio class="voice-audio">` próprio, preso ao `body` (`attachVoiceAudio`, criado em `ontrack` e apagado em `dropPeer`), nunca no tile; o `<video>` do tile é sempre mudo. **Medido** na 1.5.4 (duas instâncias, som real na saída via `webContents.isCurrentlyAudible()`): o `<video>` só começa quando chega um quadro e até lá segurava a voz — conectado, áudio chegando, anel aceso e ninguém ouvindo, 5 a 20 s depois de entrar. A 1.5.5 ainda tinha o caso da tela compartilhada parada depois de refazer a conexão.
  - Para testar som de verdade: não use `--mute-audio` (o medidor do Electron fica sempre em silêncio) e dê um arquivo de microfone **diferente** a cada instância (com o mesmo, o cancelador de eco apaga a voz).
- Compartilhamento de tela:
  - `getDisplayMedia({ video: currentShareVideoConstraints(), audio: { restrictOwnAudio: true } })` (áudio só no Windows).
  - Áudio do PC: caixa `#share-audio` no seletor, sempre desmarcada ao abrir. Marcada, `main.js` responde `audio: 'loopback'`, que pega o som do PC. O renderer pede `audio: { restrictOwnAudio: true }`, e o Electron 45 respeita isso com o handler próprio: sai da captura **tudo** que o Vox toca (vozes da chamada, música do YouTube, efeitos sonoros). **Medido** no Windows com duas instâncias: tom do próprio Vox no nível do ruído (−80 a −100 dB), tom de outro programa a −43 dB. No Electron 28 a restrição era ignorada e quem falava se ouvia com atraso.
  - Transporte do áudio da tela: cada peer tem um segundo transceiver de áudio desde `createPeer` (`getScreenAudioTransceiver`: o 2º áudio com mid); `applyScreenAudio` faz `replaceTrack` sem renegociar. Quem recebe toca essa faixa num `<audio>` próprio (`screenAudioEls`): o `<audio>`/`<video>` do tile só toca a primeira faixa de áudio do stream.
  - Volume da voz e da transmissão são separados (`setPeerVolume`/`setScreenVolume`): o tile e o cartão de perfil mostram a barra da voz (ícone de microfone) e, enquanto a pessoa compartilha, a da transmissão (ícone de tela); as barras da mesma pessoa andam juntas (`makeUserVolume`). Vão até 200% (`volumeBooster`). **Medido** com duas instâncias: 150% = +3,5 dB, 200% = +6 dB, pico até 0,99, e a conexão refeita mantém o ganho. **Não verificado:** com voz de verdade entre PCs diferentes (eco em caixas de som a 200%). Até a 1.5.6 era uma barra só: quem abaixava a transmissão deixava a voz da pessoa muda, com o anel aceso (o anel mede o que chega, não o que toca).
  - Qualidade escolhida no seletor: `#share-resolution` (480/720/1080) e `#share-fps` (30/60), padrão 1080p30.
  - Persistência em `vox-share-resolution` e `vox-share-fps`.
  - O track da tela substitui o da câmera em todos os peers via `replaceVideoTrackEverywhere`.
  - Encoder: H.264 preferido (`preferVideoCodecs`, cai para VP8 se não houver). VP8 em modo tela a 1080p cai para 1–4 fps (medido).
  - `contentHint`: `motion` em 60 fps (prioriza fluidez), `detail` em 30 fps (prioriza nitidez). `applyVideoSenderParams` aplica `maxBitrate` (`SHARE_BITRATES`), `maxFramerate` e `degradationPreference` em cada peer.
  - `withVideoBitrateHints` adiciona `x-google-start-bitrate`/`x-google-min-bitrate` na descrição remota; sem isso a banda começa em ~300 kbps.
  - `adoptOfferTransceivers`: no lado que responde à oferta, move as faixas locais para os transceivers negociados. Sem isso, quem entra depois na sala não envia vídeo.
  - O `<video>` de cada stream é reaproveitado entre `renderTiles` (`videoElements`); o tile troca entre vídeo e avatar por `remote-video.js` (quadros decodificados, lidos a cada 500 ms). Não use `track.muted` para isso: **medido** no Electron 45, a faixa remota desmuta com 3 pacotes de sondagem sem quadro nenhum (tile preto no lugar do avatar) e nunca volta a mutar quando a câmera desliga.
  - Diagnóstico: **Ctrl+Shift+D** mostra fps/resolução/banda/codec/limitação por participante.
  - Ao parar, volta para a câmera (se ligada) ou remove o vídeo.
  - Visualização em tela cheia: cada tile com vídeo tem botão de tela cheia e duplo clique; usa `#fullscreen-view` + `requestFullscreen`.
- Estado da conexão: `peerConn` guarda o estado de cada peer; a cada 2 s o RTT vem do par de candidatos ICE nomeado. A coluna Membros mostra "Conectando…", "Conectado · N ms", "Reconectando…" ou "Falhou" para quem está na mesma voz.
- Recuperação da conexão (`scheduleRecovery`/`recoverPeer`): sem TURN, a rota direta pela internet cai de vez em quando. Com a conexão `disconnected` por 4 s (`RECOVERY_GRACE_MS`) ou `failed`, quem tem o menor `socket.id` (`leadsRecovery`) reinicia o ICE na mesma conexão (`offer` com `restart`); se em 8 s (`RECOVERY_RESTART_MS`) não voltar, refaz a conexão do zero (`rebuildPeer`, oferta com `fresh`). O outro lado pede a reconstrução com `signal { rebuild: true }`, também quando recebe um reinício para uma conexão que já não tem. Ofertas `fresh` (inclusive as de `user-joined`) substituem a conexão velha; respostas e candidatos sem conexão viva são ignorados. **Medido** com duas instâncias: derrubando a conexão de qualquer um dos lados, o áudio volta nos dois sentidos em ~11 s, sem sair do canal. Antes, `failed` apagava a conexão e só saindo e entrando no canal voltava.
- Grade da chamada: `layoutTiles()` calcula colunas e tamanho dos tiles (16:9, gap 12, largura mínima 260; tile da música com altura mínima 240) e grava `--grid-cols`, `--tile-w`, `--tile-h`. Roda num `ResizeObserver` e ao fim de `renderTiles`/`syncMusicTile`.
- Membros: `server-members` traz todas as contas do servidor; `renderMembers` separa Online/Offline. Invisíveis aparecem como offline para os outros.
- Avatares: `makeAvatar`/`applyAvatar` põem a foto (`<img class="avatar-img">` dentro do círculo; não usar background-image, o tema Mangá força o fundo com `!important`) ou as iniciais. Todo avatar tem `data-user`; quando `server-members` traz foto nova, `refreshAvatars()` atualiza todos na tela. Trocar/remover fica em Configurações → Conta.
- Ícones: `VoxIcons.hydrate()` roda no início de `renderer.js`; ícones trocados em tempo de execução usam `VoxIcons.setIcon`.
- Música (YouTube):
  - A fila aparece como primeiro tile da grade de chamada enquanto houver música; o botão do YouTube da barra superior (`#btn-music`, desabilitado sem voz) e o tile abrem o painel de música. O tile tem botão para abrir só o vídeo em tela cheia.
  - `music-rooms` diz quais canais de voz têm música; a lista de canais mostra o ícone do YouTube ao lado deles.
  - Quem está na voz controla a fila. Sair da voz interrompe a música só para quem saiu.
  - O player usa `controls: 0`, mas o YouTube ainda mostra o botão central de pausar/tocar. Clicar nele vale para todos: `onMusicPlayerStateChange` vê PAUSED/PLAYING contrário ao estado compartilhado e manda `music-toggle` com `{ playing }` (o servidor ignora se já estiver assim). Mudanças até 2,5 s depois de um comando do próprio Vox (`markMusicCommand`) não contam como clique.
  - Nada é baixado: o player oficial do YouTube (IFrame API) toca em cada computador. Em tela cheia, o player vai para um canto dentro de `#fullscreen-view`.
  - Volume local em `localStorage['vox-music-volume']` (não é sincronizado).
  - Sincronização: o cliente estima a posição a partir de `positionMs`/`serverNow` e faz `seekTo` só se a diferença passar de `SYNC_TOLERANCE_MS`, respeitando `SEEK_COOLDOWN_MS`.
- Áudio do microfone:
  - Cadeia (`rebuildMicProcessing`): microfone → volume (`vox-mic-gain`, 0–200%) → passa-alta (80 Hz; 100 Hz no Forte) → passa-baixa 9 kHz (só Forte) → gate (AudioWorklet `vox-mic-gate`) → compressor + ganho 1,25 → efeito de voz → `MediaStreamAudioDestination`. No modo `off` ficam só volume, gate e efeito.
  - Modos em `vox-noise-suppression`: `off` (pede `noiseSuppression: false` ao navegador), `browser` (Padrão) e `strong` (Forte). Trocar o modo reabre o microfone com `changeInputDevice(id, { stopFirst: true })`: **medido** que, com o mesmo dispositivo ainda aberto, o Chromium devolve a faixa nova com o processamento antigo.
  - Gate = sensibilidade do microfone. A lógica fica em `mic-gate.js` (`createGate`, testada no Node; o worklet recebe o texto da função). Nível RMS em ~10 ms, histerese de 4 dB, espera de 250 ms antes de fechar, ataque 3 ms, soltura 120 ms. Automático (`vox-mic-auto`, padrão ligado): limite = ruído de fundo (mínimo dos últimos 2 s, sobe no máximo 3 dB/s) + 8 dB (12 dB no Forte), entre −65 e −25 dB. Manual: `vox-mic-threshold` (−70 a −10 dB). O worklet manda nível/limite/aberto ~20×/s para o medidor das configurações.
  - **Medido** no gate antigo (limite fixo de pico ~−36 dBFS, sem espera): fala a −38 dB nunca abria (com `autoGainControl: false`, microfone baixo = pessoa muda) e pausas de 150 ms entre palavras abriam/fechavam 23 vezes em 5 s.
  - `micProcessedTrack` é a faixa enviada aos peers; `getOutboundAudioTracks()` decide entre processada e bruta.
  - O monitor do próprio microfone toca a faixa processada.
- Efeitos de voz (`voice-fx.js` + `applyVoiceFxToPipeline`):
  - O efeito é o último trecho da cadeia e sai pronto deste PC. Trocar só refaz esse trecho: a faixa enviada aos outros é a mesma (sem renegociar).
  - Escolha no botão da varinha (`#btn-voice-fx`, ao lado do microfone) ou em Configurações → Áudio (`#voice-fx`); fica em `vox-voice-fx`. Dá para trocar fora da voz.
  - O id vai em `update-state` (`voiceFx`, campo opcional: não mudou o protocolo); o servidor ignora ids desconhecidos e `room-users`/`voice-rooms` repassam. A lista da voz mostra o ícone com o nome do efeito. Com um servidor antigo a voz sai com efeito, mas sem ícone.
  - Os efeitos que mudam o tom usam o worklet `vox-pitch` (30 ms a mais de atraso). `dispose` manda `'stop'` para ele: **medido** que um worklet que devolve `true` continua rodando depois de desconectado.
  - **Medido** com duas instâncias e voz sintética no microfone: os 8 efeitos chegam ao outro lado a até 2,2 dB do volume da voz normal e sem estourar; mudo, troca da redução de ruído, sair/voltar da voz e queda de conexão mantêm o efeito. **Não verificado:** com voz de verdade e entre PCs diferentes.
- Quem está falando aparece pelo anel no avatar da lista da voz (`speaking.js`), inclusive você. A antiga barra "Ninguém falando" foi removida.
- Efeitos sonoros (`sounds.js` + `playSoundEffect`):
  - Tocam ao entrar/sair alguém da sua voz (inclusive você) e ao mutar/desmutar. Sem evento novo: a entrada e a saída saem da diferença entre listas de `room-users` (`soundRoster`). A primeira lista depois de `join-voice` toca só a sua entrada, não a de quem já estava; a sua saída toca em `leaveVoice`.
  - Invisíveis não vêm na lista, então não tocam ao entrar; quem fica invisível some da lista e soa como saída para os outros (igual a sair de verdade, sem denunciar a invisibilidade).
  - Contexto de áudio próprio (`soundContext`, nunca fechado; o da chamada fecha ao sair da voz) → `MediaStreamDestination` → `<audio id="sound-effects-audio">`, que entra em `applyOutputDevice` para seguir `audioOutputId`.
  - Opção "Efeitos sonoros" na aba Áudio, em `vox-sound-effects` (padrão ligado; `0` desliga).

### Eventos Socket.io principais

- `servers` (servidor → cliente: servidores da pessoa via `publicServer`), `friends` (amigos, pedidos e lista de conversas diretas `dms`)
- `register`, `login` (recebem `protocol`; ver “Versão do protocolo”)
- `join-text` (room), `join-voice` (room), `leave-voice`
- `room-users`, `voice-rooms`
- `server-members` (servidor → cada cliente autenticado: todas as contas, com `online`, `status`, `voiceRoom`, `muted`; reenviado após login, logout, desconexão, mudanças de voz e de status)
- `music-rooms` (servidor → clientes autenticados: lista de canais de voz com música)
- `user-joined`, `user-left`
- `update-state` (mudo/status/`sharing` — compartilhando tela/`voiceFx` — efeito de voz)
- `resume` ({ token, protocol }, callback): reconexão sem senha. `register`/`login`/`resume` respondem `{ success, username, token, protocol }`; o token vem de `sessions.js`
- `signal` (offer, answer, candidate); só é repassado para sockets autenticados
- `save-message` ({ room, text, image? }, callback → `{ success, id }`): o autor é **sempre** o usuário autenticado do socket (o campo `user` do cliente é ignorado). `image` = `{ data: ArrayBuffer, type, width, height }`, até 2 MB (`maxHttpBufferSize` 3 MB); o arquivo vai para `uploads/<uuid>.<ext>` e é servido em `GET /uploads/<nome>` pelo mesmo servidor HTTP
- `new-message` (servidor → **todas** as pessoas logadas: `{ room, id, user, text, created_at, image?, mentions }`); o cliente mostra se `room` é o canal aberto e conta como não lida nos outros
- `edit-message` / `delete-message` ({ room, id[, text] }, callback): só o autor; difundem `message-updated` ({ room, id, text, edited_at }) e `message-deleted` ({ room, id }) para todos os logados
- `set-avatar` ({ data: ArrayBuffer, type } | null, callback): foto de perfil da conta do socket (até 512 KB; o cliente já manda 256×256 WebP com o centro recortado). Grava em `avatars/<uuid>.<ext>`, guarda o nome em `users[nome].avatar`, apaga a anterior e reenvia `server-members` (cada membro tem `avatar`, nome do arquivo ou `null`). Servida em `GET /avatars/<nome>`; fotos sem conta são apagadas ao iniciar (`pruneAvatars`).
- `get-messages`, `messages-cleared`, `delete-my-messages`
- `disconnect`
- Servidores (cliente → servidor, com callback): `server-create`, `server-update`, `server-delete`, `channel-create` (com `private` e `allowed` opcionais), `channel-update`, `channel-access` ({ channelId, private, allowed }: canal privado e quem vê; quem perde o acesso sai da voz e do texto dele), `channel-delete`, `invite-create`, `invite-revoke`, `invite-join` (código), `server-leave`, `member-kick`, `member-role`, `server-transfer`. Servidor → cliente: `voice-removed` (você foi tirado da voz) e `server-kicked` (perdeu acesso ao servidor).
- Amigos e chamadas diretas: `friend-request`, `friend-accept`, `friend-drop`, `friend-remove`, `call-start`, `call-decline`. Servidor → cliente: `call-incoming` (toca por 45 s) e `call-ended` (`reason`: `declined`, `missed`, `cancelled`, `answered`).
- LoL Arena (teste temporário): cliente → servidor `arena-shot` ({ image, text }, callback → `{ success, room }`): grava no canal `dano-arena-lol` da Casa dos Amigos (criado e mandado em `servers` na primeira vez), sem depender do canal aberto. Só membros da casa. `arena-channel` (callback) só garante o canal: o cliente chama ao ligar a opção e ao entrar com ela ligada, para o canal aparecer antes do primeiro print. `save-message` e `arena-shot` usam `storeMessage`. Evento novo e opcional: não mudou o protocolo; com um host antigo o cliente avisa que ele precisa atualizar.
- Música (`main.js`): cliente → servidor `music-add` (url, callback), `music-remove` (itemId), `music-skip` (itemId atual), `music-toggle`, `music-ended` (itemId), `music-error` ({ itemId, code }). Servidor → sala de voz: `music-state` (`queue`, `playing`, `positionMs`, `serverNow`) e `music-notice` (texto curto, ex.: "Não foi possível tocar"). `music-state` também vai para quem entra na voz.
- Estado da música fica em `musicByRoom` (por sala de voz): é apagado quando a fila esvazia ou a sala fica vazia. Com música tocando, o servidor reenvia `music-state` a cada `RESYNC_INTERVAL_MS` (15 s).
- Soundboard (cliente → servidor, com callback): `soundboard-list` ({ serverId }), `soundboard-add` ({ serverId, name, type, duration, data }), `soundboard-delete` ({ serverId, soundId }), `soundboard-play` ({ soundId }: som de fábrica em qualquer voz, inclusive chamada direta; som enviado só na voz de um canal do mesmo servidor; 1,5 s entre toques por pessoa). Servidor → cliente: `soundboard-played` (para a sala de voz: { id, builtin, name, file?, by }) e `soundboard-updated` (para os membros: { serverId, sounds }). Cada PC toca o som localmente (`ensureSoundOutput`, o mesmo contexto dos efeitos sonoros), com volume próprio e opção de não ouvir. Arquivos servidos em `GET /soundboard/<uuid>.<ext>`; apagados junto com o som ou o servidor, e os órfãos ao iniciar (`pruneSoundFiles`).

- `join-text` troca o canal de texto (sem mídia). `join-voice` entra numa voz (sai antes da anterior). `leave-voice` sai da voz. Só aceitam ids de canais de servidores dos quais a pessoa é membro (`canUseText`/`canUseVoice`); conversa direta usa a chave `dm:a|b` em `join-text`/`save-message`.
- Acesso por sala: `new-message`, `message-updated`, `message-deleted`, `voice-rooms`, `music-rooms` e a sala de voz em `server-members` só vão para quem tem acesso à sala (`roomAudience`/`canSeeRoom`).
- Mensagens diretas ficam em `messages.json` com a chave `dm:a|b` (mesmas regras de 7 dias e 200). Escrever e ligar exige amizade; ler a conversa continua permitido depois de desfazer a amizade. A chamada direta usa a sala de voz `call:a|b`; quando uma pessoa desliga, a chamada acaba para as duas.
- Perder acesso (expulso, saiu, canal ou servidor apagado) tira a pessoa da voz e do texto (`evictFromRooms`); apagar canal ou servidor apaga as mensagens e a música dele (`deleteRoomData`).
- `save-message`, `edit-message`, `delete-message`, `get-messages` e `delete-my-messages` só funcionam para o canal de texto atual do socket (`canUseTextRoom`), e `main.js` ainda confere a permissão (`canUseText`, amizade nas diretas).
- Cadastro: usuário com 2 a 24 letras, números, `.`, `-` ou `_`, sem repetir ignorando maiúsculas.

### Reconexão

- O Socket.io reconecta sozinho. O token fica em `sessionToken` e, cifrado, em `sessao.json` (`savedLoginSet` em `enterApp`).
- **Login mantido**: ao abrir o app ou trocar de servidor, `loadSavedLogin`/`restoreLogin` entram com `resume`, sem senha e sem entrar em voz. Enquanto espera o servidor, a tela de login mostra "Entrando como X…" (`#auth-screen.restoring`) e "Usar outra conta". O que está guardado só é apagado ao sair da conta ou com a sessão vencida (`expired: true` na resposta); versão diferente ou falta de resposta mantém. O token é por `SERVER_INPUT`: nunca vai para outro servidor. A senha não é guardada. **Medido** com o app morto à força e reaberto: entrou em ~0,3 s, também com `--hidden`, com o host desligado e ligado depois, e pelo link fixo (Gist simulado). Numa `userData` novinha, matar o app nos primeiros ~10 s perde a chave de cifra (`Local State` ainda não gravado) e o login é pedido de novo.
- No `connect` com usuário logado, o cliente manda `resume`, depois `update-state` (antes do `join-voice`, para invisível continuar invisível), `join-text` + `get-messages` e, se estava na voz, fecha os peers e manda `join-voice` de novo. A faixa `#conn-banner` fica visível enquanto estiver desconectado.
- O servidor guarda só o hash SHA-256 dos tokens em `sessions.json` (validade de 30 dias, renovada a cada `resume`; um host na 1.5.6 ou anterior ainda usa 7 dias fixos), então reiniciar o Vox do host não derruba quem está conectado. `logout` revoga o token.
- `resume` recusado (token vencido, conta apagada) → `endSession` volta para o login com a mensagem.
- A primeira `room-users` depois de reconectar não toca som (`soundRoster = undefined`).

### Servidores, canais e amigos

- Vários servidores na mesma instalação, guardados em `servers.json`. Cada um tem dono, administradores, membros, canais de texto e de voz (ids próprios) e convites por código `VOX-XXXXXXXX`. O servidor `casa` (antiga Casa dos Amigos, via `migrateLegacy`) tem `autoJoin: true`: toda conta nova entra nele no cadastro (`joinAutoServers`); numa instalação vazia, a primeira conta cria a casa e vira dona. `ensureLegacyAutoJoin` marca a casa gravada antes dessa regra. Os outros servidores só por código (`invite-join`); quem sai ou é expulso da casa não volta sozinho.
- Canais privados: o cadeado na lista marca o canal; quem não foi liberado não recebe o canal em `servers`, nem as mensagens, nem quem está na voz dele (`roomAudience` usa `channelAudience`), e `join-text`/`join-voice`/`save-message` recusam. Criar: botão **Criar privado** no diálogo de canal novo; mudar: engrenagem do canal → **Quem pode ver** (`channelAccessDialog`). Eventos opcionais: um app antigo só não mostra o cadeado nem a opção. **Medido** (2026-12-02, servidor local com dona e membro): canal privado invisível para o membro, mensagens e envio recusados mesmo forçando pelo socket, voz privada recusada; liberado, ele vê canal e histórico; tirado, o canal some e ele sai.
- Permissões: o dono pode tudo (renomear, apagar o servidor, promover/rebaixar administradores, passar a posse); não pode sair sem passar a posse. Administrador cria, renomeia e apaga canais, gera/revoga convites e expulsa membros comuns. O servidor precisa manter ao menos 1 canal de texto.
- Interface: barra à esquerda com Início (amigos e diretas), servidores (iniciais) e `+` (criar servidor ou entrar com código); menu do servidor no cabeçalho (convidar, configurações, criar canais, sair; gerência só para dono/admin); engrenagem em cada canal (renomear/apagar); janela de configurações do servidor (abas Geral, Membros, Convites); painel de amigos (Online, Todos, Pendentes, Adicionar); conversa direta com botão Ligar; aviso de chamada no canto (atender/recusar, som `ring` em `sounds.js`). A coluna da direita mostra os membros do servidor ou, no Início, os amigos.
- Formulários usam `#form-modal` (`openFormModal`): o Electron não tem `window.prompt`.

### Canais de texto e de voz

- Texto e voz são independentes: a pessoa está sempre em **exatamente 1** canal de texto e em **no máximo 1** canal de voz.
- Trocar de canal de texto nunca mexe em mídia nem na chamada; trocar ou sair da voz não mexe no chat.
- Canais de texto não abrem microfone nem WebRTC. Canais de voz não têm chat.
- Login: abre o último servidor usado (`vox-last-server`, canal em `vox-last-channels`) **sem entrar em canal de voz**: a pessoa escolhe a voz (o microfone abre ligado ao entrar). Sem servidores, abre o Início. Até a 1.5.3 o login entrava sozinho no primeiro canal de voz; com todos entrando ao mesmo tempo, às vezes alguém ficava sem ouvir o outro até sair e entrar de novo.
- Não existe mais tela “Entrar em um canal”.
- Câmera e compartilhamento de tela só funcionam com voz conectada; os botões Cam, Tela e ✕ ficam desabilitados sem voz.

### Versão do protocolo

- `PROTOCOL_VERSION` em `protocol.js` é compartilhado por cliente e servidor. Hoje é `6` (a versão 1 usava `join-room`/`leave-room`; a 3 adicionou os eventos `music-*`; a 4 adicionou `server-members` e `music-rooms`; a 5 adicionou `resume`, ids nas mensagens, editar/apagar, imagens e `new-message` para todos os logados; a 6 adicionou servidores, amigos, mensagens e chamadas diretas, e `new-message` e afins passaram a ir só para quem tem acesso à sala).
- O cliente envia `protocol` em `register` e `login`; o servidor recusa versão diferente (inclusive cliente antigo, sem o campo) com a mensagem “Seu Vox está em uma versão diferente da do servidor. Atualize para entrar.”
- **Suba `PROTOCOL_VERSION` sempre que um evento ou payload mudar de forma incompatível** (nome, campos obrigatórios, significado). Mudança compatível não exige.

### Presença e status

- Modos: `online`, `away` (Ausente), `busy`, `invisible`. O menu de status tem Online, Ausente, Ocupado e Invisível.
- Ausente manual fica até a pessoa trocar de modo; atividade não o desfaz.
- `away` automático após 5 minutos de inatividade, apenas no modo `online`; atividade desfaz só o automático.
- O status vale também sem voz: fica em `socket.data.status` e é aplicado na próxima entrada na voz.
- Usuários invisíveis não aparecem para os outros; o servidor filtra a lista por socket.
- Ao ficar invisível, o cliente fecha os peers de mídia; ao voltar, recria.
- A lista da voz e a coluna Membros mostram a bolinha de status sobre o avatar, com brilho.
- Não reintroduzir participantes fantasma/de teste: foram removidos.

### Chat e retenção

- Regras puras em `chat-state.js` (`VoxChat` no renderer): texto até 2000 caracteres, menções (`splitMentions`/`mentionsOf`, nomes de contas do servidor, sem diferenciar maiúsculas), editar/apagar só do autor, contadores de não lidas e `shouldNotify`.
- Mensagens antigas sem `id` recebem um na carga (`ensureIds`).
- Não lidas: só no cliente (`unread`), zeram ao abrir o canal ou voltar o foco para a janela; badge `.unread-badge` (com `@` quando há menção) e contagem no título.
- Notificações: `Notification` do HTML5 + `app.setAppUserModelId` (sem ele o Windows não mostra). Modo em `vox-notify-mode` (`all`, `mentions`, `off`); Ocupado não avisa. Menção toca o som `mention` (`sounds.js`). Com a janela sem foco, a barra de tarefas pisca (`flash-frame`).
- Imagens: o cliente reduz para no máximo 1920 px e recomprime em WebP até caber em 2 MB (GIF vai sem mexer). Arquivos em `uploads/` somem com a mensagem (7 dias, limite de 200, apagar) e os órfãos são removidos ao iniciar.
- Cada canal guarda no máximo **200 mensagens**.
- Canal com `ttlMinutes` (hoje só o `dano-arena-lol` do LoL Arena, 30 min): `retentionFor(room)` dá a validade dele; `purgeOldMessages` roda a cada minuto enquanto houver mensagem nesses canais e manda `message-deleted` para quem vê a sala. A imagem some junto. A lista de canais mostra a validade ao passar o mouse.
- Mensagens com mais de **7 dias** são removidas:
  - ao iniciar;
  - a cada hora;
  - antes de ler/gravar mensagens.
- Configurações → aba Áudio (no fim) tem o botão para apagar todas as mensagens do próprio usuário no canal atual.

## 5. Dados e persistência

### Caminhos

Os dados ficam na pasta `VOX_DATA_DIR` do servidor (`src/server/cli.js`):

```text
Nuvem (Oracle):        /var/lib/vox   (backup diário em /var/backups/vox, cópia no PC em Documentsox-backups)
npm run server local:  <projeto>\dados
```

Até a 1.6.x o app do Windows guardava os mesmos arquivos em `%APPDATA%\Vox` (instalado) ou na raiz do projeto (desenvolvimento); eles continuam lá, sem uso (a nuvem recebeu uma cópia em 2026-11-30).

### Formato

`users.json`:

```json
{
  "usuario": {
    "salt": "16 bytes em hex",
    "hash": "PBKDF2-SHA512, 100000 iteracoes, 64 bytes em hex",
    "created_at": "ISO-8601"
  }
}
```

- Senhas nunca são gravadas em texto puro.
- Salt individual por usuário.

`servers.json`: `{ "servers": { "<id>": { id, name, owner, admins, members, channels: [{ id, name, type }], invites: { "<8 letras>": { by, at } }, createdAt } } }` (o código é guardado sem o prefixo `VOX-`, que a interface mostra e `normalizeCode` aceita). `friends.json`: `{ "friends": { "<conta>": ["<amigo>"] }, "requests": [{ from, to, at }] }`. As conversas diretas ficam em `messages.json` com a chave `dm:a|b`.

`messages.json`:

```json
{
  "canal": [
    { "id": "uuid", "user": "usuario", "text": "mensagem", "created_at": "ISO-8601",
      "edited_at": "ISO-8601 (opcional)", "image": { "file": "uuid.webp", "width": 1920, "height": 1080 } }
  ]
}
```

Em `users.json`, `avatar` (opcional) é o arquivo da foto em `avatars/`. `sessions.json`: `{ "<sha256 do token>": { "username": "usuario", "expires": 1700000000000 } }`. `uploads/`: imagens do chat. `avatars/`: fotos de perfil. Ficam ao lado de `users.json` e fora do Git e do instalador.

### Preferências no localStorage

- `vox-server-url` (endereço do servidor ou link fixo `https://gist.github.com/<dono>/<id>`; ausente = `VoxAddress.DEFAULT_LINK`), `vox-server-resolved` (último endereço lido do link fixo), `vox-server-local-migrado` (marca da troca única de `127.0.0.1`/`localhost` salvo pelo padrão, na 1.7.0)
- `vox-last-server` (último servidor aberto), `vox-last-channels` (último canal por servidor)
- `audioInputId`, `audioOutputId`, `monitorEnabled`
- `vox-noise-suppression` (`off`, `browser`, `strong`; padrão `strong`)
- `vox-mic-gain` (volume do microfone, 0–200, padrão 100), `vox-mic-auto` (`0` desliga a sensibilidade automática), `vox-mic-threshold` (sensibilidade manual em dB, −70 a −10, padrão −50). A antiga `vox-noise-gate-level` não é mais lida.
- `vox-voice-fx` (id do efeito de voz, padrão `normal`)
- `vox-share-resolution`, `vox-share-fps`
- `vox-peer-volumes` (volume da voz de cada pessoa) e `vox-screen-volumes` (volume da transmissão de cada pessoa), de 0 a 2 (200%); só neste computador
- `vox-theme` (id do tema; inválido ou ausente → `escuro`)
- `vox-reduce-motion` (`1` desliga as animações dos temas)
- `vox-music-volume` (volume local do player de música, 0–100, padrão 50; só neste computador)
- `vox-sound-effects` (`0` desliga os efeitos sonoros; ausente ou `1` = ligados)
- `vox-notify-mode` (`all` padrão, `mentions` ou `off`)
- `vox-close-to-tray` (`0` = o X da janela fecha o Vox em vez de mandar para a bandeja)
- `vox-soundboard-volume` (0–100, padrão 70) e `vox-soundboard-enabled` (`0` = não ouvir o soundboard); só neste computador

Ficam no perfil do Electron em `%APPDATA%\Vox` (no macOS em desenvolvimento: `~/Library/Application Support/vox`). Antes do Vox as chaves começavam com `concord-`; `migrateLegacyStorage` copia para `vox-*` sem sobrescrever.

### Migração do Concord

- `migrateLegacyUserData` (topo de `main.js`) copia a pasta `Concord`/`concord` para a `userData` do Vox uma única vez, sem `Cache`, `Code Cache`, `GPUCache`, `DawnCache`, `Crashpad` e arquivos `Singleton*`, e grava a marca `.migrado-do-concord`.
- **Medido:** o Electron cria a pasta `userData` (vazia) antes do código de `main.js` rodar. Por isso a checagem usa a marca e a presença de dados próprios (`Local Storage`, `users.json`, `messages.json`), não "a pasta existe".
- `appId` continua `com.seunome.concord` de propósito: trocar faria o Windows tratar o Vox como outro programa em vez de atualizar o instalado.

### Regras

- Nunca apagar `users.json`, `messages.json`, `servers.json` ou `friends.json` sem autorização explícita.
- Ao testar cadastro, remover a conta de teste depois e restaurar o estado.
- Não usar PowerShell 5.1 `Set-Content -Encoding UTF8` para editar JSON: ele adiciona BOM. O leitor remove BOM, mas o ideal é gravar sem BOM com Node (`fs.writeFileSync`) ou com a ferramenta de edição.
- O instalador não deve incluir dados de usuário (`sessao.json` fica só na `userData`; `users.json`, `messages.json`, `servers.json`, `friends.json`, `sessions.json`, `music-history.json`, `soundboard.json`, `uploads/`, `avatars/`, `soundboard/`), `tools/`, `AGENTS.md`, `deploy/`, `dados/` nem `.claude/` (worktrees de outras sessões).

## 6. Invariantes do produto

Manter estas decisões, salvo pedido explícito do usuário:

- A primeira tela é o login/cadastro, salvo com login mantido: aí o app entra sozinho no último servidor, sem entrar em voz. "Sair da conta" apaga o login mantido.
- O layout do chat não pode crescer com o histórico; use grids/flex com altura fixa e scroll interno.
- Câmera começa **desligada**; o usuário liga manualmente.
- Microfone começa ligado ao entrar num canal de voz.
- Status Online/Ausente/Ocupado/Invisível; Ausente automático após 5 minutos (só a partir de Online) e manual pelo menu.
- Sempre exatamente 1 canal de texto ativo (ou conversa direta); no máximo 1 canal de voz.
- Login abre o último servidor usado, sem entrar em voz (a pessoa escolhe o canal de voz); sem servidores, abre o Início. Sem tela de “Entrar em um canal”.
- Contas novas entram na Casa dos Amigos (`autoJoin`) sem convite; os demais servidores exigem código. Escrever e ligar para alguém exige amizade.
- Cam e Tela só com voz conectada.
- Configurações de entrada/saída de áudio e monitoramento do próprio microfone.
- Compartilhamento de tela com seletor de janela/tela.
- Sem participantes fantasma.
- Mensagens apagadas após 7 dias (no canal `dano-arena-lol`, 30 min) e limite de 200 por canal.
- Música: sem download; o player oficial do YouTube toca em cada pessoa; fila de até 50 músicas por sala de voz; sair da voz para a música de quem saiu. O painel tem as abas Fila e Sugestões; as sugestões vêm só do histórico do próprio servidor (sem API nem raspagem do YouTube).
- Ícones SVG (Lucide) em vez de emojis, para ficar igual em qualquer sistema.
- A interface também roda no navegador e no celular (servida pelo host); mudança no renderer não pode depender do Electron sem passar por `web-shim.js`.
- A janela usa os botões nativos do sistema (sem minimizar/maximizar/fechar próprios).
- O X da janela manda o Vox para a bandeja (ícone ao lado do relógio), salvo se a pessoa desligar em Configurações → Conta; sair de vez é pelo menu do ícone.
- Efeitos de tema nunca ficam por cima dos vídeos nem do player do YouTube (os termos do YouTube proíbem cobrir o player).
- Temas inspirados em obras (Anime) sem imagens, logos nem nomes oficiais: o repositório é público.
- Não usar serviços pagos.

## 7. Armadilhas conhecidas

### Node fora do PATH

`electron-builder` chama `node` internamente. Sem ajustar o PATH, o build falha com `'"node"' não é reconhecido`.

### electron-builder e symlinks

No Windows sem privilégio de symlink, a extração do `winCodeSign` falha. Por isso `package.json` usa:

```json
"win": {
  "target": "nsis",
  "signAndEditExecutable": false
}
```

Não remova isso sem testar. Consequências atuais:

- instalador **sem assinatura digital**;
- o electron-builder não grava ícone nem versão no `Vox.exe`: quem faz isso é `scripts/after-pack.js` (hook `afterPack`, com o pacote `rcedit`). **Medido:** `Vox.exe` e `Vox-Setup-*.exe` saem com o ícone do Vox e versão no arquivo;
- SmartScreen pode avisar.

### Servidor da nuvem

- Desde a 1.7.0 o app não tem servidor embutido: a porta 3000 só é usada por `npm run server` (teste local) e, na nuvem, atrás do Caddy.
- Mudou algo em `src/server/`, `src/shared/` ou `src/renderer/`? A nuvem também entrega a interface web: depois do merge, atualize `/opt/vox` (`deploy/oracle/LEIAME.md` → *Atualizar o servidor*).
- O servidor da nuvem tem backup diário e uma carga leve de CPU contra a recuperação por ociosidade da Oracle (ver `deploy/oracle/LEIAME.md`).

### Link fixo e link do site

- O link fixo é um Gist (`vox-endereco.json`) com o endereço do servidor: o renderer cria o socket com `autoConnect: false`, lê o Gist pela API (`api.github.com/gists/<id>`, reserva no link raw com `?t=`) e conecta; a cada `connect_error` relê o Gist (no máximo a cada 20 s) e troca `socket.io.uri`. Para mudar o servidor de lugar, edite o Gist à mão: todos acham o novo sozinhos.
- Até a 1.6.x o app do host gravava no Gist o endereço do túnel da Cloudflare (`tunnel.js`, `address-publisher.js`, aba Configurações → Servidor). Saiu na 1.7.0: um app antigo com o link fixo ligado sobrescreveria o Gist com o túnel (desligado em `link-fixo.json` no PC do usuário).
- Link do site (navegador): página fixa no GitHub Pages (`pages/`) que lê o Gist e leva ao endereço https. O site servido guarda o `?fixo=` (`vox-site-ref`) e, sem servidor por 20 s (`armSiteReturn`), volta para a página fixa com `?de=<origem>`. O menu **Convidar** mostra o link do site (`inviteSiteLink`) e copia "link + código".
- Login: o campo Servidor fica em *Trocar de servidor* (`#server-advanced`); vazio + Aplicar volta ao padrão. Na primeira abertura da 1.7.0, `127.0.0.1`/`localhost` salvo vira o padrão (o servidor local não existe mais).

### Áudio

- Para testar o microfone, use “Ouvir meu microfone (teste)” com fones.
- Ao mexer no áudio local, cuidado para não criar loop/feedback.

### Temas e cores

- Todo o CSS de `index.html` usa só variáveis do tema (`var(--bg)`, `var(--accent)`…); tons derivados usam `color-mix()`. `test/css-tokens.test.js` falha se aparecer cor fixa (só `#fff`, `#000` e `rgba(0,0,0,…)` são aceitos).
- Contraste mínimo 4.5:1 testado em `test/themes.test.js`. `accent` é fundo (texto `on-accent`); para texto destacado use `--link`. Fundo de botão de perigo e selo AO VIVO: `--danger-bg`.
- Cores das bolinhas de avatar (`AVATAR_COLORS`) não mudam por tema.
- Efeitos dos temas Anime ficam em `:root[data-theme="…"]` no fim do CSS. Camadas de fundo da chamada usam `#call-area::before/::after` com `z-index: 0`; `#video-grid` e `#call-empty` ficam em `z-index: 1`. Padrões em SVG entram como máscara (`-webkit-mask`, cor vinda de `background: var(--…)`), assim o teste de cores fixas continua valendo.
- Azulejo e Rádio são os temas que mudam a disposição: `#main` e `#topbar` viram `display: contents` e os filhos se encaixam na grade de `#app`. Estar na voz é detectado por `#app:has(#voice-connection:not(.hidden))`; abaixo de 1180 px o chat fica embaixo da chamada. Cores próprias são permitidas em `azulejo.css` e `radio.css` (o teste de cores fixas vale para `index.html`), mas toda regra precisa estar em `:root[data-theme="…"]` do próprio tema (`test/azulejo.test.js`, `test/radio.test.js`).
- O mural é um `<canvas>` atrás da grade (`z-index: 0`) que só redesenha as peças em movimento; em silêncio não faz nenhum quadro (**medido**). Ele lê os níveis de `voice-levels.js` a cada 90 ms. Quem não tem foto ganha um azulejo gerado do nome (`--az-peca`).
- Rádio: o visor (`#rd-dial`, filho de `#app`) lista "Desligado" + os canais de voz do servidor aberto (fora dele, só a sala atual) e chama `joinVoice`/`leaveVoice`. Arrastar o ponteiro só troca de sala ao soltar; a roda do mouse não troca (abriria o microfone sem querer). O risco da estação fica a 20 px da borda dela (`STATION_X`), com o nome ao lado para o ponteiro não cobri-lo. Fora da voz não há área de chamada. Com "Reduzir animações" os alto-falantes não vibram.
- Celular (até 760 px): as regras de Azulejo e Rádio têm `:root[data-theme]` na frente e ganham das do `mobile.css`, então cada tema tem no fim um `@media (max-width: 760px)` que desfaz a grade própria (volta `#main`/`#topbar` a flex, uma coluna, servidores/canais/membros nas gavetas do `mobile.css`, membros em lista também na voz) e mantém as cores. No Rádio o visor fica numa faixa no alto (`#rd-dial` na linha 1 de `#app`), a barra de teclas continua fora da voz (tem o botão de Membros) e a frente do rádio do login some. As teclas têm `min-width: 36px` no celular: com 46/52 px cortavam Sair e Membros. **Medido** no site em 375×812: login, chat, gavetas e voz nos dois temas; a tela larga não mudou.
- O bloco da música (`.music-tile`) continua na grade com `hidden` depois que ela acaba: em seletores de tema use `.music-tile:not(.hidden)`.
- Entrar ou sair do Azulejo cobre a janela com azulejos por ~1 s; com vídeo, música ou tela cheia na tela a troca é direta (nada cobre o player). "Reduzir animações" tira a troca animada e o giro das peças.
- Toda animação nova de tema precisa entrar na regra de "Reduzir animações" (`[data-reduce-motion="1"]` e `prefers-reduced-motion`).
- O kanji 忍 do tema Ninja usa fonte Mincho do sistema (Hiragino no macOS, Yu Mincho no Windows — não verificado no Windows).

### Versão incompatível

- Cliente e servidor com `PROTOCOL_VERSION` diferentes não entram: o login é recusado com a mensagem para atualizar. Quem usa o instalador antigo precisa instalar o novo.
- Ao mudar eventos (ver “Versão do protocolo” na seção 4), suba a versão nos dois lados e lembre de gerar o instalador novo.

### Música do YouTube e `Referer`

- O app carrega a página por `file://` (`loadFile`). Nesse caso o player do YouTube fica pronto e falha com **erro 153** (configuração do player); não toca. Medido no macOS.
- Solução atual: `main.js` injeta `Referer: https://github.com/viniciusog1/vox` via `session.defaultSession.webRequest.onBeforeSendHeaders`, só em `https://www.youtube.com/*`, `https://*.youtube.com/*` e `https://*.googlevideo.com/*`. Não remova nem restrinja esse filtro sem testar a música de novo.
- **Pendência:** não verificado no Windows (inferência: mesmo Chromium). Primeiro item a testar lá. Plano B, se falhar: servir a página por `http://127.0.0.1` local em vez de `file://`.
- Vídeo sem incorporação (erros 101/150) ou indisponível (100) não toca: o cliente envia `music-error` e o servidor pula com um aviso.
- Não baixamos nem reenviamos áudio/vídeo do YouTube; o player oficial roda em cada máquina.

### Bundle do Socket.io

`src/renderer/vendor/socket.io.min.js` é copiado de `node_modules/socket.io/client-dist/socket.io.min.js` pelo `postinstall`. Não editar manualmente; rode `npm install` se precisar regenerar.

## 8. Checklist de teste

Antes de considerar uma alteração concluída:

1. `node --check src/main/main.js` e `node --check src/renderer/renderer.js`.
2. Abrir em desenvolvimento e conferir:
   - título da janela **Vox**;
   - tela de login;
   - conecta no servidor da nuvem pelo link fixo (sem mexer no campo Servidor);
   - console sem exceções.
3. Testar câmera:
   - entra sem track de vídeo;
   - botão “Cam Off”;
   - ligar mostra vídeo local;
   - desligar remove o vídeo.
4. Testar login/cadastro e chat em um canal.
5. Testar entrada/saída de canal de voz e botão de sair; trocar de canal de texto não deve derrubar a voz.
   - Música: colar um link do YouTube, pausar, pular, remover e conferir que o player toca (sem erro 153) e que sair da voz para a música de quem saiu.
6. Testar compartilhamento de tela: abrir seletor, escolher, parar.
7. Testar layout com muitas mensagens: a janela não deve crescer.
8. Gerar instalador e, se possível, testar `dist\win-unpacked\Vox.exe`.
9. Se testar conta temporária, removê-la e restaurar `users.json`/`messages.json`.
10. Deixar o app em estado limpo: sem instâncias duplicadas, sem contas de teste.

## 9. Estado atual conhecido

- Versão em `package.json`: `1.7.1` (Electron 45.2.1, electron-updater 6). A 1.7.1 traz os canais privados no app (cadeado, Criar privado, Quem pode ver). A 1.7.0 tirou o servidor embutido, o túnel, o publicador do link fixo e a aba Servidor, e o padrão do campo Servidor passa a ser o link fixo da nuvem. A 1.6.0 acrescentou a versão web/celular servida pelo host (ver “Versão web e celular”). A 1.5.3 acrescentou a versão na tela; a 1.5.4, o login sem entrar sozinho na voz e a barra de progresso da atualização; a 1.5.5, os efeitos de voz, os temas especiais (Azulejo e Rádio), o avatar no lugar do tile preto e a correção dos dois instaladores ao mesmo tempo; a 1.5.6, a voz num elemento próprio (ver “WebRTC”); a 1.5.7, o cartão de perfil, os volumes separados de voz e transmissão até 200%, o login mantido e o último servidor salvo também pelo botão Entrar; a 1.5.8, o aviso de volume zerado, a retransmissão (TURN) e o teste temporário dos prints do LoL Arena (**medido** no PC do usuário com o jogo de verdade, na Ferramenta de Treino: a morte gerou o print no canal). As releases `v1.5.5` e `v1.5.6` foram publicadas primeiro só com o `.exe`: enquanto a mais recente não tem `latest.yml`, o atualizador de todos recebe 404. A `1.5.1` foi gerada fora do Git e publicada só com o `.exe` (sem `latest.yml` nem `.blockmap`), então o atualizador não a encontra; quem tem a 1.5.0 ou a 1.5.1 passa a receber a 1.5.2 se a release dela tiver os três arquivos. `PROTOCOL_VERSION` `6` (a 5 era a 1.4.0). Servidores, amigos, mensagens e chamadas diretas já implementados e testados; quem usa o 1.4.0 precisa atualizar para entrar.
- Atualização automática (`setupAutoUpdate` em `main.js`, só no app instalado): procura na release mais recente do GitHub ao abrir e a cada 4 h, baixa sozinha e mostra `#update-banner` (na tela principal) e `#auth-update` (no login) com barra de progresso, porcentagem, MB baixados e velocidade (`download-progress`); estados `downloading`, `ready`, `installing` (depois de "Reiniciar e atualizar", 400 ms antes de `quitAndInstall`) e `error` (só se o download cair no meio). Instala **só** pelo botão "Reiniciar e atualizar", em modo silencioso, e reabre o Vox (`quitAndInstall(true, true)`); `autoInstallOnAppQuit` fica desligado. **Medido:** sem `latest.yml` na release (caso da v1.2.0 publicada hoje) só registra erro 404 no log, sem afetar o app. Versões até 1.3.0 não têm o atualizador: instalar a 1.4.0 à mão uma vez. **Medido** na 1.5.1 → 1.5.2: a atualização instalou, mas o instalador mostrou "Falha ao desinstalar os arquivos do aplicativo antigo… : 2" (causa não confirmada; provável segunda execução do instalador com o Vox novo já aberto). Causa encontrada na 1.5.3 → 1.5.4: com `autoInstallOnAppQuit`, sair do Vox instalava escondido (~30 s); a pessoa abria o Vox de novo, a versão antiga achava a atualização baixada e disparava um segundo instalador, que falhava ao remover a pasta em uso. Correção (1.5.5): instalar só pelo botão e, ao abrir com um `Vox-Setup*.exe` rodando (`updateInstallerRunning`, via `tasklist`), mostrar "O Vox está sendo atualizado" e sair; com `--updated` (o instalador reabrindo o app) passa direto.
- Versão na tela: `app-version` (IPC síncrono, registrado no topo de `main.js` antes da janela) → `electronAPI.appVersion` → `#app-version-corner` (canto inferior direito, no login e na tela principal) e cabeçalho das Configurações. Em `npm start` aparece "(desenvolvimento)".
- O pacote `electron` 45 não tem script de instalação: o `electron.exe` é baixado na primeira vez que `npm start` roda (ou com `node node_modules/electron/install.js`). Exige Node ≥ 22.12.
- Instaladores gerados neste PC: `dist\Vox-Setup-1.5.0.exe`, `1.5.1.exe`, `1.5.2.exe`, `1.5.3.exe`, `1.5.4.exe`, `1.5.5.exe`, `1.5.6.exe`, `1.5.7.exe` e `1.5.8.exe`. A 1.5.2 traz, desde a 1.5.1: recuperação da chamada, abas Fila/Sugestões da música, bandeja, início com o Windows, link fixo, soundboard 8-bit e efeitos sonoros novos.
- Instalador NSIS sem assinatura, com o ícone próprio do Vox.
- Neste PC o Vox ainda não está instalado; o app antigo segue instalado como Concord (`%LOCALAPPDATA%\Programs\Concord`), com dados em `%APPDATA%\Concord` (conta `vinicius` e histórico de `geral`, que na versão nova vira o canal `geral` do servidor `casa`).
- LoL Arena (teste temporário, Configurações → Jogos): com a opção ligada, quando o jogador morre (evento `ChampionKill` da API da Riot) o processo principal captura a janela "League of Legends (TM) Client" com `desktopCapturer` (sem ela, nada é mandado; só o Testar recorte, que não manda, usa a tela principal), recorta e manda `arena-shot` para a janela, que reduz a imagem (`prepareImage`) e envia. Atalho global **Ctrl+Alt+P** para mandar na hora. Print preto (tela cheia exclusiva) vira aviso para usar o modo Sem bordas. **Medido** com a API e a janela do jogo simuladas (servidor HTTPS local na porta 2999 e uma janela com o mesmo título mostrando o painel real): partida encontrada, morte de outro ignorada, a própria morte mandou o print com "Morreu aos 12:34", o recorte padrão pegou o painel inteiro, o atalho mandou outro, desligado parou de consultar; com a validade reduzida para 1 min a mensagem e a imagem sumiram em ~1,5 min. **Não verificado:** com o LoL de verdade (se a API dá `ChampionKill` no modo Arena e o tamanho do painel em outras resoluções).
- Pendências: compartilhamento 1080p60 (captura limitada a ~32 fps com o Vox em segundo plano); criar a chave TURN na Cloudflare e testar a retransmissão entre redes diferentes; testar a atualização automática com uma release real (com os três arquivos); conferir no app instalado as notificações do Windows, o início com o Windows e a bandeja.
- O app instalado e o de desenvolvimento podem estar em estados diferentes; sempre confirme qual está rodando.
- O Cloudflare Tunnel pode estar ativo. A URL é temporária e não deve ser documentada como fixa.
