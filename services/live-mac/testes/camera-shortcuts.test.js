// Trazido do Clacut (tests/camera-shortcuts.test.js, commit 3283423). Ficaram os testes das contas; os que conferiam as telas do
// Clacut sairam (as do Live Bunker707 tem os testes delas em tests/live-mac-camera.test.mjs).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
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
} = require('../camera/camera-shortcuts');

const projectRoot = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(projectRoot, ...parts), 'utf8');

test('sem escolha valem os atalhos padrão da câmera', () => {
  assert.deepEqual(normalizeCameraShortcuts(null, 'darwin'), { size: '', move: '' });
  assert.deepEqual(getSizeAccelerators(null, 'darwin'), ['Command+Shift+Space', 'Alt+Shift+Space']);
  assert.deepEqual(getSizeAccelerators({}, 'win32'), ['Control+Shift+Space', 'Alt+Shift+Space']);
  assert.deepEqual(getDefaultSizeAccelerators('darwin'), getSizeAccelerators(undefined, 'darwin'));
  assert.equal(DEFAULT_MOVE_MODIFIERS, 'Control+Shift');
  assert.equal(getMoveModifiers(null, 'darwin'), 'Control+Shift');
  assert.deepEqual(getMoveAccelerators(null, 'darwin'), {
    'Control+Shift+Up': 'up',
    'Control+Shift+Down': 'down',
    'Control+Shift+Left': 'left',
    'Control+Shift+Right': 'right'
  });
});

test('o atalho do tamanho escolhido substitui os padrões e segue as regras das cenas', () => {
  assert.deepEqual(normalizeCameraShortcuts({ size: 'ctrl+alt+k' }, 'darwin'), { size: 'Control+Alt+K', move: '' });
  assert.deepEqual(getSizeAccelerators({ size: 'Alt+Space' }, 'darwin'), ['Alt+Space']);
  // Só Shift (ou nada) com a tecla tiraria a tecla dos outros programas.
  assert.equal(normalizeCameraShortcuts({ size: 'Shift+Space' }, 'darwin').size, '');
  assert.equal(normalizeCameraShortcuts({ size: 'Space' }, 'darwin').size, '');
  // Tecla F alta não precisa de modificador; acima de F20 o macOS não registra.
  assert.equal(normalizeCameraShortcuts({ size: 'F13' }, 'darwin').size, 'F13');
  assert.equal(normalizeCameraShortcuts({ size: 'F21' }, 'darwin').size, '');
  // Pausar e parar a gravação não podem virar atalho da câmera.
  assert.deepEqual(getRecordingAccelerators('darwin'), ['Command+Shift+1', 'Command+Shift+2']);
  assert.equal(normalizeCameraShortcuts({ size: 'Command+Shift+1' }, 'darwin').size, '');
  assert.equal(normalizeCameraShortcuts({ size: 'Control+Shift+2' }, 'win32').size, '');
  // Nem uma das setas de encostar.
  assert.equal(normalizeCameraShortcuts({ size: 'Control+Shift+Up' }, 'darwin').size, '');
  assert.equal(normalizeCameraShortcuts({ size: 'Alt+Left', move: 'Alt' }, 'darwin').size, '');
  assert.equal(normalizeCameraShortcuts({ size: 'Alt+Left' }, 'darwin').size, 'Alt+Left');
  assert.equal(normalizeCameraShortcuts({ size: 12 }, 'darwin').size, '');
});

test('das setas escolhe-se o que se segura junto', () => {
  assert.equal(normalizeMoveModifiers('alt+shift'), 'Alt+Shift');
  assert.equal(normalizeMoveModifiers('ctrl'), 'Control');
  // Só Shift com as setas é a seleção de texto de todo programa.
  assert.equal(normalizeMoveModifiers('Shift'), '');
  assert.equal(normalizeMoveModifiers(''), '');
  assert.equal(normalizeMoveModifiers('Alt+K'), '');
  assert.deepEqual(Object.keys(getMoveAccelerators({ move: 'Command+Alt' }, 'darwin')), [
    'Command+Alt+Up', 'Command+Alt+Down', 'Command+Alt+Left', 'Command+Alt+Right'
  ]);
  assert.deepEqual(getAcceleratorsInUse({ size: 'Alt+Space', move: 'Alt' }, 'darwin'), [
    'Alt+Space', 'Alt+Up', 'Alt+Down', 'Alt+Left', 'Alt+Right'
  ]);
  assert.equal(getAcceleratorsInUse(null, 'darwin').length, 6);
});

test('a gravação das setas só aceita uma seta com ⌘, Control ou Alt', () => {
  const key = (code, extra = {}) => ({ code, key: code, ...extra });
  assert.equal(moveModifiersFromKeyEvent(key('ArrowLeft', { ctrlKey: true, altKey: true }), 'darwin'), 'Control+Alt');
  assert.equal(moveModifiersFromKeyEvent(key('ArrowUp', { metaKey: true, shiftKey: true }), 'darwin'), 'Command+Shift');
  assert.equal(moveModifiersFromKeyEvent(key('ArrowUp', { shiftKey: true }), 'darwin'), '');
  assert.equal(moveModifiersFromKeyEvent(key('ArrowDown'), 'darwin'), '');
  assert.equal(moveModifiersFromKeyEvent(key('KeyA', { ctrlKey: true }), 'darwin'), '');
  assert.equal(moveModifiersFromKeyEvent(null, 'darwin'), '');
});

test('o texto das setas mostra o que se segura', () => {
  assert.equal(formatMoveShortcut('', 'darwin'), '⌃⇧ setas');
  assert.equal(formatMoveShortcut('Alt', 'darwin'), '⌥ setas');
  assert.equal(formatMoveShortcut('Alt', 'win32'), 'Alt+setas');
  assert.equal(formatMoveShortcut('Control+Shift', 'win32'), 'Ctrl+Shift+setas');
});

test('expõe a mesma API como script do renderer', () => {
  const context = {};
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(read('camera', 'recording-scenes.js'), context);
  vm.runInContext(read('camera', 'camera-shortcuts.js'), context);
  assert.equal(typeof context.CameraShortcuts.normalizeCameraShortcuts, 'function');
  assert.equal(context.CameraShortcuts.formatMoveShortcut('', 'darwin'), '⌃⇧ setas');
});
