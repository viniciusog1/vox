const test = require('node:test');
const assert = require('node:assert/strict');
const addr = require('../src/shared/fixed-address.js');

const ID = 'aa11bb22cc33dd44ee55ff6677889900';

test('reconhece o link do Gist em vários formatos', () => {
  assert.deepEqual(addr.parseGistRef(`https://gist.github.com/vinicius/${ID}`), { owner: 'vinicius', id: ID });
  assert.deepEqual(addr.parseGistRef(`gist.github.com/vinicius/${ID}/`), { owner: 'vinicius', id: ID });
  assert.deepEqual(addr.parseGistRef(`https://gist.github.com/vinicius/${ID.toUpperCase()}#file`), { owner: 'vinicius', id: ID });
  assert.deepEqual(addr.parseGistRef(`https://gist.githubusercontent.com/vinicius/${ID}/raw/vox-endereco.json`), { owner: 'vinicius', id: ID });
  assert.deepEqual(addr.parseGistRef(`https://gist.github.com/${ID}`), { owner: null, id: ID });
  assert.deepEqual(addr.parseGistRef(ID), { owner: null, id: ID });
});

test('endereço comum de servidor não é Gist', () => {
  assert.equal(addr.parseGistRef('http://127.0.0.1:3000'), null);
  assert.equal(addr.parseGistRef('https://abc-def.trycloudflare.com'), null);
  assert.equal(addr.parseGistRef(`https://github.com/vinicius/${ID}`), null);
  assert.equal(addr.parseGistRef('https://gist.github.com/vinicius/nao-e-id'), null);
  assert.equal(addr.parseGistRef(''), null);
  assert.equal(addr.parseGistRef(undefined), null);
});

test('link e endereços de leitura', () => {
  assert.equal(addr.gistLink('vinicius', ID), `https://gist.github.com/vinicius/${ID}`);
  assert.equal(addr.gistLink(null, ID), `https://gist.github.com/${ID}`);
  assert.equal(addr.apiUrl(ID), `https://api.github.com/gists/${ID}`);
  assert.equal(addr.rawUrl('vinicius', ID, 5), `https://gist.githubusercontent.com/vinicius/${ID}/raw/vox-endereco.json?t=5`);
  assert.equal(addr.rawUrl(null, ID, 5), null);
});

test('conteúdo do Gist: só aceita endereço http(s) sem caminho', () => {
  const text = addr.buildPayload('https://Abc-Def.trycloudflare.com/', 0);
  assert.equal(JSON.parse(text).url, 'https://abc-def.trycloudflare.com');
  assert.equal(addr.readPayloadText(text), 'https://abc-def.trycloudflare.com');
  assert.equal(addr.readPayloadText('{"app":"vox","url":"http://1.2.3.4:3000"}'), 'http://1.2.3.4:3000');
  assert.equal(addr.readPayloadText('{"app":"vox","url":"javascript:alert(1)"}'), null);
  assert.equal(addr.readPayloadText('{"app":"vox","url":"https://x.com/caminho"}'), null);
  assert.equal(addr.readPayloadText('{"app":"outro","url":"https://x.com"}'), null);
  assert.equal(addr.readPayloadText('{"app":"vox","url":null}'), null);
  assert.equal(addr.readPayloadText('não é json'), null);
  const gist = { owner: { login: 'vinicius' }, files: { 'vox-endereco.json': { content: text } } };
  assert.equal(addr.readGistResponse(gist), 'https://abc-def.trycloudflare.com');
  assert.equal(addr.ownerOf(gist), 'vinicius');
  assert.equal(addr.readGistResponse({ files: {} }), null);
});

test('formato do token e Gist do Vox na lista', () => {
  assert.ok(addr.looksLikeToken('ghp_' + 'a'.repeat(36)));
  assert.ok(addr.looksLikeToken('github_pat_' + 'A1_'.repeat(20)));
  assert.ok(!addr.looksLikeToken('senha123'));
  assert.ok(!addr.looksLikeToken(''));
  const list = [{ id: 'bb', files: {} }, { id: ID, files: { 'vox-endereco.json': {} } }];
  assert.equal(addr.findVoxGist(list).id, ID);
  assert.equal(addr.findVoxGist([]), null);
  assert.equal(addr.findVoxGist(null), null);
});

