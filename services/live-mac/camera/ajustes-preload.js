// A ponte da janela "Ajustes da apresentacao" (camera/ajustes.html): ler os ajustes, guardar o que mudou, abrir ou fechar a
// camera flutuante, trocar o tamanho dela, dizer a altura do cartao e soltar os atalhos do sistema enquanto um atalho novo e
// gravado. Das cenas (camera/ajustes-cenas.js): guardar a lista, entrar numa cena, guardar o lugar da camera numa cena e
// escolher a tela da prancheta do desenho.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ajustes", {
  altura: (height) => ipcRenderer.send("ajustes:altura", height),
  aoMudar: (callback) => ipcRenderer.on("ajustes:estado", (_event, data) => callback(data)),
  entrarNaCena: (id) => ipcRenderer.send("ajustes:cena", String(id || "")),
  escolherMesa: (id) => ipcRenderer.send("ajustes:mesa", String(id || "")),
  guardarCenas: (cenas) => ipcRenderer.send("ajustes:cenas", cenas),
  lugarDaCena: (id) => ipcRenderer.invoke("ajustes:lugar", String(id || "")),
  guardar: (patch) => ipcRenderer.send("ajustes:guardar", patch),
  ler: () => ipcRenderer.invoke("ajustes:ler"),
  ligarCamera: (on) => ipcRenderer.send("ajustes:camera", on === true),
  suspenderAtalhos: (suspended) => ipcRenderer.send("ajustes:suspender", suspended === true),
  trocarTamanho: () => ipcRenderer.send("ajustes:tamanho")
});
