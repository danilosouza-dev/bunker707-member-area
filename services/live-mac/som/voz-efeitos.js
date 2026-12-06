// O atraso e o corte do microfone, amostra a amostra.
// - O atraso: com a camera flutuante aberta, a imagem da camera viaja dentro da tela compartilhada e chega depois da voz
//   (medido em 04/12/2026: cerca de 120 ms, quase tudo da propria camera e da placa de captura). A limpeza do microfone
//   (nativo/captura.swift) ja atrasa o som 112 ms, quase o mesmo; este atraso e o ajuste fino por cima, para a boca
//   acompanhar a voz.
// - O corte: a limpeza do microfone deixa passar restos de som fraco colado no microfone (mastigar, pegar no braco
//   dele). Abaixo do nivel escolhido, o som e zerado; quando a fala comeca ele abre 60 ms antes, para nao comer o
//   comeco da palavra.
// A funcao criarEfeitos roda dentro do AudioWorklet da sala: o aplicativo manda o texto dela para a pagina (main.js,
// "fonte:efeitos"), e por isso ela nao usa nada de fora dela mesma. Os testes chamam a mesma funcao.
'use strict';

/** O nivel de cada corte, em amplitude de pico (0 a 1). */
const CORTES = { desligado: 0, leve: 0.02, medio: 0.04, forte: 0.08 };
const ATRASO_MAX_MS = 300;
// De fabrica, sem atraso: a limpeza do microfone (nativo/captura.swift) ja atrasa o som 112 ms, perto do atraso da camera.
const ATRASO_PADRAO_MS = 0;
// De fabrica, o corte forte: foi o que zerou o resto do mastigar e do braco do microfone depois da limpeza (04/12/2026).
const CORTE_PADRAO = "forte";
// Quanto o corte olha a frente do que esta saindo. Eram 10 ms: falando baixo, o comeco das palavras (o "s", o "f", o
// "p" antes da vogal) fica abaixo do nivel por mais tempo que isso, e o produtor ouviu o comeco de frases e de palavras
// sumir (06/12/2026). 60 ms guardam esse comeco; a voz sai 50 ms mais tarde que antes, ainda dentro do que nao se nota
// contra a imagem (com a camera flutuante, a imagem chega uns 120 ms depois e a voz, 112 + 60).
const ANTECIPA_MS = 60;

function criarEfeitos(sampleRate) {
  const SIZE = 32768; // 0,68 s a 48 kHz: cabe o maior atraso com folga
  const MASK = SIZE - 1;
  const ring = new Float32Array(SIZE);
  const ANTECIPA = Math.round(sampleRate * 0.06); // o corte olha 60 ms a frente do que esta saindo (ANTECIPA_MS)
  const SEGURA = Math.round(sampleRate * 0.25); // aberto por 250 ms depois do ultimo som acima do nivel
  const SOBE = 1 / (sampleRate * 0.005);
  const DESCE = 1 / (sampleRate * 0.08);
  // O atraso muda aos poucos (2,5% mais devagar ou mais rapido), sem estalo nem pedaco de fala repetido.
  const PASSO = 0.025;
  let written = 0;
  let delay = 0;
  let open = SEGURA;
  let gain = 1;

  return {
    /** Uma amostra entra, a amostra atrasada (e cortada, se for o caso) sai. */
    process(x, atrasoSeg, corte) {
      ring[written & MASK] = x;
      const target = Math.min(SIZE - 4, Math.max(0, atrasoSeg) * sampleRate + (corte > 0 ? ANTECIPA : 0));
      if (delay !== target) {
        delay += Math.max(-PASSO, Math.min(PASSO, target - delay));
      }
      const pos = written - delay;
      const base = Math.floor(pos);
      const frac = pos - base;
      let y = ring[base & MASK] * (1 - frac);
      if (frac > 0) {
        y += ring[(base + 1) & MASK] * frac;
      }
      if (corte > 0) {
        const ahead = Math.abs(ring[(base + Math.min(ANTECIPA, Math.floor(delay))) & MASK]);
        // Abre no nivel escolhido e so fecha abaixo da metade dele: a voz que oscila em volta do nivel nao pica.
        if (ahead >= corte || (open > 0 && ahead >= corte / 2)) {
          open = SEGURA;
        } else if (open > 0) {
          open -= 1;
        }
        gain = open > 0 ? Math.min(1, gain + SOBE) : Math.max(0, gain - DESCE);
        y *= gain;
      } else {
        // Corte desligado: fica aberto, para que ligar o corte no meio de uma fala nao a interrompa.
        open = SEGURA;
        gain = 1;
      }
      written += 1;
      return y;
    },
    /** O atraso que esta valendo agora, em segundos (ele anda aos poucos ate o pedido). */
    atraso: () => delay / sampleRate
  };
}

module.exports = { ANTECIPA_MS, ATRASO_MAX_MS, ATRASO_PADRAO_MS, CORTE_PADRAO, CORTES, criarEfeitos };
