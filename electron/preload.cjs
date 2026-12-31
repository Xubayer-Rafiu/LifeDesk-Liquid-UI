const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  openFloatingWindow: payload => ipcRenderer.invoke('lifedesk:open-floating', payload),
  closeFloatingWindow: id => ipcRenderer.invoke('lifedesk:close-floating', id),
  isFloatingWindowOpen: id => ipcRenderer.invoke('lifedesk:is-floating-open', id),
  syncFloatingWindowState: payload => ipcRenderer.send('lifedesk:sync-floating-state', payload),
  syncFloatingWindowTheme: theme => ipcRenderer.send('lifedesk:sync-floating-theme', theme),
  onFloatingWindowAction: listener => { const fn=(_e,p)=>listener(p); ipcRenderer.on('lifedesk:floating-action',fn); return ()=>ipcRenderer.removeListener('lifedesk:floating-action',fn); },
  onFloatingWindowClosed: listener => { const fn=(_e,p)=>listener(p); ipcRenderer.on('lifedesk:floating-closed',fn); return ()=>ipcRenderer.removeListener('lifedesk:floating-closed',fn); },
  focusMainWindow: () => ipcRenderer.invoke('lifedesk:focus-main'),
  setZoomFactor: factor => ipcRenderer.send('lifedesk:set-zoom',factor),
  getZoomFactor: () => ipcRenderer.sendSync('lifedesk:get-zoom'),
  setFullScreen: enabled => ipcRenderer.invoke('lifedesk:set-fullscreen',enabled),
});
