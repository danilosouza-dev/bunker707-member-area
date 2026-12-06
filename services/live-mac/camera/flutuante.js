// A camera flutuante no processo principal: a janela transparente, sempre por cima, que mostra a camera em cima da tela
// compartilhada; os dois tamanhos (normal e grande), a troca animada, redimensionar pela borda, encostar nos cantos e os
// atalhos que valem de qualquer lugar enquanto ela esta aberta; e as cenas (arranjos da camera com atalho proprio: esconder,
// esmaecer, a posicao propria de uma cena, e a cena que entra por cima sem mexer na camera).
//
// Trazido do Clacut (main/recorder.js, commit 3283423) com os mesmos nomes, para comparar com a origem. Ficou de fora o
// que e do gravador (o widget). O desenho na tela fica em ../desenho e pergunta a esta camera onde ela esta (getBounds,
// getPlacement, onPlaced). Diferencas: a camera abre na tela compartilhada, e nao na principal; encosta nos cantos da tela
// em que esta; avisa quem a abriu (onChange, onResized, onMoved, onScenes) em vez de falar com a janela do gravador; quem
// liga o desenho e o veu de uma cena e o aplicativo (main.js, pelo onScenes), e nao este arquivo; os atalhos das cenas
// entram no sistema enquanto ha o que apresentar (setScenesArmed: a live com a tela, a camera ou o desenho), e nao so com
// a camera aberta; e a cena que nao mexe na camera (a do desenho) vale tambem com a camera fechada.
'use strict';

const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('node:path');
const { TRANSITION_DURATION_MS, relativeTo, sameBounds, unionBounds } = require('./bubble-transition');
const {
  FADE_DURATION_MS,
  findSceneIdForCameraState,
  formatAccelerator,
  frameFromBounds,
  getSceneCameraTarget,
  getSceneLook,
  isOverlayScene,
  normalizeScenes,
  resolveSceneTransition,
  sameLook
} = require('./recording-scenes');
const { normalizeCameraShortcuts, getSizeAccelerators, getMoveAccelerators } = require('./camera-shortcuts');
const { normalizeResizeEdge, getResizedBounds, fitsInside, MAX_SIZE_PX: BUBBLE_MAX_SIZE_PX } = require('./bubble-resize');
const { getLargeBounds, getLargeLayout, getOpenPosition, getSnapPosition, normalizeWebcamConfig } = require('./camera-config');

let webcamBubbleWindow = null;
let slideInterval = null;
// onSceneShortcut: o atalho de uma cena foi apertado. Sem quem ouca, a cena entra direto; o aplicativo ouve para abrir a
// camera quando a cena precisa dela.
let listeners = { onChange: () => {}, onMoved: () => {}, onPlaced: () => {}, onResized: () => {}, onScenes: () => {}, onSceneShortcut: (id) => applyScene(id) };

// ─── Dois tamanhos da camera flutuante (normal ↔ grande) ───
let bubbleSizeMode = 'small'; // 'small' | 'large'
// O tamanho grande personalizado passou da area livre da tela e esta por cima da barra de menus e do Dock.
let bubbleAboveSystemBars = false;
let bubbleSmallBounds = null; // posicao/tamanho normal, para voltar a ele
let bubbleConfig = null; // ultima configuracao normalizada
let bubbleResizeSyncPausedUntil = 0;
// ─── Cenas (arranjos da camera com atalho proprio) ───
// Tamanho grande pedido pela cena em uso; vale no lugar do tamanho grande dos ajustes ('fullscreen' | 'custom' | 'frame'),
// ou null para seguir os ajustes. 'frame' e a posicao propria da cena, guardada em bubbleSceneFrame: um segundo lugar da
// camera, como a tela cheia, que deixa o tamanho normal guardado para a volta.
let bubbleLargeOverride = null;
let bubbleSceneFrame = null;
// Aparencia da imagem (desfoque e escurecimento) que a janela da camera ja recebeu.
let bubbleLook = { blur: 0, dim: 0 };
// Duracao da mudanca de aparencia fora de uma troca de cena, e ao arrastar o controle na tela de cenas.
const BUBBLE_LOOK_DEFAULT_MS = 200;
const BUBBLE_LOOK_ADJUST_MS = 90;
// Camera escondida por uma cena: a janela continua aberta, com a camera ligada, para reaparecer sem esperar o hardware.
let bubbleHidden = false;
let recordingScenes = [];
let activeSceneId = null;
// Cena que nao mexe na camera, ligada por cima da cena ativa (null = nenhuma). A cena ativa continua dizendo como a
// camera esta; esta acrescenta o desenho e o veu sobre a tela.
let overlaySceneId = null;
// Cena pedida enquanto outra troca ainda estava em andamento.
let pendingSceneId = null;
// Depois de uma troca manual (barra de espaco, Esc), a cena marcada como ativa passa a ser a que corresponde ao estado da camera.
let sceneFollowsCamera = true;
const sceneShortcuts = new Map(); // atalho registrado → id da cena
const sceneShortcutFailures = new Set(); // cenas cujo atalho o sistema recusou
// Atalhos da ultima lista recebida, para nao registrar tudo de novo quando so muda outro campo.
let sceneShortcutSignature = null;
// Ha o que apresentar (a live com a tela, a camera ou o desenho): os atalhos das cenas entram no sistema.
let scenesArmed = false;
// A pagina da camera terminou de carregar (so entao ela responde as trocas de cena), e a cena pedida antes disso.
let bubbleLoaded = false;
let sceneOnLoad = null;
// Folga para a janela da camera responder a uma metade do esmaecer.
const BUBBLE_FADE_SLACK_MS = 700;

// Troca de tamanho em andamento (null quando parada). A janela nao e animada pelo sistema: ela cobre de uma vez a area que
// contem o tamanho de partida e o de chegada e a camera e animada dentro dela.
let bubbleTransition = null;
let bubbleTransitionSeq = 0;
let bubbleReapplyAfterTransition = false;
// Folgas para a janela da camera responder; passado o prazo, o tamanho final e aplicado direto para a camera nunca ficar
// presa no meio do caminho.
const BUBBLE_TRANSITION_READY_TIMEOUT_MS = 1000;
const BUBBLE_TRANSITION_DONE_SLACK_MS = 900;

