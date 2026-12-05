// Trazido do Clacut (tests/scene-drawing.test.js, commit 3283423). As contas do desenho (scene-drawing.js) sao as mesmas; os
// testes que conferem as paginas e o processo principal leem os arquivos do Live Bunker707 (desenho/), e as tres conferencias
// do gravador do Clacut (o painel da gravacao por cima da trava) viraram a da camera flutuante daqui.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  COLORS,
  SIZES,
  ERASER_SCALE,
  MAX_POINTS_PER_EVENT,
  MAX_STROKES,
  MAX_HISTORY,
  BOARD_REACH,
  MAX_BOARDS,
  MIN_ZOOM,
  MAX_ZOOM,
  addBoard,
  applyBoardEvent,
  applyDrawingEvent,
  createBoardSet,
  getBoard,
  getBoardStatus,
  getStrokesBounds,
  parseBoard,
  serializeBoard,
  createDrawingState,
  createDrawingSurface,
  drawStroke,
  getStrokeCapsules,
  smoothPressure,
  stepZoom,
  normalizeZoomStep,
  ZOOM_STEP_CHOICES,
  DEFAULT_ZOOM_STEP,
  getBoardImageArea,
  getCanvasDensity,
  getHistoryStatus,
  getStrokes,
  normalizePoint,
  normalizeStrokes,
  normalizeTool,
  getToolKind,
  isShapeTool,
  isIncrementalTool,
  constrainShapePoint,
  dashCapsules,
  KINDS,
  DASHES,
  MARKER_SCALE,
  MARKER_ALPHA,
  normalizeView,
  panView,
  screenToBoard,
  zoomViewAt,
  widthForPressure,
  PALETTE,
  findShapeAt
} = require('../desenho/scene-drawing');

/** Contexto de canvas que só anota o que foi pedido. */
function fakeContext() {
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  const context = {
    calls,
    globalCompositeOperation: 'source-over',
    globalAlpha: 1,
    alphas: [],   // a transparência em vigor em cada preenchimento
    save: record('save'),
    restore: record('restore'),
    beginPath: record('beginPath'),
    moveTo: record('moveTo'),
    lineTo: record('lineTo'),
    closePath: record('closePath'),
    arc: record('arc'),
    clearRect: record('clearRect'),
    setTransform: record('setTransform'),
    fill() {
      calls.push(['fill', context.globalCompositeOperation]);
      context.alphas.push(context.globalAlpha);
    }
  };
  return context;
}

function fakeCanvas() {
  const context = fakeContext();
  return { width: 0, height: 0, getContext: () => context, context };
}

const count = (context, name) => context.calls.filter((call) => call[0] === name).length;

function drawLine(state, id, points, tool) {
  const sent = [applyDrawingEvent(state, { type: 'begin', id, tool, point: points[0] })];
  if (points.length > 1) sent.push(applyDrawingEvent(state, { type: 'points', id, points: points.slice(1) }));
  sent.push(applyDrawingEvent(state, { type: 'end', id }));
  return sent;
}

test('aceita só ferramentas válidas', () => {
  assert.deepEqual(
    normalizeTool({ color: '#FFD84A', size: 0.012, eraser: true }),
    { color: '#ffd84a', size: 0.012, eraser: true, kind: 'pen', dash: 'solid', fill: false }
  );
  // Um quadro salvo antes das formas não tem os campos novos: vale a caneta contínua.
  assert.deepEqual(normalizeTool(null), { color: COLORS[0], size: SIZES[1], eraser: false, kind: 'pen', dash: 'solid', fill: false });
  for (const kind of KINDS) assert.equal(normalizeTool({ kind }).kind, kind);
  for (const dash of DASHES) assert.equal(normalizeTool({ dash }).dash, dash);
  assert.equal(normalizeTool({ kind: 'estrela' }).kind, 'pen');
  assert.equal(normalizeTool({ dash: 'ondulado' }).dash, 'solid');
  assert.equal(normalizeTool({ fill: 'sim' }).fill, false);
  assert.equal(normalizeTool({ fill: true }).fill, true);
  assert.equal(normalizeTool({ color: 'red' }).color, COLORS[0]);
  assert.equal(normalizeTool({ color: 'url(x)' }).color, COLORS[0]);
  assert.equal(normalizeTool({ size: 9 }).size, 0.2);
  assert.equal(normalizeTool({ size: -1 }).size, 0.0002);
  assert.equal(normalizeTool({ eraser: 'sim' }).eraser, false);
});

test('mantém os pontos dentro do quadro e trata caneta sem pressão', () => {
  assert.deepEqual(normalizePoint([0.25, 0.5, 0.8]), [0.25, 0.5, 0.8]);
  // O quadro vai além da tela: um ponto fora dela continua onde foi riscado.
  assert.deepEqual(normalizePoint([-0.4, 1.7, 2]), [-0.4, 1.7, 1]);
  assert.deepEqual(normalizePoint([-999, 999, 0.5]), [-BOARD_REACH, BOARD_REACH + 1, 0.5]);
  // Mouse e canetas sem sensor informam zero ou nada: vale a pressão média.
  assert.deepEqual(normalizePoint([0.1, 0.1, 0]), [0.1, 0.1, 0.5]);
  assert.deepEqual(normalizePoint([0.1, 0.1]), [0.1, 0.1, 0.5]);
  assert.equal(normalizePoint([0.1, 'x']), null);
  assert.equal(normalizePoint('ponto'), null);
});

test('a pressão afina e engrossa o traço em torno da espessura escolhida', () => {
  assert.equal(widthForPressure(0.01, 0.5), 0.01);
  assert.ok(widthForPressure(0.01, 0.1) < 0.01);
  assert.ok(widthForPressure(0.01, 1) > 0.01);
  assert.ok(widthForPressure(0.01, 0) > 0, 'o traço nunca some');
  assert.equal(widthForPressure(0.01, NaN), 0.01);
});

test('um traço passa pela prancheta e chega validado à camada', () => {
  const state = createDrawingState();
  const [begin, points, end] = drawLine(state, 'a1', [[0.1, 0.1, 0.5], [0.2, 0.2, 0.7], [500, -500, 9]], { color: COLORS[2], size: SIZES[0] });

  assert.deepEqual(begin, { type: 'begin', id: 'a1', tool: { color: COLORS[2], size: SIZES[0], eraser: false, kind: 'pen', dash: 'solid', fill: false }, point: [0.1, 0.1, 0.5] });
  assert.deepEqual(points, { type: 'points', id: 'a1', points: [[0.2, 0.2, 0.7], [BOARD_REACH + 1, -BOARD_REACH, 1]] });
  assert.deepEqual(end, { type: 'end', id: 'a1' });
  assert.equal(getStrokes(state).length, 1);
  assert.equal(getStrokes(state)[0].points.length, 3);
});

test('recusa eventos fora de ordem ou malformados', () => {
  const state = createDrawingState();
  assert.equal(applyDrawingEvent(state, { type: 'points', id: 'x', points: [[0, 0]] }), null);
  assert.equal(applyDrawingEvent(state, { type: 'end', id: 'x' }), null);
  assert.equal(applyDrawingEvent(state, { type: 'begin', id: 'tem espaço', point: [0, 0] }), null);
  assert.equal(applyDrawingEvent(state, { type: 'begin', id: 'ok' }), null);
  assert.equal(applyDrawingEvent(state, { type: 'girar' }), null);
  assert.equal(applyDrawingEvent(state, null), null);

  assert.ok(applyDrawingEvent(state, { type: 'begin', id: 'ok', point: [0, 0] }));
  // O mesmo identificador não abre dois traços.
  assert.equal(applyDrawingEvent(state, { type: 'begin', id: 'ok', point: [0, 0] }), null);
  assert.equal(applyDrawingEvent(state, { type: 'points', id: 'ok', points: ['nada', null] }), null);
});

test('limita o tamanho de cada remessa de pontos e a quantidade de traços', () => {
  const state = createDrawingState();
  applyDrawingEvent(state, { type: 'begin', id: 'longo', point: [0, 0] });
  const many = Array.from({ length: MAX_POINTS_PER_EVENT + 50 }, (_, i) => [i / 1000, 0.5, 0.5]);
  assert.equal(applyDrawingEvent(state, { type: 'points', id: 'longo', points: many }).points.length, MAX_POINTS_PER_EVENT);

  const full = createDrawingState();
  for (let i = 0; i < MAX_STROKES; i += 1) drawLine(full, `t${i}`, [[0.5, 0.5]]);
  assert.equal(applyDrawingEvent(full, { type: 'begin', id: 'sobra', point: [0, 0] }), null);
});

test('desfaz, refaz e limpa', () => {
  const state = createDrawingState();
  assert.equal(applyDrawingEvent(state, { type: 'undo' }), null);
  assert.deepEqual(getHistoryStatus(state), { canUndo: false, canRedo: false, canClear: false });

  drawLine(state, 'a', [[0.1, 0.1], [0.2, 0.2]]);
  drawLine(state, 'b', [[0.3, 0.3], [0.4, 0.4]]);
  assert.deepEqual(getHistoryStatus(state), { canUndo: true, canRedo: false, canClear: true });

  const undone = applyDrawingEvent(state, { type: 'undo' });
  assert.equal(undone.type, 'reset');
  assert.deepEqual(undone.strokes.map((stroke) => stroke.id), ['a']);
  assert.deepEqual(getHistoryStatus(state), { canUndo: true, canRedo: true, canClear: true });

  const redone = applyDrawingEvent(state, { type: 'redo' });
  assert.deepEqual(redone.strokes.map((stroke) => stroke.id), ['a', 'b']);
  assert.equal(applyDrawingEvent(state, { type: 'redo' }), null);

  // Um traço novo depois de desfazer encerra o refazer.
  applyDrawingEvent(state, { type: 'undo' });
  drawLine(state, 'c', [[0.5, 0.5]]);
  assert.equal(applyDrawingEvent(state, { type: 'redo' }), null);
  assert.deepEqual(getStrokes(state).map((stroke) => stroke.id), ['a', 'c']);

  assert.deepEqual(applyDrawingEvent(state, { type: 'clear' }), { type: 'reset', strokes: [] });
  assert.equal(applyDrawingEvent(state, { type: 'clear' }), null);
  assert.deepEqual(getHistoryStatus(state), { canUndo: true, canRedo: false, canClear: false });
});

