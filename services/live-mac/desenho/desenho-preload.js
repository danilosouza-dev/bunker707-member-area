// A ponte das duas janelas do desenho na tela (desenho/camada.html e desenho/prancheta.html) com o processo principal
// (desenho/desenho.js). Os nomes sao os que as paginas trazidas do Clacut esperam (preload.js do Clacut, commit 3283423); so o
// que o desenho usa.
const { contextBridge, ipcRenderer } = require("electron");

const listen = (channel) => (callback) => {
  const handler = (_event, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld("electronAPI", {
  listDrawingBoards: () => ipcRenderer.invoke("drawing:padList"),
  onDrawingEvent: listen("drawing:event"),
  onDrawingHistory: listen("drawing:history"),
  // A trava da tela de tras foi solta por fora da prancheta (a tecla Esc): o cadeado acompanha.
  onDrawingPadLock: listen("drawing:pad-lock"),
  onDrawingPadScreen: listen("drawing:pad-screen"),
  onDrawingPadState: listen("drawing:pad-state"),
  // A imagem avulsa da camera nao veio para o Live Bunker707: a prancheta ouve, e nada chega.
  onDrawingPreviewFrame: listen("drawing:preview-frame"),
  onDrawingVisible: listen("drawing:visible"),
  openDrawingBoard: (file) => ipcRenderer.invoke("drawing:padOpen", file),
  saveDrawingBoard: (image) => ipcRenderer.invoke("drawing:padSave", image),
  sendDrawingPadEvent: (event) => ipcRenderer.send("drawing:padEvent", event),
  sendDrawingPadLook: (look) => ipcRenderer.send("drawing:padLook", look),
  sendDrawingPadMirror: (active) => ipcRenderer.send("drawing:padMirror", active === true)
});
