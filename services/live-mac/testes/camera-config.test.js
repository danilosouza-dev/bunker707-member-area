// As contas proprias do Live Bunker707 para a camera flutuante (camera/camera-config.js) e os ajustes guardados
// (camera/ajustes.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { getLargeBounds, getLargeLayout, getOpenPosition, getSnapPosition, normalizeWebcamConfig } = require('../camera/camera-config');
const { alturaDoFormato, comFormato, createAjustesStore, mergeAjustes, normalizeAjustes } = require('../camera/ajustes');

const display = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 25, width: 1920, height: 985 } };

test('a configuração da câmera vazia vira a de fábrica: redonda, vermelha, espelhada, Full HD, grande em tela cheia', () => {
  assert.deepEqual(normalizeWebcamConfig(), {
    deviceId: 'default',
    label: '',
    width: 200,
    height: 200,
    largeMode: 'fullscreen',
    largeWidth: 800,
    largeHeight: 800,
    largeRadius: '50%',
    borderRadius: '50%',
    resolution: 'fullhd',
    border: 'red',
    flip: true
  });
});

test('valores fora dos limites são trazidos para dentro, e o que não é conhecido volta ao padrão', () => {
  const config = normalizeWebcamConfig({ width: 5, height: 9000, borderRadius: '80%', largeMode: 'custom', largeWidth: 99999, largeHeight: 1, largeRadius: '-3', border: 'rosa', resolution: '8k', flip: 'false', label: 7 });
  assert.equal(config.width, 120);
  assert.equal(config.height, 600);
  assert.equal(config.borderRadius, '50%');
  assert.equal(config.largeMode, 'custom');
  assert.equal(config.largeWidth, 3840);
  assert.equal(config.largeHeight, 200);
  assert.equal(config.largeRadius, '0%');
  assert.equal(config.border, 'red');
  assert.equal(config.resolution, 'fullhd');
  assert.equal(config.flip, false);
  assert.equal(config.label, '');
});

test('sem altura própria, o tamanho grande segue a proporção do tamanho normal', () => {
  assert.equal(normalizeWebcamConfig({ width: 300, height: 200, largeWidth: 900 }).largeHeight, 600);
});

test('a câmera abre no canto de baixo à direita da área livre da tela compartilhada', () => {
  assert.deepEqual(getOpenPosition({ width: 200, height: 200 }, display.workArea), { x: 1680, y: 770 });
  // Na segunda tela, que fica à direita da principal.
  assert.deepEqual(getOpenPosition({ width: 200, height: 200 }, { x: 1920, y: 0, width: 1280, height: 720 }), { x: 2960, y: 480 });
});

test('a câmera abre onde ficou da última vez, se ainda cabe na tela; senão, no canto', () => {
  assert.deepEqual(getOpenPosition({ width: 200, height: 200 }, display.workArea, { x: 100, y: 300 }), { x: 100, y: 300 });
  // O lugar guardado era de uma tela que não está mais ligada.
  assert.deepEqual(getOpenPosition({ width: 200, height: 200 }, display.workArea, { x: 2500, y: 300 }), { x: 1680, y: 770 });
  assert.deepEqual(getOpenPosition({ width: 200, height: 200 }, display.workArea, { x: 'a', y: null }), { x: 1680, y: 770 });
});

test('tela cheia ocupa a tela inteira, com a barra de menus', () => {
  const config = normalizeWebcamConfig({ largeMode: 'fullscreen' });
  assert.deepEqual(getLargeBounds({ config, smallBounds: { x: 1680, y: 770, width: 200, height: 200 }, display, largeMode: 'fullscreen' }), display.bounds);
});

test('o tamanho grande personalizado cresce a partir do canto em que a câmera está, dentro da área livre', () => {
  const config = normalizeWebcamConfig({ largeMode: 'custom', largeWidth: 800, largeHeight: 600 });
  // Embaixo à direita: o canto de baixo à direita fica parado.
  assert.deepEqual(getLargeBounds({ config, smallBounds: { x: 1680, y: 770, width: 200, height: 200 }, display, largeMode: 'custom' }), { x: 1080, y: 370, width: 800, height: 600 });
  // Em cima à esquerda: o canto de cima à esquerda fica parado.
  assert.deepEqual(getLargeBounds({ config, smallBounds: { x: 20, y: 45, width: 200, height: 200 }, display, largeMode: 'custom' }), { x: 20, y: 45, width: 800, height: 600 });
});