test('limpar pode ser desfeito e refeito', () => {
  const state = createDrawingState();
  drawLine(state, 'a', [[0.1, 0.1], [0.2, 0.2]]);
  drawLine(state, 'b', [[0.3, 0.3], [0.4, 0.4]]);
  applyDrawingEvent(state, { type: 'clear' });
  drawLine(state, 'c', [[0.5, 0.5], [0.6, 0.6]]);
  const ids = () => getStrokes(state).map((stroke) => stroke.id);

  // Volta passo a passo: o traço novo, a limpeza, e os traços de antes dela.
  applyDrawingEvent(state, { type: 'undo' });
  assert.deepEqual(ids(), []);
  assert.deepEqual(applyDrawingEvent(state, { type: 'undo' }).strokes.map((stroke) => stroke.id), ['a', 'b']);
  applyDrawingEvent(state, { type: 'undo' });
  assert.deepEqual(ids(), ['a']);

  applyDrawingEvent(state, { type: 'redo' });
  assert.deepEqual(ids(), ['a', 'b']);
  assert.deepEqual(applyDrawingEvent(state, { type: 'redo' }), { type: 'reset', strokes: [] });
  applyDrawingEvent(state, { type: 'redo' });
  assert.deepEqual(ids(), ['c']);
  assert.equal(applyDrawingEvent(state, { type: 'redo' }), null);
});

test('o histórico de desfazer tem limite, sem perder os traços', () => {
  const state = createDrawingState();
  for (let i = 0; i < MAX_HISTORY + 5; i += 1) drawLine(state, `t${i}`, [[0.5, 0.5]]);
  let steps = 0;
  while (applyDrawingEvent(state, { type: 'undo' })) steps += 1;
  assert.equal(steps, MAX_HISTORY);
  assert.equal(getStrokes(state).length, 5);
  assert.deepEqual(getHistoryStatus(state), { canUndo: false, canRedo: true, canClear: true });
});

test('limpar também encerra um traço que estava no meio', () => {
  const state = createDrawingState();
  applyDrawingEvent(state, { type: 'begin', id: 'meio', point: [0.5, 0.5] });
  assert.deepEqual(applyDrawingEvent(state, { type: 'clear' }), { type: 'reset', strokes: [] });
  assert.equal(applyDrawingEvent(state, { type: 'points', id: 'meio', points: [[0.6, 0.6]] }), null);
});

test('a lista recebida para redesenhar é validada', () => {
  const strokes = normalizeStrokes([
    { id: 'a', tool: { color: '#5aa9ff', size: 0.01 }, points: [[0, 0], [2, 200, 3]] },
    { id: 'vazio', points: [] },
    null,
    'traço'
  ]);
  assert.equal(strokes.length, 1);
  assert.deepEqual(strokes[0].points, [[0, 0, 0.5], [2, BOARD_REACH + 1, 1]]);
  assert.deepEqual(normalizeStrokes('nada'), []);
});

test('um toque sem movimento vira um ponto', () => {
  const context = fakeContext();
  const stroke = { tool: normalizeTool({ size: 0.01 }), points: [[0.5, 0.5, 0.5]] };
  assert.equal(drawStroke(context, stroke, 1000, 500, 0, false), 0, 'só aparece ao levantar a caneta');
  assert.equal(count(context, 'arc'), 0);
  assert.equal(drawStroke(context, stroke, 1000, 500, 0, true), 1);
  const arc = context.calls.find((call) => call[0] === 'arc');
  assert.deepEqual(arc.slice(1, 4), [500, 250, 2.5]);
});

test('o traço é uma fila de cápsulas emendadas, com a espessura mudando aos poucos', () => {
  const tool = normalizeTool({ size: 0.01 });
  const points = [[0.1, 0.1, 0.2], [0.2, 0.3, 0.4], [0.3, 0.2, 0.6], [0.5, 0.5, 0.8], [0.7, 0.4, 1]];
  const whole = getStrokeCapsules({ tool, points }, 1000, 500, 0, true);
  assert.equal(whole.next, points.length);
  assert.ok(whole.capsules.length > points.length, 'cada curva vira várias cápsulas curtas');

  // Começa no primeiro ponto e termina no último, com a espessura de cada um.
  const first = whole.capsules[0];
  const last = whole.capsules.at(-1);
  assert.deepEqual(first.slice(0, 3), [100, 50, widthForPressure(0.01, 0.2) * 500 / 2]);
  assert.ok(Math.abs(last[3] - 700) < 1e-9 && Math.abs(last[4] - 200) < 1e-9);
  assert.ok(Math.abs(last[5] - widthForPressure(0.01, 1) * 500 / 2) < 1e-9);

  // Cada cápsula começa onde a anterior terminou, com o mesmo raio: sem degrau.
  whole.capsules.forEach((capsule, index) => {
    if (index === 0) return;
    const previous = whole.capsules[index - 1];
    assert.deepEqual(capsule.slice(0, 3), previous.slice(3, 6));
  });
  // A pressão só sobe: o raio também, e nunca de uma vez.
  const steps = whole.capsules.map((capsule) => capsule[5] - capsule[2]);
  assert.ok(steps.every((step) => step >= 0 && step < 0.25), `degraus ${Math.max(...steps)}`);
  // Nenhuma cápsula é comprida: a curva não vira uma linha quebrada. Pontos
  // próximos, como os da caneta, dão cápsulas de uns três pixels.
  assert.ok(whole.capsules.every((capsule) => Math.hypot(capsule[3] - capsule[0], capsule[4] - capsule[1]) <= 6));
  const dense = getStrokeCapsules({ tool, points: [[0.1, 0.1, 0.5], [0.104, 0.11, 0.5], [0.109, 0.118, 0.5], [0.115, 0.124, 0.5]] }, 1000, 500, 0, true);
  assert.ok(dense.capsules.every((capsule) => Math.hypot(capsule[3] - capsule[0], capsule[4] - capsule[1]) <= 3.01));

  // Aos poucos, como chega da caneta, dá as mesmas cápsulas.
  const stroke = { tool, points: [points[0]] };
  const partial = [];
  let drawn = 0;
  for (const point of points.slice(1)) {
    stroke.points.push(point);
    const piece = getStrokeCapsules(stroke, 1000, 500, drawn, false);
    partial.push(...piece.capsules);
    drawn = piece.next;
  }
  partial.push(...getStrokeCapsules(stroke, 1000, 500, drawn, true).capsules);
  assert.deepEqual(partial, whole.capsules);
});

test('o traço entra no canvas em preenchimentos únicos, sem pintar pedaço por pedaço', () => {
  const tool = normalizeTool({ size: 0.01 });
  const points = [[0.1, 0.1, 0.5], [0.2, 0.3, 0.5], [0.3, 0.2, 0.5], [0.5, 0.5, 0.5], [0.7, 0.4, 0.5]];
  const context = fakeContext();
  assert.equal(drawStroke(context, { tool, points }, 1000, 500, 0, true), points.length);

  const { capsules } = getStrokeCapsules({ tool, points }, 1000, 500, 0, true);
  // Um círculo no começo e um no fim de cada cápsula; uma faixa por cápsula.
  assert.equal(count(context, 'closePath'), capsules.length);
  // Pintar cada cápsula sozinha somaria as bordas meio transparentes: serrilhado.
  const fills = count(context, 'fill');
  assert.equal(fills, Math.ceil(capsules.length / 96));
  assert.equal(count(context, 'beginPath'), fills);
  assert.equal(count(context, 'arc'), capsules.length + fills);
  // Faixas e círculos no mesmo sentido: sobrepostos, somam em vez de furar.
  const calls = context.calls;
  const start = calls.findIndex((call) => call[0] === 'closePath') - 4;
  const quad = calls.slice(start, start + 4).map((call) => [call[1], call[2]]);
  const area = quad.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = quad[(index + 1) % 4];
    return sum + x * nextY - nextX * y;
  }, 0);
  assert.ok(area > 0, 'a faixa gira no sentido dos círculos');
  assert.ok(calls.filter((call) => call[0] === 'arc').every((call) => call[4] === 0 && call[5] === Math.PI * 2 && call[6] === undefined));
});

test('a pressão da caneta entra suavizada, para a espessura não tremer', () => {
  assert.equal(smoothPressure(null, 0.3), 0.3, 'o primeiro ponto vale como veio');
  assert.equal(smoothPressure(undefined, 7), 1);
  const next = smoothPressure(0.4, 0.8);
  assert.ok(next > 0.4 && next < 0.6, 'cada leitura nova entra só em parte');
  // Uma leitura que oscila em torno de 0,5 quase não mexe na espessura.
  let pressure = 0.5;
  const seen = [];
  for (let index = 0; index < 40; index += 1) {
    pressure = smoothPressure(pressure, index % 2 ? 0.58 : 0.42);
    seen.push(pressure);
  }
  assert.ok(Math.max(...seen) - Math.min(...seen) < 0.08);
  // E chega aonde a mão foi, sem ficar para trás.
  for (let index = 0; index < 12; index += 1) pressure = smoothPressure(pressure, 1);
  assert.ok(pressure > 0.98);
});

