// O desenho na tela do Live Bunker707, no processo principal: as duas janelas (a camada e a prancheta), os quadros e a
// trava da tela de tras.
//
// Trazido do Clacut (main/scene-drawing.js, commit 3283423) com os mesmos nomes, para comparar com a origem. Onde o texto
// diz "tela gravada", aqui e a tela compartilhada na live. Diferencas: quem liga e desliga o desenho e o menu Apresentar
// (main.js), e nao uma cena; a trava da tela de tras tem saidas de emergencia, porque numa live nao da para ficar preso
// (so segura os cliques com a prancheta a vista, deixa de fora a barra de menus do Mac, solta por fora com
// unlockSceneScreen e solta sozinha se a prancheta para de responder); o desfoque e o escurecimento mexidos na
// prancheta valem para a tela inteira e vao para o aplicativo (onLookChange), que os guarda e aplica com o veu
// (desenho/veu.js), e nao para uma cena; cada quadro tem o desfoque e o escurecimento dele (boardLooks: o quadro novo
// vem sem nenhum, e voltar a um quadro traz os dele; vao tambem no arquivo do quadro salvo); ficou de fora a
// imagem avulsa da camera na prancheta (sem a captura da tela, a prancheta mostra so o lugar da camera); as telas e a
// escolha da tela da prancheta saem por funcoes (listDrawingDisplays, setDrawingPadDisplay), e nao por pedidos da janela
// do gravador; os quadros salvos vao para Filmes › Live Bunker707 › Quadros.

/**
 * Desenho por cima da tela gravada.
 *
 * Duas janelas trabalham juntas:
 * - a camada de desenho, transparente, cobre a tela gravada por cima da
 *   câmera: o traço que aparece nela sai na gravação. Ela deixa os cliques
 *   passarem para o que está embaixo, a não ser que a prancheta peça para
 *   travar a tela de trás: aí ela segura os cliques;
 * - a prancheta fica na tela da mesa digitalizadora (ou em outra tela): mostra
 *   ao vivo a tela gravada e é onde a caneta risca por cima dela, como num
 *   vidro; as ferramentas ficam só ali e nunca entram na gravação.
 *
 * O histórico dos traços e a vista do quadro (para onde ele foi arrastado e
 * com que zoom) ficam aqui, no processo principal: a prancheta envia cada
 * evento, ele é validado e repassado à camada.
 *
 * O desenho é um conjunto de quadros: um está na tela, e a prancheta pede para
 * criar outro ou trocar. Um quadro pode ser salvo no computador (a imagem,
 * para virar material, e o desenho, para abrir de novo) e reaberto depois.
 */

'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, screen, desktopCapturer } = require('electron');
const { containsPoint } = require('../camera/bubble-resize');
const {
  addBoard,
  applyBoardEvent,
  applyDrawingEvent,
  createBoardSet,
  getBoard,
  getBoardStatus,
  getHistoryStatus,
  getStrokes,
  parseBoard,
  serializeBoard
} = require('./scene-drawing');

