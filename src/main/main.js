const { app, BrowserWindow, ipcMain, session, desktopCapturer, Tray, Menu, safeStorage, shell, dialog, globalShortcut, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { createVoxServer } = require('../server/vox-server');
const { createTunnel } = require('./tunnel');
const { createAddressPublisher } = require('./address-publisher');
const { createSavedLogin } = require('./saved-login');
const { createRelay } = require('./relay');
// LoL Arena (teste temporário): canal de prints com mensagens de 30 min
const arena = require('../shared/lol-arena');
const { createArenaWatcher } = require('./lol-arena-watcher');
const { TOKEN_PAGE } = require('../shared/fixed-address');

// ---------- Dados do antigo Concord ----------
// O app se chamava Concord. Na primeira execução como Vox, copia a pasta de dados
// antiga (contas e mensagens do app instalado; localStorage com tema e preferências).
const LEGACY_SKIP = new Set(['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'Crashpad']);
function migrateLegacyUserData() {
  // O Electron já cria a pasta (vazia) antes deste código rodar; por isso a marca
  // e a checagem de dados próprios do Vox em vez de "a pasta existe".
  const current = app.getPath('userData');
  const marker = path.join(current, '.migrado-do-concord');
  if (fs.existsSync(marker)) return;
  const hasOwnData = ['Local Storage', 'users.json', 'messages.json'].some((n) => fs.existsSync(path.join(current, n)));
  const legacy = ['Concord', 'concord'].map((n) => path.join(app.getPath('appData'), n))
    .find((p) => fs.existsSync(p) && path.resolve(p) !== path.resolve(current));
  try {
    if (!hasOwnData && legacy) {
      fs.cpSync(legacy, current, {
        recursive: true, force: false,
        filter: (src) => !LEGACY_SKIP.has(path.basename(src)) && !path.basename(src).startsWith('Singleton')
      });
    }
    fs.mkdirSync(current, { recursive: true });
    fs.writeFileSync(marker, new Date().toISOString());
  } catch (e) {
    console.error('Falha ao copiar dados do Concord:', e.message);
  }
}
migrateLegacyUserData();

// ---------- Banco simples (arquivos JSON) ----------
// Em desenvolvimento os dados ficam na pasta do projeto.
// No app instalado, ficam na pasta de dados do usuário (o app.asar é somente leitura).
// Raiz do projeto (src/main/../..): em desenvolvimento os dados ficam nela, como antes.
const ROOT_DIR = path.join(__dirname, '..', '..');
const DATA_DIR = app.isPackaged ? app.getPath('userData') : ROOT_DIR;
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- Retransmissão (TURN) ----------
// Configurada só no PC do host; a lista (com credenciais temporárias) vai para quem entrou.
const relay = createRelay({
  file: path.join(app.getPath('userData'), 'retransmissao.json'),
  fetchImpl: (...args) => fetch(...args),
  encrypt: (text) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Não foi possível guardar a senha com segurança neste PC.');
    return safeStorage.encryptString(text).toString('base64');
  },
  decrypt: (b64) => safeStorage.decryptString(Buffer.from(b64, 'base64'))
});

let vox = null; // servidor (src/server/vox-server.js), criado quando o app fica pronto
let mainWindow = null;
let pendingDisplayCallback = null;

// ---------- Janela ----------
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0d0f13',
    icon: path.join(ROOT_DIR, 'assets', 'icon.png'),
    show: !startHidden, // aberto pela inicialização do Windows: fica só na bandeja
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    autoHideMenuBar: true
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // O X da janela manda o Vox para a bandeja (a opção pode ser desligada nas configurações).
  mainWindow.on('close', (e) => {
    if (quitting || !closeToTray || !tray) return;
    e.preventDefault();
    mainWindow.hide();
    if (!trayHintShown && process.platform === 'win32') {
      trayHintShown = true;
      tray.displayBalloon({
        iconType: 'info',
        title: 'O Vox continua aberto',
        content: 'Ele fica aqui, perto do relógio. Para sair, clique com o botão direito no ícone → Sair do Vox.'
      });
    }
  });
}

function sendToWindow(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

// Procura versão nova nas releases do GitHub (só no app instalado). Baixa sozinho
// e avisa a interface; instala ao clicar em "Reiniciar" ou ao fechar o Vox.
let updateStatus = { state: 'idle' };
// Versão mostrada no login e nas Configurações. Síncrona (o preload expõe como valor),
// por isso fica registrada antes de qualquer janela abrir.
ipcMain.on('app-version', (event) => {
  event.returnValue = { version: app.getVersion(), packaged: app.isPackaged };
});

// Login mantido ao fechar o app. Em desenvolvimento o arquivo é outro: a pasta é a mesma do
// app instalado, mas as contas não.
const savedLogin = createSavedLogin({
  file: path.join(app.getPath('userData'), app.isPackaged ? 'sessao.json' : 'sessao-dev.json'),
  encrypt: (text) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Sem cifra neste PC.');
    return safeStorage.encryptString(text).toString('base64');
  },
  decrypt: (b64) => safeStorage.decryptString(Buffer.from(b64, 'base64'))
});
ipcMain.handle('saved-login-get', (event, server) => savedLogin.get(server));
ipcMain.handle('saved-login-set', (event, server, login) => {
  // Grava já o localStorage (endereço do servidor): o Windows pode desligar sem fechar o app
  session.defaultSession.flushStorageData();
  return savedLogin.set(server, login);
});
ipcMain.handle('saved-login-clear', (event, server) => savedLogin.clear(server));

function setupAutoUpdate() {
  ipcMain.handle('update-status', () => updateStatus);
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  const set = (s) => { updateStatus = s; sendToWindow('update-status', s); };
  autoUpdater.autoDownload = true;
  // Instala só pelo botão "Reiniciar e atualizar". Instalar ao fechar rodava escondido
  // (~30 s); se a pessoa abrisse o Vox nesse meio tempo, a versão antiga disparava um
  // segundo instalador e aparecia "Falha ao desinstalar os arquivos do aplicativo antigo: 2".
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('update-available', (info) => set({ state: 'downloading', version: info.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => set({
    ...updateStatus,
    state: 'downloading',
    percent: Math.min(100, Math.max(0, Math.round(p.percent * 10) / 10)),
    transferred: p.transferred,
    total: p.total,
    bytesPerSecond: p.bytesPerSecond
  }));
  autoUpdater.on('update-downloaded', (info) => set({ state: 'ready', version: info.version }));
  autoUpdater.on('error', (e) => {
    console.error('[UPDATE]', e.message);
    // Só avisa se caiu no meio do download; falha ao procurar (sem internet) fica no log.
    if (updateStatus && updateStatus.state === 'downloading') set({ state: 'error', version: updateStatus.version });
  });
  ipcMain.on('update-install', () => {
    set({ ...updateStatus, state: 'installing' });
    quitting = true;
    // Um instante para a faixa mostrar "Instalando…" antes de a janela fechar.
    // Silencioso (sem as telas do instalador) e abre o Vox de novo no fim.
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 400);
  });
  const check = () => autoUpdater.checkForUpdates().catch((e) => console.error('[UPDATE]', e.message));
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
}

// Sem isso o Windows não mostra as notificações (o id é o mesmo do instalador).
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'com.seunome.concord' : process.execPath);

// ---------- Bandeja (ícone ao lado do relógio) ----------
// Fechar a janela só esconde: o Vox (e o servidor, no PC de quem hospeda) continua
// rodando na bandeja. Sair de verdade é pelo menu do ícone.
let tray = null;
let quitting = false;
let closeToTray = true;     // opção em Configurações → Conta (vem do renderer)
let trayHintShown = false;  // aviso "continua aberto" uma vez por execução
let trayState = { muted: false, inVoice: false, unread: 0 };

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateTray() {
  if (!tray) return;
  const { muted, inVoice, unread } = trayState;
  tray.setToolTip(unread ? `Vox — ${unread} mensagem(ns) não lida(s)` : 'Vox');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o Vox', click: showWindow },
    { label: muted ? 'Ativar microfone' : 'Mutar microfone', enabled: inVoice, click: () => sendToWindow('tray-toggle-mic') },
    { type: 'separator' },
    { label: 'Sair do Vox', click: () => { quitting = true; app.quit(); } }
  ]));
}