// GitHub falso: guarda as chamadas e responde como a API.
test('link do site: página fixa com o Gist depois do #', () => {
  assert.equal(addr.SITE_PAGE, 'https://viniciusog1.github.io/vox/');
  assert.equal(addr.siteLink('viniciusog1', 'e93e05ed683540098fb31ad6862aa632'),
    'https://viniciusog1.github.io/vox/#viniciusog1/e93e05ed683540098fb31ad6862aa632');
  assert.equal(addr.siteLink(null, 'e93e05ed683540098fb31ad6862aa632'),
    'https://viniciusog1.github.io/vox/#e93e05ed683540098fb31ad6862aa632');
  assert.equal(addr.siteLink('a', 'nao-e-id'), null);
});

test('referência do site: aceita dono/id, só o id, com ou sem #', () => {
  const ref = { owner: 'viniciusog1', id: 'e93e05ed683540098fb31ad6862aa632' };
  assert.deepEqual(addr.siteRef('#viniciusog1/e93e05ed683540098fb31ad6862aa632'), ref);
  assert.deepEqual(addr.siteRef('viniciusog1/E93E05ED683540098FB31AD6862AA632'), ref);
  assert.deepEqual(addr.siteRef('#e93e05ed683540098fb31ad6862aa632'), { owner: null, id: ref.id });
  for (const bad of ['', '#', '#abc', 'https://exemplo.com', '#dono/id/extra/../x', null]) {
    assert.equal(addr.siteRef(bad), null, String(bad));
  }
});

test('destino no host: endereço do túnel com o link fixo para voltar', () => {
  const ref = { owner: 'viniciusog1', id: 'e93e05ed683540098fb31ad6862aa632' };
  assert.equal(addr.siteTarget('https://abc-def.trycloudflare.com/', ref),
    'https://abc-def.trycloudflare.com/?fixo=viniciusog1%2Fe93e05ed683540098fb31ad6862aa632');
  assert.equal(addr.siteTarget('javascript:alert(1)', ref), null);
  assert.equal(addr.siteTarget('https://abc.trycloudflare.com', null), null);
});

test('mesmo servidor: compara só a origem, sem barra nem maiúsculas', () => {
  assert.equal(addr.sameServer('https://ABC.trycloudflare.com/', 'https://abc.trycloudflare.com'), true);
  assert.equal(addr.sameServer('https://abc.trycloudflare.com', 'https://xyz.trycloudflare.com'), false);
  assert.equal(addr.sameServer('', ''), false);
});

test('padrão do app: link fixo do servidor da nuvem, que leva à página do site', () => {
  const ref = addr.parseGistRef(addr.DEFAULT_LINK);
  assert.ok(ref);
  assert.equal(addr.gistLink(ref.owner, ref.id), addr.DEFAULT_LINK);
  assert.equal(addr.siteLink(ref.owner, ref.id), 'https://viniciusog1.github.io/vox/#viniciusog1/e93e05ed683540098fb31ad6862aa632');
});

test('endereço deste computador (o antigo servidor embutido no app)', () => {
  for (const s of ['http://127.0.0.1:3000', 'http://localhost:3000/', '127.0.0.1:3000', 'http://127.0.0.1', ' https://LOCALHOST:8443 ']) {
    assert.equal(addr.isLocalAddress(s), true, s);
  }
  for (const s of [null, '', addr.DEFAULT_LINK, 'https://163-176-78-237.sslip.io', 'http://192.168.0.10:3000', 'http://127.0.0.1.nip.io']) {
    assert.equal(addr.isLocalAddress(s), false, String(s));
  }
});

test('o app usa o link fixo como padrão e não tem mais a aba Servidor nem o servidor embutido', () => {
  const fs = require('fs');
  const path = require('path');
  const src = (...p) => fs.readFileSync(path.join(__dirname, '..', 'src', ...p), 'utf8');
  const js = src('renderer', 'renderer.js');
  assert.match(js, /DEFAULT_SERVER = IS_WEB \? location\.origin : VoxAddress\.DEFAULT_LINK/);
  assert.match(js, /isLocalAddress\(localStorage\.getItem\('vox-server-url'\)\)/);
  const html = src('renderer', 'index.html');
  assert.doesNotMatch(html, /settings-tab-servidor|tunnel-toggle|address-token|relay-mode/);
  assert.match(html, /<details id="server-advanced"/);
  const main = src('main', 'main.js');
  assert.doesNotMatch(main, /createVoxServer|createTunnel|createAddressPublisher|listen\(3000/);
});
