// The only bridge between the game page and the desktop shell: what machine this is, and the three update calls.
const { contextBridge, ipcRenderer } = require('electron');

const flag = (name) => process.argv.some((a) => a === `--simoom-${name}=1`);

contextBridge.exposeInMainWorld('simoomDesktop', {
  platform: process.platform,
  arch: process.arch,
  updatable: flag('updatable'),
  pkg: ['appimage', 'deb'].find((k) => process.argv.includes(`--simoom-pkg=${k}`)),
  onUpdate: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('update', (_event, e) => {
      if (!e || typeof e.state !== 'string') return;
      cb({
        state: e.state,
        version: typeof e.version === 'string' ? e.version : undefined,
        percent: typeof e.percent === 'number' ? e.percent : undefined,
      });
    });
  },
  check: () => ipcRenderer.send('update-check'),
  install: () => ipcRenderer.send('update-install'),
});
