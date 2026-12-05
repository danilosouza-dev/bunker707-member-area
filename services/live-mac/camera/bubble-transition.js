// Trazido do Clacut (shared/bubble-transition.js, commit 3283423), sem mudancas no codigo: a camera flutuante do Live Bunker707 usa as
// mesmas contas. Ao mudar aqui, anote a diferenca; o Clacut continua sendo a origem.
// shared/bubble-transition.js — Geometria da transição entre os dois tamanhos
// da câmera flutuante (normal ↔ grande).
//
// A janela do sistema não é animada: ela passa a cobrir de uma vez a área que
// contém o tamanho de partida e o de chegada (o "palco") e a câmera é animada
// dentro dela, quadro a quadro. Este módulo concentra as contas usadas pelo
// processo principal (palco) e pela janela da câmera (quadros).

'use strict';

(function registerBubbleTransition(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.BubbleTransition = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const TRANSITION_DURATION_MS = 450;
  const BUBBLE_PADDING_PX = 16;   // margem da janela em volta da câmera (sombra)
  const BUBBLE_BORDER_PX = 3;

  const clamp01 = (value) => Math.max(0, Math.min(1, value));
  const lerp = (from, to, progress) => from + (to - from) * progress;

  /** Aceleração suave no início e no fim. */
  function easeInOutCubic(progress) {
    const t = clamp01(progress);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  /** Menor retângulo que contém os dois. */
  function unionBounds(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const right = Math.max(a.x + a.width, b.x + b.width);
    const bottom = Math.max(a.y + a.height, b.y + b.height);
    return { x, y, width: right - x, height: bottom - y };
  }

  /** Retângulo em coordenadas relativas ao canto do palco. */
  function relativeTo(bounds, stage) {
    return {
      x: bounds.x - stage.x,
      y: bounds.y - stage.y,
      width: bounds.width,
      height: bounds.height
    };
  }

  function sameBounds(a, b) {
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  }

  /**
   * Aparência da câmera em um dos extremos da transição. Em tela cheia não há
   * margem, borda, cantos arredondados nem sombra.
   */
  function getBubbleLook({ fullscreen, width, height, radiusPercent, hasBorder }) {
    if (fullscreen) {
      return { padding: 0, borderWidth: 0, radius: 0, shadow: 0 };
    }

    // O raio vale para a caixa da câmera com a borda (janela menos a margem).
    const boxWidth = Math.max(0, width - 2 * BUBBLE_PADDING_PX);
    const boxHeight = Math.max(0, height - 2 * BUBBLE_PADDING_PX);
    const percent = Number.isFinite(radiusPercent) ? Math.max(0, Math.min(50, radiusPercent)) : 50;

    return {
      padding: BUBBLE_PADDING_PX,
      borderWidth: hasBorder ? BUBBLE_BORDER_PX : 0,
      radius: (percent / 100) * Math.min(boxWidth, boxHeight),
      shadow: 1
    };
  }

  /**
   * Quadro da transição para um progresso de 0 a 1 (linear no tempo; a
   * suavização é aplicada aqui).
   */
  function interpolateFrame(from, to, progress) {
    const eased = easeInOutCubic(progress);
    return {
      rect: {
        x: lerp(from.rect.x, to.rect.x, eased),
        y: lerp(from.rect.y, to.rect.y, eased),
        width: lerp(from.rect.width, to.rect.width, eased),
        height: lerp(from.rect.height, to.rect.height, eased)
      },
      look: {
        padding: lerp(from.look.padding, to.look.padding, eased),
        borderWidth: lerp(from.look.borderWidth, to.look.borderWidth, eased),
        radius: lerp(from.look.radius, to.look.radius, eased),
        shadow: lerp(from.look.shadow, to.look.shadow, eased)
      }
    };
  }

  return Object.freeze({
    BUBBLE_BORDER_PX,
    BUBBLE_PADDING_PX,
    TRANSITION_DURATION_MS,
    easeInOutCubic,
    getBubbleLook,
    interpolateFrame,
    relativeTo,
    sameBounds,
    unionBounds
  });
});
