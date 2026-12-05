import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Os degraus do video de quem apresenta (docs/30 D149): o arquivo infra/jitsi/web/bunker707-degraus.js, avaliado como o
// navegador faria, contra um navegador de mentira com o envio (RTCRtpSender) e a conexao (RTCPeerConnection) no formato
// que a biblioteca do motor usa na tag fixada. Aqui se prova o que o arquivo entrega ao navegador: quando troca as duas
// versoes menores por 360p e 720p, com que taxas, e tudo o que ele deixa passar sem mudanca. No fim, a conta de quem
// recebe o que, com a regra do palco do motor e a escolha do servidor da sala copiadas da tag fixada, e a regra das
// miniaturas do custom-config.js avaliada como o motor a le. O que o Chromium envia de verdade com esses pedidos foi
// visto num ensaio com duas conexoes na mesma aba (docs/30 D149); o que chega a cada aluno, so uma live prova. A
// montagem, o smoke e o ?v= ficam na guarda ao lado (infra-jitsi-degraus.guard.test.mjs).

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..", "infra", "jitsi", "web");
const source = readFileSync(join(web, "bunker707-degraus.js"), "utf8");
const customConfig = readFileSync(join(web, "custom-config.js"), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));

/** As taxas do .env de hoje, como o config.js gerado as entrega (bit/s). */
const RATES = { fullHd: 8_000_000, high: 2_500_000, low: 200_000, ssHigh: 8_000_000, standard: 500_000 };
const quality = (codec = "vp8", rates = RATES) => ({ videoQuality: { [codec]: { maxBitratesVideo: { ...rates } } } });

/** Uma faixa de video do navegador: so o que o arquivo le (o tipo e a altura). */
const videoTrack = (height, kind = "video") => ({ getSettings: () => ({ height, width: Math.round((height * 16) / 9) }), kind });

/** As tres versoes como a biblioteca do motor pede: os fatores dela e as taxas low, standard e a do topo. */
const engineEncodings = (factors, top = RATES.fullHd) =>
  factors.map((scaleResolutionDownBy, index) => ({ active: true, maxBitrate: [RATES.low, RATES.standard, top][index], rid: String(index + 1), scaleResolutionDownBy }));
const CAMERA_1080 = [6, 3, 1];
const SCREEN = [4, 2, 1];

/**
 * O navegador de mentira: guarda cada pedido que chega de verdade ao envio (depois do arquivo) e cada conexao aberta.
 * `config` e o config.js da instancia; sem RTCRtpSender, e um navegador sem video.
 */
function browser({ config = quality(), sender = true } = {}) {
  const applied = [];
  const transceivers = [];
  class RTCRtpSender {
    constructor(track = null, encodings = []) {
      this.track = track;
      this.stored = { codecs: [{ mimeType: "video/VP8" }], encodings: plain(encodings), transactionId: "t" };
    }
    getParameters() { return plain(this.stored); }
    setParameters(parameters) {
      this.stored = plain(parameters);
      applied.push(plain(parameters.encodings ?? null));
      return Promise.resolve("aplicado");
    }
    replaceTrack(track) {
      if (track?.broken) return Promise.reject(new Error("troca recusada"));
      this.track = track;
      return Promise.resolve("trocada");
    }
  }
  class RTCPeerConnection {
    addTransceiver(trackOrKind, init) {
      transceivers.push({ init: plain(init ?? null), trackOrKind });
      return "transceiver";
    }
  }
  const window = { config, ...(sender ? { RTCPeerConnection, RTCRtpSender } : {}) };
  vm.runInNewContext(source, { window });
  return { applied, transceivers, window };
}

/** O que o navegador recebe quando a biblioteca pede `encodings` para um envio com a faixa `track`. */
async function request(track, encodings, options) {
  const page = browser(options);
  const sender = new page.window.RTCRtpSender(track, encodings);
  const parameters = sender.getParameters();
  const result = await sender.setParameters(parameters);
  assert.equal(result, "aplicado", "a resposta do navegador volta para a biblioteca");
  assert.equal(page.applied.length, 1, "um pedido da biblioteca, um pedido ao navegador");
  return page.applied[0];
}
const shape = (encodings) => encodings.map((encoding) => `${Number(encoding.scaleResolutionDownBy.toFixed(3))}@${encoding.maxBitrate}`);

