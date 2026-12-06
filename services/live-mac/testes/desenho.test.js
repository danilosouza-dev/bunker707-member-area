// O desenho na tela no processo principal (desenho/desenho.js), com um Electron de mentira: as duas janelas (a camada por
// cima da tela compartilhada e a prancheta na mesa), a trava da tela de tras, os quadros e os arquivos salvos. Confere o que
// quem apresenta ve: onde cada janela abre, o que segura e o que deixa passar os cliques, e o que fica guardado.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');

// O aplicativo so existe no Mac, e o codigo escolhe pelo sistema (o ⌘ dos atalhos, a pasta Filmes): estes testes rodam como
// no Mac tambem na CI, que e Linux.
Object.defineProperty(process, 'platform', { ...Object.getOwnPropertyDescriptor(process, 'platform'), value: 'darwin' });

// O monitor compartilhado e a mesa digitalizadora a esquerda dele, como na mesa do produtor.
const MONITOR = { id: 1, label: 'AG323FWG3R3', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 25, width: 1920, height: 1055 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 };
const MESA = { id: 3, label: 'PD116', bounds: { x: -960, y: 0, width: 960, height: 540 }, size: { width: 960, height: 540 }, scaleFactor: 2 };
const OUTRA = { id: 5, label: 'Monitor de apoio', bounds: { x: 1920, y: 0, width: 1280, height: 720 }, size: { width: 1280, height: 720 }, scaleFactor: 1 };
let displays = [MONITOR, MESA];
let cursor = { x: 10, y: 100 };
let sources = [{ id: 'screen:1:0', display_id: '1' }, { id: 'screen:3:0', display_id: '3' }];
const windows = [];
const ipcMain = new EventEmitter();
ipcMain.handlers = new Map();
ipcMain.handle = (channel, handler) => ipcMain.handlers.set(channel, handler);
const screenEvents = new EventEmitter();
const videos = fs.mkdtempSync(path.join(os.tmpdir(), 'live-mac-desenho-'));

class BrowserWindow extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.bounds = { x: 0, y: 0, width: 0, height: 0 };
    this.destroyed = false;
    this.visible = false;
    this.sent = [];
    this.level = null;
    this.ignoreMouse = null;
    this.webContents = new EventEmitter();
    this.webContents.send = (channel, payload) => this.sent.push({ channel, payload });
    windows.push(this);
  }
  isDestroyed() { return this.destroyed; }
  isVisible() { return this.visible; }
  setBounds(next) { this.bounds = { ...next }; }
  getBounds() { return { ...this.bounds }; }
  setAlwaysOnTop(_flag, level, relative) { this.level = [level, relative]; }
  setHasShadow() {}
  setIgnoreMouseEvents(value) { this.ignoreMouse = value; }
  loadFile(file) { this.loaded = file; }
  showInactive() { this.visible = true; }
  hide() { this.visible = false; }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.visible = false;
    this.emit('closed');
  }
}

const inside = (bounds, point) => point.x >= bounds.x && point.x < bounds.x + bounds.width && point.y >= bounds.y && point.y < bounds.y + bounds.height;
const fakeElectron = {
  app: { getPath: (name) => (name === 'videos' ? videos : os.tmpdir()) },
  BrowserWindow,
  desktopCapturer: { getSources: async () => sources },
  screen: {
    getAllDisplays: () => displays,
    getCursorScreenPoint: () => ({ ...cursor }),
    getDisplayMatching: (bounds) => displays.find((d) => inside(d.bounds, { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 })) || displays[0],
    getPrimaryDisplay: () => displays[0],
    on: (name, handler) => screenEvents.on(name, handler)
  }
};

const realLoad = Module._load;
Module._load = function load(request, ...rest) {
  return request === 'electron' ? fakeElectron : realLoad.call(this, request, ...rest);
};
const desenho = require('../desenho/desenho');
Module._load = realLoad;