test('a borracha apaga em vez de pintar, numa faixa mais larga', () => {
  const pen = fakeContext();
  const eraser = fakeContext();
  const points = [[0.1, 0.1, 0.5], [0.2, 0.2, 0.5]];
  drawStroke(pen, { tool: normalizeTool({ size: 0.01 }), points }, 1000, 1000, 0, true);
  drawStroke(eraser, { tool: normalizeTool({ size: 0.01, eraser: true }), points }, 1000, 1000, 0, true);

  assert.equal(pen.calls.find((call) => call[0] === 'fill')[1], 'source-over');
  assert.equal(eraser.calls.find((call) => call[0] === 'fill')[1], 'destination-out');
  const radius = (context) => context.calls.find((call) => call[0] === 'arc')[3];
  assert.equal(radius(eraser), radius(pen) * ERASER_SCALE);
});

test('a superfície desenha os eventos e redesenha tudo ao mudar de tamanho', () => {
  const canvas = fakeCanvas();
  const surface = createDrawingSurface(canvas);
  surface.resize(960, 540, 2);
  assert.equal(canvas.width, 1920);
  assert.equal(canvas.height, 1080);

  surface.apply({ type: 'begin', id: 'a', tool: { color: COLORS[1] }, point: [0.1, 0.1, 0.5] });
  surface.apply({ type: 'points', id: 'a', points: [[0.2, 0.2, 0.5], [0.3, 0.3, 0.5]] });
  surface.apply({ type: 'end', id: 'a' });
  surface.apply({ type: 'points', id: 'desconhecido', points: [[0.5, 0.5]] });
  assert.equal(surface.count(), 1);
  // Um preenchimento quando o segundo ponto chega e outro ao levantar a caneta.
  assert.equal(count(canvas.context, 'fill'), 2);

  // Redesenhar pinta o traço pronto de uma vez sobre o canvas limpo.
  surface.resize(480, 270, 1);
  assert.equal(count(canvas.context, 'fill'), 3);
  assert.ok(count(canvas.context, 'clearRect') >= 2);

  surface.apply({ type: 'reset', strokes: [] });
  assert.equal(surface.count(), 0);
});

test('a vista do quadro começa mostrando a tela e aceita só valores válidos', () => {
  assert.deepEqual(normalizeView(null), { x: 0, y: 0, zoom: 1 });
  assert.deepEqual(normalizeView({ x: 'a', y: NaN, zoom: -3 }), { x: 0, y: 0, zoom: 1 });
  assert.equal(normalizeView({ zoom: 99 }).zoom, MAX_ZOOM);
  assert.equal(normalizeView({ zoom: 0.01 }).zoom, MIN_ZOOM);
  // Não dá para arrastar para fora do quadro.
  assert.equal(normalizeView({ x: -999 }).x, -BOARD_REACH);
  assert.equal(normalizeView({ x: 999, zoom: 2 }).x, BOARD_REACH + 0.5);
});

test('arrastar move o quadro junto com a mão, com qualquer zoom', () => {
  const view = normalizeView({ x: 0, y: 0, zoom: 2 });
  const [beforeX, beforeY] = screenToBoard(view, 0.5, 0.5);
  // Arrastou um quarto de tela para a direita e para baixo.
  const moved = panView(view, 0.25, 0.25);
  // O ponto do quadro que estava no meio foi parar um quarto de tela adiante.
  assert.deepEqual(screenToBoard(moved, 0.75, 0.75), [beforeX, beforeY]);
  assert.equal(moved.zoom, 2);
});

test('o zoom mantém parado o ponto sob o cursor', () => {
  const view = normalizeView({ x: 0.3, y: -0.2, zoom: 1 });
  const anchor = screenToBoard(view, 0.8, 0.25);
  const closer = zoomViewAt(view, 2, 0.8, 0.25);
  assert.equal(closer.zoom, 2);
  const [x, y] = screenToBoard(closer, 0.8, 0.25);
  assert.ok(Math.abs(x - anchor[0]) < 1e-4 && Math.abs(y - anchor[1]) < 1e-4);
  // Sem cursor, gira em torno do meio da tela.
  const centre = screenToBoard(view, 0.5, 0.5);
  const [cx, cy] = screenToBoard(zoomViewAt(view, 0.5), 0.5, 0.5);
  assert.ok(Math.abs(cx - centre[0]) < 1e-4 && Math.abs(cy - centre[1]) < 1e-4);
  assert.equal(zoomViewAt(view, 50).zoom, MAX_ZOOM);
});

test('mudar a vista não mexe nos traços nem no histórico', () => {
  const state = createDrawingState();
  drawLine(state, 'a', [[0.1, 0.1], [0.2, 0.2]]);
  assert.deepEqual(state.view, { x: 0, y: 0, zoom: 1 });

  const sent = applyDrawingEvent(state, { type: 'view', view: { x: 1.5, y: -2, zoom: 2 } });
  assert.deepEqual(sent, { type: 'view', view: { x: 1.5, y: -2, zoom: 2 } });
  assert.deepEqual(state.view, { x: 1.5, y: -2, zoom: 2 });
  assert.equal(getStrokes(state).length, 1);
  assert.deepEqual(getHistoryStatus(state), { canUndo: true, canRedo: false, canClear: true });

  // A mesma vista de novo não gera evento; uma inválida vira a inicial.
  assert.equal(applyDrawingEvent(state, { type: 'view', view: { x: 1.5, y: -2, zoom: 2 } }), null);
  assert.deepEqual(applyDrawingEvent(state, { type: 'view', view: 'x' }).view, { x: 0, y: 0, zoom: 1 });

  // Um traço feito longe da tela inicial é guardado onde foi feito.
  drawLine(state, 'b', [[3.25, -1.5], [3.5, -1.25]]);
  assert.deepEqual(getStrokes(state)[1].points[0], [3.25, -1.5, 0.5]);
});

test('a superfície desloca e amplia o desenho conforme a vista', () => {
  const canvas = fakeCanvas();
  const surface = createDrawingSurface(canvas);
  surface.resize(960, 540, 2);
  surface.apply({ type: 'begin', id: 'a', tool: { size: 0.0002 }, point: [0.1, 0.1, 0.5] });
  surface.apply({ type: 'points', id: 'a', points: [[0.2, 0.2, 0.5], [0.3, 0.3, 0.5]] });
  surface.apply({ type: 'end', id: 'a' });
  const transforms = () => canvas.context.calls.filter((call) => call[0] === 'setTransform');
  const radii = () => canvas.context.calls.filter((call) => call[0] === 'arc').map((call) => call[3]);
  const fillsDrawn = count(canvas.context, 'fill');
  const firstRadius = radii()[0];

  surface.apply({ type: 'view', view: { x: 0.5, y: 1, zoom: 2 } });
  assert.deepEqual(surface.view(), { x: 0.5, y: 1, zoom: 2 });
  // Densidade 2 × zoom 2, e o canto (0,5; 1) do quadro no canto do canvas.
  assert.deepEqual(transforms().at(-1), ['setTransform', 4, 0, 0, 4, -0.5 * 960 * 4, -1 * 540 * 4]);
  assert.ok(count(canvas.context, 'fill') > fillsDrawn, 'redesenha tudo na vista nova');

  // O traço mais fino tem meio pixel da tela (raio 0,25): com zoom 2, a metade no canvas.
  assert.equal(firstRadius, 0.25);
  assert.equal(radii().at(-1), 0.125);

  // A mesma vista de novo não redesenha.
  const callsBefore = canvas.context.calls.length;
  surface.apply({ type: 'view', view: { x: 0.5, y: 1, zoom: 2 } });
  assert.equal(canvas.context.calls.length, callsBefore);
});

test('os botões de zoom andam no passo escolhido', () => {
  assert.deepEqual([...ZOOM_STEP_CHOICES], [5, 10, 20]);
  assert.equal(normalizeZoomStep('20'), 20);
  assert.equal(normalizeZoomStep(25), DEFAULT_ZOOM_STEP);
  assert.equal(normalizeZoomStep(null), DEFAULT_ZOOM_STEP);

  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, `${value} ≠ ${expected}`);
  near(stepZoom(1, 1, 10), 1.1);
  near(stepZoom(1, -1, 10), 0.9);
  near(stepZoom(1, 1, 5), 1.05);
  near(stepZoom(1, -1, 20), 0.8);
  // De um zoom quebrado (pinça), vai para o múltiplo seguinte do passo.
  near(stepZoom(1.82, 1, 10), 1.9);
  near(stepZoom(1.82, -1, 10), 1.8);
  near(stepZoom(1.82, 1, 20), 2);
  // Ida e volta passam pelos mesmos valores.
  let zoom = 1;
  for (let index = 0; index < 7; index += 1) zoom = stepZoom(zoom, 1, 5);
  near(zoom, 1.35);
  for (let index = 0; index < 7; index += 1) zoom = stepZoom(zoom, -1, 5);
  near(zoom, 1);
  // Não passa dos limites.
  assert.equal(stepZoom(MAX_ZOOM, 1, 10), MAX_ZOOM);
  assert.equal(stepZoom(MIN_ZOOM, -1, 10), MIN_ZOOM);
  near(stepZoom(MIN_ZOOM, 1, 20), 0.4);
  assert.equal(stepZoom(0.4, -1, 20), MIN_ZOOM);
});