test("a camera de 1080p sai em 360p, 720p e 1080p: as duas versoes menores mudam de tamanho e de taxa, a maior fica como esta", async () => {
  const sent = await request(videoTrack(1080), engineEncodings(CAMERA_1080));
  assert.deepEqual(shape(sent), ["3@500000", "1.5@2500000", "1@8000000"]);
  assert.deepEqual(sent.map((encoding) => 1080 / encoding.scaleResolutionDownBy), [360, 720, 1080]);
  assert.deepEqual(sent.map((encoding) => [encoding.rid, encoding.active]), [["1", true], ["2", true], ["3", true]], "o nome e o ligado de cada versao nao mudam");
});

test("a tela compartilhada de 1080p ou mais tambem: 360p, 720p e o tamanho dela, pela altura de verdade da tela", async () => {
  assert.deepEqual(shape(await request(videoTrack(1080), engineEncodings(SCREEN, RATES.ssHigh))), ["3@500000", "1.5@2500000", "1@8000000"]);
  assert.deepEqual(shape(await request(videoTrack(1440), engineEncodings(SCREEN, RATES.ssHigh))), ["4@500000", "2@2500000", "1@8000000"], "1440 px: os fatores sao os mesmos, as taxas mudam");
  const wide = await request(videoTrack(1200), engineEncodings(SCREEN, RATES.ssHigh));
  assert.deepEqual(wide.map((encoding) => Math.round(1200 / encoding.scaleResolutionDownBy)), [360, 720, 1200]);
});

test("as versoes desligadas pela biblioteca continuam desligadas: com pedido de ate 720p sobram a de 360p e a de 720p", async () => {
  const encodings = engineEncodings(CAMERA_1080);
  encodings[2].active = false;
  const sent = await request(videoTrack(1080), encodings);
  assert.deepEqual(sent.map((encoding) => [1080 / encoding.scaleResolutionDownBy, encoding.active]), [[360, true], [720, true], [1080, false]]);
});

test("passa sem mudanca tudo o que nao e video de 1080p com as tres versoes da biblioteca", async () => {
  const same = async (label, track, encodings) => assert.deepEqual(await request(track, encodings), plain(encodings), label);
  await same("a camera do aluno (360p)", videoTrack(360), engineEncodings(SCREEN, RATES.standard));
  await same("o palco em 720p", videoTrack(720), engineEncodings(SCREEN, RATES.high));
  await same("a biblioteca pediu 1080p, mas a camera so entrega 720p", videoTrack(720), engineEncodings(CAMERA_1080));
  await same("a camera em 4K (fatores 12, 6, 1)", videoTrack(2160), engineEncodings([12, 6, 1]));
  await same("um video so (duas pessoas ligadas direto)", videoTrack(1080), [{ active: true, maxBitrate: RATES.fullHd, scaleResolutionDownBy: 1 }]);
  await same("outro codec, em camadas dentro de um video so", videoTrack(1080), [{ active: true, maxBitrate: RATES.fullHd, scalabilityMode: "L3T3_KEY", scaleResolutionDownBy: 1 }, { active: false, maxBitrate: 0 }, { active: false, maxBitrate: 0 }]);
  await same("os degraus nossos ja aplicados", videoTrack(1080), [{ maxBitrate: 500_000, scaleResolutionDownBy: 3 }, { maxBitrate: 2_500_000, scaleResolutionDownBy: 1.5 }, { maxBitrate: 8_000_000, scaleResolutionDownBy: 1 }]);
  await same("o microfone", videoTrack(1080, "audio"), engineEncodings(CAMERA_1080));
  await same("a camera desligada (o envio sem faixa)", null, engineEncodings(CAMERA_1080));
  await same("uma faixa que nao diz a altura", { getSettings: () => ({}), kind: "video" }, engineEncodings(CAMERA_1080));
  await same("uma faixa que falha ao dizer a altura", { getSettings() { throw new Error("sem ajustes"); }, kind: "video" }, engineEncodings(CAMERA_1080));
});