let cameraBounds = null;
const seen = { displays: [], locks: 0, looks: [], origens: [] };
desenho.initSceneDrawing({
  getCameraBounds: () => cameraBounds,
  ipcMain,
  onDisplaysChange: (list) => seen.displays.push(list),
  onLookChange: (look, origem) => { seen.looks.push(look); seen.origens.push(origem || null); },
  onScreenLockChange: () => { seen.locks += 1; }
});

const layerOf = () => windows.filter((win) => !win.destroyed && /camada\.html$/.test(win.loaded || '')).pop();
const padOf = () => windows.filter((win) => !win.destroyed && /prancheta\.html$/.test(win.loaded || '')).pop();
const sentTo = (win, channel) => win.sent.filter((item) => item.channel === channel).map((item) => item.payload);
const fromPad = (channel, payload, win = padOf()) => ipcMain.emit(channel, { sender: win.webContents }, payload);
const askPad = (channel, payload, win = padOf()) => ipcMain.handlers.get(channel)({ sender: win.webContents }, payload);
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** O que o aplicativo manda ao desenho: ligado ou desligado, a tela que recebe o risco e o lugar da camera. */
const estado = (extra = {}) => ({ cameraBounds: null, enabled: true, fullscreen: false, look: { blur: 0, dim: 0 }, lookTarget: null, radiusPercent: 0, referenceBounds: MONITOR.bounds, ...extra });

/** Um risco inteiro feito na prancheta. */
function riscar(id, points = [[0.1, 0.1, 0.5], [0.4, 0.4, 0.5]]) {
  fromPad('drawing:padEvent', { type: 'begin', id, tool: { color: '#ffffff', size: 0.006 }, point: points[0] });
  fromPad('drawing:padEvent', { type: 'points', id, points: points.slice(1) });
  fromPad('drawing:padEvent', { type: 'end', id });
}

function fresh(t) {
  displays = [MONITOR, MESA];
  cursor = { x: 10, y: 100 };
  cameraBounds = null;
  desenho.closeSceneDrawing();
  desenho.setDrawingPadDisplay(null);
  t.after(() => desenho.closeSceneDrawing());
}

test('ligado, a camada cobre a tela compartilhada sem segurar os cliques e a prancheta abre na mesa', (t) => {
  fresh(t);
  desenho.syncSceneDrawing(estado());

  const layer = layerOf();
  const pad = padOf();
  assert.deepEqual(layer.getBounds(), MONITOR.bounds);
  assert.equal(layer.visible, true);
  // Transparente, sem foco, por cima de tudo (inclusive da camera em tela cheia), e os cliques passam para o que esta embaixo.
  assert.equal(layer.options.transparent, true);
  assert.equal(layer.options.focusable, false);
  assert.deepEqual(layer.level, ['screen-saver', 2]);
  assert.equal(layer.ignoreMouse, true);
  // As ferramentas ficam na mesa, de ponta a ponta, e o primeiro toque da caneta ja risca.
  assert.deepEqual(pad.getBounds(), MESA.bounds);
  assert.equal(pad.visible, true);
  assert.equal(pad.options.acceptFirstMouse, true);
  assert.equal(desenho.isSceneDrawingOn(), true);
  // As duas paginas so falam com o aplicativo pela ponte do desenho, isoladas.
  for (const win of [layer, pad]) {
    assert.match(win.options.webPreferences.preload, /desenho-preload\.js$/);
    assert.equal(win.options.webPreferences.contextIsolation, true);
    assert.equal(win.options.webPreferences.nodeIntegration, false);
    assert.equal(win.options.webPreferences.sandbox, true);
  }
});