test('a imagem salva de um quadro nunca é menor que uma tela', () => {
  const home = { x0: 0, y0: 0, x1: 1, y1: 1 };
  assert.deepEqual(getBoardImageArea(null), home);
  // Um desenho pequeno dentro da tela sai enquadrado como ela.
  assert.deepEqual(getBoardImageArea({ x0: 0.4, y0: 0.45, x1: 0.5, y1: 0.55 }), home);

  // Estreito e comprido para baixo: a largura continua de uma tela, a altura cresce.
  const tall = getBoardImageArea({ x0: 0.4, y0: 0.2, x1: 0.5, y1: 3 });
  assert.deepEqual([tall.x0, tall.x1], [0, 1]);
  assert.ok(tall.y0 < 0.2 && tall.y1 > 3, 'entra inteiro, com margem');

  // Pequeno e fora da tela inicial: uma tela inteira em volta dele.
  const away = getBoardImageArea({ x0: 2.4, y0: -1.3, x1: 2.5, y1: -1.2 });
  assert.ok(Math.abs((away.x1 - away.x0) - 1) < 1e-9 && Math.abs((away.y1 - away.y0) - 1) < 1e-9);
  assert.ok(Math.abs((away.x0 + away.x1) / 2 - 2.45) < 1e-9 && Math.abs((away.y0 + away.y1) / 2 + 1.25) < 1e-9);

  // Grande: cresce com o desenho.
  const wide = getBoardImageArea({ x0: -2, y0: 0.1, x1: 3, y1: 0.9 });
  assert.ok(wide.x1 - wide.x0 > 5 && wide.x0 < -2 && wide.x1 > 3);
  assert.deepEqual([wide.y0, wide.y1], [0, 1]);
});

test('numa tela comum o canvas é desenhado com o dobro da resolução', () => {
  assert.equal(getCanvasDensity(1920, 1080, 1), 2);
  assert.equal(getCanvasDensity(2560, 1440, 1), 2);
  // Tela que já tem o dobro de pixels fica como está.
  assert.equal(getCanvasDensity(960, 540, 2), 2);
  assert.equal(getCanvasDensity(1512, 982, 3), 3);
  // Tela comum muito grande: não dobra, para não gastar memória.
  assert.equal(getCanvasDensity(3840, 2160, 1), 1);
  assert.equal(getCanvasDensity(1920, 1080, undefined), 2);
});

test('a prancheta trava a tela de trás e escolhe o passo do zoom', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const pad = read('desenho/prancheta.html');
  const layer = read('desenho/camada.html');
  const main = read('desenho/desenho.js');
  const app = read('main.js');
  const camera = read('camera/flutuante.js');

  for (const id of ['pad-lock', 'pad-options-toggle', 'pad-options']) {
    assert.ok(pad.includes(`id="${id}"`), `falta ${id} na prancheta`);
  }
  // A trava: a camada do desenho passa a segurar os cliques.
  assert.match(pad, /sendDrawingPadEvent\(\{ type: 'lock', locked: screenLocked \}\)/);
  assert.match(main, /if \(raw && raw\.type === 'lock'\) \{/);
  // (No Live Bunker707 a trava tem saídas de emergência: só segura com a prancheta à vista e nunca na barra de menus.)
  assert.match(main, /const ignore = !isLockHolding\(\) \|\| containsPoint\(getCameraBounds\(\), point\) \|\| containsPoint\(getMenuBarStrip\(\), point\);/);
  assert.match(main, /layerWindow\.setIgnoreMouseEvents\(ignore\)/);
  // A câmera fica de fora da trava: a camada confere o cursor enquanto a trava
  // está ligada, e só então; a janela escondida não conta.
  assert.match(main, /if \(holding && !lockHoleTimer\) \{\s+lockHoleTimer = setInterval\(updateLockHole, LOCK_HOLE_POLL_MS\);/);
  assert.match(main, /\} else if \(!holding && lockHoleTimer\) \{\s+clearInterval\(lockHoleTimer\);/);
  assert.match(app, /getCameraBounds: \(\) => flutuante\.getBounds\(\)/);
  // Escondida por uma cena, a camera nao tem lugar na tela.
  assert.match(camera, /function getBounds\(\) \{\s+return isBubbleOpen\(\) && !bubbleHidden \? webcamBubbleWindow\.getBounds\(\) : null;/);
  // Fechada a câmera, a trava não fica para a próxima vez sem a prancheta pedir.
  // No Live Bunker707 o desfoque de cada quadro vai embora junto com os quadros.
  assert.match(main, /boardSet = createBoardSet\(\);\s+boardLooks = new WeakMap\(\);\s+settledBoards = new WeakSet\(\);\s+\/\/.*\s+screenLocked = false;/);

  // O passo do zoom vale para os botões e para ⌘+ e ⌘−.
  assert.match(pad, /drawing\.stepZoom\(view\.zoom, direction, zoomStep\)/);
  assert.match(pad, /drawing\.ZOOM_STEP_CHOICES\.map\(/);
  // A imagem salva e o traço liso usam as regras compartilhadas.
  assert.match(pad, /drawing\.getBoardImageArea\(drawing\.getStrokesBounds\(strokes, aspect\)\)/);
  assert.match(pad, /stroke\.pressure = stroke\.steady \? 0\.5 : drawing\.smoothPressure\(stroke\.pressure, point\[2\]\)/);
  assert.match(pad, /drawing\.getCanvasDensity\(width, height, window\.devicePixelRatio \|\| 1\)/);
  assert.match(layer, /getCanvasDensity\(window\.innerWidth, window\.innerHeight, window\.devicePixelRatio \|\| 1\)/);
});

test('a prancheta tem mãozinha e zoom, e a vista chega à camada da gravação', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const pad = read('desenho/prancheta.html');
  const main = read('desenho/desenho.js');

  for (const id of ['pad-hand', 'pad-zoom-out', 'pad-zoom-reset', 'pad-zoom-in']) {
    assert.ok(pad.includes(`id="${id}"`), `falta ${id} na prancheta`);
  }
  // Espaço segurado e o botão da caneta (meio ou direito) arrastam o quadro.
  assert.match(pad, /event\.code === 'Space'/);
  assert.match(pad, /HAND_BUTTONS = \[1, 2\]/);
  // A caneta risca no quadro, não na tela, e a espessura vale na tela.
  assert.match(pad, /drawing\.screenToBoard\(view, screenX, screenY\)/);
  assert.match(pad, /size: tool\.size \/ view\.zoom/);
  assert.match(pad, /sendDrawingPadEvent\(\{ type: 'view', view \}\)/);
  // Quem abre depois (a camada, a prancheta recarregada) recebe a vista atual.
  assert.match(main, /type: 'view', view: board\.view/);
});

test('cada quadro guarda o próprio desenho, histórico e vista', () => {
  const set = createBoardSet();
  assert.deepEqual(getBoardStatus(set), { index: 0, count: 1, canAdd: true, canRemove: false, canRestore: false });

  drawLine(getBoard(set), 'a', [[0.1, 0.1], [0.2, 0.2]]);
  applyDrawingEvent(getBoard(set), { type: 'view', view: { x: 2, y: 0, zoom: 2 } });

  assert.equal(applyBoardEvent(set, { type: 'board', action: 'new' }), true);
  assert.deepEqual(getBoardStatus(set), { index: 1, count: 2, canAdd: true, canRemove: true, canRestore: false });
  assert.equal(getStrokes(getBoard(set)).length, 0, 'o quadro novo começa vazio');
  assert.deepEqual(getBoard(set).view, { x: 0, y: 0, zoom: 1 });
  drawLine(getBoard(set), 'b', [[0.5, 0.5], [0.6, 0.6]]);
  drawLine(getBoard(set), 'c', [[0.7, 0.7], [0.8, 0.8]]);

  // Voltar ao primeiro: o desenho, o desfazer e a vista dele continuam lá.
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'prev' }), true);
  assert.equal(getStrokes(getBoard(set)).length, 1);
  assert.deepEqual(getBoard(set).view, { x: 2, y: 0, zoom: 2 });
  assert.equal(getHistoryStatus(getBoard(set)).canUndo, true);
  applyDrawingEvent(getBoard(set), { type: 'undo' });
  assert.equal(getStrokes(getBoard(set)).length, 0);
  assert.equal(getStrokes(set.boards[1]).length, 2, 'desfazer num quadro não mexe no outro');

  // Não há quadro antes do primeiro nem depois do último.
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'prev' }), false);
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'go', index: 1 }), true);
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'next' }), false);
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'go', index: 7 }), false);
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'explodir' }), false);
  assert.equal(applyBoardEvent(set, { type: 'clear' }), false);
});

test('sair de um quadro no meio do traço deixa o traço pronto nele', () => {
  const set = createBoardSet();
  applyDrawingEvent(getBoard(set), { type: 'begin', id: 'a', point: [0.1, 0.1] });
  applyDrawingEvent(getBoard(set), { type: 'points', id: 'a', points: [[0.2, 0.2]] });
  applyBoardEvent(set, { type: 'board', action: 'new' });
  assert.equal(set.boards[0].active.size, 0);
  assert.equal(set.boards[0].strokes.length, 1);
  assert.equal(getHistoryStatus(set.boards[0]).canUndo, true);
});

test('apagar um quadro leva o desenho junto, e dá para trazer de volta', () => {
  const set = createBoardSet();
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'remove' }), false, 'o único quadro fica');
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'restore' }), false, 'nada foi apagado ainda');

  drawLine(getBoard(set), 'a', [[0.1, 0.1], [0.2, 0.2]]);
  applyBoardEvent(set, { type: 'board', action: 'new' });
  drawLine(getBoard(set), 'b', [[0.3, 0.3], [0.4, 0.4]]);
  applyDrawingEvent(getBoard(set), { type: 'view', view: { x: 1, y: 1, zoom: 2 } });
  applyBoardEvent(set, { type: 'board', action: 'new' });
  drawLine(getBoard(set), 'c', [[0.5, 0.5], [0.6, 0.6]]);

  // Apaga o do meio, com desenho: o seguinte ocupa o lugar dele.
  applyBoardEvent(set, { type: 'board', action: 'prev' });
  assert.equal(getBoardStatus(set).canRemove, true);
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'remove' }), true);
  assert.deepEqual(getBoardStatus(set), { index: 1, count: 2, canAdd: true, canRemove: true, canRestore: true });
  assert.equal(getStrokes(getBoard(set))[0].id, 'c');

  // Desfazer: volta ao mesmo lugar, com o desenho, a vista e o histórico.
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'restore' }), true);
  assert.deepEqual(getBoardStatus(set), { index: 1, count: 3, canAdd: true, canRemove: true, canRestore: false });
  assert.equal(getStrokes(getBoard(set))[0].id, 'b');
  assert.deepEqual(getBoard(set).view, { x: 1, y: 1, zoom: 2 });
  assert.equal(getHistoryStatus(getBoard(set)).canUndo, true);
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'restore' }), false, 'só volta uma vez');

  // Apagar o último da fila cai no anterior; o apagado volta para o fim.
  applyBoardEvent(set, { type: 'board', action: 'go', index: 2 });
  applyBoardEvent(set, { type: 'board', action: 'remove' });
  assert.equal(getBoardStatus(set).index, 1);
  applyBoardEvent(set, { type: 'board', action: 'remove' });
  assert.equal(getBoardStatus(set).count, 1);
  assert.equal(getBoardStatus(set).canRemove, false, 'sobrou um só');
  // Só o último apagado fica guardado.
  applyBoardEvent(set, { type: 'board', action: 'restore' });
  assert.equal(getStrokes(getBoard(set))[0].id, 'b');
  assert.equal(getBoardStatus(set).count, 2);
});

