// Trazido do Clacut (main/scene-veil.js, commit 3283423), com os mesmos nomes, para comparar com a origem. Diferenças: o
// módulo nativo do desfoque chama-se desfoque.node (nativo/window-blur.mm, compilado pelo build.sh) e fica nos recursos do
// aplicativo montado, ou em out/ rodando do código; quem pede o véu é o desenho na tela (main.js, sincronizarDesenho),
// com o desfoque e o escurecimento escolhidos na prancheta, e não uma cena; e o desfoque só é pedido ao sistema um
// instante depois de a janela aparecer (BLUR_SETTLE_MS, a espera está em paintBlur).

/**
 * Véu sobre a tela gravada: desfoca e escurece o que estiver nela (um slide, o
 * navegador, a câmera), para o desenho feito por cima se destacar.
 *
 * São duas janelas que cobrem a
 * tela, transparentes aos cliques: uma desfoca o que está atrás e a outra
 * escurece.
 *
 * O desfoque é o do servidor de janelas do macOS, pedido por um módulo nativo
 * (native/window-blur.mm): não muda as cores e tem raio regulável, então a
 * imagem vai borrando aos poucos conforme a intensidade sobe.
 *
 * Reserva, se o módulo faltar ou o sistema recusar: o vidro fosco do macOS
 * (vibrancy). Ele tem força fixa, então a intensidade vira a opacidade da
 * janela (mistura a imagem nítida com a fosca), e ele acinzenta as cores.
 *
 * A janela que escurece fica sempre por cima da que desfoca. Ao contrário, o
 * vidro fosco pegaria a imagem já escurecida e poria o tom dele por cima: o
 * preto vira cinza e a tela fica esbranquiçada em vez de escura.
 */

'use strict';

const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const FADE_MS = 200;
const STEP_MS = 16;
const EMPTY_PAGE = 'data:text/html,<html><body style="margin:0;background:transparent"></body></html>';
const BLACK_PAGE = 'data:text/html,<html><body style="margin:0;background:%23000"></body></html>';
// O desfoque do sistema só aparece onde a janela tem algum conteúdo: um preto
// quase transparente basta e não escurece nada que se note.
const BLUR_PAGE = 'data:text/html,<html><body style="margin:0;background:rgba(0,0,0,0.004)"></body></html>';
// Raio máximo que o sistema aceita: acima disso o resultado não muda (medido).
// Equivale a um desfoque gaussiano de uns 21 px.
const MAX_BLUR_RADIUS = 64;
const NATIVE_BLUR_FILE = 'desfoque.node';
// O sistema só desfoca a janela que já está na tela. Pedido no mesmo instante em que ela aparece, ele responde que
// aceitou e não desfoca, e os pedidos seguintes também não pegam (medido em 05/12/2026 no aplicativo montado, com o
// Electron 45: sem espera, nada; com 16 ms, 50 ms, 150 ms ou 400 ms de espera, desfoca). Por isso o pedido espera.
const BLUR_SETTLE_MS = 150;

let blurWindow = null;
let dimWindow = null;
let shown = { blur: 0, dim: 0 };
let target = { blur: 0, dim: 0 };
let fadeTimer = null;
// Módulo do desfoque: undefined = ainda não procurado, null = usar a reserva.
let nativeBlur;
// Raio que a janela do desfoque tem agora (-1 = aplicar de novo).
let appliedRadius = -1;
// A janela do desfoque acabou de aparecer: o raio só é pedido quando esta espera acabar.
let blurSettleTimer = null;
let veilBounds = null;

function isAlive(win) {
  return Boolean(win && !win.isDestroyed());
}

function nativeBlurPath() {
  // No aplicativo montado o módulo vai nos recursos; rodando do código, em out/.
  const packaged = path.join(process.resourcesPath || '', NATIVE_BLUR_FILE);
  if (app.isPackaged && fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, '..', 'out', NATIVE_BLUR_FILE);
}

function getNativeBlur() {
  if (nativeBlur !== undefined) return nativeBlur;
  nativeBlur = null;
  if (process.platform !== 'darwin') return nativeBlur;
  try {
    const loaded = require(nativeBlurPath());
    if (typeof loaded.setBlur === 'function') nativeBlur = loaded;
  } catch (err) {
    console.warn('[Desenho] Desfoque nativo indisponível, usando o vidro fosco do sistema:', err.message);
  }
  return nativeBlur;
}

function blurRadius(amount) {
  return amount > 0.001 ? Math.max(1, Math.round(amount * MAX_BLUR_RADIUS)) : 0;
}

function createVeilWindow(extra, page) {
  const win = new BrowserWindow({
    frame: false,
    hasShadow: false,
    focusable: false,
    show: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // Cobre a tela inteira, inclusive a barra de menus do macOS.
    enableLargerThanScreen: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    ...extra
  });
  win.setHasShadow(false);
  // O que está embaixo continua recebendo os cliques.
  win.setIgnoreMouseEvents(true);
  // Por cima da câmera, por baixo do desenho e do painel da gravação.
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  win.setOpacity(0);
  win.loadURL(page);
  return win;
}

function stopBlurSettle() {
  clearTimeout(blurSettleTimer);
  blurSettleTimer = null;
}

