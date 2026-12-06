'use strict';

// As teclas que a janela da camera flutuante escuta (camera/janela.html). O trecho e tirado da pagina e rodado aqui com
// uma janela de mentira: o que importa e o que cada tecla pede ao aplicativo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const page = fs.readFileSync(path.join(__dirname, '..', 'camera', 'janela.html'), 'utf8');

function teclado() {
  const inicio = page.indexOf("window.addEventListener('keydown', (e) => {");
  const fim = page.indexOf('// Inicializar', inicio);
  assert.ok(inicio > 0 && fim > inicio, 'o trecho das teclas existe na pagina');
  const pedidos = [];
  const janela = {
    addEventListener: (nome, feito) => { janela.tecla = feito; },
    electronAPI: {
      moveWebcamBubble: (x, y) => pedidos.push(['mover', x, y]),
      resetWebcamBubbleSize: () => pedidos.push(['normal']),
      snapWebcamBubble: (edge) => pedidos.push(['encostar', edge])
    }
  };
  // eslint-disable-next-line no-new-func
  new Function('window', 'toggleSize', 'toggleFlip', 'applyVideoTransform', `let zoomLevel = 1; ${page.slice(inicio, fim)}`)(
    janela,
    () => pedidos.push(['tamanho']),
    () => pedidos.push(['espelhar']),
    () => pedidos.push(['zoom'])
  );
  const apertar = (key, mods = {}) => {
    janela.tecla({ altKey: false, ctrlKey: false, key, metaKey: false, preventDefault() {}, repeat: false, shiftKey: false, ...mods });
    return pedidos.splice(0);
  };
  return apertar;
}

test('o número sozinho encosta a câmera no canto, e as setas movem e encostam como antes', () => {
  const apertar = teclado();
  assert.deepEqual(apertar('1'), [['encostar', 'bottom-left']]);
  assert.deepEqual(apertar('4'), [['encostar', 'top-right']]);
  assert.deepEqual(apertar('ArrowLeft'), [['mover', -10, 0]]);
  assert.deepEqual(apertar('ArrowLeft', { altKey: true }), [['mover', -50, 0]]);
  assert.deepEqual(apertar('ArrowUp', { ctrlKey: true, shiftKey: true }), [['encostar', 'up']]);
  assert.deepEqual(apertar(' '), [['tamanho']]);
});

test('o atalho de uma cena (⇧⌥ número) não mexe na câmera: com ⌥, ⌃ ou ⌘ só as setas valem nesta janela', () => {
  const apertar = teclado();
  for (const key of ['1', '2', '3', '4']) {
    assert.deepEqual(apertar(key, { altKey: true, shiftKey: true }), [], `⇧⌥${key}`);
    assert.deepEqual(apertar(key, { ctrlKey: true }), [], `⌃${key}`);
    assert.deepEqual(apertar(key, { metaKey: true }), [], `⌘${key}`);
  }
  // O atalho de trocar o tamanho (⌘⇧ Espaço) e o do desenho (⌃⇧D) tambem nao viram tecla desta janela.
  assert.deepEqual(apertar(' ', { metaKey: true, shiftKey: true }), []);
  assert.deepEqual(apertar('/', { altKey: true }), []);
});