// Atalhos que valem de qualquer lugar, so enquanto a camera flutuante esta aberta; fora disso as combinacoes continuam dos
// outros programas. '' quer dizer o padrao (camera-shortcuts.js).
let cameraShortcuts = normalizeCameraShortcuts(null, process.platform);
let bubbleSizeShortcut = null;
const bubbleSnapShortcuts = new Set();
// A tela de ajustes esta gravando um atalho: a combinacao tem de chegar ao campo.
let shortcutsSuspended = false;

function isBubbleOpen() {
  return Boolean(webcamBubbleWindow && !webcamBubbleWindow.isDestroyed());
}

function registerBubbleSizeShortcut() {
  if (bubbleSizeShortcut || shortcutsSuspended) return;
  for (const accelerator of getSizeAccelerators(cameraShortcuts, process.platform)) {
    try {
      if (globalShortcut.register(accelerator, toggleBubbleSizeMode)) {
        bubbleSizeShortcut = accelerator;
        return;
      }
    } catch (err) {
      console.warn(`[camera] Falha ao registrar ${accelerator}:`, err.message);
    }
  }
  console.warn('[camera] Nenhum atalho disponivel para o tamanho da camera.');
}

function unregisterBubbleSizeShortcut() {
  if (!bubbleSizeShortcut) return;
  try {
    globalShortcut.unregister(bubbleSizeShortcut);
  } catch (err) {
    console.warn('[camera] Falha ao remover o atalho da camera:', err.message);
  }
  bubbleSizeShortcut = null;
}

function unregisterBubbleSnapShortcuts() {
  for (const accelerator of bubbleSnapShortcuts) {
    try {
      globalShortcut.unregister(accelerator);
    } catch (err) {
      console.warn(`[camera] Falha ao remover o atalho ${accelerator}:`, err.message);
    }
  }
  bubbleSnapShortcuts.clear();
}

/** Registra as setas de encostar no sistema. A combinacao que o sistema recusa fica de fora, sem aviso. */
function registerBubbleSnapShortcuts() {
  unregisterBubbleSnapShortcuts();
  if (!isBubbleOpen() || shortcutsSuspended) return;
  for (const [accelerator, edge] of Object.entries(getMoveAccelerators(cameraShortcuts, process.platform))) {
    try {
      if (globalShortcut.register(accelerator, () => snapWebcamBubble(edge))) bubbleSnapShortcuts.add(accelerator);
    } catch (err) {
      console.warn(`[camera] Falha ao registrar ${accelerator}:`, err.message);
    }
  }
}

/** Tamanho grande em vigor: o da cena em uso ou, sem cena, o dos ajustes. */
function getBubbleLargeMode() {
  return bubbleLargeOverride || bubbleConfig?.largeMode || 'fullscreen';
}

/** Tela em que a camera esta (pelo lugar do tamanho normal, que e o que ancora o grande). */
function getBubbleDisplay() {
  const win = webcamBubbleWindow;
  const anchor = bubbleSmallBounds || (win && !win.isDestroyed() ? win.getBounds() : null);
  return anchor ? screen.getDisplayMatching(anchor) : screen.getPrimaryDisplay();
}

function getBubbleLargeLayout() {
  return getLargeLayout(bubbleConfig, getBubbleLargeMode(), getBubbleDisplay().bounds);
}

/** A camera esta no tamanho grande personalizado, que tem formato proprio. */
function isBubbleCustomLarge() {
  return bubbleSizeMode === 'large' && getBubbleLargeLayout() === 'custom';
}

function isBubbleFullscreen() {
  return !bubbleHidden && bubbleSizeMode === 'large' && getBubbleLargeLayout() === 'fullscreen';
}

/** A camera esta na posicao propria de uma cena (e nao escondida). */
function isBubbleInSceneFrame() {
  return !bubbleHidden && bubbleSizeMode === 'large' && getBubbleLargeMode() === 'frame';
}

/** Onde a janela da camera esta, ou vai estar ao fim da troca de tamanho em andamento. */
function getBubbleSettledBounds() {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed()) return null;
  if (bubbleTransition?.kind === 'size') return bubbleTransition.target;
  return win.getBounds();
}

/** Lugar atual da camera no formato guardado nas cenas (fracoes da tela). */
function getBubbleFrame() {
  const bounds = getBubbleSettledBounds();
  if (!bounds) return null;
  return frameFromBounds(bounds, screen.getDisplayMatching(bounds).bounds);
}

/** Estado da camera no formato usado pelas cenas. */
function getBubbleCameraState() {
  const largeMode = bubbleSizeMode === 'large' ? getBubbleLargeMode() : null;
  return {
    hidden: bubbleHidden,
    sizeMode: bubbleSizeMode,
    largeMode,
    // Onde a camera realmente esta: se foi arrastada, ja nao e a posicao da cena.
    frame: largeMode === 'frame' ? getBubbleFrame() : null
  };
}

function getLargeBubbleBounds(config, smallBounds) {
  return getLargeBounds({ config, smallBounds, display: screen.getDisplayMatching(smallBounds), largeMode: getBubbleLargeMode(), frame: bubbleSceneFrame });
}

function getState() {
  return {
    open: isBubbleOpen(),
    // Escondida por uma cena: a janela existe, mas nao aparece.
    hidden: isBubbleOpen() && bubbleHidden,
    mode: bubbleSizeMode,
    fullscreen: isBubbleOpen() && isBubbleFullscreen(),
    customLarge: isBubbleOpen() && isBubbleCustomLarge(),
    // O atalho que entrou no sistema, como o Electron escreve e como se mostra ("⌘⇧ Espaço").
    accelerator: bubbleSizeShortcut || '',
    shortcut: bubbleSizeShortcut ? formatAccelerator(bubbleSizeShortcut, process.platform) : '',
    hasShortcut: Boolean(bubbleSizeShortcut),
    // As quatro setas de encostar entraram no sistema.
    hasMoveShortcut: bubbleSnapShortcuts.size === 4
  };
}

/** A janela da camera na tela agora (null com ela fechada): o desenho na tela deixa os cliques passarem para ela. */
function getBounds() {
  return isBubbleOpen() && !bubbleHidden ? webcamBubbleWindow.getBounds() : null;
}

/**
 * Onde a camera esta, ou vai estar ao fim da troca de tamanho em andamento, e como aparece (null com ela fechada). E o
 * que a prancheta do desenho mostra no lugar da camera (no Clacut: getBubbleSettledBounds e getBubbleRadiusPercent).
 */
