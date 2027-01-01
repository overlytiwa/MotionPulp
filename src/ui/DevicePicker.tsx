import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import {
  Album, Asset, AssetField, MediaType, Query, getPermissionsAsync, requestPermissionsAsync,
  type AlbumMetadata, type AssetMetadata,
} from 'expo-media-library';
import { importVisualSources, selectVisualSources, type VisualSource, type VisualType } from '@/core/import';
import type { Media } from '@/core/model';
import { Action, Glyph, usePalette } from './primitives';
import { MediaThumb } from './MediaThumb';

const permissions: ('photo' | 'video')[] = ['photo', 'video'];
const pageSize = 48;
type Access = 'checking' | 'available' | 'unavailable';

function fromAsset(asset: AssetMetadata, type: VisualType): VisualSource {
  const previewUri = Platform.OS === 'ios' && !asset.id.startsWith('ph://') ? 'ph://' + asset.id : asset.id;
  return {
    id: asset.id,
    name: asset.filename ?? (type === 'video' ? 'Video' : 'Image'),
    type,
    previewUri,
    resolve: Platform.OS === 'ios' ? () => new Asset(asset.id).getUri() : undefined,
    width: asset.width ?? undefined,
    height: asset.height ?? undefined,
    duration: (asset.duration ?? 0) / 1000,
  };
}