test('a prancheta nunca abre na tela que recebe o risco; a mesa tem preferência e a escolha dos ajustes vale mais', (t) => {
  fresh(t);
  displays = [MONITOR, OUTRA, MESA];
  desenho.syncSceneDrawing(estado());
  assert.deepEqual(padOf().getBounds(), MESA.bounds, 'a mesa digitalizadora, reconhecida pelo nome, vem antes de outro monitor');

  desenho.setDrawingPadDisplay(OUTRA.id);
  assert.deepEqual(padOf().getBounds(), OUTRA.bounds);
  // A tela escolhida e a propria tela compartilhada: a escolha nao vale.
  desenho.setDrawingPadDisplay(MONITOR.id);
  assert.deepEqual(padOf().getBounds(), MESA.bounds);

  const list = desenho.listDrawingDisplays();
  assert.equal(list.displays.find((item) => item.recorded).id, '1');
  assert.equal(list.padDisplayId, '3');

  assert.equal(desenho.hasDrawingPadDisplay(MONITOR.bounds), true);
  displays = [MONITOR];
  assert.equal(desenho.hasDrawingPadDisplay(MONITOR.bounds), false, 'com uma tela só não há onde pôr as ferramentas');
});

test('a mesa desligada no meio do desenho: a prancheta some, o risco continua na tela, e o aplicativo é avisado', (t) => {
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const pad = padOf();
  seen.displays.length = 0;

  displays = [MONITOR];
  screenEvents.emit('display-removed');
  assert.equal(pad.visible, false);
  assert.equal(layerOf().visible, true);
  assert.equal(seen.displays.length, 1);

  displays = [MONITOR, MESA];
  screenEvents.emit('display-added');
  assert.equal(padOf().visible, true);
});

test('o risco da prancheta chega à camada, e só a prancheta risca', (t) => {
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const layer = layerOf();
  layer.sent.length = 0;

  riscar('a');
  const types = sentTo(layer, 'drawing:event').map((event) => event.type);
  assert.deepEqual(types, ['begin', 'points', 'end']);
  // O fim do traco atualiza os botoes de desfazer e limpar da prancheta.
  assert.equal(sentTo(padOf(), 'drawing:history').pop().canUndo, true);

  // Outra janela (a propria camada, por exemplo) pedindo um risco: nada acontece.
  layer.sent.length = 0;
  fromPad('drawing:padEvent', { type: 'begin', id: 'b', tool: { color: '#ffffff', size: 0.006 }, point: [0.2, 0.2, 0.5] }, layer);
  assert.equal(layer.sent.length, 0);
});

test('a trava da tela de trás: a camada segura os cliques, menos em cima da câmera flutuante', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  fresh(t);
  cameraBounds = { x: 1600, y: 800, width: 200, height: 200 };
  desenho.syncSceneDrawing(estado({ cameraBounds }));
  const layer = layerOf();
  const before = seen.locks;

  fromPad('drawing:padEvent', { type: 'lock', locked: true });
  assert.equal(layer.ignoreMouse, false, 'travada: o mouse não clica em nada da tela de trás');
  assert.equal(desenho.isSceneScreenLocked(), true);
  assert.equal(seen.locks, before + 1);

  // O cursor chegou em cima da camera: os cliques passam, e da para arrastar a camera.
  cursor = { x: 1700, y: 900 };
  t.mock.timers.tick(40);
  assert.equal(layer.ignoreMouse, true);
  cursor = { x: 300, y: 300 };
  t.mock.timers.tick(40);
  assert.equal(layer.ignoreMouse, false);

  // So a prancheta trava e destrava.
  fromPad('drawing:padEvent', { type: 'lock', locked: false }, layer);
  assert.equal(desenho.isSceneScreenLocked(), true);
  fromPad('drawing:padEvent', { type: 'lock', locked: false });
  assert.equal(layer.ignoreMouse, true);
  assert.equal(desenho.isSceneScreenLocked(), false);
});