function getPlacement() {
  if (!isBubbleOpen() || !bubbleConfig || bubbleHidden) return null;
  return {
    bounds: getBubbleSettledBounds(),
    fullscreen: isBubbleFullscreen(),
    radiusPercent: Number.parseFloat(isBubbleCustomLarge() ? bubbleConfig.largeRadius : bubbleConfig.borderRadius) || 0
  };
}

function notifyBubbleSizeMode() {
  const payload = getState();
  if (isBubbleOpen()) webcamBubbleWindow.webContents.send('webcam:size-mode', payload);
  listeners.onChange(payload);
}

/** Poe a janela direto no tamanho final de um modo, sem animacao. */
function settleBubbleWindow(win, target, fullscreen) {
  // Estas mudancas de tamanho sao do aplicativo, nao de quem arrasta a borda: nao viram tamanho novo nos ajustes.
  bubbleResizeSyncPausedUntil = Date.now() + 700;
  win.setAspectRatio(fullscreen ? 0 : target.width / target.height);
  // Em tela cheia fica acima da barra de menus e do Dock. O tamanho grande que nao cabe na area livre da tela tambem,
  // senao as barras cobririam a camera.
  bubbleAboveSystemBars = !fullscreen && bubbleSizeMode === 'large' && getBubbleLargeLayout() === 'custom'
    && !fitsInside(target, screen.getDisplayMatching(target).workArea);
  win.setAlwaysOnTop(true, fullscreen || bubbleAboveSystemBars ? 'screen-saver' : 'floating');
  win.setBounds(target, false);
}

/** Poe a janela no tamanho normal ou no grande em vigor e atualiza o estado, sem animacao e sem avisar ninguem. */
function settleBubbleSizeMode(win, mode) {
  stopSlide();
  if (mode === 'large') {
    if (bubbleSizeMode === 'small' || !bubbleSmallBounds) bubbleSmallBounds = win.getBounds();
    bubbleSizeMode = 'large';
    const target = getLargeBubbleBounds(bubbleConfig, bubbleSmallBounds);
    settleBubbleWindow(win, target, getBubbleLargeLayout() === 'fullscreen');
  } else {
    bubbleSizeMode = 'small';
    bubbleLargeOverride = null;
    bubbleSceneFrame = null;
    settleBubbleWindow(win, bubbleSmallBounds || win.getBounds(), false);
    bubbleSmallBounds = null;
  }
}

/** Leva a camera para o tamanho normal ou para o grande, sem animacao (os ajustes mudaram com a camera aberta). */
function applyBubbleSizeMode(mode) {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed() || !bubbleConfig || bubbleTransition) return;
  settleBubbleSizeMode(win, mode);
  notifyBubbleSizeMode();
}

/**
 * Troca de tamanho com transicao suave.
 *
 * Animar a janela pelo sistema (setBounds com animacao) trava a imagem: o conteudo nao e redesenhado enquanto a janela
 * muda de tamanho, e quem assiste ve a camera congelada e depois o tamanho final. Por isso a janela passa de uma vez a
 * cobrir o "palco" (a area que contem a partida e a chegada, transparente em volta da camera) e a propria janela da camera
 * anima a imagem, quadro a quadro, de um tamanho ao outro.
 *
 * Sequencia: avisa a janela da camera → ela responde que esta pronta → a janela vai para o palco → a camera anima → a
 * janela vai para o tamanho final.
 */
function startBubbleSizeTransition(mode, { largeMode = null, frame = null } = {}) {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed() || !bubbleConfig) return;
  if (bubbleTransition) return; // uma troca por vez
  stopSlide();

  const from = win.getBounds();
  const fromFullscreen = isBubbleFullscreen();
  const fromCustomLarge = isBubbleCustomLarge();
  let target;
  let toFullscreen = false;

  if (mode === 'large') {
    // Vindo do tamanho normal, guarda-o para a volta; entre dois tamanhos grandes, o normal guardado continua valendo.
    if (bubbleSizeMode === 'small' || !bubbleSmallBounds) bubbleSmallBounds = from;
    bubbleLargeOverride = largeMode;
    bubbleSceneFrame = largeMode === 'frame' ? frame : null;
    toFullscreen = getBubbleLargeLayout() === 'fullscreen';
    target = getLargeBubbleBounds(bubbleConfig, bubbleSmallBounds);
  } else {
    target = bubbleSmallBounds || from;
    bubbleLargeOverride = null;
    bubbleSceneFrame = null;
  }
  bubbleSizeMode = mode;

  if (sameBounds(from, target)) {
    // Nada para animar (o tamanho grande igual ao normal).
    settleBubbleWindow(win, target, toFullscreen);
    if (mode === 'small') bubbleSmallBounds = null;
    notifyBubbleSizeMode();
    return;
  }

  const stage = unionBounds(from, target);
  const transition = { id: ++bubbleTransitionSeq, kind: 'size', mode, stage, target, toFullscreen, coversScreen: fromFullscreen || toFullscreen, staged: false, timer: null };
  bubbleTransition = transition;
  bubbleResizeSyncPausedUntil = Date.now() + TRANSITION_DURATION_MS + 1500;

  win.setAspectRatio(0);
  if (transition.coversScreen) win.setAlwaysOnTop(true, 'screen-saver');
  // O palco e maior que a camera: os cliques na parte transparente passam para o que esta atras enquanto a animacao roda.
  win.setIgnoreMouseEvents(true);

  win.webContents.send('webcam:size-transition', {
    id: transition.id,
    mode,
    duration: TRANSITION_DURATION_MS,
    stage: { width: stage.width, height: stage.height },
    from: relativeTo(from, stage),
    to: relativeTo(target, stage),
    fromFullscreen,
    toFullscreen,
    // O tamanho grande personalizado tem o proprio arredondamento.
    fromCustomLarge,
    toCustomLarge: isBubbleCustomLarge(),
    stageResize: !sameBounds(from, stage),
    finalResize: !sameBounds(stage, target)
  });

  transition.timer = setTimeout(() => {
    console.warn('[camera] A camera nao respondeu a troca de tamanho; aplicando direto.');
    finishBubbleSizeTransition(transition.id, { cancelled: true });
  }, BUBBLE_TRANSITION_READY_TIMEOUT_MS);

  notifyBubbleSizeMode();
}

