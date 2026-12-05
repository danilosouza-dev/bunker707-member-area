// Trazido do Clacut (shared/scene-drawing.js, commit 3283423), sem mudancas no codigo: o desenho na tela do Live Bunker707 usa as
// mesmas regras do traco, do historico e dos quadros. Ao mudar aqui, anote a diferenca; o Clacut continua sendo a origem.
// Onde o texto diz "tela gravada", aqui e a tela compartilhada na live.
// shared/scene-drawing.js — Desenho por cima da tela gravada.
//
// O traço nasce na prancheta (a janela aberta na tela da mesa digitalizadora)
// e é repetido na camada de desenho, uma janela transparente sobre a tela
// gravada. Este módulo concentra o que as duas janelas, o processo principal e
// os testes têm em comum: o formato do traço, as ferramentas aceitas, o
// histórico (desfazer, refazer, limpar) e o desenho do traço em um canvas.
//
// As medidas não dependem do tamanho da tela: cada ponto é [x, y, pressão],
// em unidades da tela gravada (1 = a largura dela em x, a altura em y), e a
// espessura é uma fração da altura dela. Assim o mesmo traço sai igual na mesa
// e na gravação.
//
// O desenho é um quadro maior que a tela: a vista ({ x, y, zoom }) diz que
// pedaço dele aparece. Com a vista inicial, a tela mostra de 0 a 1; arrastar
// ou dar zoom muda a vista, nunca os traços.

'use strict';

