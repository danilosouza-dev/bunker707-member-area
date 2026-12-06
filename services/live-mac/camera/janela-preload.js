// A ponte da janela da camera flutuante (camera/janela.html) com o processo principal (camera/flutuante.js). Os nomes sao os
// que a pagina trazida do Clacut espera (preload.js do Clacut, commit 3283423); so o que a camera usa.
const { contextBridge, ipcRenderer } = require("electron");

const listen = (channel) => (callback) => {
  const handler = (_event, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld("electronAPI", {
  bubbleEdgeResize: (payload) => ipcRenderer.send("flutuante:bubbleEdgeResize", payload),
  moveWebcamBubble: (dx, dy) => ipcRenderer.send("flutuante:moveWebcamBubble", { dx, dy }),
  onUpdateConfig: listen("webcam:update-config"),
  // Das cenas: esmaecer (a camera some e reaparece) e o desfoque e o escurecimento da imagem.
  onWebcamFade: listen("webcam:fade"),
  onWebcamFadeCancel: listen("webcam:fade-cancel"),
  onWebcamSceneLook: listen("webcam:scene-look"),
  onWebcamSizeMode: listen("webcam:size-mode"),
  onWebcamSizeTransition: listen("webcam:size-transition"),
  onWebcamSizeTransitionCancel: listen("webcam:size-transition-cancel"),
  resetWebcamBubbleSize: () => ipcRenderer.send("flutuante:resetWebcamBubbleSize"),
  snapWebcamBubble: (edge) => ipcRenderer.send("flutuante:snapWebcamBubble", { edge }),
  toggleWebcamBubbleSize: () => ipcRenderer.send("flutuante:toggleWebcamBubbleSize"),
  webcamFadeDone: (id, phase) => ipcRenderer.send("flutuante:webcamFadeDone", { id, phase }),
  webcamTransitionDone: (id) => ipcRenderer.send("flutuante:webcamTransitionDone", { id }),
  webcamTransitionReady: (id) => ipcRenderer.send("flutuante:webcamTransitionReady", { id })
});