/** A janela da camera ja fixou a imagem no lugar: pode abrir o palco. */
function stageBubbleSizeTransition(id) {
  const transition = bubbleTransition;
  const win = webcamBubbleWindow;
  if (!transition || transition.kind !== 'size' || transition.id !== id || transition.staged) return;
  if (!win || win.isDestroyed()) return;

  transition.staged = true;
  clearTimeout(transition.timer);
  win.setBounds(transition.stage, false);

  transition.timer = setTimeout(() => {
    console.warn('[camera] A troca de tamanho nao terminou a tempo; aplicando direto.');
    finishBubbleSizeTransition(transition.id, { cancelled: true });
  }, TRANSITION_DURATION_MS + BUBBLE_TRANSITION_DONE_SLACK_MS);
}

/** Fim da animacao: a janela assume o tamanho final e volta a receber cliques. */
function finishBubbleSizeTransition(id, { cancelled = false } = {}) {
  const transition = bubbleTransition;
  if (!transition || transition.kind !== 'size' || transition.id !== id) return;

  clearTimeout(transition.timer);
  bubbleTransition = null;

  const win = webcamBubbleWindow;
  if (win && !win.isDestroyed()) {
    if (cancelled) win.webContents.send('webcam:size-transition-cancel', { id });
    settleBubbleWindow(win, transition.target, transition.toFullscreen);
    win.setIgnoreMouseEvents(false);
    if (transition.mode === 'small') bubbleSmallBounds = null;
  }

  notifyBubbleSizeMode();
  afterBubbleTransition();
}

/**
 * Esmaecer: a camera some onde esta, a janela troca de tamanho invisivel e a camera reaparece no estado de chegada. Tambem
 * e o caminho de toda troca em que a camera esta escondida na partida ou na chegada (com duracao zero no corte seco),
 * porque garante que a janela nunca apareca com imagem antiga.
 *
 * Sequencia: pede a janela da camera para sumir → ela avisa que sumiu → a janela troca de tamanho (ou e escondida) → pede
 * para reaparecer → fim.
 *
 * @param {{hidden: boolean, sizeMode: string|null, largeMode: string|null}} target
 * @param {number} duration - Duracao de cada metade, em ms
 */
function startBubbleFadeTransition(target, duration) {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed() || !bubbleConfig) return;
  if (bubbleTransition) return; // uma troca por vez
  if (bubbleHidden && target.hidden) return; // ja escondida
  stopSlide();

  const toFullscreen = !target.hidden && target.sizeMode === 'large' && target.largeMode === 'fullscreen';
  const transition = { id: ++bubbleTransitionSeq, kind: 'fade', phase: null, target, duration, coversScreen: isBubbleFullscreen() || toFullscreen, timer: null };
  bubbleTransition = transition;
  bubbleResizeSyncPausedUntil = Date.now() + duration * 2 + 1500;

  // Invisivel, a janela nao pode ficar no caminho dos cliques.
  win.setIgnoreMouseEvents(true);

  if (bubbleHidden) {
    revealBubbleForFade(transition);
  } else {
    sendBubbleFadePhase(transition, 'out');
  }
}

function sendBubbleFadePhase(transition, phase, size = null) {
  const win = webcamBubbleWindow;
  transition.phase = phase;
  // A aparencia da cena de chegada entra com a camera ainda invisivel.
  const look = phase === 'in' ? getActiveSceneLook() : null;
  if (look) bubbleLook = look;
  win.webContents.send('webcam:fade', { id: transition.id, phase, duration: transition.duration, size, look });

  clearTimeout(transition.timer);
  transition.timer = setTimeout(() => {
    console.warn(`[camera] A camera nao respondeu ao esmaecer (${phase}); seguindo adiante.`);
    advanceBubbleFade(transition.id, phase, { timedOut: true });
  }, transition.duration + BUBBLE_FADE_SLACK_MS);
}

/** A camera esta invisivel: poe a janela no estado de chegada e pede para a imagem reaparecer. */
function revealBubbleForFade(transition) {
  const win = webcamBubbleWindow;
  const { target } = transition;

  if (target.sizeMode === 'large') {
    bubbleLargeOverride = target.largeMode;
    bubbleSceneFrame = target.largeMode === 'frame' ? target.frame : null;
  }
  settleBubbleSizeMode(win, target.sizeMode === 'large' ? 'large' : 'small');

  if (bubbleHidden) {
    bubbleHidden = false;
    win.showInactive();
  }
  notifyBubbleSizeMode();

  const [width, height] = win.getSize();
  sendBubbleFadePhase(transition, 'in', { width, height });
}

/** A janela da camera terminou uma metade do esmaecer. */
function advanceBubbleFade(id, phase, { timedOut = false } = {}) {
  const transition = bubbleTransition;
  if (!transition || transition.kind !== 'fade' || transition.id !== id || transition.phase !== phase) return;

  clearTimeout(transition.timer);
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed()) {
    bubbleTransition = null;
    return;
  }

  if (phase === 'out' && !transition.target.hidden) {
    revealBubbleForFade(transition);
    return;
  }

  if (phase === 'out') {
    win.hide();
    bubbleHidden = true;
  } else if (timedOut) {
    // Sem resposta: garante a camera visivel em vez de presa transparente.
    win.webContents.send('webcam:fade-cancel', { id });
  }

  bubbleTransition = null;
  win.setIgnoreMouseEvents(false);
  notifyBubbleSizeMode();
  afterBubbleTransition();
}

/**
 * Tarefas que ficaram esperando a transicao terminar: ajuste de configuracao feito no meio dela e a ultima cena pedida
 * nesse intervalo.
 */
function afterBubbleTransition() {
  if (bubbleReapplyAfterTransition) {
    bubbleReapplyAfterTransition = false;
    syncBubbleWindowToConfig();
  }

  const queuedSceneId = pendingSceneId;
  pendingSceneId = null;
  if (queuedSceneId && queuedSceneId !== activeSceneId) {
    applyScene(queuedSceneId);
    return;
  }

  syncActiveSceneToCamera();
}

