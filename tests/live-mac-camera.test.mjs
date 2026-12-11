// A camera flutuante do Live Bunker707 (services/live-mac/camera, docs/30 D145): com a tela inteira compartilhada, a camera
// sai da fileira da sala e flutua por cima da tela, numa janela do aplicativo. As contas e os testes delas vieram do Clacut
// (services/live-mac/testes); o aplicativo e CommonJS, por isso os testes de la entram por aqui.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const app = new URL("../services/live-mac/", import.meta.url);
const read = (file) => readFileSync(new URL(file, app), "utf8");

// As contas trazidas do Clacut: a borda de redimensionar, a troca animada de tamanho, os atalhos, as cenas e a qualidade.
require("../services/live-mac/testes/bubble-resize.test.js");
require("../services/live-mac/testes/bubble-transition.test.js");
require("../services/live-mac/testes/camera-shortcuts.test.js");
require("../services/live-mac/testes/recording-scenes.test.js");
require("../services/live-mac/testes/webcam-resolutions.test.js");
// As do Live Bunker707: onde a camera abre, o tamanho grande, os cantos, os ajustes guardados e a janela.
require("../services/live-mac/testes/camera-config.test.js");
require("../services/live-mac/testes/flutuante.test.js");
// As cenas: quando a cena liga e desliga o desenho.
require("../services/live-mac/testes/cenas-desenho.test.js");
// As teclas da janela da câmera: o atalho de uma cena não pode virar "encostar no canto".
require("../services/live-mac/testes/teclas-da-camera.test.js");
// O som do microfone: o atraso com a camera flutuante aberta e o corte do som fraco, sozinhos e dentro da fila da sala.
require("../services/live-mac/testes/voz-efeitos.test.js");
// O microfone da live: só o escolhido na sala move a captura (a procura do motor por um microfone com som não, 10/12/2026).
require("../services/live-mac/testes/microfone-da-sala.test.js");
// O desenho na tela: as contas do risco e dos quadros trazidas do Clacut, e as duas janelas dentro do aplicativo.
require("../services/live-mac/testes/scene-drawing.test.js");
require("../services/live-mac/testes/desenho.test.js");
require("../services/live-mac/testes/veu.test.js");

