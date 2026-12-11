// Qual pedido de microfone move a captura nativa da live (preload.js, o bloco "microfone-da-sala"). Na live de 10/12/2026
// o motor abriu todos os microfones do Mac para procurar um com som (o corte zera o silencio e o motor acha que o
// microfone esta mudo), e cada abertura levava a captura junto: a live ficou no microfone do headset com o Fifine
// escolhido. So o pedido do microfone escolhido na sala pode mover a captura.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');

function loadBlock() {
  const from = source.indexOf('/* microfone-da-sala:inicio');
  const to = source.indexOf('/* microfone-da-sala:fim */');
  assert.ok(from > 100 && to > from, 'o bloco do microfone da sala esta no preload.js');
  return new Function(`${source.slice(from, to)}; return { aparelhoReal, idPedido, microfoneDaSala };`)();
}

const { aparelhoReal, idPedido, microfoneDaSala } = loadBlock();

// A lista como o Chrome do Mac a da: o "default" repete o microfone padrao do Mac (aqui, o headset Bluetooth).
const LISTA = [
  { deviceId: 'default', groupId: 'g-headset', kind: 'audioinput', label: 'Padrão - Headset de Teste (Bluetooth)' },
  { deviceId: 'fifine', groupId: 'g-fifine', kind: 'audioinput', label: 'FIFINE K669 Microphone (3142:a008)' },
  { deviceId: 'headset', groupId: 'g-headset', kind: 'audioinput', label: 'Headset de Teste (Bluetooth)' },
  { deviceId: 'macbook', groupId: 'g-mac', kind: 'audioinput', label: 'Microfone (MacBook Pro)' }
];

test('o id do pedido: texto, exact, ideal ou nenhum', () => {
  assert.equal(idPedido({ deviceId: 'fifine' }), 'fifine');
  assert.equal(idPedido({ deviceId: { exact: 'fifine' } }), 'fifine');
  assert.equal(idPedido({ deviceId: { ideal: 'fifine' } }), 'fifine');
  assert.equal(idPedido(true), '');
  assert.equal(idPedido({}), '');
  assert.equal(idPedido({ deviceId: { exact: ['fifine'] } }), '');
});

test('o "default" do navegador vira o microfone que ele repete', () => {
  assert.equal(aparelhoReal('default', LISTA), 'headset');
  assert.equal(aparelhoReal('', LISTA), 'headset');
  assert.equal(aparelhoReal('fifine', LISTA), 'fifine');
  // Sem o rotulo, pelo grupo.
  const semRotulo = LISTA.map((d) => (d.deviceId === 'default' ? { ...d, label: '' } : d));
  assert.equal(aparelhoReal('default', semRotulo), 'headset');
  // Sem o "default" na lista, fica o proprio id.
  assert.equal(aparelhoReal('default', LISTA.slice(1)), 'default');
});

test('com o Fifine escolhido, a procura do motor por todos os microfones nao mexe na live', () => {
  const ajustes = { micDeviceId: 'fifine', userSelectedMicDeviceId: 'fifine' };
  // O motor abre cada microfone da lista, cada um com o id dele.
  const movem = LISTA.filter((d) => microfoneDaSala(d.deviceId, ajustes, LISTA)).map((d) => d.deviceId);
  assert.deepEqual(movem, ['fifine']);
});

test('a troca feita pela pessoa move a captura (a escolha nova ja esta nos ajustes quando o pedido chega)', () => {
  assert.equal(microfoneDaSala('headset', { micDeviceId: 'fifine', userSelectedMicDeviceId: 'headset' }, LISTA), true);
  assert.equal(microfoneDaSala('fifine', { micDeviceId: 'fifine', userSelectedMicDeviceId: 'headset' }, LISTA), false);
});

test('sem escolha, vale o padrao do Mac: pelo "default" ou pelo id de verdade dele', () => {
  const ajustes = {};
  assert.equal(microfoneDaSala('default', ajustes, LISTA), true);
  assert.equal(microfoneDaSala('headset', ajustes, LISTA), true);
  assert.equal(microfoneDaSala('', ajustes, LISTA), true);
  assert.equal(microfoneDaSala('fifine', ajustes, LISTA), false);
  assert.equal(microfoneDaSala('macbook', ajustes, LISTA), false);
});

test('a escolha "default" segue o padrao do Mac', () => {
  const ajustes = { userSelectedMicDeviceId: 'default' };
  assert.equal(microfoneDaSala('headset', ajustes, LISTA), true);
  assert.equal(microfoneDaSala('fifine', ajustes, LISTA), false);
});

test('o escolhido que saiu do Mac: vale o que o motor usa, e sem ele, o padrao', () => {
  const semFifine = LISTA.filter((d) => d.deviceId !== 'fifine');
  assert.equal(microfoneDaSala('macbook', { micDeviceId: 'macbook', userSelectedMicDeviceId: 'fifine' }, semFifine), true);
  assert.equal(microfoneDaSala('headset', { userSelectedMicDeviceId: 'fifine' }, semFifine), true);
  assert.equal(microfoneDaSala('macbook', { userSelectedMicDeviceId: 'fifine' }, semFifine), false);
});

test('o getUserMedia do preload so leva a captura para o pedido da sala', () => {
  // A regra entra antes de abrir a captura: com ela ja aberta, o pedido que nao e o da sala vai ao navegador.
  const gum = source.slice(source.indexOf('devices.getUserMedia = async'), source.indexOf('/* A sala (o motor da live)'));
  assert.match(gum, /if \(feeds\.voz && !\(await pedidoDaSala\(constraints\.audio\)\)\) \{\s*return originalUser\(constraints\);/);
  assert.ok(gum.indexOf('pedidoDaSala') < gum.indexOf('feed("voz"'), 'a regra vem antes da captura');
  // Fora da sala (sem os ajustes do motor), todo pedido vale, como antes.
  const fn = source.slice(source.indexOf('async function pedidoDaSala'), source.indexOf('/** O nome do microfone que a sala pediu'));
  assert.match(fn, /if \(!ajustes\) \{ return true; \}/);
});