test('o personalizado do tamanho da tela vale como tela cheia', () => {
  const config = normalizeWebcamConfig({ largeMode: 'custom', largeWidth: 1920, largeHeight: 1080 });
  assert.equal(getLargeLayout(config, 'custom', display.bounds), 'fullscreen');
  assert.equal(getLargeLayout(normalizeWebcamConfig({ largeMode: 'custom', largeWidth: 1900, largeHeight: 1080 }), 'custom', display.bounds), 'custom');
  assert.deepEqual(getLargeBounds({ config, smallBounds: { x: 20, y: 45, width: 200, height: 200 }, display, largeMode: 'custom' }), display.bounds);
});

test('as setas encostam a câmera no canto mais próximo daquele lado, com 20 px de margem', () => {
  const bottomRight = { x: 1500, y: 700, width: 200, height: 200 };
  assert.deepEqual(getSnapPosition(bottomRight, display.workArea, 'up'), { x: 1700, y: 45 });
  assert.deepEqual(getSnapPosition(bottomRight, display.workArea, 'left'), { x: 20, y: 790 });
  assert.deepEqual(getSnapPosition(bottomRight, display.workArea, 'down'), { x: 1700, y: 790 });
  assert.deepEqual(getSnapPosition({ x: 100, y: 100, width: 200, height: 200 }, display.workArea, 'right'), { x: 1700, y: 45 });
  assert.deepEqual(getSnapPosition(bottomRight, display.workArea, 'top-left'), { x: 20, y: 45 });
  // Um pedido desconhecido deixa a câmera onde está.
  assert.deepEqual(getSnapPosition(bottomRight, display.workArea, 'qualquer'), { x: 1500, y: 700 });
});

test('os ajustes de fábrica: opção da câmera desmarcada, atalhos padrão, sem lugar guardado', () => {
  const ajustes = normalizeAjustes(null, 'darwin');
  assert.equal(ajustes.mostrarCamera, false);
  assert.deepEqual(ajustes.atalhos, { size: '', move: '' });
  assert.equal(ajustes.posicao, null);
  assert.equal(ajustes.ultimaCamera, '');
  assert.equal(ajustes.camera.border, 'red');
  // Qual câmera abrir não é guardado com o formato: é sempre a da sala.
  assert.equal('deviceId' in ajustes.camera, false);
  assert.equal('label' in ajustes.camera, false);
});

test('a tela de ajustes manda só o que mudou, e o resto fica como estava', () => {
  const base = normalizeAjustes({ mostrarCamera: true, camera: { width: 300, border: 'white' }, atalhos: { size: 'Control+Alt+C' } }, 'darwin');
  const next = mergeAjustes(base, { camera: { height: 240 }, atalhos: { move: 'Alt+Shift' } }, 'darwin');
  assert.equal(next.mostrarCamera, true);
  assert.equal(next.camera.width, 300);
  assert.equal(next.camera.height, 240);
  assert.equal(next.camera.border, 'white');
  assert.deepEqual(next.atalhos, { size: 'Control+Alt+C', move: 'Alt+Shift' });
});

test('o formato de fábrica é o círculo, e o guardado só vale enquanto descreve a câmera', () => {
  assert.equal(normalizeAjustes(null, 'darwin').formato, 'circle');
  // Guardado antes de existir o formato: redonda e de lados iguais é o círculo; o resto é o livre.
  assert.equal(normalizeAjustes({ camera: { width: 300, height: 300 } }, 'darwin').formato, 'circle');
  assert.equal(normalizeAjustes({ camera: { width: 300, height: 200 } }, 'darwin').formato, 'custom');
  assert.equal(normalizeAjustes({ camera: { width: 300, height: 300, borderRadius: '15%' } }, 'darwin').formato, 'custom');
  assert.equal(normalizeAjustes({ formato: 'square', camera: { width: 300, height: 300, borderRadius: '15%' } }, 'darwin').formato, 'square');
  assert.equal(normalizeAjustes({ formato: 'rect-16-9', camera: { width: 320, height: 180 } }, 'darwin').formato, 'rect-16-9');
  // O livre vale com qualquer medida, até com lados iguais.
  assert.equal(normalizeAjustes({ formato: 'custom', camera: { width: 300, height: 300 } }, 'darwin').formato, 'custom');
  assert.equal(normalizeAjustes({ formato: 'losango', camera: { width: 300, height: 200 } }, 'darwin').formato, 'custom');
});

