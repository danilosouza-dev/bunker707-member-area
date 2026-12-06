// Live Bunker707 (docs/30 D145): o console das lives numa janela propria, para quem apresenta no Mac. O microfone vem da
// proprio aparelho, limpo pelo Isolamento de Som da Apple em duas passagens (nativo/captura.swift); o resto e o
// mesmo site, sem copia: a mesma conta, os mesmos dados. A camera e a tela continuam pelo motor da pagina.
// A apresentacao (camera/): com a tela inteira compartilhada, a camera pode sair da fileira da sala e flutuar por cima da
// tela, numa janela do aplicativo que quem assiste ve junto com a tela (trazida do Clacut, commit 3283423).
// O desenho na tela (desenho/): o risco feito na mesa digitalizadora aparece numa camada transparente por cima da tela
// compartilhada, e quem assiste ve junto com a tela (trazido do Clacut, commit 3283423).
// As cenas (camera/flutuante.js e camera/recording-scenes.js, do Clacut, commit 3283423): arranjos da camera flutuante com
// atalho proprio (pequena, em tela cheia, escondida, numa posicao propria), o desfoque, o escurecimento e o desenho. A
// pessoa cria quantas quiser nos Ajustes da apresentacao e troca de cena pelo atalho, de qualquer programa.
const { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, screen, session, shell, systemPreferences } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const SITE = "https://membros.bunker707.com.br";
const START = `${SITE}/admin/comunicacao/webinarios`;
const ORIGINS = new Set([SITE, "https://meet.bunker707.com.br"]);
// O endereco como o motor o escreve (o espaco de "Live Bunker707.app" vira %20).
const PROVA = pathToFileURL(path.join(__dirname, "pagina", "prova.html")).href;
// A janela da camera flutuante: um arquivo do aplicativo que abre a camera (o endereco vem com os ajustes depois do "?").
const CAMERA = pathToFileURL(path.join(__dirname, "camera", "janela.html")).href;
// As duas janelas do desenho na tela: a camada (por cima da tela compartilhada) e a prancheta (na mesa digitalizadora).
const CAMADA = pathToFileURL(path.join(__dirname, "desenho", "camada.html")).href;
const PRANCHETA = pathToFileURL(path.join(__dirname, "desenho", "prancheta.html")).href;
const flutuante = require("./camera/flutuante");
const desenho = require("./desenho/desenho");
const veu = require("./desenho/veu");
const { formatAccelerator, getSceneLook, MAX_BLUR } = require("./camera/recording-scenes");
const { comFormato, createAjustesStore } = require("./camera/ajustes");
const { criarDesenhoDasCenas } = require("./camera/cenas-desenho");
const { CORTES, criarEfeitos } = require("./som/voz-efeitos");
const MEDIA = new Set(["media", "display-capture", "fullscreen", "clipboard-sanitized-write", "notifications"]);

function trusted(url) {
  try {
    if (url === PROVA || url === CAMADA || url === PRANCHETA || String(url).split("?")[0] === CAMERA) {
      return true;
    }
    return ORIGINS.has(new URL(url).origin);
  } catch {
    return false;
  }
}

// As janelas do console (e a do teste do microfone). Fechada a ultima, a camera flutuante e os ajustes fecham junto.
const consoles = new Set();

// A janela que ainda aceita mensagens. Ao fechar, a pagina some antes da janela: mandar algo nesse meio-tempo derrubava o
// aplicativo com "Object has been destroyed" (visto ao encerrar a sessao no console, 05/12/2026).
const janelaViva = (win) => Boolean(win && !win.isDestroyed() && !win.webContents.isDestroyed());

function open(url) {
  const win = new BrowserWindow({ width: 1440, height: 900, backgroundColor: "#0b0b0c", title: "Live Bunker707", webPreferences: { autoplayPolicy: "no-user-gesture-required", contextIsolation: true, nodeIntegrationInSubFrames: true, preload: path.join(__dirname, "preload.js"), sandbox: true } });
  win.loadURL(url);
  win.on("page-title-updated", (event) => event.preventDefault());
  // Link de fora do site abre no navegador do dia a dia.
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (trusted(target)) {
      return { action: "allow" };
    }
    shell.openExternal(target);
    return { action: "deny" };
  });
  consoles.add(win);
  win.webContents.on("did-finish-load", () => avisarMicrofone());
  win.on("closed", () => {
    consoles.delete(win);
    if (!consoles.size) {
      encerrarSessao();
      // As janelas do desenho ficam guardadas (escondidas) entre um uso e outro: aqui elas fecham, com os quadros.
      desenho.closeSceneDrawing();
      veu.closeSceneVeil();
      if (ajustesWin && !ajustesWin.isDestroyed()) {
        ajustesWin.close();
      }
    }
  });
  return win;
}

/* As capturas nativas (nativo/captura.swift): a voz e o som do computador, um processo de cada, enquanto alguma pagina ouvir. */
const sources = { som: { arg: "", listeners: new Set(), proc: null }, voz: { arg: "", listeners: new Set(), proc: null } };

function captureBinary() {
  return app.isPackaged ? path.join(process.resourcesPath, "captura") : path.join(__dirname, "out", "captura");
}

function sendTo(kind, channel, payload) {
  for (const frame of sources[kind].listeners) {
    try {
      frame.send(channel, kind, payload);
    } catch {
      sources[kind].listeners.delete(frame);
    }
  }
}

