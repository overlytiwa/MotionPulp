import { AppState } from 'react-native';
import { addNetworkStateListener, getNetworkStateAsync, NetworkStateType, type NetworkState } from 'expo-network';
import { getPreference, setPreference } from '@/state/theme';
import { LOCAL_MODELS, modelBytes, type LocalModel } from './modelCatalog';
import { discardModelDownload, downloadModel, installedModel, modelStorageUsed, pauseModelDownload, wifiOnly } from './modelFiles';

type Phase = 'waiting' | 'downloading' | 'verifying' | 'paused' | 'interrupted';
type Status = { phase: Phase; bytes: number; message?: string };
const listeners = new Set<() => void>();
const key = (model: LocalModel) => `model-download-status:${model.id}`;
let current: { model: LocalModel; cancel: AbortController; wifiPause: boolean } | undefined;
let snapshot: Readonly<Record<string, Status | undefined>> = Object.fromEntries(LOCAL_MODELS.map(model => {
  const saved = getPreference(key(model));
  const phase = saved === 'waiting' ? 'waiting' : getPreference(`model-pause:${model.id}`) ? 'paused' : saved ? 'interrupted' : undefined;
  return [model.id, !installedModel(model) && phase ? { phase, bytes: modelStorageUsed(model) } : undefined];
}));

export function subscribeToModelDownloads(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const modelDownloads = () => snapshot;

function publish(model: LocalModel, status?: Status) {
  const previous = snapshot[model.id];
  if (previous?.phase !== status?.phase) setPreference(key(model), status?.phase ?? '');
  snapshot = { ...snapshot, [model.id]: status };
  for (const listener of listeners) listener();
}
const connected = (network: NetworkState) => network.isConnected === true && network.isInternetReachable !== false;
const hasWifi = (network: NetworkState) => connected(network) && network.type === NetworkStateType.WIFI;

export async function startModelDownload(model: LocalModel) {
  if (current || installedModel(model)) return;
  const request = { model, cancel: new AbortController(), wifiPause: false };
  current = request;
  const bytes = modelStorageUsed(model);
  let received = bytes;
  publish(model, { phase: 'downloading', bytes });
  try {
    const network = await getNetworkStateAsync();
    if (request.cancel.signal.aborted) return;
    if (wifiOnly() && !hasWifi(network)) { publish(model, { phase: 'waiting', bytes }); return; }
    const result = await downloadModel(model, progress => {
      if (request.cancel.signal.aborted || progress.state === 'installed') return;
      const before = model.files.slice(0, progress.fileIndex).reduce((total, file) => total + file.bytes, 0);
      received = Math.min(modelBytes(model), Math.max(received, before + progress.bytesWritten));
      const phase = progress.state === 'paused' && request.wifiPause ? 'waiting' : progress.state;
      publish(model, { phase, bytes: received });
    }, request.cancel.signal);
    if (result === 'installed') publish(model);
  } catch (error) {
    if (!request.cancel.signal.aborted) {
      publish(model, { phase: request.wifiPause ? 'waiting' : 'interrupted', bytes: modelStorageUsed(model), message: error instanceof Error ? error.message : String(error) });
    }
  } finally {
    current = undefined;
    if (request.cancel.signal.aborted) {
      try { discardModelDownload(model); publish(model); }
      catch (error) { publish(model, { phase: 'interrupted', bytes: modelStorageUsed(model), message: String(error) }); }
    }
    if (snapshot[model.id]?.phase === 'waiting') {
      void getNetworkStateAsync().then(continueWaitingDownload).catch(() => {});
    }
  }
}

export function cancelManagedModelDownload(model: LocalModel) {
  if (current?.model.id === model.id) { current.cancel.abort(); return; }
  discardModelDownload(model);
  publish(model);
}

function continueWaitingDownload(network: NetworkState) {
  if (current) {
    const request = current;
    if (wifiOnly() && !hasWifi(network) && !request.wifiPause && snapshot[request.model.id]?.phase === 'downloading') {
      request.wifiPause = true;
      void pauseModelDownload(request.model.id).catch(() => { request.wifiPause = false; });
    }
    return;
  }
  if (!(wifiOnly() ? hasWifi(network) : connected(network))) return;
  const waiting = LOCAL_MODELS.find(model => snapshot[model.id]?.phase === 'waiting');
  if (waiting) void startModelDownload(waiting);
}

export function refreshDownloadNetwork() {
  void getNetworkStateAsync().then(continueWaitingDownload).catch(() => {});
}

export function observeModelDownloadNetwork() {
  const network = addNetworkStateListener(continueWaitingDownload);
  const app = AppState.addEventListener('change', state => { if (state === 'active') refreshDownloadNetwork(); });
  refreshDownloadNetwork();
  return () => { network.remove(); app.remove(); };
}
