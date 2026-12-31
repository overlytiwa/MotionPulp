import React, { useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { Paths } from 'expo-file-system';
import * as Device from 'expo-device';
import { LOCAL_MODELS, LocalModel, modelBytes } from '@/core/modelCatalog';
import { cancelModelDownload, deleteModel, downloadModel, installedModel, modelStorageUsed, pauseModelDownload, selectModel, selectedModel, setWifiOnly, verifyModel, wifiOnly, type ModelProgress } from '@/core/modelFiles';
import { getPreference } from '@/state/theme';
import { Action, usePalette } from './primitives';

const size = (bytes: number) => `${(bytes / 1e9).toFixed(2)} GB`;
export function ModelsPanel() {
  const c = usePalette();
  const [wifi, setWifi] = useState(wifiOnly());
  const [progress, setProgress] = useState<Record<string, ModelProgress>>({});
  const [working, setWorking] = useState<string>();
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  const run = async (m: LocalModel) => {
    setWorking(m.id);
    try { await downloadModel(m, v => setProgress(p => ({ ...p, [m.id]: v }))); refresh(); }
    catch (error) { Alert.alert('Model download failed', error instanceof Error ? error.message : String(error)); refresh(); }
    finally { setWorking(undefined); }
  };
  const select = async (m: LocalModel) => { try { await verifyModel(m); selectModel(m); refresh(); } catch (error) { Alert.alert('Model verification failed', String(error)); } };
  return <View style={{ gap: 12 }}>
    <Text style={{ color: c.muted, lineHeight: 21 }}>Choose one model for offline visual editing. Downloads include weights and a vision projector. Exact files are verified before use.</Text>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9 }}><Text style={{ color: c.text, fontSize: 16 }}>Download over Wi-Fi only</Text><Switch value={wifi} onValueChange={v => { setWifi(v); setWifiOnly(v); }} /></View>
    <Text style={{ color: c.muted }}>Available storage {size(Paths.availableDiskSpace)} · Device RAM {Device.totalMemory ? size(Device.totalMemory) : 'Unknown'}</Text>
    {LOCAL_MODELS.map(m => {
      const installed = installedModel(m), selected = selectedModel()?.id === m.id, state = progress[m.id], paused = !!getPreference(`model-pause:${m.id}`) && !working;
      const consumed = modelStorageUsed(m);
      return <View key={m.id} style={{ backgroundColor: c.surface, borderRadius: 16, padding: 15, gap: 8 }}>
        <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{m.title}{selected ? ' · Selected' : ''}</Text>
        <Text style={{ color: c.muted }}>{m.note} · {size(modelBytes(m))} download · Apache 2.0</Text>
        <Text style={{ color: c.muted, fontSize: 12 }}>Storage used {size(consumed)} · Recommended RAM {size(m.minRamBytes)} or more</Text>
        {state && !installed && <Text style={{ color: c.blue }}>{state.state === 'downloading' ? `Downloading file ${state.fileIndex + 1} of ${m.files.length}: ${Math.round(state.bytesWritten / Math.max(1, state.totalBytes) * 100)}%` : state.state === 'verifying' ? 'Checking SHA-256…' : state.state === 'paused' ? 'Paused' : 'Ready'}</Text>}
        <ScrollView horizontal contentContainerStyle={{ gap: 8, paddingVertical: 3 }}>
          {installed ? <><Action label={selected ? 'Selected' : 'Use model'} disabled={selected} onPress={() => select(m)} /><Action label="Delete" onPress={() => Alert.alert('Delete model?', `Remove ${m.title} from this device?`, [{ text: 'Keep', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { try { deleteModel(m); setProgress(p => { const next = { ...p }; delete next[m.id]; return next; }); refresh(); } catch (e) { Alert.alert('Could not delete model', String(e)); } } }])} /></> : working === m.id ? <><Action label="Pause" onPress={() => pauseModelDownload(m.id).catch(e => Alert.alert('Could not pause', String(e)))} /><Action label="Cancel" onPress={() => { try { cancelModelDownload(m.id); } catch (e) { Alert.alert('Could not cancel', String(e)); } }} /></> : <Action label={paused ? 'Resume download' : 'Download'} onPress={() => run(m)} />}
        </ScrollView>
      </View>;
    })}
    <Text style={{ color: c.muted, lineHeight: 20 }}>Models are downloaded only when you choose to. Device support and speed depend on available memory and chipset. Visual input stays on this device.</Text>
  </View>;
}
