// Na sala da live (e na pagina de teste do microfone), o som vem das capturas nativas do aplicativo (nativo/captura.swift):
// - o microfone, direto do aparelho e limpo pelo Isolamento de Som da Apple em duas passagens, no lugar do getUserMedia
//   de audio da pagina;
// - o som do computador, junto da tela compartilhada, quando quem apresenta marca "Compartilhar o som do computador" no
//   seletor de tela do aplicativo.
// Na sala, a pagina tambem conta ao aplicativo quando a tela compartilhada comecou e quando parou, e desliga e religa a
// camera da sala a pedido dele: e assim que a camera flutuante (camera/) entra no lugar da camera da fileira.
// O som chega em pedacos pelo processo principal e toca num AudioWorklet com uma fila de 60 ms que se ajusta sozinha
// (o relogio do microfone e o da pagina andam um pouco diferentes: sem o ajuste, a fila esvazia ou transborda e o som
// estala). Na saida da fila, o microfone passa pelo atraso e pelo corte de som/voz-efeitos.js (o aplicativo manda o texto
// da funcao e os dois numeros; o som do computador nao passa por eles). A camera e a tela continuam do navegador.
// No console (o nosso site), o aplicativo desenha o botao "Apresentação": as cenas, a camera flutuante, o desenho na tela e a
// entrada dos ajustes, dentro da propria pagina.
const { contextBridge, ipcRenderer, webFrame } = require("electron");

/* O botao "Apresentação" dentro do console (a pagina /admin/comunicacao/webinarios/<id>/sala do nosso site): as cenas, a
   camera flutuante, o desenho na tela e a entrada dos ajustes, sem ir a barra de menus do Mac. Quem desenha e o aplicativo,
   por cima da pagina (um elemento proprio, fechado, que a pagina nao enxerga): no navegador nada disso existe, porque e o
   aplicativo que poe a camera e o risco por cima da tela. O botao fica ao lado dos botoes do alto do console; se o alto do
   console mudar de desenho, ele vai para o canto de baixo, a esquerda. */
const CONSOLE_ORIGIN = "https://membros.bunker707.com.br";
const CONSOLE_SALA = /^\/admin\/comunicacao\/webinarios\/[^/]+\/sala\/?$/;

