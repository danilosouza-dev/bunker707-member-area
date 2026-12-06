// O veu que desfoca e escurece a tela por baixo do desenho (desenho/veu.js), com um Electron de mentira. Sem o modulo
// nativo do desfoque (nos testes ele nao existe), vale a reserva: o vidro fosco do Mac, com a intensidade na opacidade.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');

const TELA = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
const OUTRA = { id: 2, bounds: { x: 1920, y: 0, width: 1280, height: 720 } };
const windows = [];

class BrowserWindow extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.bounds = null;
    this.destroyed = false;
    this.visible = false;
    this.opacity = 1;
    this.level = null;
    this.ignoreMouse = null;
    this.tops = 0;
    this.webContents = new EventEmitter();
    windows.push(this);
  }
  isDestroyed() { return this.destroyed; }
  isVisible() { return this.visible; }
  setBounds(next) { this.bounds = { ...next }; }
  setAlwaysOnTop(_flag, level, relative) { this.level = [level, relative]; }
  setHasShadow() {}
  setIgnoreMouseEvents(value) { this.ignoreMouse = value; }
  setOpacity(value) { this.opacity = value; }
  loadURL(url) { this.loaded = url; }
  showInactive() { this.visible = true; }
  hide() { this.visible = false; }
  moveTop() { this.tops += 1; }
  getNativeWindowHandle() { return Buffer.alloc(8); }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.visible = false;
    this.emit('closed');
  }
}

const realLoad = Module._load;
Module._load = function load(request, ...rest) {
  return request === 'electron' ? { app: { isPackaged: false }, BrowserWindow } : realLoad.call(this, request, ...rest);
};
const veu = require('../desenho/veu');
// O modulo nativo fica de fora mesmo que exista em out/ (depois de uma montagem): aqui se confere a reserva.
Module._load = function load(request, ...rest) {
  if (/desfoque\.node$/.test(request)) throw new Error('sem o módulo nativo nos testes');
  return realLoad.call(this, request, ...rest);
};

const alive = () => windows.filter((win) => !win.destroyed);
const blurOf = () => alive().find((win) => win.options.transparent === true);
const dimOf = () => alive().find((win) => win.options.backgroundColor === '#000000');

function fresh(t) {
  veu.closeSceneVeil();
  t.after(() => veu.closeSceneVeil());
}

test('sem desfoque nem escurecimento, nenhuma janela nasce', (t) => {
  fresh(t);
  veu.syncSceneVeil(null);
  veu.syncSceneVeil({ blur: 0, dim: 0, display: TELA, duration: 0 });
  assert.equal(alive().length, 0);
  assert.equal(veu.isSceneVeilActive(), false);
});

test('o véu cobre a tela do desenho com duas janelas que deixam os cliques passar: a que escurece por cima da que desfoca', (t) => {
  fresh(t);
  veu.syncSceneVeil({ blur: 0.5, dim: 0.3, display: TELA, duration: 0 });

  const blur = blurOf();
  const dim = dimOf();
  assert.equal(alive().length, 2);
  for (const win of [blur, dim]) {
    assert.deepEqual(win.bounds, TELA.bounds);
    assert.equal(win.visible, true);
    // Quem apresenta continua clicando na tela de tras; o veu nunca pega o foco.
    assert.equal(win.ignoreMouse, true);
    assert.equal(win.options.focusable, false);
    // Por cima da camera flutuante, por baixo do risco (a camada do desenho fica no 2).
    assert.deepEqual(win.level, ['screen-saver', 1]);
  }
  // Na reserva (vidro fosco), a intensidade do desfoque e a opacidade da janela.
  assert.equal(blur.options.vibrancy, 'hud');
  assert.equal(blur.opacity, 0.5);
  assert.equal(dim.opacity, 0.3);
  assert.equal(dim.tops, 1, 'a que escurece volta para cima da que desfoca');
  assert.equal(veu.isSceneVeilActive(), true);
});

test('só escurecer não mostra a janela do desfoque, e os números fora de 0 a 1 voltam para dentro', (t) => {
  fresh(t);
  veu.syncSceneVeil({ blur: -3, dim: 7, display: TELA, duration: 0 });
  assert.equal(blurOf().visible, false);
  assert.equal(dimOf().visible, true);
  assert.equal(dimOf().opacity, 1);

  veu.syncSceneVeil({ blur: 'muito', dim: 0.2, display: TELA, duration: 0 });
  assert.equal(blurOf().visible, false);
  assert.equal(dimOf().opacity, 0.2);
});

test('o véu muda aos poucos por padrão, acompanha a tela do desenho e some quando o desenho desliga', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  fresh(t);
  veu.syncSceneVeil({ blur: 0, dim: 0.8, display: TELA });
  const dim = dimOf();
  t.mock.timers.tick(100);
  assert.ok(dim.opacity > 0.2 && dim.opacity < 0.6, `no meio do caminho: ${dim.opacity}`);
  t.mock.timers.tick(200);
  assert.equal(dim.opacity, 0.8);

  // O desenho passou para outra tela: as mesmas janelas vao junto.
  veu.syncSceneVeil({ blur: 0, dim: 0.8, display: OUTRA });
  assert.deepEqual(dim.bounds, OUTRA.bounds);
  assert.equal(alive().length, 2);

  veu.syncSceneVeil(null);
  t.mock.timers.tick(300);
  assert.equal(dim.visible, false);
  assert.equal(dim.destroyed, false, 'as janelas ficam guardadas para a próxima vez');
  assert.equal(veu.isSceneVeilActive(), false);
});