test("a página da câmera carrega as contas da própria pasta e nada de fora do aplicativo", () => {
  const page = read("camera/janela.html");
  const scripts = [...page.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["webcam-resolutions.js", "bubble-transition.js", "bubble-resize.js", "recording-scenes.js"]);
  for (const script of scripts) {
    assert.ok(existsSync(new URL(`camera/${script}`, app)), script);
  }
  assert.doesNotMatch(page, /https?:\/\//);
  assert.match(page, /Content-Security-Policy" content="default-src 'none'/);
});

test("cada cor de borda que os Ajustes oferecem tem a regra dela na janela da câmera, com o nome que a janela põe", () => {
  const page = read("camera/janela.html");
  const config = read("camera/camera-config.js");
  const cores = config.match(/const WEBCAM_BORDERS = new Set\(\[([^\]]+)\]\)/)[1].match(/[a-z]+/g);

  assert.deepEqual([...cores].sort(), ["blue", "green", "none", "purple", "red", "white"]);
  // "borda-", e nao o nome do Clacut: o Tailwind do site le esta pasta e faria regra no CSS do site com o nome de la.
  assert.equal(page.match(/classList\.add\(`borda-\$\{currentBorder\}`\)/g).length, 2);
  for (const cor of cores) {
    assert.match(page, new RegExp(`^    \\.borda-${cor} \\{$`, "m"), cor);
  }
  assert.doesNotMatch(page, /^\s*\.border-[a-z]+ \{/m);
});

test("tudo o que a página da câmera pede tem resposta no aplicativo, e tudo o que o aplicativo manda ela ouve", () => {
  const page = read("camera/janela.html");
  const bridge = read("camera/janela-preload.js");
  const main = read("camera/flutuante.js");

  // O que a pagina chama sem conferir se existe tem de existir na ponte.
  for (const name of ["bubbleEdgeResize", "toggleWebcamBubbleSize", "onWebcamSizeMode", "onWebcamSizeTransition", "onWebcamSizeTransitionCancel", "webcamTransitionReady", "webcamTransitionDone", "onUpdateConfig", "resetWebcamBubbleSize", "snapWebcamBubble", "moveWebcamBubble", "onWebcamFade", "onWebcamFadeCancel", "onWebcamSceneLook", "webcamFadeDone"]) {
    assert.ok(page.includes(`electronAPI.${name}`), `a página usa ${name}`);
    assert.match(bridge, new RegExp(`\\b${name}:`), `a ponte tem ${name}`);
  }
  const asked = [...bridge.matchAll(/ipcRenderer\.send\("(flutuante:[A-Za-z]+)"/g)].map((m) => m[1]);
  assert.equal(asked.length, 8);
  for (const channel of asked) {
    assert.ok(main.includes(`ipcMain.on('${channel}'`), `o aplicativo responde a ${channel}`);
  }
  const heard = [...bridge.matchAll(/listen\("(webcam:[a-z-]+)"\)/g)].map((m) => m[1]);
  // Com as cenas: o esmaecer, o cancelar dele e o desfoque e o escurecimento da imagem.
  assert.equal(heard.length, 7);
  for (const channel of heard) {
    assert.ok(main.includes(`.send('${channel}'`), `o aplicativo manda ${channel}`);
  }
});

test("o seletor de tela tem a opção da câmera, apagada quando o escolhido é uma janela", () => {
  const picker = read("pagina/tela.html");
  const bridge = read("pagina/tela-preload.js");
  const main = read("main.js");

  assert.match(picker, /<input id="camera" type="checkbox" \/> Mostrar a minha câmera por cima da tela/);
  assert.match(picker, /camera\.disabled = !chosenIsScreen;/);
  assert.match(picker, /\(só com a tela inteira\)/);
  assert.match(bridge, /escolher: \(id, sound, camera\) => ipcRenderer\.send\("tela:escolha", id, sound, camera\)/);
  // O aplicativo so abre a camera com a tela inteira, e guarda a opcao para a proxima vez.
  assert.match(main, /pendente = source \? \{ camera: isScreen && chosen\.camera,/);
  assert.match(main, /ajustes\.set\(\{ mostrarCamera: chosen\.camera \}\)/);
});

test("a sala avisa quando a tela começou e parou, e a câmera dela só volta se foi o aplicativo que desligou", () => {
  const preload = read("preload.js");
  const main = read("main.js");

  // Parar pela sala chama stop(), que nao dispara o "ended": os tres caminhos precisam existir.
  assert.match(preload, /track\.addEventListener\("ended", finish\)/);
  assert.match(preload, /track\.stop = \(\) => \{ stop\(\); finish\(\); \};/);
  assert.match(preload, /if \(track\.readyState === "ended"\) \{ finish\(\); \}/);
  assert.match(preload, /if \(!room\.isLocalVideoMuted\(\)\) \{ cameraOffByApp = true; room\.muteVideo\(true\); \}/);
  assert.match(preload, /\} else if \(cameraOffByApp\) \{/);
  // So a sala (endereco de confianca) abre ou encerra a apresentacao, e o quadro que sumiu encerra tambem.
  assert.match(main, /if \(!frame \|\| !trusted\(frame\.url\)\) \{\n    return;/);
  assert.match(main, /if \(sessao && frameGone\(sessao\.frame\)\) \{\n      encerrarSessao\(\);/);
  // A flutuante fechou por qualquer caminho: a camera da sala volta.
  assert.match(main, /if \(!estado\.open && salaFrame\) \{\n        pedirSala\(salaFrame, "camera", true\);/);
});

test("o menu Apresentar liga a câmera flutuante, abre os ajustes e mostra o modo do microfone", () => {
  const main = read("main.js");
  assert.match(main, /label: "Apresentar"/);
  assert.match(main, /label: "Câmera flutuante", type: "checkbox"/);
  assert.match(main, /label: "Ajustes da apresentação…"/);
  assert.match(main, /"Microfone: ruído removido \(Isolamento de Som\)"/);
  assert.match(main, /"Microfone: direto, sem a limpeza de ruído"/);
  assert.match(main, /modoDoMicrofone === "direto" \? "O microfone está sem a limpeza de ruído: este Mac não entregou o Isolamento de Som/);
});

test("o menu Apresentar liga o desenho na tela, com o atalho que vale de qualquer programa só enquanto há o que apresentar", () => {
  const main = read("main.js");
  // O item do menu mostra o atalho escrito; quem o segura no sistema é o registro, não o menu.
  assert.match(main, /\{ accelerator: atalhoDoDesenho \|\| undefined, checked: desenhando, click: \(\) => ligarDesenho\(!desenhando\), label: "Desenhar na tela", registerAccelerator: false, type: "checkbox" \}/);
  assert.match(main, /const ATALHO_DO_DESENHO = "Control\+Shift\+D";/);
  // Com os ajustes abertos os atalhos tambem valem, para experimentar; os das cenas entram e saem junto.
  assert.match(main, /const apresentando = Boolean\(sessao\) \|\| desenhando \|\| flutuante\.isOpen\(\) \|\| Boolean\(ajustesWin && !ajustesWin\.isDestroyed\(\)\);\n  flutuante\.setScenesArmed\(apresentando\);\n  const quer = !atalhosSuspensos && apresentando;/);
  assert.match(main, /globalShortcut\.register\(ATALHO_DO_DESENHO, \(\) => ligarDesenho\(!desenhando\)\)/);
  assert.match(main, /\} else if \(!quer && atalhoDoDesenho\) \{\n    globalShortcut\.unregister\(atalhoDoDesenho\);/);
  assert.match(main, /app\.on\("will-quit", \(\) => \{\n  globalShortcut\.unregisterAll\(\);/);
  // Gravando um atalho nos Ajustes, o do desenho também sai do sistema.
  assert.match(main, /atalhosSuspensos = suspended === true;\n    flutuante\.suspendShortcuts\(atalhosSuspensos\);\n    montarMenu\(\);/);
  // Com uma tela só as ferramentas apareceriam para quem assiste: o desenho não liga, e o aplicativo diz o que falta.
  assert.match(main, /if \(!desenho\.hasDrawingPadDisplay\(tela\.bounds\)\) \{/);
  assert.match(main, /message: "Ligue a mesa digitalizadora para desenhar"/);
  assert.match(main, /"Sem a tela inteira compartilhada, só você vê a câmera flutuante e o desenho"/);
});

test("o desenho acompanha a apresentação: risca a tela compartilhada, segue a câmera flutuante e sai quando a tela para", () => {
  const main = read("main.js");
  const camera = read("camera/flutuante.js");
  // Na live o risco vai para a tela compartilhada; fora dela, para a tela onde o desenho foi ligado (só quem apresenta vê).
  assert.match(main, /const tela = \(naLive\(\) \? sessao\.display : desenhando \? telaDoDesenho : lugar \? screen\.getDisplayMatching\(lugar\.bounds\) : telaDoDesenho\) \|\| screen\.getPrimaryDisplay\(\);/);
  assert.match(main, /enabled: desenhando,/);
  assert.match(main, /referenceBounds: tela\.bounds/);
  // A câmera flutuante abriu, fechou, mudou de tamanho ou de lugar: a prancheta e o buraco da trava acompanham.
  assert.match(main, /onPlaced: \(\) => sincronizarDesenho\(\)/);
  assert.match(main, /getCameraBounds: \(\) => flutuante\.getBounds\(\)/);
  assert.match(camera, /const schedulePlaced = /);
  assert.match(camera, /win\.on\('move', schedulePlaced\);\n  win\.on\('resize', schedulePlaced\);/);
  assert.match(camera, /module\.exports = \{\n  applyScene,\n  applySceneWhenReady,\n  captureSceneFrame,\n  clearOverlayScene,\n  close,\n  getBounds,\n  getPlacement,\n  getScenesState,\n  getState,\n  init,/);
  // A tela parou de ser compartilhada: o desenho desliga antes de a câmera fechar. Sem console aberto, as janelas fecham.
  assert.match(main, /desenhando = false;\n[^\n]*\n  flutuante\.clearOverlayScene\(\);\n  flutuante\.close\(\);\n  sincronizarDesenho\(\);/);
  assert.match(main, /encerrarSessao\(\);\n[^\n]*\n      desenho\.closeSceneDrawing\(\);/);
  // As duas páginas do desenho são de confiança para o aplicativo, e só elas entram na lista.
  assert.match(main, /if \(url === PROVA \|\| url === CAMADA \|\| url === PRANCHETA \|\| String\(url\)\.split\("\?"\)\[0\] === CAMERA\) \{/);
});

test("a trava da tela de trás tem saída: o Esc solta de qualquer programa, e a prancheta abre sempre destravada", () => {
  const main = read("main.js");
  const pad = read("desenho/prancheta.html");
  const drawing = read("desenho/desenho.js");
  // O Esc só entra no sistema enquanto a trava segura os cliques; fora disso a tecla é dos outros programas.
  assert.match(main, /const quer = desenho\.isSceneScreenLocked\(\);\n  if \(quer && !escDaTrava\) \{\n    try \{\n      escDaTrava = globalShortcut\.register\("Escape", \(\) => desenho\.unlockSceneScreen\(\)\);/);
  assert.match(main, /\} else if \(!quer && escDaTrava\) \{\n    globalShortcut\.unregister\("Escape"\);/);
  assert.match(main, /onScreenLockChange: \(\) => acertarEscDaTrava\(\)/);
  // A trava só segura com o desenho na tela e a prancheta à vista, e nunca em cima da barra de menus.
  assert.match(drawing, /return screenLocked && isAlive\(layerWindow\) && Boolean\(current && current\.enabled\)\n    && isAlive\(padWindow\) && padWindow\.isVisible\(\);/);
  assert.match(drawing, /containsPoint\(getCameraBounds\(\), point\) \|\| containsPoint\(getMenuBarStrip\(\), point\)/);
  // A prancheta não lembra a trava de uma vez para a outra, diz como sair e acompanha quando soltam por fora.
  assert.doesNotMatch(pad, /clacut_pad_screen_lock|LOCK_KEY/);
  assert.match(pad, /let screenLocked = false;\n\n      function showLock\(\)/);
  assert.match(pad, /'Tela de trás travada: o mouse não clica em nada nela\. Esc destrava\.'/);
  assert.match(pad, /api\.onDrawingPadLock\(\(next\) => \{/);
});

test("o desfoque e o escurecimento da prancheta valem para a tela inteira, na hora, e ficam guardados para a próxima vez", () => {
  const main = read("main.js");
  const pad = read("desenho/prancheta.html");
  // A prancheta tem os dois controles, e o botão acende porque o aplicativo diz que o alvo é a tela.
  assert.match(pad, /<input type="range" id="pad-look-blur" min="0" max="100" step="1" value="0">/);
  assert.match(pad, /<input type="range" id="pad-look-dim" min="0" max="90" step="1" value="0">/);
  assert.match(pad, /'Desfoque e escurecimento da tela'/);
  assert.match(main, /look: olharDoDesenho,\n[^\n]*\n    lookTarget: "screen",/);
  // Cena é uma coisa, quadro é outra: o quadro nasce com o desfoque e o escurecimento da cena que desenha (a que está por
  // cima, ou a da câmera) e depois guarda o dele; o desenho recebe esse padrão para os quadros novos.
  assert.match(main, /const cena = overlay && overlay\.draw \? overlay : scenes\.find\(\(item\) => item\.id === baseSceneId && item\.draw\);\n  return cena \? getSceneLook\(cena\) : null;/);
  assert.match(main, /const padrao = olharDaCenaQueDesenha\(\);\n  const nasceu = desenhando \? desenho\.settleBoardLook\(padrao\) : null;\n  if \(nasceu\) \{\n    olharDoDesenho = getSceneLook\(nasceu\);\n    guardarOlharDepois\(\);/);
  assert.match(main, /lookTarget: "screen",\n    newBoardLook: padrao,/);
  assert.match(main, /guardarOlhar = setTimeout\(\(\) => ajustes\.set\(\{ desenho: olharDoDesenho \}\), 400\);/);
  // O véu existe com o desenho ligado (o do quadro na tela) ou com uma cena que não mexe na câmera (o dela), na tela que
  // recebe o risco.
  assert.match(main, /const porCima = flutuante\.getScenesState\(\)\.overlay;\n  const olhar = desenhando \? olharDoDesenho : porCima \? getSceneLook\(porCima\) : null;\n  veu\.syncSceneVeil\(olhar \? \{ blur: olhar\.blur \/ MAX_BLUR, dim: olhar\.dim \/ 100, display: tela, duration: duracao \} : null\);/);
  // Mexer no controle vale sem espera; o arquivo de ajustes só é escrito quando o controle para.
  // Mexer no controle vale na hora; a troca de quadro traz o desfoque do quadro aos poucos (a tela não pisca).
  assert.match(main, /olharDoDesenho = getSceneLook\(olhar\);\n  sincronizarDesenho\(trocaDeQuadro \? undefined : 0\);\n  guardarOlharDepois\(\);/);
  assert.match(main, /onLookChange: \(olhar, origem\) => mudarOlharDoDesenho\(olhar, Boolean\(origem && origem\.board\)\)/);
  // A prancheta manda o desfoque pendente antes de pedir a troca de quadro: ele é do quadro que sai.
  assert.match(pad, /flushLook\(\);\n        api\.sendDrawingPadEvent\(\{ type: 'board', action \}\);/);
  assert.match(main, /olharDoDesenho = ajustes\.get\(\)\.desenho;/);
  assert.match(main, /desenho\.closeSceneDrawing\(\);\n      veu\.closeSceneVeil\(\);/);
  // O desfoque de verdade é um módulo do Mac, compilado na montagem e levado nos recursos; sem ele vale o vidro fosco.
  assert.ok(existsSync(new URL("nativo/window-blur.mm", app)));
  assert.match(read("build.sh"), /clang\+\+ -bundle -undefined dynamic_lookup [^\n]* -o out\/desfoque\.node nativo\/window-blur\.mm\ncodesign --force -s - out\/desfoque\.node/);
  assert.match(read("empacotar.mjs"), /extraResource: \["out\/captura", "out\/desfoque\.node"\]/);
  assert.match(read("desenho/veu.js"), /const NATIVE_BLUR_FILE = 'desfoque\.node';/);
});

test("as páginas do desenho carregam só o que é do aplicativo, e tudo o que elas pedem tem resposta", () => {
  const layer = read("desenho/camada.html");
  const pad = read("desenho/prancheta.html");
  const bridge = read("desenho/desenho-preload.js");
  const main = read("desenho/desenho.js");
  const scripts = (page) => [...page.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);

  assert.deepEqual(scripts(layer), ["scene-drawing.js"]);
  assert.deepEqual(scripts(pad), ["../camera/recording-scenes.js", "scene-drawing.js"]);
  for (const file of [...scripts(pad), ...[...pad.matchAll(/url\('([^']+\.woff2)'\)/g)].map((m) => m[1])]) {
    assert.ok(existsSync(new URL(`desenho/${file}`, app)), file);
  }
  for (const page of [layer, pad]) {
    assert.doesNotMatch(page, /https?:\/\/(?!www\.w3\.org)/);
    assert.match(page, /Content-Security-Policy" content="default-src 'none'/);
  }
  // O que cada página chama existe na ponte.
  const used = [...layer.matchAll(/electronAPI\.([A-Za-z]+)/g), ...pad.matchAll(/\bapi\.([A-Za-z]+)/g)].map((m) => m[1]);
  assert.equal(new Set(used).size, 13);
  for (const name of used) {
    assert.match(bridge, new RegExp(`\\b${name}:`), `a ponte tem ${name}`);
  }
  // Cada pedido da ponte tem quem responda, e cada aviso que a ponte ouve o aplicativo manda (a imagem avulsa da câmera não veio).
  const asked = [...bridge.matchAll(/ipcRenderer\.(send|invoke)\("(drawing:[A-Za-z]+)"/g)];
  assert.equal(asked.length, 6);
  for (const [, how, channel] of asked) {
    assert.ok(main.includes(`ipcMain.${how === "send" ? "on" : "handle"}('${channel}'`), `o aplicativo responde a ${channel}`);
  }
  const heard = [...bridge.matchAll(/listen\("(drawing:[a-z-]+)"\)/g)].map((m) => m[1]);
  assert.equal(heard.length, 7);
  for (const channel of heard.filter((name) => name !== "drawing:preview-frame")) {
    assert.match(main, new RegExp(`sendTo(?:Layer|Pad)\\('${channel}'`), `o aplicativo manda ${channel}`);
  }
  // A versão montada leva a pasta do desenho.
  assert.doesNotMatch(read("empacotar.mjs"), /\/\^\\\/desenho/);
});

test("a janela de ajustes segue o desenho da tela da câmera do Clacut, e tudo o que ela pede tem resposta", () => {
  const page = read("camera/ajustes.html");
  const bridge = read("camera/ajustes-preload.js");
  const main = read("main.js");

  // A chave, a prévia com as três alças, os seis formatos, os controles deslizantes, as três listas, o tamanho grande e os atalhos.
  assert.match(page, /<input type="checkbox" class="switch" id="rec-enable-bubble" \/>/);
  for (const id of ["handle-radius", "handle-width", "handle-height", "slider-webcam-width", "slider-webcam-height", "slider-webcam-radius", "webcam-border", "webcam-flip", "webcam-resolution", "webcam-large-mode", "btn-webcam-toggle-size", "slider-webcam-large-width", "slider-webcam-large-height", "slider-webcam-large-radius", "camera-shortcut-size", "camera-shortcut-move"]) {
    assert.ok(page.includes(`id="${id}"`), id);
  }
  assert.deepEqual([...page.matchAll(/class="preset-btn" data-value="([a-z0-9-]+)"/g)].map((m) => m[1]), ["circle", "square", "rect-16-9", "rect-4-3", "rect-3-4", "custom"]);
  for (const text of ["Arraste as alças ou use os controles ao lado", "Ao alternar, ir para", "Ver tamanho grande", "Atalhos da câmera", "Alternar o tamanho", "Encostar nos cantos da tela"]) {
    assert.ok(page.includes(text), text);
  }
  // A página não abre a câmera (abrir antes da sala podia prender a câmera da live num formato menor) e nada vem de fora.
  assert.doesNotMatch(page, /getUserMedia|https?:\/\/(?!www\.w3\.org)/);
  assert.match(page, /Content-Security-Policy" content="default-src 'none'/);
  for (const file of [...page.matchAll(/url\('(fontes\/[^']+)'\)/g)].map((m) => m[1]).concat([...page.matchAll(/<script src="([^"]+)"/g)].map((m) => `${m[1]}`))) {
    assert.ok(existsSync(new URL(`camera/${file}`, app)), file);
  }
  assert.ok(existsSync(new URL("camera/fontes/PlusJakartaSans-OFL.txt", app)));
  assert.ok(existsSync(new URL("camera/fontes/JetBrainsMono-OFL.txt", app)));

  // A ponte e o aplicativo: cada pedido da página tem quem responda, e só a janela de ajustes é ouvida.
  for (const name of ["altura", "aoMudar", "guardar", "ler", "ligarCamera", "suspenderAtalhos", "trocarTamanho"]) {
    assert.ok(page.includes(`window.ajustes.${name}`), `a página usa ${name}`);
    assert.match(bridge, new RegExp(`\\b${name}:`), `a ponte tem ${name}`);
  }
  const asked = [...bridge.matchAll(/ipcRenderer\.(?:send|invoke)\("(ajustes:[a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(asked.sort(), ["ajustes:altura", "ajustes:camera", "ajustes:cena", "ajustes:cenas", "ajustes:guardar", "ajustes:ler", "ajustes:lugar", "ajustes:mesa", "ajustes:suspender", "ajustes:tamanho"]);
  for (const channel of asked) {
    assert.match(main, new RegExp(`ipcMain\\.(?:on|handle)\\("${channel}", \\(event[^\\n]*\\n?[^\\n]*fromAjustes\\(event\\)`), `o aplicativo responde a ${channel}`);
  }
  // Com a janela encoberta o quadro da tela não vem: o que mudou segue por temporizador.
  assert.doesNotMatch(page, /requestAnimationFrame\(/);
  // O formato trava a altura no aplicativo, e a chave faz o mesmo que o item do menu.
  assert.match(main, /ajustes\.set\(\{ \.\.\.comFormato\(ajustes\.get\(\), patch\)/);
  assert.match(main, /if \(on === true\) \{\n    abrirCamera\(\);\n  \} else \{\n    flutuante\.close\(\);/);
});

test("o cartão Cenas dos ajustes é o do Clacut: criar, entrar, nome, atalho, câmera, transição, desfoque, escurecer, desenho e posição", () => {
  const page = read("camera/ajustes.html");
  const cenas = read("camera/ajustes-cenas.js");
  const bridge = read("camera/ajustes-preload.js");
  const main = read("main.js");

  for (const id of ["rec-scenes-card", "btn-add-scene", "scene-list", "scene-pad-display", "scene-empty", "scene-shortcut-failed", "scene-aviso"]) {
    assert.ok(page.includes(`id="${id}"`), id);
  }
  assert.match(page, /<script src="ajustes-cenas\.js"><\/script>/);
  // Os mesmos arranjos e transições do Clacut, com os mesmos nomes na tela.
  for (const text of ['["floating", "Flutuante"]', '["placed", "Posição própria"]', '["fullscreen", "Tela cheia"]', '["large", "Tamanho grande"]', '["hidden", "Escondida"]', '["keep", "Não mexer na câmera"]', '["resize", "Encolher e crescer"]', '["fade", "Esmaecer"]', '["cut", "Corte seco"]', "Guardar posição atual", "Definir atalho", "Desenho"]) {
    assert.ok(cenas.includes(text), text);
  }
  // Cada pedido do cartão tem ponte, e a lista de cenas passa pelas regras antes de sair.
  for (const name of ["entrarNaCena", "escolherMesa", "guardarCenas", "lugarDaCena", "suspenderAtalhos"]) {
    assert.ok(cenas.includes(`bridge.${name}(`), `o cartão usa ${name}`);
    assert.match(bridge, new RegExp(`\\b${name}:`), `a ponte tem ${name}`);
  }
  assert.match(cenas, /scenes = api\.normalizeScenes\(scenes, \{ platform: PLATFORM \}\);\n    bridge\.guardarCenas\(scenes\);/);
  // Um atalho de cena não toma o do desenho, nem os da câmera, nem o de outra cena; e os da câmera não tomam o de uma cena.
  assert.match(cenas, /api\.isReservedAccelerator\(accelerator, PLATFORM\) \|\| accelerator === ATALHO_DO_DESENHO/);
  assert.match(cenas, /hooks\.atalhosDaCamera\(\)\.includes\(accelerator\)/);
  assert.match(page, /window\.AjustesCenas\.getShortcutOwner\(accelerator\)/);
  // Com o desenho, o desfoque e o escurecimento da cena continuam acesos: são o padrão de cada quadro que nasce nela.
  assert.doesNotMatch(cenas, /slider\.disabled/);
  assert.match(cenas, /look\.classList\.toggle\("no-camera", scene\.camera === "hidden" && !scene\.draw\);/);
  assert.match(cenas, /look\.title = scene\.draw\n      \? "Com o desenho, este desfoque e este escurecimento são o padrão de cada quadro novo nesta cena\. O que você mudar na prancheta fica guardado naquele quadro\."/);

  // No aplicativo: a lista vale na hora e vai para o arquivo; entrar numa cena abre a câmera quando a cena precisa dela.
  assert.match(main, /const cenas = flutuante\.setScenes\(lista\);\n  clearTimeout\(guardarCenas\);\n  guardarCenas = setTimeout\(\(\) => ajustes\.set\(\{ cenas \}\), 300\);/);
  assert.match(main, /if \(!cena \|\| flutuante\.applyScene\(cena\.id\)\) \{\n    return;\n  \}\n[^\n]*\n  abrirCamera\(\);\n  flutuante\.applySceneWhenReady\(cena\.id\);/);
  assert.match(main, /onSceneShortcut: \(id\) => aplicarCena\(id\),\n    onScenes: \(estado\) => aoMudarCenas\(estado\)/);
  // As cenas guardadas entram depois de o desenho estar pronto (uma cena pode ligar o desenho).
  assert.ok(main.indexOf("flutuante.setScenes(ajustes.get().cenas);") > main.indexOf("desenho.initSceneDrawing({"));
  // A cena liga e desliga o desenho pela regra de camera/cenas-desenho.js; desligado à mão, a cena que só desenha sai.
  assert.match(main, /const ligar = desenhoDasCenas\(estado\);\n  if \(ligar !== null\) \{\n    ligarDesenho\(ligar\);/);
  assert.match(main, /if \(porCima && porCima\.draw\) \{\n      flutuante\.clearOverlayScene\(\);/);
  // A apresentação acabou: a cena por cima sai junto.
  assert.match(main, /desenhando = false;\n[^\n]*\n  flutuante\.clearOverlayScene\(\);\n  flutuante\.close\(\);/);
  // As cenas aparecem no menu Apresentar com o atalho escrito (quem o segura no sistema é a câmera flutuante).
  assert.match(main, /\.\.\.cenas\.scenes\.map\(\(cena\) => \(\{ accelerator: cena\.shortcut \|\| undefined, checked: cena\.id === cenas\.activeSceneId, click: \(\) => aplicarCena\(cena\.id\), label: cena\.name, registerAccelerator: false, type: "checkbox" \}\)\)/);
});

test("o console ganha o botão Apresentação, desenhado pelo aplicativo só na página do console, e só ela é ouvida", () => {
  const preload = read("preload.js");
  const main = read("main.js");

  // O botão é só o ícone e o nome: sem bolinha de "ligado" (vermelha, lia como fora do ar).
  assert.match(preload, /\[icone\(\), el\("span", \{ text: "Apresentação" \}\)\]\);/);
  assert.doesNotMatch(preload, /class: "ponto"|\.ponto \{/);
  // O que está ligado é verde, no painel e no cartão Cenas: vermelho lê como desligado.
  assert.match(preload, /\.cena\[aria-pressed="true"\] \.bolinha \{ border-color: var\(--ligado\); background: var\(--ligado\); \}/);
  assert.match(preload, /\.chave\[aria-checked="true"\] \.trilho \{ background: var\(--ligado\); \}/);
  assert.match(read("camera/ajustes.html"), /\.scene-row\.is-active \.scene-dot \{ border-color: #30a46c; background: #30a46c; \}/);
  // Só no nosso site, na janela de cima, e só na página do console de um webinário.
  assert.match(preload, /const CONSOLE_ORIGIN = "https:\/\/membros\.bunker707\.com\.br";/);
  assert.match(preload, /if \(location\.origin === CONSOLE_ORIGIN && window\.top === window\) \{/);
  assert.match(preload, /if \(!CONSOLE_SALA\.test\(location\.pathname\)\) \{\n      if \(host\) \{\n        host\.remove\(\);/);
  // Um elemento próprio e fechado, com a folha de estilo dele: a página não o alcança, e nada vem de fora.
  assert.match(preload, /raiz = host\.attachShadow\(\{ mode: "closed" \}\);/);
  assert.match(preload, /raiz\.adoptedStyleSheets = \[folha\];/);
  assert.doesNotMatch(preload.slice(preload.indexOf("CONSOLE_ORIGIN"), preload.indexOf("VOICE_ORIGINS")), /innerHTML|executeJavaScript|https?:\/\/(?!membros\.bunker707\.com\.br|www\.w3\.org)/);
  // O que ele oferece: as cenas, a câmera flutuante, o desenho e a entrada dos ajustes.
  for (const text of ['"Apresentação"', '"Câmera flutuante"', '"Desenhar na tela"', "Configurar cenas, câmera e atalhos…", 'pedir("cena", cena.id)', 'pedir("ajustes")']) {
    assert.ok(preload.includes(text), text);
  }
  // No aplicativo: só o quadro principal de uma janela do console, no nosso site e na página do console, é atendido.
  assert.match(main, /frame === event\.sender\.mainFrame && url\.origin === SITE && SALA_DO_CONSOLE\.test\(url\.pathname\)/);
  assert.match(main, /ipcMain\.handle\("apresentacao:estado", \(event\) => \(doConsole\(event\) \? dadosDoConsole\(\) : null\)\);/);
  assert.match(main, /ipcMain\.on\("apresentacao:pedir", \(event, pedido, valor\) => \{\n  if \(!doConsole\(event\)\) \{\n    return;/);
  // O mesmo endereço nos dois lados.
  const sala = /\^\\\/admin\\\/comunicacao\\\/webinarios\\\/\[\^\/\]\+\\\/sala\\\/\?\$/;
  assert.match(preload, sala);
  assert.match(main, sala);
  // O botão acompanha o que muda (a cena, a câmera, o desenho): o aplicativo avisa junto com o menu.
  assert.match(main, /avisarAjustes\(\);\n  avisarConsoles\(\);/);
});

test("a versão montada leva a pasta da câmera e deixa os testes de fora", () => {
  const pack = read("empacotar.mjs");
  assert.match(pack, /\/\^\\\/testes\//);
  assert.doesNotMatch(pack, /\/\^\\\/camera/);
  for (const file of ["flutuante.js", "janela.html", "janela-preload.js", "ajustes.html", "ajustes-preload.js", "ajustes.js", "camera-config.js", "fontes/plus-jakarta-sans-latin-wght-normal.woff2", "fontes/jetbrains-mono-latin-wght-normal.woff2"]) {
    assert.ok(existsSync(new URL(`camera/${file}`, app)), file);
  }
});

test("o atraso e o corte do microfone: o aplicativo manda a conta e os números, a sala aplica só na voz, e os Ajustes guardam", () => {
  const main = read("main.js");
  const preload = read("preload.js");
  const page = read("camera/ajustes.html");
  // O texto da conta e os dois números só saem para uma página de confiança.
  for (const channel of ["fonte:efeitos", "fonte:ajustes"]) {
    assert.match(main, new RegExp(`ipcMain\\.handle\\("${channel}", \\(event\\) => \\(event\\.senderFrame && trusted\\(event\\.senderFrame\\.url\\) \\?`), channel);
    assert.match(preload, new RegExp(`ipcRenderer\\.invoke\\("${channel}"\\)`), channel);
  }
  assert.match(main, /criarEfeitos\.toString\(\)/);
  // O atraso só vale com a câmera flutuante aberta; abrir, fechar ou mexer nos ajustes avisa a sala.
  assert.match(main, /atraso: flutuante\.isOpen\(\) \? som\.atraso \/ 1000 : 0, corte: CORTES\[som\.corte\] \|\| 0/);
  assert.match(main, /sendTo\("voz", "fonte:ajustes", somDaVoz\(\)\)/);
  assert.match(main, /avisarAjustes\(\);\n      \/\/ A camera flutuante abriu ou fechou: o atraso do microfone entra ou sai\.\n      avisarSom\(\);/);
  assert.match(main, /if \(patch\.som && !patch\.camera && !patch\.formato && !patch\.atalhos\) \{\n    ajustes\.set\(\{ som: patch\.som \}\);\n    avisarSom\(\);/);
  // Na sala: a conta entra só na fila do microfone, e os dois números chegam por parâmetros da fila.
  assert.match(preload, /if \(kind === "voz"\) \{ try \{ efeitos = String\(\(await window\.bunkerFontes\.efeitos\(\)\) \|\| ""\); \} catch \{ efeitos = ""; \} \}/);
  assert.match(preload, /this\.fx = criarEfeitos && this\.channels === 1 \? criarEfeitos\(sampleRate\) : null;/);
  for (const name of ["atraso", "corte"]) {
    assert.match(preload, new RegExp(`\\{ name: "${name}", defaultValue: 0,`), name);
    assert.match(preload, new RegExp(`node\\.parameters\\.get\\("${name}"\\)\\.value = `), name);
  }
  assert.match(preload, /window\.bunkerFontes\.aoAjustar\(ajustar\);\n        window\.bunkerFontes\.ajustes\(\)\.then\(ajustar\)/);
  // Nos Ajustes: o cartão, o controle do atraso, a lista do corte, e o que muda segue sem a câmera junto.
  for (const text of ["Som do microfone", "Atraso do som com a câmera flutuante", "Corte do som fraco", "Só entra com a câmera flutuante aberta"]) {
    assert.ok(page.includes(text), text);
  }
  assert.match(page, /<input type="range" id="slider-voice-delay" min="0" max="300" step="10" value="0" \/>/);
  assert.match(page, /<span id="val-voice-delay">Sem atraso<\/span>/);
  assert.deepEqual([...page.matchAll(/<option value="(desligado|leve|medio|forte)">/g)].map((m) => m[1]), ["desligado", "leve", "medio", "forte"]);
  assert.match(page, /const patch = \{ som: pendingSom \};/);
  // A versão montada leva a pasta do som.
  assert.doesNotMatch(read("empacotar.mjs"), /\/\^\\\/som/);
  assert.ok(existsSync(new URL("som/voz-efeitos.js", app)));
});

test("o microfone: direto do aparelho, limpo pelo Isolamento de Som da Apple em duas passagens, sem a captura de voz das chamadas", () => {
  const swift = read("nativo/captura.swift");
  const main = read("main.js");
  // A captura de voz das chamadas saiu: entregava a voz uns 11 dB mais alta, estourando (medido em 04/12/2026).
  assert.doesNotMatch(swift, /\.setVoiceProcessingEnabled\(|isVoiceProcessingAGCEnabled|activeMicrophoneMode/);
  // O Isolamento de Som, no tipo Voz, por inteiro (100%), duas passagens em série.
  assert.match(swift, /let ISOLATION_PASSES = 2\n/);
  assert.match(swift, /componentSubType: kAudioUnitSubType_AUSoundIsolation, componentManufacturer: kAudioUnitManufacturer_Apple/);
  assert.match(swift, /kAUSoundIsolationParam_SoundToIsolate, kAudioUnitScope_Global, 0, AudioUnitParameterValue\(kAUSoundIsolationSoundType_Voice\), 0\)/);
  assert.match(swift, /kAUSoundIsolationParam_WetDryMixPercent, kAudioUnitScope_Global, 0, 100, 0\)/);
  assert.match(swift, /for _ in 0\.\.<ISOLATION_PASSES \{ if let stage = isolationStage\(format: mono\) \{ stages\.append\(stage\) \} \}/);
  // Pela interface clássica: o retorno de entrada e o AudioUnitRender em pedaços de até 480 quadros.
  assert.match(swift, /kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &callback/);
  assert.match(swift, /let count = min\(480, total - offset\)/);
  assert.match(swift, /AudioUnitRender\(stage\.unit, &flags, &stamp, 0, UInt32\(count\), stage\.out\.mutableAudioBufferList\)/);
  // Sem as duas passagens o som vai direto, e uma passagem que falha deixa aquele pedaço direto (nunca um buraco).
  assert.match(swift, /if stages\.count < ISOLATION_PASSES \{\n[^\n]*AudioComponentInstanceDispose\(stage\.unit\) \}\n\s*stages = \[\]\n/);
  assert.match(swift, /voiceMode = stages\.isEmpty \? "direto" : "isolado"\n  say\("pronto/);
  assert.match(swift, /else \{ current = raw; break \}/);
  // O aplicativo lê o modo que a captura conta, mostra no menu e avisa quando ficou sem a limpeza.
  assert.match(swift, /say\("modo \\\(voiceMode\)"\)/);
  assert.match(main, /matchAll\(\/\^modo \(isolado\|direto\|fechado\)\\s\*\$\/gm\)/);
  assert.match(read("pagina/prova.html"), /O aplicativo limpa o microfone sozinho, com o Isolamento de Som do Mac/);
});

test("o microfone escuta no formato do próprio aparelho e religa sozinho quando o Mac muda o som (a live ficou sem voz com o fone Bluetooth)", () => {
  const swift = read("nativo/captura.swift");
  const start = swift.match(/^func startVoice\(\) \{\n[\s\S]*?\n\}$/m)[0];
  // O formato vem do aparelho de entrada, nunca do que o motor guardou antes da troca (era o da saída: 44,1 kHz do fone
  // Bluetooth contra 48 kHz do Fifine, e o Mac recusava a escuta).
  assert.doesNotMatch(swift, /input\.outputFormat\(forBus: 0\)/);
  assert.match(start, /let hardware = input\.inputFormat\(forBus: 0\)/);
  assert.match(start, /sampleRate: hardware\.sampleRate, channels: hardware\.channelCount/);
  // Antes de escutar de novo, o motor para e a escuta anterior sai.
  assert.ok(start.indexOf("engine.stop()") < start.indexOf("input.installTap("));
  assert.ok(start.indexOf("input.removeTap(onBus: 0)") < start.indexOf("input.installTap("));
  // A limpeza é refeita quando o ritmo do aparelho muda.
  assert.match(start, /if stagesRate != hardware\.sampleRate \{/);
  // Trocar de aparelho só quando a entrada está em outro: trocar de novo avisaria outra mudança, sem fim.
  assert.match(swift, /if currentDevice\(unit\) == device \{ return \}/);
  // Religa quando o Mac muda o som, quando o motor para e quando o microfone passa 3 s sem entregar nada.
  assert.match(swift, /forName: \.AVAudioEngineConfigurationChange, object: engine, queue: \.main\) \{ _ in\n\s*scheduleRestart\(/);
  assert.match(swift, /t - lastAudioAt > 3/);
  assert.match(start, /lastAudioAt = now\(\)/);
  // Sem som, o menu diz "fechado", nunca "isolado" com a live muda.
  assert.match(swift, /voiceMode = "fechado"\n\s*scheduleRestart\("sem som"\)/);
  // Uma religada por vez, e devagar se já religou há pouco.
  assert.match(swift, /if restartPending \{ return \}\n  restartPending = true/);
  assert.match(swift, /let delay = now\(\) - lastRestart < 3 \? 3\.0 : 0\.3/);
  // Não liga a captura só uma vez e para: a vigia começa junto.
  assert.match(swift, /startVoice\(\)\n  watchVoice\(\)/);
});

test("ao fechar o console, o aviso das cenas não vai para a página que já sumiu (o aplicativo caía com Object has been destroyed)", () => {
  const main = read("main.js");
  const viva = main.match(/^const janelaViva = .*$/m)[0];
  const avisar = main.match(/^function avisarConsoles\(\) \{\n[\s\S]*?\n\}$/m)[0];
  const janela = (paginaSumiu) => {
    const recebidos = [];
    return {
      recebidos,
      isDestroyed: () => false,
      webContents: {
        isDestroyed: () => paginaSumiu,
        send: (canal, dados) => {
          if (paginaSumiu) throw new TypeError("Object has been destroyed");
          recebidos.push([canal, dados]);
        }
      }
    };
  };
  const fechando = janela(true);
  const aberta = janela(false);
  const rodar = new Function("consoles", "dadosDoConsole", `${viva}\n${avisar}\navisarConsoles();\nreturn janelaViva;`);

  const janelaViva = rodar(new Set([fechando, aberta]), () => ({ camera: false }));
  assert.deepEqual(aberta.recebidos, [["apresentacao:estado", { camera: false }]]);
  assert.equal(janelaViva(fechando), false);
  assert.equal(janelaViva(null), false);
  assert.equal(janelaViva(aberta), true);
  // Os outros envios do processo principal tambem conferem a pagina, nao so a janela.
  assert.doesNotMatch(main, /if \(!win\.isDestroyed\(\)\) \{\n\s+win\.webContents\./);
  assert.doesNotMatch(main, /ajustesWin && !ajustesWin\.isDestroyed\(\)\) \{\n\s+ajustesWin\.webContents\.send/);
});