if (location.origin === CONSOLE_ORIGIN && window.top === window) {
  const CSS = `
    :host { all: initial; position: fixed; z-index: 2147483000; font: 500 13px/1.4 -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; }
    :host { --fundo: #19191c; --fundo-2: #212125; --fundo-3: #2b2b30; --linha: rgba(255,255,255,.12); --texto: #f4f3ef; --texto-2: #b5b4ba; --texto-3: #807f88; --marca: #e5484d; --ligado: #30a46c; }
    :host([data-tema="light"]) { --fundo: #ffffff; --fundo-2: #f3f3f1; --fundo-3: #e7e7e3; --linha: rgba(0,0,0,.14); --texto: #151517; --texto-2: #4b4b52; --texto-3: #77767e; }
    * { box-sizing: border-box; }
    button { font: inherit; color: inherit; margin: 0; border: 0; background: none; cursor: pointer; text-align: left; }
    button:focus-visible { outline: 2px solid var(--marca); outline-offset: 2px; }
    .pilula { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border: 1px solid var(--linha); border-radius: 999px; background: var(--fundo); color: var(--texto); font-weight: 600; white-space: nowrap; box-shadow: 0 2px 10px rgba(0,0,0,.18); }
    .pilula:hover, .pilula[aria-expanded="true"] { background: var(--fundo-2); }
    .pilula svg { width: 18px; height: 18px; flex: none; }
    .painel { position: absolute; top: 48px; right: 0; width: 320px; max-height: min(560px, calc(100vh - 90px)); overflow-y: auto; padding: 12px; border: 1px solid var(--linha); border-radius: 16px; background: var(--fundo); color: var(--texto); box-shadow: 0 16px 48px rgba(0,0,0,.4); }
    :host([data-lugar="baixo"]) .painel { top: auto; right: auto; bottom: 48px; left: 0; }
    .painel[hidden] { display: none; }
    .titulo { margin: 4px 6px 8px; color: var(--texto-3); font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
    .cena, .chave { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 38px; padding: 6px 8px; border-radius: 10px; }
    .cena:hover, .chave:hover { background: var(--fundo-2); }
    .cena .bolinha { flex: none; width: 10px; height: 10px; border: 1.5px solid var(--texto-3); border-radius: 50%; }
    /* O que esta ligado e verde (produtor, 05/12/2026: vermelho le como desligado ou fora do ar). */
    .cena[aria-pressed="true"] .bolinha { border-color: var(--ligado); background: var(--ligado); }
    .cena .nome, .chave .nome { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .atalho { flex: none; color: var(--texto-3); font-size: 12px; font-variant-numeric: tabular-nums; }
    .trilho { flex: none; position: relative; width: 34px; height: 20px; border-radius: 999px; background: var(--fundo-3); transition: background .15s; }
    .trilho::before { content: ""; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--texto-2); transition: transform .15s, background .15s; }
    .chave[aria-checked="true"] .trilho { background: var(--ligado); }
    .chave[aria-checked="true"] .trilho::before { transform: translateX(14px); background: #fff; }
    .linha { height: 1px; margin: 8px 0; background: var(--linha); }
    .nota { margin: 6px 8px 2px; color: var(--texto-3); font-size: 12px; }
    .ajustes { display: flex; align-items: center; justify-content: center; width: 100%; height: 38px; margin-top: 4px; border: 1px solid var(--linha); border-radius: 10px; background: var(--fundo-2); font-weight: 600; }
    .ajustes:hover { background: var(--fundo-3); }
  `;
  let estado = null;
  let host = null;
  let raiz = null;
  let aberto = false;

  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === "text") node.textContent = value;
      else if (key === "onclick") node.addEventListener("click", value);
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  };
  const pedir = (pedido, valor) => ipcRenderer.send("apresentacao:pedir", pedido, valor);

  function icone() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [key, value] of Object.entries({ "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-width": "1.75", viewBox: "0 0 24 24" })) svg.setAttribute(key, value);
    for (const d of ["M3 5h18v12H3z", "M8 21h8", "M12 17v4"]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    const lente = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    for (const [key, value] of Object.entries({ cx: "16.5", cy: "12.5", r: "2.5" })) lente.setAttribute(key, value);
    svg.append(lente);
    return svg;
  }

  let pintado = "";
  function pintar() {
    if (!raiz) return;
    const dados = estado || { camera: false, cenas: [], desenho: false, naLive: false };
    // Nada mudou: o que esta na tela fica (refazer no meio de um clique perderia o clique).
    const agora = JSON.stringify([dados, aberto]);
    if (agora === pintado && raiz.childNodes.length) return;
    pintado = agora;
    // Sem sinal de "ligado" no botao: uma bolinha vermelha ali lia como fora do ar (produtor, 05/12/2026). A camera e o
    // desenho ja aparecem na tela, e a cena em uso fica marcada dentro do painel.
    const pilula = el("button", { "aria-expanded": String(aberto), "aria-haspopup": "dialog", class: "pilula", title: "Cenas, câmera flutuante e desenho na tela", type: "button", onclick: () => { aberto = !aberto; pintar(); } }, [icone(), el("span", { text: "Apresentação" })]);
    const chave = (nome, ligada, pedido) => el("button", { "aria-checked": String(ligada), class: "chave", role: "switch", type: "button", onclick: () => pedir(pedido) }, [el("span", { class: "nome", text: nome }), el("span", { "aria-hidden": "true", class: "trilho" })]);
    const painel = el("div", { "aria-label": "Apresentação", class: "painel", role: "dialog" }, [
      el("p", { class: "titulo", text: "Cenas" }),
      ...(dados.cenas.length
        ? dados.cenas.map((cena) => el("button", { "aria-pressed": String(cena.ativa), class: "cena", title: "Entrar nesta cena", type: "button", onclick: () => pedir("cena", cena.id) }, [el("span", { "aria-hidden": "true", class: "bolinha" }), el("span", { class: "nome", text: cena.nome }), el("span", { class: "atalho", text: cena.atalho || "" })]))
        : [el("p", { class: "nota", text: "Nenhuma cena ainda. Crie em Configurar." })]),
      el("div", { class: "linha" }),
      chave("Câmera flutuante", dados.camera, "camera"),
      chave("Desenhar na tela", dados.desenho, "desenho"),
      ...(dados.naLive ? [] : [el("p", { class: "nota", text: "Sem a tela inteira compartilhada, só você vê a câmera flutuante e o desenho." })]),
      el("div", { class: "linha" }),
      el("button", { class: "ajustes", type: "button", onclick: () => { aberto = false; pintar(); pedir("ajustes"); } }, [el("span", { text: "Configurar cenas, câmera e atalhos…" })])
    ]);
    painel.hidden = !aberto;
    raiz.replaceChildren(pilula, painel);
  }

  /** Ao lado dos botoes do alto do console; sem eles, no canto de baixo, a esquerda. */
  function posicionar() {
    const topo = document.querySelector('header[data-console-slot="top"]');
    const grupo = topo ? topo.lastElementChild : null;
    const caixa = grupo ? grupo.getBoundingClientRect() : null;
    if (caixa && caixa.width > 0 && caixa.left > 220) {
      host.dataset.lugar = "alto";
      host.style.cssText = `top:${Math.max(4, Math.round(caixa.top + (caixa.height - 40) / 2))}px;right:${Math.round(window.innerWidth - caixa.left + 8)}px;`;
    } else {
      host.dataset.lugar = "baixo";
      host.style.cssText = "left:16px;bottom:16px;";
    }
    const tema = document.querySelector("[data-console-root]");
    host.dataset.tema = tema && tema.getAttribute("data-room-theme") === "light" ? "light" : "dark";
  }

  function conferir() {
    if (!CONSOLE_SALA.test(location.pathname)) {
      if (host) {
        host.remove();
        host = null;
        raiz = null;
        aberto = false;
      }
      return;
    }
    // Em tela cheia de um elemento, so o que esta dentro dele aparece.
    const casa = document.fullscreenElement || document.documentElement;
    if (!host) {
      host = document.createElement("div");
      host.setAttribute("data-bunker-apresentacao", "");
      raiz = host.attachShadow({ mode: "closed" });
      const folha = new CSSStyleSheet();
      folha.replaceSync(CSS);
      raiz.adoptedStyleSheets = [folha];
      pintado = "";
      pintar();
      ipcRenderer.invoke("apresentacao:estado").then((dados) => {
        if (dados) {
          estado = dados;
          pintar();
        }
      }).catch(() => {});
    }
    if (host.parentNode !== casa) casa.append(host);
    posicionar();
  }

  ipcRenderer.on("apresentacao:estado", (_event, dados) => {
    estado = dados;
    pintar();
  });
  // Clicar fora ou apertar Esc fecha o painel.
  document.addEventListener("mousedown", (event) => {
    if (aberto && host && !event.composedPath().includes(host)) {
      aberto = false;
      pintar();
    }
  }, true);
  document.addEventListener("keydown", (event) => {
    if (aberto && event.key === "Escape") {
      aberto = false;
      pintar();
    }
  }, true);
  window.addEventListener("resize", () => host && posicionar());
  // O site troca de pagina sem recarregar: o botao entra e sai com a pagina do console.
  setInterval(conferir, 500);
  window.addEventListener("DOMContentLoaded", conferir);
}