test('apagar no meio do traço guarda o traço no quadro apagado, e há limite de quadros', () => {
  const set = createBoardSet();
  applyBoardEvent(set, { type: 'board', action: 'new' });
  applyDrawingEvent(getBoard(set), { type: 'begin', id: 'a', point: [0.1, 0.1] });
  applyBoardEvent(set, { type: 'board', action: 'remove' });
  assert.equal(set.removed.board.strokes.length, 1);
  assert.equal(set.removed.board.active.size, 0);

  while (applyBoardEvent(set, { type: 'board', action: 'new' })) { /* enche */ }
  assert.equal(set.boards.length, MAX_BOARDS);
  assert.equal(getBoardStatus(set).canAdd, false);
  assert.equal(getBoardStatus(set).canRestore, false, 'sem lugar para o quadro voltar');
  assert.equal(applyBoardEvent(set, { type: 'board', action: 'restore' }), false);
  assert.equal(addBoard(set, null), false);
});

test('um quadro salvo volta igual, e arquivo estranho é recusado', () => {
  const state = createDrawingState();
  drawLine(state, 'a', [[0.1, 0.1, 0.3], [3.2, -1.2, 0.9]], { color: COLORS[2], size: SIZES[2] });
  applyDrawingEvent(state, { type: 'begin', id: 'b', tool: { eraser: true }, point: [0.5, 0.5] });
  applyDrawingEvent(state, { type: 'view', view: { x: 1, y: -0.5, zoom: 1.5 } });

  const saved = JSON.parse(JSON.stringify(serializeBoard(state)));
  assert.equal(saved.format, 'clacut-quadro');
  assert.equal(saved.strokes.length, 2, 'o traço em andamento também é salvo');

  const opened = parseBoard(saved);
  assert.deepEqual(getStrokes(opened), getStrokes(state));
  assert.deepEqual(opened.view, { x: 1, y: -0.5, zoom: 1.5 });
  // Abre sem histórico: o que veio do arquivo não se desfaz, mas dá para limpar.
  assert.deepEqual(getHistoryStatus(opened), { canUndo: false, canRedo: false, canClear: true });

  assert.equal(parseBoard(null), null);
  assert.equal(parseBoard({ format: 'outro', strokes: [] }), null);
  assert.equal(parseBoard({ format: 'clacut-quadro' }), null);
  // Conteúdo inválido dentro de um arquivo válido é descartado, não desenhado.
  const dirty = parseBoard({ format: 'clacut-quadro', view: { zoom: 900 }, strokes: [{ tool: { color: 'url(x)' }, points: [[0.1, 'x'], [0.2, 0.2]] }, 7] });
  assert.equal(dirty.strokes.length, 1);
  assert.equal(dirty.strokes[0].tool.color, COLORS[0]);
  assert.equal(dirty.view.zoom, MAX_ZOOM);

  const set = createBoardSet();
  assert.equal(addBoard(set, opened), true);
  assert.equal(set.index, 1);
  assert.equal(getStrokes(getBoard(set)).length, 2);
});

test('a área ocupada pelos traços considera a espessura e ignora a borracha', () => {
  assert.equal(getStrokesBounds([]), null);
  assert.equal(getStrokesBounds([{ tool: { eraser: true, size: 0.01 }, points: [[5, 5, 0.5]] }]), null);
  const bounds = getStrokesBounds([
    { tool: { eraser: false, size: 0.01 }, points: [[0.2, 0.3, 0.5], [1.4, -0.6, 0.5]] },
    { tool: { eraser: true, size: 0.01 }, points: [[9, 9, 0.5]] }
  ], 2);
  const halfY = widthForPressure(0.01, 1) / 2;
  assert.ok(Math.abs(bounds.y0 - (-0.6 - halfY)) < 1e-9 && Math.abs(bounds.y1 - (0.3 + halfY)) < 1e-9);
  assert.ok(Math.abs(bounds.x0 - (0.2 - halfY / 2)) < 1e-9 && Math.abs(bounds.x1 - (1.4 + halfY / 2)) < 1e-9);
});

test('a prancheta troca de quadro, salva e abre; o processo principal guarda só na pasta dos quadros', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const pad = read('desenho/prancheta.html');
  const main = read('desenho/desenho.js');
  const preload = read('desenho/desenho-preload.js');

  for (const id of ['pad-board-prev', 'pad-board-label', 'pad-board-next', 'pad-board-new', 'pad-board-remove', 'pad-save', 'pad-open', 'pad-library', 'pad-notice']) {
    assert.ok(pad.includes(`id="${id}"`), `falta ${id} na prancheta`);
  }
  assert.match(pad, /sendDrawingPadEvent\(\{ type: 'board', action \}\)/);
  // Apagar um quadro oferece desfazer; "Limpar tudo" só limpa.
  assert.match(pad, /sendBoard\('remove'\);\s+notice\(`Quadro \$\{number\} apagado`, \{ label: 'Desfazer', run: \(\) => sendBoard\('restore'\) \}/);
  assert.match(pad, /clearButton\.onclick = \(\) => sendCommand\('clear'\);/);
  // A borracha não pode furar o fundo da imagem salva.
  assert.match(pad, /context\.drawImage\(inkCanvas, 0, 0\)/);

  for (const [method, channel] of [['saveDrawingBoard', 'drawing:padSave'], ['listDrawingBoards', 'drawing:padList'], ['openDrawingBoard', 'drawing:padOpen']]) {
    assert.ok(preload.includes(`${method}:`) && preload.includes(`"${channel}"`), `falta ${method} no preload`);
    assert.ok(main.includes(`ipcMain.handle('${channel}'`), `falta ${channel} no processo principal`);
  }
  // Só a prancheta salva e abre, só arquivos de quadro, só pelo nome (sem caminho).
  assert.equal((main.match(/if \(!isFromPad\(event\)\) return null;/g) || []).length, 3);
  assert.match(main, /path\.basename\(file\) !== file/);
  assert.match(main, /subarray\(0, 8\)\.equals\(PNG_SIGNATURE\)/);
  // No Live Bunker707 a troca passa por changeBoard, que avisa as janelas e traz o desfoque do quadro que entra.
  assert.match(main, /changeBoard\(\(\) => applyBoardEvent\(boardSet, raw\)\);/);
  assert.match(main, /if \(!change\(\)\) return false;\s+const after = getBoard\(boardSet\);\s+broadcastBoard\(\);/);
});

test('expõe a mesma API como script do renderer', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');

  const source = fs.readFileSync(path.join(__dirname, '..', 'desenho', 'scene-drawing.js'), 'utf8');
  const context = { globalThis: {} };
  vm.runInNewContext(source, context);

  const api = context.globalThis.SceneDrawing;
  assert.equal(typeof api.createDrawingSurface, 'function');
  assert.equal(api.COLORS.length, COLORS.length);
});

// ─── Formas, tracejado e marca-texto ───

const SCREEN = [1920, 1080];
const shape = (kind, extra = {}, points = [[0.1, 0.2, 0.5], [0.5, 0.6, 0.5]]) => ({
  id: 's',
  tool: normalizeTool({ kind, size: SIZES[1], ...extra }),
  points
});
const capsulesOf = (stroke) => getStrokeCapsules(stroke, ...SCREEN).capsules;
const lengthOf = (capsules) => capsules.reduce((sum, c) => sum + Math.hypot(c[3] - c[0], c[4] - c[1]), 0);
/** Em quantos pedaços separados as cápsulas se dividem. */
const piecesOf = (capsules) => capsules.filter((c, i) => i === 0 || c[0] !== capsules[i - 1][3] || c[1] !== capsules[i - 1][4]).length;

test('a borracha é sempre um risco livre e só a caneta contínua é desenhada aos poucos', () => {
  assert.equal(getToolKind(normalizeTool({ kind: 'rect' })), 'rect');
  assert.equal(getToolKind(normalizeTool({ kind: 'rect', eraser: true })), 'pen');
  assert.equal(isShapeTool(normalizeTool({ kind: 'arrow' })), true);
  assert.equal(isShapeTool(normalizeTool({ kind: 'marker' })), false);
  assert.equal(isShapeTool(normalizeTool({ kind: 'ellipse', eraser: true })), false);

  assert.equal(isIncrementalTool(normalizeTool(null)), true);
  assert.equal(isIncrementalTool(normalizeTool({ eraser: true, kind: 'rect', dash: 'dot' })), true);
  assert.equal(isIncrementalTool(normalizeTool({ dash: 'long' })), false);
  assert.equal(isIncrementalTool(normalizeTool({ kind: 'marker' })), false);
  assert.equal(isIncrementalTool(normalizeTool({ kind: 'line' })), false);
});

