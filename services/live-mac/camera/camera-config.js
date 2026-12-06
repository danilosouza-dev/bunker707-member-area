// As contas da camera flutuante que nao dependem do Electron: a configuracao valida, onde a camera abre, o tamanho grande e
// os cantos da tela. Trazidas do Clacut (main/recorder.js, commit 3283423: normalizeWebcamConfig, getLargeBubbleBounds,
// snapWebcamBubble e formatShortcutLabel), separadas do processo principal para ter teste. Diferencas do Clacut: a borda
// vermelha da Bunker707 como padrao, a camera escolhida pelo nome (label), a qualidade Full HD como padrao, e encostar nos
// cantos da tela em que a camera esta (no Clacut, sempre a tela principal).
'use strict';

const { normalizeWebcamResolution } = require('./webcam-resolutions');
const { boundsFromFrame } = require('./recording-scenes');
const { coversDisplay } = require('./bubble-resize');

const WEBCAM_BORDERS = new Set(['red', 'purple', 'blue', 'green', 'white', 'none']);
const WEBCAM_LARGE_MIN_WIDTH = 300;
const WEBCAM_LARGE_MAX_WIDTH = 3840;
const WEBCAM_LARGE_MIN_HEIGHT = 200;
const WEBCAM_LARGE_MAX_HEIGHT = 2160;
// Os controles do tamanho grande andam de 10 em 10: faltando menos que um passo para a tela inteira, conta como tela
// inteira (nada de filete sobrando).
const WEBCAM_LARGE_COVER_SLACK_PX = 9;
const OPEN_MARGIN_PX = 40;
const SNAP_MARGIN_PX = 20;

function clampNumber(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function parseBoolean(value, fallback = false) {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return fallback;
}

/** A configuracao da camera, valida: o que veio do arquivo de ajustes ou da tela de ajustes nunca e usado cru. */
function normalizeWebcamConfig(rawConfig = {}) {
  const raw = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const width = clampNumber(raw.width, 200, 120, 600);
  const height = clampNumber(raw.height, 200, 120, 600);
  const borderRadius = clampNumber(String(raw.borderRadius || '50%').replace('%', ''), 50, 0, 50);
  const largeWidth = clampNumber(raw.largeWidth, 800, WEBCAM_LARGE_MIN_WIDTH, WEBCAM_LARGE_MAX_WIDTH);
  // Sem altura e arredondamento proprios, o tamanho grande segue a proporcao e os cantos do tamanho normal.
  const proportionalHeight = Math.max(WEBCAM_LARGE_MIN_HEIGHT, Math.min(WEBCAM_LARGE_MAX_HEIGHT, Math.round((largeWidth * height) / width)));
  const largeHeight = clampNumber(raw.largeHeight, proportionalHeight, WEBCAM_LARGE_MIN_HEIGHT, WEBCAM_LARGE_MAX_HEIGHT);
  const largeRadius = clampNumber(String(raw.largeRadius ?? '').replace('%', ''), borderRadius, 0, 50);

  return {
    deviceId: typeof raw.deviceId === 'string' && raw.deviceId ? raw.deviceId : 'default',
    label: typeof raw.label === 'string' ? raw.label.slice(0, 200) : '',
    width,
    height,
    largeMode: raw.largeMode === 'custom' ? 'custom' : 'fullscreen',
    largeWidth,
    largeHeight,
    largeRadius: `${largeRadius}%`,
    borderRadius: `${borderRadius}%`,
    resolution: normalizeWebcamResolution(raw.resolution, 'fullhd'),
    border: WEBCAM_BORDERS.has(raw.border) ? raw.border : 'red',
    flip: parseBoolean(raw.flip, true)
  };
}

/** Onde a camera abre: no lugar guardado, se ainda cabe na area livre da tela; senao, no canto de baixo a direita. */
function getOpenPosition({ width, height }, workArea, saved = null) {
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const fits = saved.x >= workArea.x && saved.y >= workArea.y
      && saved.x + width <= workArea.x + workArea.width && saved.y + height <= workArea.y + workArea.height;
    if (fits) return { x: Math.round(saved.x), y: Math.round(saved.y) };
  }
  return {
    x: Math.round(workArea.x + workArea.width - width - OPEN_MARGIN_PX),
    y: Math.round(workArea.y + workArea.height - height - OPEN_MARGIN_PX)
  };
}

