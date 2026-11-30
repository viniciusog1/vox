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

  // Xiaomi (MIUI/HyperOS, "PowerKeeper"): saída de áudio "silenciosa" por ~28-60 s é pausada, mesmo
  // com o serviço em primeiro plano. A cadeia do microfone roda num AudioContext cuja saída é
  // silêncio; pausada a saída, o relógio do contexto para e o microfone congela (medido: a voz
  // parava 28 a 60 s depois de apagar a tela). Um seno grave e baixo na saída evita a pausa.
  // Medido no Redmi Note 15 Pro 5G (log "audioTrackData" do MIUI, que conta os ms de som): corrente
  // contínua nunca conta como som, nem a -36 dB (a 1.6.0 usava isso e a voz caía); seno de 30 Hz
  // a 0.001 (-60 dB) também não; a 0.002 já conta; 0.004 (-48 dB) dá folga. 30 Hz a -48 dB fica
  // abaixo do limiar da audição nessa frequência, e o alto-falante do celular quase não o reproduz.
  const KEEP_AWAKE_LEVEL = 0.004;
  const KEEP_AWAKE_HZ = 30;
  function keepAwakeNode(ctx) {
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return null;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = KEEP_AWAKE_HZ;
    const gain = ctx.createGain();
    gain.gain.value = KEEP_AWAKE_LEVEL;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    return osc;
  }

  const api = { noticeFor, createAppCall, keepAwakeNode, KEEP_AWAKE_LEVEL, KEEP_AWAKE_HZ };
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
