// A camera flutuante no processo principal (camera/flutuante.js), com um Electron de mentira: a janela, a tela, os atalhos
// do sistema e os pedidos da pagina da camera. Confere o que quem apresenta ve: onde a camera abre, a troca de tamanho, os
// cantos, a borda, os atalhos e o fechar. E as cenas (trazidas do Clacut): os arranjos da camera com atalho proprio, a cena
// que entra por cima sem mexer na camera, a camera escondida e a posicao propria.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const Module = require('node:module');

// O aplicativo so existe no Mac, e o codigo escolhe pelo sistema (o ⌘ dos atalhos, a pasta Filmes): estes testes rodam como
// no Mac tambem na CI, que e Linux.
Object.defineProperty(process, 'platform', { ...Object.getOwnPropertyDescriptor(process, 'platform'), value: 'darwin' });

const displays = [
  { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 25, width: 1920, height: 985 } },
  { id: 2, bounds: { x: 1920, y: 0, width: 1280, height: 720 }, workArea: { x: 1920, y: 25, width: 1280, height: 695 } }
];
const windows = [];
const shortcuts = new Map(); // atalho → funcao, como o sistema guardaria
const takenByOthers = new Set(); // atalhos que "outro programa" ja usa
let cursor = { x: 0, y: 0 };
const ipcMain = new EventEmitter();

class BrowserWindow extends EventEmitter {
  constructor(options) {
    super();
    this.options = options;
    this.bounds = { x: 0, y: 0, width: options.width, height: options.height };
    this.destroyed = false;
    this.sent = [];
    this.level = 'floating';
    this.ignoreMouse = false;
    this.shownInactive = false;
    this.hidden = false;
    // A pagina da camera: recebe os avisos do aplicativo e avisa quando termina de carregar ('did-finish-load').
    this.webContents = Object.assign(new EventEmitter(), { send: (channel, payload) => this.sent.push({ channel, payload }) });
    windows.push(this);
  }
  isDestroyed() { return this.destroyed; }
  getBounds() { return { ...this.bounds }; }
  setBounds(next) {
    const resized = next.width !== this.bounds.width || next.height !== this.bounds.height;
    this.bounds = { ...next };
    if (resized) this.emit('resize');
    this.emit('move');
  }
  getSize() { return [this.bounds.width, this.bounds.height]; }
  setSize(width, height) { this.setBounds({ ...this.bounds, width, height }); }
  getPosition() { return [this.bounds.x, this.bounds.y]; }
  setPosition(x, y) { this.setBounds({ ...this.bounds, x, y }); }
  setAspectRatio(ratio) { this.aspectRatio = ratio; }
  setAlwaysOnTop(_flag, level) { this.level = level || 'floating'; }
  setHasShadow() {}
  setIgnoreMouseEvents(value) { this.ignoreMouse = value; }
  loadFile(file, options) { this.loaded = { file, options }; }
  showInactive() { this.shownInactive = true; this.hidden = false; }
  hide() { this.hidden = true; }
  close() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emit('closed');
  }
}

const inside = (bounds, point) => point.x >= bounds.x && point.x < bounds.x + bounds.width && point.y >= bounds.y && point.y < bounds.y + bounds.height;
const fakeElectron = {
  BrowserWindow,
  globalShortcut: {
    register(accelerator, callback) {
      if (takenByOthers.has(accelerator)) return false;
      shortcuts.set(accelerator, callback);
      return true;
    },
    unregister(accelerator) { shortcuts.delete(accelerator); }
  },
  ipcMain,
  screen: {
    getAllDisplays: () => displays,
    getCursorScreenPoint: () => ({ ...cursor }),
    getDisplayMatching: (bounds) => displays.find((d) => inside(d.bounds, { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 })) || displays[0],
    getPrimaryDisplay: () => displays[0]
  }
};

const realLoad = Module._load;
Module._load = function load(request, ...rest) {
  return request === 'electron' ? fakeElectron : realLoad.call(this, request, ...rest);
};
const flutuante = require('../camera/flutuante');
Module._load = realLoad;

const seen = { changes: [], moved: [], resized: [], scenes: [], sceneShortcuts: [] };
flutuante.init({
  onChange: (state) => seen.changes.push(state),
  onMoved: (position) => seen.moved.push(position),
  onResized: (size) => seen.resized.push(size),
  // O aplicativo ouve o atalho de uma cena (para abrir a camera, se preciso) e o estado das cenas.
  onSceneShortcut: (id) => {
    seen.sceneShortcuts.push(id);
    flutuante.applyScene(id);
  },
  onScenes: (state) => seen.scenes.push(state)
});