/** Ajusta a janela ja aberta aos ajustes atuais. Durante uma troca de tamanho, fica para o fim dela. */
function syncBubbleWindowToConfig() {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed() || !bubbleConfig) return;

  if (bubbleTransition) {
    bubbleReapplyAfterTransition = true;
    return;
  }

  const { width, height } = bubbleConfig;
  if (bubbleSizeMode === 'large') {
    // No tamanho grande: guarda o novo tamanho normal para a volta e reaplica o grande (o modo ou a largura podem ter mudado).
    if (bubbleSmallBounds) bubbleSmallBounds = { ...bubbleSmallBounds, width, height };
    // Na posicao propria de uma cena, a camera fica onde esta (pode ter sido arrastada e ainda nao guardada); so o
    // formato acompanha os ajustes.
    if (isBubbleInSceneFrame()) bubbleSceneFrame = getBubbleFrame() || bubbleSceneFrame;
    applyBubbleSizeMode('large');
  } else {
    const [currentWidth, currentHeight] = win.getSize();
    if (currentWidth === width && currentHeight === height) return;
    bubbleResizeSyncPausedUntil = Date.now() + 700;
    win.setAspectRatio(width / height);
    // Diferente do Clacut (la e so setSize, e a camera encostada no canto de baixo a direita crescia para fora da tela): o
    // tamanho novo cresce a partir do canto em que a camera esta, como o tamanho grande personalizado, e fica dentro da tela.
    const before = win.getBounds();
    const area = screen.getDisplayMatching(before).workArea;
    const fromRight = before.x + before.width / 2 > area.x + area.width / 2;
    const fromBottom = before.y + before.height / 2 > area.y + area.height / 2;
    const inside = (value, min, max) => Math.max(min, Math.min(value, max));
    win.setBounds({
      x: inside(fromRight ? before.x + before.width - width : before.x, area.x, area.x + area.width - width),
      y: inside(fromBottom ? before.y + before.height - height : before.y, area.y, area.y + area.height - height),
      width,
      height
    });
  }
}

function toggleBubbleSizeMode() {
  if (bubbleTransition) return;
  sceneFollowsCamera = true;

  if (bubbleHidden) {
    // Escondida por uma cena: o atalho traz a camera de volta como estava, ja com a aparencia da cena que corresponde a
    // esse estado.
    const target = { ...getBubbleCameraState(), hidden: false };
    activeSceneId = findSceneIdForCameraState(recordingScenes, target);
    startBubbleFadeTransition(target, FADE_DURATION_MS);
  } else {
    startBubbleSizeTransition(bubbleSizeMode === 'large' ? 'small' : 'large');
  }
  syncActiveSceneToCamera(TRANSITION_DURATION_MS);
}

// ─── Cenas ───

function getOverlayScene() {
  if (!overlaySceneId) return null;
  return recordingScenes.find((scene) => scene.id === overlaySceneId && isOverlayScene(scene)) || null;
}

/** A cena que aparece como em uso: a que esta por cima, se houver. */
function getShownSceneId() {
  const overlay = getOverlayScene();
  return overlay ? overlay.id : activeSceneId;
}

/**
 * O estado das cenas para o aplicativo (main.js): ele liga o desenho e o veu da cena, monta o menu e avisa os ajustes.
 * No Clacut isto e o que notifyScenesState manda a janela do gravador, mais o que syncSceneVeilState e
 * syncSceneDrawingState decidem.
 */
function getScenesState() {
  const base = recordingScenes.find((scene) => scene.id === activeSceneId) || null;
  const overlay = getOverlayScene();
  return {
    scenes: recordingScenes,
    activeSceneId: getShownSceneId(),
    // A cena da camera, por baixo da que estiver por cima.
    baseSceneId: base ? base.id : null,
    cameraOpen: isBubbleOpen(),
    // A camera esta na posicao propria da cena ativa: da para guarda-la.
    placing: isBubbleOpen() && isBubbleInSceneFrame(),
    failedShortcuts: [...sceneShortcutFailures],
    // A cena por cima (a do veu e do desenho sobre a tela), ou null.
    overlay,
    // Por cima de uma cena que ja desenha, o desenho continua.
    draw: Boolean((overlay && overlay.draw) || (base && base.draw))
  };
}

function notifyScenesState() {
  listeners.onScenes(getScenesState());
}

function getActiveSceneLook() {
  const scene = recordingScenes.find((item) => item.id === activeSceneId) || null;
  // Diferente do Clacut: na cena que desenha, o desfoque e o escurecimento sao o padrao dos quadros (o veu da tela inteira,
  // a camera junto), e nao da imagem da camera, que ficaria desfocada duas vezes.
  return getSceneLook(scene && scene.draw ? null : scene);
}

/**
 * Leva a janela da camera o desfoque e o escurecimento da cena ativa. Durante um esmaecer nada e enviado: a aparencia nova
 * entra junto com o reaparecer, enquanto a camera ainda esta invisivel.
 * @param {number} duration - Tempo da mudanca, em ms (0 muda de uma vez)
 */
function syncBubbleLook(duration = BUBBLE_LOOK_DEFAULT_MS) {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed()) return;
  if (bubbleTransition?.kind === 'fade') return;

  const look = getActiveSceneLook();
  if (sameLook(look, bubbleLook)) return;
  bubbleLook = look;
  win.webContents.send('webcam:scene-look', { ...look, duration });
}

/**
 * Estado em que a cena deixa a camera. A posicao propria ainda sem lugar guardado parte do lugar normal da camera, mas ja
 * como posicao propria: assim arrastar e redimensionar para ajusta-la nao mexe no tamanho normal.
 */
function getSceneTarget(scene) {
  const target = getSceneCameraTarget(scene);
  if (scene.camera !== 'placed' || target.largeMode === 'frame') return target;

  const base = bubbleSmallBounds || (bubbleSizeMode === 'small' ? getBubbleSettledBounds() : null);
  const frame = base ? frameFromBounds(base, screen.getDisplayMatching(base).bounds) : null;
  return frame ? { hidden: false, sizeMode: 'large', largeMode: 'frame', frame } : target;
}

/**
 * Depois de uma troca feita fora das cenas (barra de espaco, Esc, botao), a cena ativa passa a ser a que corresponde ao
 * estado da camera.
 */
function syncActiveSceneToCamera(lookDuration = BUBBLE_LOOK_DEFAULT_MS) {
  if (sceneFollowsCamera || !recordingScenes.some((scene) => scene.id === activeSceneId)) {
    activeSceneId = isBubbleOpen() ? findSceneIdForCameraState(recordingScenes, getBubbleCameraState()) : null;
  }
  syncBubbleLook(lookDuration);
  notifyScenesState();
}

/**
 * Entra em uma cena. Pedidos feitos durante outra troca ficam para o fim dela (vale o ultimo), para um deck apertado duas
 * vezes nao perder o comando.
 *
 * @returns {boolean} false se a cena mexe na camera e a camera esta fechada (quem chamou decide se abre)
 */
