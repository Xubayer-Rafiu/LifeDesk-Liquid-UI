const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lifedeskFloating', {
  action: (payload) => ipcRenderer.send('lifedesk:floating-action', payload),
  dragStart: (id) => ipcRenderer.send('lifedesk:floating-drag-start', id),
  dragMove: (id) => ipcRenderer.send('lifedesk:floating-drag-move', id),
  dragEnd: (id) => ipcRenderer.send('lifedesk:floating-drag-end', id),
  onState: (listener) =>
    ipcRenderer.on('lifedesk:floating-state', (_event, state) => listener(state)),
  onTheme: (listener) =>
    ipcRenderer.on('lifedesk:floating-theme', (_event, theme) => listener(theme)),
});
