import * as Device from 'expo-device';
import * as Network from 'expo-network';
import { Platform } from 'react-native';
import { Directory, DownloadTask, File, Paths, type DownloadPauseState } from 'expo-file-system';
import { getPreference, setPreference } from '@/state/theme';
import { LOCAL_MODELS, LocalModel, findModel, modelBytes, modelUrl } from './modelCatalog';

export type ModelProgress = { modelId: string; fileIndex: number; bytesWritten: number; totalBytes: number; state: 'downloading' | 'verifying' | 'paused' | 'installed' };
const tasks = new Map<string, DownloadTask>();
const folder = (m: LocalModel) => new Directory(Paths.document, 'models', m.id);
const path = (m: LocalModel, index: number) => new File(folder(m), m.files[index].name);
const pauseKey = (m: LocalModel) => `model-pause:${m.id}`;

export function installedModel(m: LocalModel) { return m.files.every((f, i) => { const local = path(m, i); return local.exists && local.size === f.bytes; }); }
export function modelStorageUsed(m: LocalModel) { return m.files.reduce((n, _f, i) => { const local = path(m, i); return n + (local.exists ? local.size : 0); }, 0); }
export function selectedModel() { return findModel(getPreference('selectedModel', '')); }
export function wifiOnly() { return getPreference('wifiOnly', 'true') === 'true'; }
export function setWifiOnly(value: boolean) { setPreference('wifiOnly', String(value)); }
export function selectModel(m: LocalModel) { if (!installedModel(m)) throw new Error('Install both model files before selecting this model.'); setPreference('selectedModel', m.id); }

export async function verifyModel(m: LocalModel) {
  for (let i = 0; i < m.files.length; i++) {
    const local = path(m, i), spec = m.files[i];
    if (!local.exists || local.size !== spec.bytes) throw new Error(`${spec.name} is missing or incomplete.`);
    if ((await local.digest('SHA-256')).toLowerCase() !== spec.sha256) throw new Error(`${spec.name} failed its SHA-256 check. Delete and retry the download.`);
  }
  return { model: path(m, 0).uri, projector: path(m, 1).uri };
}

export async function downloadModel(m: LocalModel, onProgress: (value: ModelProgress) => void, signal: AbortSignal): Promise<'installed' | 'paused'> {
  if (tasks.has(m.id)) throw new Error('This model is already downloading.');
  const network = await Network.getNetworkStateAsync();
  if (!network.isConnected || network.isInternetReachable === false) throw new Error('Connect to the internet to download this model.');
  if (wifiOnly() && network.type !== Network.NetworkStateType.WIFI) throw new Error('Connect to Wi-Fi or turn off Wi-Fi-only downloads in Settings.');
  if (Device.totalMemory && Device.totalMemory < m.minRamBytes) throw new Error('This model needs more device memory than is available.');
  if (Platform.OS === 'android' && Device.supportedCpuArchitectures && !Device.supportedCpuArchitectures.some(arch => /arm64|x86[_-]64/i.test(arch))) throw new Error('Local AI requires a 64-bit Android device.');
  const needed = m.files.reduce((n, f, i) => n + (path(m, i).exists && path(m, i).size === f.bytes ? 0 : f.bytes), 0);
  if (Paths.availableDiskSpace < Math.ceil(needed * 1.15)) throw new Error('Free more storage before downloading this model.');
  folder(m).create({ idempotent: true, intermediates: true });
  const saved = getPreference(pauseKey(m));
  let paused: { index: number; state: DownloadPauseState } | null = null;
  try { if (saved) paused = JSON.parse(saved); } catch { setPreference(pauseKey(m), ''); }
  for (let i = 0; i < m.files.length; i++) {
    if (signal.aborted) throw new Error('The download was cancelled.');
    const file = m.files[i], local = path(m, i);
    if (local.exists && local.size === file.bytes) {
      onProgress({ modelId: m.id, fileIndex: i, bytesWritten: file.bytes, totalBytes: file.bytes, state: 'verifying' });
      if ((await local.digest('SHA-256')).toLowerCase() === file.sha256) continue;
      local.delete();
    }
    const url = modelUrl(m, file);
    const resume = paused?.index === i && paused.state?.resumeData && paused.state.fileUri === local.uri && paused.state.url === url ? paused.state : undefined;
    if (local.exists && !resume) local.delete();
    const options = { signal, onProgress: (data: Pick<ModelProgress, 'bytesWritten' | 'totalBytes'>) => onProgress({ modelId: m.id, fileIndex: i, ...data, state: 'downloading' as const }) };
    const task = resume ? DownloadTask.fromSavable(resume, options) : File.createDownloadTask(url, local, options);
    tasks.set(m.id, task);
    try {
      const completed = task.state === 'paused' ? await task.resumeAsync() : await task.downloadAsync();
      if (!completed) {
        setPreference(pauseKey(m), JSON.stringify({ index: i, state: task.savable() }));
        onProgress({ modelId: m.id, fileIndex: i, bytesWritten: local.exists ? local.size : 0, totalBytes: file.bytes, state: 'paused' });
        return 'paused';
      }
      onProgress({ modelId: m.id, fileIndex: i, bytesWritten: file.bytes, totalBytes: file.bytes, state: 'verifying' });
      if (completed.size !== file.bytes || (await completed.digest('SHA-256')).toLowerCase() !== file.sha256) {
        completed.delete(); throw new Error(`${file.name} failed its SHA-256 check. Retry the download.`);
      }
      setPreference(pauseKey(m), ''); paused = null;
    } catch (error) {
      setPreference(pauseKey(m), '');
      throw error;
    } finally { tasks.delete(m.id); task.release(); }
  }
  onProgress({ modelId: m.id, fileIndex: m.files.length - 1, bytesWritten: modelBytes(m), totalBytes: modelBytes(m), state: 'installed' });
  return 'installed';
}

export async function pauseModelDownload(id: string) { const task = tasks.get(id); if (!task) throw new Error('No download is active.'); await task.pauseAsync(); }
export function discardModelDownload(m: LocalModel) {
  if (tasks.has(m.id)) throw new Error('Wait for the download to stop.');
  setPreference(pauseKey(m), '');
  if (!installedModel(m) && folder(m).exists) folder(m).delete();
}
export function deleteModel(m: LocalModel) {
  if (tasks.has(m.id)) throw new Error('Cancel the download before deleting this model.');
  const dir = folder(m); if (dir.exists) dir.delete();
  setPreference(pauseKey(m), '');
  if (selectedModel()?.id === m.id) {
    const fallback = LOCAL_MODELS.find(candidate => candidate.id !== m.id && installedModel(candidate));
    setPreference('selectedModel', fallback?.id ?? '');
    if (!fallback) setPreference('autoAnalyzeClips', 'false');
  }
}