// Telas de mesas digitalizadoras conhecidas: na escolha automática, têm
// preferência sobre um segundo monitor comum.
// "PD116" é como a Gaomon PD1161 se apresenta ao sistema.
const TABLET_DISPLAY_NAME = /gaomon|wacom|cintiq|huion|kamvas|xp-?pen|veikk|ugee|\bpd-?\d{3,4}/i;
const LAYER_FADE_MS = 180;
// De quanto em quanto tempo a trava confere se o cursor está em cima da câmera.
const LOCK_HOLE_POLL_MS = 30;
// Quadros salvos: a imagem (.png) e o desenho para reabrir (.quadro.json).
const BOARD_FILE_SUFFIX = '.quadro.json';
const MAX_BOARD_IMAGE_BYTES = 80 * 1024 * 1024;
const MAX_BOARD_FILE_BYTES = 40 * 1024 * 1024;
const MAX_LISTED_BOARDS = 40;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let layerWindow = null;
let padWindow = null;
let layerHideTimer = null;
// Os quadros da sessão; vão embora quando a câmera fecha.
let boardSet = createBoardSet();
// Tela escolhida para a prancheta na tela de cenas (null = escolha automática).
let padDisplayChoice = null;
// Último pedido do aplicativo (null com o desenho fechado).
let current = null;
// Tela gravada cuja captura já foi indicada à prancheta (null = nenhuma).
let padScreenDisplayId = null;
let padScreenRequest = 0;
// A prancheta está mostrando a tela gravada ao vivo.
let padMirrorActive = false;
// A prancheta pediu para travar a tela de trás (o mouse não clica em nada nela).
let screenLocked = false;
// Com a trava ligada, a câmera continua clicável: a camada deixa passar os
// cliques enquanto o cursor está em cima dela.
let getCameraBounds = () => null;
let lockHoleTimer = null;
// A trava está segurando os cliques agora (isLockHolding), para avisar só quando muda.
let lockHolding = false;
let layerIgnoring = null;   // o que a camada faz com os cliques agora (null = ainda não definido)
let onScreenLockChange = () => {};
let onDisplaysChange = () => {};
let onLookChange = () => {};
// O desfoque e o escurecimento de cada quadro que ja saiu da tela (os do quadro na tela estao em current.look, quem os
// guarda e o aplicativo). Pedido do produtor em 05/12/2026: cada quadro e um momento da explicacao, com o fundo dele.
let boardLooks = new WeakMap();
// Os quadros que ja apareceram com o desenho ligado. O quadro nasce com o padrao da cena em que aparece pela primeira vez
// (current.newBoardLook; sem cena, nasce limpo) e dali em diante guarda o dele: a cena nao mexe mais nele. Pedido do
// produtor em 05/12/2026: "cena e uma coisa, quadro e outra".
let settledBoards = new WeakSet();
const NO_LOOK = { blur: 0, dim: 0 };

function isAlive(win) {
  return Boolean(win && !win.isDestroyed());
}