test('a borda da câmera puxada para outra proporção solta o formato; na mesma proporção, ele fica', () => {
  const base = normalizeAjustes({ formato: 'rect-16-9', camera: { width: 320, height: 180, borderRadius: '10%' } }, 'darwin');
  assert.equal(mergeAjustes(base, { camera: { width: 400, height: 225 } }, 'darwin').formato, 'rect-16-9');
  assert.equal(mergeAjustes(base, { camera: { width: 400, height: 300 } }, 'darwin').formato, 'custom');
});

test('na tela de ajustes, o formato trava a altura pela largura e o círculo fica sempre redondo', () => {
  assert.equal(alturaDoFormato('rect-16-9', 320), 180);
  assert.equal(alturaDoFormato('rect-4-3', 400), 300);
  assert.equal(alturaDoFormato('custom', 400), null);
  // O vertical não passa do limite de 600 px da câmera.
  assert.equal(alturaDoFormato('rect-3-4', 600), 600);

  const base = normalizeAjustes({ camera: { width: 200, height: 200 } }, 'darwin');
  // A página manda a largura nova e uma altura qualquer: vale a conta daqui.
  const wide = mergeAjustes(base, comFormato(base, { formato: 'rect-16-9', camera: { width: 320, height: 999, borderRadius: '10%' } }), 'darwin');
  assert.equal(wide.formato, 'rect-16-9');
  assert.equal(wide.camera.height, 180);
  assert.equal(wide.camera.borderRadius, '10%');
  // Só a largura mudou: a altura acompanha o formato que já estava.
  const wider = mergeAjustes(wide, comFormato(wide, { camera: { width: 480 } }), 'darwin');
  assert.deepEqual([wider.camera.width, wider.camera.height, wider.formato], [480, 270, 'rect-16-9']);
  // De volta ao círculo: lados iguais e redondo, mesmo que a página mande outro arredondamento.
  const round = mergeAjustes(wider, comFormato(wider, { formato: 'circle', camera: { width: 480, borderRadius: '20%' } }), 'darwin');
  assert.deepEqual([round.camera.width, round.camera.height, round.camera.borderRadius, round.formato], [480, 480, '50%', 'circle']);
  // No livre, a altura é a que a página mandou; e um formato desconhecido não entra.
  const free = mergeAjustes(round, comFormato(round, { formato: 'custom', camera: { height: 300 } }), 'darwin');
  assert.deepEqual([free.camera.width, free.camera.height, free.formato], [480, 300, 'custom']);
  assert.equal(comFormato(free, { formato: 'losango', camera: {} }).formato, 'custom');
  // Um pedaço sem câmera (só atalhos) não mexe em nada.
  assert.deepEqual(mergeAjustes(free, comFormato(free, {}), 'darwin').camera, free.camera);
});