test("o Firefox antigo manda as versoes na ordem contraria: a maior continua sendo a maior", async () => {
  const reversed = [...engineEncodings(SCREEN, RATES.ssHigh)].reverse().map((encoding, index) => ({ ...encoding, rid: String(index + 1) }));
  assert.deepEqual(reversed.map((encoding) => encoding.scaleResolutionDownBy), [1, 2, 4]);
  assert.deepEqual(shape(await request(videoTrack(1080), reversed)), ["1@8000000", "1.5@2500000", "3@500000"]);
});

test("as taxas das duas versoes menores vem dos niveis standard e high do config.js; sem eles, a reserva; nunca acima da maior", async () => {
  const custom = quality("vp8", { ...RATES, high: 1_800_000, standard: 700_000 });
  assert.deepEqual(shape(await request(videoTrack(1080), engineEncodings(CAMERA_1080), { config: custom })), ["3@700000", "1.5@1800000", "1@8000000"]);
  assert.deepEqual(shape(await request(videoTrack(1080), engineEncodings(CAMERA_1080), { config: {} })), ["3@500000", "1.5@2500000", "1@8000000"], "sem videoQuality: 0,5 e 2,5 Mbit/s");
  assert.deepEqual(shape(await request(videoTrack(1080), engineEncodings(CAMERA_1080), { config: null })), ["3@500000", "1.5@2500000", "1@8000000"], "sem config.js nenhum");
  const text = quality("vp8", { ...RATES, high: "2500000", standard: 0 });
  assert.deepEqual(shape(await request(videoTrack(1080), engineEncodings(CAMERA_1080), { config: text })), ["3@500000", "1.5@2500000", "1@8000000"], "valor que nao e numero positivo: a reserva");
  assert.deepEqual(shape(await request(videoTrack(1080), engineEncodings(CAMERA_1080, 2_000_000))), ["3@500000", "1.5@2000000", "1@2000000"], "a do meio nao passa da maior");
  assert.deepEqual(shape(await request(videoTrack(1080), engineEncodings(CAMERA_1080, 300_000))), ["3@300000", "1.5@300000", "1@300000"], "nem a menor da do meio");
  // O codec negociado decide de que bloco do config.js sai a taxa; sem o bloco dele, vale o do VP8.
  const twoCodecs = { videoQuality: { vp8: { maxBitratesVideo: { high: 2_500_000, standard: 500_000 } }, vp9: { maxBitratesVideo: { high: 1_200_000, standard: 300_000 } } } };
  const page = browser({ config: twoCodecs });
  const sender = new page.window.RTCRtpSender(videoTrack(1080), engineEncodings(CAMERA_1080));
  await sender.setParameters({ ...sender.getParameters(), codecs: [{ mimeType: "video/VP9" }] });
  await sender.setParameters({ ...sender.getParameters(), codecs: [{ mimeType: "video/H264" }], encodings: engineEncodings(CAMERA_1080) });
  assert.deepEqual(page.applied.map(shape), [["3@300000", "1.5@1200000", "1@8000000"], ["3@500000", "1.5@2500000", "1@8000000"]]);
});

test("a biblioteca repoe os fatores dela a cada pedido, e o arquivo troca de novo: o resultado e sempre o mesmo", async () => {
  const page = browser();
  const sender = new page.window.RTCRtpSender(videoTrack(1440), engineEncodings(SCREEN, RATES.ssHigh));
  // Com 1440 px os fatores nossos sao os da biblioteca (4, 2, 1): o segundo pedido parte do que ja foi trocado.
  await sender.setParameters(sender.getParameters());
  await sender.setParameters(sender.getParameters());
  const again = sender.getParameters();
  again.encodings.forEach((encoding, index) => Object.assign(encoding, engineEncodings(SCREEN, RATES.ssHigh)[index]));
  await sender.setParameters(again);
  assert.deepEqual(page.applied.map(shape), Array(3).fill(["4@500000", "2@2500000", "1@8000000"]));
});

