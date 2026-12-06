// O cartao "Cenas" da janela de ajustes (camera/ajustes.html), trazido do Clacut (renderer/screens/recorder-scenes.js,
// commit 3283423): a lista de cenas, cada uma com o botao de entrar nela, o nome, o atalho, a camera, a transicao, o
// desfoque, o escurecimento, o desenho e, na posicao propria, o guardar do lugar da camera; embaixo, a tela da prancheta.
// As regras (o que e uma cena valida, os atalhos aceitos) sao as de camera/recording-scenes.js, e a troca de cena e do
// aplicativo (camera/flutuante.js), que recebe a lista inteira a cada mudanca.
// Mudou em relacao ao Clacut:
// - a lista fica no arquivo de ajustes do aplicativo, e nao no navegador da janela: esta pagina le uma vez e manda a lista
//   a cada mudanca (window.ajustes.guardarCenas);
// - os avisos saem numa linha do proprio cartao (o Clacut usa um aviso flutuante);
// - numa cena que nao mexe na camera e desenha, o desfoque e o escurecimento ficam desligados: no Live Bunker707 cada
//   quadro do desenho tem os dele, escolhidos na prancheta;
// - o atalho do desenho (⌃⇧D) tambem nao pode ser de uma cena;
// - a escolha da tela da prancheta aparece sempre (o desenho liga tambem pelo menu e pelo atalho, sem cena).
(function () {
  "use strict";

  const PLATFORM = "darwin";
  // O atalho do desenho na tela (main.js): nao pode virar atalho de cena.
  const ATALHO_DO_DESENHO = "Control+Shift+D";

  const CAMERA_OPTIONS = [
    ["floating", "Flutuante"],
    ["placed", "Posição própria"],
    ["fullscreen", "Tela cheia"],
    ["large", "Tamanho grande"],
    ["hidden", "Escondida"],
    ["keep", "Não mexer na câmera"]
  ];
  const TRANSITION_OPTIONS = [
    ["resize", "Encolher e crescer"],
    ["fade", "Esmaecer"],
    ["cut", "Corte seco"]
  ];

  const REMOVE_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  let api = null; // window.RecordingScenes
  let bridge = null; // window.ajustes
  let hooks = { atalhosDaCamera: () => [], pararOutraGravacao: () => {} };
  let list = null;
  let emptyNote = null;
  let failedNote = null;
  let notice = null;
  let addButton = null;
  let padSelect = null;
  let padHint = null;

  let loaded = false;
  let scenes = [];
  let activeSceneId = null;
  let failedShortcuts = new Set();
  // A camera esta parada na posicao propria da cena ativa (da para guarda-la).
  let placing = false;
  // Cena cujo atalho esta sendo gravado (o proximo conjunto de teclas vira o atalho).
  let capturingSceneId = null;
  // Modificadores seguros durante a gravacao do atalho ("⌃⌥"), para mostrar no campo.
  let capturingHeld = "";

  let noticeTimer = null;
  function warn(text, duration = 6000) {
    if (!notice) return;
    notice.textContent = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      notice.textContent = "";
    }, duration);
  }

  /** Confere a lista e manda ao aplicativo, que registra os atalhos e guarda no arquivo. */
  function commit() {
    scenes = api.normalizeScenes(scenes, { platform: PLATFORM });
    bridge.guardarCenas(scenes);
  }

  function findScene(id) {
    return scenes.find((scene) => scene.id === id) || null;
  }

  /**
   * Altera uma cena e guarda. A lista e refeita a cada vez, por isso a cena e sempre procurada pelo identificador, nunca
   * guardada em variavel.
   */
  function updateScene(id, changes) {
    const scene = findScene(id);
    if (!scene) return null;
    Object.assign(scene, changes);
    commit();
    return findScene(id);
  }

  function buildSelect(className, id, options, value) {
    const select = document.createElement("select");
    select.className = className;
    select.id = id;
    for (const [optionValue, optionLabel] of options) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionLabel;
      select.appendChild(option);
    }
    select.value = value;
    return select;
  }

  function buildLabel(forId, text) {
    const label = document.createElement("label");
    label.htmlFor = forId;
    label.textContent = text;
    return label;
  }

  function describeShortcut(scene) {
    if (capturingSceneId === scene.id) return capturingHeld ? `${capturingHeld} …` : "Aperte o atalho";
    return api.formatAccelerator(scene.shortcut, PLATFORM) || "Definir atalho";
  }

  function updateShortcutButton(button, scene) {
    const failed = Boolean(scene.shortcut) && failedShortcuts.has(scene.id);
    button.textContent = describeShortcut(scene);
    button.classList.toggle("is-empty", !scene.shortcut && capturingSceneId !== scene.id);
    button.classList.toggle("is-capturing", capturingSceneId === scene.id);
    button.classList.toggle("is-failed", failed && capturingSceneId !== scene.id);
    button.title = failed ? "Outro programa já usa esta combinação. Escolha outra." : "Clique e pressione a combinação de teclas. Apagar remove o atalho; Esc cancela.";
  }

  /** Atualiza o que muda sem refazer a lista (cena ativa e estado dos atalhos). */
  function refreshState() {
    if (!list) return;
    for (const row of list.querySelectorAll(".scene-row")) {
      const scene = findScene(row.dataset.sceneId);
      if (!scene) continue;
      const isActive = scene.id === activeSceneId;
      row.classList.toggle("is-active", isActive);
      row.querySelector(".scene-activate").setAttribute("aria-pressed", isActive ? "true" : "false");
      updateShortcutButton(row.querySelector(".scene-shortcut"), scene);
      updatePlaceRow(row, scene);
    }
    const hasFailed = scenes.some((scene) => scene.shortcut && failedShortcuts.has(scene.id));
    if (failedNote) failedNote.classList.toggle("hidden", !hasFailed);
  }

  /** Mostra so os ajustes que fazem sentido para o arranjo escolhido. */
  function updateRowLayout(row, scene) {
    const look = row.querySelector(".scene-look");
    // Sem camera e sem desenho nao ha o que desfocar. Com o desenho, o desfoque e o escurecimento sao o padrao dos quadros.
    look.classList.toggle("no-camera", scene.camera === "hidden" && !scene.draw);
    // Sem mexer na camera nao ha troca a animar, e o desfoque e o escurecimento valem para a tela inteira.
    const keeps = api.isOverlayScene(scene);
    row.querySelector(".scene-transition").disabled = keeps;
    // Com o desenho, o desfoque e o escurecimento da cena sao o padrao de cada quadro que nasce nela (pedido do produtor em
    // 05/12/2026: cena e uma coisa, quadro e outra); o que for mudado na prancheta fica guardado no quadro.
    look.title = scene.draw
      ? "Com o desenho, este desfoque e este escurecimento são o padrão de cada quadro novo nesta cena. O que você mudar na prancheta fica guardado naquele quadro."
      : keeps
        ? "Nesta cena, o desfoque e o escurecimento valem para tudo o que estiver na tela."
        : "";
    row.querySelector(".scene-place").classList.toggle("hidden", scene.camera !== "placed");
  }

  // ─── Tela da prancheta de desenho ───

  function describeDisplay(display) {
    return `${display.label} (${display.width} × ${display.height})`;
  }

  /** Monta a escolha da tela onde a caneta risca, com as telas ligadas agora. */
  function renderPadDisplays(info) {
    if (!padSelect || !info || !Array.isArray(info.displays)) return;
    const others = info.displays.filter((display) => !display.recorded);
    const stored = info.choice || "";

    const options = [["", "Escolher sozinho"]];
    for (const display of others) options.push([display.id, describeDisplay(display)]);
    // A tela escolhida pode estar desligada: a escolha fica guardada para quando voltar.
    const value = others.some((display) => display.id === stored) ? stored : "";
    const signature = JSON.stringify([options, value]);
    if (padSelect.dataset.signature !== signature) {
      padSelect.dataset.signature = signature;
      padSelect.replaceChildren(
        ...options.map(([optionValue, text]) => {
          const option = document.createElement("option");
          option.value = optionValue;
          option.textContent = text;
          return option;
        })
      );
      padSelect.value = value;
    }
    padSelect.disabled = others.length === 0;

    const inUse = others.find((display) => display.id === info.padDisplayId);
    if (!others.length) {
      padHint.textContent = "Ligue a mesa digitalizadora, ou outra tela, para riscar.";
    } else if (padSelect.value === "" && inUse) {
      padHint.textContent = `A prancheta abre em ${inUse.label}: risque por cima com a caneta.`;
    } else {
      padHint.textContent = "";
    }
  }

  /** A posicao so pode ser guardada com a camera na posicao propria desta cena. */
  function updatePlaceRow(row, scene) {
    const canSave = placing && scene.id === activeSceneId && scene.camera === "placed";
    row.querySelector(".scene-place-save").disabled = !canSave;
    row.querySelector(".scene-place-hint").textContent = canSave ? "Arraste e redimensione a câmera, depois guarde." : "Entre na cena para ajustar o lugar da câmera.";
  }

  async function savePlace(sceneId) {
    const scene = findScene(sceneId);
    if (!scene) return;

    let result = null;
    try {
      result = await bridge.lugarDaCena(sceneId);
    } catch (_err) {
      result = null;
    }

    if (!result || !result.ok || !result.frame) {
      warn(result && result.reason === "busy" ? "A câmera ainda está trocando de cena. Tente de novo em um instante." : "Entre na cena, ajuste a câmera e guarde de novo.");
      return;
    }

    const saved = updateScene(sceneId, { frame: result.frame });
    if (saved) warn(`Posição guardada na cena "${saved.name}".`, 4000);
  }

  /** Pinta o trecho ja percorrido de um controle deslizante (como os outros da janela). */
  function paint(slider) {
    const min = Number(slider.min);
    const max = Number(slider.max);
    slider.style.setProperty("--range-fill", `${max > min ? Math.max(0, Math.min(100, ((Number(slider.value) - min) / (max - min)) * 100)) : 0}%`);
  }

  /** Controle deslizante de um ajuste da imagem (desfoque ou escurecimento). */
  function buildLookSlider(sceneId, field, labelText, max, value, suffix) {
    const input = document.createElement("input");
    input.type = "range";
    input.className = `scene-${field}`;
    input.id = `scene-${field}-${sceneId}`;
    input.min = "0";
    input.max = String(max);
    input.step = "1";
    input.value = String(value);
    paint(input);

    const output = document.createElement("span");
    output.className = "scene-look-value";
    const show = (amount) => {
      output.textContent = `${amount}${suffix}`;
    };
    show(value);

    // A cada passo a camera (ou a tela) ja mostra o resultado, se a cena estiver em uso.
    input.oninput = () => {
      const saved = updateScene(sceneId, { [field]: Number(input.value) });
      show(saved ? saved[field] : Number(input.value));
      paint(input);
    };

    return [buildLabel(input.id, labelText), input, output];
  }

  function buildRow(scene) {
    const row = document.createElement("div");
    row.className = "scene-row";
    row.setAttribute("role", "listitem");
    const sceneId = scene.id;
    row.dataset.sceneId = sceneId;

    const activate = document.createElement("button");
    activate.type = "button";
    activate.className = "scene-activate";
    activate.title = "Entrar nesta cena agora";
    activate.setAttribute("aria-label", `Entrar na cena ${scene.name}`);
    activate.appendChild(Object.assign(document.createElement("span"), { className: "scene-dot" }));
    activate.onclick = () => bridge.entrarNaCena(sceneId);

    const name = document.createElement("input");
    name.type = "text";
    name.className = "scene-name";
    name.maxLength = api.MAX_NAME_LENGTH;
    name.value = scene.name;
    name.setAttribute("aria-label", "Nome da cena");
    name.onchange = () => {
      // O nome pode voltar ajustado (vazio vira "Cena N").
      const saved = updateScene(sceneId, { name: name.value });
      if (saved) name.value = saved.name;
    };
    name.onkeydown = (event) => {
      if (event.key === "Enter") name.blur();
    };

    const camera = buildSelect("scene-camera", `scene-camera-${sceneId}`, CAMERA_OPTIONS, scene.camera);
    camera.onchange = () => {
      const saved = updateScene(sceneId, { camera: camera.value });
      if (!saved) return;
      updateRowLayout(row, saved);
      // Posicao propria: entra na cena para a camera poder ser ajustada sem mexer no tamanho normal dela.
      if (saved.camera === "placed") bridge.entrarNaCena(sceneId);
      updatePlaceRow(row, saved);
    };

    const transition = buildSelect("scene-transition", `scene-transition-${sceneId}`, TRANSITION_OPTIONS, scene.transition);
    transition.onchange = () => updateScene(sceneId, { transition: transition.value });

    // Segunda linha: como a camera fica nesta cena e o efeito ao entrar nela.
    const options = document.createElement("div");
    options.className = "scene-options";
    options.append(buildLabel(camera.id, "Câmera"), camera, buildLabel(transition.id, "Transição"), transition);

    // Terceira linha: desfoque da imagem inteira e escurecimento.
    const look = document.createElement("div");
    look.className = "scene-look";

    // Riscar por cima da tela compartilhada com a mesa digitalizadora.
    const draw = document.createElement("label");
    draw.className = "scene-draw";
    draw.title = "Riscar por cima da tela compartilhada com a mesa digitalizadora";
    const drawToggle = document.createElement("input");
    drawToggle.type = "checkbox";
    drawToggle.className = "scene-draw-toggle";
    drawToggle.checked = scene.draw;
    drawToggle.onchange = () => {
      const saved = updateScene(sceneId, { draw: drawToggle.checked });
      if (saved) updateRowLayout(row, saved);
    };
    draw.append(drawToggle, "Desenho");

    look.append(...buildLookSlider(sceneId, "blur", "Desfoque", api.MAX_BLUR, scene.blur, ""), ...buildLookSlider(sceneId, "dim", "Escurecer", api.MAX_DIM, scene.dim, "%"), draw);

    // Quarta linha, so na posicao propria: guardar onde a camera esta.
    const place = document.createElement("div");
    place.className = "scene-place";
    const savePlaceButton = document.createElement("button");
    savePlaceButton.type = "button";
    savePlaceButton.className = "btn btn-secondary btn-sm scene-place-save";
    savePlaceButton.textContent = "Guardar posição atual";
    savePlaceButton.onclick = () => savePlace(sceneId);
    const placeHint = document.createElement("span");
    placeHint.className = "scene-place-hint";
    place.append(savePlaceButton, placeHint);

    const shortcut = document.createElement("button");
    shortcut.type = "button";
    shortcut.className = "scene-shortcut";
    shortcut.onclick = () => {
      if (capturingSceneId === sceneId) stopCapture();
      else startCapture(sceneId);
    };
    updateShortcutButton(shortcut, scene);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-ghost btn-icon btn-sm scene-remove";
    remove.title = "Remover cena";
    remove.setAttribute("aria-label", `Remover a cena ${scene.name}`);
    remove.innerHTML = REMOVE_ICON;
    remove.onclick = () => {
      stopCapture();
      scenes = scenes.filter((item) => item.id !== sceneId);
      commit();
      render();
    };

    row.append(activate, name, shortcut, remove, options, look, place);
    updateRowLayout(row, scene);
    updatePlaceRow(row, scene);
    return row;
  }

  function render() {
    if (!list) return;
    list.replaceChildren(...scenes.map(buildRow));
    if (emptyNote) emptyNote.classList.toggle("hidden", scenes.length > 0);
    list.classList.toggle("hidden", scenes.length === 0);
    if (addButton) addButton.disabled = scenes.length >= api.MAX_SCENES;
    refreshState();
  }

  // ─── Gravacao do atalho ───

  function startCapture(sceneId) {
    if (capturingSceneId) stopCapture();
    // Um atalho da camera sendo gravado no outro cartao para antes.
    hooks.pararOutraGravacao();
    capturingSceneId = sceneId;
    capturingHeld = "";
    // Com os atalhos no sistema, a combinacao de uma cena existente dispararia a cena em vez de chegar a esta janela.
    bridge.suspenderAtalhos(true);
    window.addEventListener("keydown", onCaptureKeyDown, true);
    window.addEventListener("keyup", onCaptureKeyUp, true);
    window.addEventListener("mousedown", onCaptureMouseDown, true);
    window.addEventListener("blur", stopCapture);
    refreshState();
  }

  function stopCapture() {
    if (!capturingSceneId) return;
    capturingSceneId = null;
    capturingHeld = "";
    window.removeEventListener("keydown", onCaptureKeyDown, true);
    window.removeEventListener("keyup", onCaptureKeyUp, true);
    window.removeEventListener("mousedown", onCaptureMouseDown, true);
    window.removeEventListener("blur", stopCapture);
    bridge.suspenderAtalhos(false);
    refreshState();
  }

  function onCaptureMouseDown(event) {
    // Clicar fora do campo cancela; o clique no proprio campo e tratado por ele.
    if (!event.target.closest || !event.target.closest(".scene-shortcut.is-capturing")) stopCapture();
  }

  function onCaptureKeyDown(event) {
    const scene = findScene(capturingSceneId);
    if (!scene) {
      stopCapture();
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (event.key === "Escape") {
      stopCapture();
      return;
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      stopCapture();
      updateScene(scene.id, { shortcut: "" });
      refreshState();
      return;
    }

    const accelerator = api.acceleratorFromKeyEvent(event, PLATFORM);
    if (!accelerator) {
      // Continua esperando, mas mostra o que ja esta seguro e explica a recusa.
      showHeldModifiers(event);
      if (!event.repeat) explainRejectedKey(api.explainKeyEvent(event, PLATFORM));
      return;
    }

    if (api.isReservedAccelerator(accelerator, PLATFORM) || accelerator === ATALHO_DO_DESENHO) {
      warn("Essa combinação já é usada pelo aplicativo. Escolha outra.");
      return;
    }

    // Os atalhos da camera (tamanho e setas) podem ter sido trocados.
    if (hooks.atalhosDaCamera().includes(accelerator)) {
      warn("Essa combinação já é um atalho da câmera. Escolha outra.");
      return;
    }

    const owner = scenes.find((item) => item.id !== scene.id && item.shortcut === accelerator);
    if (owner) {
      warn(`Essa combinação já leva à cena "${owner.name}".`);
      return;
    }

    stopCapture();
    updateScene(scene.id, { shortcut: accelerator });
    refreshState();
  }

  function onCaptureKeyUp(event) {
    showHeldModifiers(event);
  }

  function showHeldModifiers(event) {
    const held = api.formatHeldModifiers(event, PLATFORM);
    if (held === capturingHeld) return;
    capturingHeld = held;
    refreshState();
  }

  function explainRejectedKey(reason) {
    const messages = {
      "needs-modifier": "Segure ⌘, ⌃ ou ⌥ e aperte a tecla. Por exemplo: ⌃⌥ 5.",
      key: "Essa tecla não serve de atalho. Use uma letra, um número, uma seta, Espaço ou uma tecla F.",
      unavailable: "O Mac só aceita atalhos até F20. Escolha outra tecla."
    };
    if (messages[reason]) warn(messages[reason]);
  }

  function addScene() {
    if (scenes.length >= api.MAX_SCENES) return;
    stopCapture();
    scenes.push({ name: "", camera: "floating", transition: "resize", shortcut: "" });
    commit();
    render();

    const lastName = list.querySelector(".scene-row:last-child .scene-name");
    if (lastName) {
      lastName.focus();
      lastName.select();
    }
  }

  /**
   * @param {object} options
   * @param {() => string[]} options.atalhosDaCamera - os atalhos da camera em uso (tamanho e setas)
   * @param {() => void} options.pararOutraGravacao - para a gravacao de um atalho da camera
   */
  function init(options) {
    api = window.RecordingScenes;
    bridge = window.ajustes;
    hooks = { ...hooks, ...options };
    list = document.getElementById("scene-list");
    emptyNote = document.getElementById("scene-empty");
    failedNote = document.getElementById("scene-shortcut-failed");
    notice = document.getElementById("scene-aviso");
    addButton = document.getElementById("btn-add-scene");
    padSelect = document.getElementById("scene-pad-display");
    padHint = document.getElementById("scene-pad-hint");
    if (!api || !bridge || !list) return;

    if (addButton) addButton.onclick = addScene;
    if (padSelect) padSelect.onchange = () => bridge.escolherMesa(padSelect.value);
  }

  /** O que o aplicativo conta: a lista (so na primeira vez), a cena em uso, os atalhos recusados e as telas ligadas. */
  function apply(data) {
    if (!api || !list || !data) return;
    const state = data.cenas;
    if (state) {
      // A lista e desta janela depois de lida: o que volta do aplicativo no meio de um arrasto nao a sobrescreve.
      if (!loaded && Array.isArray(state.scenes)) {
        loaded = true;
        scenes = api.normalizeScenes(state.scenes, { platform: PLATFORM });
        render();
      }
      activeSceneId = state.activeSceneId || null;
      failedShortcuts = new Set(state.failedShortcuts || []);
      placing = Boolean(state.placing);
      refreshState();
    }
    if (data.telas) renderPadDisplays(data.telas);
  }

  /** Nome da cena que usa o atalho, ou '' (para os atalhos da camera nao repetirem). */
  function getShortcutOwner(accelerator) {
    const owner = accelerator ? scenes.find((item) => item.shortcut === accelerator) : null;
    return owner ? owner.name : "";
  }

  window.AjustesCenas = { apply, getShortcutOwner, init, stopCapture };
})();