test('o arquivo de ajustes guarda a cada mudança e aguenta um arquivo estragado', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-mac-ajustes-'));
  try {
    const file = path.join(dir, 'pasta', 'apresentacao.json');
    const store = createAjustesStore(file, 'darwin');
    assert.equal(store.get().mostrarCamera, false);
    store.set({ mostrarCamera: true, posicao: { x: 10.4, y: 20 }, ultimaCamera: 'Cam Link 4K' });
    const again = createAjustesStore(file, 'darwin');
    assert.equal(again.get().mostrarCamera, true);
    assert.deepEqual(again.get().posicao, { x: 10, y: 20 });
    assert.equal(again.get().ultimaCamera, 'Cam Link 4K');

    fs.writeFileSync(file, '{ isto não é json');
    assert.equal(createAjustesStore(file, 'darwin').get().mostrarCamera, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('o som do microfone de fábrica: sem atraso e o corte forte; fora dos limites volta para dentro', () => {
  assert.deepEqual(normalizeAjustes(null, 'darwin').som, { atraso: 0, corte: 'forte' });
  assert.deepEqual(normalizeAjustes({ som: { atraso: 120, corte: 'desligado' } }, 'darwin').som, { atraso: 120, corte: 'desligado' });
  assert.deepEqual(normalizeAjustes({ som: { atraso: 900, corte: 'total' } }, 'darwin').som, { atraso: 300, corte: 'forte' });
  assert.deepEqual(normalizeAjustes({ som: { atraso: -5.4, corte: 'leve' } }, 'darwin').som, { atraso: 0, corte: 'leve' });
  assert.deepEqual(normalizeAjustes({ som: { atraso: 'muito' } }, 'darwin').som, { atraso: 0, corte: 'forte' });
});

test('o desfoque e o escurecimento da tela do desenho: de fábrica nenhum, guardados dentro dos limites, sem tocar no resto', () => {
  assert.deepEqual(normalizeAjustes(null, 'darwin').desenho, { blur: 0, dim: 0 });
  assert.deepEqual(normalizeAjustes({ desenho: { blur: 40, dim: 25 } }, 'darwin').desenho, { blur: 40, dim: 25 });
  // O desfoque vai de 0 a 100 e o escurecimento de 0 a 90%: escuro total esconderia a tela de quem assiste.
  assert.deepEqual(normalizeAjustes({ desenho: { blur: 400, dim: 100 } }, 'darwin').desenho, { blur: 100, dim: 90 });
  assert.deepEqual(normalizeAjustes({ desenho: { blur: -3, dim: 'muito' } }, 'darwin').desenho, { blur: 0, dim: 0 });
  assert.deepEqual(normalizeAjustes({ desenho: 'forte' }, 'darwin').desenho, { blur: 0, dim: 0 });

  const base = normalizeAjustes({ camera: { width: 300 }, desenho: { blur: 40, dim: 25 }, som: { corte: 'leve' } }, 'darwin');
  const next = mergeAjustes(base, { desenho: { blur: 70, dim: 25 } }, 'darwin');
  assert.deepEqual(next.desenho, { blur: 70, dim: 25 });
  assert.deepEqual(next.camera, base.camera);
  assert.deepEqual(next.som, base.som);
  assert.deepEqual(mergeAjustes(base, { som: { corte: 'medio' } }, 'darwin').desenho, base.desenho);
});

test('mexer no som do microfone não toca na câmera, e mexer na câmera não toca no som', () => {
  const base = normalizeAjustes({ camera: { width: 300 }, som: { atraso: 80, corte: 'leve' } }, 'darwin');
  const comSom = mergeAjustes(base, { som: { corte: 'medio' } }, 'darwin');
  assert.deepEqual(comSom.som, { atraso: 80, corte: 'medio' });
  assert.deepEqual(comSom.camera, base.camera);
  assert.deepEqual(mergeAjustes(base, { camera: { width: 320 } }, 'darwin').som, base.som);
});

test('os ajustes guardam as cenas e a tela da prancheta: sem lista, as iniciais; a lista vazia e a escolhida ficam', () => {
  const novo = normalizeAjustes(null, 'darwin');
  assert.deepEqual(novo.cenas.map((cena) => cena.id), ['tela-e-camera', 'camera-em-tela-cheia', 'so-a-tela']);
  assert.equal(novo.mesa, '');

  // As cenas de quem apresenta, como vieram do Clacut: os atalhos do teclado numerico e a cena que so desenha.
  const cenas = [
    { id: 'tela-e-camera', name: 'Tela e câmera', camera: 'floating', transition: 'resize', shortcut: 'Alt+Shift+num1' },
    { id: 'cena-3', name: 'riscar', camera: 'keep', transition: 'resize', shortcut: 'Alt+Shift+num3', draw: true, blur: 500 }
  ];
  const guardado = mergeAjustes(novo, { cenas, mesa: '3' }, 'darwin');
  assert.deepEqual(guardado.cenas.map((cena) => [cena.id, cena.shortcut, cena.camera, cena.draw]), [['tela-e-camera', 'Alt+Shift+num1', 'floating', false], ['cena-3', 'Alt+Shift+num3', 'keep', true]]);
  assert.equal(guardado.cenas[1].blur, 100, 'o que vem de fora passa pelas regras das cenas');
  assert.equal(guardado.mesa, '3');

  // Mexer em outra coisa nao toca nas cenas; apagar todas e respeitado.
  assert.equal(mergeAjustes(guardado, { som: { atraso: 50 } }, 'darwin').cenas.length, 2);
  assert.deepEqual(mergeAjustes(guardado, { cenas: [] }, 'darwin').cenas, []);
  assert.equal(mergeAjustes(guardado, { mesa: '' }, 'darwin').mesa, '');
});