function createBlurWindow() {
  const transparent = { transparent: true, backgroundColor: '#00000000' };
  appliedRadius = -1;
  stopBlurSettle();
  if (getNativeBlur()) {
    blurWindow = createVeilWindow(transparent, BLUR_PAGE);
    // Antes de a página aparecer não há o que desfocar: aplica de novo.
    const loading = blurWindow;
    loading.webContents.once('did-finish-load', () => {
      if (blurWindow !== loading) return;
      appliedRadius = -1;
      paint();
    });
  } else {
    blurWindow = createVeilWindow({
      ...transparent,
      // Dos materiais do macOS, o que menos muda as cores do que está atrás
      // (medido: mesmo desfoque dos outros, preto menos acinzentado).
      vibrancy: 'hud',
      // Sem isto o efeito some quando a janela não está em foco (nunca está).
      visualEffectState: 'active'
    }, EMPTY_PAGE);
  }
  const created = blurWindow;
  created.on('closed', () => { if (blurWindow === created) blurWindow = null; });
  if (veilBounds) created.setBounds(veilBounds, false);
}

/** O sistema recusou o desfoque: troca a janela pela do vidro fosco. */
function fallBackToVibrancy() {
  console.warn('[Desenho] O sistema recusou o desfoque nativo, usando o vidro fosco.');
  nativeBlur = null;
  if (isAlive(blurWindow)) blurWindow.destroy();
  createBlurWindow();
}

function ensureWindows() {
  if (!isAlive(blurWindow)) createBlurWindow();
  if (!isAlive(dimWindow)) {
    dimWindow = createVeilWindow({ backgroundColor: '#000000' }, BLACK_PAGE);
    dimWindow.on('closed', () => { dimWindow = null; });
  }
}

/** Mostra ou esconde a janela conforme a opacidade; devolve true se apareceu. */
function showAt(win, opacity) {
  if (!isAlive(win)) return false;
  win.setOpacity(opacity);
  if (opacity > 0.001) {
    if (win.isVisible()) return false;
    win.showInactive();
    return true;
  }
  if (win.isVisible()) win.hide();
  return false;
}

function paintBlur() {
  if (!getNativeBlur()) return showAt(blurWindow, shown.blur);

  // Desfoque de verdade: a janela fica inteira e o que varia é o raio.
  const radius = blurRadius(shown.blur);
  const appeared = showAt(blurWindow, radius > 0 ? 1 : 0);
  if (appeared) {
    appliedRadius = -1;
    stopBlurSettle();
    blurSettleTimer = setTimeout(() => {
      blurSettleTimer = null;
      paint();
    }, BLUR_SETTLE_MS);
  }
  if (radius === 0) stopBlurSettle();
  // Acabou de aparecer: o raio que estiver valendo é pedido quando a espera acabar.
  if (blurSettleTimer) return appeared;
  if (!isAlive(blurWindow) || radius === appliedRadius) return appeared;
  if (!nativeBlur.setBlur(blurWindow.getNativeWindowHandle(), radius)) {
    fallBackToVibrancy();
    return showAt(blurWindow, shown.blur);
  }
  appliedRadius = radius;
  return appeared;
}

function paint() {
  const blurAppeared = paintBlur();
  const appeared = showAt(dimWindow, shown.dim) || blurAppeared;
  // Uma janela que acaba de aparecer fica na frente das outras do mesmo
  // nível: a que escurece volta para cima da que desfoca.
  if (appeared && isAlive(dimWindow) && dimWindow.isVisible()) dimWindow.moveTop();
}

function stopFade() {
  clearInterval(fadeTimer);
  fadeTimer = null;
}

function fadeTo(next, duration) {
  target = next;
  stopFade();
  if (!(duration > 0)) {
    shown = { ...target };
    paint();
    return;
  }

  const from = { ...shown };
  const startedAt = Date.now();
  fadeTimer = setInterval(() => {
    const progress = Math.min(1, (Date.now() - startedAt) / duration);
    shown = {
      blur: from.blur + (target.blur - from.blur) * progress,
      dim: from.dim + (target.dim - from.dim) * progress
    };
    paint();
    if (progress >= 1) stopFade();
  }, STEP_MS);
}

function clampFraction(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : 0;
}

/**
 * @param {object|null} next - null tira o véu; senão: display (a tela gravada),
 *   blur e dim (0 a 1) e, opcional, duration em ms (0 muda de uma vez).
 */
function syncSceneVeil(next) {
  const wanted = next
    ? { blur: clampFraction(next.blur), dim: clampFraction(next.dim) }
    : { blur: 0, dim: 0 };
  const visible = wanted.blur > 0 || wanted.dim > 0;

  if (!visible && !isAlive(blurWindow) && !isAlive(dimWindow)) return;
  if (visible) {
    veilBounds = next.display.bounds;
    ensureWindows();
    for (const win of [blurWindow, dimWindow]) win.setBounds(veilBounds, false);
  }
  if (wanted.blur === target.blur && wanted.dim === target.dim) return;
  fadeTo(wanted, next && Number.isFinite(next.duration) ? next.duration : FADE_MS);
}

/** O véu está (ou está ficando) visível. */
function isSceneVeilActive() {
  return target.blur > 0 || target.dim > 0;
}

/** O console fechou: o véu vai embora com o desenho. */
function closeSceneVeil() {
  stopFade();
  stopBlurSettle();
  shown = { blur: 0, dim: 0 };
  target = { blur: 0, dim: 0 };
  if (isAlive(blurWindow)) blurWindow.destroy();
  if (isAlive(dimWindow)) dimWindow.destroy();
  blurWindow = null;
  dimWindow = null;
  appliedRadius = -1;
}

module.exports = { syncSceneVeil, isSceneVeilActive, closeSceneVeil };
