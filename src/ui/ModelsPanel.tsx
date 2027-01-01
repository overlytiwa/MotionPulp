import { useState } from 'react';
import { Alert, Platform, Pressable, Switch, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Paths } from 'expo-file-system';
import * as Device from 'expo-device';
import { LOCAL_MODELS, LocalModel, modelBytes } from '@/core/modelCatalog';
import { cancelModelDownload, deleteModel, downloadModel, installedModel, modelStorageUsed, pauseModelDownload, selectModel, selectedModel, setWifiOnly, verifyModel, wifiOnly, type ModelProgress } from '@/core/modelFiles';
import { getPreference } from '@/state/theme';
import { Action, usePalette } from './primitives';

const bytes = (n: number) => n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(2)} GB`;
const capability = ['Identify prominent subjects and describe short clips.', 'Describe actions across a sequence of frames and answer questions about a scene.', 'Describe visual detail and on-screen text.'];
const shortCapability = ['Short scene descriptions', 'Actions and scene details', 'Visual detail and on-screen text'];

export function ModelsPanel({ detail, onSelectDetail }: { detail?: string; onSelectDetail: (id?: string) => void }) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const [wifi, setWifi] = useState(wifiOnly);
  const [progress, setProgress] = useState<Record<string, ModelProgress>>({});
  const [working, setWorking] = useState('');
  const [, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  const current = selectedModel();
  const ready = current && installedModel(current);
  const free = Paths.availableDiskSpace;
  const used = LOCAL_MODELS.reduce((sum, model) => sum + modelStorageUsed(model), 0);
  const model = LOCAL_MODELS.find(m => m.id === detail);
  const run = async (m: LocalModel) => {
    if (working) return;
    setWorking(m.id);
    try { await downloadModel(m, state => setProgress(previous => ({ ...previous, [m.id]: state }))); }
    catch (error) { Alert.alert('Download interrupted', error instanceof Error ? error.message : String(error)); }
    finally { setWorking(''); refresh(); }
  };
  function choose(m: LocalModel) {
    void verifyModel(m).then(() => { selectModel(m); refresh(); }).catch(error => Alert.alert('Could not select model', String(error)));
  }
  function remove(m: LocalModel) {
    Alert.alert('Delete model?', `Remove ${m.title} from this device?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { try { deleteModel(m); refresh(); } catch (error) { Alert.alert('Could not delete model', String(error)); } } },
    ]);
  }
  const label = (text: string) => <Text style={{ color: c.blue, fontSize: 14, fontWeight: '600', marginTop: 16, marginBottom: 6 }}>{text}</Text>;
  const row = (key: string, value: string) => <View key={key} style={{ minHeight: 55, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingHorizontal: ios ? 12 : 4, backgroundColor: ios ? c.bg : 'transparent' }}>
    <Text style={{ color: c.text, fontSize: 16, flexShrink: 1 }}>{key}</Text><Text style={{ color: c.muted, fontSize: 14 }}>{value}</Text>
  </View>;
  const bar = (value: number) => <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }} style={{ height: 5, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' }}><View style={{ width: `${Math.min(1, value) * 100}%`, height: '100%', backgroundColor: c.blue }} /></View>;
  const stateOf = (m: LocalModel) => current?.id === m.id && installedModel(m) ? 'Default' : installedModel(m) ? 'Installed' : working === m.id ? progress[m.id]?.state === 'verifying' ? 'Verifying' : 'Downloading' : getPreference(`model-pause:${m.id}`) ? 'Paused' : 'Available';
  if (model) {
    const state = stateOf(model), info = progress[model.id];
    const consumed = modelStorageUsed(model);
    const downloaded = Math.min(modelBytes(model), info && state === 'Downloading' ? model.files.slice(0, info.fileIndex).reduce((sum, file) => sum + file.bytes, 0) + info.bytesWritten : consumed);
    return <View style={{ paddingTop: 18, gap: 8 }}>
      <View style={{ alignItems: 'center', paddingVertical: 18, gap: 10 }}>
        <MaterialIcons name="memory" size={34} color={c.blue} />
        <Text style={{ color: c.text, fontSize: 27, fontWeight: '500', textAlign: 'center' }}>{model.title}</Text>
        <Text style={{ color: c.muted, textAlign: 'center', lineHeight: 21, fontSize: 15 }}>{capability[LOCAL_MODELS.indexOf(model)]}</Text>
      </View>
      {working === model.id && <View style={{ backgroundColor: c.surface, borderRadius: 20, padding: 18, gap: 10 }}>
        <Text style={{ color: c.text, fontWeight: '600' }}>{state}</Text>
        {bar(downloaded / modelBytes(model))}
        <Text style={{ color: c.muted }}>{bytes(downloaded)} of ≈ {bytes(modelBytes(model))}</Text>
      </View>}
      <View style={{ borderRadius: ios ? 18 : 0, overflow: 'hidden' }}>
        {row('Status', state)}{row('Estimated file size', `≈ ${bytes(modelBytes(model))}`)}
        {row('On device', bytes(consumed))}{row('Device & storage', `${bytes(free)} free`)}
      </View>
      <Text style={{ color: c.muted, lineHeight: 21, marginVertical: 10 }}>Candidate model · Apache 2.0. MotionPulp checks storage and device support before downloading.</Text>
      {working === model.id ? <>
        <Action label="Pause" disabled={state === 'Verifying'} icon="pause" onPress={() => { void pauseModelDownload(model.id).catch(error => Alert.alert('Could not pause', String(error))); }} />
        <Action label="Cancel download" disabled={state === 'Verifying'} icon="close" onPress={() => { try { cancelModelDownload(model.id); } catch (error) { Alert.alert('Could not cancel', String(error)); } }} />
      </> : installedModel(model) ? <>
        {state !== 'Default' && <Action label="Set as default" primary onPress={() => choose(model)} />}
        <Pressable accessibilityRole="button" onPress={() => remove(model)} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#C92C3D', fontWeight: '600' }}>Delete model</Text></Pressable>
      </> : <Action primary icon="download-outline" label={state === 'Paused' ? 'Resume download' : `Download · ≈ ${bytes(modelBytes(model))}`} disabled={!!working} onPress={() => { void run(model); }} />}
    </View>;
  }
  return <View>
    <View style={{ backgroundColor: ios ? c.bg : c.surface, borderRadius: 20, padding: 18, gap: 13, marginTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.tonal, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="memory" size={23} color={c.onTonal} /></View>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 22, fontWeight: '500' }}>{ready ? 'Ready offline' : 'On-device AI'}</Text><Text style={{ color: c.muted, fontSize: 14 }}>{ready ? `${current.title} · On this device` : 'Choose a local model to get started.'}</Text></View>
      </View>
      {bar(used / Math.max(1, used + free))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: c.muted }}>{bytes(used)} in use</Text><Text style={{ color: c.muted }}>{bytes(free)} free</Text></View>
    </View>
    {label('Local models')}
    {LOCAL_MODELS.map((m, index) => <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={m.title + ', ' + stateOf(m)} onPress={() => onSelectDetail(m.id)} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 85, gap: 16, paddingHorizontal: 4 }}>
      <View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{m.title}</Text>
        <Text style={{ color: c.muted, fontSize: 14 }}>{shortCapability[index]}</Text>
        <Text style={{ color: c.muted, fontSize: 13 }}>{stateOf(m)} · ≈ {bytes(modelBytes(m))}</Text></View>
      <MaterialIcons name={current?.id === m.id ? 'check' : 'download'} size={22} color={c.blue} />
    </Pressable>)}
    <Text style={{ color: c.muted, lineHeight: 21, marginTop: 6 }}>These models are under evaluation. Size estimates include the quantized weights and vision projector.</Text>
    {label('Downloads')}
    <View style={{ minHeight: 56, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ color: c.text, fontSize: 16 }}>Wi-Fi only</Text><Switch accessibilityLabel="Wi-Fi only" value={wifi} trackColor={{ true: c.blue, false: c.line }} onValueChange={value => { setWifi(value); setWifiOnly(value); }} />
    </View>
    {row('Device & storage', Device.totalMemory ? `${bytes(Device.totalMemory)} RAM` : `${bytes(free)} free`)}
    <Text style={{ color: c.muted, lineHeight: 21, marginTop: 8 }}>Once installed, models work without a network connection. On-device analysis is free.</Text>
  </View>;
}