/** Um pedido da pagina da camera (ou de outra janela, quando `sender` e outro). */
const fromPage = (win, channel, payload) => ipcMain.emit(channel, { sender: win.webContents }, payload);
const lastSent = (win, channel) => win.sent.filter((item) => item.channel === channel).pop();

function openCamera(t, config = {}, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  seen.changes.length = 0;
  seen.moved.length = 0;
  seen.resized.length = 0;
  flutuante.setShortcuts({ size: '', move: '' });
  flutuante.open(config, options);
  const win = windows[windows.length - 1];
  t.after(() => {
    win.close();
    takenByOthers.clear();
  });
  return win;
}

/** A troca de tamanho inteira, como a pagina da camera responde: pronta, depois terminada. */
function runTransition(win) {
  const { payload } = lastSent(win, 'webcam:size-transition');
  fromPage(win, 'flutuante:webcamTransitionReady', { id: payload.id });
  const staged = win.getBounds();
  fromPage(win, 'flutuante:webcamTransitionDone', { id: payload.id });
  return { payload, staged };
}

test('abre na tela compartilhada, embaixo à direita, sem tomar o foco e com a câmera da sala', (t) => {
  const win = openCamera(t, { label: 'Cam Link 4K' }, { display: displays[1] });

  assert.deepEqual(win.getBounds(), { x: 2960, y: 480, width: 200, height: 200 });
  assert.equal(win.shownInactive, true);
  assert.equal(win.options.transparent, true);
  assert.equal(win.options.resizable, false);
  assert.equal(win.options.alwaysOnTop, true);
  assert.equal(win.loaded.options.query.label, 'Cam Link 4K');
  assert.equal(win.loaded.options.query.border, 'red');
  assert.match(win.loaded.file, /camera[\\/]janela\.html$/);
  assert.equal(flutuante.isOpen(), true);
  assert.equal(seen.changes.at(-1).open, true);
});

test('os atalhos valem no sistema só enquanto a câmera está aberta', (t) => {
  assert.equal(shortcuts.size, 0);
  const win = openCamera(t);
  assert.deepEqual([...shortcuts.keys()].sort(), ['Command+Shift+Space', 'Control+Shift+Down', 'Control+Shift+Left', 'Control+Shift+Right', 'Control+Shift+Up']);
  assert.equal(flutuante.getState().shortcut, '⌘⇧ Espaço');
  assert.equal(flutuante.getState().hasMoveShortcut, true);

  win.close();
  assert.equal(shortcuts.size, 0);
  assert.equal(flutuante.isOpen(), false);
  assert.equal(seen.changes.at(-1).open, false);
});

test('com o atalho padrão ocupado por outro programa, vale o seguinte', (t) => {
  takenByOthers.add('Command+Shift+Space');
  openCamera(t);
  assert.equal(flutuante.getState().accelerator, 'Alt+Shift+Space');
});

test('o atalho do tamanho leva à tela cheia animando dentro do palco, e traz de volta ao mesmo lugar', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  const small = win.getBounds();

  shortcuts.get('Command+Shift+Space')();
  // Durante a troca, a parte transparente do palco deixa os cliques passarem.
  assert.equal(win.ignoreMouse, true);
  const grow = runTransition(win);
  assert.equal(grow.payload.toFullscreen, true);
  assert.deepEqual(grow.staged, displays[0].bounds); // o palco contem a partida e a chegada
  assert.deepEqual(win.getBounds(), displays[0].bounds);
  assert.equal(win.level, 'screen-saver'); // por cima da barra de menus e do Dock
  assert.equal(win.ignoreMouse, false);
  assert.equal(flutuante.getState().fullscreen, true);
  assert.equal(flutuante.getState().mode, 'large');

  shortcuts.get('Command+Shift+Space')();
  const shrink = runTransition(win);
  assert.equal(shrink.payload.fromFullscreen, true);
  assert.deepEqual(win.getBounds(), small);
  assert.equal(win.level, 'floating');
  assert.equal(flutuante.getState().mode, 'small');
  // O vai e volta do aplicativo nao vira tamanho novo nos ajustes.
  t.mock.timers.tick(1000);
  assert.deepEqual(seen.resized, []);
});

