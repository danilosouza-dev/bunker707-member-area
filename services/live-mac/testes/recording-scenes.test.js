// Trazido do Clacut (tests/recording-scenes.test.js, commit 3283423). Ficaram os testes das contas; os que conferiam as telas do
// Clacut sairam (as do Live Bunker707 tem os testes delas em tests/live-mac-camera.test.mjs).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_BLUR,
  MAX_DIM,
  MAX_SCENES,
  MAX_NAME_LENGTH,
  acceleratorFromKeyEvent,
  boundsFromFrame,
  explainKeyEvent,
  findSceneIdForCameraState,
  formatAccelerator,
  formatHeldModifiers,
  frameFromBounds,
  getBlurRadius,
  getDefaultScenes,
  getSceneCameraTarget,
  getSceneLook,
  isAcceleratorAvailable,
  isOverlayScene,
  isReservedAccelerator,
  normalizeAccelerator,
  normalizeFrame,
  normalizeScenes,
  resolveSceneTransition,
  sameCameraState,
  sameFrame,
  sameLook
} = require('../camera/recording-scenes');

const floating = { hidden: false, sizeMode: 'small', largeMode: null, frame: null };
const fullscreen = { hidden: false, sizeMode: 'large', largeMode: 'fullscreen', frame: null };
const largeCustom = { hidden: false, sizeMode: 'large', largeMode: 'custom', frame: null };
const hidden = { hidden: true, sizeMode: null, largeMode: null, frame: null };
const placedFrame = { cx: 0.2, cy: 0.5, w: 0.25 };
const placed = { hidden: false, sizeMode: 'large', largeMode: 'frame', frame: placedFrame };
const fullHd = { x: 0, y: 0, width: 1920, height: 1080 };

test('padroniza atalhos escritos de formas diferentes', () => {
  assert.equal(normalizeAccelerator('ctrl+alt+1'), 'Control+Alt+1');
  assert.equal(normalizeAccelerator('Shift+Cmd+k'), 'Command+Shift+K');
  assert.equal(normalizeAccelerator(' Alt + Control + space '), 'Control+Alt+Space');
  assert.equal(normalizeAccelerator('Option+F5'), 'Alt+F5');
  assert.equal(normalizeAccelerator('F13'), 'F13');
  assert.equal(normalizeAccelerator('Shift+F24'), 'Shift+F24');
});

test('recusa atalhos que roubariam teclas de digitação ou não existem', () => {
  // Sem ⌘, Control ou Alt, a tecla deixaria de funcionar nos outros programas.
  assert.equal(normalizeAccelerator('A'), '');
  assert.equal(normalizeAccelerator('Shift+A'), '');
  assert.equal(normalizeAccelerator('F5'), '');
  assert.equal(normalizeAccelerator('Space'), '');
  // Teclas e modificadores desconhecidos.
  assert.equal(normalizeAccelerator('Control+Alt+F25'), '');
  assert.equal(normalizeAccelerator('Control+Alt+Enter'), '');
  assert.equal(normalizeAccelerator('Hyper+1'), '');
  assert.equal(normalizeAccelerator('Control+Alt'), '');
  assert.equal(normalizeAccelerator(''), '');
  assert.equal(normalizeAccelerator(null), '');
  assert.equal(normalizeAccelerator(42), '');
});

test('lê o atalho pela tecla física, não pelo caractere digitado', () => {
  // No macOS, ⌥1 digita "¡": o atalho tem de sair como Alt+1 mesmo assim.
  assert.equal(
    acceleratorFromKeyEvent({ code: 'Digit1', key: '¡', ctrlKey: true, altKey: true }, 'darwin'),
    'Control+Alt+1'
  );
  assert.equal(acceleratorFromKeyEvent({ code: 'KeyK', metaKey: true, shiftKey: true }, 'darwin'), 'Command+Shift+K');
  assert.equal(acceleratorFromKeyEvent({ code: 'KeyK', metaKey: true }, 'win32'), 'Super+K');
  assert.equal(acceleratorFromKeyEvent({ code: 'F13' }, 'darwin'), 'F13');
  assert.equal(acceleratorFromKeyEvent({ code: 'ArrowLeft', ctrlKey: true, altKey: true }, 'darwin'), 'Control+Alt+Left');
  assert.equal(acceleratorFromKeyEvent({ code: 'Space', altKey: true }, 'darwin'), 'Alt+Space');
});