test('a trava nunca prende quem apresenta: a barra de menus fica de fora, o Esc solta, e sem a prancheta ela não segura nada', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const layer = layerOf();
  const pad = padOf();
  fromPad('drawing:padEvent', { type: 'lock', locked: true });
  assert.equal(layer.ignoreMouse, false);

  // O cursor subiu para a barra de menus do Mac: os cliques passam, e pelo menu do aplicativo da para desligar o desenho.
  cursor = { x: 300, y: 10 };
  t.mock.timers.tick(40);
  assert.equal(layer.ignoreMouse, true);
  cursor = { x: 300, y: 300 };
  t.mock.timers.tick(40);
  assert.equal(layer.ignoreMouse, false);

  // A saida de emergencia (a tecla Esc, pelo aplicativo): solta a trava e o cadeado da prancheta acompanha.
  const before = seen.locks;
  assert.equal(desenho.unlockSceneScreen(), true);
  assert.equal(layer.ignoreMouse, true);
  assert.equal(desenho.isSceneScreenLocked(), false);
  assert.deepEqual(sentTo(pad, 'drawing:pad-lock').pop(), { locked: false });
  assert.equal(seen.locks, before + 1);
  assert.equal(desenho.unlockSceneScreen(), false, 'sem trava, nada a soltar');

  // A mesa foi desligada com a tela travada: sem a prancheta nao ha cadeado para tocar, e os cliques passam.
  fromPad('drawing:padEvent', { type: 'lock', locked: true });
  assert.equal(desenho.isSceneScreenLocked(), true);
  displays = [MONITOR];
  screenEvents.emit('display-removed');
  assert.equal(pad.visible, false);
  assert.equal(layer.ignoreMouse, true);
  assert.equal(desenho.isSceneScreenLocked(), false);
  // A mesa voltou: a prancheta reaparece com o cadeado fechado, e a trava vale de novo.
  displays = [MONITOR, MESA];
  screenEvents.emit('display-added');
  assert.equal(layer.ignoreMouse, false);

  // O desenho desligado nao segura clique nenhum, mesmo antes de a camada sumir de vez.
  desenho.syncSceneDrawing(estado({ enabled: false }));
  assert.equal(layer.ignoreMouse, true);
  assert.equal(desenho.isSceneScreenLocked(), false);
});

test('a prancheta que para de responder, ou cuja página cai, solta a trava sozinha', (t) => {
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const layer = layerOf();
  const pad = padOf();

  fromPad('drawing:padEvent', { type: 'lock', locked: true });
  assert.equal(layer.ignoreMouse, false);
  pad.emit('unresponsive');
  assert.equal(layer.ignoreMouse, true);
  assert.equal(desenho.isSceneScreenLocked(), false);

  fromPad('drawing:padEvent', { type: 'lock', locked: true });
  assert.equal(layer.ignoreMouse, false);
  pad.webContents.emit('render-process-gone', {}, { reason: 'crashed' });
  assert.equal(layer.ignoreMouse, true);
});

test('desligar esconde as duas janelas e guarda o desenho; ligar de novo traz o mesmo quadro', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const layer = layerOf();
  const pad = padOf();
  riscar('a');

  desenho.syncSceneDrawing(estado({ enabled: false }));
  assert.equal(desenho.isSceneDrawingOn(), false);
  assert.equal(pad.visible, false);
  // A camada some suavemente e so entao a janela se esconde.
  assert.deepEqual(sentTo(layer, 'drawing:visible').pop(), { visible: false, duration: 180 });
  t.mock.timers.tick(300);
  assert.equal(layer.visible, false);
  assert.equal(layer.destroyed, false);

  desenho.syncSceneDrawing(estado());
  assert.equal(layerOf(), layer, 'a mesma janela volta, sem abrir outra');
  assert.equal(layer.visible, true);
  // A pagina recarregada recebe o quadro inteiro, com o risco de antes.
  layer.sent.length = 0;
  layer.webContents.emit('did-finish-load');
  const reset = sentTo(layer, 'drawing:event').find((event) => event.type === 'reset');
  assert.equal(reset.strokes.length, 1);
  assert.equal(reset.strokes[0].id, 'a');
});

test('fechar o desenho fecha as janelas, apaga os quadros e solta a trava', (t) => {
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const layer = layerOf();
  const pad = padOf();
  riscar('a');
  fromPad('drawing:padEvent', { type: 'lock', locked: true });

  desenho.closeSceneDrawing();
  assert.equal(layer.destroyed, true);
  assert.equal(pad.destroyed, true);
  assert.equal(desenho.isSceneDrawingOn(), false);
  assert.equal(desenho.isSceneScreenLocked(), false);

  desenho.syncSceneDrawing(estado());
  const fresco = layerOf();
  fresco.sent.length = 0;
  fresco.webContents.emit('did-finish-load');
  assert.deepEqual(sentTo(fresco, 'drawing:event').find((event) => event.type === 'reset').strokes, []);
});