function stopSource(kind) {
  const source = sources[kind];
  if (source.proc) {
    source.proc.stdin.end();
    source.proc.kill();
    source.proc = null;
    if (kind === "voz") {
      notarModoDoMicrofone("modo fechado");
    }
  }
}

/* A limpeza do microfone, que a captura de voz conta de 2 em 2 s: "isolado" (o Isolamento de Som da Apple em duas
   passagens, nativo/captura.swift) ou "direto" (o Mac nao entregou o isolamento e o som vai sem limpeza). O modo do
   microfone da barra de menus do Mac (Isolamento de Voz) nao vale mais aqui. O aplicativo mostra qual esta valendo (menu
   Apresentar) e avisa na janela do console quando o microfone esta sem a limpeza. */
let modoDoMicrofone = null; // null = o microfone esta fechado

function notarModoDoMicrofone(text) {
  // Varias linhas podem chegar juntas: vale o ultimo "modo".
  const found = [...String(text).matchAll(/^modo (isolado|direto|fechado)\s*$/gm)].pop();
  if (!found) {
    return;
  }
  const next = found[1] === "fechado" ? null : found[1];
  if (next === modoDoMicrofone) {
    return;
  }
  modoDoMicrofone = next;
  montarMenu();
  avisarMicrofone();
}

/** A faixa de aviso no alto da janela do console; some sozinha quando a limpeza do microfone volta. */
function avisarMicrofone() {
  const text = modoDoMicrofone === "direto" ? "O microfone está sem a limpeza de ruído: este Mac não entregou o Isolamento de Som (ele pede o macOS 13 ou mais novo). O som vai direto do microfone, com o ruído do ambiente." : "";
  const banner = function (message) {
    const id = "bunker-live-aviso-microfone";
    const old = document.getElementById(id);
    if (old) {
      old.remove();
    }
    if (!message || window.__bunkerAvisoMicrofoneFechado === message) {
      if (!message) {
        window.__bunkerAvisoMicrofoneFechado = "";
      }
      return;
    }
    const box = document.createElement("div");
    box.id = id;
    box.setAttribute("role", "status");
    box.style.cssText = "position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:720px;display:flex;gap:12px;align-items:center;padding:10px 14px;border-radius:10px;background:#3a2a05;border:1px solid #d9a400;color:#ffe9a6;font:14px/1.35 -apple-system,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45)";
    const span = document.createElement("span");
    span.textContent = message;
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Fechar";
    close.style.cssText = "flex:none;font:600 13px -apple-system,sans-serif;padding:6px 10px;border-radius:8px;border:0;background:#d9a400;color:#1b1400;cursor:pointer";
    close.onclick = () => {
      window.__bunkerAvisoMicrofoneFechado = message;
      box.remove();
    };
    box.append(span, close);
    document.documentElement.append(box);
  };
  for (const win of consoles) {
    if (janelaViva(win)) {
      win.webContents.executeJavaScript(`(${banner})(${JSON.stringify(text)})`).catch(() => {});
    }
  }
}

function startSource(kind, name) {
  const source = sources[kind];
  // O microfone sem o "Padrão - " e o "(3142:a008)" que o navegador acrescenta ao nome.
  const arg = kind === "voz" ? String(name || "").replace(/^(Padrão|Default) - /, "").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "").slice(0, 120) : "";
  if (source.proc && source.arg === arg) {
    return;
  }
  stopSource(kind);
  source.arg = arg;
  const proc = spawn(captureBinary(), kind === "voz" ? ["voz", arg] : ["som"], { stdio: ["pipe", "pipe", "pipe"] });
  source.proc = proc;
  const frameBytes = 4 * (kind === "som" ? 2 : 1);
  let rest = Buffer.alloc(0);
  proc.stdout.on("data", (data) => {
    const all = rest.length ? Buffer.concat([rest, data]) : data;
    const usable = all.length - (all.length % frameBytes);
    rest = all.subarray(usable);
    if (usable) {
      sendTo(kind, "fonte:dados", all.buffer.slice(all.byteOffset, all.byteOffset + usable));
    }
  });
  proc.stderr.on("data", (data) => {
    const text = String(data).trim();
    sendTo(kind, "fonte:aviso", text);
    if (kind === "voz" && source.proc === proc) {
      notarModoDoMicrofone(text);
    }
  });
  proc.on("exit", () => {
    if (source.proc === proc) {
      source.proc = null;
      if (kind === "voz") {
        notarModoDoMicrofone("modo fechado");
      }
    }
  });
}

function forgetFrame(frame) {
  for (const kind of Object.keys(sources)) {
    if (sources[kind].listeners.delete(frame) && !sources[kind].listeners.size) {
      stopSource(kind);
    }
  }
}

ipcMain.on("fonte:abrir", (event, kind, name) => {
  if (!sources[kind] || !event.senderFrame || !trusted(event.senderFrame.url)) {
    return;
  }
  sources[kind].listeners.add(event.senderFrame);
  startSource(kind, name);
});
ipcMain.on("fonte:fechar", (event, kind) => {
  if (!sources[kind]) {
    return;
  }
  sources[kind].listeners.delete(event.senderFrame);
  if (!sources[kind].listeners.size) {
    stopSource(kind);
  }
});
app.on("web-contents-created", (_event, contents) => {
  contents.on("destroyed", () => {
    for (const kind of Object.keys(sources)) {
      for (const frame of [...sources[kind].listeners]) {
        let gone = true;
        try {
          gone = frame.isDestroyed?.() || frame.detached;
        } catch {
          gone = true;
        }
        if (gone) {
          forgetFrame(frame);
        }
      }
    }
  });
});