test('o tamanho grande personalizado tem largura e altura próprias e cresce a partir do canto em que a câmera está', (t) => {
  const win = openCamera(t, { largeMode: 'custom', largeWidth: 800, largeHeight: 600 }, { display: displays[0] });
  flutuante.toggleSize();
  const { payload } = runTransition(win);

  assert.equal(payload.toFullscreen, false);
  assert.equal(payload.toCustomLarge, true);
  assert.deepEqual(win.getBounds(), { x: 1080, y: 370, width: 800, height: 600 });
  assert.equal(win.level, 'floating');
  assert.equal(flutuante.getState().customLarge, true);
});

test('se a página da câmera não responde, o tamanho final é aplicado direto', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  flutuante.toggleSize();
  t.mock.timers.tick(1000);

  assert.deepEqual(win.getBounds(), displays[0].bounds);
  assert.equal(win.ignoreMouse, false);
  assert.ok(lastSent(win, 'webcam:size-transition-cancel'));
});

test('Esc no meio do crescimento volta direto ao tamanho normal', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  const small = win.getBounds();
  flutuante.toggleSize();
  fromPage(win, 'flutuante:webcamTransitionReady', { id: lastSent(win, 'webcam:size-transition').payload.id });
  fromPage(win, 'flutuante:resetWebcamBubbleSize');

  assert.deepEqual(win.getBounds(), small);
  assert.equal(flutuante.getState().mode, 'small');
  assert.equal(win.ignoreMouse, false);
});

test('as setas encostam a câmera nos cantos da tela em que ela está', (t) => {
  const win = openCamera(t, {}, { display: displays[1] });

  shortcuts.get('Control+Shift+Up')();
  t.mock.timers.tick(300);
  assert.deepEqual(win.getPosition(), [1920 + 1280 - 200 - 20, 45]);

  shortcuts.get('Control+Shift+Left')();
  t.mock.timers.tick(300);
  assert.deepEqual(win.getPosition(), [1940, 45]);

  // O lugar novo e guardado para a proxima vez.
  t.mock.timers.tick(500);
  assert.deepEqual(seen.moved.at(-1), { x: 1940, y: 45 });
});

test('puxar a borda muda o tamanho mantendo a proporção, e o tamanho novo vai para os ajustes', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  const start = win.getBounds();

  cursor = { x: 500, y: 500 };
  fromPage(win, 'flutuante:bubbleEdgeResize', { phase: 'start', edge: { x: -1, y: -1 } });
  cursor = { x: 440, y: 470 };
  fromPage(win, 'flutuante:bubbleEdgeResize', { phase: 'move' });
  fromPage(win, 'flutuante:bubbleEdgeResize', { phase: 'end' });

  // Puxando o canto de cima a esquerda: o canto de baixo a direita fica parado.
  assert.deepEqual(win.getBounds(), { x: start.x - 60, y: start.y - 60, width: 260, height: 260 });
  t.mock.timers.tick(400);
  assert.deepEqual(seen.resized.at(-1), { width: 260, height: 260, mode: 'small' });
});

test('mudar os ajustes com a câmera aberta vale na hora', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  flutuante.open({ width: 320, height: 240, border: 'white', label: 'Cam Link 4K' });

  assert.equal(windows.filter((w) => !w.isDestroyed()).length, 1); // a mesma janela
  assert.deepEqual(win.getSize(), [320, 240]);
  assert.equal(lastSent(win, 'webcam:update-config').payload.border, 'white');
  // Tamanho vindo dos ajustes nao volta para os ajustes como se fosse arrasto.
  t.mock.timers.tick(1000);
  assert.deepEqual(seen.resized, []);
});

test('o tamanho mudado nos ajustes cresce a partir do canto em que a câmera está, sem sair da tela', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  const area = displays[0].workArea;
  const start = win.getBounds();
  // Aberta embaixo à direita: o canto de baixo à direita fica onde estava.
  flutuante.open({ width: 400, height: 225, label: 'Cam Link 4K' });
  let now = win.getBounds();
  assert.deepEqual([now.width, now.height], [400, 225]);
  assert.equal(now.x + now.width, start.x + start.width);
  assert.equal(now.y + now.height, start.y + start.height);

  // Em cima à esquerda: cresce para a direita e para baixo.
  win.setBounds({ x: area.x + 20, y: area.y + 20, width: 400, height: 225 });
  flutuante.open({ width: 600, height: 338, label: 'Cam Link 4K' });
  now = win.getBounds();
  assert.deepEqual(now, { x: area.x + 20, y: area.y + 20, width: 600, height: 338 });

  // Com um pedaço para fora (arrastada além da borda), o tamanho novo traz a câmera para dentro.
  win.setBounds({ x: area.x + area.width - 100, y: area.y + area.height - 100, width: 600, height: 338 });
  flutuante.open({ width: 300, height: 300, label: 'Cam Link 4K' });
  now = win.getBounds();
  assert.deepEqual(now, { x: area.x + area.width - 300, y: area.y + area.height - 300, width: 300, height: 300 });
});

