import { contextBridge, ipcRenderer } from 'electron';
import { CHANNEL_PATTERN, type Channel } from '../shared/channels';

// The renderer gets ONE narrow function; no Node, no ipcRenderer, no arbitrary channels.
contextBridge.exposeInMainWorld('erp', {
  invoke: (channel: Channel, payload?: unknown) => {
    if (typeof channel !== 'string' || !CHANNEL_PATTERN.test(channel)) return Promise.resolve({ ok: false, error: 'Channel not allowed' });
    return ipcRenderer.invoke(channel, payload);
  },
});
