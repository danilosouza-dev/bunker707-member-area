// Trazido do Clacut (shared/webcam-resolutions.js, commit 3283423), sem mudancas no codigo: a camera flutuante do Live Bunker707 usa as
// mesmas contas. Ao mudar aqui, anote a diferenca; o Clacut continua sendo a origem.
// shared/webcam-resolutions.js — Perfis de captura aceitos pela webcam flutuante.

'use strict';

(function registerWebcamResolutions(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.WebcamResolutions = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const DEFAULT_WEBCAM_RESOLUTION = 'medium';
  const WEBCAM_RESOLUTION_PROFILES = Object.freeze({
    low: Object.freeze({ width: 320, height: 240, label: 'Baixa (240p)' }),
    medium: Object.freeze({ width: 640, height: 480, label: 'Média (480p)' }),
    high: Object.freeze({ width: 1280, height: 720, label: 'Alta (720p)' }),
    fullhd: Object.freeze({ width: 1920, height: 1080, label: 'Full HD (1080p)' }),
    '2k': Object.freeze({ width: 2560, height: 1440, label: '2K (1440p)' }),
    '4k': Object.freeze({ width: 3840, height: 2160, label: '4K (2160p)' })
  });
  const SUPPORTED_WEBCAM_RESOLUTIONS = Object.freeze(Object.keys(WEBCAM_RESOLUTION_PROFILES));

  function normalizeWebcamResolution(value, fallback = DEFAULT_WEBCAM_RESOLUTION) {
    if (Object.prototype.hasOwnProperty.call(WEBCAM_RESOLUTION_PROFILES, value)) {
      return value;
    }
    return Object.prototype.hasOwnProperty.call(WEBCAM_RESOLUTION_PROFILES, fallback)
      ? fallback
      : DEFAULT_WEBCAM_RESOLUTION;
  }

  function getWebcamResolutionProfile(value) {
    return WEBCAM_RESOLUTION_PROFILES[normalizeWebcamResolution(value)];
  }

  function getWebcamVideoConstraints(value, exact = false) {
    const profile = getWebcamResolutionProfile(value);
    const constraintType = exact ? 'exact' : 'ideal';
    return {
      width: { [constraintType]: profile.width },
      height: { [constraintType]: profile.height }
    };
  }

  return Object.freeze({
    DEFAULT_WEBCAM_RESOLUTION,
    SUPPORTED_WEBCAM_RESOLUTIONS,
    WEBCAM_RESOLUTION_PROFILES,
    getWebcamResolutionProfile,
    getWebcamVideoConstraints,
    normalizeWebcamResolution
  });
});