test('a prancheta recebe a tela compartilhada para mostrar por baixo do traço, e onde a câmera está', async (t) => {
  fresh(t);
  cameraBounds = { x: 1440, y: 540, width: 480, height: 270 };
  desenho.syncSceneDrawing(estado({ cameraBounds, radiusPercent: 10 }));
  const pad = padOf();
  await settle();

  assert.deepEqual(sentTo(pad, 'drawing:pad-screen').pop(), { sourceId: 'screen:1:0', width: 1920, height: 1080 });
  const state = sentTo(pad, 'drawing:pad-state').pop();
  assert.equal(state.aspect, 1920 / 1080);
  assert.deepEqual(state.camera, { x: 0.75, y: 0.5, width: 0.25, height: 0.25, radiusPercent: 10 });
  // Sem nada que de para desfocar, a prancheta deixa o botao apagado.
  assert.equal(state.lookTarget, null);

  // Sem a camera flutuante, a prancheta nao desenha o lugar dela.
  desenho.syncSceneDrawing(estado());
  assert.equal(sentTo(pad, 'drawing:pad-state').pop().camera, null);
});

test('o desfoque e o escurecimento mexidos na prancheta vão para o aplicativo, e a prancheta mostra os que estão valendo', (t) => {
  fresh(t);
  seen.looks.length = 0;
  desenho.syncSceneDrawing(estado({ look: { blur: 40, dim: 25 }, lookTarget: 'screen' }));
  const pad = padOf();
  const state = sentTo(pad, 'drawing:pad-state').pop();
  assert.deepEqual(state.look, { blur: 40, dim: 25 });
  assert.equal(state.lookTarget, 'screen');

  fromPad('drawing:padLook', { blur: 60, dim: 10 });
  assert.deepEqual(seen.looks, [{ blur: 60, dim: 10 }]);
  // Outra janela pedindo, numeros que nao sao numeros: nada acontece.
  fromPad('drawing:padLook', { blur: 99, dim: 99 }, layerOf());
  fromPad('drawing:padLook', { blur: 'muito', dim: 10 });
  fromPad('drawing:padLook', null);
  assert.equal(seen.looks.length, 1);

  // Sem alvo (nada para desfocar) ou com o desenho desligado, o pedido da prancheta nao vale.
  desenho.syncSceneDrawing(estado({ lookTarget: null }));
  fromPad('drawing:padLook', { blur: 5, dim: 5 });
  desenho.syncSceneDrawing(estado({ enabled: false, lookTarget: 'screen' }));
  fromPad('drawing:padLook', { blur: 5, dim: 5 }, pad);
  assert.equal(seen.looks.length, 1);
});

test('cada quadro tem o desfoque e o escurecimento dele: o novo vem limpo, e voltar a um quadro traz os dele', (t) => {
  fresh(t);
  seen.looks.length = 0;
  seen.origens.length = 0;
  // O aplicativo (main.js) guarda o que chega e devolve ao desenho; aqui o teste faz esse papel.
  const valer = (look) => desenho.syncSceneDrawing(estado({ look, lookTarget: 'screen' }));
  const quadro = (action) => {
    const antes = seen.looks.length;
    fromPad('drawing:padEvent', { type: 'board', action });
    if (seen.looks.length === antes) return null;
    assert.deepEqual(seen.origens.at(-1), { board: true }, 'troca de quadro: o aplicativo muda aos poucos');
    valer(seen.looks.at(-1));
    return seen.looks.at(-1);
  };

  valer({ blur: 40, dim: 25 });
  assert.deepEqual(quadro('new'), { blur: 0, dim: 0 }, 'o quadro 2 nasce sem desfoque nem escurecimento');
  fromPad('drawing:padLook', { blur: 70, dim: 10 });
  assert.equal(seen.origens.at(-1), null, 'mexer no controle vale na hora');
  valer(seen.looks.at(-1));

  assert.deepEqual(quadro('prev'), { blur: 40, dim: 25 }, 'de volta ao quadro 1, com o que ele tinha');
  assert.deepEqual(quadro('next'), { blur: 70, dim: 10 }, 'e o quadro 2 continua com o dele');
  assert.equal(quadro('next'), null, 'sem quadro seguinte nada muda');

  // Apagar o quadro 2 mostra o 1 (com o dele); desfazer traz o 2 de volta como estava.
  assert.deepEqual(quadro('remove'), { blur: 40, dim: 25 });
  assert.deepEqual(quadro('restore'), { blur: 70, dim: 10 });
  assert.deepEqual(sentTo(padOf(), 'drawing:pad-state').pop().look, { blur: 70, dim: 10 }, 'os controles da prancheta acompanham');

  // Sem nada para desfocar, trocar de quadro nao pede nada ao aplicativo.
  desenho.syncSceneDrawing(estado({ lookTarget: null }));
  assert.equal(quadro('prev'), null);
});