function durationLabel(duration: number) {
  const seconds = Math.floor(duration);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function DevicePicker({ newProject, initialType = 'video', onClose, onConfirm }: {
  newProject?: boolean;
  initialType?: VisualType;
  onClose: () => void;
  onConfirm: (media: Media[], name: string) => void;
}) {
  const c = usePalette(), android = Platform.OS === 'android';
  const glass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const [type, setType] = useState(initialType);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<VisualSource[]>([]);
  const [systemMedia, setSystemMedia] = useState<VisualSource[]>([]);
  const [deviceMedia, setDeviceMedia] = useState<VisualSource[]>([]);
  const [albums, setAlbums] = useState<AlbumMetadata[]>([]);
  const [album, setAlbum] = useState<AlbumMetadata>();
  const [menu, setMenu] = useState(false);
  const [access, setAccess] = useState<Access>('checking');
  const [canAsk, setCanAsk] = useState(true);
  const [limit, setLimit] = useState(pageSize);
  const [loading, setLoading] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);

  function readAccess(response: Awaited<ReturnType<typeof getPermissionsAsync>>) {
    setAccess(response.granted || response.accessPrivileges === 'limited' ? 'available' : 'unavailable');
    setCanAsk(response.canAskAgain);
  }
  useEffect(() => {
    let active = true;
    getPermissionsAsync(false, permissions).then(response => {
      if (active) readAccess(response);
    }).catch(() => { if (active) setAccess('unavailable'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (access !== 'available') return;
    let active = true;
    Album.getAlbumsMetadata().then(result => {
      if (active) setAlbums(result.sort((a, b) => a.title.localeCompare(b.title)));
    }).catch(() => {});
    return () => { active = false; };
  }, [access]);
  useEffect(() => {
    if (access !== 'available') return;
    let active = true;
    setLoading(true);
    setLoadError(false);
    const query = new Query()
      .eq(AssetField.MEDIA_TYPE, type === 'video' ? MediaType.VIDEO : MediaType.IMAGE)
      .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
      .limit(limit + 1);
    if (album) query.album(new Album(album.id));
    query.exeForMetadata().then(result => {
      if (!active) return;
      setDeviceMedia(result.slice(0, limit).map(asset => fromAsset(asset, type)));
      setHasNext(result.length > limit);
    }).catch(() => { if (active) { setLoadError(true); setHasNext(false); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [access, album, type, limit]);

  function changeFilter(nextType: VisualType, nextAlbum?: AlbumMetadata) {
    if (type === nextType && album?.id === nextAlbum?.id) return;
    setDeviceMedia([]);
    setHasNext(false);
    setLimit(pageSize);
    setType(nextType);
    setAlbum(nextAlbum);
  }

  async function allow() {
    setBusy(true);
    try { readAccess(await requestPermissionsAsync(false, permissions)); }
    catch (error) { Alert.alert('Could not open the media library', error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function browse() {
    setMenu(false);
    setBusy(true);
    try {
      const added = await selectVisualSources(type);
      if (!added.length) return;
      setSystemMedia(values => [...new Map([...values, ...added].map(value => [value.id, value])).values()]);
      setPicked(values => [...new Map([...values, ...added].map(value => [value.id, value])).values()]);
      changeFilter(type);
    } catch (error) { Alert.alert('Could not open the media picker', error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function submit() {
    setBusy(true);
    try { onConfirm(await importVisualSources(picked), name.trim()); }
    catch (error) { Alert.alert('Could not import media', error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  const filter = (
    <Pressable accessibilityRole="button" accessibilityLabel={`Media folder, ${album?.title ?? 'All'}`} accessibilityState={{ expanded: menu }}
      onPress={() => setMenu(true)} disabled={busy} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12 }}>
      <Text numberOfLines={1} style={{ flexShrink: 1, color: android ? c.blue : c.text, fontSize: 14, fontWeight: '600' }}>{album?.title ?? 'All'}</Text>
      <MaterialIcons name={android ? 'arrow-drop-down' : 'expand-more'} size={21} color={android ? c.blue : c.text} />
    </Pressable>
  );
  const total = picked.length;
  const displayed = [...new Map([
    ...deviceMedia.filter(media => media.type === type),
    ...(!album ? systemMedia.filter(media => media.type === type) : []),
  ].map(media => [media.id, media])).values()];

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <View style={{ minHeight: android ? 62 : 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: android ? 8 : 20 }}>
      <View style={{ width: android ? 48 : '26%', alignItems: 'flex-start' }}>
        {glass ? <GlassView isInteractive style={{ borderRadius: 24 }}><Glyph icon="close" label="Cancel" onPress={onClose} disabled={busy} /></GlassView>
          : <Glyph icon={android ? 'arrow-back' : 'close'} label="Cancel" onPress={onClose} disabled={busy} />}
      </View>
      <Text accessibilityRole="header" numberOfLines={1} style={{ color: c.text, flex: 1, marginStart: android ? 12 : 0, textAlign: android ? 'left' : 'center', fontSize: android ? 22 : 18, fontWeight: android ? '400' : '600' }}>
        {newProject ? android ? 'New project' : 'New Project' : 'Add More'}
      </Text>
      <View style={{ width: android ? '30%' : '26%', alignItems: 'flex-end' }}>
        {glass ? <GlassView isInteractive style={{ borderRadius: 24, maxWidth: '100%' }}>{filter}</GlassView> : filter}
      </View>
    </View>
    <View accessibilityRole="tablist" style={{
      flexDirection: 'row', minHeight: android ? 48 : 44, marginTop: android ? 4 : 12, marginBottom: android ? 10 : 18,
      marginHorizontal: android ? 0 : 20, padding: android ? 0 : 3, borderBottomWidth: android ? 1 : 0, borderColor: c.line,
      borderRadius: android ? 0 : 24, backgroundColor: android ? c.bg : c.surface,
    }}>
      {(['video', 'image'] as const).map(tab => {
        const active = type === tab;
        return <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: active }} disabled={busy}
          onPress={() => changeFilter(tab, album)} style={{ flex: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 22, backgroundColor: !android && active ? c.bg : undefined }}>
          <Text style={{ color: android ? active ? c.blue : c.muted : c.text, fontSize: 14, fontWeight: active ? '600' : '500' }}>{tab === 'video' ? 'Videos' : 'Images'}</Text>
          {android && active && <View style={{ width: '56%', height: 3, position: 'absolute', bottom: 0, backgroundColor: c.blue, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />}
        </Pressable>;
      })}
    </View>
    <FlatList data={displayed} keyExtractor={media => media.id} numColumns={3} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      columnWrapperStyle={{ gap: android ? 5 : 3 }}
      contentContainerStyle={{ paddingHorizontal: android ? 5 : 0, paddingBottom: 10, gap: android ? 5 : 3, flexGrow: 1 }}
      onEndReachedThreshold={0.4}
      onEndReached={() => { if (!loading && hasNext) setLimit(value => value + pageSize); }}
      ListEmptyComponent={<View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, gap: 12 }}>
        {access === 'checking' || loading ? <ActivityIndicator color={c.blue} /> : <>
          <Text style={{ color: c.muted, textAlign: 'center', fontSize: 14 }}>
            {loadError ? 'Could not load this folder.' : access === 'available' ? 'No items in this folder.' : 'Allow access to browse photos and videos on this device.'}
          </Text>
          {access === 'unavailable' && canAsk && <Action label="Allow media access" onPress={allow} disabled={busy} />}
          {(access === 'unavailable' || loadError) && <Action label={type === 'video' ? 'Choose videos' : 'Choose images'} onPress={browse} disabled={busy} />}
        </>}
      </View>}
      renderItem={({ item }) => {
        const index = picked.findIndex(value => value.id === item.id);
        const checked = index !== -1;
        const inset = checked ? 5 : 0;
        return <Pressable accessibilityRole="checkbox" accessibilityLabel={item.name} accessibilityState={{ checked }}
          disabled={busy} onPress={() => setPicked(previous => checked ? previous.filter(value => value.id !== item.id) : [...previous, item])}
          style={{ flex: 1, maxWidth: '33%', aspectRatio: 1.09, borderRadius: checked ? android ? 6 : 11 : android ? 5 : 0,
            overflow: 'hidden', backgroundColor: c.surface }}>
          <MediaThumb media={{ ...item, uri: item.previewUri }} style={{ position: 'absolute', inset, borderRadius: checked ? 10 : 0 }} />
          {checked && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: android ? 6 : 11, borderWidth: 2, borderColor: '#1BAAFF' }]} />}
          <View pointerEvents="none" style={{ position: 'absolute', top: 8, end: 8, width: 24, height: 24, borderRadius: checked && android ? 5 : 12,
            borderWidth: checked && android ? 0 : 1, borderColor: '#FFFFFF', backgroundColor: checked ? android ? c.blue : '#1BAAFF' : '#0003', alignItems: 'center', justifyContent: 'center' }}>
            {checked && <Text style={{ color: android ? c.onPrimary : '#032439', fontSize: 13, fontWeight: '700' }}>{index + 1}</Text>}
          </View>
          {item.type === 'video' && <Text style={{ position: 'absolute', end: 8, bottom: 6, color: '#FFFFFF', fontSize: 12, fontWeight: '600',
            fontVariant: ['tabular-nums'], textShadowColor: '#000', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }}>{durationLabel(item.duration)}</Text>}
        </Pressable>;
      }} />
    <View style={{ paddingTop: 14, paddingHorizontal: android ? 16 : 20, paddingBottom: 4, borderTopWidth: 1, borderColor: c.line }}>
      {newProject && <TextInput value={name} onChangeText={setName} accessibilityLabel="Project name" maxLength={48} editable={!busy}
        placeholder="Untitled Project" placeholderTextColor={c.muted} style={{ borderWidth: android ? 1 : 0, borderColor: c.muted, borderRadius: android ? 6 : 13,
          minHeight: 48, paddingHorizontal: 12, color: c.text, backgroundColor: android ? c.bg : c.surface, fontSize: 16 }} />}
      <Text accessibilityLiveRegion="polite" style={{ color: c.muted, marginTop: 11, marginBottom: 16, marginHorizontal: 2, fontSize: 13 }}>
        {busy ? 'Preparing media…' : total ? `${total} selected · Added to your media library` : 'Choose media to add to your library.'}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {newProject && (android
          ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => onConfirm([], name.trim())}
            style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.blue, fontWeight: '600', fontSize: 14 }}>Start empty</Text></Pressable>
          : <View style={{ flex: 1 }}><Action label="Start empty" onPress={() => onConfirm([], name.trim())} disabled={busy} /></View>)}
        <View style={{ flex: 1.5 }}>
          {android ? <Pressable accessibilityRole="button" disabled={!total || busy} onPress={submit}
            style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 25, backgroundColor: c.blue, opacity: !total || busy ? .4 : 1 }}>
            <Text style={{ color: c.onPrimary, fontSize: 15, fontWeight: '600' }}>{newProject ? 'Create Project' : 'Add to Library'}{total ? ` (${total})` : ''}</Text>
          </Pressable> : <Action label={`${newProject ? 'Create Project' : 'Add to Library'}${total ? ` (${total})` : ''}`} disabled={!total || busy} primary onPress={submit} />}
        </View>
      </View>
    </View>
    <Modal visible={menu} animationType="fade" transparent onRequestClose={() => setMenu(false)}>
      <View style={{ flex: 1, backgroundColor: '#0005', justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Dismiss folders" onPress={() => setMenu(false)} style={{ flex: 1 }} />
        <View accessibilityViewIsModal style={{ maxHeight: '65%', paddingHorizontal: 16, paddingBottom: 26, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.panel }}>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 19, fontWeight: '600', paddingVertical: 16 }}>Folders</Text>
          <FlatList data={[{ id: '', title: 'All', type: null }, ...albums]} keyExtractor={value => value.id} renderItem={({ item }) => {
            const active = (album?.id ?? '') === item.id;
            return <Pressable accessibilityRole="radio" accessibilityState={{ checked: active }}
              onPress={() => { changeFilter(type, item.id ? item : undefined); setMenu(false); }}
              style={{ minHeight: 48, paddingHorizontal: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <MaterialIcons name={item.id ? 'folder-open' : 'photo-library'} color={active ? c.blue : c.muted} size={20} />
              <Text style={{ flex: 1, color: c.text, fontSize: 16 }}>{item.title}</Text>
              {active && <MaterialIcons name="check" color={c.blue} size={20} />}
            </Pressable>;
          }} />
          <Action label="Choose from device" onPress={browse} />
        </View>
      </View>
    </Modal>
  </View>;
}
