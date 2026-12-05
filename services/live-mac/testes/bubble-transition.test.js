// Trazido do Clacut (tests/bubble-transition.test.js, commit 3283423). Ficaram os testes das contas; os que conferiam as telas do
// Clacut sairam (as do Live Bunker707 tem os testes delas em tests/live-mac-camera.test.mjs).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  BUBBLE_PADDING_PX,
  TRANSITION_DURATION_MS,
  easeInOutCubic,
  getBubbleLook,
  interpolateFrame,
  relativeTo,
  sameBounds,
  unionBounds
} = require('../camera/bubble-transition');

const projectRoot = path.join(__dirname, '..');
const small = { x: 1560, y: 860, width: 320, height: 180 };
const display = { x: 0, y: 0, width: 1920, height: 1080 };

test('o palco contém o tamanho de partida e o de chegada', () => {
  assert.deepEqual(unionBounds(small, display), display);

  // Câmera parcialmente fora da tela: o palco cresce para conter as duas áreas.
  const offscreen = { x: 1800, y: -40, width: 320, height: 180 };
  assert.deepEqual(unionBounds(offscreen, display), { x: 0, y: -40, width: 2120, height: 1120 });

  // Segundo monitor com origem negativa.
  const left = { x: -1280, y: 0, width: 1280, height: 720 };
  const bubble = { x: -400, y: 500, width: 200, height: 200 };
  assert.deepEqual(unionBounds(bubble, left), left);
});

test('converte retângulos da tela para coordenadas do palco', () => {
  const stage = { x: -1280, y: 20, width: 1280, height: 720 };
  assert.deepEqual(
    relativeTo({ x: -400, y: 500, width: 200, height: 200 }, stage),
    { x: 880, y: 480, width: 200, height: 200 }
  );
  assert.equal(sameBounds(small, { ...small }), true);
  assert.equal(sameBounds(small, { ...small, x: small.x + 1 }), false);
});

test('a suavização começa e termina parada, sem saltos', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(-1), 0);
  assert.equal(easeInOutCubic(2), 1);

  let previous = 0;
  for (let step = 1; step <= 100; step += 1) {
    const value = easeInOutCubic(step / 100);
    assert.ok(value >= previous, `não pode recuar em ${step}%`);
    // Em 100 passos, nenhum avança mais que 3% do percurso.
    assert.ok(value - previous <= 0.031, `salto grande demais em ${step}%`);
    previous = value;
  }
});

test('em tela cheia a câmera não tem margem, borda, cantos nem sombra', () => {
  assert.deepEqual(
    getBubbleLook({ fullscreen: true, width: 1920, height: 1080, radiusPercent: 50, hasBorder: true }),
    { padding: 0, borderWidth: 0, radius: 0, shadow: 0 }
  );
});

test('fora da tela cheia o raio acompanha o menor lado da câmera', () => {
  const circle = getBubbleLook({ fullscreen: false, width: 232, height: 232, radiusPercent: 50, hasBorder: true });
  assert.equal(circle.padding, BUBBLE_PADDING_PX);
  assert.equal(circle.borderWidth, 3);
  assert.equal(circle.radius, 100); // (232 - 2 × 16) / 2: círculo perfeito
  assert.equal(circle.shadow, 1);

  const wide = getBubbleLook({ fullscreen: false, width: 320, height: 180, radiusPercent: 20, hasBorder: false });
  assert.equal(wide.borderWidth, 0);
  assert.ok(Math.abs(wide.radius - 29.6) < 1e-9);

  // Valor inválido cai no formato padrão (círculo).
  const fallback = getBubbleLook({ fullscreen: false, width: 232, height: 232, radiusPercent: NaN, hasBorder: true });
  assert.equal(fallback.radius, 100);
});

test('os quadros vão da partida à chegada de forma contínua', () => {
  const from = {
    rect: relativeTo(small, display),
    look: getBubbleLook({ fullscreen: false, ...small, radiusPercent: 20, hasBorder: true })
  };
  const to = {
    rect: relativeTo(display, display),
    look: getBubbleLook({ fullscreen: true, ...display })
  };

  assert.deepEqual(interpolateFrame(from, to, 0), from);
  assert.deepEqual(interpolateFrame(from, to, 1), to);

  // A 60 quadros por segundo a transição tem dezenas de quadros distintos.
  const frames = Math.round(TRANSITION_DURATION_MS / (1000 / 60));
  assert.ok(frames >= 24);

  let previous = interpolateFrame(from, to, 0);
  for (let frame = 1; frame <= frames; frame += 1) {
    const current = interpolateFrame(from, to, frame / frames);
    assert.ok(current.rect.width > previous.rect.width, 'a largura cresce a cada quadro');
    assert.ok(current.rect.height > previous.rect.height, 'a altura cresce a cada quadro');
    assert.ok(current.rect.x <= previous.rect.x && current.rect.y <= previous.rect.y);
    assert.ok(current.look.radius <= previous.look.radius);
    // Nenhum quadro percorre mais que uma fração pequena do caminho.
    assert.ok(current.rect.width - previous.rect.width < (display.width - small.width) * 0.12);
    previous = current;
  }
});

test('expõe a mesma API como script da janela da câmera', () => {
  const source = fs.readFileSync(path.join(projectRoot, 'camera', 'bubble-transition.js'), 'utf8');
  const context = {};
  vm.runInNewContext(source, context);

  assert.equal(context.BubbleTransition.easeInOutCubic(1), 1);
  assert.equal(context.BubbleTransition.TRANSITION_DURATION_MS, TRANSITION_DURATION_MS);
});