function createTray() {
  tray = new Tray(path.join(ROOT_DIR, 'assets', process.platform === 'win32' ? 'tray.ico' : 'icon.png'));
  tray.on('click', showWindow);
  updateTray();
}

app.on('before-quit', () => { quitting = true; });

// ---------- Iniciar com o Windows ----------
// Entra pelo registro de inicialização do usuário com --hidden: abre direto na bandeja.
// Só no app instalado (em desenvolvimento registraria o electron.exe solto).
const AUTOSTART_ARGS = ['--hidden'];
const startHidden = process.argv.includes('--hidden');
const autostartSupported = () => app.isPackaged && ['win32', 'darwin'].includes(process.platform);

function autostartState() {
  const supported = autostartSupported();
  return { supported, enabled: supported && app.getLoginItemSettings({ args: AUTOSTART_ARGS }).openAtLogin };
}

function setAutostart(on) {
  if (!autostartSupported()) return autostartState();
  app.setLoginItemSettings({ openAtLogin: !!on, args: AUTOSTART_ARGS });
  return autostartState();
}

// Ligado por padrão: na primeira execução do app instalado liga uma vez; depois vale a escolha da pessoa.
function autostartFirstRun() {
  if (!autostartSupported()) return;
  const marker = path.join(app.getPath('userData'), '.inicio-automatico-configurado');
  if (fs.existsSync(marker)) return;
  setAutostart(true);
  try { fs.writeFileSync(marker, new Date().toISOString()); } catch (e) {}
}

