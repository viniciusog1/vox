// Servidor do Vox sem o app do Windows (nuvem, VPS, Raspberry Pi): `npm run server`.
// Configuração por variáveis de ambiente:
//   VOX_DATA_DIR  pasta dos dados (users.json, messages.json, uploads/…). Padrão: ./dados
//   PORT, HOST    porta e endereço (padrão 3000 e 0.0.0.0)
//   Retransmissão (TURN), opcional:
//     VOX_CF_TURN_KEY_ID + VOX_CF_TURN_API_TOKEN       Cloudflare (credenciais de 24 h renovadas sozinhas)
//     VOX_TURN_URLS + VOX_TURN_USERNAME + VOX_TURN_CREDENTIAL   servidor TURN próprio
// Os segredos do TURN ficam só nas variáveis de ambiente e em retransmissao.json dentro de
// VOX_DATA_DIR (sem a cifra do Windows: proteja a pasta com permissão só do usuário do serviço).
const path = require('path');
const fs = require('fs');
const { createVoxServer } = require('./vox-server');
const { createRelay } = require('../main/relay');

const ROOT_DIR = path.join(__dirname, '..', '..');
const dataDir = path.resolve(process.env.VOX_DATA_DIR || path.join(process.cwd(), 'dados'));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });

const relay = createRelay({
  file: path.join(dataDir, 'retransmissao.json'),
  fetchImpl: (...args) => fetch(...args),
  encrypt: (text) => Buffer.from(String(text), 'utf8').toString('base64'),
  decrypt: (b64) => Buffer.from(String(b64), 'base64').toString('utf8')
});

async function configureRelay() {
  const env = process.env;
  try {
    if (env.VOX_CF_TURN_KEY_ID && env.VOX_CF_TURN_API_TOKEN) {
      await relay.configure({ mode: 'cloudflare', keyId: env.VOX_CF_TURN_KEY_ID, apiToken: env.VOX_CF_TURN_API_TOKEN });
      console.log('[TURN] Retransmissão da Cloudflare ligada.');
    } else if (env.VOX_TURN_URLS) {
      await relay.configure({ mode: 'manual', urls: env.VOX_TURN_URLS, username: env.VOX_TURN_USERNAME, credential: env.VOX_TURN_CREDENTIAL });
      console.log('[TURN] Retransmissão própria ligada.');
    }
  } catch (e) {
    console.error('[TURN] Não foi possível ligar a retransmissão:', e.message);
  }
}

async function main() {
  await configureRelay();
  const vox = createVoxServer({ dataDir, rootDir: ROOT_DIR, relay });
  try {
    await vox.listen(port, host);
  } catch (e) {
    console.error(`[SERVER] Não foi possível usar a porta ${port}:`, e.message);
    process.exit(1);
  }
  console.log('[SERVER] Dados em ' + dataDir);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log('[SERVER] Desligando…');
    await vox.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main();