(function registerSceneDrawing(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.SceneDrawing = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  // Cores da prancheta. A primeira é a inicial.
  const COLORS = Object.freeze(['#ffffff', '#ffd84a', '#ff6b5e', '#5fd68f', '#5aa9ff', '#16161a']);
  // Cartela maior, para quem abre "mais cores": as seis de cima, tons vivos e tons fortes.
  const PALETTE = Object.freeze([
    ...COLORS,
    '#ff9f43', '#ff7ac3', '#b58bff', '#45d6d0', '#a3e04f', '#9aa0ad',
    '#e02424', '#f08c00', '#1f9d55', '#1c64f2', '#7e3af2', '#6b4f3a'
  ]);
  // Espessuras (fração da altura da tela): fina, média e grossa.
  const SIZES = Object.freeze([0.003, 0.006, 0.012]);
  // Com zoom, a espessura escolhida vale na tela: no quadro ela encolhe ou cresce.
  const MIN_SIZE = 0.0002;
  const MAX_SIZE = 0.2;
  // Até onde o quadro vai além da tela, para cada lado, e os limites do zoom.
  const BOARD_REACH = 20;
  const MIN_ZOOM = 0.25;
  const MAX_ZOOM = 4;
  // De quanto em quanto os botões de zoom andam, em pontos percentuais.
  const ZOOM_STEP_CHOICES = Object.freeze([5, 10, 20]);
  const DEFAULT_ZOOM_STEP = 10;
  // Numa tela comum (sem o dobro de pixels), o canvas é desenhado com o dobro
  // da resolução e reduzido: a borda do traço sai mais lisa. Só até este
  // tamanho de tela, para não gastar memória demais numa tela muito grande.
  const SMOOTH_DENSITY = 2;
  const SMOOTH_MAX_PIXELS = 2560 * 1440;
  // Imagem de um quadro salvo: margem em volta do desenho que passa da tela.
  const BOARD_IMAGE_MARGIN = 0.04;
  // A borracha apaga uma faixa mais larga que o traço da mesma espessura.
  const ERASER_SCALE = 4;

  // O que a caneta faz: risco livre (caneta e marca-texto) ou uma forma, que
  // tem só dois pontos — onde começou e onde a caneta está.
  const KINDS = Object.freeze(['pen', 'marker', 'line', 'arrow', 'rect', 'ellipse']);
  const SHAPE_KINDS = Object.freeze(['line', 'arrow', 'rect', 'ellipse']);
  // Estilos do traço: contínuo, tracejado longo, tracejado curto e pontilhado.
  const DASHES = Object.freeze(['solid', 'long', 'short', 'dot']);
  // Traço e intervalo de cada estilo, em espessuras do traço, entre os centros
  // das pontas (a ponta redonda acrescenta meia espessura de cada lado).
  const DASH_PATTERNS = Object.freeze({ long: [3, 3], short: [1, 2.6], dot: [0, 2.2] });
  // Marca-texto: faixa larga, de largura fixa, que deixa ver o que está embaixo.
  const MARKER_SCALE = 4;
  const MARKER_ALPHA = 0.4;
  // Ponta da seta: abertura de cada lado e comprimento, que cresce menos que a
  // espessura (traço fino ainda tem ponta que se vê; grosso não vira um borrão).
  const ARROW_HEAD_ANGLE = Math.PI / 7;
  const ARROW_HEAD_SCALE = 0.88;
  const ARROW_HEAD_POWER = 0.62;
  const MAX_ELLIPSE_STEPS = 240;

  // Quadros abertos ao mesmo tempo, cada um com os próprios traços.
  const MAX_BOARDS = 12;
  // Como um quadro salvo no computador se identifica.
  const BOARD_FORMAT = 'clacut-quadro';
  const MAX_STROKES = 3000;
  // Passos (traços e limpezas) que ainda podem ser desfeitos.
  const MAX_HISTORY = 400;
  const MAX_POINTS_PER_STROKE = 20000;
  const MAX_POINTS_PER_EVENT = 600;
  const DEFAULT_PRESSURE = 0.5;
  // A pressão da caneta oscila de uma leitura para a outra; cada leitura nova
  // entra só em parte, para a espessura do traço não tremer.
  const PRESSURE_SMOOTHING = 0.35;
  // Em quantas partes, no máximo, uma curva entre dois pontos é dividida, e
  // quantas partes entram em cada preenchimento do canvas.
  const MAX_CURVE_STEPS = 48;
  const CAPSULES_PER_FILL = 96;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function round4(value) {
    return Math.round(value * 1e4) / 1e4;
  }

  function round5(value) {
    return Math.round(value * 1e5) / 1e5;
  }

  /** Vista válida do quadro: canto superior esquerdo visível e zoom. */
  function normalizeView(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const zoom = Number(source.zoom);
    const safeZoom = Number.isFinite(zoom) && zoom > 0 ? clamp(zoom, MIN_ZOOM, MAX_ZOOM) : 1;
    const x = Number(source.x);
    const y = Number(source.y);
    // A tela inteira continua dentro do quadro.
    const max = BOARD_REACH + 1 - 1 / safeZoom;
    return {
      x: round5(clamp(Number.isFinite(x) ? x : 0, -BOARD_REACH, max)),
      y: round5(clamp(Number.isFinite(y) ? y : 0, -BOARD_REACH, max)),
      zoom: round4(safeZoom)
    };
  }

  function sameView(a, b) {
    return Boolean(a && b) && a.x === b.x && a.y === b.y && a.zoom === b.zoom;
  }

  /** Ponto do quadro que aparece em um ponto da tela (frações de 0 a 1). */
  function screenToBoard(view, screenX, screenY) {
    return [view.x + screenX / view.zoom, view.y + screenY / view.zoom];
  }

  /** Vista depois de arrastar o quadro por uma fração da tela. */
  function panView(view, deltaX, deltaY) {
    return normalizeView({ x: view.x - deltaX / view.zoom, y: view.y - deltaY / view.zoom, zoom: view.zoom });
  }

  /** Vista com outro zoom, mantendo parado o ponto da tela sob o cursor. */
  function normalizeZoomStep(value) {
    const step = Number(value);
    return ZOOM_STEP_CHOICES.includes(step) ? step : DEFAULT_ZOOM_STEP;
  }

  /**
   * Próximo zoom ao apertar aproximar (direction > 0) ou afastar: o múltiplo
   * seguinte do passo (em pontos percentuais), dentro dos limites.
   */
  function stepZoom(zoom, direction, step) {
    const size = normalizeZoomStep(step);
    const percent = clamp(Number(zoom) || 1, MIN_ZOOM, MAX_ZOOM) * 100;
    const next = direction > 0
      ? (Math.floor(percent / size + 1e-6) + 1) * size
      : (Math.ceil(percent / size - 1e-6) - 1) * size;
    return clamp(next / 100, MIN_ZOOM, MAX_ZOOM);
  }

  function zoomViewAt(view, zoom, screenX = 0.5, screenY = 0.5) {
    const next = clamp(Number(zoom) || 1, MIN_ZOOM, MAX_ZOOM);
    const [boardX, boardY] = screenToBoard(view, screenX, screenY);
    return normalizeView({ x: boardX - screenX / next, y: boardY - screenY / next, zoom: next });
  }

  /** Ferramenta válida a partir de dados recebidos de outra janela. */
  function normalizeTool(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const color = typeof source.color === 'string' && /^#[0-9a-f]{6}$/i.test(source.color)
      ? source.color.toLowerCase()
      : COLORS[0];
    const size = Number(source.size);
    return {
      color,
      size: Number.isFinite(size) ? clamp(size, MIN_SIZE, MAX_SIZE) : SIZES[1],
      eraser: source.eraser === true,
      kind: KINDS.includes(source.kind) ? source.kind : 'pen',
      dash: DASHES.includes(source.dash) ? source.dash : 'solid',
      // Só retângulo e elipse têm o que preencher.
      fill: source.fill === true
    };
  }

  /** O que a ferramenta risca. A borracha é sempre um risco livre. */
  function getToolKind(tool) {
    return tool && !tool.eraser && KINDS.includes(tool.kind) ? tool.kind : 'pen';
  }

  /** Forma (linha, seta, retângulo, elipse): o traço tem só o começo e o fim. */
  function isShapeTool(tool) {
    return SHAPE_KINDS.includes(getToolKind(tool));
  }

  function getToolDash(tool) {
    return tool && !tool.eraser && DASH_PATTERNS[tool.dash] ? tool.dash : 'solid';
  }

  /**
   * Traço que pode ser desenhado aos poucos, só com o trecho novo: a caneta
   * contínua e a borracha. Formas, tracejado e marca-texto mudam inteiros a
   * cada ponto e são redesenhados enquanto são feitos.
   */
  function isIncrementalTool(tool) {
    return getToolKind(tool) === 'pen' && getToolDash(tool) === 'solid';
  }

  /** Acrescenta pontos a um traço em andamento; numa forma, o último vira o fim dela. */
  function appendStrokePoints(stroke, points) {
    if (!points.length) return;
    if (isShapeTool(stroke.tool)) stroke.points = [stroke.points[0], points[points.length - 1]];
    else stroke.points.push(...points);
  }

  /** Comprimento da ponta da seta para uma espessura (frações da altura da tela). */
  function arrowHeadLength(size) {
    return ARROW_HEAD_SCALE * Math.pow(Math.max(size, 0), ARROW_HEAD_POWER);
  }

  /**
   * Fim de uma forma com a proporção travada: quadrado e círculo perfeitos, ou
   * linha e seta em ângulos de 45°. `start` e `point` são pontos do quadro e
   * `aspect` a proporção da tela (largura ÷ altura), porque no quadro uma
   * unidade em x vale mais pixels que uma em y.
   */
  function constrainShapePoint(kind, start, point, aspect = 16 / 9) {
    const ratio = aspect > 0 ? aspect : 1;
    const dx = (point[0] - start[0]) * ratio;
    const dy = point[1] - start[1];
    if (kind === 'rect' || kind === 'ellipse') {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      return [start[0] + (dx < 0 ? -side : side) / ratio, start[1] + (dy < 0 ? -side : side), point[2]];
    }
    if (kind === 'line' || kind === 'arrow') {
      const length = Math.hypot(dx, dy);
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      return [start[0] + (Math.cos(angle) * length) / ratio, start[1] + Math.sin(angle) * length, point[2]];
    }
    return point;
  }

  /**
   * Ponto válido ([x, y, pressão]) ou null. Canetas sem sensor de pressão e o
   * mouse informam zero ou nada: valem como pressão média.
   */
  function normalizePoint(raw) {
    if (!Array.isArray(raw) || raw.length < 2) return null;
    const x = Number(raw[0]);
    const y = Number(raw[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const pressure = Number(raw[2]);
    return [
      round5(clamp(x, -BOARD_REACH, BOARD_REACH + 1)),
      round5(clamp(y, -BOARD_REACH, BOARD_REACH + 1)),
      round4(Number.isFinite(pressure) && pressure > 0 ? clamp(pressure, 0, 1) : DEFAULT_PRESSURE)
    ];
  }

  function normalizePoints(raw, limit = MAX_POINTS_PER_EVENT) {
    if (!Array.isArray(raw)) return [];
    const points = [];
    for (const item of raw) {
      if (points.length >= limit) break;
      const point = normalizePoint(item);
      if (point) points.push(point);
    }
    return points;
  }

  /**
   * Espessura do traço em um ponto, como fração da altura da tela. A pressão
   * média dá a espessura escolhida; leve afina e forte engrossa.
   */
  function widthForPressure(size, pressure) {
    const amount = Number.isFinite(pressure) ? clamp(pressure, 0, 1) : DEFAULT_PRESSURE;
    return size * (0.4 + 1.2 * amount);
  }

  /**
   * Pressão a usar no próximo ponto de um traço: a leitura da caneta, puxada
   * para a do ponto anterior (`previous`, null no primeiro ponto).
   */
  function smoothPressure(previous, pressure) {
    const next = Number.isFinite(pressure) ? clamp(pressure, 0, 1) : DEFAULT_PRESSURE;
    if (!Number.isFinite(previous)) return next;
    return previous + (next - previous) * PRESSURE_SMOOTHING;
  }

  function createDrawingState() {
    return {
      strokes: [],        // traços prontos, na ordem em que foram feitos
      done: [],           // o que foi feito (traço ou limpeza), para desfazer
      undone: [],         // o que foi desfeito, para refazer
      active: new Map(),  // traços ainda sendo feitos, por identificador
      moving: null,       // forma sendo arrastada: { stroke, from } (pontos de antes)
      view: normalizeView(null) // que pedaço do quadro aparece na tela
    };
  }

  function normalizeStrokeId(value) {
    const id = String(value || '').slice(0, 40);
    return /^[a-z0-9-]+$/i.test(id) ? id : '';
  }

  /** Registra um passo feito; um passo novo encerra o que havia para refazer. */
  function remember(state, step) {
    state.done.push(step);
    // O histórico não cresce sem fim: os passos mais antigos deixam de poder ser desfeitos.
    if (state.done.length > MAX_HISTORY) state.done.shift();
    state.undone.length = 0;
  }

  /**
   * Encerra o arrasto de uma forma: se ela saiu do lugar, vira um passo que dá
   * para desfazer.
   */
  function finishMove(state) {
    const moving = state.moving;
    if (!moving) return;
    state.moving = null;
    const { stroke, from } = moving;
    const moved = stroke.points.some((point, index) => point[0] !== from[index][0] || point[1] !== from[index][1]);
    if (moved) remember(state, { type: 'move', stroke, from, to: stroke.points });
  }

  /**
   * A forma que está em um ponto do quadro, ou null. Só formas (linha, seta,
   * retângulo, elipse) se pegam; o risco à mão fica onde está. Retângulo e
   * elipse se pegam também pelo miolo, mesmo vazados; entre várias no mesmo
   * ponto vale a menor (uma forma pequena dentro de uma grande continua
   * alcançável) e, no empate, a que foi feita por último.
   *
   * `aspect` é a proporção da tela e `slack` a folga em volta do traço, em
   * frações da altura dela.
   */
  function findShapeAt(strokes, x, y, aspect = 16 / 9, slack = 0) {
    const ratio = aspect > 0 ? aspect : 1;
    const px = x * ratio;
    let found = null;
    let foundArea = Infinity;
    for (const stroke of Array.isArray(strokes) ? strokes : []) {
      if (!stroke || !stroke.id || !isShapeTool(stroke.tool) || !stroke.points.length) continue;
      const kind = getToolKind(stroke.tool);
      const first = stroke.points[0];
      const last = stroke.points[stroke.points.length - 1];
      const ax = first[0] * ratio;
      const ay = first[1];
      const bx = last[0] * ratio;
      const by = last[1];
      const reach = stroke.tool.size / 2 + slack;
      let area = 0;
      let hit;
      if (kind === 'rect') {
        hit = px >= Math.min(ax, bx) - reach && px <= Math.max(ax, bx) + reach
          && y >= Math.min(ay, by) - reach && y <= Math.max(ay, by) + reach;
        area = Math.abs(bx - ax) * Math.abs(by - ay);
      } else if (kind === 'ellipse') {
        const rx = Math.abs(bx - ax) / 2 + reach;
        const ry = Math.abs(by - ay) / 2 + reach;
        hit = ((px - (ax + bx) / 2) / rx) ** 2 + ((y - (ay + by) / 2) / ry) ** 2 <= 1;
        area = (Math.PI * Math.abs(bx - ax) * Math.abs(by - ay)) / 4;
      } else {
        // Linha e seta: perto do segmento.
        const dx = bx - ax;
        const dy = by - ay;
        const length2 = dx * dx + dy * dy;
        const t = length2 > 0 ? clamp(((px - ax) * dx + (y - ay) * dy) / length2, 0, 1) : 0;
        hit = Math.hypot(px - (ax + dx * t), y - (ay + dy * t)) <= reach;
      }
      if (hit && area <= foundArea) {
        found = stroke;
        foundArea = area;
      }
    }
    return found;
  }

  /**
   * Aplica ao histórico um evento vindo da prancheta e devolve o que deve ser
   * repassado à camada de desenho, ou null se o evento não vale.
   *
   * Eventos de traço ('begin', 'points', 'end') são repassados como chegam, já
   * validados. Comandos ('undo', 'redo', 'clear') mudam a lista inteira e
   * viram um 'reset' com os traços que restaram.
   */
  function applyDrawingEvent(state, raw) {
    if (!state || !raw || typeof raw !== 'object') return null;

    switch (raw.type) {
      case 'view': {
        // Arrastar o quadro ou dar zoom: não mexe nos traços nem no histórico.
        const view = normalizeView(raw.view);
        if (sameView(view, state.view)) return null;
        state.view = view;
        return { type: 'view', view };
      }
      case 'begin': {
        const id = normalizeStrokeId(raw.id);
        const point = normalizePoint(raw.point);
        if (!id || !point || state.active.has(id)) return null;
        if (state.strokes.length + state.active.size >= MAX_STROKES) return null;
        finishMove(state);
        const stroke = { id, tool: normalizeTool(raw.tool), points: [point] };
        state.active.set(id, stroke);
        return { type: 'begin', id, tool: stroke.tool, point };
      }

      case 'points': {
        const stroke = state.active.get(normalizeStrokeId(raw.id));
        if (!stroke) return null;
        // Numa forma só o último ponto conta: é o fim dela, que acompanha a caneta.
        const shape = isShapeTool(stroke.tool);
        const room = shape ? MAX_POINTS_PER_EVENT : MAX_POINTS_PER_STROKE - stroke.points.length;
        const received = normalizePoints(raw.points, Math.min(MAX_POINTS_PER_EVENT, room));
        if (!received.length) return null;
        const points = shape ? [received[received.length - 1]] : received;
        appendStrokePoints(stroke, points);
        return { type: 'points', id: stroke.id, points };
      }

      case 'end': {
        const id = normalizeStrokeId(raw.id);
        const stroke = state.active.get(id);
        if (!stroke) return null;
        state.active.delete(id);
        state.strokes.push(stroke);
        remember(state, { type: 'stroke', stroke });
        return { type: 'end', id };
      }

      case 'move': {
        // Forma arrastada para outro lugar: chegam os pontos novos dela a cada
        // movimento e, com `end`, o arrasto vira um passo do histórico.
        const id = normalizeStrokeId(raw.id);
        let moving = state.moving;
        if (!moving || moving.stroke.id !== id) {
          finishMove(state);
          const stroke = id ? [...state.strokes].reverse().find((item) => item.id === id) : null;
          if (!stroke || !isShapeTool(stroke.tool)) return null;
          moving = { stroke, from: stroke.points };
          state.moving = moving;
        }
        const points = normalizePoints(raw.points, moving.from.length);
        if (points.length === moving.from.length) moving.stroke.points = points;
        const end = raw.end === true;
        if (end) finishMove(state);
        return { type: 'move', id, points: moving.stroke.points, end };
      }

      case 'undo': {
        finishMove(state);
        const step = state.done.pop();
        if (!step) return null;
        if (step.type === 'clear') state.strokes = step.strokes;
        else if (step.type === 'move') step.stroke.points = step.from;
        else state.strokes.pop();
        state.undone.push(step);
        return { type: 'reset', strokes: getStrokes(state) };
      }

      case 'redo': {
        finishMove(state);
        const step = state.undone.pop();
        if (!step) return null;
        if (step.type === 'clear') state.strokes = [];
        else if (step.type === 'move') step.stroke.points = step.to;
        else state.strokes.push(step.stroke);
        state.done.push(step);
        return { type: 'reset', strokes: getStrokes(state) };
      }

      case 'clear': {
        if (!state.strokes.length && !state.active.size) return null;
        finishMove(state);
        // Limpar sem querer no meio da aula não pode custar o desenho: dá para desfazer.
        const cleared = state.strokes;
        state.strokes = [];
        state.active.clear();
        if (cleared.length) remember(state, { type: 'clear', strokes: cleared });
        else state.undone.length = 0;
        return { type: 'reset', strokes: [] };
      }

      default:
        return null;
    }
  }

  /** Tudo o que está na tela agora: os traços prontos e os em andamento. */
  function getStrokes(state) {
    return [...state.strokes, ...state.active.values()];
  }

  /** O que a prancheta pode oferecer nos botões de desfazer, refazer e limpar. */
  function getHistoryStatus(state) {
    return {
      canUndo: state.done.length > 0,
      canRedo: state.undone.length > 0,
      canClear: state.strokes.length > 0 || state.active.size > 0
    };
  }

  // ─── Vários quadros ───
  // Cada quadro é um desenho completo (traços, histórico e vista). Um deles
  // está na tela; trocar de quadro não mexe nos outros.

  function createBoardSet() {
    // removed: o último quadro apagado ({ board, index }), para desfazer.
    return { boards: [createDrawingState()], index: 0, removed: null };
  }

  /** O quadro que está na tela. */
  function getBoard(set) {
    return set.boards[set.index];
  }

  /** O que a prancheta pode oferecer nos botões de quadro. */
  function getBoardStatus(set) {
    return {
      index: set.index,
      count: set.boards.length,
      canAdd: set.boards.length < MAX_BOARDS,
      // O último quadro não se apaga: para ele existe o limpar.
      canRemove: set.boards.length > 1,
      // O quadro apagado por último ainda pode voltar.
      canRestore: Boolean(set.removed) && set.boards.length < MAX_BOARDS
    };
  }

  /** Ao sair de um quadro, o traço que estava no meio fica pronto nele. */
  function settleBoard(state) {
    finishMove(state);
    for (const id of [...state.active.keys()]) applyDrawingEvent(state, { type: 'end', id });
  }

  function showBoard(set, index) {
    if (!Number.isInteger(index) || index < 0 || index >= set.boards.length || index === set.index) return false;
    settleBoard(getBoard(set));
    set.index = index;
    return true;
  }

  /** Acrescenta um quadro (novo ou aberto do computador) e passa a mostrá-lo. */
  function addBoard(set, state) {
    if (set.boards.length >= MAX_BOARDS) return false;
    settleBoard(getBoard(set));
    set.boards.push(state || createDrawingState());
    set.index = set.boards.length - 1;
    return true;
  }

  /**
   * Aplica um pedido de quadro vindo da prancheta ({ type: 'board', action }):
   * 'new', 'prev', 'next', 'go' (com index), 'remove' (apaga o quadro na tela,
   * com o desenho) ou 'restore' (traz de volta o último apagado).
   *
   * @returns {boolean} true se o quadro na tela mudou
   */
  function applyBoardEvent(set, raw) {
    if (!set || !raw || raw.type !== 'board') return false;
    switch (raw.action) {
      case 'new':
        return addBoard(set);
      case 'prev':
        return showBoard(set, set.index - 1);
      case 'next':
        return showBoard(set, set.index + 1);
      case 'go':
        return showBoard(set, raw.index);
      case 'remove': {
        if (!getBoardStatus(set).canRemove) return false;
        settleBoard(getBoard(set));
        // Apagar sem querer no meio da aula não pode custar o quadro: ele fica
        // guardado, com o histórico, até outro ser apagado.
        set.removed = { board: getBoard(set), index: set.index };
        set.boards.splice(set.index, 1);
        set.index = Math.min(set.index, set.boards.length - 1);
        return true;
      }
      case 'restore': {
        if (!getBoardStatus(set).canRestore) return false;
        settleBoard(getBoard(set));
        const index = Math.min(set.removed.index, set.boards.length);
        set.boards.splice(index, 0, set.removed.board);
        set.index = index;
        set.removed = null;
        return true;
      }
      default:
        return false;
    }
  }

  /** O quadro como vai para um arquivo: só o desenho e a vista, sem o histórico. */
  function serializeBoard(state) {
    return {
      format: BOARD_FORMAT,
      version: 1,
      view: { ...state.view },
      strokes: getStrokes(state).map((stroke) => ({ id: stroke.id, tool: { ...stroke.tool }, points: stroke.points }))
    };
  }

  /** Quadro lido de um arquivo, validado, ou null se não for um quadro do Clacut. */
  function parseBoard(raw) {
    if (!raw || typeof raw !== 'object' || raw.format !== BOARD_FORMAT || !Array.isArray(raw.strokes)) return null;
    const state = createDrawingState();
    state.strokes = normalizeStrokes(raw.strokes);
    state.view = normalizeView(raw.view);
    return state;
  }

  /** Até onde o traço passa dos próprios pontos, em frações da altura da tela. */
  function strokeReach(tool) {
    const kind = getToolKind(tool);
    if (kind === 'pen') return widthForPressure(tool.size, 1) / 2;
    if (kind === 'marker') return (tool.size * MARKER_SCALE) / 2;
    // As abas da ponta da seta saem para os lados da linha.
    if (kind === 'arrow') return arrowHeadLength(tool.size) * Math.sin(ARROW_HEAD_ANGLE) + tool.size / 2;
    return tool.size / 2;
  }

  /**
   * Área do quadro ocupada pelos traços (a borracha não conta), já com a
   * espessura, ou null sem nenhum traço. `aspect` é a proporção da tela
   * (largura ÷ altura): a espessura é fração da altura, e em x vale menos.
   */
  function getStrokesBounds(strokes, aspect = 16 / 9) {
    let bounds = null;
    for (const stroke of Array.isArray(strokes) ? strokes : []) {
      if (!stroke || !stroke.tool || stroke.tool.eraser || !Array.isArray(stroke.points)) continue;
      const halfY = strokeReach(stroke.tool);
      const halfX = halfY / (aspect > 0 ? aspect : 1);
      for (const [x, y] of stroke.points) {
        if (!bounds) bounds = { x0: x - halfX, y0: y - halfY, x1: x + halfX, y1: y + halfY };
        bounds.x0 = Math.min(bounds.x0, x - halfX);
        bounds.y0 = Math.min(bounds.y0, y - halfY);
        bounds.x1 = Math.max(bounds.x1, x + halfX);
        bounds.y1 = Math.max(bounds.y1, y + halfY);
      }
    }
    return bounds;
  }

  /**
   * Que pedaço do quadro entra na imagem salva, dado o contorno do desenho
   * (getStrokesBounds). O tamanho padrão é uma tela: desenho pequeno não vira
   * uma imagem estreita. Em cada direção, o que cabe na tela inicial sai
   * enquadrado como ela; o que passa dela entra inteiro, com margem, e nunca
   * com menos de uma tela.
   */
  function getBoardImageArea(bounds) {
    const axis = (low, high) => {
      if (!(low < 0 || high > 1)) return [0, 1];
      let from = low - BOARD_IMAGE_MARGIN;
      let to = high + BOARD_IMAGE_MARGIN;
      const missing = 1 - (to - from);
      if (missing > 0) {
        from -= missing / 2;
        to += missing / 2;
      }
      return [from, to];
    };
    if (!bounds) return { x0: 0, y0: 0, x1: 1, y1: 1 };
    const [x0, x1] = axis(bounds.x0, bounds.x1);
    const [y0, y1] = axis(bounds.y0, bounds.y1);
    return { x0, y0, x1, y1 };
  }

  /** Lista de traços válida para desenhar (recebida em um 'reset'). */
  function normalizeStrokes(raw) {
    if (!Array.isArray(raw)) return [];
    const strokes = [];
    for (const item of raw) {
      if (strokes.length >= MAX_STROKES) break;
      if (!item || typeof item !== 'object') continue;
      const tool = normalizeTool(item.tool);
      let points = normalizePoints(item.points, MAX_POINTS_PER_STROKE);
      if (!points.length) continue;
      if (isShapeTool(tool) && points.length > 2) points = [points[0], points[points.length - 1]];
      strokes.push({ id: normalizeStrokeId(item.id), tool, points });
    }
    return strokes;
  }

  // ─── Desenho em canvas ───

  function strokeWidthPx(stroke, pressure, height, minWidth = 0.5) {
    const { tool } = stroke;
    const kind = getToolKind(tool);
    let size;
    if (tool.eraser) size = widthForPressure(tool.size, pressure) * ERASER_SCALE;
    else if (kind === 'pen') size = widthForPressure(tool.size, pressure);
    // Marca-texto e formas têm largura fixa: a pressão não muda nada.
    else if (kind === 'marker') size = tool.size * MARKER_SCALE;
    else size = tool.size;
    return Math.max(minWidth, size * height);
  }

  /**
   * Corta uma sequência de cápsulas emendadas em traços separados por
   * intervalos (`on` e `off`, nas unidades do canvas, medidos ao longo do
   * traço). `mode` diz como o padrão se ajusta ao comprimento:
   * - 'fit': um trecho reto começa e termina com um traço (os cantos de um
   *   retângulo ficam sempre desenhados);
   * - 'closed': numa volta fechada, os traços se repartem por igual;
   * - 'free': o padrão segue sem ajuste, como no risco à mão.
   */
  function dashCapsules(capsules, on, off, mode = 'free') {
    const period = on + off;
    if (!(period > 1e-9) || !capsules.length) return capsules;
    const lengths = capsules.map((item) => Math.hypot(item[3] - item[0], item[4] - item[1]));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    if (!(total > 1e-9)) return capsules;

    let count;
    let stretch = 1;
    if (mode === 'fit') {
      count = Math.max(1, Math.round((total + off) / period));
      if (count === 1) return capsules;
      stretch = total / (count * on + (count - 1) * off);
    } else if (mode === 'closed') {
      count = Math.max(2, Math.round(total / period));
      stretch = total / (count * period);
    } else {
      count = Math.floor(total / period) + 1;
    }

    const result = [];
    let index = 0;    // cápsula em que o corte está
    let before = 0;   // comprimento das cápsulas anteriores a ela
    /** Ponto e raio a uma distância do começo (só anda para a frente). */
    const at = (distance) => {
      while (index < capsules.length - 1 && distance > before + lengths[index]) {
        before += lengths[index];
        index += 1;
      }
      const item = capsules[index];
      const t = lengths[index] > 1e-9 ? clamp((distance - before) / lengths[index], 0, 1) : 0;
      return [item[0] + (item[3] - item[0]) * t, item[1] + (item[4] - item[1]) * t, item[2] + (item[5] - item[2]) * t];
    };

    for (let dash = 0; dash < count; dash += 1) {
      const start = dash * period * stretch;
      if (start > total + 1e-9) break;
      const end = Math.min(total, start + on * stretch);
      let point = at(start);
      // Cápsulas que cabem inteiras no traço, depois o pedaço da última.
      while (index < capsules.length - 1 && before + lengths[index] < end) {
        const item = capsules[index];
        result.push([point[0], point[1], point[2], item[3], item[4], item[5]]);
        point = [item[3], item[4], item[5]];
        before += lengths[index];
        index += 1;
      }
      const last = at(end);
      result.push([point[0], point[1], point[2], last[0], last[1], last[2]]);
    }
    return result;
  }

  /** Pontos de uma elipse inscrita no retângulo de cantos `a` e `b` (canvas). */
  function ellipsePoints(a, b, detail) {
    const cx = (a[0] + b[0]) / 2;
    const cy = (a[1] + b[1]) / 2;
    const rx = Math.abs(b[0] - a[0]) / 2;
    const ry = Math.abs(b[1] - a[1]) / 2;
    // Perímetro aproximado (Ramanujan), para decidir em quantos lados dividir.
    const perimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
    const steps = Math.max(24, Math.min(MAX_ELLIPSE_STEPS, Math.ceil(perimeter / detail)));
    const points = [];
    for (let step = 0; step < steps; step += 1) {
      const angle = (step / steps) * Math.PI * 2;
      points.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]);
    }
    return points;
  }

  /** Cantos de uma forma no canvas: onde começou e onde a caneta está. */
  function shapeCorners(stroke, width, height) {
    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];
    return [[first[0] * width, first[1] * height], [last[0] * width, last[1] * height]];
  }

  /** As cápsulas de uma forma (ver getStrokeCapsules). */
  function getShapeCapsules(stroke, kind, width, height, minWidth) {
    const capsules = [];
    const line = strokeWidthPx(stroke, DEFAULT_PRESSURE, height, minWidth);
    const r = line / 2;
    const [a, b] = shapeCorners(stroke, width, height);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Um toque sem movimento vira um ponto.
    if (!(length > 1e-9)) return [[a[0], a[1], r, a[0], a[1], r]];

    const pattern = DASH_PATTERNS[getToolDash(stroke.tool)];
    /** Uma sequência de pontos ligados, com o estilo do traço. */
    const add = (path, mode) => {
      let piece = [];
      for (let index = 1; index < path.length; index += 1) {
        piece.push([path[index - 1][0], path[index - 1][1], r, path[index][0], path[index][1], r]);
      }
      if (pattern && mode) piece = dashCapsules(piece, pattern[0] * line, pattern[1] * line, mode);
      capsules.push(...piece);
    };

    if (kind === 'line') {
      add([a, b], 'fit');
    } else if (kind === 'arrow') {
      add([a, b], 'fit');
      // A ponta fica sempre inteira, mesmo com a linha tracejada.
      const head = Math.min(length * 0.5, arrowHeadLength(line / height) * height);
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const wing = (turn) => [b[0] - head * Math.cos(angle + turn), b[1] - head * Math.sin(angle + turn)];
      add([wing(ARROW_HEAD_ANGLE), b, wing(-ARROW_HEAD_ANGLE)], null);
    } else if (kind === 'rect') {
      const corners = [a, [b[0], a[1]], b, [a[0], b[1]]];
      for (let side = 0; side < 4; side += 1) add([corners[side], corners[(side + 1) % 4]], 'fit');
    } else {
      const points = ellipsePoints(a, b, Math.max(minWidth * 6, 1e-6));
      add([...points, points[0]], 'closed');
    }
    return capsules;
  }

  /**
   * O miolo de uma forma preenchida (retângulo ou elipse), como lista de
   * pontos do canvas, ou null se o traço não tem o que preencher.
   */
  function getStrokeFill(stroke, width, height, minWidth = 0.5) {
    const kind = getToolKind(stroke.tool);
    if (!stroke.tool.fill || (kind !== 'rect' && kind !== 'ellipse') || stroke.points.length < 2) return null;
    const [a, b] = shapeCorners(stroke, width, height);
    if (a[0] === b[0] || a[1] === b[1]) return null;
    if (kind === 'rect') return [a, [b[0], a[1]], b, [a[0], b[1]]];
    return ellipsePoints(a, b, Math.max(minWidth * 6, 1e-6));
  }

  /**
   * As formas que compõem um traço, a partir do ponto `from` (para acrescentar
   * só o que chegou desde a última vez). Cada forma é uma "cápsula": dois
   * círculos, de raios que podem ser diferentes, e a faixa entre eles, como
   * [x0, y0, r0, x1, y1, r1] nas unidades do canvas.
   *
   * Cada ponto do meio vira uma curva entre os pontos médios dos vizinhos, o
   * que arredonda os cantos da mão sem atrasar o traço; a curva é dividida em
   * cápsulas curtas e a espessura vai mudando aos poucos de uma para a outra.
   * O trecho até o último ponto só entra quando o traço termina (`finished`),
   * porque a curva dele depende do ponto seguinte.
   *
   * `minWidth` é a menor espessura desenhada, nas unidades do canvas: quem
   * amplia o canvas (zoom) passa um valor menor, para o traço fino não engrossar.
   *
   * Uma forma (linha, seta, retângulo, elipse) sai sempre inteira, dos seus
   * dois pontos; o tracejado também só vale para o traço inteiro (`from` 0),
   * porque o padrão é medido desde o começo dele.
   *
   * @returns {{capsules: number[][], next: number}} `next` é de onde continuar
   */
  function getStrokeCapsules(stroke, width, height, from = 0, finished = true, minWidth = 0.5) {
    const kind = getToolKind(stroke.tool);
    if (!stroke.points.length) return { capsules: [], next: 0 };
    if (SHAPE_KINDS.includes(kind)) {
      return { capsules: getShapeCapsules(stroke, kind, width, height, minWidth), next: stroke.points.length };
    }

    const result = getFreehandCapsules(stroke, width, height, from, finished, minWidth);
    const pattern = DASH_PATTERNS[getToolDash(stroke.tool)];
    if (pattern && from === 0) {
      const line = strokeWidthPx(stroke, DEFAULT_PRESSURE, height, minWidth);
      result.capsules = dashCapsules(result.capsules, pattern[0] * line, pattern[1] * line, 'free');
    }
    return result;
  }

  /** As cápsulas de um risco à mão (ver getStrokeCapsules). */
  function getFreehandCapsules(stroke, width, height, from, finished, minWidth) {
    const { points } = stroke;
    const capsules = [];

    const px = (point) => [point[0] * width, point[1] * height];
    const radius = (point) => strokeWidthPx(stroke, point[2], height, minWidth) / 2;

    // Um toque sem movimento vira um ponto.
    if (points.length === 1) {
      if (!finished || from !== 0) return { capsules, next: 0 };
      const [x, y] = px(points[0]);
      const r = radius(points[0]);
      capsules.push([x, y, r, x, y, r]);
      return { capsules, next: 1 };
    }

    const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // Comprimento de cada cápsula: uns três pixels da tela.
    const detail = Math.max(minWidth * 6, 1e-6);
    const last = points.length - 1;
    let index = Math.max(1, from);

    /** Curva de `start` a `end` com `control` no meio, de raio r0 a r1. */
    const addCurve = (start, control, end, r0, r1) => {
      const length = Math.hypot(control[0] - start[0], control[1] - start[1]) + Math.hypot(end[0] - control[0], end[1] - control[1]);
      const steps = Math.max(1, Math.min(MAX_CURVE_STEPS, Math.ceil(length / detail)));
      let x0 = start[0];
      let y0 = start[1];
      let ra = r0;
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const u = 1 - t;
        const x1 = u * u * start[0] + 2 * u * t * control[0] + t * t * end[0];
        const y1 = u * u * start[1] + 2 * u * t * control[1] + t * t * end[1];
        const rb = r0 + (r1 - r0) * t;
        capsules.push([x0, y0, ra, x1, y1, rb]);
        x0 = x1;
        y0 = y1;
        ra = rb;
      }
    };

    // Curvas completas: do ponto médio anterior ao seguinte, com o ponto no meio.
    for (; index < last; index += 1) {
      const previous = px(points[index - 1]);
      const current = px(points[index]);
      const next = px(points[index + 1]);
      const here = radius(points[index]);
      const first = index === 1;
      addCurve(
        first ? previous : middle(previous, current),
        current,
        middle(current, next),
        first ? radius(points[0]) : (radius(points[index - 1]) + here) / 2,
        (here + radius(points[index + 1])) / 2
      );
    }

    if (finished) {
      const previous = px(points[last - 1]);
      const current = px(points[last]);
      const before = radius(points[last - 1]);
      const here = radius(points[last]);
      const start = last === 1 ? previous : middle(previous, current);
      addCurve(start, middle(start, current), current, last === 1 ? before : (before + here) / 2, here);
      index = last + 1;
    }

    return { capsules, next: index };
  }

  /**
   * Desenha um traço em um canvas de largura e altura dadas, a partir do ponto
   * `from` (ver getStrokeCapsules).
   *
   * As cápsulas entram todas num caminho só, preenchido de uma vez: assim o
   * navegador suaviza a borda do traço inteiro. Pintadas uma a uma, as bordas
   * meio transparentes se somariam onde se sobrepõem e o traço sairia
   * serrilhado.
   *
   * @returns {number} Índice de onde continuar na próxima chamada
   */
  function drawStroke(context, stroke, width, height, from = 0, finished = true, minWidth = 0.5) {
    const { capsules, next } = getStrokeCapsules(stroke, width, height, from, finished, minWidth);
    if (!capsules.length) return next;

    const marker = getToolKind(stroke.tool) === 'marker';
    context.save();
    context.globalCompositeOperation = stroke.tool.eraser ? 'destination-out' : 'source-over';
    context.fillStyle = stroke.tool.color;
    if (marker) context.globalAlpha = MARKER_ALPHA;

    // Forma preenchida: o miolo vai primeiro e o contorno cobre a borda dele.
    const area = from === 0 ? getStrokeFill(stroke, width, height, minWidth) : null;
    if (area) {
      context.beginPath();
      context.moveTo(area[0][0], area[0][1]);
      for (let index = 1; index < area.length; index += 1) context.lineTo(area[index][0], area[index][1]);
      context.closePath();
      context.fill();
    }

    const circle = (x, y, r) => {
      context.moveTo(x + r, y);
      context.arc(x, y, r, 0, Math.PI * 2);
    };

    // O marca-texto é meio transparente: vai num preenchimento só, senão os
    // pedaços se somariam onde se encostam e a faixa sairia manchada.
    const perFill = marker ? capsules.length : CAPSULES_PER_FILL;
    for (let start = 0; start < capsules.length; start += perFill) {
      const end = Math.min(capsules.length, start + perFill);
      context.beginPath();
      let lastX = NaN;
      let lastY = NaN;
      for (let item = start; item < end; item += 1) {
        const [x0, y0, r0, x1, y1, r1] = capsules[item];
        // Começo do traço ou de um pedaço do tracejado: a ponta redonda dele.
        if (x0 !== lastX || y0 !== lastY) circle(x0, y0, r0);
        lastX = x1;
        lastY = y1;
        const length = Math.hypot(x1 - x0, y1 - y0);
        if (length > 1e-9) {
          // A faixa entre os dois círculos, no mesmo sentido deles: caminhos
          // no mesmo sentido se somam em vez de abrir buracos.
          const nx = -(y1 - y0) / length;
          const ny = (x1 - x0) / length;
          context.moveTo(x0 - nx * r0, y0 - ny * r0);
          context.lineTo(x1 - nx * r1, y1 - ny * r1);
          context.lineTo(x1 + nx * r1, y1 + ny * r1);
          context.lineTo(x0 + nx * r0, y0 + ny * r0);
          context.closePath();
        }
        circle(x1, y1, r1);
      }
      context.fill();
    }

    context.restore();
    return next;
  }

  /**
   * Quantos pixels do canvas por ponto da janela (o terceiro argumento de
   * `resize`): a densidade da tela, ou o dobro numa tela comum, para alisar.
   */
  function getCanvasDensity(cssWidth, cssHeight, pixelRatio = 1) {
    const ratio = Math.max(1, Number(pixelRatio) || 1);
    if (ratio >= SMOOTH_DENSITY) return ratio;
    return cssWidth * cssHeight <= SMOOTH_MAX_PIXELS ? SMOOTH_DENSITY : ratio;
  }

  /**
   * Guarda os traços de uma janela e os desenha no canvas dela: aos poucos,
   * conforme os eventos chegam, e por inteiro quando a lista ou o tamanho muda.
   *
   * `liveCanvas` é um segundo canvas, do mesmo tamanho e por cima do primeiro,
   * para o traço em andamento que muda inteiro a cada ponto (forma, tracejado,
   * marca-texto): só ele é apagado e refeito, e o traço passa para o canvas
   * principal quando termina. Sem ele, o canvas principal é refeito inteiro.
   */
  function createDrawingSurface(canvas, liveCanvas = null) {
    const context = canvas.getContext('2d');
    const liveContext = liveCanvas ? liveCanvas.getContext('2d') : null;
    let strokes = [];              // traços prontos
    const active = new Map();      // id → { stroke, drawn, live }
    let lifted = null;             // forma sendo arrastada: desenhada à parte, por cima
    let width = 1;
    let height = 1;
    let scale = 1;
    let view = normalizeView(null);

    /** Do quadro para o canvas: a vista desloca e amplia, o resto é a densidade da tela. */
    function applyViewTransform(target) {
      const factor = scale * view.zoom;
      target.setTransform(factor, 0, 0, factor, -view.x * width * factor, -view.y * height * factor);
    }

    function clear(target, element) {
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.clearRect(0, 0, element.width, element.height);
      applyViewTransform(target);
    }

    /** Os traços em andamento que são refeitos inteiros, no canvas deles. */
    function redrawLive() {
      if (!liveContext) return;
      clear(liveContext, liveCanvas);
      for (const entry of active.values()) {
        if (entry.live) draw(entry.stroke, 0, true, liveContext);
      }
      if (lifted) draw(lifted, 0, true, liveContext);
    }

    function redraw() {
      clear(context, canvas);
      for (const stroke of strokes) {
        if (stroke !== lifted) draw(stroke, 0, true);
      }
      for (const entry of active.values()) {
        if (!entry.live) entry.drawn = draw(entry.stroke, 0, false);
        else if (!liveContext) draw(entry.stroke, 0, true);
      }
      redrawLive();
    }

    /** Um traço em andamento mudou: refaz só o que for preciso. */
    function refresh(entry) {
      if (!entry.live) entry.drawn = draw(entry.stroke, entry.drawn, false);
      else if (liveContext) redrawLive();
      else redraw();
    }

    /** Meio pixel da tela é o traço mais fino, com qualquer zoom. */
    function draw(stroke, from, finished, target = context) {
      return drawStroke(target, stroke, width, height, from, finished, 0.5 / view.zoom);
    }

    return {
      /** Ajusta o canvas ao tamanho em que ele aparece e redesenha tudo. */
      resize(cssWidth, cssHeight, pixelRatio = 1) {
        width = Math.max(1, cssWidth);
        height = Math.max(1, cssHeight);
        scale = Math.max(1, pixelRatio);
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        if (liveCanvas) {
          liveCanvas.width = canvas.width;
          liveCanvas.height = canvas.height;
        }
        redraw();
      },

      apply(event) {
        if (!event) return;
        if (event.type === 'reset') {
          strokes = normalizeStrokes(event.strokes);
          active.clear();
          lifted = null;
          redraw();
        } else if (event.type === 'move') {
          // Forma arrastada: enquanto anda, sai do canvas principal (refeito
          // uma vez só) e é redesenhada no de cima; ao soltar, volta ao lugar
          // dela na ordem dos traços.
          const stroke = event.id ? [...strokes].reverse().find((item) => item.id === event.id) : null;
          if (!stroke) return;
          const points = normalizePoints(event.points, stroke.points.length);
          if (points.length === stroke.points.length) stroke.points = points;
          if (!liveContext || event.end === true) {
            lifted = null;
            redraw();
          } else if (lifted !== stroke) {
            lifted = stroke;
            redraw();
          } else {
            redrawLive();
          }
        } else if (event.type === 'view') {
          const next = normalizeView(event.view);
          if (sameView(next, view)) return;
          view = next;
          redraw();
        } else if (event.type === 'begin') {
          const point = normalizePoint(event.point);
          if (!point || !event.id) return;
          const tool = normalizeTool(event.tool);
          const entry = { stroke: { id: event.id, tool, points: [point] }, drawn: 0, live: !isIncrementalTool(tool) };
          active.set(event.id, entry);
          if (entry.live) refresh(entry);
        } else if (event.type === 'points') {
          const entry = active.get(event.id);
          if (!entry) return;
          appendStrokePoints(entry.stroke, normalizePoints(event.points));
          refresh(entry);
        } else if (event.type === 'end') {
          const entry = active.get(event.id);
          if (!entry) return;
          active.delete(event.id);
          strokes.push(entry.stroke);
          if (!entry.live) {
            draw(entry.stroke, entry.drawn, true);
          } else if (liveContext) {
            // Sai do canvas dos traços em andamento e entra, pronto, no principal.
            draw(entry.stroke, 0, true);
            redrawLive();
          }
          // Sem o canvas extra, o traço já está inteiro no principal.
        }
      },

      count() {
        return strokes.length + active.size;
      },

      view() {
        return { ...view };
      },

      /** Os traços que estão no canvas, para salvar o quadro como imagem. */
      strokes() {
        return [...strokes, ...[...active.values()].map((entry) => entry.stroke)];
      }
    };
  }

  return {
    COLORS,
    PALETTE,
    SIZES,
    ERASER_SCALE,
    MAX_STROKES,
    MAX_HISTORY,
    MAX_POINTS_PER_STROKE,
    MAX_POINTS_PER_EVENT,
    MAX_BOARDS,
    BOARD_FORMAT,
    BOARD_REACH,
    MIN_ZOOM,
    MAX_ZOOM,
    ZOOM_STEP_CHOICES,
    DEFAULT_ZOOM_STEP,
    normalizeZoomStep,
    stepZoom,
    getBoardImageArea,
    getCanvasDensity,
    normalizeView,
    sameView,
    screenToBoard,
    panView,
    zoomViewAt,
    KINDS,
    SHAPE_KINDS,
    DASHES,
    MARKER_SCALE,
    MARKER_ALPHA,
    normalizeTool,
    getToolKind,
    isShapeTool,
    isIncrementalTool,
    constrainShapePoint,
    findShapeAt,
    dashCapsules,
    normalizePoint,
    normalizePoints,
    normalizeStrokes,
    widthForPressure,
    createDrawingState,
    applyDrawingEvent,
    getStrokes,
    getHistoryStatus,
    createBoardSet,
    getBoard,
    getBoardStatus,
    addBoard,
    applyBoardEvent,
    serializeBoard,
    parseBoard,
    getStrokesBounds,
    getStrokeCapsules,
    smoothPressure,
    drawStroke,
    createDrawingSurface
  };
});