// Um Vox por perfil: abrir de novo com ele na bandeja só mostra a janela (e não briga pela porta 3000).
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', showWindow);

// Instalador do Vox rodando agora (atualização em andamento)? Só no Windows instalado.
function updateInstallerRunning() {
  if (!app.isPackaged || process.platform !== 'win32') return false;
  try {
    const out = require('child_process').execFileSync('tasklist', ['/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq Vox-Setup*'], {
      encoding: 'utf8', windowsHide: true, timeout: 3000
    });
    return /"Vox-Setup[^"]*\.exe"/i.test(out);
  } catch (e) {
    return false;
  }
}

// ---------- App ----------
app.whenReady().then(() => {
  // Aberto no meio de uma atualização: a versão antiga não pode disparar outro instalador.
  // O próprio instalador reabre o Vox no fim (com --updated, que passa direto daqui).
  if (!process.argv.includes('--updated') && updateInstallerRunning()) {
    dialog.showMessageBoxSync({
      type: 'info',
      title: 'Vox',
      message: 'O Vox está sendo atualizado.',
      detail: 'Ele abre sozinho quando a instalação terminar, em cerca de 30 segundos.'
    });
    app.exit(0);
    return;
  }

  // O player do YouTube recusa (erro 153) páginas file:// sem Referer; injeta o do projeto.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube.com/*', 'https://*.youtube.com/*', 'https://*.googlevideo.com/*'] },
    (details, callback) => {
      details.requestHeaders['Referer'] = 'https://github.com/viniciusog1/vox';
      callback({ requestHeaders: details.requestHeaders });
    }
  );

  createWindow();

  // Permissões de câmera, microfone e captura de tela
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ['media', 'display-capture', 'notifications', 'clipboard-read', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    return ['media', 'display-capture'].includes(permission);
  });

  // Seletor nativo de tela (necessário para getDisplayMedia funcionar no Electron)
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 180 }
      });

      const list = sources.map((s) => ({
        id: s.id,
        name: s.name,
        thumbnail: s.thumbnail.toDataURL()
      }));

      mainWindow.webContents.send('display-sources', list);

      pendingDisplayCallback = async (sourceId, opts = {}) => {
        if (!sourceId) return callback({});
        const fresh = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        const chosen = fresh.find((s) => s.id === sourceId);
        if (!chosen) return callback({});
        // 'loopback' só existe no Windows e captura todo o som do PC (inclusive a chamada).
        const withAudio = opts.audio && request.audioRequested && process.platform === 'win32';
        return callback(withAudio ? { video: chosen, audio: 'loopback' } : { video: chosen });
      };
    } catch (e) {
      console.error('[DISPLAY] Erro ao listar fontes:', e);
      callback({});
    }
  });

  ipcMain.on('display-source-selected', async (event, sourceId, opts) => {
    const cb = pendingDisplayCallback;
    pendingDisplayCallback = null;
    if (cb) await cb(sourceId, opts);
  });

  ipcMain.on('display-source-cancelled', () => {
    const cb = pendingDisplayCallback;
    pendingDisplayCallback = null;
    if (cb) cb(null);
  });

  // ---------- Servidor (o mesmo da nuvem: src/server/vox-server.js) ----------
  vox = createVoxServer({ dataDir: DATA_DIR, rootDir: ROOT_DIR, relay });
  const server = vox.server;
  // Se outra instância já estiver usando a porta, o app ainda pode se conectar a ela.
  vox.listen(3000, '0.0.0.0').catch((err) => console.error('[SERVER] Falha ao iniciar:', err.message));

  // ---------- Link fixo (endereço do túnel num Gist do host) ----------
  const address = createAddressPublisher({
    file: path.join(app.getPath('userData'), 'link-fixo.json'),
    fetchImpl: (...args) => fetch(...args),
    encrypt: (text) => {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Não foi possível guardar o token com segurança neste PC.');
      return safeStorage.encryptString(text).toString('base64');
    },
    decrypt: (b64) => safeStorage.decryptString(Buffer.from(b64, 'base64')),
    onStatus: (s) => sendToWindow('address-status', s)
  });

  // ---------- Túnel (abrir para amigos) ----------
  const tunnel = createTunnel({
    binDirs: [path.join(ROOT_DIR, 'tools'), path.join(app.getPath('userData'), 'tools')],
    downloadDir: path.join(app.getPath('userData'), 'tools'),
    onStatus: (s) => {
      sendToWindow('tunnel-status', s);
      if (s.state === 'on' && s.url) address.publish(s.url);
    }
  });
  ipcMain.handle('tunnel-start', () => tunnel.start());
  ipcMain.handle('tunnel-stop', () => { tunnel.stop(); return tunnel.status(); });
  ipcMain.handle('tunnel-status', () => tunnel.status());
  app.on('before-quit', () => { tunnel.stop(); address.stop(); });

  ipcMain.handle('address-status', () => address.status());
  ipcMain.handle('address-connect', async (event, token) => {
    try {
      const current = tunnel.status();
      return { ok: true, status: await address.connect(token, current.state === 'on' ? current.url : null) };
    } catch (e) {
      return { ok: false, message: e.message, status: address.status() };
    }
  });
  ipcMain.handle('address-disconnect', () => address.disconnect());
  ipcMain.handle('relay-status', () => relay.status());
  ipcMain.handle('relay-configure', async (event, cfg) => {
    try {
      const status = await relay.configure(cfg || {});
      vox.sendIceServers();
      return { ok: true, status };
    } catch (e) {
      return { ok: false, message: e.message, status: relay.status() };
    }
  });
  ipcMain.handle('address-auto-tunnel', (event, on) => address.setAutoTunnel(on));
  ipcMain.on('address-token-page', () => shell.openExternal(TOKEN_PAGE));
  // Com o link fixo, o túnel abre sozinho junto com o Vox (inclusive ao iniciar com o Windows).
  if (address.autoTunnel()) {
    server.once('listening', () => tunnel.start());
    if (server.listening) tunnel.start();
  }

  // ---------- LoL Arena (teste temporário) ----------
  // API local e oficial da Riot (só existe com uma partida aberta; certificado próprio do jogo).
  const riotJson = (p) => new Promise((resolve, reject) => {
    const req = require('https').get({ host: '127.0.0.1', port: 2999, path: p, rejectUnauthorized: false, timeout: 900 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
  // Print da janela do LoL, já recortado. Só o Testar recorte (que não manda nada) usa a tela
  // principal quando o jogo não está aberto: um print mandado nunca mostra a área de trabalho.
  async function arenaCapture(crop, { allowScreen = false } = {}) {
    const display = screen.getPrimaryDisplay();
    const size = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: size });
    const game = sources.find((s) => /^League of Legends \(TM\) Client/i.test(s.name));
    if (!game && !allowScreen) throw new Error('O LoL não está aberto: nada foi mandado.');
    const source = game ||
      sources.find((s) => s.id.startsWith('screen:') && String(s.display_id) === String(display.id)) ||
      sources.find((s) => s.id.startsWith('screen:'));
    if (!source || source.thumbnail.isEmpty()) throw new Error('Não foi possível capturar a tela.');
    const full = source.thumbnail.getSize();
    const image = source.thumbnail.crop(arena.cropRect(full, crop));
    // Jogo em tela cheia exclusiva sai preto na captura
    const bmp = image.toBitmap();
    let lit = 0;
    for (let i = 0; i < bmp.length; i += 4 * 97) if (bmp[i] + bmp[i + 1] + bmp[i + 2] > 60) lit++;
    if (lit < 3) throw new Error('O print saiu preto. No LoL, use o modo de janela "Sem bordas".');
    const { width, height } = image.getSize();
    return { data: image.toPNG(), width, height, fromGame: source.id.startsWith('window:') };
  }
  const arenaWatcher = createArenaWatcher({
    file: path.join(app.getPath('userData'), 'lol-arena.json'),
    fetchJson: riotJson,
    capture: arenaCapture,
    onShot: (shot) => sendToWindow('arena-shot', shot),
    onStatus: (s) => sendToWindow('arena-status', s)
  });
  const ARENA_HOTKEY = 'CommandOrControl+Alt+P';
  function arenaHotkey(on) {
    if (on && !globalShortcut.isRegistered(ARENA_HOTKEY)) globalShortcut.register(ARENA_HOTKEY, () => arenaWatcher.shoot('atalho'));
    if (!on && globalShortcut.isRegistered(ARENA_HOTKEY)) globalShortcut.unregister(ARENA_HOTKEY);
  }
  if (arenaWatcher.status().enabled) { arenaWatcher.start(); arenaHotkey(true); }
  ipcMain.handle('arena-status', () => arenaWatcher.status());
  ipcMain.handle('arena-enable', (event, on) => {
    const s = arenaWatcher.setEnabled(on);
    if (on) arenaWatcher.start();
    arenaHotkey(!!on);
    return s;
  });
  ipcMain.handle('arena-crop', (event, crop) => arenaWatcher.setCrop(crop));
  // Testar recorte: mostra o print nas configurações sem mandar para o canal
  ipcMain.handle('arena-preview', async () => {
    try {
      const shot = await arenaCapture(arenaWatcher.status().crop, { allowScreen: true });
      return { ok: true, url: 'data:image/png;base64,' + shot.data.toString('base64'), fromGame: shot.fromGame };
    } catch (e) {
      return { ok: false, message: e.message };
    }
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());

  // ---------- Bandeja ----------
  createTray();
  autostartFirstRun();
  ipcMain.handle('autostart-get', () => autostartState());
  ipcMain.handle('autostart-set', (event, on) => setAutostart(on));
  ipcMain.on('set-close-to-tray', (event, on) => { closeToTray = !!on; });
  ipcMain.on('tray-state', (event, s) => {
    trayState = {
      muted: !!(s && s.muted),
      inVoice: !!(s && s.inVoice),
      unread: Math.max(0, Math.min(9999, Number(s && s.unread) || 0))
    };
    updateTray();
  });

  // ---------- Notificações ----------
  ipcMain.on('focus-window', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
  ipcMain.on('flash-frame', (event, on) => {
    if (mainWindow && !mainWindow.isFocused()) mainWindow.flashFrame(!!on);
  });
  mainWindow.on('focus', () => mainWindow.flashFrame(false));

  // ---------- Atualização automática ----------
  setupAutoUpdate();

  // ---------- Controles de janela ----------
  ipcMain.on('window-minimize', () => mainWindow.minimize());
  ipcMain.on('window-maximize', () => {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window-close', () => mainWindow.close());

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