test("religar a camera repoe os degraus: a biblioteca pos os tamanhos dela com a camera desligada e nao pede de novo", async () => {
  const page = browser();
  const sender = new page.window.RTCRtpSender(null, engineEncodings(CAMERA_1080));
  await sender.setParameters(sender.getParameters());
  assert.deepEqual(page.applied.map(shape), [["6@200000", "3@500000", "1@8000000"]], "sem a faixa nao ha como saber a altura: passa como veio");
  assert.equal(await sender.replaceTrack(videoTrack(1080)), "trocada", "a resposta da troca volta para a biblioteca");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(page.applied.map(shape), [["6@200000", "3@500000", "1@8000000"], ["3@500000", "1.5@2500000", "1@8000000"]]);
  // Desligar (a troca por nada) e religar com os degraus ja postos: nenhum pedido a mais.
  await sender.replaceTrack(null);
  await sender.replaceTrack(videoTrack(1080));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.applied.length, 2);
  // A camera de 720p no lugar: os tamanhos da biblioteca ficam.
  const small = new page.window.RTCRtpSender(null, engineEncodings(SCREEN, RATES.high));
  await small.replaceTrack(videoTrack(720));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.applied.length, 2);
  // A troca que o navegador recusa chega a quem chamou, e nada e pedido.
  await assert.rejects(() => sender.replaceTrack({ ...videoTrack(1080), broken: true }), /troca recusada/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.applied.length, 2);
});

test("a conexao aberta ja com as tres versoes (addTransceiver) nasce com os degraus; sem a faixa, como veio", () => {
  const page = browser();
  const pc = new page.window.RTCPeerConnection();
  assert.equal(pc.addTransceiver(videoTrack(1080), { direction: "sendrecv", sendEncodings: engineEncodings(CAMERA_1080), streams: [] }), "transceiver");
  pc.addTransceiver("video", { sendEncodings: engineEncodings(CAMERA_1080) });
  pc.addTransceiver(videoTrack(1080));
  pc.addTransceiver("audio", { direction: "recvonly" });
  assert.deepEqual(shape(page.transceivers[0].init.sendEncodings), ["3@500000", "1.5@2500000", "1@8000000"]);
  assert.equal(page.transceivers[0].init.direction, "sendrecv");
  assert.deepEqual(shape(page.transceivers[1].init.sendEncodings), ["6@200000", "3@500000", "1@8000000"]);
  assert.equal(page.transceivers[2].init, null);
  assert.deepEqual(page.transceivers[3].init, { direction: "recvonly" });
});

test("carregado duas vezes embrulha uma vez so; num navegador sem envio de video nao faz nada e nao falha", async () => {
  const page = browser();
  const once = page.window.RTCRtpSender.prototype.setParameters;
  vm.runInNewContext(source, { window: page.window });
  assert.equal(page.window.RTCRtpSender.prototype.setParameters, once);
  const sender = new page.window.RTCRtpSender(videoTrack(1080), engineEncodings(CAMERA_1080));
  await sender.setParameters(sender.getParameters());
  assert.equal(page.applied.length, 1);
  assert.doesNotThrow(() => browser({ sender: false }));
  assert.doesNotThrow(() => vm.runInNewContext(source, {}));
  // Um pedido sem as versoes (a biblioteca nunca faz, mas o navegador e quem responde): passa como veio.
  const empty = new page.window.RTCRtpSender(videoTrack(1080), []);
  assert.equal(await empty.setParameters({ encodings: undefined }), "aplicado");
});

// ---- A conta de quem recebe o que ----------------------------------------------------------------------------------
// As duas regras abaixo sao copias do que roda na tag fixada, para a conta ficar escrita e conferida:
// - o palco (jitsi-meet, video-layout/functions.any.ts, getVideoQualityForHeight): o motor pede o menor nivel que cobre
//   a altura do palco, entre 180, 360, 720 e 2160; esta regra nao le o minHeightForQualityLvl;
// - o servidor da sala (jitsi-videobridge, SingleSourceAllocation.selectLayersForCamera): das versoes que chegam,
//   entrega a maior que nao passa do pedido; a menor de todas vale sempre.
const ENGINE_LEVELS = [180, 360, 720, 2160];
const stageRequest = (stageHeight) => ENGINE_LEVELS.find((level) => stageHeight <= level) ?? 2160;
const delivered = (layers, maxHeight) => Math.max(...layers.filter((height) => height <= maxHeight), Math.min(...layers));

