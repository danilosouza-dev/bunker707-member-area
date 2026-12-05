// Trazido do Clacut (tests/webcam-resolutions.test.js, commit 3283423). Ficaram os testes das contas; os que conferiam as telas do
// Clacut sairam (as do Live Bunker707 tem os testes delas em tests/live-mac-camera.test.mjs).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  SUPPORTED_WEBCAM_RESOLUTIONS,
  getWebcamResolutionProfile,
  getWebcamVideoConstraints,
  normalizeWebcamResolution
} = require('../camera/webcam-resolutions');

test('expõe os perfis 2K e 4K com dimensões corretas', () => {
  assert.ok(SUPPORTED_WEBCAM_RESOLUTIONS.includes('2k'));
  assert.ok(SUPPORTED_WEBCAM_RESOLUTIONS.includes('4k'));
  assert.deepEqual(getWebcamResolutionProfile('2k'), {
    width: 2560,
    height: 1440,
    label: '2K (1440p)'
  });
  assert.deepEqual(getWebcamResolutionProfile('4k'), {
    width: 3840,
    height: 2160,
    label: '4K (2160p)'
  });
});

test('normaliza valores inválidos para a resolução padrão', () => {
  assert.equal(normalizeWebcamResolution('4k'), '4k');
  assert.equal(normalizeWebcamResolution('invalida'), 'medium');
});

test('gera constraints exatas e ideais para negociação com a câmera', () => {
  assert.deepEqual(getWebcamVideoConstraints('4k', true), {
    width: { exact: 3840 },
    height: { exact: 2160 }
  });
  assert.deepEqual(getWebcamVideoConstraints('2k'), {
    width: { ideal: 2560 },
    height: { ideal: 1440 }
  });
});

test('expõe a mesma API como script do renderer', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'camera', 'webcam-resolutions.js'), 'utf8');
  const context = {};
  vm.runInNewContext(source, context);

  assert.equal(context.WebcamResolutions.normalizeWebcamResolution('2k'), '2k');
  assert.equal(context.WebcamResolutions.getWebcamResolutionProfile('4k').width, 3840);
});

