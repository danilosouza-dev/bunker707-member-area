// O atraso e o corte do microfone (som/voz-efeitos.js) e a fila de som da sala (preload.js) com os dois ligados.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ANTECIPA_MS, ATRASO_MAX_MS, ATRASO_PADRAO_MS, CORTE_PADRAO, CORTES, criarEfeitos } = require('../som/voz-efeitos');

const SR = 48000;
const ms = (value) => Math.round((value / 1000) * SR);

/** Passa um som inteiro pelos efeitos e devolve o que saiu. */
function run(fx, input, atrasoSeg, corte) {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) out[i] = fx.process(input[i], atrasoSeg, corte);
  return out;
}

/** Uma fala de mentira: um tom de 200 Hz, com a amplitude pedida. */
function tone(samples, amplitude) {
  return Float32Array.from({ length: samples }, (_, i) => amplitude * Math.sin((2 * Math.PI * 200 * i) / SR));
}

function join(...parts) {
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

const peak = (data, from, to) => data.subarray(from, to).reduce((max, value) => Math.max(max, Math.abs(value)), 0);

test('sem atraso e sem corte, o som sai igual ao que entrou', () => {
  const input = tone(ms(200), 0.5);
  assert.deepEqual(run(criarEfeitos(SR), input, 0, 0), input);
});

test('o atraso pedido chega aos poucos e depois vale por inteiro: o estalo sai 120 ms mais tarde', () => {
  const fx = criarEfeitos(SR);
  // 6 s de silencio para o atraso chegar aos 120 ms (anda 2,5% por amostra), e entao um estalo.
  run(fx, new Float32Array(SR * 6), 0.12, 0);
  assert.ok(Math.abs(fx.atraso() - 0.12) < 1e-6, `atraso ${fx.atraso()}`);
  const input = new Float32Array(ms(300));
  input[100] = 1;
  const out = run(fx, input, 0.12, 0);
  const at = out.indexOf(Math.max(...out));
  assert.equal(at, 100 + ms(120));
  assert.equal(out[at], 1);
});

test('o atraso muda sem pulo: de uma amostra para a outra ele anda no máximo 2,5%', () => {
  const fx = criarEfeitos(SR);
  let before = fx.atraso();
  for (let i = 0; i < SR; i += 1) {
    fx.process(0, 0.12, 0);
    const now = fx.atraso();
    assert.ok(Math.abs(now - before) <= 0.025 / SR + 1e-12);
    before = now;
  }
  // Fechada a câmera flutuante, o atraso volta a zero do mesmo jeito.
  for (let i = 0; i < SR * 6; i += 1) fx.process(0, 0, 0);
  assert.equal(fx.atraso(), 0);
});

test('o corte zera o resto de som fraco entre as falas e deixa a fala inteira, desde a primeira amostra', () => {
  const fx = criarEfeitos(SR);
  const corte = CORTES.medio;
  // 3 s de silencio para a antecipacao chegar inteira (anda aos poucos, como o atraso).
  run(fx, new Float32Array(SR * 3), 0, corte);
  // 1 s de resto fraco (abaixo do corte), 300 ms de fala, 1 s de resto fraco de novo.
  const input = join(tone(SR, 0.01), tone(ms(300), 0.5), tone(SR, 0.01));
  const out = run(fx, input, 0, corte);
  const lookahead = ms(ANTECIPA_MS);
  // Fechado desde o silencio, o resto fraco nao passa.
  assert.equal(peak(out, 0, SR), 0);
  // A fala sai 60 ms depois (o corte olha a frente) e inteira: igual a entrada, amostra a amostra.
  const start = SR + lookahead;
  for (let i = 0; i < ms(300); i += 1) assert.ok(Math.abs(out[start + i] - input[SR + i]) < 1e-6, `amostra ${i}`);
  // Acabada a fala, fica aberto 250 ms, desce em 80 ms e zera de novo.
  assert.ok(peak(out, start + ms(300), start + ms(300) + ms(200)) > 0.005);
  assert.equal(peak(out, start + ms(300) + ms(400), out.length), 0);
});

test('a voz que oscila em volta do nível não pica: só fecha abaixo da metade do corte', () => {
  const fx = criarEfeitos(SR);
  const corte = CORTES.forte;
  const input = join(tone(ms(100), 0.5), tone(SR, corte * 0.7));
  const out = run(fx, input, 0, corte);
  assert.ok(peak(out, ms(600), ms(1000)) > corte * 0.6);
});

test('falando baixo, o começo da palavra abaixo do corte sai inteiro: o corte abre 60 ms antes da parte forte', () => {
  const fx = criarEfeitos(SR);
  const corte = CORTES.forte;
  run(fx, new Float32Array(SR * 3), 0, corte);
  // Um "s" fraco de 50 ms (abaixo do corte forte) e a vogal acima dele: com 10 ms de antecipação, o "s" sumia.
  const input = join(new Float32Array(SR), tone(ms(50), corte * 0.6), tone(ms(200), 0.3), new Float32Array(SR));
  const out = run(fx, input, 0, corte);
  const start = SR + ms(ANTECIPA_MS);
  for (let i = 0; i < ms(250); i += 1) assert.ok(Math.abs(out[start + i] - input[SR + i]) < 1e-6, `amostra ${i}`);
  // Antes disso, so o silencio.
  assert.equal(peak(out, 0, start), 0);
});

test('atraso e corte juntos: a fala sai inteira, 120 ms + 60 ms depois', () => {
  const fx = criarEfeitos(SR);
  run(fx, new Float32Array(SR * 9), 0.12, CORTES.leve);
  const input = join(new Float32Array(ms(500)), tone(ms(200), 0.4), new Float32Array(SR));
  const out = run(fx, input, 0.12, CORTES.leve);
  const start = ms(500) + ms(120 + ANTECIPA_MS);
  assert.equal(peak(out, 0, start - 1), 0);
  for (let i = 0; i < ms(200); i += 1) assert.ok(Math.abs(out[start + i] - input[ms(500) + i]) < 1e-6, `amostra ${i}`);
});

test('a função vai como texto para a página: sozinha, sem nada de fora, dá o mesmo resultado', () => {
  const copy = new Function(`return (${criarEfeitos.toString()});`)();
  const input = join(tone(ms(300), 0.01), tone(ms(300), 0.5), tone(ms(600), 0.01));
  assert.deepEqual(run(copy(SR), input, 0.05, CORTES.medio), run(criarEfeitos(SR), input, 0.05, CORTES.medio));
});

test('os níveis do corte crescem do leve ao forte; de fábrica, sem atraso (a limpeza do microfone já atrasa o som) e o corte forte', () => {
  assert.equal(CORTES.desligado, 0);
  assert.ok(CORTES.leve < CORTES.medio && CORTES.medio < CORTES.forte && CORTES.forte < 0.2);
  assert.equal(ATRASO_PADRAO_MS, 0);
  assert.equal(CORTE_PADRAO, 'forte');
  // O resto do mastigar depois da limpeza chegou a 0,042 de pico (04/12/2026): o corte forte so abre no dobro disso.
  assert.ok(CORTES[CORTE_PADRAO] >= 0.08);
  assert.ok(ATRASO_MAX_MS / 1000 < 32768 / SR - 0.02);
  // O corte olha 60 ms a frente (eram 10 ms, e o comeco das palavras faladas baixo sumia, 06/12/2026); cabe com o maior atraso.
  assert.equal(ANTECIPA_MS, 60);
  assert.ok((ATRASO_MAX_MS + ANTECIPA_MS) / 1000 < 32768 / SR - 0.02);
});

/* ─── A fila de som da sala (o AudioWorklet do preload.js), rodada aqui com um motor de mentira ─── */
function loadWorklet(efeitos) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  const from = source.indexOf('const worklet = (efeitos) => `') + 'const worklet = (efeitos) => `'.length;
  const to = source.indexOf('registerProcessor("bunker-fonte", Fonte);`;');
  assert.ok(from > 100 && to > from, 'o texto da fila esta no preload.js');
  const code = source.slice(from, to).replace('${efeitos || "null"}', efeitos || 'null');
  class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage: () => {} }; } }
  return new Function('AudioWorkletProcessor', 'sampleRate', `${code}; return Fonte;`)(AudioWorkletProcessor, SR);
}