test('uma forma guarda só onde começou e onde a caneta está', () => {
  const state = createDrawingState();
  applyDrawingEvent(state, { type: 'begin', id: 'f', tool: { kind: 'rect' }, point: [0.1, 0.1, 0.5] });
  const first = applyDrawingEvent(state, { type: 'points', id: 'f', points: [[0.2, 0.2], [0.3, 0.25], [0.4, 0.3]] });
  // Só o último ponto segue para a camada: é o fim da forma.
  assert.deepEqual(first.points, [[0.4, 0.3, 0.5]]);
  applyDrawingEvent(state, { type: 'points', id: 'f', points: [[0.6, 0.7]] });
  applyDrawingEvent(state, { type: 'end', id: 'f' });
  assert.deepEqual(getStrokes(state)[0].points, [[0.1, 0.1, 0.5], [0.6, 0.7, 0.5]]);

  // A borracha com uma forma escolhida continua acumulando pontos.
  applyDrawingEvent(state, { type: 'begin', id: 'e', tool: { kind: 'rect', eraser: true }, point: [0.1, 0.1] });
  applyDrawingEvent(state, { type: 'points', id: 'e', points: [[0.2, 0.2], [0.3, 0.3]] });
  assert.equal(state.active.get('e').points.length, 3);

  // Um quadro aberto do computador com pontos a mais numa forma fica com dois.
  const [loaded] = normalizeStrokes([{ id: 'x', tool: { kind: 'line' }, points: [[0, 0], [0.5, 0.5], [1, 0]] }]);
  assert.deepEqual(loaded.points, [[0, 0, 0.5], [1, 0, 0.5]]);

  const saved = parseBoard(JSON.parse(JSON.stringify(serializeBoard(state))));
  assert.equal(getStrokes(saved)[0].tool.kind, 'rect');
});

test('quadrado e círculo saem iguais na tela, e a linha travada anda de 45 em 45 graus', () => {
  const aspect = 16 / 9;
  const start = [0.2, 0.2, 0.5];
  const square = constrainShapePoint('rect', start, [0.5, 0.3, 0.5], aspect);
  // Mesmo tamanho em pixels: em x, uma unidade do quadro vale `aspect` vezes mais.
  assert.ok(Math.abs((square[0] - start[0]) * aspect - (square[1] - start[1])) < 1e-9);
  assert.ok(Math.abs(square[0] - 0.5) < 1e-9);
  // Para cima e para a esquerda também.
  const back = constrainShapePoint('ellipse', start, [0.1, 0.05, 0.5], aspect);
  assert.ok(back[0] < start[0] && back[1] < start[1]);
  assert.ok(Math.abs((start[0] - back[0]) * aspect - (start[1] - back[1])) < 1e-9);

  const flat = constrainShapePoint('line', start, [0.6, 0.23, 0.5], aspect);
  assert.ok(Math.abs(flat[1] - start[1]) < 1e-9 && flat[0] > 0.59);
  const diagonal = constrainShapePoint('arrow', start, [0.4, 0.5, 0.5], aspect);
  assert.ok(Math.abs((diagonal[0] - start[0]) * aspect - (diagonal[1] - start[1])) < 1e-9);
  // A caneta não tem o que travar.
  assert.deepEqual(constrainShapePoint('pen', start, [0.6, 0.23, 0.5], aspect), [0.6, 0.23, 0.5]);
});

test('cada forma vira o contorno certo, com a largura fixa', () => {
  const [w, h] = SCREEN;
  const r = (SIZES[1] * h) / 2;

  const line = capsulesOf(shape('line'));
  assert.deepEqual(line, [[0.1 * w, 0.2 * h, r, 0.5 * w, 0.6 * h, r]]);
  // A pressão não muda a largura de uma forma.
  assert.deepEqual(capsulesOf(shape('line', {}, [[0.1, 0.2, 1], [0.5, 0.6, 0.1]])), line);

  const rect = capsulesOf(shape('rect'));
  assert.equal(rect.length, 4);
  assert.equal(piecesOf(rect), 1);
  assert.deepEqual([rect[3][3], rect[3][4]], [rect[0][0], rect[0][1]]);
  assert.ok(Math.abs(lengthOf(rect) - 2 * (0.4 * w + 0.4 * h)) < 1e-6);

  const ellipse = capsulesOf(shape('ellipse'));
  assert.ok(ellipse.length >= 24);
  assert.equal(piecesOf(ellipse), 1);
  // Todos os pontos ficam em cima da elipse inscrita no retângulo.
  for (const [x, y] of ellipse) {
    const value = ((x - 0.3 * w) / (0.2 * w)) ** 2 + ((y - 0.4 * h) / (0.2 * h)) ** 2;
    assert.ok(Math.abs(value - 1) < 1e-9);
  }

  // Seta: a linha e as duas abas da ponta, que saem do fim dela.
  const arrow = capsulesOf(shape('arrow'));
  assert.equal(arrow.length, 3);
  assert.deepEqual(arrow[0], line[0]);
  assert.deepEqual([arrow[1][3], arrow[1][4]], [0.5 * w, 0.6 * h]);
  assert.deepEqual([arrow[2][0], arrow[2][1]], [0.5 * w, 0.6 * h]);
  const wing = Math.hypot(arrow[1][3] - arrow[1][0], arrow[1][4] - arrow[1][1]);
  assert.ok(wing > 4 * r && wing < lengthOf(line) / 2);
  // Uma seta curta não ganha uma ponta maior que ela.
  const short = capsulesOf(shape('arrow', {}, [[0.1, 0.2, 0.5], [0.11, 0.2, 0.5]]));
  assert.ok(Math.hypot(short[1][3] - short[1][0], short[1][4] - short[1][1]) <= 0.005 * w + 1e-9);

  // Um toque sem arrastar vira um ponto.
  assert.deepEqual(capsulesOf(shape('rect', {}, [[0.3, 0.3, 0.5]])), [[0.3 * w, 0.3 * h, r, 0.3 * w, 0.3 * h, r]]);
});

test('o tracejado corta o traço em pedaços, sem mudar por onde ele passa', () => {
  const [w, h] = SCREEN;
  const solid = capsulesOf(shape('line'));
  const long = capsulesOf(shape('line', { dash: 'long' }));
  const short = capsulesOf(shape('line', { dash: 'short' }));
  const dots = capsulesOf(shape('line', { dash: 'dot' }));

  // Mais tracejado = mais pedaços, e todos menos compridos que o traço inteiro.
  assert.ok(piecesOf(long) > 3);
  assert.ok(piecesOf(short) > piecesOf(long));
  assert.ok(lengthOf(long) < lengthOf(solid) && lengthOf(short) < lengthOf(long));
  // Pontilhado: cada pedaço é um ponto.
  assert.ok(dots.length > piecesOf(short));
  assert.ok(dots.every((c) => c[0] === c[3] && c[1] === c[4]));
  // Um trecho reto começa e termina desenhado.
  for (const dashed of [long, short, dots]) {
    const last = dashed[dashed.length - 1];
    assert.ok(Math.hypot(dashed[0][0] - 0.1 * w, dashed[0][1] - 0.2 * h) < 1e-6);
    assert.ok(Math.hypot(last[3] - 0.5 * w, last[4] - 0.6 * h) < 1e-6);
  }

  // No retângulo cada lado se ajusta sozinho: os quatro cantos ficam desenhados.
  const rect = capsulesOf(shape('rect', { dash: 'long' }));
  for (const [x, y] of [[0.1, 0.2], [0.5, 0.2], [0.5, 0.6], [0.1, 0.6]]) {
    assert.ok(rect.some((c) => Math.hypot(c[0] - x * w, c[1] - y * h) < 1e-6), `canto ${x},${y} sem traço`);
  }
  // A ponta da seta fica inteira com a linha tracejada.
  const arrow = capsulesOf(shape('arrow', { dash: 'short' }));
  const head = capsulesOf(shape('arrow')).slice(1);
  assert.deepEqual(arrow.slice(-2), head);

  // Risco à mão: o padrão segue o traço, e os pedaços ficam em cima dele.
  const points = Array.from({ length: 60 }, (_, i) => [0.1 + i * 0.01, 0.5 + Math.sin(i / 6) * 0.05, 0.5]);
  const free = { id: 'm', tool: normalizeTool({ dash: 'long', size: SIZES[1] }), points };
  const plain = getStrokeCapsules({ ...free, tool: normalizeTool({ size: SIZES[1] }) }, ...SCREEN).capsules;
  const dashed = getStrokeCapsules(free, ...SCREEN);
  assert.equal(dashed.next, points.length);
  assert.ok(piecesOf(dashed.capsules) > 5);
  assert.ok(lengthOf(dashed.capsules) > lengthOf(plain) * 0.3 && lengthOf(dashed.capsules) < lengthOf(plain) * 0.7);

  // A função que corta respeita os três ajustes.
  const straight = [[0, 0, 2, 100, 0, 2]];
  assert.deepEqual(dashCapsules(straight, 0, 0, 'free'), straight);
  const fitted = dashCapsules(straight, 10, 10, 'fit');
  assert.equal(fitted.length, 6);
  assert.ok(Math.abs(fitted[5][3] - 100) < 1e-9 && fitted[0][0] === 0);
  // Curto demais para dois traços: fica inteiro.
  assert.deepEqual(dashCapsules([[0, 0, 2, 12, 0, 2]], 10, 10, 'fit'), [[0, 0, 2, 12, 0, 2]]);
  const closed = dashCapsules(straight, 10, 10, 'closed');
  assert.equal(closed.length, 5);
  assert.ok(Math.abs(closed[4][3] - 90) < 1e-9);
});

