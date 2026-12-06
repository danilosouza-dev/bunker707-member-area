// O desenho que acompanha as cenas (camera/cenas-desenho.js): quando a cena liga e desliga o desenho, e quando ela deixa o
// desenho como a pessoa pos pelo menu ou pelo atalho.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { criarDesenhoDasCenas } = require('../camera/cenas-desenho');

const RISCAR = { id: 'cena-3', draw: true };
const VEU = { id: 'escurecer', draw: false };
const estado = ({ overlay = null, base = null, draw = false } = {}) => ({ overlay, baseSceneId: base, draw });

test('entrar na cena que desenha liga o desenho, e o segundo toque desliga', () => {
  const decidir = criarDesenhoDasCenas();
  assert.equal(decidir(estado()), null, 'sem cena, nada muda');
  assert.equal(decidir(estado({ overlay: RISCAR, draw: true })), true);
  // O mesmo estado de novo (a lista mudou, a camera andou): o desenho fica como esta.
  assert.equal(decidir(estado({ overlay: RISCAR, draw: true })), null);
  assert.equal(decidir(estado()), false);
  assert.equal(decidir(estado()), null);
});

test('sem cena pedindo o desenho, ele fica como a pessoa deixou pelo menu ou pelo atalho', () => {
  const decidir = criarDesenhoDasCenas();
  // A camera abriu, trocou de tamanho, fechou: cenas que nao desenham entram e saem.
  assert.equal(decidir(estado({ base: 'tela-e-camera' })), null);
  assert.equal(decidir(estado({ base: 'camera-em-tela-cheia' })), null);
  assert.equal(decidir(estado({ overlay: VEU, base: 'camera-em-tela-cheia' })), null);
  assert.equal(decidir(estado()), null);
});

test('uma cena da câmera que desenha liga o desenho ao entrar e desliga ao sair, e a cena por cima não o tira', () => {
  const decidir = criarDesenhoDasCenas();
  assert.equal(decidir(estado({ base: 'aula', draw: true })), true);
  // A cena do desenho entra por cima de uma que ja desenha: liga de novo (a pessoa pode ter desligado a mao).
  assert.equal(decidir(estado({ overlay: RISCAR, base: 'aula', draw: true })), true);
  // Sai a de cima: a de baixo continua desenhando.
  assert.equal(decidir(estado({ base: 'aula', draw: true })), true);
  assert.equal(decidir(estado({ base: 'tela-e-camera' })), false);
});

test('estado estranho não liga nada', () => {
  const decidir = criarDesenhoDasCenas();
  assert.equal(decidir(null), null);
  assert.equal(decidir({ draw: 'sim' }), null);
});