/** Toca "input" pela fila em blocos de 128, como o motor de som faz, e devolve o canal 0 do que saiu. */
function play(Fonte, channels, input, params) {
  const node = new Fonte({ processorOptions: { channels } });
  const frames = input.length / channels;
  const out = new Float32Array(frames);
  let fed = 0;
  for (let at = 0; at + 128 <= frames; at += 128) {
    // O som chega em pedacos de 10 ms, adiantado em relacao ao que toca.
    while (fed < Math.min(frames, at + 128 + 4800)) {
      const n = Math.min(480, frames - fed);
      node.port.onmessage({ data: input.slice(fed * channels, (fed + n) * channels).buffer });
      fed += n;
    }
    const block = Array.from({ length: channels }, () => new Float32Array(128));
    node.process([], [block], { atraso: [params.atraso], corte: [params.corte] });
    out.set(block[0], at);
  }
  return out;
}

test('a fila do microfone com os efeitos zerados toca igual à fila sem eles', () => {
  const input = tone(SR, 0.5);
  const plain = play(loadWorklet(''), 1, input, { atraso: 0, corte: 0 });
  const withFx = play(loadWorklet(criarEfeitos.toString()), 1, input, { atraso: 0, corte: 0 });
  assert.ok(peak(plain, 0, plain.length) > 0.4);
  for (let i = 0; i < plain.length; i += 1) assert.ok(Math.abs(plain[i] - withFx[i]) < 1e-6, `amostra ${i}`);
});

test('na fila, o atraso segura o microfone e o corte zera o resto fraco', () => {
  const Fonte = loadWorklet(criarEfeitos.toString());
  // 9 s de silencio: o atraso anda 2,5% por amostra e leva 7,2 s para chegar aos 180 ms.
  const input = join(new Float32Array(SR * 9), tone(ms(300), 0.5), tone(SR, 0.01));
  const plain = play(Fonte, 1, input, { atraso: 0, corte: 0 });
  const late = play(Fonte, 1, input, { atraso: 0.12, corte: CORTES.medio });
  const first = (data) => data.findIndex((value) => Math.abs(value) > 0.05);
  // 120 ms do atraso + 60 ms do corte. A fila acerta a propria velocidade em ate 0,5%: fica uma folga de 1 ms.
  assert.ok(Math.abs(first(late) - first(plain) - ms(120 + ANTECIPA_MS)) <= ms(1), `diferenca ${first(late) - first(plain)}`);
  assert.ok(peak(plain, plain.length - ms(300), plain.length) > 0.005);
  assert.equal(peak(late, late.length - ms(300), late.length), 0);
});

test('o som do computador (estéreo) não passa pelo atraso nem pelo corte', () => {
  const Fonte = loadWorklet(criarEfeitos.toString());
  const mono = tone(SR, 0.01);
  const stereo = new Float32Array(mono.length * 2);
  for (let i = 0; i < mono.length; i += 1) { stereo[i * 2] = mono[i]; stereo[i * 2 + 1] = mono[i]; }
  const out = play(Fonte, 2, stereo, { atraso: 0.12, corte: CORTES.forte });
  assert.ok(peak(out, ms(600), out.length) > 0.009);
});
