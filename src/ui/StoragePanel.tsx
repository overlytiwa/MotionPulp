import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Directory, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { clearVideoCacheAsync, getCurrentVideoCacheSize } from 'expo-video';
import { LOCAL_MODELS } from '@/core/modelCatalog';
import { modelStorageUsed } from '@/core/modelFiles';
import { Action, usePalette } from './primitives';
import { EditorNotice } from './EditorNotice';

const fontCache = new Directory(Paths.cache, 'font-previews');
const diskSize = (directory: Directory) => directory.exists ? directory.info().size ?? 0 : 0;
const sizeLabel = (bytes: number) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${(bytes / 1e6).toFixed(bytes > 10e6 ? 0 : 1)} MB`;

function usage() {
  return { available: Paths.availableDiskSpace,
    projects: diskSize(new Directory(Paths.document, 'media')) + diskSize(new Directory(Paths.document, 'fonts')),
    models: LOCAL_MODELS.reduce((bytes, model) => bytes + modelStorageUsed(model), 0),
    cache: diskSize(fontCache) + getCurrentVideoCacheSize() };
}

export function StoragePanel({ onModels }: { onModels: () => void }) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const [sizes, setSizes] = useState(usage);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState('');
  const total = sizes.projects + sizes.models + sizes.cache;
  const portion = total / Math.max(1, total + sizes.available);
  const group = c.bg === '#000000' ? c.surface : c.bg;
  const clear = async () => {
    if (clearing) return;
    setClearing(true); setNotice('');
    try {
      await clearVideoCacheAsync();
      if (fontCache.exists) fontCache.delete();
      await Image.clearDiskCache();
      setNotice('Cache cleared');
    } catch {
      setNotice('Temporary files are in use. Try again when playback has stopped.');
    } finally { setSizes(usage()); setClearing(false); }
  };
  const row = (label: string, amount: number, index: number, onPress?: () => void) => (
    <Pressable key={label} accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}
      style={{ minHeight: ios ? 51 : 54, paddingHorizontal: ios ? 16 : 4, flexDirection: 'row', alignItems: 'center', gap: 8,
        borderTopWidth: ios && index > 0 ? .5 : 0, borderColor: c.line }}>
      <Text style={{ color: c.text, fontSize: 16, flex: 1 }}>{label}</Text>
      <Text style={{ color: c.muted, fontSize: 15 }}>{sizeLabel(amount)}</Text>
      {onPress && <MaterialIcons name="chevron-right" size={20} color={c.muted} />}
    </Pressable>
  );
  const label = `Clear cache · ${sizeLabel(sizes.cache)}`;
  return <View style={{ gap: 14 }}>
    <View style={{ minHeight: 110, padding: 16, borderRadius: 22, gap: 5, backgroundColor: ios ? group : c.surface }}>
      <Text style={{ color: c.text, fontSize: 22, fontWeight: '600' }}>≈ {sizeLabel(total)} used</Text>
      <Text style={{ color: c.muted }}>{sizeLabel(sizes.available)} available on this device</Text>
      <View accessibilityRole="progressbar" accessibilityLabel="MotionPulp storage usage" accessibilityValue={{ min: 0, max: 100, now: Math.round(portion * 100) }}
        style={{ height: 6, marginTop: 14, borderRadius: 4, backgroundColor: c.line }}>
        <View style={{ width: `${portion * 100}%`, height: 6, borderRadius: 4, backgroundColor: ios ? '#1BAAFF' : c.blue }} />
      </View>
    </View>
    <View style={ios ? { backgroundColor: group, borderRadius: 21, overflow: 'hidden' } : undefined}>
      {row('Projects', sizes.projects, 0)}
      {row('Local models', sizes.models, 1, onModels)}
      {row('Temporary files', sizes.cache, 2)}
    </View>
    <Text style={{ color: c.muted, lineHeight: 20, paddingHorizontal: ios ? 15 : 4 }}>
      Temporary files include thumbnails and playback previews. Clearing them keeps your projects and original clips.
    </Text>
    {ios ? <Action label={label} icon="trash-outline" disabled={clearing} onPress={() => { void clear(); }} /> :
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: clearing }} disabled={clearing} onPress={() => { void clear(); }}
        style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 24, flexDirection: 'row', gap: 8, backgroundColor: c.tonal }}>
        <MaterialIcons name="delete-outline" size={20} color={c.onTonal} /><Text style={{ color: c.onTonal, fontWeight: '600' }}>{label}</Text>
      </Pressable>}
    <EditorNotice message={notice} bottom={54} />
  </View>;
}