test('enquanto só há modificadores ou a combinação é fraca, não há atalho', () => {
  assert.equal(acceleratorFromKeyEvent({ code: 'ControlLeft', ctrlKey: true }, 'darwin'), '');
  assert.equal(acceleratorFromKeyEvent({ code: 'KeyA' }, 'darwin'), '');
  assert.equal(acceleratorFromKeyEvent({ code: 'KeyA', shiftKey: true }, 'darwin'), '');
  assert.equal(acceleratorFromKeyEvent({ code: 'F5' }, 'darwin'), '');
  assert.equal(acceleratorFromKeyEvent({ code: 'Enter', ctrlKey: true }, 'darwin'), '');
  assert.equal(acceleratorFromKeyEvent(null, 'darwin'), '');
});

test('mostra o atalho do jeito de cada sistema', () => {
  assert.equal(formatAccelerator('Control+Alt+1', 'darwin'), '⌃⌥ 1');
  assert.equal(formatAccelerator('Command+Shift+Space', 'darwin'), '⌘⇧ Espaço');
  assert.equal(formatAccelerator('F13', 'darwin'), 'F13');
  assert.equal(formatAccelerator('Control+Alt+1', 'win32'), 'Ctrl+Alt+1');
  assert.equal(formatAccelerator('nada', 'darwin'), '');
});

test('os atalhos do próprio gravador ficam reservados', () => {
  assert.equal(isReservedAccelerator('Command+Shift+1', 'darwin'), true);
  assert.equal(isReservedAccelerator('Command+Shift+2', 'darwin'), true);
  assert.equal(isReservedAccelerator('Command+Shift+Space', 'darwin'), true);
  assert.equal(isReservedAccelerator('Control+Shift+2', 'win32'), true);
  assert.equal(isReservedAccelerator('Control+Alt+1', 'darwin'), false);
});

test('no macOS, teclas de função acima de F20 não viram atalho', () => {
  // O sistema recusa F22 a F24 e aceita F21 sem nunca dispará-la.
  assert.equal(isAcceleratorAvailable('F20', 'darwin'), true);
  assert.equal(isAcceleratorAvailable('F21', 'darwin'), false);
  assert.equal(isAcceleratorAvailable('Control+Alt+F24', 'darwin'), false);
  assert.equal(isAcceleratorAvailable('Control+Alt+F2', 'darwin'), true);
  assert.equal(isAcceleratorAvailable('Control+Alt+1', 'darwin'), true);
  assert.equal(isAcceleratorAvailable('F24', 'win32'), true);
  assert.equal(isAcceleratorAvailable('', 'win32'), false);

  assert.equal(acceleratorFromKeyEvent({ code: 'F20' }, 'darwin'), 'F20');
  assert.equal(acceleratorFromKeyEvent({ code: 'F21' }, 'darwin'), '');
  assert.equal(acceleratorFromKeyEvent({ code: 'F21' }, 'win32'), 'F21');

  const scenes = [{ shortcut: 'F22' }, { shortcut: 'F19' }];
  assert.deepEqual(normalizeScenes(scenes, { platform: 'darwin' }).map((scene) => scene.shortcut), ['', 'F19']);
  assert.deepEqual(normalizeScenes(scenes, { platform: 'win32' }).map((scene) => scene.shortcut), ['F22', 'F19']);
});

