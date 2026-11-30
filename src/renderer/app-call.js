// Chamada em segundo plano no app Android (VoxAppCall): ao entrar na voz, liga o serviço em
// primeiro plano do app (mobile/android: VoxCallPlugin + CallService), com a notificação fixa
// "Em chamada no Vox"; ao sair, desliga. Sem ele, o Android congela o app fora da tela e corta o
// microfone. Fora do app Android (Windows, navegador) não faz nada.
(function (root) {
  // Texto da notificação para a sala atual (nome já pronto para mostrar), ou null (sem chamada).
  function noticeFor(roomName) {
    const name = String(roomName || '').trim().slice(0, 80);
    if (!name) return null;
    return { title: 'Em chamada no Vox', text: name };
  }

  // Mesma notificação repetida não chama o app de novo.
  function createAppCall(send) {
    let last = null;
    return function update(roomName) {
      const notice = noticeFor(roomName);
      const key = notice ? notice.text : null;
      if (key === last) return false;
      last = key;
      send(notice);
      return true;
    };
  }

  // Xiaomi (MIUI/HyperOS, "PowerKeeper"): saída de áudio só com zeros por ~28 s é pausada, mesmo
  // com o serviço em primeiro plano. A cadeia do microfone roda num AudioContext cuja saída é
  // silêncio; pausada a saída, o relógio do contexto para e o microfone congela (medido: a voz
  // parava 28 s depois de bloquear a tela). Um sinal constante (corrente contínua, inaudível) na
  // saída do contexto evita os "zeros". Medido no Redmi: -80 dB (0.0001) ainda contava como
  // silêncio; -60 dB (0.001) segurou a voz 100 s com a tela apagada, sem nenhuma pausa.
  const KEEP_AWAKE_LEVEL = 0.001;
  function keepAwakeNode(ctx) {
    if (!ctx || typeof ctx.createConstantSource !== 'function') return null;
    const node = ctx.createConstantSource();
    node.offset.value = KEEP_AWAKE_LEVEL;
    node.connect(ctx.destination);
    node.start();
    return node;
  }

  const api = { noticeFor, createAppCall, keepAwakeNode, KEEP_AWAKE_LEVEL };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // Ponte nativa do Capacitor (native-bridge.js, injetada pelo app): sem o pacote @capacitor/core.
  function callNative(method, options) {
    const cap = root.Capacitor;
    if (!root.VOX_APP || !cap || typeof cap.nativePromise !== 'function') return;
    cap.nativePromise('VoxCall', method, options || {}).catch((e) => {
      console.warn('[Vox] chamada em segundo plano:', (e && e.message) || e);
    });
  }

  root.VoxAppCall = {
    ...api,
    update: createAppCall((notice) => callNative(notice ? 'start' : 'stop', notice)),
    // Só no app Android: no Windows e no navegador não há PowerKeeper.
    keepAwake: (ctx) => (root.VOX_APP ? keepAwakeNode(ctx) : null)
  };
})(typeof window !== 'undefined' ? window : globalThis);