test('fechar o véu fecha as duas janelas', (t) => {
  fresh(t);
  veu.syncSceneVeil({ blur: 0.4, dim: 0.4, display: TELA, duration: 0 });
  const [a, b] = alive();
  veu.closeSceneVeil();
  assert.equal(a.destroyed, true);
  assert.equal(b.destroyed, true);
  assert.equal(veu.isSceneVeilActive(), false);
});

// Com o modulo nativo (um de mentira, que anota os pedidos): o desfoque de verdade, com o raio pedido ao sistema.
function comNativo(t, { aceita = true } = {}) {
  const pedidos = [];
  const plataforma = Object.getOwnPropertyDescriptor(process, 'platform');
  const anterior = Module._load;
  const caminho = require.resolve('../desenho/veu');
  const guardado = require.cache[caminho];
  // O modulo so procura o desfoque nativo no Mac; os testes rodam tambem no Linux.
  Object.defineProperty(process, 'platform', { ...plataforma, value: 'darwin' });
  Module._load = function load(request, ...rest) {
    if (request === 'electron') return { app: { isPackaged: false }, BrowserWindow };
    if (/desfoque\.node$/.test(request)) {
      return { setBlur: (_handle, radius) => { pedidos.push(radius); return aceita; } };
    }
    return realLoad.call(this, request, ...rest);
  };
  delete require.cache[caminho];
  const nativo = require('../desenho/veu');
  t.after(() => {
    nativo.closeSceneVeil();
    Module._load = anterior;
    Object.defineProperty(process, 'platform', plataforma);
    require.cache[caminho] = guardado;
  });
  return { nativo, pedidos };
}

test('o desfoque de verdade só é pedido ao sistema um instante depois de a janela aparecer', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  fresh(t);
  const { nativo, pedidos } = comNativo(t);

  nativo.syncSceneVeil({ blur: 0.5, dim: 0.3, display: TELA, duration: 0 });
  const blur = blurOf();
  assert.equal(blur.options.vibrancy, undefined, 'sem o vidro fosco: o desfoque é o do sistema');
  assert.equal(blur.visible, true);
  assert.equal(blur.opacity, 1, 'a janela fica inteira; o que varia é o raio');
  // Pedido no mesmo instante em que a janela aparece, o sistema aceita e nao desfoca (visto em 05/12/2026).
  assert.deepEqual(pedidos, []);
  blur.webContents.emit('did-finish-load');
  t.mock.timers.tick(149);
  assert.deepEqual(pedidos, [], 'nem quando a página termina de carregar antes da espera');
  t.mock.timers.tick(1);
  assert.deepEqual(pedidos, [32]);

  // Com a janela ja na tela, mudar a intensidade vale na hora.
  nativo.syncSceneVeil({ blur: 1, dim: 0.3, display: TELA, duration: 0 });
  assert.deepEqual(pedidos, [32, 64]);

  // Sem desfoque a janela some; quando volta, espera de novo.
  nativo.syncSceneVeil({ blur: 0, dim: 0.3, display: TELA, duration: 0 });
  assert.equal(blur.visible, false);
  assert.deepEqual(pedidos, [32, 64, 0]);
  nativo.syncSceneVeil({ blur: 0.25, dim: 0.3, display: TELA, duration: 0 });
  assert.equal(blur.visible, true);
  assert.deepEqual(pedidos, [32, 64, 0]);
  t.mock.timers.tick(150);
  assert.deepEqual(pedidos, [32, 64, 0, 16]);
});

test('o desfoque que sai antes de a espera acabar não é pedido depois, e o que muda aos poucos chega ao valor escolhido', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  fresh(t);
  const { nativo, pedidos } = comNativo(t);

  nativo.syncSceneVeil({ blur: 0.5, dim: 0, display: TELA, duration: 0 });
  nativo.syncSceneVeil({ blur: 0, dim: 0, display: TELA, duration: 0 });
  t.mock.timers.tick(500);
  assert.equal(blurOf().visible, false);
  assert.equal(pedidos.some((raio) => raio > 0), false, `nenhum raio pedido com a janela escondida: ${pedidos}`);

  // Aos poucos (o padrao, 200 ms): os primeiros passos caem dentro da espera, e o raio final e o escolhido.
  pedidos.length = 0;
  nativo.syncSceneVeil({ blur: 1, dim: 0, display: TELA });
  t.mock.timers.tick(140);
  assert.deepEqual(pedidos, []);
  t.mock.timers.tick(200);
  assert.ok(pedidos.length >= 1);
  assert.equal(pedidos.at(-1), 64);
});

test('se o sistema recusa o desfoque, a janela vira a do vidro fosco com a mesma intensidade', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  fresh(t);
  const { nativo, pedidos } = comNativo(t, { aceita: false });

  nativo.syncSceneVeil({ blur: 0.5, dim: 0.3, display: TELA, duration: 0 });
  const primeira = blurOf();
  t.mock.timers.tick(150);
  assert.deepEqual(pedidos, [32]);
  assert.equal(primeira.destroyed, true);
  const reserva = blurOf();
  assert.equal(reserva.options.vibrancy, 'hud');
  assert.equal(reserva.visible, true);
  assert.equal(reserva.opacity, 0.5);
  assert.deepEqual(reserva.bounds, TELA.bounds);
});