/* O atraso e o corte do microfone (som/voz-efeitos.js). A conta roda na pagina, dentro da fila do som: o aplicativo manda
   o texto da funcao uma vez e, a cada mudanca, os dois numeros. O atraso so vale com a camera flutuante aberta: e quando
   a imagem da camera viaja dentro da tela e chega depois da voz. */
function somDaVoz() {
  const som = ajustes ? ajustes.get().som : null;
  return som ? { atraso: flutuante.isOpen() ? som.atraso / 1000 : 0, corte: CORTES[som.corte] || 0 } : { atraso: 0, corte: 0 };
}

function avisarSom() {
  sendTo("voz", "fonte:ajustes", somDaVoz());
}

ipcMain.handle("fonte:efeitos", (event) => (event.senderFrame && trusted(event.senderFrame.url) ? criarEfeitos.toString() : ""));
ipcMain.handle("fonte:ajustes", (event) => (event.senderFrame && trusted(event.senderFrame.url) ? somDaVoz() : null));

/* O seletor de tela do aplicativo (pagina/tela.html): a tela ou a janela, e o som do computador. */
let soundChosen = false;
ipcMain.handle("tela:som", () => soundChosen);

function pickScreen(parent) {
  return new Promise((resolve) => {
    const picker = new BrowserWindow({
      backgroundColor: "#151517",
      height: 620,
      minimizable: false,
      modal: Boolean(parent),
      parent: parent || undefined,
      resizable: false,
      title: "Compartilhar a tela",
      webPreferences: { contextIsolation: true, preload: path.join(__dirname, "pagina", "tela-preload.js"), sandbox: true },
      width: 820
    });
    let answered = false;
    const answer = (value) => {
      if (answered) {
        return;
      }
      answered = true;
      ipcMain.removeHandler("tela:fontes");
      ipcMain.removeAllListeners("tela:escolha");
      resolve(value);
      if (!picker.isDestroyed()) {
        picker.close();
      }
    };
    ipcMain.removeHandler("tela:fontes");
    ipcMain.handle("tela:fontes", async () => {
      // Sem a permissao de Gravacao de tela o Mac nao lista nada: o seletor mostra o caminho dos Ajustes.
      // Pedir a lista e o que faz o Mac perguntar pela permissao (a consulta "tem permissao?" diz nao antes da pergunta).
      try {
        const list = await desktopCapturer.getSources({ fetchWindowIcons: false, thumbnailSize: { height: 180, width: 320 }, types: ["screen", "window"] });
        if (!list.length) {
          return { semPermissao: true };
        }
        return { fontes: list.filter((s) => !s.name.startsWith("Live Bunker707")).map((s) => ({ id: s.id, name: s.name, screen: s.id.startsWith("screen:"), thumb: s.thumbnail.toDataURL() })), mostrarCamera: ajustes.get().mostrarCamera };
      } catch {
        return { semPermissao: true };
      }
    });
    ipcMain.removeAllListeners("tela:ajustes");
    ipcMain.on("tela:ajustes", () => shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"));
    ipcMain.on("tela:escolha", (_event, id, sound, camera) => answer(id ? { camera: Boolean(camera), id, sound: Boolean(sound) } : null));
    picker.on("closed", () => answer(null));
    picker.loadFile(path.join(__dirname, "pagina", "tela.html"));
  });
}

/* A apresentacao: a tela compartilhada agora e a camera flutuante por cima dela.
   - O seletor de tela diz o que foi escolhido (`pendente`); a pagina da sala avisa quando a tela comecou e quando parou
     (preload.js), e ai existe uma `sessao`.
   - Com a tela inteira compartilhada, a camera flutuante pode abrir (pela opcao do seletor ou pelo menu Apresentar): a
     camera da sala e desligada antes, e religada quando a flutuante fecha, se estava ligada.
   - Fora disso, o menu abre a flutuante como previa (so quem apresenta ve), para acertar o tamanho e o lugar antes da
     live; a camera da sala nao e tocada. */
let ajustes = null; // o arquivo de ajustes (camera/ajustes.js)
let ajustesWin = null;
let pendente = null; // { camera, displayId, screen }: a escolha do seletor, ate a pagina avisar que a tela comecou
let sessao = null; // { frame, display, screen, cameraLabel }: a tela compartilhada agora
let salaFrame = null; // o quadro da sala cuja camera foi desligada para a flutuante, a religar

function sameFrame(a, b) {
  try {
    return Boolean(a && b) && a.processId === b.processId && a.routingId === b.routingId;
  } catch {
    return false;
  }
}

function frameGone(frame) {
  try {
    return !frame || frame.isDestroyed() || frame.detached;
  } catch {
    return true;
  }
}

function pedirSala(frame, what, value) {
  try {
    if (!frameGone(frame)) {
      frame.send("apresentacao:sala", what, value);
    }
  } catch {
    /* a sala ja saiu */
  }
}

const naLive = () => Boolean(sessao && sessao.screen);

/** A camera que a flutuante abre: a da sala agora; na previa, a da ultima live. */
function nomeDaCamera() {
  return (naLive() && sessao.cameraLabel) || ajustes.get().ultimaCamera;
}

function abrirCamera() {
  const atual = ajustes.get();
  const display = naLive() ? sessao.display : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  flutuante.setShortcuts(atual.atalhos);
  flutuante.open({ ...atual.camera, label: nomeDaCamera() }, { display, position: atual.posicao });
  if (naLive()) {
    salaFrame = sessao.frame;
    pedirSala(salaFrame, "camera", false);
  }
}

function encerrarSessao() {
  sessao = null;
  pendente = null;
  // A tela parou de ser compartilhada: o desenho sai da tela (os quadros ficam guardados ate o aplicativo fechar).
  desenhando = false;
  // A cena que estava por cima (o desenho ou o veu sobre a tela) sai junto com a apresentacao.
  flutuante.clearOverlayScene();
  flutuante.close();
  sincronizarDesenho();
  montarMenu();
}

/* O desenho na tela (desenho/desenho.js). Ligado, abre a camada transparente por cima da tela compartilhada (o risco que
   quem assiste ve) e a prancheta na mesa digitalizadora, ou em outra tela que nao a compartilhada (as ferramentas, que so
   quem apresenta ve). Liga e desliga pelo menu Apresentar e pelo atalho, que vale de qualquer programa enquanto a tela esta
   compartilhada, a camera flutuante esta aberta ou o desenho esta ligado. Fora da live, vale como previa: so quem apresenta
   ve. Desligar esconde e guarda os quadros; eles vao embora quando a ultima janela do console fecha. */
const ATALHO_DO_DESENHO = "Control+Shift+D";
let desenhando = false;
let telaDoDesenho = null; // a tela que recebe o risco fora da live (na live e a compartilhada)
let atalhoDoDesenho = ""; // o atalho que entrou no sistema ("" = fora dele, ou outro programa ja usa)
let atalhosSuspensos = false; // a janela de ajustes esta gravando um atalho
// O desfoque (0 a 100) e o escurecimento (0 a 90%) da tela por baixo do desenho, mexidos na prancheta. Valem enquanto o
// desenho esta ligado e ficam guardados nos ajustes para a proxima vez.
let olharDoDesenho = { blur: 0, dim: 0 };
let guardarOlhar = null;

/**
 * O desfoque e o escurecimento da cena que desenha (a que esta por cima, ou a da camera): o padrao do quadro que nasce
 * nela. Sem cena pedindo o desenho, null.
 */
function olharDaCenaQueDesenha() {
  const { baseSceneId, overlay, scenes } = flutuante.getScenesState();
  const cena = overlay && overlay.draw ? overlay : scenes.find((item) => item.id === baseSceneId && item.draw);
  return cena ? getSceneLook(cena) : null;
}

function guardarOlharDepois() {
  clearTimeout(guardarOlhar);
  guardarOlhar = setTimeout(() => ajustes.set({ desenho: olharDoDesenho }), 400);
}

/** @param {number} [duracao] - em quanto tempo o veu chega ao desfoque novo (sem valor, a passagem suave de fabrica) */
function sincronizarDesenho(duracao) {
  if (!app.isReady()) {
    return;
  }
  // Cena e uma coisa, quadro e outra: o quadro nasce com o desfoque e o escurecimento da cena em que aparece pela primeira
  // vez, e dali em diante guarda o dele (o que for mudado na prancheta), mesmo saindo da cena e voltando.
  const padrao = olharDaCenaQueDesenha();
  const nasceu = desenhando ? desenho.settleBoardLook(padrao) : null;
  if (nasceu) {
    olharDoDesenho = getSceneLook(nasceu);
    guardarOlharDepois();
  }
  const lugar = flutuante.getPlacement();
  // A tela que recebe o risco e o veu: na live, a compartilhada; fora dela, a do desenho e, sem desenho, a da camera.
  const tela = (naLive() ? sessao.display : desenhando ? telaDoDesenho : lugar ? screen.getDisplayMatching(lugar.bounds) : telaDoDesenho) || screen.getPrimaryDisplay();
  desenho.syncSceneDrawing({
    cameraBounds: lugar ? lugar.bounds : null,
    enabled: desenhando,
    fullscreen: Boolean(lugar && lugar.fullscreen),
    look: olharDoDesenho,
    // O desfoque e o escurecimento da prancheta valem para a tela inteira (no Clacut, o de uma cena que nao mexe na camera).
    lookTarget: "screen",
    newBoardLook: padrao,
    radiusPercent: lugar ? lugar.radiusPercent : 0,
    referenceBounds: tela.bounds
  });
  // O veu fica por cima da tela (e da camera flutuante) e por baixo do risco: o desenho se destaca. Com o desenho ligado,
  // vale o desfoque e o escurecimento do quadro na tela (cada quadro tem os dele). Sem o desenho, os de uma cena que nao
  // mexe na camera (no Clacut, syncSceneVeilState): ela desfoca e escurece a tela inteira.
  const porCima = flutuante.getScenesState().overlay;
  const olhar = desenhando ? olharDoDesenho : porCima ? getSceneLook(porCima) : null;
  veu.syncSceneVeil(olhar ? { blur: olhar.blur / MAX_BLUR, dim: olhar.dim / 100, display: tela, duration: duracao } : null);
}

/**
 * A prancheta mexeu no desfoque ou no escurecimento (vale na hora), ou o quadro na tela mudou e trouxe os dele (aos
 * poucos, para a tela nao piscar). Vai para os ajustes quando o controle para: o aplicativo abre com os ultimos usados.
 */
function mudarOlharDoDesenho(olhar, trocaDeQuadro) {
  olharDoDesenho = getSceneLook(olhar);
  sincronizarDesenho(trocaDeQuadro ? undefined : 0);
  guardarOlharDepois();
}

function ligarDesenho(on) {
  if (on === desenhando) {
    return;
  }
  if (on) {
    const camera = flutuante.getBounds();
    const tela = naLive() ? sessao.display : camera ? screen.getDisplayMatching(camera) : screen.getPrimaryDisplay();
    // As ferramentas nunca abrem na tela que recebe o risco: apareceriam para quem assiste.
    if (!desenho.hasDrawingPadDisplay(tela.bounds)) {
      const aviso = { buttons: ["Entendi"], detail: "As ferramentas de desenho abrem na mesa digitalizadora (ou numa segunda tela), e o risco aparece na tela compartilhada. Com uma tela só, as ferramentas apareceriam para quem assiste.", message: "Ligue a mesa digitalizadora para desenhar", type: "info" };
      const pai = [...consoles][0];
      (pai ? dialog.showMessageBox(pai, aviso) : dialog.showMessageBox(aviso)).catch(() => {});
      montarMenu();
      return;
    }
    telaDoDesenho = tela;
  }
  desenhando = on;
  if (!on) {
    // Desligado a mao (pelo menu ou pelo atalho): a cena que so desenha sai junto, e o atalho dela volta a entrar nela.
    const porCima = flutuante.getScenesState().overlay;
    if (porCima && porCima.draw) {
      flutuante.clearOverlayScene();
    }
  }
  sincronizarDesenho();
  montarMenu();
}

/* As cenas. Quem guarda a lista e troca a camera e camera/flutuante.js; aqui o aplicativo abre a camera quando a cena
   precisa dela, liga e desliga o desenho que a cena pede e mostra as cenas no menu, nos ajustes e no console. */
const desenhoDasCenas = criarDesenhoDasCenas();
let guardarCenas = null;

function aplicarCena(id) {
  const cena = flutuante.getScenesState().scenes.find((item) => item.id === id);
  if (!cena || flutuante.applyScene(cena.id)) {
    return;
  }
  // A cena mexe na camera e a camera esta fechada: a camera abre e a cena entra quando ela estiver pronta.
  abrirCamera();
  flutuante.applySceneWhenReady(cena.id);
}

/** A cena em uso mudou (ou a lista, ou os atalhos): o desenho acompanha o que a cena pede. */
function aoMudarCenas(estado) {
  // Entrar numa cena que desenha liga o desenho; sair dela desliga. Sem cena pedindo, o desenho fica como a pessoa deixou
  // pelo menu ou pelo atalho (camera/cenas-desenho.js).
  const ligar = desenhoDasCenas(estado);
  if (ligar !== null) {
    ligarDesenho(ligar);
    // Sem a mesa ligada o desenho nao entra: a cena que so desenha sai junto.
    if (ligar && !desenhando && estado.overlay && estado.overlay.draw) {
      flutuante.clearOverlayScene();
    }
  }
  sincronizarDesenho();
  montarMenu();
}

/** A lista de cenas mudou nos ajustes: vale na hora e vai para o arquivo quando a pessoa para de mexer. */
function mudarCenas(lista) {
  const cenas = flutuante.setScenes(lista);
  clearTimeout(guardarCenas);
  guardarCenas = setTimeout(() => ajustes.set({ cenas }), 300);
}

/* A saida de emergencia da trava da tela de tras: enquanto a trava segura os cliques, a tecla Esc a solta, de qualquer
   programa. Fora disso a tecla continua dos outros programas. */
let escDaTrava = false;
function acertarEscDaTrava() {
  const quer = desenho.isSceneScreenLocked();
  if (quer && !escDaTrava) {
    try {
      escDaTrava = globalShortcut.register("Escape", () => desenho.unlockSceneScreen());
    } catch (error) {
      console.warn("[desenho] Falha ao registrar o Esc da trava:", error.message);
    }
  } else if (!quer && escDaTrava) {
    globalShortcut.unregister("Escape");
    escDaTrava = false;
  }
}

/**
 * O atalho do desenho e os das cenas entram no sistema so enquanto ha o que apresentar (a tela compartilhada, a camera
 * flutuante aberta, o desenho ligado) ou com os ajustes abertos, para experimentar; fora disso as combinacoes continuam
 * dos outros programas (o Clacut usa as mesmas).
 */
function acertarAtalhoDoDesenho() {
  const apresentando = Boolean(sessao) || desenhando || flutuante.isOpen() || Boolean(ajustesWin && !ajustesWin.isDestroyed());
  flutuante.setScenesArmed(apresentando);
  const quer = !atalhosSuspensos && apresentando;
  if (quer && !atalhoDoDesenho) {
    try {
      if (globalShortcut.register(ATALHO_DO_DESENHO, () => ligarDesenho(!desenhando))) {
        atalhoDoDesenho = ATALHO_DO_DESENHO;
      }
    } catch (error) {
      console.warn("[desenho] Falha ao registrar o atalho:", error.message);
    }
  } else if (!quer && atalhoDoDesenho) {
    globalShortcut.unregister(atalhoDoDesenho);
    atalhoDoDesenho = "";
  }
}

// O que a janela de ajustes mostra: os ajustes guardados, como a camera esta agora e se alguem alem da pessoa a ve.
const dadosDosAjustes = () => ({ ajustes: ajustes.get(), cenas: flutuante.getScenesState(), estado: flutuante.getState(), naLive: naLive(), telas: desenho.listDrawingDisplays() });

function avisarAjustes() {
  if (janelaViva(ajustesWin)) {
    ajustesWin.webContents.send("ajustes:estado", dadosDosAjustes());
  }
}

// A altura da janela de ajustes ate a pagina dizer a dela (cartao com o tamanho grande em tela cheia).
const AJUSTES_ALTURA = 780;

function abrirAjustes() {
  if (ajustesWin && !ajustesWin.isDestroyed()) {
    ajustesWin.focus();
    return;
  }
  // A janela cabe o cartao inteiro (dois lados, como na tela da camera do Clacut) e acompanha a altura dele ("ajustes:altura");
  // numa tela baixa ela para na altura da tela e a pagina rola.
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workAreaSize;
  ajustesWin = new BrowserWindow({
    backgroundColor: "#09090a",
    fullscreenable: false,
    height: Math.min(AJUSTES_ALTURA, area.height - 40),
    maximizable: false,
    minHeight: 420,
    minWidth: 760,
    minimizable: false,
    title: "Ajustes da apresentação",
    useContentSize: true,
    webPreferences: { contextIsolation: true, preload: path.join(__dirname, "camera", "ajustes-preload.js"), sandbox: true },
    width: Math.min(840, area.width - 40)
  });
  ajustesWin.on("page-title-updated", (event) => event.preventDefault());
  ajustesWin.on("closed", () => {
    ajustesWin = null;
    // Fechada no meio da gravacao de um atalho: os atalhos da camera e o do desenho voltam ao sistema.
    atalhosSuspensos = false;
    flutuante.suspendShortcuts(false);
    montarMenu();
  });
  ajustesWin.loadFile(path.join(__dirname, "camera", "ajustes.html"));
  // Com os ajustes abertos os atalhos das cenas ja valem, para experimentar.
  montarMenu();
}

/* O botao "Apresentação" que o aplicativo desenha dentro do console (preload.js): as cenas, a camera flutuante, o desenho
   e a entrada dos ajustes, sem ir ao menu do Mac. */
const SALA_DO_CONSOLE = /^\/admin\/comunicacao\/webinarios\/[^/]+\/sala\/?$/;

function dadosDoConsole() {
  const cenas = flutuante.getScenesState();
  return {
    camera: flutuante.isOpen(),
    cenas: cenas.scenes.map((cena) => ({ ativa: cena.id === cenas.activeSceneId, atalho: formatAccelerator(cena.shortcut, process.platform), id: cena.id, nome: cena.name })),
    desenho: desenhando,
    naLive: naLive()
  };
}

function avisarConsoles() {
  const dados = dadosDoConsole();
  for (const win of consoles) {
    if (janelaViva(win)) {
      win.webContents.send("apresentacao:estado", dados);
    }
  }
}

/** So a pagina do console (o quadro principal de uma janela do console, no nosso site) pede algo ao aplicativo. */
function doConsole(event) {
  try {
    const frame = event.senderFrame;
    const url = new URL(frame.url);
    return [...consoles].some((win) => janelaViva(win) && win.webContents === event.sender) && frame === event.sender.mainFrame && url.origin === SITE && SALA_DO_CONSOLE.test(url.pathname);
  } catch {
    return false;
  }
}

ipcMain.handle("apresentacao:estado", (event) => (doConsole(event) ? dadosDoConsole() : null));
ipcMain.on("apresentacao:pedir", (event, pedido, valor) => {
  if (!doConsole(event)) {
    return;
  }
  if (pedido === "ajustes") {
    abrirAjustes();
  } else if (pedido === "camera") {
    if (flutuante.isOpen()) {
      flutuante.close();
    } else {
      abrirCamera();
    }
  } else if (pedido === "desenho") {
    ligarDesenho(!desenhando);
  } else if (pedido === "cena") {
    aplicarCena(String(valor || ""));
  }
});

function montarMenu() {
  if (!app.isReady()) {
    return;
  }
  acertarAtalhoDoDesenho();
  const estado = flutuante.getState();
  const cenas = flutuante.getScenesState();
  const podeCamera = naLive();
  // O menu e remontado a cada mudanca (a tela comecou, parou, a camera abriu, a cena trocou): a janela de ajustes e o
  // botao do console acompanham.
  avisarAjustes();
  avisarConsoles();
  const microfone = modoDoMicrofone ? (modoDoMicrofone === "isolado" ? "Microfone: ruído removido (Isolamento de Som)" : "Microfone: direto, sem a limpeza de ruído") : "Microfone: fechado";
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      { role: "editMenu" },
      { label: "Ver", submenu: [{ role: "reload", label: "Recarregar" }, { role: "togglefullscreen", label: "Tela cheia" }, { type: "separator" }, { label: "Testar o microfone", click: () => open(PROVA) }] },
      {
        label: "Apresentar",
        submenu: [
          { checked: estado.open, click: () => (flutuante.isOpen() ? flutuante.close() : abrirCamera()), label: "Câmera flutuante", type: "checkbox" },
          // O atalho vale de qualquer programa (camera/flutuante.js); aqui ele so aparece escrito.
          { accelerator: estado.accelerator || undefined, click: () => flutuante.toggleSize(), enabled: estado.open, label: "Trocar o tamanho da câmera", registerAccelerator: false },
          // O atalho vale de qualquer programa (acertarAtalhoDoDesenho); aqui ele so aparece escrito.
          { accelerator: atalhoDoDesenho || undefined, checked: desenhando, click: () => ligarDesenho(!desenhando), label: "Desenhar na tela", registerAccelerator: false, type: "checkbox" },
          ...(podeCamera ? [] : [{ enabled: false, label: "Sem a tela inteira compartilhada, só você vê a câmera flutuante e o desenho" }]),
          // As cenas: o atalho de cada uma vale de qualquer programa (camera/flutuante.js); aqui ele so aparece escrito.
          ...(cenas.scenes.length ? [{ type: "separator" }, { enabled: false, label: "Cenas" }] : []),
          ...cenas.scenes.map((cena) => ({ accelerator: cena.shortcut || undefined, checked: cena.id === cenas.activeSceneId, click: () => aplicarCena(cena.id), label: cena.name, registerAccelerator: false, type: "checkbox" })),
          { type: "separator" },
          { accelerator: "Command+,", click: () => abrirAjustes(), label: "Ajustes da apresentação…" },
          { type: "separator" },
          { enabled: false, label: microfone }
        ]
      },
      { role: "windowMenu" }
    ])
  );
}

