// Trazido do Clacut (shared/camera-shortcuts.js, commit 3283423), sem mudancas no codigo: a camera flutuante do Live Bunker707 usa as
// mesmas contas. Ao mudar aqui, anote a diferenca; o Clacut continua sendo a origem.
// shared/camera-shortcuts.js — Atalhos da câmera flutuante que dá para escolher.
//
// Dois atalhos valem de qualquer lugar enquanto a câmera está aberta: o que
// alterna o tamanho (normal ↔ grande) e as setas que encostam a câmera nos
// cantos da tela. Os dois têm um padrão e podem ser trocados na tela do
// gravador. Das setas escolhe-se só o que se segura junto ("Control+Shift"):
// as quatro direções usam sempre as quatro setas.
//
// As regras do que serve de atalho são as mesmas das cenas (recording-scenes).

'use strict';

(function registerCameraShortcuts(root, factory) {
  const scenes = typeof module === 'object' && module.exports
    ? require('./recording-scenes')
    : root && root.RecordingScenes;
  const api = factory(scenes);

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.CameraShortcuts = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, (scenes) => {
  const ARROWS = Object.freeze({ Up: 'up', Down: 'down', Left: 'left', Right: 'right' });
  const DEFAULT_MOVE_MODIFIERS = 'Control+Shift';
  // Pausar e parar a gravação: nunca podem virar atalho da câmera.
  const RECORDING_KEYS = Object.freeze(['1', '2']);

  const isMac = (platform) => platform === 'darwin';

  /**
   * Atalhos padrão do tamanho, na ordem em que são tentados: se outro programa
   * já usa o primeiro, vale o segundo.
   */
  function getDefaultSizeAccelerators(platform) {
    return isMac(platform)
      ? ['Command+Shift+Space', 'Alt+Shift+Space']
      : ['Control+Shift+Space', 'Alt+Shift+Space'];
  }

  /** Atalhos de pausar e parar a gravação. */
  function getRecordingAccelerators(platform) {
    const modifiers = isMac(platform) ? 'Command+Shift' : 'Control+Shift';
    return RECORDING_KEYS.map((key) => `${modifiers}+${key}`);
  }

  const arrowOf = (accelerator) => {
    const key = String(accelerator || '').split('+').pop();
    return ARROWS[key] ? key : '';
  };

  /** O que se segura junto das setas ("Control+Shift"), ou '' se não serve. */
  function normalizeMoveModifiers(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    const accelerator = scenes.normalizeAccelerator(`${value}+Up`);
    return accelerator ? accelerator.slice(0, -'+Up'.length) : '';
  }

  /**
   * As escolhas do usuário, validadas: `size` é o atalho do tamanho e `move` o
   * que se segura junto das setas. '' em qualquer um quer dizer "o padrão".
   */
  function normalizeCameraShortcuts(raw, platform) {
    const source = raw && typeof raw === 'object' ? raw : {};
    let size = scenes.normalizeAccelerator(source.size);
    if (size && (!scenes.isAcceleratorAvailable(size, platform) || getRecordingAccelerators(platform).includes(size))) size = '';
    const move = normalizeMoveModifiers(source.move);
    // O tamanho não pode ser uma das setas de encostar.
    if (size && arrowOf(size) && size.slice(0, -(arrowOf(size).length + 1)) === (move || DEFAULT_MOVE_MODIFIERS)) size = '';
    return { size, move };
  }

  /** Atalhos do tamanho a tentar, em ordem. */
  function getSizeAccelerators(settings, platform) {
    const { size } = normalizeCameraShortcuts(settings, platform);
    return size ? [size] : getDefaultSizeAccelerators(platform);
  }

  /** O que se segura junto das setas, já com o padrão. */
  function getMoveModifiers(settings, platform) {
    return normalizeCameraShortcuts(settings, platform).move || DEFAULT_MOVE_MODIFIERS;
  }

  /** As quatro setas de encostar: { 'Control+Shift+Up': 'up', … }. */
  function getMoveAccelerators(settings, platform) {
    const modifiers = getMoveModifiers(settings, platform);
    const result = {};
    for (const [key, edge] of Object.entries(ARROWS)) result[`${modifiers}+${key}`] = edge;
    return result;
  }

  /** Todos os atalhos que a câmera ocupa, para as cenas não escolherem um deles. */
  function getAcceleratorsInUse(settings, platform) {
    return [...getSizeAccelerators(settings, platform), ...Object.keys(getMoveAccelerators(settings, platform))];
  }

  /**
   * O que se segura junto das setas a partir de uma tecla pressionada: só
   * responde quando a tecla é uma seta com ⌘, Control ou Alt.
   */
  function moveModifiersFromKeyEvent(event, platform) {
    const accelerator = scenes.acceleratorFromKeyEvent(event, platform);
    const arrow = arrowOf(accelerator);
    return arrow ? accelerator.slice(0, -(arrow.length + 1)) : '';
  }

  /** Texto das setas de encostar ("⌃⇧ setas" no macOS, "Ctrl+Shift+setas" fora dele). */
  function formatMoveShortcut(modifiers, platform) {
    const normalized = normalizeMoveModifiers(modifiers) || DEFAULT_MOVE_MODIFIERS;
    const withArrow = scenes.formatAccelerator(`${normalized}+Up`, platform);
    return withArrow.replace('↑', 'setas');
  }

  return {
    DEFAULT_MOVE_MODIFIERS,
    getDefaultSizeAccelerators,
    getRecordingAccelerators,
    normalizeMoveModifiers,
    normalizeCameraShortcuts,
    getSizeAccelerators,
    getMoveModifiers,
    getMoveAccelerators,
    getAcceleratorsInUse,
    moveModifiersFromKeyEvent,
    formatMoveShortcut
  };
});