/**
 * Como a camera grande se comporta: 'fullscreen', 'custom' ou 'frame' (a posicao propria de uma cena). O personalizado
 * que pede a tela inteira vale como tela cheia, sem margem e por cima da barra de menus e do Dock.
 */
function getLargeLayout(config, largeMode, displayBounds) {
  if (largeMode !== 'custom' || !config) return largeMode;
  const size = { width: config.largeWidth, height: config.largeHeight };
  return coversDisplay(size, displayBounds, WEBCAM_LARGE_COVER_SLACK_PX) ? 'fullscreen' : 'custom';
}

/** Lugar e tamanho da camera grande, a partir do lugar do tamanho normal e da tela ({ bounds, workArea }) em que ela esta. */
function getLargeBounds({ config, smallBounds, display, largeMode, frame = null }) {
  if (getLargeLayout(config, largeMode, display.bounds) === 'fullscreen') {
    const { x, y, width, height } = display.bounds;
    return { x, y, width, height };
  }

  if (largeMode === 'frame') {
    const placed = boundsFromFrame(frame, display.bounds, smallBounds.width / smallBounds.height);
    if (placed) return placed;
  }

  // Personalizado: largura e altura proprias, cabendo na tela. Fica na area livre (fora da barra de menus e do Dock)
  // enquanto couber nela; maior que isso, usa a tela inteira e passa por cima das barras.
  const width = Math.min(config.largeWidth, display.bounds.width);
  const height = Math.min(config.largeHeight, display.bounds.height);
  const free = display.workArea;
  const area = width <= free.width && height <= free.height ? free : display.bounds;

  // Cresce a partir do canto da tela mais proximo, sem sair da area visivel.
  const anchorRight = smallBounds.x + smallBounds.width / 2 > area.x + area.width / 2;
  const anchorBottom = smallBounds.y + smallBounds.height / 2 > area.y + area.height / 2;
  let x = anchorRight ? smallBounds.x + smallBounds.width - width : smallBounds.x;
  let y = anchorBottom ? smallBounds.y + smallBounds.height - height : smallBounds.y;
  x = Math.max(area.x, Math.min(x, area.x + area.width - width));
  y = Math.max(area.y, Math.min(y, area.y + area.height - height));

  return { x: Math.round(x), y: Math.round(y), width, height };
}

/**
 * Para onde a camera vai ao encostar: `edge` e uma seta ('up', 'down', 'left', 'right'), que leva ao canto mais proximo
 * daquele lado, ou um canto ou lado direto ('top-left', 'bottom', ...).
 */
function getSnapPosition(bounds, workArea, edge, margin = SNAP_MARGIN_PX) {
  const { x: sx, y: sy, width: sw, height: sh } = workArea;
  const { width: w, height: h } = bounds;
  let nx = bounds.x;
  let ny = bounds.y;
  const isLeft = bounds.x + w / 2 < sx + sw / 2;
  const isTop = bounds.y + h / 2 < sy + sh / 2;

  let target = edge;
  if (edge === 'up') target = isLeft ? 'top-left' : 'top-right';
  else if (edge === 'down') target = isLeft ? 'bottom-left' : 'bottom-right';
  else if (edge === 'left') target = isTop ? 'top-left' : 'bottom-left';
  else if (edge === 'right') target = isTop ? 'top-right' : 'bottom-right';

  if (target === 'top-left') { nx = sx + margin; ny = sy + margin; }
  else if (target === 'top-right') { nx = sx + sw - w - margin; ny = sy + margin; }
  else if (target === 'bottom-left') { nx = sx + margin; ny = sy + sh - h - margin; }
  else if (target === 'bottom-right') { nx = sx + sw - w - margin; ny = sy + sh - h - margin; }
  else if (target === 'top') ny = sy + margin;
  else if (target === 'bottom') ny = sy + sh - h - margin;

  return { x: Math.round(nx), y: Math.round(ny) };
}

module.exports = {
  WEBCAM_BORDERS,
  WEBCAM_LARGE_COVER_SLACK_PX,
  WEBCAM_LARGE_MAX_HEIGHT,
  WEBCAM_LARGE_MAX_WIDTH,
  WEBCAM_LARGE_MIN_HEIGHT,
  WEBCAM_LARGE_MIN_WIDTH,
  getLargeBounds,
  getLargeLayout,
  getOpenPosition,
  getSnapPosition,
  normalizeWebcamConfig
};