test('cena é uma coisa, quadro é outra: o quadro nasce com o desfoque da cena e depois guarda o dele', (t) => {
  fresh(t);
  seen.looks.length = 0;
  const RISCAR = { blur: 2, dim: 2 }; // o desfoque e o escurecimento configurados na cena de riscar
  // O aplicativo (main.js) faz este papel: ao mostrar o desenho, pergunta se o quadro nasce agora e guarda o que vale.
  let naTela = { blur: 0, dim: 0 };
  const mostrar = (cena) => {
    naTela = desenho.settleBoardLook(cena) || naTela;
    desenho.syncSceneDrawing(estado({ look: naTela, lookTarget: 'screen', newBoardLook: cena }));
    return naTela;
  };
  const esconder = () => desenho.syncSceneDrawing(estado({ enabled: false, look: naTela, lookTarget: 'screen' }));
  const prancheta = (look) => { fromPad('drawing:padLook', look); naTela = seen.looks.at(-1); mostrar(RISCAR); };
  const quadro = (action, cena = RISCAR) => {
    fromPad('drawing:padEvent', { type: 'board', action });
    naTela = seen.looks.at(-1);
    desenho.syncSceneDrawing(estado({ look: naTela, lookTarget: 'screen', newBoardLook: cena }));
    return naTela;
  };

  // Entra na cena de riscar: o quadro 1 nasce com o 2 e 2 dela.
  assert.deepEqual(mostrar(RISCAR), { blur: 2, dim: 2 });
  // Na prancheta ele tira tudo do quadro 1, sai para outra cena e volta: o quadro 1 continua sem nada.
  prancheta({ blur: 0, dim: 0 });
  esconder();
  assert.deepEqual(mostrar(RISCAR), { blur: 0, dim: 0 }, 'a cena nao mexe no quadro que ja tem o dele');
  // O quadro 2 nasce com o padrao da cena, e o que for mudado nele fica nele.
  assert.deepEqual(quadro('new'), { blur: 2, dim: 2 });
  prancheta({ blur: 30, dim: 10 });
  esconder();
  assert.deepEqual(mostrar(RISCAR), { blur: 30, dim: 10 }, 'de volta a cena, no quadro 2, vale o do quadro 2');
  assert.deepEqual(quadro('prev'), { blur: 0, dim: 0 }, 'e o quadro 1 continua com o dele');
  assert.deepEqual(quadro('next'), { blur: 30, dim: 10 });
  // Outra cena que desenha, com outro padrao: o quadro que ja existe nao muda, o novo nasce com o dela.
  assert.deepEqual(mostrar({ blur: 50, dim: 40 }), { blur: 30, dim: 10 });
  assert.deepEqual(quadro('new', { blur: 50, dim: 40 }), { blur: 50, dim: 40 });
  // Sem cena (o desenho ligado pelo menu ou pelo atalho), o quadro que ja existe fica como esta e o novo nasce limpo.
  assert.deepEqual(mostrar(null), { blur: 50, dim: 40 });
  assert.deepEqual(quadro('new', null), { blur: 0, dim: 0 });
});