const VOICE_ORIGINS = ["https://meet.bunker707.com.br"];

if (VOICE_ORIGINS.includes(location.origin) || location.protocol === "file:") {
  const listeners = { som: null, voz: null };
  ipcRenderer.on("fonte:dados", (_event, kind, bytes) => listeners[kind] && listeners[kind](bytes));
  ipcRenderer.on("fonte:aviso", (_event, kind, text) => console.info(`[${kind}]`, text));
  // O atraso e o corte do microfone mudaram (a camera flutuante abriu ou fechou, ou a pessoa mexeu nos ajustes).
  let aoAjustar = null;
  ipcRenderer.on("fonte:ajustes", (_event, _kind, value) => aoAjustar && aoAjustar(value));
  // O aplicativo pede a sala: desligar a camera dela (a flutuante abriu) ou religar (a flutuante fechou).
  ipcRenderer.on("apresentacao:sala", (_event, what, value) => {
    if (what === "camera") {
      webFrame.executeJavaScript(`window.__bunkerSala && window.__bunkerSala.camera(${value === true})`).catch(() => {});
    }
  });
  contextBridge.exposeInMainWorld("bunkerFontes", {
    ajustes: () => ipcRenderer.invoke("fonte:ajustes"),
    aoAjustar: (callback) => { aoAjustar = typeof callback === "function" ? callback : null; },
    efeitos: () => ipcRenderer.invoke("fonte:efeitos"),
    abrir: (kind, callback, name) => {
      if (kind !== "voz" && kind !== "som") {
        return;
      }
      listeners[kind] = callback;
      ipcRenderer.send("fonte:abrir", kind, typeof name === "string" ? name : "");
    },
    fechar: (kind) => {
      listeners[kind] = null;
      ipcRenderer.send("fonte:fechar", kind);
    },
    somEscolhido: () => ipcRenderer.invoke("tela:som"),
    tela: (fase, info) => ipcRenderer.send("apresentacao:tela", fase === "comecou" ? "comecou" : "parou", { cameraLabel: String((info && info.cameraLabel) || "").slice(0, 200) })
  });
  webFrame.executeJavaScript(`(${function shim() {
    const devices = navigator.mediaDevices;
    const originalUser = devices.getUserMedia.bind(devices);
    const originalDisplay = devices.getDisplayMedia.bind(devices);
    // O texto do AudioWorklet. "efeitos" e o texto de criarEfeitos (som/voz-efeitos.js), so para o microfone; sem ele (o som
    // do computador, ou o texto nao veio), a fila toca direto, como sempre.
    const worklet = (efeitos) => `
      const criarEfeitos = ${efeitos || "null"};
      class Fonte extends AudioWorkletProcessor {
        static get parameterDescriptors() {
          return [
            { name: "atraso", defaultValue: 0, minValue: 0, maxValue: 0.5, automationRate: "k-rate" },
            { name: "corte", defaultValue: 0, minValue: 0, maxValue: 1, automationRate: "k-rate" }
          ];
        }
        constructor(options) {
          super();
          this.channels = options.processorOptions.channels;
          this.fx = criarEfeitos && this.channels === 1 ? criarEfeitos(sampleRate) : null;
          this.queue = [];
          this.size = 0;
          this.pos = 0;
          this.ready = false;
          this.ratio = 1;
          this.target = 2880;
          this.underruns = 0;
          this.port.onmessage = (event) => {
            const chunk = new Float32Array(event.data);
            this.queue.push(chunk);
            this.size += chunk.length / this.channels;
            // Nunca mais que 300 ms na fila: o atraso nao cresce.
            while (this.size > 14400 && this.queue.length > 1) { this.size -= this.queue[0].length / this.channels - this.pos; this.queue.shift(); this.pos = 0; }
            if (!this.ready && this.size >= this.target) { this.ready = true; }
          };
        }
        sample(offset, channel) {
          let index = this.pos + offset;
          for (const chunk of this.queue) {
            const frames = chunk.length / this.channels;
            if (index < frames) { return chunk[Math.floor(index) * this.channels + channel]; }
            index -= frames;
          }
          return 0;
        }
        process(_inputs, outputs, parameters) {
          const out = outputs[0];
          const n = out[0].length;
          let have = this.ready;
          if (have) {
            // A fila acima do alvo toca um pouco mais rapido; abaixo, um pouco mais devagar (no maximo 0,5%, inaudivel).
            const error = (this.size - this.target) / this.target;
            this.ratio += (Math.max(-0.005, Math.min(0.005, error * 0.01)) + 1 - this.ratio) * 0.02;
            if (this.size < n * this.ratio + 2) { this.ready = false; this.underruns += 1; this.port.postMessage(this.underruns); have = false; }
          }
          // Sem o atraso e o corte, a fila vazia e silencio e pronto. Com eles, o que ja entrou no atraso continua saindo.
          if (!have && !this.fx) { return true; }
          const atraso = parameters.atraso[0];
          const corte = parameters.corte[0];
          for (let i = 0; i < n; i += 1) {
            const at = i * this.ratio;
            const base = Math.floor(at);
            const frac = at - base;
            if (this.fx) {
              const y = this.fx.process(have ? this.sample(base, 0) * (1 - frac) + this.sample(base + 1, 0) * frac : 0, atraso, corte);
              for (let c = 0; c < out.length; c += 1) { out[c][i] = y; }
              continue;
            }
            for (let c = 0; c < out.length; c += 1) {
              const ch = Math.min(c, this.channels - 1);
              out[c][i] = this.sample(base, ch) * (1 - frac) + this.sample(base + 1, ch) * frac;
            }
          }
          if (!have) { return true; }
          let used = n * this.ratio;
          this.size -= used;
          this.pos += used;
          while (this.queue.length && this.pos >= this.queue[0].length / this.channels) { this.pos -= this.queue[0].length / this.channels; this.queue.shift(); }
          return true;
        }
      }
      registerProcessor("bunker-fonte", Fonte);`;
    const feeds = {};

    /** A faixa de uma fonte nativa ('voz' mono ou 'som' estereo), criada uma vez e copiada para cada pedido. */
    async function feed(kind, name) {
      if (feeds[kind]) {
        // Outro microfone na sala: a captura troca, a faixa da pagina continua a mesma.
        if (kind === "voz") { window.bunkerFontes.abrir(kind, feeds[kind].push, name); }
        return feeds[kind].track.clone();
      }
      const channels = kind === "som" ? 2 : 1;
      // Sem saida de som: o relogio da pagina nao depende do fone (Bluetooth a 44,1 kHz).
      let ctx;
      try { ctx = new AudioContext({ latencyHint: "interactive", sampleRate: 48000, sinkId: { type: "none" } }); } catch { ctx = new AudioContext({ latencyHint: "interactive", sampleRate: 48000 }); }
      // O atraso e o corte sao so do microfone. Se o texto deles nao vier, o microfone toca sem eles.
      let efeitos = "";
      if (kind === "voz") { try { efeitos = String((await window.bunkerFontes.efeitos()) || ""); } catch { efeitos = ""; } }
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([worklet(efeitos)], { type: "text/javascript" })));
      const node = new AudioWorkletNode(ctx, "bunker-fonte", { numberOfInputs: 0, outputChannelCount: [channels], processorOptions: { channels } });
      node.port.onmessage = (event) => { if (event.data % 20 === 1) { console.warn(`[${kind}] fila vazia ${event.data}x`); } };
      if (kind === "voz") {
        const ajustar = (value) => {
          if (!value) { return; }
          node.parameters.get("atraso").value = Math.max(0, Math.min(0.5, Number(value.atraso) || 0));
          node.parameters.get("corte").value = Math.max(0, Math.min(1, Number(value.corte) || 0));
        };
        window.bunkerFontes.aoAjustar(ajustar);
        window.bunkerFontes.ajustes().then(ajustar).catch(() => {});
      }
      const dest = ctx.createMediaStreamDestination();
      dest.channelCount = channels;
      node.connect(dest);
      const push = (bytes) => node.port.postMessage(bytes, [bytes]);
      window.bunkerFontes.abrir(kind, push, name);
      await ctx.resume();
      feeds[kind] = { ctx, push, track: dest.stream.getAudioTracks()[0] };
      return feeds[kind].track.clone();
    }

    /* microfone-da-sala:inicio (as tres funcoes abaixo nao usam nada de fora; testes/microfone-da-sala.test.js as roda) */
    /** O id que um pedido de audio do getUserMedia traz ("" sem id: o microfone padrao). */
    function idPedido(audio) {
      const wanted = audio && typeof audio === "object" ? audio.deviceId : undefined;
      const id = typeof wanted === "string" ? wanted : wanted && typeof wanted === "object" ? wanted.exact || wanted.ideal : undefined;
      return typeof id === "string" ? id : "";
    }

    /** O aparelho de verdade de um id: o "default" e o "communications" do navegador repetem outro microfone da lista. */
    function aparelhoReal(id, lista) {
      const alvo = id || "default";
      if (alvo !== "default" && alvo !== "communications") { return alvo; }
      const alias = lista.find((d) => d.deviceId === alvo);
      if (!alias) { return alvo; }
      const reais = lista.filter((d) => d.deviceId !== "default" && d.deviceId !== "communications");
      // O rotulo mais longo que fecha o do "Padrão - X" (um rotulo curto como "USB" nao rouba o de "Fone USB"); senao, o grupo.
      let melhor = null;
      for (const d of reais) {
        if (d.label && alias.label && alias.label !== d.label && alias.label.endsWith(d.label) && (!melhor || d.label.length > melhor.label.length)) { melhor = d; }
      }
      const gemeo = melhor || (alias.groupId ? reais.find((d) => d.groupId === alias.groupId) : null);
      return gemeo ? gemeo.deviceId : alvo;
    }

    /**
     * Se o pedido e o do microfone da sala: o que o motor tem como escolhido (o escolhido pela pessoa, se ainda esta
     * ligado ao Mac; senao, o que o motor usa; senao, o padrao do Mac). So esse pedido move a captura nativa.
     */
    function microfoneDaSala(pedido, ajustes, lista) {
      const ligado = (id) => typeof id === "string" && id !== "" && lista.some((d) => d.deviceId === id);
      const escolha = [ajustes.userSelectedMicDeviceId, ajustes.micDeviceId].find(ligado) || "default";
      return aparelhoReal(pedido, lista) === aparelhoReal(escolha, lista);
    }
    /* microfone-da-sala:fim */

    /** Os ajustes do motor da sala (a escolha do microfone); nulo fora da sala (o teste do microfone, o console). */
    function ajustesDoMotor() {
      try {
        const settings = window.APP && window.APP.store && window.APP.store.getState()["features/base/settings"];
        return settings && typeof settings === "object" ? settings : null;
      } catch {
        return null;
      }
    }

    /**
     * Com a captura ja aberta, se este pedido de audio e o da sala. O motor tambem abre os outros microfones do Mac por uns
     * segundos: os medidores do menu do microfone e a procura de um microfone com som quando o som enviado fica 4 s em
     * zero (o corte zera o silencio). Antes, cada um desses pedidos levava a captura para o aparelho pedido, e o ultimo
     * ficava na live: na de 10/12/2026 a live saiu pelo microfone do headset com o Fifine escolhido. Esses pedidos agora
     * levam o microfone do navegador e a live nao sai do escolhido. Sem os ajustes do motor, todo pedido vale, como antes.
     */
    async function pedidoDaSala(audio) {
      const ajustes = ajustesDoMotor();
      if (!ajustes) { return true; }
      const lista = (await devices.enumerateDevices()).filter((d) => d.kind === "audioinput");
      return microfoneDaSala(idPedido(audio), ajustes, lista);
    }

    /** O nome do microfone que a sala pediu (pelo deviceId); sem pedido, o que o navegador usaria. */
    async function micName(audio) {
      const id = idPedido(audio);
      let list = (await devices.enumerateDevices()).filter((d) => d.kind === "audioinput");
      // Sem uma captura de audio de verdade, o navegador nao conta os nomes dos microfones (nem para a sala escolher):
      // uma abertura rapida libera os nomes, e a faixa e fechada na hora.
      if (!list.some((d) => d.label)) {
        try { (await originalUser({ audio: true })).getTracks().forEach((t) => t.stop()); } catch { /* fica o padrao do Mac */ }
        list = (await devices.enumerateDevices()).filter((d) => d.kind === "audioinput");
      }
      const found = (id && list.find((d) => d.deviceId === id)) || list.find((d) => d.deviceId === "default") || list[0];
      return found ? found.label : "";
    }

    devices.getUserMedia = async (constraints) => {
      if (!constraints || !constraints.audio) {
        return originalUser(constraints);
      }
      // Um medidor ou a procura do motor: o microfone do navegador, e a captura da live fica onde esta.
      if (feeds.voz && !(await pedidoDaSala(constraints.audio))) {
        return originalUser(constraints);
      }
      const video = constraints.video ? await originalUser({ video: constraints.video }) : null;
      const stream = new MediaStream(video ? video.getVideoTracks() : []);
      stream.addTrack(await feed("voz", await micName(constraints.audio)));
      return stream;
    };

    /* A sala (o motor da live): a camera dela, que o aplicativo desliga enquanto a camera flutuante esta aberta e religa
       depois, so se foi ele que desligou. */
    let cameraOffByApp = false;
    const conference = () => (window.APP && window.APP.conference) || null;
    window.__bunkerSala = {
      camera(on) {
        const room = conference();
        if (!room || typeof room.muteVideo !== "function" || typeof room.isLocalVideoMuted !== "function") { return; }
        try {
          if (!on) {
            if (!room.isLocalVideoMuted()) { cameraOffByApp = true; room.muteVideo(true); }
          } else if (cameraOffByApp) {
            cameraOffByApp = false;
            if (room.isLocalVideoMuted()) { room.muteVideo(false); }
          }
        } catch (error) { console.warn("[apresentacao]", error); }
      }
    };

    /** O nome da camera em uso na sala (ou da escolhida nas Configuracoes dela), para a flutuante abrir a mesma. */
    async function cameraLabel() {
      try {
        const state = window.APP.store.getState();
        const local = (state["features/base/tracks"] || []).find((t) => t.local && t.mediaType === "video" && t.videoType !== "desktop");
        const label = local && local.jitsiTrack && local.jitsiTrack.getTrack && local.jitsiTrack.getTrack() ? local.jitsiTrack.getTrack().label : "";
        if (label) { return label; }
        const id = (state["features/base/settings"] || {}).cameraDeviceId;
        const list = (await devices.enumerateDevices()).filter((d) => d.kind === "videoinput");
        const found = (id && list.find((d) => d.deviceId === id)) || list[0];
        return found ? found.label : "";
      } catch { return ""; }
    }

    devices.getDisplayMedia = async (constraints) => {
      const stream = await originalDisplay({ ...(constraints || {}), audio: false });
      const sound = await window.bunkerFontes.somEscolhido();
      if (sound) {
        stream.addTrack(await feed("som", ""));
      }
      const track = stream.getVideoTracks()[0];
      if (track) {
        // Parou de compartilhar: o som do computador para junto e o aplicativo fica sabendo. A sala para a tela chamando
        // stop(), que nao dispara o "ended": por isso os tres caminhos (o evento, o stop e uma conferida por segundo).
        let over = false;
        let told = false;
        let timer = null;
        const finish = () => {
          if (over) { return; }
          over = true;
          clearInterval(timer);
          if (sound) { window.bunkerFontes.fechar("som"); feeds.som?.ctx.close(); delete feeds.som; }
          if (told) { window.bunkerFontes.tela("parou"); }
        };
        track.addEventListener("ended", finish);
        const stop = track.stop.bind(track);
        track.stop = () => { stop(); finish(); };
        timer = setInterval(() => { if (track.readyState === "ended") { finish(); } }, 1000);
        // Um instante depois, com a sala ja usando a tela: so entao o aplicativo mexe na camera dela.
        setTimeout(async () => {
          const label = await cameraLabel();
          if (!over) { told = true; window.bunkerFontes.tela("comecou", { cameraLabel: label }); }
        }, 800);
      }
      return stream;
    };
  }})();`);
}