test('o marca-texto é largo, sem pressão e pintado de uma vez, meio transparente', () => {
  const [w, h] = SCREEN;
  const points = Array.from({ length: 300 }, (_, i) => [0.1 + i * 0.002, 0.5, i % 2 ? 0.9 : 0.1]);
  const marker = { id: 'm', tool: normalizeTool({ kind: 'marker', size: SIZES[1] }), points };
  const capsules = getStrokeCapsules(marker, w, h).capsules;
  assert.ok(capsules.every((c) => Math.abs(c[2] - (SIZES[1] * MARKER_SCALE * h) / 2) < 1e-9));

  const context = fakeContext();
  drawStroke(context, marker, w, h);
  // Um preenchimento só, por mais comprido que o traço seja.
  assert.ok(capsules.length > 96);
  assert.equal(count(context, 'fill'), 1);
  assert.deepEqual(context.alphas, [MARKER_ALPHA]);

  // A caneta continua opaca.
  const pen = fakeContext();
  drawStroke(pen, { ...marker, tool: normalizeTool({ size: SIZES[1] }) }, w, h);
  assert.ok(pen.alphas.every((alpha) => alpha === 1));

  // E a área do desenho conta com a largura da faixa.
  const bounds = getStrokesBounds([marker], 16 / 9);
  assert.ok(Math.abs(bounds.y1 - (0.5 + (SIZES[1] * MARKER_SCALE) / 2)) < 1e-9);
});

test('a forma preenchida pinta o miolo e depois o contorno', () => {
  const outline = fakeContext();
  drawStroke(outline, shape('rect'), ...SCREEN);
  assert.equal(count(outline, 'fill'), 1);

  const filled = fakeContext();
  drawStroke(filled, shape('rect', { fill: true }), ...SCREEN);
  assert.equal(count(filled, 'fill'), 2);
  // O miolo é o primeiro caminho: os quatro cantos, sem círculos.
  const firstFill = filled.calls.findIndex((call) => call[0] === 'fill');
  const core = filled.calls.slice(0, firstFill);
  assert.equal(core.filter((call) => call[0] === 'arc').length, 0);
  assert.deepEqual(core.filter((call) => call[0] === 'moveTo' || call[0] === 'lineTo').map((call) => [call[1], call[2]]), [
    [0.1 * 1920, 0.2 * 1080], [0.5 * 1920, 0.2 * 1080], [0.5 * 1920, 0.6 * 1080], [0.1 * 1920, 0.6 * 1080]
  ]);

  /** O primeiro caminho pintado tem círculos? (o contorno tem, o miolo não) */
  const startsWithOutline = (context) => context.calls
    .slice(0, context.calls.findIndex((call) => call[0] === 'fill'))
    .some((call) => call[0] === 'arc');
  const plainEllipse = fakeContext();
  drawStroke(plainEllipse, shape('ellipse'), ...SCREEN);
  const ellipse = fakeContext();
  drawStroke(ellipse, shape('ellipse', { fill: true }), ...SCREEN);
  assert.equal(count(ellipse, 'fill'), count(plainEllipse, 'fill') + 1);
  assert.equal(startsWithOutline(ellipse), false);
  // Linha e seta não têm o que preencher, e a borracha não preenche.
  for (const tool of [{ kind: 'line', fill: true }, { kind: 'arrow', fill: true }, { kind: 'rect', fill: true, eraser: true }]) {
    const context = fakeContext();
    drawStroke(context, shape(tool.kind, tool), ...SCREEN);
    assert.equal(startsWithOutline(context), true);
  }
});

test('a forma em andamento é refeita num canvas à parte e passa ao principal quando termina', () => {
  const canvas = fakeCanvas();
  const live = fakeCanvas();
  const surface = createDrawingSurface(canvas, live);
  surface.resize(960, 540, 2);
  assert.deepEqual([live.width, live.height], [1920, 1080]);
  const mainFills = () => count(canvas.context, 'fill');
  const liveFills = () => count(live.context, 'fill');
  const liveClears = () => count(live.context, 'clearRect');

  surface.apply({ type: 'begin', id: 'r', tool: { kind: 'rect' }, point: [0.1, 0.1, 0.5] });
  surface.apply({ type: 'points', id: 'r', points: [[0.3, 0.3, 0.5]] });
  surface.apply({ type: 'points', id: 'r', points: [[0.5, 0.4, 0.5]] });
  // A prévia vai só no canvas de cima, apagado e refeito a cada ponto.
  assert.equal(mainFills(), 0);
  assert.equal(liveFills(), 3);
  assert.ok(liveClears() >= 3);
  assert.deepEqual(surface.strokes()[0].points, [[0.1, 0.1, 0.5], [0.5, 0.4, 0.5]]);

  const clearsBefore = liveClears();
  surface.apply({ type: 'end', id: 'r' });
  assert.equal(mainFills(), 1);
  assert.equal(liveFills(), 3);
  assert.equal(liveClears(), clearsBefore + 1);

  // A caneta contínua continua direto no canvas principal, aos poucos.
  surface.apply({ type: 'begin', id: 'p', tool: {}, point: [0.1, 0.1, 0.5] });
  surface.apply({ type: 'points', id: 'p', points: [[0.2, 0.2, 0.5], [0.3, 0.3, 0.5]] });
  surface.apply({ type: 'end', id: 'p' });
  assert.equal(mainFills(), 3);
  assert.equal(liveFills(), 3);

  // Sem o canvas extra (como nos testes antigos), o principal é refeito inteiro.
  const alone = fakeCanvas();
  const single = createDrawingSurface(alone);
  single.resize(960, 540, 1);
  single.apply({ type: 'begin', id: 'r', tool: { kind: 'ellipse' }, point: [0.1, 0.1, 0.5] });
  single.apply({ type: 'points', id: 'r', points: [[0.3, 0.3, 0.5]] });
  const before = count(alone.context, 'fill');
  single.apply({ type: 'end', id: 'r' });
  assert.ok(before >= 2);
  assert.equal(count(alone.context, 'fill'), before);
  assert.equal(single.count(), 1);
});

