import { useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Alert, Platform, Pressable, Switch, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Ionicons } from '@expo/vector-icons';
import { Paths } from 'expo-file-system';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Device from 'expo-device';
import { NetworkStateType, useNetworkState } from 'expo-network';
import { LOCAL_MODELS, LocalModel, modelBytes } from '@/core/modelCatalog';
import { deleteModel, installedModel, modelStorageUsed, pauseModelDownload, selectModel, selectedModel, setWifiOnly, verifyModel, wifiOnly } from '@/core/modelFiles';
import { cancelManagedModelDownload, modelDownloads, refreshDownloadNetwork, startModelDownload, subscribeToModelDownloads } from '@/core/modelDownloads';
import { useTheme } from '@/state/theme';
import { Action, GlassControl, Glyph, usePalette } from './primitives';
import { NativePanel } from './NativePanel';

const bytes = (n: number) => n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(2)} GB`;
const capability = ['Identify prominent subjects and describe short clips. The smallest option for a first pass.', 'Describe actions across a sequence of frames and answer questions about a scene.', 'Read text in frames, compare scenes and describe longer actions. Requires more memory to run.'];
const shortCapability = ['Short scene descriptions', 'Actions and scene details', 'Visual detail and on-screen text'];
const downloadTitles = { waiting: 'Waiting for Wi-Fi', downloading: 'Downloading', verifying: 'Verifying', paused: 'Paused', interrupted: 'Interrupted' } as const;

function ModelAction({ label, icon, onPress, kind = 'secondary', disabled }: {
  label: string; icon?: keyof typeof Ionicons.glyphMap; onPress: () => void;
  kind?: 'primary' | 'secondary' | 'destructive' | 'cancel'; disabled?: boolean;
}) {
  const c = usePalette(), { dark } = useTheme(), ios = Platform.OS === 'ios';
  const primary = kind === 'primary';
  const glass = ios && isLiquidGlassAvailable();
  const color = kind === 'destructive' ? (dark ? '#FF9DA6' : '#B11227') : kind === 'cancel' && ios ? c.text : primary ? c.onPrimary : ios || kind === 'cancel' ? c.blue : c.onTonal;
  const fill = ios ? (glass ? 'transparent' : primary ? '#1BAAFF' : c.surface) : primary ? c.blue : kind === 'secondary' ? c.tonal : 'transparent';
  const content = <Pressable accessibilityRole="button" accessibilityState={{ disabled }} onPress={onPress} disabled={disabled}
    android_ripple={{ color: c.line, borderless: false }} style={{ minHeight: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
      paddingHorizontal: 12, opacity: disabled ? .45 : 1, backgroundColor: fill }}>
    {icon && <Ionicons name={icon} size={16} color={color} />}<Text style={{ color, textAlign: 'center', fontSize: 14, fontWeight: '600' }}>{label}</Text>
  </Pressable>;
  return glass ? <GlassControl style={{ borderRadius: 24 }} tint={primary ? '#1BAAFF' : undefined}>{content}</GlassControl> : content;
}

export function ModelsPanel({ detail, onSelectDetail }: { detail?: string; onSelectDetail: (id?: string) => void }) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const { dark } = useTheme();
  const network = useNetworkState();
  const group = ios && !dark ? c.bg : c.surface;
  const [wifi, setWifi] = useState(wifiOnly);
  const downloads = useSyncExternalStore(subscribeToModelDownloads, modelDownloads);
  const working = Object.keys(downloads).some(id => downloads[id]?.phase === 'downloading' || downloads[id]?.phase === 'verifying');
  const [checked, setChecked] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState(false);
  const [, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  const current = selectedModel();
  const ready = current && installedModel(current);
  const free = Paths.availableDiskSpace;
  const used = LOCAL_MODELS.reduce((sum, model) => sum + modelStorageUsed(model), 0);
  const model = LOCAL_MODELS.find(m => m.id === detail);
  const connection = network.isConnected === false ? 'Offline' : network.type === NetworkStateType.WIFI ? 'Wi-Fi' : network.type === NetworkStateType.CELLULAR ? 'Cellular' : network.isConnected ? 'Connected' : 'Checking';
  function choose(m: LocalModel) {
    void verifyModel(m).then(() => { selectModel(m); refresh(); }).catch(error => Alert.alert('Could not select model', String(error)));
  }
  function remove(m: LocalModel) { try { deleteModel(m); setDeleteConfirmation(false); refresh(); } catch (error) { Alert.alert('Could not delete model', String(error)); } }
  const label = (text: string) => <Text style={{ color: ios ? c.muted : c.blue, fontSize: 14, fontWeight: ios ? '500' : '600', paddingHorizontal: ios ? 15 : 4, marginTop: 16, marginBottom: 7 }}>{text}</Text>;
  const row = (key: string, value: string, divider = false, onPress?: () => void) => {
    const style = { minHeight: 51, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 11, marginStart: ios ? 16 : 0,
      paddingEnd: ios ? 16 : 4, paddingStart: ios ? 0 : 4, borderTopWidth: ios && divider ? .5 : 0, borderColor: c.line };
    const content = <><Text style={{ color: c.text, fontSize: 16, flex: 1 }}>{key}</Text><Text style={{ color: c.muted, fontSize: 14, flexShrink: 1, textAlign: 'right' }}>{value}</Text>
      {ios && onPress && <Ionicons name="chevron-forward" size={15} color={c.muted} />}</>;
    return onPress ? <Pressable accessibilityRole="button" key={key} style={style} onPress={onPress}>{content}</Pressable> : <View key={key} style={style}>{content}</View>;
  };
  const bar = (value: number) => <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }} style={{ height: 5, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' }}><View style={{ width: `${Math.min(1, value) * 100}%`, height: '100%', backgroundColor: c.blue }} /></View>;
  const stateOf = (m: LocalModel) => {
    const state = downloads[m.id];
    return state ? downloadTitles[state.phase] : installedModel(m) ? (current?.id === m.id ? 'Default' : 'Installed') : 'Available';
  };
  const grouped = { backgroundColor: ios ? group : 'transparent', borderRadius: ios ? 21 : 0, overflow: 'hidden' as const };
  if (detail === 'device') {
    const lowMemory = Device.totalMemory !== null ? LOCAL_MODELS.every(entry => (Device.totalMemory ?? 0) < entry.minRamBytes) : false;
    return <View>
      {label('This device')}
      <View style={grouped}>{row('Connection', connection)}{row('Available storage', bytes(free), true)}{row('Processing', checked && Device.totalMemory ? `Local · ${bytes(Device.totalMemory)} RAM` : 'Local', true)}</View>
      <Text style={{ color: c.muted, lineHeight: 21, margin: 13 }}>Check available storage and memory before downloading. Longer clips may use more working memory.</Text>
      {label('Model downloads')}
      <View style={grouped}>{LOCAL_MODELS.map((candidate, index) => row(candidate.title, `≈ ${bytes(modelBytes(candidate))}`, index > 0))}</View>
      <Text style={{ color: c.muted, lineHeight: 21, margin: 13 }}>These sizes include the compressed weights and vision projector. File size alone does not determine whether a model will run on this device.</Text>
      <Action icon="hardware-chip-outline" label="Check device" primary onPress={() => {
        setChecked(true);
        refresh();
        AccessibilityInfo.announceForAccessibility(`${bytes(Paths.availableDiskSpace)} available${Device.totalMemory ? `, ${bytes(Device.totalMemory)} memory` : ''}. ${lowMemory ? 'This device is below the listed memory requirements.' : ''}`);
      }} />
    </View>;
  }
  if (model) {
    const state = stateOf(model), info = downloads[model.id];
    const consumed = modelStorageUsed(model);
    const installed = installedModel(model) && !info;
    const size = modelBytes(model), downloaded = Math.min(size, info?.bytes ?? consumed);
    const percent = Math.floor(downloaded / size * 100);
    const detail = info?.phase === 'waiting' ? 'Your download will start when Wi-Fi is available.'
      : info?.phase === 'interrupted' ? info.message ?? 'Reconnect to continue downloading.'
      : info?.phase === 'paused' ? 'Resume when you’re ready. You can leave this page.'
      : info?.phase === 'verifying' ? 'Checking the model files before installation.'
      : info?.phase === 'downloading' ? 'You can leave this page while the model downloads.'
      : installed ? (state === 'Default' ? 'MotionPulp uses this model for on-device analysis.' : 'Choose this model as the default to use it for on-device analysis.')
      : 'Candidate model. MotionPulp checks device support and storage before downloading.';
    return <View style={{ paddingTop: 19, gap: 12 }}>
      <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 10, gap: 8 }}>
        <MaterialIcons name="memory" size={34} color={c.blue} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 27, fontWeight: ios ? '700' : '500', textAlign: 'center' }}>{model.title}</Text>
        <Text style={{ color: c.muted, textAlign: 'center', lineHeight: 21, fontSize: 15 }}>{capability[LOCAL_MODELS.indexOf(model)]}</Text>
      </View>
      {info && <View style={{ backgroundColor: group, borderRadius: 20, padding: 16, gap: 9 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>{state}</Text><Text style={{ color: c.muted, fontVariant: ['tabular-nums'] }}>{percent}%</Text>
        </View>
        {bar(downloaded / size)}
        <Text style={{ color: c.muted, fontSize: 13 }}>{bytes(downloaded)} of ≈ {bytes(size)}</Text>
      </View>}
      <View style={grouped}>
        {row('Status', info?.phase === 'paused' ? `${state} · ${percent}%` : state)}{row('Estimated file size', `≈ ${bytes(size)}`, true)}
        {row('On device', bytes(info ? Math.max(consumed, downloaded) : consumed), true)}{row('Device & storage', `${bytes(free)} free`, true, () => onSelectDetail('device'))}
      </View>
      <Text style={{ color: c.muted, lineHeight: 19, fontSize: 13, marginHorizontal: ios ? 14 : 4 }}>{detail}</Text>
      {info ? <>
        {info.phase === 'downloading' && <ModelAction label="Pause" icon="pause" onPress={() => { void pauseModelDownload(model.id).catch(error => Alert.alert('Could not pause', String(error))); }} />}
        {(info.phase === 'paused' || info.phase === 'interrupted') && <ModelAction label={info.phase === 'paused' ? 'Resume' : 'Retry'} icon={info.phase === 'paused' ? 'play' : 'refresh-outline'} kind="primary" disabled={working} onPress={() => { void startModelDownload(model); }} />}
        <ModelAction label="Cancel download" icon="close" disabled={info.phase === 'verifying'} onPress={() => { try { cancelManagedModelDownload(model); } catch (error) { Alert.alert('Could not cancel', String(error)); } }} />
      </> : installed ? <>
        {state !== 'Default' && <ModelAction label="Set as default" kind="primary" onPress={() => choose(model)} />}
        <ModelAction label="Delete model" icon="trash-outline" kind="destructive" onPress={() => setDeleteConfirmation(true)} />
      </> : <ModelAction kind="primary" icon="download-outline" label={`Download · ≈ ${bytes(size)}`} disabled={working} onPress={() => { void startModelDownload(model); }} />}
      <NativePanel fraction={.35} visible={deleteConfirmation} onDismiss={() => setDeleteConfirmation(false)}>
        <View style={{ paddingHorizontal: 16, paddingBottom: 20, gap: 10, backgroundColor: c.panel }}>
          <View style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center' }}>
            {ios && <GlassControl style={{ borderRadius: 24 }}><Glyph label="Close" icon="close" onPress={() => setDeleteConfirmation(false)} /></GlassControl>}
            <Text accessibilityRole="header" style={{ flex: 1, textAlign: ios ? 'center' : 'left', marginEnd: ios ? 48 : 0, color: c.text, fontSize: ios ? 17 : 22, fontWeight: ios ? '600' : '400' }}>Delete model?</Text>
            {!ios && <Glyph label="Close" icon="close" onPress={() => setDeleteConfirmation(false)} />}
          </View>
          <Text style={{ color: c.muted, lineHeight: 21, paddingVertical: 10 }}>{model.title} will be removed from this device. Your projects will stay intact.{state === 'Default' && !LOCAL_MODELS.some(candidate => candidate.id !== model.id && installedModel(candidate)) ? ' Offline analysis will turn off.' : ''}</Text>
          <ModelAction label="Delete model" kind="destructive" onPress={() => remove(model)} />
          <ModelAction label="Cancel" kind="cancel" onPress={() => setDeleteConfirmation(false)} />
        </View>
      </NativePanel>
    </View>;
  }
  return <View>
    <View style={{ backgroundColor: group, borderRadius: 21, padding: 18, gap: 12, marginTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.tonal, alignItems: 'center', justifyContent: 'center' }}>{ios ? <Ionicons name="hardware-chip-outline" size={24} color={c.blue} /> : <MaterialIcons name="memory" size={23} color={c.onTonal} />}</View>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 22, fontWeight: '500' }}>{ready ? 'Ready offline' : 'On-device AI'}</Text><Text style={{ color: c.muted, fontSize: 14 }}>{ready ? `${current.title} · On this device` : 'Choose a local model to get started.'}</Text></View>
      </View>
      {bar(used / Math.max(1, used + free))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: c.muted }}>{bytes(used)} in use</Text><Text style={{ color: c.muted }}>{bytes(free)} free</Text></View>
    </View>
    {label('Local models')}
    <View style={grouped}>{LOCAL_MODELS.map((m, index) => <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={m.title + ', ' + stateOf(m)} onPress={() => onSelectDetail(m.id)} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 85, gap: 14, marginStart: ios ? 16 : 0, paddingHorizontal: ios ? 0 : 4, paddingEnd: ios ? 16 : 4, borderTopWidth: ios && index > 0 ? .5 : 0, borderColor: c.line }}>
      <View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{m.title}</Text>
        <Text style={{ color: c.muted, fontSize: 14 }}>{shortCapability[index]}</Text>
        <Text style={{ color: c.muted, fontSize: 13 }}>{stateOf(m)} · ≈ {bytes(modelBytes(m))}</Text></View>
      {ios ? <Ionicons name={installedModel(m) ? 'checkmark' : 'download-outline'} size={21} color={c.blue} /> : <MaterialIcons name={installedModel(m) ? 'check' : 'download'} size={22} color={c.blue} />}
    </Pressable>)}</View>
    <Text style={{ color: c.muted, lineHeight: 21, marginTop: 6 }}>These models are under evaluation. Size estimates include the quantized weights and vision projector.</Text>
    {label('Downloads')}
    <View style={grouped}>
      <View style={{ minHeight: 53, paddingHorizontal: ios ? 16 : 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: c.text, fontSize: 16 }}>Wi-Fi only</Text><Switch accessibilityLabel="Wi-Fi only" value={wifi} trackColor={{ true: ios ? '#1BAAFF' : c.blue, false: c.line }} onValueChange={value => { setWifi(value); setWifiOnly(value); refreshDownloadNetwork(); }} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Device & storage" onPress={() => onSelectDetail('device')}
        style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 9, marginStart: ios ? 16 : 0, paddingStart: ios ? 0 : 4, paddingEnd: ios ? 16 : 4, borderTopWidth: ios ? .5 : 0, borderColor: c.line }}>
        <Text style={{ color: c.text, fontSize: 16, flex: 1 }}>Device & storage</Text><Text style={{ color: c.muted, fontSize: 14 }}>{connection}</Text>
        {ios && <Ionicons name="chevron-forward" size={14} color={c.muted} />}
      </Pressable>
    </View>
    <Text style={{ color: c.muted, lineHeight: 21, marginTop: 8 }}>Once installed, models work without a network connection. On-device analysis is free.</Text>
  </View>;
}