ipcMain.on("apresentacao:tela", (event, fase, info) => {
  const frame = event.senderFrame;
  if (!frame || !trusted(frame.url)) {
    return;
  }
  if (fase !== "comecou") {
    if (sessao && sameFrame(sessao.frame, frame)) {
      encerrarSessao();
    }
    return;
  }
  const escolha = pendente || { camera: false, displayId: "", screen: false };
  pendente = null;
  const display = screen.getAllDisplays().find((d) => String(d.id) === String(escolha.displayId)) || screen.getPrimaryDisplay();
  sessao = { cameraLabel: String((info && info.cameraLabel) || "").slice(0, 200), display, frame, screen: escolha.screen };
  if (sessao.cameraLabel) {
    ajustes.set({ ultimaCamera: sessao.cameraLabel });
  }
  if (escolha.camera && escolha.screen) {
    abrirCamera();
  } else {
    // Uma previa aberta nao entra na live sem a pessoa pedir (com ela, a camera apareceria duas vezes).
    flutuante.close();
  }
  // O desenho que ja estava ligado (a previa) passa para a tela compartilhada.
  sincronizarDesenho();
  montarMenu();
});

const fromAjustes = (event) => janelaViva(ajustesWin) && event.sender === ajustesWin.webContents;
ipcMain.handle("ajustes:ler", (event) => (fromAjustes(event) ? dadosDosAjustes() : null));
ipcMain.on("ajustes:guardar", (event, patch) => {
  if (!fromAjustes(event) || !patch || typeof patch !== "object") {
    return;
  }
  // O formato escolhido (circulo, 16:9...) trava a altura pela largura aqui, e nao na pagina.
  // So o som do microfone mudou: a camera nao e tocada.
  if (patch.som && !patch.camera && !patch.formato && !patch.atalhos) {
    ajustes.set({ som: patch.som });
    avisarSom();
    avisarAjustes();
    return;
  }
  const atual = ajustes.set({ ...comFormato(ajustes.get(), patch), ...(patch.atalhos ? { atalhos: patch.atalhos } : {}), ...(patch.som ? { som: patch.som } : {}) });
  flutuante.setShortcuts(atual.atalhos);
  if (flutuante.isOpen()) {
    flutuante.open({ ...atual.camera, label: nomeDaCamera() });
  }
  avisarSom();
  avisarAjustes();
});
// A chave "Câmera flutuante" da janela de ajustes faz o mesmo que o item do menu Apresentar.
ipcMain.on("ajustes:camera", (event, on) => {
  if (!fromAjustes(event) || (on === true) === flutuante.isOpen()) {
    return;
  }
  if (on === true) {
    abrirCamera();
  } else {
    flutuante.close();
  }
});
// A pagina diz a altura do cartao (ele cresce com o tamanho grande personalizado): a janela acompanha, ate onde a tela deixa.
ipcMain.on("ajustes:altura", (event, height) => {
  if (!fromAjustes(event) || !Number.isFinite(height)) {
    return;
  }
  const area = screen.getDisplayMatching(ajustesWin.getBounds()).workArea;
  const [width] = ajustesWin.getContentSize();
  ajustesWin.setContentSize(width, Math.round(Math.max(420, Math.min(height, area.height - 40))));
  // A janela cresce para baixo: se passou do fim da tela, sobe o que faltou.
  const bounds = ajustesWin.getBounds();
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - bounds.height));
  if (y !== bounds.y) {
    ajustesWin.setPosition(bounds.x, y);
  }
});
// O botao "Ver tamanho grande": o mesmo que o atalho.
ipcMain.on("ajustes:tamanho", (event) => {
  if (fromAjustes(event) && flutuante.isOpen()) {
    flutuante.toggleSize();
  }
});
// As cenas da janela de ajustes: a lista inteira a cada mudanca, entrar numa cena e guardar o lugar da camera nela.
ipcMain.on("ajustes:cenas", (event, lista) => {
  if (fromAjustes(event) && Array.isArray(lista)) {
    mudarCenas(lista);
  }
});
ipcMain.on("ajustes:cena", (event, id) => {
  if (fromAjustes(event)) {
    aplicarCena(String(id || ""));
  }
});
// A tela onde a prancheta do desenho abre ("" = o aplicativo escolhe: a mesa digitalizadora, se houver).
ipcMain.on("ajustes:mesa", (event, id) => {
  if (!fromAjustes(event)) {
    return;
  }
  const { mesa } = ajustes.set({ mesa: String(id || "") });
  desenho.setDrawingPadDisplay(mesa || null);
  avisarAjustes();
});
ipcMain.handle("ajustes:lugar", (event, id) => (fromAjustes(event) ? flutuante.captureSceneFrame(String(id || "")) : null));
ipcMain.on("ajustes:suspender", (event, suspended) => {
  if (fromAjustes(event)) {
    atalhosSuspensos = suspended === true;
    flutuante.suspendShortcuts(atalhosSuspensos);
    montarMenu();
  }
});