test('sem cenas salvas, começa com as cenas iniciais', () => {
  for (const missing of [undefined, null, 'cenas', 7, {}]) {
    assert.deepEqual(normalizeScenes(missing, { platform: 'darwin' }), getDefaultScenes());
  }

  const defaults = getDefaultScenes();
  assert.deepEqual(defaults.map((scene) => scene.camera), ['floating', 'fullscreen', 'hidden']);
  // As cenas iniciais já são válidas: normalizar não muda nada.
  assert.deepEqual(normalizeScenes(defaults, { platform: 'darwin' }), defaults);
  assert.deepEqual(normalizeScenes(defaults, { platform: 'win32' }), defaults);
});

test('uma lista vazia é respeitada', () => {
  assert.deepEqual(normalizeScenes([], { platform: 'darwin' }), []);
});

test('corrige cenas com dados inválidos', () => {
  const scenes = normalizeScenes([
    { id: 'Minha Cena!', name: '  Aula   ao vivo  ', camera: 'fullscreen', transition: 'fade', shortcut: 'ctrl+alt+9' },
    { name: '', camera: 'voando', transition: 'girar', shortcut: 'A' },
    null,
    'cena',
    { id: 'x'.repeat(80), name: 'n'.repeat(80) }
  ], { platform: 'darwin' });

  assert.equal(scenes.length, 3);
  assert.deepEqual(scenes[0], {
    id: 'minha-cena',
    name: 'Aula ao vivo',
    camera: 'fullscreen',
    transition: 'fade',
    shortcut: 'Control+Alt+9',
    frame: null,
    blur: 0,
    dim: 0,
    draw: false
  });
  assert.deepEqual(scenes[1], {
    id: 'cena-2', name: 'Cena 2', camera: 'floating', transition: 'resize', shortcut: '', frame: null, blur: 0, dim: 0, draw: false
  });
  // O desenho só liga com um "sim" explícito.
  assert.deepEqual(normalizeScenes([{ draw: true }, { draw: 'true' }, { draw: 1 }], {}).map((scene) => scene.draw), [true, false, false]);
  assert.equal(scenes[2].id.length, 40);
  assert.equal(scenes[2].name.length, MAX_NAME_LENGTH);
});

test('cada cena tem identificador próprio e cada atalho leva a uma cena só', () => {
  const scenes = normalizeScenes([
    { id: 'a', shortcut: 'Control+Alt+1' },
    { id: 'a', shortcut: 'Control+Alt+1' },
    { id: 'cena-3', shortcut: 'Control+Alt+2' },
    { shortcut: 'Command+Shift+2' }
  ], { platform: 'darwin' });

  assert.equal(new Set(scenes.map((scene) => scene.id)).size, scenes.length);
  assert.deepEqual(scenes.map((scene) => scene.shortcut), ['Control+Alt+1', '', 'Control+Alt+2', '']);
});

test('limita a quantidade de cenas', () => {
  const many = Array.from({ length: MAX_SCENES + 5 }, (_, index) => ({ name: `Cena ${index}` }));
  assert.equal(normalizeScenes(many, { platform: 'darwin' }).length, MAX_SCENES);
});

test('guarda desfoque, escurecimento e posição dentro dos limites', () => {
  const [scene, broken] = normalizeScenes([
    { camera: 'placed', blur: 250, dim: '37.6', frame: { cx: 1.4, cy: -0.2, w: 0.3 } },
    { blur: 'muito', dim: -5, frame: { cx: 0.5, cy: 'meio', w: 0.3 } }
  ], { platform: 'darwin' });

  assert.equal(scene.camera, 'placed');
  assert.equal(scene.blur, MAX_BLUR);
  assert.equal(scene.dim, 38);
  assert.deepEqual(scene.frame, { cx: 1, cy: 0, w: 0.3 });

  assert.equal(broken.blur, 0);
  assert.equal(broken.dim, 0);
  assert.equal(broken.frame, null);
  assert.equal(normalizeScenes([{ dim: 400 }], {})[0].dim, MAX_DIM);

  // A posição continua guardada com outro arranjo escolhido.
  const kept = normalizeScenes([{ camera: 'fullscreen', frame: placedFrame }], {})[0];
  assert.deepEqual(kept.frame, placedFrame);
});

