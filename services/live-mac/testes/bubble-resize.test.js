// Trazido do Clacut (tests/bubble-resize.test.js, commit 3283423). Ficaram os testes das contas; os que conferiam as telas do
// Clacut sairam (as do Live Bunker707 tem os testes delas em tests/live-mac-camera.test.mjs).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  BAND_OUTSIDE_PX,
  BAND_INSIDE_PX,
  MIN_SIZE_PX,
  MAX_SIZE_PX,
  containsPoint,
  coversDisplay,
  fitsInside,
  getResizeCursor,
  getResizeZones,
  getResizedBounds,
  normalizeResizeEdge
} = require('../camera/bubble-resize');
const { BUBBLE_PADDING_PX } = require('../camera/bubble-transition');

const projectRoot = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(projectRoot, ...parts), 'utf8');
// Onde dois pedaços se sobrepõem vale o último, que na página fica por cima.
const zoneAt = (zones, x, y) => [...zones].reverse()
  .find((zone) => x >= zone.x && x <= zone.x + zone.width && y >= zone.y && y <= zone.y + zone.height);

test('numa câmera redonda a faixa acompanha o círculo que se vê', () => {
  const size = 300;
  const zones = getResizeZones({ width: size, height: size, padding: BUBBLE_PADDING_PX, radius: 999 });
  const center = size / 2;
  const radius = (size - 2 * BUBBLE_PADDING_PX) / 2;
  // Sem lados retos: só os pedaços dos cantos, que dão a volta inteira.
  assert.ok(zones.length > 20);
  assert.ok(zones.every((zone) => zone.width === BAND_OUTSIDE_PX + BAND_INSIDE_PX && zone.height === zone.width));

  for (let degrees = 0; degrees < 360; degrees += 3) {
    const angle = (degrees * Math.PI) / 180;
    const at = (distance) => zoneAt(zones, center + distance * Math.cos(angle), center + distance * Math.sin(angle));
    // Em cima da borda, um pouco para dentro e um pouco para fora dela.
    assert.ok(at(radius), `borda sem faixa em ${degrees}°`);
    assert.ok(at(radius - (BAND_INSIDE_PX - 2)), `faixa não entra na câmera em ${degrees}°`);
    assert.ok(at(radius + (BAND_OUTSIDE_PX - 2)), `faixa não sai da câmera em ${degrees}°`);
    // O miolo da câmera continua arrastando a janela.
    assert.equal(at(radius - 30), undefined, `faixa invade a câmera em ${degrees}°`);
  }
  assert.equal(zoneAt(zones, center, center), undefined);
  // O canto da janela, longe do círculo, não redimensiona.
  assert.equal(zoneAt(zones, 4, 4), undefined);

  // Cada pedaço puxa para o lado em que está.
  assert.deepEqual(zoneAt(zones, center + radius, center).edge, { x: 1, y: 0 });
  assert.deepEqual(zoneAt(zones, center, center - radius).edge, { x: 0, y: -1 });
  const diagonal = radius * Math.SQRT1_2;
  assert.deepEqual(zoneAt(zones, center - diagonal, center + diagonal).edge, { x: -1, y: 1 });
});

test('numa câmera de cantos arredondados a faixa tem lados retos e cantos', () => {
  const zones = getResizeZones({ width: 352, height: 212, padding: 16, radius: 20 });
  // Lados: de fora para dentro da borda visível.
  const top = zoneAt(zones, 176, 16);
  assert.deepEqual(top.edge, { x: 0, y: -1 });
  assert.equal(top.y, 16 - BAND_OUTSIDE_PX);
  assert.equal(top.height, BAND_OUTSIDE_PX + BAND_INSIDE_PX);
  assert.deepEqual(zoneAt(zones, 336, 106).edge, { x: 1, y: 0 });
  assert.deepEqual(zoneAt(zones, 16, 106).edge, { x: -1, y: 0 });
  assert.deepEqual(zoneAt(zones, 176, 196).edge, { x: 0, y: 1 });
  // O canto visível (no arco de raio 20) pega na diagonal.
  const arc = 20 * (1 - Math.SQRT1_2);
  assert.deepEqual(zoneAt(zones, 336 - arc, 196 - arc).edge, { x: 1, y: 1 });
  assert.deepEqual(zoneAt(zones, 16 + arc, 16 + arc).edge, { x: -1, y: -1 });
  assert.equal(zoneAt(zones, 176, 106), undefined);

  // Cantos vivos: um pedaço em cada canto.
  const square = getResizeZones({ width: 232, height: 232, padding: 16, radius: 0 });
  assert.equal(square.length, 8);
  assert.deepEqual(zoneAt(square, 216, 16).edge, { x: 1, y: -1 });
  // Janela menor que a margem: nada a redimensionar.
  assert.deepEqual(getResizeZones({ width: 20, height: 20, padding: 16 }), []);
});

test('o cursor mostra para que lado a borda puxa', () => {
  assert.equal(getResizeCursor({ x: 1, y: 0 }), 'ew-resize');
  assert.equal(getResizeCursor({ x: -1, y: 0 }), 'ew-resize');
  assert.equal(getResizeCursor({ x: 0, y: -1 }), 'ns-resize');
  assert.equal(getResizeCursor({ x: 1, y: 1 }), 'nwse-resize');
  assert.equal(getResizeCursor({ x: -1, y: -1 }), 'nwse-resize');
  assert.equal(getResizeCursor({ x: 1, y: -1 }), 'nesw-resize');
  assert.equal(getResizeCursor(null), 'default');

  assert.deepEqual(normalizeResizeEdge({ x: 5, y: -0.2 }), { x: 1, y: -1 });
  assert.equal(normalizeResizeEdge({ x: 0, y: 0 }), null);
  assert.equal(normalizeResizeEdge('direita'), null);
});