test('trocar os atalhos nos ajustes troca no sistema, e gravar um atalho solta os da câmera', (t) => {
  openCamera(t);
  flutuante.setShortcuts({ size: 'Control+Alt+C', move: 'Alt+Shift' });
  assert.deepEqual([...shortcuts.keys()].sort(), ['Alt+Shift+Down', 'Alt+Shift+Left', 'Alt+Shift+Right', 'Alt+Shift+Up', 'Control+Alt+C']);

  flutuante.suspendShortcuts(true);
  assert.equal(shortcuts.size, 0);
  flutuante.suspendShortcuts(false);
  assert.equal(shortcuts.size, 5);
});

test('pedidos que não vêm da janela da câmera são ignorados', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  const before = win.getBounds();
  const stranger = { sender: {} };

  ipcMain.emit('flutuante:toggleWebcamBubbleSize', stranger);
  ipcMain.emit('flutuante:moveWebcamBubble', stranger, { dx: 50, dy: 50 });
  ipcMain.emit('flutuante:snapWebcamBubble', stranger, { edge: 'top-left' });
  t.mock.timers.tick(500);

  assert.deepEqual(win.getBounds(), before);
  assert.equal(flutuante.getState().mode, 'small');
});

// ─── Cenas ───

// As tres cenas de quem apresenta, como vieram do Clacut (com os atalhos no teclado numerico), e uma que esconde a camera.
const CENAS = [
  { id: 'tela-e-camera', name: 'Tela e câmera', camera: 'floating', transition: 'resize', shortcut: 'Alt+Shift+num1' },
  { id: 'camera-em-tela-cheia', name: 'Câmera em tela cheia', camera: 'fullscreen', transition: 'resize', shortcut: 'Alt+Shift+num2' },
  { id: 'cena-3', name: 'riscar', camera: 'keep', transition: 'resize', shortcut: 'Alt+Shift+num3', draw: true },
  { id: 'so-a-tela', name: 'Só a tela', camera: 'hidden', transition: 'fade', shortcut: '', blur: 0, dim: 0 }
];

function withScenes(t, scenes = CENAS) {
  seen.scenes.length = 0;
  seen.sceneShortcuts.length = 0;
  const list = flutuante.setScenes(scenes);
  t.after(() => {
    flutuante.clearOverlayScene();
    flutuante.setScenesArmed(false);
    flutuante.suspendShortcuts(false);
    flutuante.setScenes([]);
  });
  return list;
}

/** O esmaecer inteiro, como a pagina da camera responde: sumiu e, se a cena mostra a camera, reapareceu. */
function runFade(win) {
  const out = lastSent(win, 'webcam:fade').payload;
  fromPage(win, 'flutuante:webcamFadeDone', { id: out.id, phase: out.phase });
  const next = lastSent(win, 'webcam:fade').payload;
  if (next.phase !== out.phase) fromPage(win, 'flutuante:webcamFadeDone', { id: next.id, phase: next.phase });
  return next;
}

test('as cenas trocam o arranjo da câmera: tela cheia, de volta ao tamanho normal, e a cena em uso acompanha', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  withScenes(t);
  const small = win.getBounds();
  // Com a camera no tamanho normal, a cena em uso e a da camera flutuante.
  assert.equal(flutuante.getScenesState().activeSceneId, 'tela-e-camera');

  assert.equal(flutuante.applyScene('camera-em-tela-cheia'), true);
  runTransition(win);
  assert.deepEqual(win.getBounds(), displays[0].bounds);
  assert.equal(flutuante.getState().fullscreen, true);
  assert.equal(flutuante.getScenesState().activeSceneId, 'camera-em-tela-cheia');

  assert.equal(flutuante.applyScene('tela-e-camera'), true);
  runTransition(win);
  assert.deepEqual(win.getBounds(), small);
  assert.equal(flutuante.getScenesState().activeSceneId, 'tela-e-camera');

  // Trocar o tamanho pelo atalho da camera tambem muda a cena em uso.
  flutuante.toggleSize();
  runTransition(win);
  assert.equal(flutuante.getScenesState().activeSceneId, 'camera-em-tela-cheia');
  assert.equal(flutuante.applyScene('nao-existe'), false);
});