test('a posição guardada vale em pixels na tela e volta igual', () => {
  const circle = { x: 1680, y: 840, width: 200, height: 200 };
  const frame = frameFromBounds(circle, fullHd);
  assert.deepEqual(boundsFromFrame(frame, fullHd, 1), circle);

  // Em uma tela deslocada (segundo monitor) e de outro tamanho, mesma posição relativa.
  const second = { x: 1920, y: 0, width: 2560, height: 1440 };
  const onSecond = boundsFromFrame(frameFromBounds({ x: 2000, y: 100, width: 640, height: 360 }, second), second, 16 / 9);
  assert.deepEqual(onSecond, { x: 2000, y: 100, width: 640, height: 360 });
  const scaled = boundsFromFrame(frame, second, 1);
  assert.equal(scaled.width, 267);
  assert.equal(scaled.height, 267);

  // A proporção vem das configurações, e a câmera nunca sai da tela.
  assert.deepEqual(boundsFromFrame({ cx: 0.5, cy: 0.5, w: 0.5 }, fullHd, 2), { x: 480, y: 300, width: 960, height: 480 });
  const corner = boundsFromFrame({ cx: 1, cy: 1, w: 0.2 }, fullHd, 1);
  assert.equal(corner.x + corner.width, 1920);
  assert.equal(corner.y + corner.height, 1080);
  const tall = boundsFromFrame({ cx: 0.5, cy: 0.5, w: 1 }, fullHd, 1);
  assert.deepEqual(tall, { x: 420, y: 0, width: 1080, height: 1080 });

  assert.equal(frameFromBounds(circle, null), null);
  assert.equal(boundsFromFrame(null, fullHd, 1), null);
  assert.equal(normalizeFrame('aqui'), null);
});

test('compara posições com folga de arredondamento', () => {
  const circle = { x: 37, y: 411, width: 333, height: 333 };
  const frame = frameFromBounds(circle, fullHd);
  const roundTrip = frameFromBounds(boundsFromFrame(frame, fullHd, 1), fullHd);
  assert.equal(sameFrame(frame, roundTrip), true);
  assert.equal(sameFrame(frame, frameFromBounds({ ...circle, x: 60 }, fullHd)), false);
  assert.equal(sameFrame(frame, null), false);
});

test('a aparência da imagem vem da cena', () => {
  assert.deepEqual(getSceneLook({ blur: 40, dim: 55 }), { blur: 40, dim: 55 });
  assert.deepEqual(getSceneLook({}), { blur: 0, dim: 0 });
  assert.deepEqual(getSceneLook(null), { blur: 0, dim: 0 });
  assert.equal(sameLook({ blur: 1, dim: 2 }, { blur: 1, dim: 2 }), true);
  assert.equal(sameLook({ blur: 1, dim: 2 }, { blur: 1, dim: 3 }), false);

  // O desfoque acompanha o tamanho da câmera.
  assert.equal(getBlurRadius(0, 1080), 0);
  assert.equal(getBlurRadius(MAX_BLUR, 1000), 40);
  assert.equal(getBlurRadius(50, 200), 4);
  assert.equal(getBlurRadius(500, 1000), 40);
});

test('cada tipo de cena leva a câmera a um estado', () => {
  assert.deepEqual(getSceneCameraTarget({ camera: 'placed', frame: placedFrame }), placed);
  // Sem posição guardada ainda, a cena se comporta como a flutuante.
  assert.deepEqual(getSceneCameraTarget({ camera: 'placed', frame: null }), floating);
  // A posição só vale no arranjo "posição própria".
  assert.deepEqual(getSceneCameraTarget({ camera: 'floating', frame: placedFrame }), floating);
  assert.deepEqual(getSceneCameraTarget({ camera: 'floating' }), floating);
  assert.deepEqual(getSceneCameraTarget({ camera: 'fullscreen' }), fullscreen);
  assert.deepEqual(getSceneCameraTarget({ camera: 'large' }), largeCustom);
  assert.deepEqual(getSceneCameraTarget({ camera: 'hidden' }), hidden);
  assert.deepEqual(getSceneCameraTarget(null), floating);
});

