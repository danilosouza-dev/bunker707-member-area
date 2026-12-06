// Os ajustes da apresentacao, guardados num arquivo na pasta de dados do aplicativo (no Mac, ~/Library/Application
// Support/Live Bunker707/apresentacao.json): o formato da camera flutuante, os atalhos, onde ela ficou, o nome da camera da
// ultima live, se a opcao "Mostrar a minha camera por cima da tela" estava marcada da ultima vez, o som do microfone (o
// atraso com a camera flutuante aberta e o corte do som fraco), o desfoque e o escurecimento da tela por baixo do desenho,
// como ficaram na prancheta, e as cenas (os arranjos da camera com atalho proprio, como no Clacut). O que vem do arquivo, da tela de ajustes ou da prancheta passa sempre por normalizeAjustes:
// nada e usado cru.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { normalizeWebcamConfig } = require('./camera-config');
const { normalizeCameraShortcuts } = require('./camera-shortcuts');
const { getSceneLook, normalizeScenes } = require('./recording-scenes');
const { ATRASO_MAX_MS, ATRASO_PADRAO_MS, CORTE_PADRAO, CORTES } = require('../som/voz-efeitos');

function normalizePosition(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x: Math.round(x), y: Math.round(y) } : null;
}

/** O som do microfone: o atraso em milissegundos (so vale com a camera flutuante aberta) e o corte do som fraco. */
function normalizeSom(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const atraso = Number(source.atraso);
  return {
    atraso: Number.isFinite(atraso) ? Math.min(ATRASO_MAX_MS, Math.max(0, Math.round(atraso))) : ATRASO_PADRAO_MS,
    corte: Object.hasOwn(CORTES, source.corte) ? source.corte : CORTE_PADRAO
  };
}

// Os formatos da tela de ajustes, como no Clacut (renderer/screens/recorder.js, commit 3283423): cada um trava a altura
// pela largura; o livre ("custom") solta as duas.
const FORMATOS = { circle: 1, square: 1, 'rect-16-9': 16 / 9, 'rect-4-3': 4 / 3, 'rect-3-4': 3 / 4, custom: null };

/** A altura que o formato pede para essa largura; null no formato livre. */
function alturaDoFormato(formato, width) {
  const ratio = FORMATOS[formato];
  return ratio ? Math.min(600, Math.max(120, Math.round(width / ratio))) : null;
}

/** O formato guardado, se ele ainda descreve a camera; senao o que a camera tem (circulo ou livre). */
function normalizeFormato(raw, camera) {
  const fits = (formato) => {
    const height = alturaDoFormato(formato, camera.width);
    return height !== null && Math.abs(height - camera.height) <= 1 && (formato !== 'circle' || camera.borderRadius === '50%');
  };
  if (raw === 'custom' || (Object.hasOwn(FORMATOS, raw) && fits(raw))) return raw;
  return fits('circle') ? 'circle' : 'custom';
}

/**
 * O pedaco que a tela de ajustes mandou, com a altura travada pela largura quando o formato pede (e o circulo sempre
 * redondo). So o formato e a camera saem daqui; o resto do pedaco e de quem chama.
 */
function comFormato(current, patch) {
  const change = patch && typeof patch === 'object' ? patch : {};
  const formato = Object.hasOwn(FORMATOS, change.formato) ? change.formato : current.formato;
  const camera = { ...(change.camera && typeof change.camera === 'object' ? change.camera : {}) };
  const height = alturaDoFormato(formato, normalizeWebcamConfig({ ...current.camera, ...camera }).width);
  if (height !== null) camera.height = height;
  if (formato === 'circle') camera.borderRadius = '50%';
  return { camera, formato };
}

/** Os ajustes validos. A camera em si (qual camera) nao e guardada: e sempre a escolhida na sala. */
function normalizeAjustes(raw, platform = process.platform) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const { deviceId: _deviceId, label: _label, ...camera } = normalizeWebcamConfig(source.camera);
  return {
    // A opcao do seletor de tela, como ficou da ultima vez. Na primeira vez, desmarcada: nada muda sem a pessoa pedir.
    mostrarCamera: source.mostrarCamera === true,
    camera,
    // O formato escolhido na tela de ajustes. Puxada a borda da camera para outra proporcao, ele vira o livre sozinho.
    formato: normalizeFormato(source.formato, camera),
    atalhos: normalizeCameraShortcuts(source.atalhos, platform),
    posicao: normalizePosition(source.posicao),
    som: normalizeSom(source.som),
    // O desfoque (0 a 100) e o escurecimento (0 a 90%) da tela por baixo do desenho, escolhidos na prancheta.
    desenho: getSceneLook(source.desenho && typeof source.desenho === 'object' ? source.desenho : null),
    // As cenas: sem lista guardada, as tres iniciais do Clacut; a lista vazia e respeitada (a pessoa apagou todas).
    cenas: normalizeScenes(source.cenas, { platform }),
    // A tela da prancheta do desenho escolhida nos ajustes ('' = o aplicativo escolhe sozinho).
    mesa: typeof source.mesa === 'string' ? source.mesa.slice(0, 40) : '',
    // O nome da camera da ultima live, para a previa fora da live abrir a mesma.
    ultimaCamera: typeof source.ultimaCamera === 'string' ? source.ultimaCamera.slice(0, 200) : ''
  };
}

/** Junta um pedaco novo aos ajustes atuais (a tela de ajustes manda so o que mudou). */
function mergeAjustes(current, patch, platform = process.platform) {
  const change = patch && typeof patch === 'object' ? patch : {};
  return normalizeAjustes(
    {
      ...current,
      ...change,
      camera: { ...current.camera, ...(change.camera && typeof change.camera === 'object' ? change.camera : {}) },
      atalhos: { ...current.atalhos, ...(change.atalhos && typeof change.atalhos === 'object' ? change.atalhos : {}) },
      som: { ...current.som, ...(change.som && typeof change.som === 'object' ? change.som : {}) },
      desenho: { ...current.desenho, ...(change.desenho && typeof change.desenho === 'object' ? change.desenho : {}) }
    },
    platform
  );
}

/** O arquivo de ajustes: le uma vez, guarda a cada mudanca. Arquivo ausente ou estragado vale como ajustes de fabrica. */
function createAjustesStore(file, platform = process.platform) {
  let current;
  try {
    current = normalizeAjustes(JSON.parse(fs.readFileSync(file, 'utf8')), platform);
  } catch {
    current = normalizeAjustes(null, platform);
  }
  return {
    get: () => current,
    set(patch) {
      current = mergeAjustes(current, patch, platform);
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(current, null, 2));
        fs.renameSync(`${file}.tmp`, file);
      } catch (err) {
        console.warn('[ajustes] Nao foi possivel guardar os ajustes:', err.message);
      }
      return current;
    }
  };
}

module.exports = { FORMATOS, alturaDoFormato, comFormato, createAjustesStore, mergeAjustes, normalizeAjustes };