test("o palco de ate 720 px recebia 360p e passa a receber 720p; acima de 720 px, 1080p; a miniatura recebe a menor versao", async () => {
  const before = engineEncodings(CAMERA_1080).map((encoding) => 1080 / encoding.scaleResolutionDownBy);
  const after = (await request(videoTrack(1080), engineEncodings(CAMERA_1080))).map((encoding) => 1080 / encoding.scaleResolutionDownBy);
  assert.deepEqual(before, [180, 360, 1080]);
  assert.deepEqual(after, [360, 720, 1080]);
  const watch = (layers, stageHeight) => delivered(layers, stageRequest(stageHeight));
  // Um notebook de 1440 x 900 com o nosso painel aberto: o palco fica com 500 a 700 px de altura.
  for (const stage of [361, 540, 700, 720]) {
    assert.equal(watch(before, stage), 360, `antes, palco de ${stage} px`);
    assert.equal(watch(after, stage), 720, `agora, palco de ${stage} px`);
  }
  for (const stage of [721, 900, 1080]) assert.equal(watch(after, stage), 1080, `palco de ${stage} px`);
  for (const stage of [200, 360]) assert.equal(watch(after, stage), 360, `o celular em pe, palco de ${stage} px`);
  // A camera de quem apresenta na fileira (a tela no palco): o pedido e de ate 180p e chega a menor versao.
  assert.equal(delivered(before, 180), 180);
  assert.equal(delivered(after, 180), 360);
});

// O minHeightForQualityLvl como o motor o le (jitsi-meet, video-quality/functions.ts): o mapa nasce com os niveis na
// ordem de texto (180, 2160, 360, 720), cada chave nossa tira o nivel de onde estava e o poe no fim, e o pedido e o do
// ultimo limite que a altura alcanca, na ordem do mapa. A ordem importa: por isso a conta e feita, nao suposta.
function tileRequest(height, configured) {
  const names = { high: 720, low: 180, standard: 360, ultra: 2160 };
  const map = new Map();
  [0, 180, 360, 720, 2160].sort().forEach((value) => { if (value > 0) map.set(value, value); });
  for (const level of Object.keys(configured).map(Number).sort((a, b) => a - b)) {
    map.delete(names[configured[level]]);
    map.set(level, names[configured[level]]);
  }
  let selected = 180;
  for (const [threshold, level] of map.entries()) if (height >= threshold) selected = level;
  return selected;
}

test("miniaturas, grade e palco duplo: 180p abaixo de 240 px, 360p de 240 px em diante e 720p de 480 px em diante", () => {
  const config = { videoQuality: {} };
  vm.runInNewContext(customConfig, { config });
  const levels = plain(config.videoQuality.minHeightForQualityLvl);
  assert.deepEqual(levels, { 240: "standard", 480: "high" });
  const ask = (height) => tileRequest(height, levels);
  assert.equal(ask(120), 180, "a fileira de miniaturas (120 px) continua em 180p");
  assert.equal(ask(239), 180);
  assert.equal(ask(240), 360);
  // O palco duplo num notebook: cada um dos dois videos fica com cerca de 330 px de altura.
  assert.equal(ask(334), 360, "antes pedia 180p");
  assert.equal(tileRequest(334, { 360: "standard", 720: "high" }), 180);
  assert.equal(ask(479), 360);
  assert.equal(ask(480), 720);
  assert.equal(ask(600), 720, "antes pedia 360p");
  assert.equal(tileRequest(600, { 360: "standard", 720: "high" }), 360);
  assert.equal(ask(1200), 720, "fora do palco ninguem pede mais que 720p");
});