test('arrastar a borda muda o tamanho mantendo a proporção e o lado oposto parado', () => {
  const start = { x: 1000, y: 500, width: 320, height: 180 };

  // Pela direita: o lado esquerdo não sai do lugar e a altura cresce por igual.
  assert.deepEqual(getResizedBounds({ start, edge: { x: 1, y: 0 }, dx: 160 }), { x: 1000, y: 455, width: 480, height: 270 });
  // Pela esquerda: quem fica parado é o lado direito.
  const left = getResizedBounds({ start, edge: { x: -1, y: 0 }, dx: -160 });
  assert.deepEqual(left, { x: 840, y: 455, width: 480, height: 270 });
  assert.equal(left.x + left.width, start.x + start.width);
  // Por baixo: a largura acompanha a altura.
  assert.deepEqual(getResizedBounds({ start, edge: { x: 0, y: 1 }, dy: 90 }), { x: 920, y: 500, width: 480, height: 270 });
  // Pelo canto de cima à esquerda: o canto de baixo à direita fica parado.
  const corner = getResizedBounds({ start, edge: { x: -1, y: -1 }, dx: -160, dy: -20 });
  assert.deepEqual(corner, { x: 840, y: 410, width: 480, height: 270 });
  assert.deepEqual([corner.x + corner.width, corner.y + corner.height], [1320, 680]);
  // Para dentro, diminui.
  assert.deepEqual(getResizedBounds({ start, edge: { x: 1, y: 1 }, dx: -64, dy: -10 }), { x: 1000, y: 500, width: 256, height: 144 });
  // Sem lado, nada muda.
  assert.deepEqual(getResizedBounds({ start, edge: { x: 0, y: 0 }, dx: 50 }), start);
});

test('o tamanho da câmera fica dentro dos limites nos dois lados', () => {
  const wide = { x: 0, y: 0, width: 320, height: 180 };
  // Nenhum lado menor que o mínimo: a altura é que segura.
  const small = getResizedBounds({ start: wide, edge: { x: 1, y: 0 }, dx: -5000 });
  assert.equal(small.height, MIN_SIZE_PX);
  assert.ok(Math.abs(small.width / small.height - 16 / 9) < 0.01);
  // Nenhum lado maior que o máximo.
  const big = getResizedBounds({ start: wide, edge: { x: 1, y: 0 }, dx: 5000 });
  assert.equal(big.width, MAX_SIZE_PX);

  const round = { x: 0, y: 0, width: 300, height: 300 };
  assert.deepEqual(getResizedBounds({ start: round, edge: { x: 1, y: 1 }, dx: -900, dy: -900 }), { x: 0, y: 0, width: MIN_SIZE_PX, height: MIN_SIZE_PX });
  // No tamanho grande o limite é o que o processo principal passar.
  assert.equal(getResizedBounds({ start: round, edge: { x: 1, y: 0 }, dx: 2000, max: 1440 }).width, 1440);
});

test('expõe a mesma API como script do renderer', () => {
  const context = { globalThis: {} };
  vm.runInNewContext(read('camera', 'bubble-resize.js'), context);
  assert.equal(typeof context.globalThis.BubbleResize.getResizeZones, 'function');
});

test('sabe se o cursor está em cima da janela da câmera', () => {
  const bounds = { x: 100, y: 50, width: 200, height: 120 };
  assert.equal(containsPoint(bounds, { x: 100, y: 50 }), true);
  assert.equal(containsPoint(bounds, { x: 299, y: 169 }), true);
  assert.equal(containsPoint(bounds, { x: 300, y: 100 }), false);
  assert.equal(containsPoint(bounds, { x: 150, y: 170 }), false);
  assert.equal(containsPoint(bounds, { x: 99, y: 100 }), false);
  // Sem câmera à vista não há onde o cursor estar.
  assert.equal(containsPoint(null, { x: 150, y: 100 }), false);
});

test('tamanho pedido que ocupa a tela inteira e retângulo que cabe em outro', () => {
  const display = { width: 1920, height: 1080 };
  assert.equal(coversDisplay({ width: 1920, height: 1080 }, display), true);
  assert.equal(coversDisplay({ width: 2560, height: 1440 }, display), true);
  assert.equal(coversDisplay({ width: 1920, height: 1070 }, display), false);
  assert.equal(coversDisplay({ width: 1910, height: 1080 }, display), false);
  // Faltando menos que a folga, conta como tela inteira.
  assert.equal(coversDisplay({ width: 1911, height: 1071 }, display, 9), true);
  assert.equal(coversDisplay({ width: 1910, height: 1080 }, display, 9), false);
  assert.equal(coversDisplay(null, display), false);

  const free = { x: 0, y: 25, width: 1920, height: 985 };
  assert.equal(fitsInside({ x: 0, y: 25, width: 1920, height: 985 }, free), true);
  assert.equal(fitsInside({ x: 100, y: 100, width: 800, height: 450 }, free), true);
  // Por cima da barra de menus ou do Dock já não cabe.
  assert.equal(fitsInside({ x: 0, y: 0, width: 800, height: 450 }, free), false);
  assert.equal(fitsInside({ x: 0, y: 25, width: 1920, height: 1000 }, free), false);
  assert.equal(fitsInside(null, free), false);
});