function windowOptions(extra) {
  return {
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    // Cobre a tela inteira, inclusive a barra de menus do macOS.
    enableLargerThanScreen: true,
    webPreferences: {
      preload: path.join(__dirname, 'desenho-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    },
    ...extra
  };
}

function getRecordedDisplay() {
  return current && current.referenceBounds
    ? screen.getDisplayMatching(current.referenceBounds)
    : screen.getPrimaryDisplay();
}

/**
 * Tela onde a prancheta abre: a escolhida, se ainda estiver ligada; senão uma
 * mesa digitalizadora reconhecida pelo nome; senão outra tela qualquer. Nunca
 * a tela gravada: as ferramentas apareceriam na gravação.
 */
function pickPadDisplay(recorded) {
  const others = screen.getAllDisplays().filter((display) => display.id !== recorded.id);
  if (!others.length) return null;
  return others.find((display) => String(display.id) === String(padDisplayChoice))
    || others.find((display) => TABLET_DISPLAY_NAME.test(display.label || ''))
    || others[0];
}

/** Telas disponíveis, para a tela de cenas montar a escolha da prancheta. */
function listDrawingDisplays() {
  const recorded = getRecordedDisplay();
  const pad = pickPadDisplay(recorded);
  return {
    choice: padDisplayChoice === null ? null : String(padDisplayChoice),
    padDisplayId: pad ? String(pad.id) : null,
    displays: screen.getAllDisplays().map((display, index) => ({
      id: String(display.id),
      label: (display.label || '').trim() || `Tela ${index + 1}`,
      width: display.size.width,
      height: display.size.height,
      recorded: display.id === recorded.id
    }))
  };
}

function sendToLayer(channel, payload) {
  if (isAlive(layerWindow)) layerWindow.webContents.send(channel, payload);
}

function sendToPad(channel, payload) {
  if (isAlive(padWindow)) padWindow.webContents.send(channel, payload);
}

/** O quadro que está na tela, por inteiro. */
function sendFullDrawing(send) {
  const board = getBoard(boardSet);
  send('drawing:event', { type: 'reset', strokes: getStrokes(board) });
  // E que pedaço do quadro está na tela (mãozinha e zoom).
  send('drawing:event', { type: 'view', view: board.view });
}

/** Botões de desfazer, refazer e limpar, e os de quadro. */
function getPadHistory() {
  return { ...getHistoryStatus(getBoard(boardSet)), boards: getBoardStatus(boardSet) };
}

/** Outro quadro entrou na tela: a camada e a prancheta recebem ele inteiro. */
function broadcastBoard() {
  sendFullDrawing(sendToLayer);
  sendFullDrawing(sendToPad);
  sendToPad('drawing:history', getPadHistory());
}

/** Onde a câmera aparece dentro da tela gravada, em frações dela. */
function getCameraRect(recorded) {
  if (!current || !current.cameraBounds) return null;
  const { x, y, width, height } = recorded.bounds;
  const camera = current.cameraBounds;
  return {
    x: (camera.x - x) / width,
    y: (camera.y - y) / height,
    width: camera.width / width,
    height: camera.height / height,
    radiusPercent: current.fullscreen ? 0 : Number(current.radiusPercent) || 0
  };
}

function sendPadState() {
  if (!current || !isAlive(padWindow)) return;
  const recorded = getRecordedDisplay();
  sendToPad('drawing:pad-state', {
    aspect: recorded.bounds.width / recorded.bounds.height,
    camera: getCameraRect(recorded),
    look: current.look || { blur: 0, dim: 0 },
    // 'camera', 'screen' ou null (a cena não mostra nada que dê para desfocar).
    lookTarget: current.lookTarget || null,
    history: getPadHistory()
  });
}

/**
 * Indica à prancheta a captura da tela gravada, para ela mostrar por baixo do
 * traço o que está sendo gravado. Só refaz quando a tela gravada muda.
 */
function ensurePadScreen(recorded) {
  if (padScreenDisplayId === recorded.id) return;
  padScreenDisplayId = recorded.id;
  const request = ++padScreenRequest;

  desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
    .then((sources) => {
      if (request !== padScreenRequest) return;
      const source = sources.find((item) => String(item.display_id) === String(recorded.id));
      const scale = recorded.scaleFactor || 1;
      sendToPad('drawing:pad-screen', {
        sourceId: source ? source.id : null,
        width: Math.round(recorded.bounds.width * scale),
        height: Math.round(recorded.bounds.height * scale)
      });
    })
    .catch((err) => {
      console.warn('[Desenho] Não foi possível localizar a tela gravada:', err.message);
      if (request === padScreenRequest) padScreenDisplayId = null;
    });
}

function stopPadScreen() {
  padScreenRequest += 1;
  padScreenDisplayId = null;
  padMirrorActive = false;
  sendToPad('drawing:pad-screen', { sourceId: null });
}

function createLayerWindow() {
  layerWindow = new BrowserWindow(windowOptions({
    title: 'Live Bunker707 — Desenho',
    transparent: true,
    hasShadow: false,
    focusable: false,
    alwaysOnTop: true
  }));
  layerWindow.setHasShadow(false);
  layerIgnoring = null;
  applyScreenLock();
  // Por cima da câmera, inclusive em tela cheia.
  // Acima também do véu que desfoca a tela (ver scene-veil.js).
  layerWindow.setAlwaysOnTop(true, 'screen-saver', 2);
  layerWindow.loadFile(path.join(__dirname, 'camada.html'));
  layerWindow.webContents.on('did-finish-load', () => {
    sendFullDrawing(sendToLayer);
    sendToLayer('drawing:visible', { visible: Boolean(current && current.enabled), duration: 0 });
  });
  layerWindow.on('closed', () => {
    layerWindow = null;
    applyScreenLock();
  });
}

/**
 * A camada segura os cliques (tela de trás travada) ou os deixa passar para o
 * que está embaixo. Ela não recebe foco nos dois casos.
 */
function applyScreenLock() {
  const holding = isLockHolding();
  if (holding && !lockHoleTimer) {
    lockHoleTimer = setInterval(updateLockHole, LOCK_HOLE_POLL_MS);
    if (typeof lockHoleTimer.unref === 'function') lockHoleTimer.unref();
  } else if (!holding && lockHoleTimer) {
    clearInterval(lockHoleTimer);
    lockHoleTimer = null;
  }
  updateLockHole();
  if (holding !== lockHolding) {
    lockHolding = holding;
    onScreenLockChange();
  }
}

/**
 * A trava está segurando os cliques agora: pediram a trava, o desenho está na
 * tela e a prancheta está à vista. Sem a prancheta (a mesa foi desligada, a
 * janela dela se foi) não haveria como destravar: os cliques passam.
 */
function isLockHolding() {
  return screenLocked && isAlive(layerWindow) && Boolean(current && current.enabled)
    && isAlive(padWindow) && padWindow.isVisible();
}

/**
 * A faixa da barra de menus do Mac na tela da camada. Fica sempre de fora da
 * trava: pelo menu do aplicativo dá para desligar o desenho.
 */
function getMenuBarStrip() {
  const display = screen.getDisplayMatching(layerWindow.getBounds());
  const height = display && display.workArea ? display.workArea.y - display.bounds.y : 0;
  return height > 0 ? { x: display.bounds.x, y: display.bounds.y, width: display.bounds.width, height } : null;
}

/**
 * Solta a trava por fora da prancheta (a tecla Esc, pelo aplicativo) e avisa a
 * prancheta, para o cadeado dela acompanhar. Devolve true se havia trava.
 */
function unlockSceneScreen() {
  if (!screenLocked) return false;
  screenLocked = false;
  applyScreenLock();
  sendToPad('drawing:pad-lock', { locked: false });
  return true;
}

/**
 * Com a trava ligada, a câmera flutuante fica de fora: enquanto o cursor está
 * em cima dela, a camada deixa os cliques passar, e dá para clicar nela,
 * arrastá-la, mudar o tamanho pela borda e usar as teclas dela (Espaço).
 */
function updateLockHole() {
  if (!isAlive(layerWindow)) {
    layerIgnoring = null;
    return;
  }
  const point = screen.getCursorScreenPoint();
  const ignore = !isLockHolding() || containsPoint(getCameraBounds(), point) || containsPoint(getMenuBarStrip(), point);
  if (ignore === layerIgnoring) return;
  layerIgnoring = ignore;
  layerWindow.setIgnoreMouseEvents(ignore);
}

/** A tela gravada está travada agora: o desenho está nela, a prancheta à vista, e pediram a trava. */
function isSceneScreenLocked() {
  return isLockHolding();
}

function showLayer(recorded) {
  clearTimeout(layerHideTimer);
  layerHideTimer = null;
  if (!isAlive(layerWindow)) createLayerWindow();

  layerWindow.setBounds(recorded.bounds, false);
  if (!layerWindow.isVisible()) layerWindow.showInactive();
  sendToLayer('drawing:visible', { visible: true, duration: LAYER_FADE_MS });
}

function hideLayer() {
  if (!isAlive(layerWindow) || !layerWindow.isVisible() || layerHideTimer) return;
  sendToLayer('drawing:visible', { visible: false, duration: LAYER_FADE_MS });
  layerHideTimer = setTimeout(() => {
    layerHideTimer = null;
    if (isAlive(layerWindow)) layerWindow.hide();
  }, LAYER_FADE_MS + 60);
}

function createPadWindow() {
  padWindow = new BrowserWindow(windowOptions({
    title: 'Live Bunker707 — Prancheta',
    backgroundColor: '#0c0c0e',
    alwaysOnTop: true,
    // O primeiro toque da caneta já risca, sem precisar ativar a janela antes.
    acceptFirstMouse: true
  }));
  // Cobre a tela da mesa inteira, inclusive a barra de menus, para a caneta
  // cair no mesmo ponto da tela gravada.
  padWindow.setAlwaysOnTop(true, 'screen-saver');
  padWindow.loadFile(path.join(__dirname, 'prancheta.html'));
  padWindow.webContents.on('did-finish-load', () => {
    sendFullDrawing(sendToPad);
    sendPadState();
    // A página acabou de nascer: precisa receber de novo a tela a mostrar.
    padScreenDisplayId = null;
    padMirrorActive = false;
    if (current && current.enabled && padWindow.isVisible()) ensurePadScreen(getRecordedDisplay());
  });
  // A prancheta parou de responder ou a página dela caiu: sem ela não há
  // cadeado para tocar, e a tela de trás não pode ficar presa.
  const created = padWindow;
  const release = () => { if (padWindow === created) unlockSceneScreen(); };
  created.on('unresponsive', release);
  created.webContents.on('render-process-gone', release);
  padWindow.on('closed', () => {
    padWindow = null;
    applyScreenLock();
  });
}

function showPad(display) {
  if (!isAlive(padWindow)) createPadWindow();
  padWindow.setBounds(display.bounds, false);
  if (!padWindow.isVisible()) padWindow.showInactive();
}

function hidePad() {
  if (!isAlive(padWindow) || !padWindow.isVisible()) return;
  stopPadScreen();
  padWindow.hide();
}

/**
 * Ajusta as janelas ao estado informado pelo aplicativo.
 *
 * @param {object|null} next - null com o desenho fechado; senão:
 *   enabled (o desenho está ligado), referenceBounds (a tela compartilhada, ou a
 *   da prévia), cameraBounds (null sem a câmera flutuante), fullscreen,
 *   radiusPercent, look ({blur, dim}), lookTarget ('screen', ou null sem nada
 *   que dê para desfocar) e newBoardLook (o desfoque e o escurecimento da
 *   cena que desenha: o padrão do quadro novo; null sem cena).
 */
function syncSceneDrawing(next) {
  current = next || null;

  if (!current || !current.enabled) {
    hideLayer();
    hidePad();
    applyScreenLock();
    return;
  }

  const recorded = getRecordedDisplay();
  showLayer(recorded);

  const padDisplay = pickPadDisplay(recorded);
  if (padDisplay) {
    showPad(padDisplay);
    ensurePadScreen(recorded);
    sendPadState();
  } else {
    hidePad();
  }
  // A prancheta apareceu ou sumiu: a trava só vale com ela à vista.
  applyScreenLock();
}

/** Fim do aplicativo (ou da última janela do console): as janelas e o desenho vão embora. */
function closeSceneDrawing() {
  current = null;
  padScreenRequest += 1;
  padScreenDisplayId = null;
  padMirrorActive = false;
  clearTimeout(layerHideTimer);
  layerHideTimer = null;
  if (isAlive(layerWindow)) layerWindow.destroy();
  if (isAlive(padWindow)) padWindow.destroy();
  layerWindow = null;
  padWindow = null;
  boardSet = createBoardSet();
  boardLooks = new WeakMap();
  settledBoards = new WeakSet();
  // A prancheta informa de novo a escolha quando voltar a abrir.
  screenLocked = false;
  applyScreenLock();
}

/** Um desfoque e escurecimento vindos de fora (a prancheta, um arquivo): só com dois números de verdade. */
function readLook(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const blur = Number(raw.blur);
  const dim = Number(raw.dim);
  return Number.isFinite(blur) && Number.isFinite(dim) ? { blur, dim } : null;
}

/**
 * O quadro na tela vai aparecer com o desenho ligado. Na primeira vez dele,
 * ele nasce com o padrão da cena que desenha (devolvido aqui, para o
 * aplicativo aplicar); sem cena, fica com o que já estava valendo. Depois
 * disso o quadro guarda o dele e a cena não mexe mais.
 *
 * @param {{blur: number, dim: number}|null} sceneLook - o padrão da cena que desenha, ou null sem cena
 * @returns {{blur: number, dim: number}|null} o que o quadro passa a ter, ou null se nada muda
 */
function settleBoardLook(sceneLook) {
  const board = getBoard(boardSet);
  if (settledBoards.has(board)) return null;
  settledBoards.add(board);
  return readLook(sceneLook);
}

/**
 * Troca o quadro que está na tela (change faz a troca e devolve true se
 * mudou). O quadro que sai guarda o desfoque e o escurecimento que estavam
 * valendo; o que entra traz os dele, e o quadro novo nasce com o padrão da
 * cena que desenha (sem cena, sem nenhum).
 */
function changeBoard(change) {
  const before = getBoard(boardSet);
  if (!change()) return false;
  const after = getBoard(boardSet);
  broadcastBoard();
  if (after === before) return true;
  boardLooks.set(before, { ...((current && current.look) || NO_LOOK) });
  if (current && current.enabled && current.lookTarget) {
    const born = !settledBoards.has(after);
    settledBoards.add(after);
    // O quadro que volta (ou que veio de um arquivo) traz o dele; o que nasce agora, o padrão da cena.
    const look = boardLooks.get(after) || (born && readLook(current.newBoardLook)) || NO_LOOK;
    // Aos poucos (board: true): a tela não pisca entre um quadro e o outro.
    onLookChange({ ...look }, { board: true });
  }
  return true;
}

function handlePadEvent(event, raw) {
  if (!isAlive(padWindow) || event.sender !== padWindow.webContents) return;
  if (raw && raw.type === 'board') {
    changeBoard(() => applyBoardEvent(boardSet, raw));
    return;
  }
  if (raw && raw.type === 'lock') {
    const locked = raw.locked === true;
    if (locked === screenLocked) return;
    screenLocked = locked;
    applyScreenLock();
    return;
  }
  const result = applyDrawingEvent(getBoard(boardSet), raw);
  if (!result) return;

  sendToLayer('drawing:event', result);
  // A prancheta já desenhou o próprio traço; só precisa da lista quando ela muda inteira.
  if (result.type === 'reset') sendToPad('drawing:event', result);
  if (result.type === 'reset' || result.type === 'end' || (result.type === 'move' && result.end)) {
    sendToPad('drawing:history', getPadHistory());
  }
}

// ─── Quadros salvos no computador ───

function isFromPad(event) {
  return isAlive(padWindow) && event.sender === padWindow.webContents;
}

function getBoardsDir() {
  return path.join(app.getPath('videos'), 'Live Bunker707', 'Quadros');
}

/** A pasta como o Finder a mostra, para dizer onde o quadro foi parar. */
function describeBoardsDir() {
  return process.platform === 'darwin' ? 'Filmes › Live Bunker707 › Quadros' : getBoardsDir();
}

function two(value) {
  return String(value).padStart(2, '0');
}

/** Nome novo para um quadro salvo: a data e a hora, sem repetir um existente. */
async function pickBoardName(dir) {
  const now = new Date();
  const base = `Quadro ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}h${two(now.getMinutes())}`;
  for (let attempt = 1; attempt < 200; attempt += 1) {
    const name = attempt === 1 ? base : `${base} (${attempt})`;
    const taken = await Promise.all([`${name}.png`, `${name}${BOARD_FILE_SUFFIX}`].map((file) => (
      fs.promises.access(path.join(dir, file)).then(() => true, () => false)
    )));
    if (!taken.includes(true)) return name;
  }
  return `${base} ${Date.now()}`;
}

/**
 * Salva o quadro que está na tela: a imagem que a prancheta desenhou (para
 * virar material) e o desenho em si (para abrir de novo; o formato é o do Clacut).
 */
async function handlePadSave(event, image) {
  if (!isFromPad(event)) return null;
  const board = getBoard(boardSet);
  if (!getStrokes(board).length) return { ok: false, message: 'Nada para salvar: o quadro está vazio.' };

  const png = image instanceof ArrayBuffer || ArrayBuffer.isView(image) ? Buffer.from(image.buffer || image, image.byteOffset || 0, image.byteLength) : null;
  if (!png || png.length > MAX_BOARD_IMAGE_BYTES || !png.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { ok: false, message: 'Não foi possível salvar o quadro.' };
  }

  try {
    const dir = getBoardsDir();
    await fs.promises.mkdir(dir, { recursive: true });
    const name = await pickBoardName(dir);
    const recorded = getRecordedDisplay();
    const file = {
      ...serializeBoard(board),
      // O desfoque e o escurecimento do quadro vão junto (o Clacut ignora o que não conhece no arquivo).
      look: { ...((current && current.look) || NO_LOOK) },
      savedAt: new Date().toISOString(),
      aspect: recorded.bounds.width / recorded.bounds.height
    };
    await fs.promises.writeFile(path.join(dir, `${name}.png`), png);
    await fs.promises.writeFile(path.join(dir, `${name}${BOARD_FILE_SUFFIX}`), JSON.stringify(file));
    return { ok: true, name, message: `Quadro salvo em ${describeBoardsDir()}` };
  } catch (err) {
    console.warn('[Desenho] Não foi possível salvar o quadro:', err.message);
    return { ok: false, message: 'Não foi possível salvar o quadro.' };
  }
}

/** Quadros salvos, do mais recente para o mais antigo. */
async function handlePadList(event) {
  if (!isFromPad(event)) return null;
  const dir = getBoardsDir();
  let names = [];
  try {
    names = await fs.promises.readdir(dir);
  } catch (_err) {
    return []; // a pasta só nasce no primeiro quadro salvo
  }
  const boards = [];
  for (const file of names) {
    if (!file.endsWith(BOARD_FILE_SUFFIX) || file.startsWith('.')) continue;
    try {
      const stat = await fs.promises.stat(path.join(dir, file));
      if (stat.isFile()) boards.push({ file, name: file.slice(0, -BOARD_FILE_SUFFIX.length), savedAt: stat.mtimeMs });
    } catch (_err) { /* sumiu no meio da leitura */ }
  }
  return boards.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_LISTED_BOARDS);
}

/** Abre um quadro salvo como mais um quadro da sessão, sem mexer nos outros. */
async function handlePadOpen(event, file) {
  if (!isFromPad(event)) return null;
  const failed = { ok: false, message: 'Não foi possível abrir esse quadro.' };
  // Só arquivos de quadro, e só de dentro da pasta dos quadros.
  if (typeof file !== 'string' || path.basename(file) !== file || !file.endsWith(BOARD_FILE_SUFFIX) || file.startsWith('.')) {
    return failed;
  }
  if (!getBoardStatus(boardSet).canAdd) {
    return { ok: false, message: 'Há quadros demais abertos. Apague um para abrir outro.' };
  }

  try {
    const filePath = path.join(getBoardsDir(), file);
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || stat.size > MAX_BOARD_FILE_BYTES) return failed;
    const saved = JSON.parse(await fs.promises.readFile(filePath, 'utf8'));
    const board = parseBoard(saved);
    if (!board || !isFromPad(event)) return failed;
    // O quadro salvo volta com o desfoque e o escurecimento com que foi salvo (os de antes disso, e os do Clacut, sem nenhum).
    const look = readLook(saved.look);
    if (look) boardLooks.set(board, look);
    if (!changeBoard(() => addBoard(boardSet, board))) return failed;
    return { ok: true, message: `Quadro aberto: ${file.slice(0, -BOARD_FILE_SUFFIX.length)}` };
  } catch (err) {
    console.warn('[Desenho] Não foi possível abrir o quadro:', err.message);
    return failed;
  }
}