test('a cena que esconde a câmera esmaece e some; a próxima cena traz a câmera de volta', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  withScenes(t);
  const small = win.getBounds();

  flutuante.applyScene('so-a-tela');
  assert.equal(lastSent(win, 'webcam:fade').payload.phase, 'out');
  runFade(win);
  assert.equal(win.hidden, true);
  assert.equal(flutuante.getState().hidden, true);
  // Escondida, a camera nao tem lugar na tela (o desenho e o veu nao contam com ela).
  assert.equal(flutuante.getBounds(), null);
  assert.equal(flutuante.getPlacement(), null);
  assert.equal(flutuante.getScenesState().activeSceneId, 'so-a-tela');

  flutuante.applyScene('tela-e-camera');
  const back = runFade(win);
  assert.equal(back.phase, 'in');
  assert.equal(win.hidden, false);
  assert.equal(flutuante.getState().hidden, false);
  assert.deepEqual(win.getBounds(), small);
  assert.equal(flutuante.getScenesState().activeSceneId, 'tela-e-camera');
});

test('a cena que não mexe na câmera entra por cima e sai no segundo toque, mesmo com a câmera fechada', (t) => {
  withScenes(t);
  assert.equal(flutuante.isOpen(), false);

  assert.equal(flutuante.applyScene('cena-3'), true);
  let state = flutuante.getScenesState();
  assert.equal(state.overlay.id, 'cena-3');
  assert.equal(state.draw, true);
  assert.equal(state.activeSceneId, 'cena-3');
  assert.equal(seen.scenes.at(-1).draw, true);

  assert.equal(flutuante.applyScene('cena-3'), true);
  state = flutuante.getScenesState();
  assert.equal(state.overlay, null);
  assert.equal(state.draw, false);
  assert.equal(seen.scenes.at(-1).draw, false);

  // Uma cena que mexe na camera, com a camera fechada, nao entra: quem chamou abre a camera antes.
  assert.equal(flutuante.applyScene('camera-em-tela-cheia'), false);
});

test('por cima de uma cena da câmera, a cena do desenho não mexe na câmera; outra cena da câmera a tira', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  withScenes(t);
  flutuante.applyScene('camera-em-tela-cheia');
  runTransition(win);

  flutuante.applyScene('cena-3');
  let state = flutuante.getScenesState();
  assert.equal(state.activeSceneId, 'cena-3');
  assert.equal(state.baseSceneId, 'camera-em-tela-cheia');
  assert.equal(state.draw, true);
  assert.deepEqual(win.getBounds(), displays[0].bounds);

  flutuante.applyScene('tela-e-camera');
  runTransition(win);
  state = flutuante.getScenesState();
  assert.equal(state.overlay, null);
  assert.equal(state.draw, false);
  assert.equal(state.activeSceneId, 'tela-e-camera');

  // Desligado o desenho a mao, a cena por cima sai.
  flutuante.applyScene('cena-3');
  flutuante.clearOverlayScene();
  assert.equal(flutuante.getScenesState().overlay, null);
});

test('os atalhos das cenas entram no sistema só com algo para apresentar, e o que outro programa usa fica marcado', (t) => {
  takenByOthers.add('Alt+Shift+num2');
  t.after(() => takenByOthers.clear());
  withScenes(t);
  assert.equal(shortcuts.size, 0);

  flutuante.setScenesArmed(true);
  assert.deepEqual([...shortcuts.keys()].sort(), ['Alt+Shift+num1', 'Alt+Shift+num3']);
  assert.deepEqual(flutuante.getScenesState().failedShortcuts, ['camera-em-tela-cheia']);

  // O atalho chama o aplicativo com a cena (ele abre a camera, se a cena precisa dela).
  shortcuts.get('Alt+Shift+num3')();
  assert.deepEqual(seen.sceneShortcuts, ['cena-3']);
  assert.equal(flutuante.getScenesState().overlay.id, 'cena-3');
  shortcuts.get('Alt+Shift+num3')();
  assert.equal(flutuante.getScenesState().overlay, null);

  // Gravando um atalho nos ajustes, os das cenas saem do sistema; depois voltam.
  flutuante.suspendShortcuts(true);
  assert.equal(shortcuts.size, 0);
  flutuante.suspendShortcuts(false);
  assert.deepEqual([...shortcuts.keys()].sort(), ['Alt+Shift+num1', 'Alt+Shift+num3']);

  // Trocar o atalho de uma cena troca no sistema.
  flutuante.setScenes(CENAS.map((cena) => (cena.id === 'cena-3' ? { ...cena, shortcut: 'Control+Alt+9' } : cena)));
  assert.deepEqual([...shortcuts.keys()].sort(), ['Alt+Shift+num1', 'Control+Alt+9']);

  flutuante.setScenesArmed(false);
  assert.equal(shortcuts.size, 0);
});

