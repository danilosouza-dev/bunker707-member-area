import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Guarda de arquitetura (docs/18 §1.2: conferencia de texto so vale como guarda, em arquivo .guard): o arquivo dos
// degraus do video de quem apresenta (docs/30 D149), o que o monta e serve, o carregador e o ?v= dele. O que o arquivo
// entrega ao navegador tem teste de comportamento em tests/infra-jitsi-degraus.test.mjs.
const here = dirname(fileURLToPath(import.meta.url));
const jitsiDir = join(here, "..", "infra", "jitsi");
const read = (path) => readFileSync(path, "utf8");
const script = read(join(jitsiDir, "web", "bunker707-degraus.js"));
const customConfig = read(join(jitsiDir, "web", "custom-config.js"));
// O que o arquivo executa, sem os comentarios (o cabecalho explica o motor e cita nomes da biblioteca).
const code = script.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("o arquivo dos degraus nao fala com a rede, nao roda texto como codigo e nao toca na pagina: so embrulha o envio de video do navegador", () => {
  assert.doesNotMatch(code, /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|import|require|eval|Function|innerHTML|outerHTML|insertAdjacentHTML|document|localStorage|sessionStorage|cookie|navigator|postMessage|getUserMedia|getDisplayMedia)\b/, "nada de rede, de DOM, de aparelho nem de guardar no navegador");
  assert.doesNotMatch(code, /https?:\/\/|wss?:\/\/|location\./, "nenhum endereco e nenhuma navegacao");
  const wrapped = [...code.matchAll(/(?:Sender|Connection)\.prototype\.(\w+) = function/g)].map((match) => match[1]).sort();
  assert.deepEqual(wrapped, ["addTransceiver", "replaceTrack", "setParameters"], "so os tres pontos por onde a biblioteca aplica as versoes");
  assert.doesNotMatch(code, /\.active\s*=|\.rid\s*=|\.scalabilityMode\s*=|degradationPreference|codecs\s*=/, "nao liga nem desliga versao, nao troca nome, codec nem a preferencia de quadros");
  assert.doesNotMatch(script, /<\/?script|<!--/i, "nem a tag de script nem o abre-comentario de HTML no arquivo");
  const tag = /^JITSI_IMAGE_VERSION=(\S+)$/m.exec(read(join(jitsiDir, ".env.example")))?.[1];
  assert.ok(tag && script.includes(`(${tag}`), "o cabecalho do arquivo diz em que tag os fatores da biblioteca foram conferidos: a de agora");
});

test("montagem e smoke: o arquivo no nginx do web (somente leitura), servido em /libs, conferido pelo sha256, pelo ?v= e pelos tetos do config.js servido", () => {
  const compose = read(join(jitsiDir, "docker-compose.yml"));
  assert.match(compose, /- \.\/web\/bunker707-degraus\.js:\/usr\/share\/jitsi-meet\/libs\/bunker707-degraus\.js:ro/, "o arquivo montado no nginx do web, somente leitura");
  const smoke = read(join(jitsiDir, "scripts", "smoke.sh"));
  assert.match(smoke, /degraus_sha=\$\(sha256sum "\$degraus_file" \| cut -c1-64\); degraus_v=\$\{degraus_sha:0:8\}/, "o smoke calcula o v pelo arquivo do commit");
  assert.match(smoke, /check "libs\/bunker707-degraus\.js[^"]*" 200 "\$public_url\/libs\/bunker707-degraus\.js"/, "o smoke confere que o arquivo e servido");
  assert.match(smoke, /served_sha=\$\(curl [^\n]*"\$public_url\/libs\/bunker707-degraus\.js\?v=\$degraus_v"[^\n]*\| sha256sum/, "e que o servido e o do commit");
  assert.match(smoke, /"libs\/bunker707-degraus\.js\?v=\$degraus_v"[^\n]*; do/, "e que o config.js servido traz o carregador com o v atual");
  for (const [level, variable, fallback] of [["high", "VIDEOQUALITY_BITRATE_HIGH", 2500000], ["fullHd", "VIDEOQUALITY_BITRATE_FULL", 8000000], ["ssHigh", "VIDEOQUALITY_BITRATE_SCREEN", 8000000]]) {
    assert.match(smoke, new RegExp(`=\\$\\(env_value ${variable} ${fallback}\\)`), `${variable}: o valor do .env desta maquina ou o padrao do compose`);
    assert.match(smoke, new RegExp(`"config\\.videoQuality\\.vp8\\.maxBitratesVideo\\.${level} = \\$bitrate_\\w+;"[^\\n]*; do`), `o config.js servido traz o teto ${level} (o web foi recriado com o .env novo)`);
  }
});

test("o ?v= do carregador e o comeco do sha256 do arquivo: mudou o arquivo, muda o endereco (o nginx guarda /libs/* por um ano com ?v=)", () => {
  const v = createHash("sha256").update(readFileSync(join(jitsiDir, "web", "bunker707-degraus.js"))).digest("hex").slice(0, 8);
  const loaded = /script\.src = '\/libs\/bunker707-degraus\.js\?v=([0-9a-f]{8})';/.exec(customConfig)?.[1];
  assert.equal(loaded, v, `o arquivo mudou: troque o v do carregador em infra/jitsi/web/custom-config.js para ${v}`);
});

test("o carregador: so no iframe do nosso app, nunca no gravador nem na sala aberta pelo endereco, e so liga o arquivo desta origem", () => {
  assert.equal(customConfig.split("bunker707:degraus-loader:inicio").length, 2, "uma marca de inicio so");
  const loader = /\/\/ bunker707:degraus-loader:inicio\n([\s\S]*?)\/\/ bunker707:degraus-loader:fim\n/.exec(customConfig)?.[1];
  assert.ok(loader, "o carregador fica entre as marcas bunker707:degraus-loader");
  const load = (hash) => {
    const added = [];
    vm.runInNewContext(loader, { document: { createElement: (tag) => ({ tag }), head: { appendChild: (element) => added.push(element) } }, window: { location: { hash } } });
    return added;
  };
  const ours = load("#jitsi_meet_external_api_id=0&config.bunkerTheme=%22dark%22&config.disableChat=true");
  assert.equal(ours.length, 1);
  assert.equal(ours[0].tag, "script");
  assert.equal(ours[0].async, true);
  assert.match(ours[0].src, /^\/libs\/bunker707-degraus\.js\?v=[0-9a-f]{8}$/);
  assert.equal(load('#config.bunkerTheme="light"').length, 1);
  assert.equal(load("#config.iAmRecorder=true").length, 0, "o gravador so recebe video");
  assert.equal(load('#config.bunkerTheme="dark"&config.iAmRecorder=true').length, 0);
  assert.equal(load("#config.disableChat=true").length, 0, "uma sala aberta pelo endereco, sem a nossa chave: nada");
  assert.equal(load("").length, 0);
  assert.doesNotMatch(
    loader,
    /\b(fetch|XMLHttpRequest|import|require|eval|innerHTML|WebSocket|EventSource|sendBeacon|navigator|Function|setTimeout|setInterval|postMessage|localStorage)\b|location\.(href|replace|assign)|https?:|wss?:|['"]\/\//,
    "o carregador nao busca nada, nao escuta nada e nao navega: so liga o arquivo, desta origem"
  );
});
