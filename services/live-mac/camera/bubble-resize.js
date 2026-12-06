// Trazido do Clacut (shared/bubble-resize.js, commit 3283423), sem mudancas no codigo: a camera flutuante do Live Bunker707 usa as
// mesmas contas. Ao mudar aqui, anote a diferenca; o Clacut continua sendo a origem.
// shared/bubble-resize.js — Redimensionar a câmera flutuante pela borda.
//
// A janela da câmera é maior que a câmera que se vê: tem uma margem
// transparente em volta, para a sombra. O redimensionar do sistema fica na
// beirada da janela, isto é, fora da borda visível, e não acompanha uma câmera
// redonda. Por isso a própria página monta uma faixa em cima da borda visível
// (reta nos lados, em pedaços pequenos nos cantos arredondados) e é ela que
// redimensiona. Este módulo tem as contas: onde ficam os pedaços da faixa, que
// cursor cada um mostra e que tamanho a janela ganha ao arrastar.

'use strict';

(function registerBubbleResize(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.BubbleResize = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  // A faixa pega um pouco para fora e um pouco para dentro da borda visível.
  const BAND_OUTSIDE_PX = 10;
  const BAND_INSIDE_PX = 8;
  // Lados da janela da câmera no tamanho normal.
  const MIN_SIZE_PX = 120;
  const MAX_SIZE_PX = 600;
  // Abaixo deste cosseno ou seno a direção conta como reta (22,5° de cada lado).
  const DIAGONAL_THRESHOLD = Math.sin(Math.PI / 8);

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  /** Para que lado um ponto da borda puxa, a partir da direção para fora dele. */
  function edgeFromDirection(x, y) {
    const side = (value) => (value > DIAGONAL_THRESHOLD ? 1 : value < -DIAGONAL_THRESHOLD ? -1 : 0);
    return { x: side(x), y: side(y) };
  }

  /** Lado válido ({ x, y }, cada um -1, 0 ou 1, não os dois zero) ou null. */
  function normalizeResizeEdge(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const x = Math.sign(Number(source.x)) || 0;
    const y = Math.sign(Number(source.y)) || 0;
    return x || y ? { x, y } : null;
  }

  /** O ponto ({ x, y }) está dentro do retângulo ({ x, y, width, height })? */
  function containsPoint(bounds, point) {
    if (!bounds || !point) return false;
    return point.x >= bounds.x && point.x < bounds.x + bounds.width
      && point.y >= bounds.y && point.y < bounds.y + bounds.height;
  }

  /**
   * O tamanho pedido ({ width, height }) ocupa a tela inteira ({ width, height })?
   * `slack` é quanto pode faltar em cada lado e ainda contar como tela inteira.
   */
  function coversDisplay(size, display, slack = 0) {
    if (!size || !display) return false;
    return size.width >= display.width - slack && size.height >= display.height - slack;
  }

  /** O retângulo `inner` cabe inteiro dentro de `outer`? */
  function fitsInside(inner, outer) {
    if (!inner || !outer) return false;
    return inner.x >= outer.x && inner.y >= outer.y
      && inner.x + inner.width <= outer.x + outer.width
      && inner.y + inner.height <= outer.y + outer.height;
  }

  /** Cursor do sistema para redimensionar por um lado ou canto. */
  function getResizeCursor(edge) {
    if (!edge || (!edge.x && !edge.y)) return 'default';
    if (!edge.y) return 'ew-resize';
    if (!edge.x) return 'ns-resize';
    return edge.x === edge.y ? 'nwse-resize' : 'nesw-resize';
  }

  /**
   * Os pedaços da faixa de redimensionar, em pixels da janela: retângulos
   * ({ x, y, width, height }) com o lado que cada um puxa (`edge`).
   *
   * `width` e `height` são da janela, `padding` a margem em volta da câmera e
   * `radius` o raio dos cantos dela (metade do menor lado = câmera redonda).
   */
  function getResizeZones({ width, height, padding = 0, radius = 0, outside = BAND_OUTSIDE_PX, inside = BAND_INSIDE_PX }) {
    const left = padding;
    const top = padding;
    const boxWidth = width - 2 * padding;
    const boxHeight = height - 2 * padding;
    if (!(boxWidth > 0) || !(boxHeight > 0)) return [];

    const right = left + boxWidth;
    const bottom = top + boxHeight;
    const r = clamp(Number(radius) || 0, 0, Math.min(boxWidth, boxHeight) / 2);
    const band = outside + inside;
    const zones = [];

    // Lados retos, entre os cantos.
    if (boxWidth - 2 * r > 0) {
      zones.push({ x: left + r, y: top - outside, width: boxWidth - 2 * r, height: band, edge: { x: 0, y: -1 } });
      zones.push({ x: left + r, y: bottom - inside, width: boxWidth - 2 * r, height: band, edge: { x: 0, y: 1 } });
    }
    if (boxHeight - 2 * r > 0) {
      zones.push({ x: left - outside, y: top + r, width: band, height: boxHeight - 2 * r, edge: { x: -1, y: 0 } });
      zones.push({ x: right - inside, y: top + r, width: band, height: boxHeight - 2 * r, edge: { x: 1, y: 0 } });
    }

    // Cantos: quadrados pequenos seguindo o arco, cada um com a sua direção.
    const corners = [
      { cx: right - r, cy: top + r, from: -Math.PI / 2 },
      { cx: right - r, cy: bottom - r, from: 0 },
      { cx: left + r, cy: bottom - r, from: Math.PI / 2 },
      { cx: left + r, cy: top + r, from: Math.PI }
    ];
    const pieces = Math.max(1, Math.ceil((r * Math.PI) / 2 / (band / 2)));
    // O centro de cada quadrado fica no meio da faixa, não em cima da borda.
    const shift = (outside - inside) / 2;
    for (const corner of corners) {
      for (let piece = 0; piece < pieces; piece += 1) {
        const angle = corner.from + ((piece + 0.5) / pieces) * (Math.PI / 2);
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        zones.push({
          x: corner.cx + (r + shift) * dx - band / 2,
          y: corner.cy + (r + shift) * dy - band / 2,
          width: band,
          height: band,
          edge: edgeFromDirection(dx, dy)
        });
      }
    }
    return zones;
  }

  /**
   * Lugar e tamanho da janela ao arrastar um lado ou canto dela.
   *
   * `start` é a janela quando o arrasto começou, `dx` e `dy` quanto o cursor
   * andou desde então. A proporção se mantém e o lado oposto fica parado; ao
   * puxar um lado só, a janela cresce por igual para os dois lados da outra
   * direção. `min` e `max` valem para a largura e para a altura.
   */
  function getResizedBounds({ start, edge, dx = 0, dy = 0, min = MIN_SIZE_PX, max = MAX_SIZE_PX }) {
    const side = normalizeResizeEdge(edge);
    if (!side || !(start.width > 0) || !(start.height > 0)) return { ...start };

    const aspect = start.width / start.height;
    const fromX = side.x ? start.width + side.x * dx : null;
    const fromY = side.y ? (start.height + side.y * dy) * aspect : null;
    // No canto vale a direção em que o cursor andou mais.
    let width;
    if (fromX === null) width = fromY;
    else if (fromY === null) width = fromX;
    else width = Math.abs(fromX - start.width) >= Math.abs(fromY - start.width) ? fromX : fromY;

    // Largura que deixa os dois lados dentro dos limites.
    const low = Math.max(min, min * aspect);
    const high = Math.max(low, Math.min(max, max * aspect));
    width = Math.round(clamp(width, low, high));
    const height = Math.round(width / aspect);

    const place = (direction, origin, before, after) => {
      if (direction < 0) return origin + before - after;
      if (direction > 0) return origin;
      return Math.round(origin + (before - after) / 2);
    };
    return {
      x: place(side.x, start.x, start.width, width),
      y: place(side.y, start.y, start.height, height),
      width,
      height
    };
  }

  return {
    BAND_OUTSIDE_PX,
    BAND_INSIDE_PX,
    MIN_SIZE_PX,
    MAX_SIZE_PX,
    normalizeResizeEdge,
    containsPoint,
    coversDisplay,
    fitsInside,
    getResizeCursor,
    getResizeZones,
    getResizedBounds
  };
});