test('compara estados da câmera', () => {
  assert.equal(sameCameraState(floating, { ...floating }), true);
  assert.equal(sameCameraState(fullscreen, largeCustom), false);
  assert.equal(sameCameraState(floating, fullscreen), false);
  // Escondida é escondida, qualquer que fosse o tamanho antes.
  assert.equal(sameCameraState({ hidden: true, sizeMode: 'large', largeMode: 'fullscreen' }, hidden), true);
  assert.equal(sameCameraState(hidden, floating), false);
  assert.equal(sameCameraState(null, floating), false);

  // Posição própria: o mesmo estado só se a câmera estiver no mesmo lugar.
  assert.equal(sameCameraState(placed, { ...placed, frame: { ...placedFrame } }), true);
  assert.equal(sameCameraState(placed, { ...placed, frame: { ...placedFrame, cx: 0.8 } }), false);
  assert.equal(sameCameraState(placed, largeCustom), false);
  assert.equal(sameCameraState(placed, floating), false);
});

test('escolhe o efeito da troca de cena', () => {
  // Já está como a cena pede: nada a fazer.
  assert.equal(resolveSceneTransition('fade', fullscreen, fullscreen), 'none');
  assert.equal(resolveSceneTransition('cut', hidden, hidden), 'none');

  assert.equal(resolveSceneTransition('resize', floating, fullscreen), 'resize');
  assert.equal(resolveSceneTransition('resize', fullscreen, largeCustom), 'resize');
  assert.equal(resolveSceneTransition('fade', fullscreen, floating), 'fade');
  assert.equal(resolveSceneTransition('cut', floating, fullscreen), 'cut');

  // Sem câmera de um dos lados não há tamanho para animar.
  assert.equal(resolveSceneTransition('resize', hidden, floating), 'fade');
  assert.equal(resolveSceneTransition('resize', fullscreen, hidden), 'fade');
  assert.equal(resolveSceneTransition('cut', hidden, fullscreen), 'cut');

  // Entre duas posições próprias diferentes há o que animar.
  assert.equal(resolveSceneTransition('resize', placed, { ...placed, frame: { ...placedFrame, w: 0.6 } }), 'resize');
  assert.equal(resolveSceneTransition('resize', floating, placed), 'resize');
  assert.equal(resolveSceneTransition('fade', placed, placed), 'none');

  // Efeito desconhecido cai no padrão.
  assert.equal(resolveSceneTransition('girar', floating, fullscreen), 'resize');
});

test('descobre qual cena corresponde ao estado atual da câmera', () => {
  const scenes = getDefaultScenes();
  assert.equal(findSceneIdForCameraState(scenes, floating), 'tela-e-camera');
  assert.equal(findSceneIdForCameraState(scenes, fullscreen), 'camera-em-tela-cheia');
  assert.equal(findSceneIdForCameraState(scenes, hidden), 'so-a-tela');
  assert.equal(findSceneIdForCameraState(scenes, largeCustom), null);

  const withPlaced = [...scenes, { id: 'lado', camera: 'placed', frame: placedFrame }];
  assert.equal(findSceneIdForCameraState(withPlaced, placed), 'lado');
  assert.equal(findSceneIdForCameraState(withPlaced, { ...placed, frame: { cx: 0.7, cy: 0.5, w: 0.25 } }), null);
  assert.equal(findSceneIdForCameraState([], floating), null);
  assert.equal(findSceneIdForCameraState(null, floating), null);
});

