const test = require('node:test');
const assert = require('node:assert/strict');
const { noticeFor, createAppCall, keepAwakeNode, KEEP_AWAKE_LEVEL, KEEP_AWAKE_HZ } = require('../src/renderer/app-call.js');

test('notificação da chamada: nome da sala, ou nada fora da voz', () => {
  assert.deepEqual(noticeFor('Sala Principal'), { title: 'Em chamada no Vox', text: 'Sala Principal' });
  assert.equal(noticeFor(''), null);
  assert.equal(noticeFor(null), null);
  assert.equal(noticeFor('   '), null);
  assert.equal(noticeFor('x'.repeat(200)).text.length, 80);
});

test('liga ao entrar, troca o texto ao mudar de sala e desliga ao sair, sem repetir', () => {
  const sent = [];
  const update = createAppCall((n) => sent.push(n));
  assert.equal(update('Sala Principal'), true);
  assert.equal(update('Sala Principal'), false); // redesenho com o mesmo nome
  assert.equal(update('Jogos'), true);
  assert.equal(update(''), true);
  assert.equal(update(null), false); // já desligado
  assert.deepEqual(sent, [
    { title: 'Em chamada no Vox', text: 'Sala Principal' },
    { title: 'Em chamada no Vox', text: 'Jogos' },
    null
  ]);
});

test('sinal na saída do contexto: seno grave, não corrente contínua (Xiaomi pausa saída "silenciosa")', () => {
  const calls = [];
  const osc = { type: '', frequency: { value: 0 }, connect: (d) => { calls.push(['osc→', d]); return d; }, start: () => calls.push(['start']) };
  const gain = { gain: { value: 0 }, connect: (d) => { calls.push(['gain→', d]); return d; } };
  const ctx = { destination: 'saida', createOscillator: () => osc, createGain: () => gain };
  assert.equal(keepAwakeNode(ctx), osc);
  assert.equal(osc.type, 'sine');
  assert.equal(osc.frequency.value, KEEP_AWAKE_HZ);
  assert.ok(KEEP_AWAKE_HZ <= 40); // grave: o alto-falante do celular quase não reproduz
  assert.equal(gain.gain.value, KEEP_AWAKE_LEVEL);
  // Medido no Redmi: 0.001 contava como silêncio, 0.002 já contava como som; 0.004 dá folga.
  assert.ok(KEEP_AWAKE_LEVEL >= 0.003 && KEEP_AWAKE_LEVEL <= 0.006);
  assert.deepEqual(calls, [['osc→', gain], ['gain→', 'saida'], ['start']]);
  assert.equal(keepAwakeNode(null), null);
  assert.equal(keepAwakeNode({}), null);
});