test('a cena pedida antes de a câmera carregar entra quando a página fica pronta', (t) => {
  withScenes(t);
  assert.equal(flutuante.applySceneWhenReady('camera-em-tela-cheia'), false, 'com a câmera fechada não há o que esperar');
  const win = openCamera(t, {}, { display: displays[0] });

  assert.equal(flutuante.applySceneWhenReady('camera-em-tela-cheia'), true);
  assert.equal(lastSent(win, 'webcam:size-transition'), undefined);
  win.webContents.emit('did-finish-load');
  runTransition(win);
  assert.deepEqual(win.getBounds(), displays[0].bounds);
  assert.equal(flutuante.getScenesState().activeSceneId, 'camera-em-tela-cheia');

  // Com a pagina ja pronta, a cena entra na hora.
  assert.equal(flutuante.applySceneWhenReady('tela-e-camera'), true);
  runTransition(win);
  assert.equal(flutuante.getScenesState().activeSceneId, 'tela-e-camera');
});

test('o desfoque e o escurecimento de uma cena da câmera vão para a imagem da câmera', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  withScenes(t, [CENAS[0], { ...CENAS[1], blur: 30, dim: 20 }]);

  flutuante.applyScene('camera-em-tela-cheia');
  const look = lastSent(win, 'webcam:scene-look').payload;
  assert.equal(look.blur, 30);
  assert.equal(look.dim, 20);
  runTransition(win);

  // Mexer no controle da cena em uso vale na hora.
  flutuante.setScenes([CENAS[0], { ...CENAS[1], blur: 45, dim: 20 }]);
  assert.equal(lastSent(win, 'webcam:scene-look').payload.blur, 45);

  // A cena que desenha: o desfoque e o escurecimento dela sao o padrao dos quadros (a tela inteira), e nao da imagem.
  flutuante.setScenes([CENAS[0], { ...CENAS[1], blur: 45, dim: 20, draw: true }]);
  assert.equal(lastSent(win, 'webcam:scene-look').payload.blur, 0);
  assert.equal(lastSent(win, 'webcam:scene-look').payload.dim, 0);

  flutuante.applyScene('tela-e-camera');
  assert.equal(lastSent(win, 'webcam:scene-look').payload.blur, 0);
});

test('a posição própria de uma cena: a câmera vai para o lugar guardado, e o lugar novo só é guardado dentro da cena', (t) => {
  const win = openCamera(t, {}, { display: displays[0] });
  const propria = { id: 'no-canto', name: 'No canto', camera: 'placed', transition: 'cut', shortcut: '', frame: { cx: 0.25, cy: 0.25, w: 0.2 } };
  withScenes(t, [CENAS[0], propria]);
  assert.equal(flutuante.captureSceneFrame('no-canto').reason, 'inactive');

  flutuante.applyScene('no-canto');
  runFade(win);
  const placed = win.getBounds();
  assert.equal(placed.width, 384); // 20% da largura da tela
  assert.equal(placed.x + placed.width / 2, 480);
  assert.equal(flutuante.getScenesState().placing, true);

  // Arrastada dentro da cena, a camera nao muda o tamanho nem o lugar normais; o lugar novo e da cena.
  win.setBounds({ ...placed, x: placed.x + 100 });
  t.mock.timers.tick(1000);
  assert.deepEqual(seen.resized, []);
  assert.deepEqual(seen.moved, []);
  const saved = flutuante.captureSceneFrame('no-canto');
  assert.equal(saved.ok, true);
  assert.ok(Math.abs(saved.frame.cx - (480 + 100) / 1920) < 0.001, `cx ${saved.frame.cx}`);
});
