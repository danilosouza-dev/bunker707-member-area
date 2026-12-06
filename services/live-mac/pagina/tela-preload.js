// O seletor de tela do aplicativo: so a lista de telas e janelas e a escolha (a fonte, o som do computador e a camera
// flutuante por cima da tela).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("seletor", {
  escolher: (id, sound, camera) => ipcRenderer.send("tela:escolha", id, sound, camera),
  ajustes: () => ipcRenderer.send("tela:ajustes"),
  fontes: () => ipcRenderer.invoke("tela:fontes")
});