test('a prancheta tem lápis, cores e espessuras em cima, e a mãozinha e o dedo embaixo', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const pad = read('desenho/prancheta.html');
  const layer = read('desenho/camada.html');

  const inOrder = (items) => {
    const at = items.map((item) => pad.indexOf(item));
    return at.every((value, i) => value > 0 && (i === 0 || value > at[i - 1]));
  };
  // Em cima: o lápis e a setinha dele, as cores e a setinha delas, as espessuras.
  assert.ok(inOrder([
    'id="pad-bar"', 'id="pad-draw"', 'id="pad-tools-toggle"', 'id="pad-colors"',
    'id="pad-palette-toggle"', 'id="pad-sizes"', 'id="pad-eraser"', 'id="pad-nav"'
  ]));
  // Embaixo: a mãozinha e o dedo, lado a lado, antes do cadeado. O lápis saiu de lá.
  assert.ok(inOrder(['id="pad-nav"', 'id="pad-hand"', 'id="pad-move"', 'id="pad-lock"']));
  // A setinha do lápis abre o que não cabe na barra: formas, tracejado e preenchimento.
  const panel = pad.slice(pad.indexOf('id="pad-tools"'), pad.indexOf('id="pad-palette"'));
  for (const row of ['pad-kinds', 'pad-dashes', 'pad-fills']) {
    assert.ok(panel.includes(`id="${row}"`), `falta ${row} no painel`);
  }
  assert.ok(!panel.includes('pad-colors') && !panel.includes('pad-sizes'));
  // Na barra ficam quatro cores e a última escolhida na cartela, que é maior.
  assert.match(pad, /const QUICK_COLORS = drawing\.COLORS\.slice\(0, 4\);/);
  assert.match(pad, /for \(const color of drawing\.PALETTE\) \{\s+const button = addChoice\('pad-palette'/);
  assert.match(pad, /if \(rest\.color && !QUICK_COLORS\.includes\(tool\.color\)\) recentColor = tool\.color;/);
  // Os painéis de cima abrem um de cada vez.
  assert.match(pad, /paletteToggle\.onclick = \(\) => \{\s+const open = palettePanel\.classList\.contains\('hidden'\);\s+closeTools\(\);\s+closeLookPanel\(\);/);
  // Escolher o que riscar sai da mãozinha e do dedo; o dedo e a mãozinha não ficam juntos.
  assert.match(pad, /refreshTools\(\);\s+setMode\('draw'\);/);
  assert.match(pad, /handSticky = mode === 'hand';\s+moveSticky = mode === 'move';/);
  // O dedo pega a forma que está embaixo e manda o lugar novo; ao soltar, fecha o passo.
  assert.match(pad, /return drawing\.findShapeAt\(surface\.strokes\(\), x, y, aspect, slack\);/);
  assert.match(pad, /emit\(\{ type: 'move', id: move\.id, points: move\.points, end \}\);/);
  assert.match(pad, /endPan\(event\);\s+endMove\(event\);\s+endStroke\(event\);/);
  // O cursor do dedo é um dedo (apontando, e apertando ao arrastar), nunca a mão de mover o quadro.
  assert.match(pad, /body\.is-finger\.is-over-shape:not\(\.is-hand\) #pad-ink \{\s+cursor: var\(--pad-finger, pointer\);/);
  assert.match(pad, /body\.is-moving #pad-ink \{\s+cursor: var\(--pad-finger-down, pointer\) !important;/);
  assert.match(pad, /setProperty\('--pad-finger', fingerCursor\(false\)\);\s+document\.documentElement\.style\.setProperty\('--pad-finger-down', fingerCursor\(true\)\);/);
  assert.match(pad, /return `image-set\(\$\{image\(32\)\} 1x, \$\{image\(64\)\} 2x\) 12 8, pointer`;/);
  for (const label of ['Caneta', 'Marca-texto', 'Linha', 'Seta', 'Retângulo', 'Quadrado', 'Elipse', 'Círculo']) {
    assert.ok(pad.includes(`label: '${label}'`), `falta a ferramenta ${label}`);
  }
  // O painel fecha ao riscar, como os outros, e some durante o traço.
  assert.match(pad, /function closePanels\(\) \{\s+closeLookPanel\(\);\s+closeTools\(\);\s+closePalette\(\);\s+closeLibrary\(\);\s+closeOptions\(\);/);
  assert.match(pad, /closePanels\(\);\s+\/\/ A vista que a camada/);
  assert.match(pad, /body\.is-drawing \.pad-tools,\s+body\.is-drawing \.pad-palette,/);
  // A forma manda só onde a caneta está; quadrado, círculo e Shift travam a proporção.
  assert.match(pad, /if \(even \|\| event\.shiftKey\) point = drawing\.constrainShapePoint\(stroke\.shape, stroke\.origin, point, aspect\);\s+stroke\.pending = \[point\];/);
  // As duas janelas têm o canvas do traço em andamento.
  assert.match(pad, /createDrawingSurface\(ink, document\.getElementById\('pad-ink-live'\)\)/);
  assert.match(pad, /#pad-ink-live \{[^}]*pointer-events: none;/);
  assert.match(layer, /document\.getElementById\('ink'\),\s+document\.getElementById\('ink-live'\)/);
  // O desenho inteiro (os dois canvas) aparece e some junto nas trocas de cena.
  assert.match(layer, /stack\.style\.opacity = visible \? '1' : '0';/);
});

// ─── Mover formas e cartela de cores ───

test('a cartela tem as cores da barra e outras, todas válidas e sem repetir', () => {
  assert.deepEqual(PALETTE.slice(0, COLORS.length), [...COLORS]);
  assert.equal(PALETTE.length, 18);
  assert.equal(new Set(PALETTE).size, PALETTE.length);
  for (const color of PALETTE) assert.equal(normalizeTool({ color }).color, color);
});

test('o dedo pega a forma que está no ponto, e nunca o risco à mão', () => {
  const tool = (kind, extra = {}) => normalizeTool({ kind, size: SIZES[0], ...extra });
  const strokes = [
    { id: 'big', tool: tool('rect'), points: [[0.1, 0.1, 0.5], [0.9, 0.9, 0.5]] },
    { id: 'small', tool: tool('ellipse'), points: [[0.4, 0.4, 0.5], [0.6, 0.6, 0.5]] },
    { id: 'arrow', tool: tool('arrow'), points: [[0.15, 0.8, 0.5], [0.35, 0.8, 0.5]] },
    { id: 'pen', tool: tool('pen'), points: [[0.03, 0.03, 0.5], [0.05, 0.05, 0.5]] },
    { id: 'rubber', tool: tool('rect', { eraser: true }), points: [[0.01, 0.6, 0.5], [0.05, 0.9, 0.5]] }
  ];
  const at = (x, y, slack) => {
    const found = findShapeAt(strokes, x, y, 16 / 9, slack);
    return found ? found.id : null;
  };
  // Pelo miolo também, mesmo vazada; entre duas, a menor.
  assert.equal(at(0.2, 0.2), 'big');
  assert.equal(at(0.5, 0.5), 'small');
  // Linha e seta: em cima do traço; ao lado dele, é o que estiver embaixo.
  assert.equal(at(0.25, 0.8), 'arrow');
  assert.equal(at(0.25, 0.86), 'big');
  // Risco à mão e borracha ficam onde estão.
  assert.equal(at(0.04, 0.04), null);
  assert.equal(at(0.03, 0.75), null);
  // A folga alcança quem está logo ao lado do traço.
  const outside = 0.1 - SIZES[0] / 2 - 0.004;
  assert.equal(at(0.5, outside), null);
  assert.equal(at(0.5, outside, 0.01), 'big');
  // No empate vale a última desenhada.
  const twins = [
    { id: 'first', tool: tool('line'), points: [[0.1, 0.5, 0.5], [0.9, 0.5, 0.5]] },
    { id: 'second', tool: tool('line'), points: [[0.5, 0.1, 0.5], [0.5, 0.9, 0.5]] }
  ];
  assert.equal(findShapeAt(twins, 0.5, 0.5).id, 'second');
  assert.equal(findShapeAt(null, 0.5, 0.5), null);
});

test('arrastar uma forma é um passo só, que dá para desfazer e refazer', () => {
  const state = createDrawingState();
  const from = [[0.2, 0.2, 0.5], [0.4, 0.4, 0.5]];
  const mid = [[0.3, 0.25, 0.5], [0.5, 0.45, 0.5]];
  const to = [[0.5, 0.3, 0.5], [0.7, 0.5, 0.5]];
  drawLine(state, 'c1', from, { kind: 'ellipse' });
  drawLine(state, 'p1', [[0.6, 0.6, 0.5], [0.7, 0.7, 0.5]], { kind: 'pen' });
  const circle = () => getStrokes(state).find((stroke) => stroke.id === 'c1').points;

  assert.deepEqual(applyDrawingEvent(state, { type: 'move', id: 'c1', points: mid }), { type: 'move', id: 'c1', points: mid, end: false });
  assert.deepEqual(applyDrawingEvent(state, { type: 'move', id: 'c1', points: to, end: true }), { type: 'move', id: 'c1', points: to, end: true });
  assert.deepEqual(circle(), to);
  assert.equal(getStrokes(state).length, 2);

  // Desfazer volta ao lugar de antes do arrasto inteiro, e o traço seguinte continua lá.
  assert.equal(applyDrawingEvent(state, { type: 'undo' }).type, 'reset');
  assert.deepEqual(circle(), from);
  assert.equal(getStrokes(state).length, 2);
  applyDrawingEvent(state, { type: 'redo' });
  assert.deepEqual(circle(), to);

  // Risco à mão não se move, nem forma que não existe.
  assert.equal(applyDrawingEvent(state, { type: 'move', id: 'p1', points: [[0.1, 0.1, 0.5], [0.2, 0.2, 0.5]] }), null);
  assert.equal(applyDrawingEvent(state, { type: 'move', id: 'zz', points: to }), null);
  // Lugar com pontos faltando não vale: a forma fica onde estava.
  applyDrawingEvent(state, { type: 'move', id: 'c1', points: [[0.9, 0.9, 0.5]], end: true });
  assert.deepEqual(circle(), to);
});

test('clicar numa forma sem arrastar não entra no histórico, e um traço novo encerra o arrasto', () => {
  const state = createDrawingState();
  const from = [[0.2, 0.2, 0.5], [0.4, 0.4, 0.5]];
  const to = [[0.3, 0.3, 0.5], [0.5, 0.5, 0.5]];
  drawLine(state, 'r1', from, { kind: 'rect' });
  applyDrawingEvent(state, { type: 'move', id: 'r1', points: from, end: true });
  // O único passo é o retângulo: desfazer tira ele.
  applyDrawingEvent(state, { type: 'undo' });
  assert.equal(getStrokes(state).length, 0);
  assert.equal(getHistoryStatus(state).canUndo, false);
  applyDrawingEvent(state, { type: 'redo' });

  // Arrasto que ficou sem o fim: o traço seguinte fecha o passo.
  applyDrawingEvent(state, { type: 'move', id: 'r1', points: to });
  drawLine(state, 'p2', [[0.6, 0.6, 0.5], [0.7, 0.7, 0.5]], { kind: 'pen' });
  applyDrawingEvent(state, { type: 'undo' });
  assert.deepEqual(getStrokes(state).map((stroke) => stroke.id), ['r1']);
  assert.deepEqual(getStrokes(state)[0].points, to);
  applyDrawingEvent(state, { type: 'undo' });
  assert.deepEqual(getStrokes(state)[0].points, from);
});

test('a forma arrastada sai do canvas principal enquanto anda e volta ao soltar', () => {
  const canvas = fakeCanvas();
  const live = fakeCanvas();
  const surface = createDrawingSurface(canvas, live);
  surface.resize(960, 540, 2);
  const mainFills = () => count(canvas.context, 'fill');
  const liveFills = () => count(live.context, 'fill');
  surface.apply({
    type: 'reset',
    strokes: [
      { id: 'r', tool: { kind: 'rect' }, points: [[0.1, 0.1, 0.5], [0.3, 0.3, 0.5]] },
      { id: 'q', tool: { kind: 'rect' }, points: [[0.5, 0.5, 0.5], [0.7, 0.7, 0.5]] }
    ]
  });
  const perShape = mainFills() / 2;
  let main = mainFills();
  let top = liveFills();

  // Primeiro passo: o principal é refeito sem ela, que passa a ser desenhada por cima.
  surface.apply({ type: 'move', id: 'r', points: [[0.2, 0.1, 0.5], [0.4, 0.3, 0.5]] });
  assert.equal(mainFills() - main, perShape);
  assert.equal(liveFills() - top, perShape);
  main = mainFills();
  top = liveFills();
  // Enquanto anda, só o canvas de cima é refeito.
  surface.apply({ type: 'move', id: 'r', points: [[0.3, 0.1, 0.5], [0.5, 0.3, 0.5]] });
  assert.equal(mainFills(), main);
  assert.equal(liveFills() - top, perShape);
  top = liveFills();
  // Ao soltar, volta ao principal, no lugar novo.
  surface.apply({ type: 'move', id: 'r', points: [[0.3, 0.2, 0.5], [0.5, 0.4, 0.5]], end: true });
  assert.equal(mainFills() - main, 2 * perShape);
  assert.equal(liveFills(), top);
  assert.deepEqual(surface.strokes()[0].points, [[0.3, 0.2, 0.5], [0.5, 0.4, 0.5]]);

  // Sem o canvas de cima, cada passo refaz tudo.
  const alone = fakeCanvas();
  const plain = createDrawingSurface(alone);
  plain.resize(960, 540, 2);
  plain.apply({ type: 'reset', strokes: [{ id: 'r', tool: { kind: 'rect' }, points: [[0.1, 0.1, 0.5], [0.3, 0.3, 0.5]] }] });
  const before = count(alone.context, 'fill');
  plain.apply({ type: 'move', id: 'r', points: [[0.2, 0.1, 0.5], [0.4, 0.3, 0.5]] });
  assert.equal(count(alone.context, 'fill') - before, perShape);
});