function applyScene(sceneId) {
  const scene = recordingScenes.find((item) => item.id === sceneId);
  if (!scene) return false;

  if (isOverlayScene(scene)) {
    // Nao mexe na camera: entra por cima do que estiver na tela. O segundo toque no mesmo atalho tira, e tudo volta a
    // ficar como estava. No Live Bunker707 vale tambem com a camera fechada (o desenho nao depende dela).
    overlaySceneId = overlaySceneId === scene.id ? null : scene.id;
    notifyScenesState();
    return true;
  }

  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed() || !bubbleConfig) return false;
  overlaySceneId = null;

  if (bubbleTransition) {
    pendingSceneId = scene.id;
    return true;
  }

  const current = getBubbleCameraState();
  const target = getSceneTarget(scene);
  const transition = resolveSceneTransition(scene.transition, current, target);

  activeSceneId = scene.id;
  sceneFollowsCamera = false;

  if (transition === 'resize') {
    startBubbleSizeTransition(target.sizeMode, { largeMode: target.largeMode, frame: target.frame });
  } else if (transition === 'fade') {
    startBubbleFadeTransition(target, FADE_DURATION_MS);
  } else if (transition === 'cut') {
    // Corte seco: o mesmo caminho do esmaecer, sem duracao. Trocar o tamanho com a camera visivel mostraria um quadro com
    // a imagem no tamanho antigo.
    startBubbleFadeTransition(target, 0);
  }

  // Desfoque e escurecimento acompanham o efeito escolhido para a cena. No esmaecer e no corte seco com troca de tamanho,
  // entram com o reaparecer.
  const lookDuration = scene.transition === 'cut' ? 0 : scene.transition === 'fade' ? FADE_DURATION_MS * 2 : TRANSITION_DURATION_MS;
  syncBubbleLook(lookDuration);

  notifyScenesState();
  return true;
}

/**
 * Entra na cena assim que a janela da camera estiver pronta: o aplicativo abre a camera para uma cena que precisa dela e
 * pede a cena em seguida, antes de a pagina carregar.
 */
function applySceneWhenReady(sceneId) {
  if (!isBubbleOpen()) return false;
  if (bubbleLoaded) return applyScene(sceneId);
  sceneOnLoad = String(sceneId || '');
  return true;
}

/** Tira a cena que esta por cima (o desenho foi desligado a mao). */
function clearOverlayScene() {
  if (!overlaySceneId) return;
  overlaySceneId = null;
  notifyScenesState();
}

function unregisterSceneShortcuts() {
  for (const accelerator of sceneShortcuts.keys()) {
    try {
      globalShortcut.unregister(accelerator);
    } catch (err) {
      console.warn(`[camera] Falha ao remover o atalho ${accelerator}:`, err.message);
    }
  }
  sceneShortcuts.clear();
}

/** As cenas e, depois delas, as setas de encostar: uma combinacao que ja e de uma cena fica com a cena. */
function registerSceneShortcuts() {
  unregisterBubbleSnapShortcuts();
  registerSceneAccelerators();
  registerBubbleSnapShortcuts();
}

function registerSceneAccelerators() {
  unregisterSceneShortcuts();
  if (shortcutsSuspended) return; // mantem o ultimo resultado na tela
  sceneShortcutFailures.clear();
  if (!scenesArmed) return;

  for (const scene of recordingScenes) {
    if (!scene.shortcut) continue;
    let registered = false;
    try {
      registered = globalShortcut.register(scene.shortcut, () => listeners.onSceneShortcut(scene.id));
    } catch (err) {
      console.warn(`[camera] Falha ao registrar o atalho de cena ${scene.shortcut}:`, err.message);
    }
    if (registered) {
      sceneShortcuts.set(scene.shortcut, scene.id);
    } else {
      sceneShortcutFailures.add(scene.id);
    }
  }
}

/** A lista de cenas, vinda dos ajustes guardados ou da janela de ajustes. Devolve a lista ja conferida. */
function setRecordingScenes(rawScenes) {
  recordingScenes = normalizeScenes(rawScenes, { platform: process.platform });
  if (pendingSceneId && !recordingScenes.some((scene) => scene.id === pendingSceneId)) pendingSceneId = null;
  if (overlaySceneId && !getOverlayScene()) overlaySceneId = null;

  const signature = JSON.stringify(recordingScenes.map((scene) => [scene.id, scene.shortcut]));
  if (signature !== sceneShortcutSignature) {
    sceneShortcutSignature = signature;
    registerSceneShortcuts();
  }
  syncActiveSceneToCamera(BUBBLE_LOOK_ADJUST_MS);
  return recordingScenes;
}

/** Ha (ou deixou de haver) o que apresentar: os atalhos das cenas entram no sistema ou saem dele. */
function setScenesArmed(armed) {
  if (scenesArmed === Boolean(armed)) return;
  scenesArmed = Boolean(armed);
  registerSceneShortcuts();
  notifyScenesState();
}

/**
 * Lugar atual da camera, para a tela de cenas guardar como posicao propria. So vale com a camera parada na posicao propria
 * da cena ativa: fora dela, arrastar a camera muda o tamanho normal, que nao pertence a cena.
 */
function captureSceneFrame(sceneId) {
  if (!isBubbleOpen()) return { ok: false, reason: 'closed' };
  if (bubbleTransition) return { ok: false, reason: 'busy' };
  if (!isBubbleInSceneFrame() || String(sceneId || '') !== activeSceneId) return { ok: false, reason: 'inactive' };

  const frame = getBubbleFrame();
  if (!frame) return { ok: false, reason: 'closed' };
  // A posicao guardada passa a ser a da cena em uso.
  bubbleSceneFrame = frame;
  return { ok: true, frame };
}

/** Esc na camera: volta ao tamanho normal, mesmo no meio do crescimento. */
function resetBubbleSize() {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed()) return;
  if (bubbleSizeMode !== 'large') return; // ja normal, ou voltando a ele

  const transition = bubbleTransition;
  // Esmaecendo, a camera esta invisivel: a troca termina sozinha em instantes.
  if (transition && transition.kind !== 'size') return;

  sceneFollowsCamera = true;
  pendingSceneId = null;

  if (transition) {
    // Ainda crescendo: interrompe e volta direto ao tamanho normal.
    bubbleSizeMode = 'small';
    bubbleLargeOverride = null;
    bubbleSceneFrame = null;
    transition.mode = 'small';
    transition.target = bubbleSmallBounds || transition.target;
    transition.toFullscreen = false;
    finishBubbleSizeTransition(transition.id, { cancelled: true });
    return;
  }
  startBubbleSizeTransition('small');
  syncActiveSceneToCamera(TRANSITION_DURATION_MS);
}