app.whenReady().then(async () => {
  ajustes = createAjustesStore(path.join(app.getPath("userData"), "apresentacao.json"));
  olharDoDesenho = ajustes.get().desenho;
  flutuante.init({
    onChange: (estado) => {
      // A flutuante fechou (pelo menu, pelo fim da tela ou pelo fim do aplicativo): a camera da sala volta.
      if (!estado.open && salaFrame) {
        pedirSala(salaFrame, "camera", true);
        salaFrame = null;
      }
      montarMenu();
      avisarAjustes();
      // A camera flutuante abriu ou fechou: o atraso do microfone entra ou sai.
      avisarSom();
      // E a prancheta do desenho mostra a camera no lugar e no tamanho novos.
      sincronizarDesenho();
    },
    onMoved: (posicao) => ajustes.set({ posicao }),
    onPlaced: () => sincronizarDesenho(),
    onResized: ({ height, mode, width }) => {
      ajustes.set({ camera: mode === "large" ? { largeHeight: height, largeWidth: width } : { height, width } });
      avisarAjustes();
    },
    // O atalho de uma cena foi apertado: a camera abre antes, se a cena precisa dela.
    onSceneShortcut: (id) => aplicarCena(id),
    onScenes: (estado) => aoMudarCenas(estado)
  });
  desenho.initSceneDrawing({
    // Com a tela de tras travada pela prancheta, a camera flutuante continua clicavel.
    getCameraBounds: () => flutuante.getBounds(),
    ipcMain,
    // A mesa foi ligada ou desligada: o menu acompanha.
    onDisplaysChange: () => montarMenu(),
    onLookChange: (olhar, origem) => mudarOlharDoDesenho(olhar, Boolean(origem && origem.board)),
    // A trava da tela de tras ligou ou soltou: o Esc de emergencia entra ou sai do sistema.
    onScreenLockChange: () => acertarEscDaTrava()
  });
  desenho.setDrawingPadDisplay(ajustes.get().mesa || null);
  // As cenas guardadas (depois do desenho pronto: uma cena pode ligar o desenho).
  flutuante.setScenes(ajustes.get().cenas);
  // A sala saiu sem avisar (a pagina foi recarregada ou a pessoa saiu da live): a apresentacao acaba junto.
  setInterval(() => {
    if (sessao && frameGone(sessao.frame)) {
      encerrarSessao();
    }
  }, 1000);
  if (process.platform === "darwin") {
    await systemPreferences.askForMediaAccess("microphone").catch(() => false);
    await systemPreferences.askForMediaAccess("camera").catch(() => false);
  }
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, permission, done, details) => done(MEDIA.has(permission) && trusted(details.requestingUrl || wc.getURL())));
  // A pagina de teste do microfone e um arquivo: a origem dela e "file://", e vale o endereco inteiro.
  ses.setPermissionCheckHandler((wc, permission, origin, details) => MEDIA.has(permission) && trusted((details && details.requestingUrl) || origin));
  // Compartilhar a tela pelo seletor do aplicativo: o do Mac entregava a tela a 5 quadros por segundo e sem o som.
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      // O seletor abre preso a janela do console (nunca a camera flutuante, que pode estar com o foco).
      const focused = BrowserWindow.getFocusedWindow();
      const chosen = await pickScreen(consoles.has(focused) ? focused : [...consoles][0] || null);
      if (!chosen) {
        callback({});
        return;
      }
      const all = await desktopCapturer.getSources({ thumbnailSize: { height: 0, width: 0 }, types: ["screen", "window"] });
      const source = all.find((s) => s.id === chosen.id);
      soundChosen = Boolean(source) && chosen.sound;
      const isScreen = Boolean(source) && source.id.startsWith("screen:");
      pendente = source ? { camera: isScreen && chosen.camera, displayId: source.display_id, screen: isScreen } : null;
      if (isScreen) {
        // A opcao da camera fica como a pessoa deixou, para a proxima vez.
        ajustes.set({ mostrarCamera: chosen.camera });
      }
      callback(source ? { video: source } : {});
    } catch (error) {
      console.error("[tela]", error);
      callback({});
    }
  });
  montarMenu();
  open(START);
});

app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  stopSource("voz");
  stopSource("som");
});