test('expõe a mesma API como script do renderer', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');

  const source = fs.readFileSync(path.join(__dirname, '..', 'camera', 'recording-scenes.js'), 'utf8');
  const context = { globalThis: {} };
  vm.runInNewContext(source, context);

  const api = context.globalThis.RecordingScenes;
  assert.equal(typeof api.normalizeScenes, 'function');
  assert.equal(api.normalizeAccelerator('ctrl+alt+1'), 'Control+Alt+1');
  assert.equal(api.getDefaultScenes().length, 3);
});

test('explica por que uma tecla ainda não virou atalho', () => {
  assert.equal(explainKeyEvent({ key: 'Control', code: 'ControlLeft', ctrlKey: true }, 'darwin'), 'modifier');
  assert.equal(explainKeyEvent({ key: '5', code: 'Digit5' }, 'darwin'), 'needs-modifier');
  assert.equal(explainKeyEvent({ key: 'A', code: 'KeyA', shiftKey: true }, 'darwin'), 'needs-modifier');
  assert.equal(explainKeyEvent({ key: 'F5', code: 'F5' }, 'darwin'), 'needs-modifier');
  assert.equal(explainKeyEvent({ key: ',', code: 'Comma', ctrlKey: true }, 'darwin'), 'key');
  assert.equal(explainKeyEvent({ key: 'F21', code: 'F21' }, 'darwin'), 'unavailable');
  assert.equal(explainKeyEvent({ key: '5', code: 'Digit5', ctrlKey: true, altKey: true }, 'darwin'), '');
  assert.equal(explainKeyEvent({ key: 'F13', code: 'F13' }, 'darwin'), '');
});

test('mostra os modificadores seguros enquanto o atalho é gravado', () => {
  assert.equal(formatHeldModifiers({ ctrlKey: true, altKey: true }, 'darwin'), '⌃⌥');
  assert.equal(formatHeldModifiers({ metaKey: true, shiftKey: true }, 'darwin'), '⌘⇧');
  assert.equal(formatHeldModifiers({ ctrlKey: true, altKey: true }, 'win32'), 'Ctrl+Alt');
  assert.equal(formatHeldModifiers({}, 'darwin'), '');
});

test('aceita o teclado numérico como tecla de atalho', () => {
  const accelerator = acceleratorFromKeyEvent({ code: 'Numpad1', key: '1', ctrlKey: true, altKey: true }, 'darwin');
  assert.equal(accelerator, 'Control+Alt+num1');
  assert.equal(normalizeAccelerator('ctrl+alt+NUM1'), 'Control+Alt+num1');
  assert.equal(formatAccelerator(accelerator, 'darwin'), '⌃⌥ Num 1');
  assert.equal(normalizeScenes([{ name: 'A', shortcut: accelerator }], { platform: 'darwin' })[0].shortcut, accelerator);
});

test('a cena que não mexe na câmera não tem estado a alcançar nem é escolhida pela câmera', () => {
  const [scene] = normalizeScenes([{ name: 'Desenhar', camera: 'keep', blur: 40, dim: 20, draw: true }], { platform: 'darwin' });
  assert.equal(scene.camera, 'keep');
  assert.equal(isOverlayScene(scene), true);
  assert.equal(isOverlayScene({ camera: 'fullscreen' }), false);
  assert.equal(isOverlayScene(null), false);
  assert.equal(getSceneCameraTarget(scene), null);
  // Nenhum estado da câmera leva a ela: só o atalho ou o botão.
  for (const state of [floating, { hidden: true, sizeMode: null, largeMode: null, frame: null }, { hidden: false, sizeMode: 'large', largeMode: 'fullscreen', frame: null }]) {
    assert.equal(findSceneIdForCameraState([scene], state), null);
  }
  // O desfoque e o escurecimento continuam guardados nela (valem para a tela).
  assert.deepEqual(getSceneLook(scene), { blur: 40, dim: 20 });
});