function stopSlide() {
  if (slideInterval) {
    clearInterval(slideInterval);
    slideInterval = null;
  }
}

function slideWindowTo(win, targetX, targetY) {
  if (!win || win.isDestroyed()) return;
  stopSlide();

  const [startX, startY] = win.getPosition();
  const intervalTime = 10;
  const steps = 200 / intervalTime;
  let currentStep = 0;

  slideInterval = setInterval(() => {
    currentStep += 1;
    if (win.isDestroyed()) {
      stopSlide();
      return;
    }
    if (currentStep >= steps) {
      win.setPosition(targetX, targetY);
      stopSlide();
      return;
    }
    const t = currentStep / steps;
    const ease = t * (2 - t); // easeOutQuad
    win.setPosition(Math.round(startX + (targetX - startX) * ease), Math.round(startY + (targetY - startY) * ease));
  }, intervalTime);
}

/** Encosta a camera num canto da tela em que ela esta. */
function snapWebcamBubble(edge) {
  const win = webcamBubbleWindow;
  if (!win || win.isDestroyed() || isBubbleFullscreen() || bubbleTransition) return;
  const bounds = win.getBounds();
  const target = getSnapPosition(bounds, screen.getDisplayMatching(bounds).workArea, edge);
  slideWindowTo(win, target.x, target.y);
}

/** Abre a camera flutuante na tela `display` (a compartilhada), ou atualiza a que ja esta aberta. */
function open(rawConfig, { display = null, position = null } = {}) {
  const config = normalizeWebcamConfig(rawConfig);
  const { width, height } = config;

  if (isBubbleOpen()) {
    bubbleConfig = config;
    syncBubbleWindowToConfig();
    webcamBubbleWindow.webContents.send('webcam:update-config', config);
    return;
  }

  bubbleConfig = config;
  bubbleSizeMode = 'small';
  bubbleSmallBounds = null;
  bubbleLargeOverride = null;
  bubbleSceneFrame = null;
  bubbleLook = { blur: 0, dim: 0 };
  bubbleHidden = false;
  pendingSceneId = null;
  sceneFollowsCamera = true;
  bubbleLoaded = false;
  sceneOnLoad = null;
  bubbleResizeSyncPausedUntil = 0;

  const win = new BrowserWindow({
    width,
    height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    // Quem redimensiona e a faixa em cima da borda visivel (bubble-resize.js). O redimensionar do sistema ficaria na
    // beirada da janela, fora da camera que se ve, e nao acompanha a camera redonda.
    resizable: false,
    // O primeiro clique numa camera sem foco ja pega a borda, sem um clique antes so para ativar a janela.
    acceptFirstMouse: true,
    hasShadow: false,
    skipTaskbar: true,
    // Para cobrir a tela inteira (com a barra de menus do Mac) quando o tamanho grande e "Tela cheia".
    enableLargerThanScreen: true,
    // Aberta sem tomar o foco do teclado: os atalhos da propria janela (espaco, setas, 1-4) so valem depois de um clique nela.
    show: false,
    // Sem tela cheia nem zoom do Mac: nesses estados a camera cobria tudo e nao havia como sair.
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    title: 'Live Bunker707 — Câmera flutuante',
    webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'janela-preload.js'), sandbox: true }
  });
  webcamBubbleWindow = win;
  win.setHasShadow(false);
  win.setAspectRatio(width / height);

  // Redimensionada ou arrastada a mao: avisa para os ajustes guardarem (no maximo algumas vezes por segundo).
  let resizedTimer = null;
  let movedTimer = null;
  win.on('resize', () => {
    if (win.isDestroyed()) return;
    // As trocas de tamanho do aplicativo e a tela cheia nao mudam os ajustes.
    if (bubbleTransition || Date.now() < bubbleResizeSyncPausedUntil || isBubbleFullscreen()) return;
    // Na posicao propria de uma cena, o tamanho e da cena (guardado por ela).
    if (isBubbleInSceneFrame()) return;
    const [w, h] = win.getSize();
    if (!bubbleConfig) return;
    if (bubbleSizeMode === 'large') {
      bubbleConfig.largeWidth = w;
      bubbleConfig.largeHeight = h;
    } else {
      bubbleConfig.width = w;
      bubbleConfig.height = h;
    }
    const mode = bubbleSizeMode;
    clearTimeout(resizedTimer);
    resizedTimer = setTimeout(() => listeners.onResized({ width: w, height: h, mode }), 300);
  });
  // Arrastada ou redimensionada a mao: quem desenha na tela acompanha o lugar da camera (no maximo algumas vezes por
  // segundo; no Clacut, scheduleDrawingSync).
  let placedTimer = null;
  const schedulePlaced = () => {
    if (placedTimer || bubbleTransition) return;
    placedTimer = setTimeout(() => {
      placedTimer = null;
      if (!bubbleTransition && !win.isDestroyed()) listeners.onPlaced();
    }, 150);
  };
  win.on('move', schedulePlaced);
  win.on('resize', schedulePlaced);
  win.on('move', () => {
    if (win.isDestroyed() || bubbleTransition || bubbleSizeMode !== 'small') return;
    clearTimeout(movedTimer);
    movedTimer = setTimeout(() => {
      if (win.isDestroyed() || bubbleTransition || bubbleSizeMode !== 'small') return;
      const [x, y] = win.getPosition();
      listeners.onMoved({ x, y });
    }, 400);
  });

  win.webContents.once('did-finish-load', () => {
    if (webcamBubbleWindow !== win) return;
    bubbleLoaded = true;
    const sceneId = sceneOnLoad;
    sceneOnLoad = null;
    if (sceneId) applyScene(sceneId);
  });
  win.loadFile(path.join(__dirname, 'janela.html'), {
    query: {
      deviceId: config.deviceId,
      label: config.label,
      borderRadius: config.borderRadius,
      largeRadius: config.largeRadius,
      border: config.border,
      flip: String(config.flip),
      resolution: config.resolution,
      width: String(width),
      height: String(height)
    }
  });

  try {
    const area = (display || screen.getPrimaryDisplay()).workArea;
    const place = getOpenPosition({ width, height }, area, position);
    win.setPosition(place.x, place.y);
  } catch (err) {
    console.warn('[camera] Falha ao posicionar a camera:', err.message);
  }

  win.showInactive();
  registerBubbleSizeShortcut();
  registerSceneShortcuts();
  notifyBubbleSizeMode();
  syncActiveSceneToCamera();

  win.on('closed', () => {
    stopSlide();
    clearTimeout(resizedTimer);
    clearTimeout(movedTimer);
    clearTimeout(placedTimer);
    if (webcamBubbleWindow === win) webcamBubbleWindow = null;
    bubbleSizeMode = 'small';
    bubbleSmallBounds = null;
    bubbleConfig = null;
    bubbleLargeOverride = null;
    bubbleSceneFrame = null;
    bubbleLook = { blur: 0, dim: 0 };
    bubbleHidden = false;
    activeSceneId = null;
    pendingSceneId = null;
    sceneFollowsCamera = true;
    bubbleLoaded = false;
    sceneOnLoad = null;
    bubbleAboveSystemBars = false;
    if (bubbleTransition) {
      clearTimeout(bubbleTransition.timer);
      bubbleTransition = null;
    }
    bubbleReapplyAfterTransition = false;
    unregisterBubbleSizeShortcut();
    unregisterBubbleSnapShortcuts();
    listeners.onChange(getState());
    // A cena por cima (o desenho) nao depende da camera e continua; a cena da camera deixa de valer.
    notifyScenesState();
  });
}