/** A prancheta avisa quando começa ou deixa de mostrar a tela gravada. */
function handlePadMirror(event, active) {
  if (!isAlive(padWindow) || event.sender !== padWindow.webContents) return;
  padMirrorActive = active === true;
  if (current && current.enabled) syncSceneDrawing(current);
}

/**
 * Desfoque e escurecimento mexidos na prancheta: são das cenas (Fase 3). Até
 * lá o botão fica apagado na prancheta e o pedido não faz nada.
 */
/** A prancheta mexeu no desfoque ou no escurecimento da tela: quem guarda e aplica é o aplicativo (main.js). */
function handlePadLook(event, look) {
  if (!isAlive(padWindow) || event.sender !== padWindow.webContents) return;
  if (!current || !current.enabled || !current.lookTarget) return;
  const next = readLook(look);
  if (next) onLookChange(next);
}

function notifyDisplaysChanged() {
  // Uma tela ligada ou desligada pode mudar onde a prancheta deve ficar.
  if (current && current.enabled) syncSceneDrawing(current);
  onDisplaysChange(listDrawingDisplays());
}

/** A tela da prancheta escolhida nos ajustes (null = escolha automática). */
function setDrawingPadDisplay(id) {
  padDisplayChoice = id === null || id === undefined || id === '' ? null : String(id).slice(0, 40);
  if (current && current.enabled) syncSceneDrawing(current);
}

