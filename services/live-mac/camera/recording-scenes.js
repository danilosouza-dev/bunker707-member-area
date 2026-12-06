// Trazido do Clacut (shared/recording-scenes.js, commit 3283423), sem mudancas no codigo: a camera flutuante do Live Bunker707 usa as
// mesmas contas. Ao mudar aqui, anote a diferenca; o Clacut continua sendo a origem.
// shared/recording-scenes.js — Cenas do gravador.
//
// Uma cena é um arranjo pronto da câmera flutuante (tamanho normal, posição
// própria, tela cheia, tamanho grande ou escondida), com a aparência da imagem
// (desfoque e escurecimento), o desenho por cima ligado ou não, um atalho
// global para entrar nela e o efeito usado na troca. Este módulo concentra as regras que valem para a tela de
// configuração, para o processo principal e para os testes: validação das
// cenas, dos atalhos, a posição guardada e a escolha do efeito de cada troca.

'use strict';

(function registerRecordingScenes(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.RecordingScenes = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  // Como a câmera aparece em cada cena.
  // 'placed' leva a câmera à posição e ao tamanho guardados na própria cena.
  // 'keep' não mexe na câmera: a cena entra por cima do que estiver na tela.
  const CAMERA_LAYOUTS = Object.freeze(['floating', 'placed', 'fullscreen', 'large', 'hidden', 'keep']);
  // Efeito ao entrar na cena.
  const TRANSITIONS = Object.freeze(['resize', 'fade', 'cut']);

  const MAX_SCENES = 12;
  const MAX_NAME_LENGTH = 40;
  // Duração de cada metade do esmaecer (sumir e reaparecer).
  const FADE_DURATION_MS = 240;

  // Aparência da imagem na cena: desfoque da câmera inteira (0 a 100, em
  // relação ao tamanho da câmera) e escurecimento (0 a 90 %).
  const MAX_BLUR = 100;
  const MAX_DIM = 90;
  // No desfoque máximo, o raio é esta fração do menor lado da câmera. Assim a
  // imagem fica igualmente desfocada pequena ou em tela cheia.
  const BLUR_MAX_RATIO = 0.04;

  // Posição guardada: o menor tamanho aceito e a folga ao comparar posições
  // (cobre o arredondamento para pixels inteiros).
  const FRAME_MIN_WIDTH = 0.02;
  const FRAME_TOLERANCE = 0.002;

  const MODIFIER_ORDER = Object.freeze(['Command', 'Super', 'Control', 'Alt', 'Shift']);
  const MODIFIER_ALIASES = Object.freeze({
    command: 'Command',
    cmd: 'Command',
    super: 'Super',
    meta: 'Super',
    control: 'Control',
    ctrl: 'Control',
    alt: 'Alt',
    option: 'Alt',
    shift: 'Shift'
  });
  const NAMED_KEYS = Object.freeze({
    space: 'Space',
    up: 'Up',
    down: 'Down',
    left: 'Left',
    right: 'Right'
  });
  const ARROW_CODES = Object.freeze({
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right'
  });

  function isMac(platform) {
    return platform === 'darwin';
  }

  /** Nome canônico da tecla principal de um atalho, ou null se não for aceita. */
  function normalizeKeyName(rawKey) {
    const key = String(rawKey || '').trim();
    if (!key) return null;
    if (/^[a-z]$/i.test(key)) return key.toUpperCase();
    if (/^[0-9]$/.test(key)) return key;
    // Teclado numérico, no nome que o Electron usa ("num1").
    if (/^num[0-9]$/i.test(key)) return key.toLowerCase();

    const functionKey = /^f([0-9]{1,2})$/i.exec(key);
    if (functionKey) {
      const number = Number(functionKey[1]);
      return number >= 1 && number <= 24 ? `F${number}` : null;
    }

    return NAMED_KEYS[key.toLowerCase()] || null;
  }

  function isHighFunctionKey(key) {
    const match = /^F([0-9]{1,2})$/.exec(key || '');
    return Boolean(match) && Number(match[1]) >= 13;
  }

  // O macOS só tem teclas de função até F20: de F21 a F24 o sistema recusa o
  // atalho global, ou o aceita sem nunca dispará-lo.
  const MAC_LAST_FUNCTION_KEY = 20;

  /** O atalho pode ser registrado como atalho global neste sistema. */
  function isAcceleratorAvailable(accelerator, platform) {
    if (!accelerator) return false;
    if (!isMac(platform)) return true;
    const match = /(?:^|\+)F([0-9]{1,2})$/.exec(accelerator);
    return !match || Number(match[1]) <= MAC_LAST_FUNCTION_KEY;
  }

  /**
   * Monta o atalho no formato do Electron a partir das partes já separadas.
   * Exige ⌘, Control ou Alt para não roubar teclas de digitação dos outros
   * programas; a exceção são F13 a F24 (até F20 no macOS), que os teclados
   * comuns não têm e os decks conseguem enviar.
   */
  function buildAccelerator(modifiers, key) {
    if (!key) return '';
    const unique = MODIFIER_ORDER.filter((modifier) => modifiers.includes(modifier));
    const hasStrongModifier = unique.some((modifier) => modifier !== 'Shift');
    if (!hasStrongModifier && !isHighFunctionKey(key)) return '';
    return [...unique, key].join('+');
  }

  /**
   * Valida e padroniza um atalho ("ctrl+alt+1" → "Control+Alt+1").
   * @returns {string} Atalho padronizado, ou '' quando não é aceito.
   */
  function normalizeAccelerator(value) {
    if (typeof value !== 'string') return '';
    const parts = value.split('+').map((part) => part.trim()).filter(Boolean);
    if (!parts.length) return '';

    const key = normalizeKeyName(parts[parts.length - 1]);
    if (!key) return '';

    const modifiers = [];
    for (const part of parts.slice(0, -1)) {
      const modifier = MODIFIER_ALIASES[part.toLowerCase()];
      if (!modifier) return '';
      modifiers.push(modifier);
    }

    return buildAccelerator(modifiers, key);
  }

  /** Atalhos que o gravador já usa (pausar, parar e alternar o tamanho da câmera). */
  function getReservedAccelerators(platform) {
    return isMac(platform)
      ? ['Command+Shift+1', 'Command+Shift+2', 'Command+Shift+Space', 'Alt+Shift+Space']
      : ['Control+Shift+1', 'Control+Shift+2', 'Control+Shift+Space', 'Alt+Shift+Space'];
  }

  function isReservedAccelerator(accelerator, platform) {
    return getReservedAccelerators(platform).includes(accelerator);
  }

  /**
   * Converte uma tecla pressionada no atalho correspondente. Usa o código
   * físico da tecla porque, no macOS, ⌥ muda o caractere digitado (⌥1 vira "¡").
   * @returns {string} Atalho, ou '' enquanto só houver modificadores ou a
   *   combinação não for aceita.
   */
  function acceleratorFromKeyEvent(event, platform) {
    if (!event) return '';
    const key = keyFromCode(event.code);
    if (!key) return '';

    const accelerator = buildAccelerator(modifiersFromKeyEvent(event, platform), key);
    return isAcceleratorAvailable(accelerator, platform) ? accelerator : '';
  }

  /** Tecla do atalho a partir do código físico, ou null se ela não serve de atalho. */
  function keyFromCode(rawCode) {
    const code = String(rawCode || '');
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^Numpad[0-9]$/.test(code)) return `num${code.slice(6)}`;
    if (/^F([0-9]{1,2})$/.test(code)) return normalizeKeyName(code);
    if (code === 'Space') return 'Space';
    return ARROW_CODES[code] || null;
  }

  function modifiersFromKeyEvent(event, platform) {
    const modifiers = [];
    if (event.metaKey) modifiers.push(isMac(platform) ? 'Command' : 'Super');
    if (event.ctrlKey) modifiers.push('Control');
    if (event.altKey) modifiers.push('Alt');
    if (event.shiftKey) modifiers.push('Shift');
    return modifiers;
  }

  const MODIFIER_KEY_NAMES = ['Meta', 'Control', 'Alt', 'AltGraph', 'Shift', 'CapsLock', 'Fn', 'OS'];

  /**
   * Por que a tecla pressionada ainda não virou atalho, para a tela explicar
   * em vez de ficar parada.
   * @returns {''|'modifier'|'key'|'needs-modifier'|'unavailable'} '' quando
   *   virou atalho; 'modifier' quando só há modificadores seguros; 'key' quando
   *   a tecla não serve de atalho; 'needs-modifier' quando falta ⌘, Control ou
   *   Alt; 'unavailable' quando o sistema não registra essa tecla.
   */
  function explainKeyEvent(event, platform) {
    if (!event) return 'key';
    if (MODIFIER_KEY_NAMES.includes(event.key)) return 'modifier';
    const key = keyFromCode(event.code);
    if (!key) return 'key';
    const accelerator = buildAccelerator(modifiersFromKeyEvent(event, platform), key);
    if (!accelerator) return 'needs-modifier';
    return isAcceleratorAvailable(accelerator, platform) ? '' : 'unavailable';
  }

  /** Modificadores seguros agora, para mostrar enquanto o atalho é gravado ("⌃⌥"). */
  function formatHeldModifiers(event, platform) {
    if (!event) return '';
    const mac = isMac(platform);
    const names = mac
      ? { Command: '⌘', Super: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧' }
      : { Command: 'Win', Super: 'Win', Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift' };
    const held = modifiersFromKeyEvent(event, platform);
    const parts = MODIFIER_ORDER.filter((modifier) => held.includes(modifier)).map((modifier) => names[modifier]);
    return parts.join(mac ? '' : '+');
  }

  /** Texto do atalho para mostrar na tela ("⌃⌥ 1" no macOS, "Ctrl+Alt+1" fora dele). */
  function formatAccelerator(accelerator, platform) {
    const normalized = normalizeAccelerator(accelerator);
    if (!normalized) return '';

    const mac = isMac(platform);
    const names = mac
      ? { Command: '⌘', Super: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧', Space: 'Espaço', Up: '↑', Down: '↓', Left: '←', Right: '→' }
      : { Command: 'Win', Super: 'Win', Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Space: 'Espaço', Up: '↑', Down: '↓', Left: '←', Right: '→' };
    const parts = normalized.split('+').map((part) => names[part] || part.replace(/^num([0-9])$/, 'Num $1'));
    if (!mac) return parts.join('+');

    const key = parts.pop();
    return parts.length ? `${parts.join('')} ${key}` : key;
  }

  function normalizeSceneId(value) {
    const id = String(value || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return id;
  }

  function normalizeSceneName(value, fallback) {
    const name = String(value || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
    return name || fallback;
  }

  function clampInteger(value, min, max) {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return min;
    return Math.max(min, Math.min(max, parsed));
  }

  function roundFraction(value) {
    return Math.round(value * 1e6) / 1e6;
  }

  /**
   * Posição guardada em uma cena: centro da câmera (cx, cy) e largura (w), em
   * frações da tela, para valer em telas de outro tamanho. A proporção da
   * câmera não é guardada: vem do formato escolhido nas configurações.
   * @returns {{cx: number, cy: number, w: number}|null}
   */
  function normalizeFrame(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const cx = Number(raw.cx);
    const cy = Number(raw.cy);
    const w = Number(raw.w);
    if (![cx, cy, w].every(Number.isFinite)) return null;
    return {
      cx: roundFraction(Math.max(0, Math.min(1, cx))),
      cy: roundFraction(Math.max(0, Math.min(1, cy))),
      w: roundFraction(Math.max(FRAME_MIN_WIDTH, Math.min(1, w)))
    };
  }

  /** Posição guardada que corresponde a um retângulo (em pixels) dentro de uma tela. */
  function frameFromBounds(bounds, display) {
    if (!bounds || !display || !(display.width > 0) || !(display.height > 0)) return null;
    return normalizeFrame({
      cx: (bounds.x + bounds.width / 2 - display.x) / display.width,
      cy: (bounds.y + bounds.height / 2 - display.y) / display.height,
      w: bounds.width / display.width
    });
  }

  /**
   * Retângulo, em pixels, de uma posição guardada em uma tela. A câmera mantém
   * a proporção informada e nunca sai da tela.
   * @param {number} ratio - Largura dividida pela altura da câmera
   */
  function boundsFromFrame(frame, display, ratio) {
    const valid = normalizeFrame(frame);
    if (!valid || !display || !(display.width > 0) || !(display.height > 0)) return null;
    const safeRatio = ratio > 0 && Number.isFinite(ratio) ? ratio : 1;

    let width = Math.max(1, Math.round(valid.w * display.width));
    let height = Math.max(1, Math.round(width / safeRatio));
    if (height > display.height) {
      height = display.height;
      width = Math.max(1, Math.round(height * safeRatio));
    }
    width = Math.min(width, display.width);

    let x = Math.round(display.x + valid.cx * display.width - width / 2);
    let y = Math.round(display.y + valid.cy * display.height - height / 2);
    x = Math.max(display.x, Math.min(x, display.x + display.width - width));
    y = Math.max(display.y, Math.min(y, display.y + display.height - height));

    return { x, y, width, height };
  }

  function sameFrame(a, b) {
    if (!a || !b) return false;
    return Math.abs(a.cx - b.cx) <= FRAME_TOLERANCE
      && Math.abs(a.cy - b.cy) <= FRAME_TOLERANCE
      && Math.abs(a.w - b.w) <= FRAME_TOLERANCE;
  }

  /** Aparência da imagem pedida pela cena (sem cena, a imagem fica como é). */
  function getSceneLook(scene) {
    return {
      blur: scene ? clampInteger(scene.blur, 0, MAX_BLUR) : 0,
      dim: scene ? clampInteger(scene.dim, 0, MAX_DIM) : 0
    };
  }

  /**
   * A cena entra por cima do que estiver na tela, sem mexer na câmera. O
   * desfoque e o escurecimento dela valem para a tela inteira.
   */
  function isOverlayScene(scene) {
    return Boolean(scene) && scene.camera === 'keep';
  }

  function sameLook(a, b) {
    return Boolean(a && b) && a.blur === b.blur && a.dim === b.dim;
  }

  /** Raio do desfoque, em pixels, para uma câmera com o menor lado informado. */
  function getBlurRadius(blur, side) {
    const amount = Math.max(0, Math.min(MAX_BLUR, Number(blur) || 0));
    return (amount / MAX_BLUR) * BLUR_MAX_RATIO * Math.max(0, Number(side) || 0);
  }

  function getDefaultScenes() {
    const base = { frame: null, blur: 0, dim: 0, draw: false };
    return [
      { ...base, id: 'tela-e-camera', name: 'Tela e câmera', camera: 'floating', transition: 'resize', shortcut: 'Control+Alt+1' },
      { ...base, id: 'camera-em-tela-cheia', name: 'Câmera em tela cheia', camera: 'fullscreen', transition: 'resize', shortcut: 'Control+Alt+2' },
      { ...base, id: 'so-a-tela', name: 'Só a tela', camera: 'hidden', transition: 'fade', shortcut: 'Control+Alt+3' }
    ];
  }

  /**
   * Lista de cenas válida a partir de dados salvos ou recebidos de outra
   * janela. Sem lista salva, devolve as cenas iniciais; uma lista vazia é
   * respeitada (o usuário apagou todas).
   */
  function normalizeScenes(rawScenes, { platform } = {}) {
    if (!Array.isArray(rawScenes)) return getDefaultScenes();

    const scenes = [];
    const usedIds = new Set();
    const usedShortcuts = new Set();

    for (const raw of rawScenes) {
      if (!raw || typeof raw !== 'object') continue;
      if (scenes.length >= MAX_SCENES) break;

      const position = scenes.length + 1;
      let id = normalizeSceneId(raw.id);
      for (let suffix = position; !id || usedIds.has(id); suffix += 1) {
        id = `cena-${suffix}`;
      }
      usedIds.add(id);

      // Um atalho só pode levar a uma cena, nunca tomar um atalho do gravador,
      // e precisa existir no sistema em uso.
      let shortcut = normalizeAccelerator(raw.shortcut);
      if (shortcut && (usedShortcuts.has(shortcut)
        || isReservedAccelerator(shortcut, platform)
        || !isAcceleratorAvailable(shortcut, platform))) {
        shortcut = '';
      }
      if (shortcut) usedShortcuts.add(shortcut);

      scenes.push({
        id,
        name: normalizeSceneName(raw.name, `Cena ${position}`),
        camera: CAMERA_LAYOUTS.includes(raw.camera) ? raw.camera : 'floating',
        transition: TRANSITIONS.includes(raw.transition) ? raw.transition : 'resize',
        shortcut,
        // A posição continua guardada mesmo com outro arranjo escolhido, para
        // não se perder ao experimentar as opções.
        frame: normalizeFrame(raw.frame),
        blur: clampInteger(raw.blur, 0, MAX_BLUR),
        dim: clampInteger(raw.dim, 0, MAX_DIM),
        // Riscar por cima da tela gravada com a mesa digitalizadora.
        draw: raw.draw === true
      });
    }

    return scenes;
  }

  /**
   * Estado em que a cena deixa a câmera. A posição própria é um segundo lugar
   * da câmera, como a tela cheia: o tamanho normal fica guardado para a volta.
   * Sem posição guardada ainda, a cena se comporta como a flutuante.
   */
  function getSceneCameraTarget(scene) {
    const frame = scene && scene.camera === 'placed' ? normalizeFrame(scene.frame) : null;
    switch (scene && scene.camera) {
      case 'keep':
        // Nenhum estado a alcançar: a câmera fica como estiver.
        return null;
      case 'hidden':
        return { hidden: true, sizeMode: null, largeMode: null, frame: null };
      case 'fullscreen':
        return { hidden: false, sizeMode: 'large', largeMode: 'fullscreen', frame: null };
      case 'large':
        return { hidden: false, sizeMode: 'large', largeMode: 'custom', frame: null };
      case 'placed':
        if (frame) return { hidden: false, sizeMode: 'large', largeMode: 'frame', frame };
        return { hidden: false, sizeMode: 'small', largeMode: null, frame: null };
      default:
        return { hidden: false, sizeMode: 'small', largeMode: null, frame: null };
    }
  }

  function sameCameraState(current, target) {
    if (!current || !target) return false;
    if (current.hidden || target.hidden) return Boolean(current.hidden) === Boolean(target.hidden);
    if (current.sizeMode !== target.sizeMode) return false;
    if (current.sizeMode !== 'large') return true;
    if (current.largeMode !== target.largeMode) return false;
    // Duas posições próprias só são o mesmo estado se forem o mesmo lugar.
    return current.largeMode !== 'frame' || sameFrame(current.frame, target.frame);
  }

  /**
   * Efeito realmente usado ao ir do estado atual para o da cena.
   * - 'none': a câmera já está como a cena pede.
   * - Quando a câmera está escondida de um dos lados não há tamanho de partida
   *   ou de chegada para animar, então "encolher e crescer" vira esmaecer.
   */
  function resolveSceneTransition(requested, current, target) {
    if (sameCameraState(current, target)) return 'none';
    const transition = TRANSITIONS.includes(requested) ? requested : 'resize';
    if (transition === 'cut') return 'cut';
    if (current.hidden || target.hidden) return 'fade';
    return transition;
  }

  /** Primeira cena que corresponde ao estado atual da câmera, ou null. */
  function findSceneIdForCameraState(scenes, state) {
    if (!Array.isArray(scenes) || !state) return null;
    const match = scenes.find((scene) => sameCameraState(state, getSceneCameraTarget(scene)));
    return match ? match.id : null;
  }

  return {
    CAMERA_LAYOUTS,
    TRANSITIONS,
    MAX_SCENES,
    MAX_NAME_LENGTH,
    FADE_DURATION_MS,
    MAX_BLUR,
    MAX_DIM,
    normalizeFrame,
    frameFromBounds,
    boundsFromFrame,
    sameFrame,
    getSceneLook,
    sameLook,
    getBlurRadius,
    normalizeAccelerator,
    acceleratorFromKeyEvent,
    explainKeyEvent,
    formatHeldModifiers,
    formatAccelerator,
    getReservedAccelerators,
    isReservedAccelerator,
    isAcceleratorAvailable,
    getDefaultScenes,
    normalizeScenes,
    getSceneCameraTarget,
    isOverlayScene,
    sameCameraState,
    resolveSceneTransition,
    findSceneIdForCameraState
  };
});