function close() {
  if (isBubbleOpen()) webcamBubbleWindow.close();
}

/** Os atalhos escolhidos nos ajustes ('' = o padrao). */
function setShortcuts(raw) {
  const next = normalizeCameraShortcuts(raw, process.platform);
  if (next.size === cameraShortcuts.size && next.move === cameraShortcuts.move) return;
  cameraShortcuts = next;
  if (!isBubbleOpen()) return;
  unregisterBubbleSizeShortcut();
  registerBubbleSizeShortcut();
  registerSceneShortcuts(); // as cenas e, depois delas, as setas
  notifyBubbleSizeMode();
}

/** Enquanto a tela de ajustes grava um atalho, os da camera saem do sistema: a combinacao tem de chegar ao campo. */
function suspendShortcuts(suspended) {
  shortcutsSuspended = suspended === true;
  if (shortcutsSuspended) {
    unregisterBubbleSizeShortcut();
    unregisterBubbleSnapShortcuts();
    unregisterSceneShortcuts();
  } else {
    if (isBubbleOpen()) registerBubbleSizeShortcut();
    registerSceneShortcuts();
  }
  notifyBubbleSizeMode();
  notifyScenesState();
}

/** Liga os pedidos da janela da camera. Uma vez, na abertura do aplicativo. */
function init(handlers = {}) {
  listeners = { ...listeners, ...handlers };
  const isFromWebcamBubble = (event) => isBubbleOpen() && event.sender === webcamBubbleWindow.webContents;

  // Camera redimensionada pela borda. A janela avisa onde o arrasto comecou ('start'), cada movimento ('move') e o fim
  // ('end'); o tamanho sai da posicao do cursor na tela lida aqui, porque a pagina perde a conta de onde esta enquanto a
  // propria janela muda de lugar.
  let bubbleEdgeResize = null; // { edge, start, cursor }
  ipcMain.on('flutuante:bubbleEdgeResize', (event, payload) => {
    if (!isFromWebcamBubble(event)) return;
    const win = webcamBubbleWindow;
    const phase = payload && payload.phase;

    if (phase === 'start') {
      const edge = normalizeResizeEdge(payload.edge);
      bubbleEdgeResize = edge && !isBubbleFullscreen() && !bubbleTransition ? { edge, start: win.getBounds(), cursor: screen.getCursorScreenPoint() } : null;
      return;
    }
    if (phase !== 'move' || !bubbleEdgeResize || isBubbleFullscreen() || bubbleTransition) {
      bubbleEdgeResize = null;
      return;
    }

    const { edge, start, cursor } = bubbleEdgeResize;
    const now = screen.getCursorScreenPoint();
    // No tamanho grande a camera pode ir ate a largura da tela em que esta.
    const max = bubbleSizeMode === 'large' ? Math.max(BUBBLE_MAX_SIZE_PX, screen.getDisplayMatching(start).bounds.width) : BUBBLE_MAX_SIZE_PX;
    const bounds = getResizedBounds({ start, edge, dx: now.x - cursor.x, dy: now.y - cursor.y, max });
    const current = win.getBounds();
    if (sameBounds(bounds, current)) return;
    win.setAspectRatio(bounds.width / bounds.height);
    win.setBounds(bounds, false);
  });

  ipcMain.on('flutuante:toggleWebcamBubbleSize', (event) => {
    if (isFromWebcamBubble(event)) toggleBubbleSizeMode();
  });
  ipcMain.on('flutuante:webcamTransitionReady', (event, payload) => {
    if (isFromWebcamBubble(event)) stageBubbleSizeTransition(payload?.id);
  });
  ipcMain.on('flutuante:webcamTransitionDone', (event, payload) => {
    if (isFromWebcamBubble(event)) finishBubbleSizeTransition(payload?.id);
  });
  ipcMain.on('flutuante:webcamFadeDone', (event, payload) => {
    if (isFromWebcamBubble(event)) advanceBubbleFade(payload?.id, payload?.phase);
  });
  ipcMain.on('flutuante:resetWebcamBubbleSize', (event) => {
    if (isFromWebcamBubble(event)) resetBubbleSize();
  });
  ipcMain.on('flutuante:moveWebcamBubble', (event, payload) => {
    if (!isFromWebcamBubble(event) || isBubbleFullscreen() || bubbleTransition) return;
    const dx = Math.round(Number(payload?.dx)) || 0;
    const dy = Math.round(Number(payload?.dy)) || 0;
    const [x, y] = webcamBubbleWindow.getPosition();
    webcamBubbleWindow.setPosition(x + dx, y + dy);
  });
  ipcMain.on('flutuante:snapWebcamBubble', (event, payload) => {
    if (isFromWebcamBubble(event)) snapWebcamBubble(String(payload?.edge || ''));
  });
}

module.exports = {
  applyScene,
  applySceneWhenReady,
  captureSceneFrame,
  clearOverlayScene,
  close,
  getBounds,
  getPlacement,
  getScenesState,
  getState,
  init,
  isOpen: isBubbleOpen,
  open,
  setScenes: setRecordingScenes,
  setScenesArmed,
  setShortcuts,
  suspendShortcuts,
  toggleSize: toggleBubbleSizeMode
};