test('salvar um quadro: só a prancheta, só com risco, só imagem de verdade; e ele reabre pela lista', async (t) => {
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

  assert.equal(await askPad('drawing:padSave', png, layerOf()), null, 'outra janela não salva');
  assert.deepEqual(await askPad('drawing:padSave', png), { ok: false, message: 'Nada para salvar: o quadro está vazio.' });

  riscar('a');
  assert.equal((await askPad('drawing:padSave', Buffer.from('nao e uma imagem'))).ok, false);
  const saved = await askPad('drawing:padSave', png);
  assert.equal(saved.ok, true);
  assert.equal(saved.message, 'Quadro salvo em Filmes › Live Bunker707 › Quadros');

  const dir = path.join(videos, 'Live Bunker707', 'Quadros');
  assert.deepEqual(fs.readdirSync(dir).sort(), [`${saved.name}.png`, `${saved.name}.quadro.json`]);
  // O arquivo do desenho e o mesmo formato do Clacut: um quadro salvo num abre no outro.
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, `${saved.name}.quadro.json`), 'utf8')).format, 'clacut-quadro');

  const list = await askPad('drawing:padList');
  assert.deepEqual(list.map((item) => item.file), [`${saved.name}.quadro.json`]);
  assert.equal(await askPad('drawing:padList', undefined, layerOf()), null);

  const opened = await askPad('drawing:padOpen', list[0].file);
  assert.deepEqual(opened, { ok: true, message: `Quadro aberto: ${saved.name}` });
  // O quadro aberto entra como mais um, sem mexer no que estava na tela.
  assert.equal(sentTo(padOf(), 'drawing:history').pop().boards.count, 2);
});

test('o quadro salvo leva o desfoque e o escurecimento dele, e reabre com eles', async (t) => {
  fresh(t);
  seen.looks.length = 0;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
  const dir = path.join(videos, 'Live Bunker707', 'Quadros');
  desenho.syncSceneDrawing(estado({ look: { blur: 55, dim: 35 }, lookTarget: 'screen' }));
  riscar('a');
  const saved = await askPad('drawing:padSave', png);
  const file = `${saved.name}.quadro.json`;
  const gravado = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  assert.deepEqual(gravado.look, { blur: 55, dim: 35 });

  // Com outro desfoque na tela, o quadro aberto traz o dele.
  desenho.syncSceneDrawing(estado({ look: { blur: 5, dim: 5 }, lookTarget: 'screen' }));
  assert.equal((await askPad('drawing:padOpen', file)).ok, true);
  assert.deepEqual(seen.looks.at(-1), { blur: 55, dim: 35 });
  assert.deepEqual(seen.origens.at(-1), { board: true });

  // Um quadro salvo sem isso (de uma versao anterior, ou do Clacut) abre sem desfoque nem escurecimento.
  delete gravado.look;
  fs.writeFileSync(path.join(dir, 'antigo.quadro.json'), JSON.stringify(gravado));
  desenho.syncSceneDrawing(estado({ look: { blur: 55, dim: 35 }, lookTarget: 'screen' }));
  assert.equal((await askPad('drawing:padOpen', 'antigo.quadro.json')).ok, true);
  assert.deepEqual(seen.looks.at(-1), { blur: 0, dim: 0 });
});

test('abrir um quadro: só arquivos de quadro, só de dentro da pasta dos quadros', async (t) => {
  fresh(t);
  desenho.syncSceneDrawing(estado());
  const failed = { ok: false, message: 'Não foi possível abrir esse quadro.' };
  for (const file of ['../segredo.quadro.json', '/etc/hosts', 'nota.txt', '.escondido.quadro.json', 42, 'nao-existe.quadro.json']) {
    assert.deepEqual(await askPad('drawing:padOpen', file), failed, String(file));
  }
  assert.equal(await askPad('drawing:padOpen', 'x.quadro.json', layerOf()), null);
});
