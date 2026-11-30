const test = require('node:test');
const assert = require('node:assert/strict');
const { noticeFor, createAppCall, keepAwakeNode, KEEP_AWAKE_LEVEL } = require('../src/renderer/app-call.js');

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

test('sinal inaudível na saída do contexto (Xiaomi pausa saída só com zeros)', () => {
  const calls = [];
  const node = { offset: { value: 0 }, connect: (d) => calls.push(['connect', d]), start: () => calls.push(['start']) };
  const ctx = { destination: 'saida', createConstantSource: () => node };
  assert.equal(keepAwakeNode(ctx), node);
  assert.equal(node.offset.value, KEEP_AWAKE_LEVEL);
  assert.ok(KEEP_AWAKE_LEVEL >= 0.001 && KEEP_AWAKE_LEVEL <= 0.002); // -60 dB: menos que isso o Xiaomi pausa
  assert.deepEqual(calls, [['connect', 'saida'], ['start']]);
  assert.equal(keepAwakeNode(null), null);
  assert.equal(keepAwakeNode({}), null);
});