/** Existe uma tela para a prancheta, fora a tela que vai receber o desenho? */
function hasDrawingPadDisplay(referenceBounds) {
  const recorded = referenceBounds ? screen.getDisplayMatching(referenceBounds) : getRecordedDisplay();
  return Boolean(pickPadDisplay(recorded));
}

/** O desenho está na tela agora. */
function isSceneDrawingOn() {
  return Boolean(current && current.enabled);
}

/**
 * @param {object} options
 * @param {Electron.IpcMain} options.ipcMain
 * @param {() => void} [options.onScreenLockChange] - a trava da tela de trás mudou
 * @param {() => Electron.Rectangle|null} [options.getCameraBounds] - onde está a
 *   câmera flutuante na tela (null se ela não está à vista)
 * @param {(displays: object) => void} [options.onDisplaysChange] - uma tela foi
 *   ligada, desligada ou mudou
 * @param {(look: {blur: number, dim: number}, origem?: {board: boolean}) => void} [options.onLookChange] - a
 *   prancheta mexeu no desfoque ou no escurecimento da tela
 */
function initSceneDrawing(options) {
  const { ipcMain } = options;
  if (typeof options.onScreenLockChange === 'function') onScreenLockChange = options.onScreenLockChange;
  if (typeof options.getCameraBounds === 'function') getCameraBounds = options.getCameraBounds;
  if (typeof options.onDisplaysChange === 'function') onDisplaysChange = options.onDisplaysChange;
  if (typeof options.onLookChange === 'function') onLookChange = options.onLookChange;

  ipcMain.on('drawing:padEvent', handlePadEvent);
  ipcMain.on('drawing:padMirror', handlePadMirror);
  ipcMain.on('drawing:padLook', handlePadLook);
  ipcMain.handle('drawing:padSave', handlePadSave);
  ipcMain.handle('drawing:padList', handlePadList);
  ipcMain.handle('drawing:padOpen', handlePadOpen);

  screen.on('display-added', notifyDisplaysChanged);
  screen.on('display-removed', notifyDisplaysChanged);
  screen.on('display-metrics-changed', notifyDisplaysChanged);
}

module.exports = { initSceneDrawing, syncSceneDrawing, closeSceneDrawing, settleBoardLook, isSceneScreenLocked, unlockSceneScreen, isSceneDrawingOn, hasDrawingPadDisplay, listDrawingDisplays, setDrawingPadDisplay };
