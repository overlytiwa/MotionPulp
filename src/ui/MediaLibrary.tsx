import { useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Media } from '@/core/model';
import { Glyph, usePalette } from './primitives';
import { MediaThumb } from './MediaThumb';
import { DevicePicker } from './DevicePicker';
import type { VisualType } from '@/core/import';

export type LibraryMode = 'insert' | 'overlay' | 'audio' | 'background' | 'replace';
const copy = { insert: 'Insert', overlay: 'Insert overlay', audio: 'Insert', background: 'Use image', replace: 'Replace' };
function mediaDuration(seconds: number) {
  const rounded = Math.floor(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}
export function MediaLibrary({ visible, entries, mode, onClose, onAddAudio, onAddMedia, onInsert, onRemove }: {
  visible: boolean; entries: Media[]; mode: LibraryMode; onClose: () => void; onAddAudio: () => void; onAddMedia: (items: Media[]) => void;
  onInsert: (media: Media) => void; onRemove: (media: Media) => void;
}) {
  const c = usePalette();
  const android = Platform.OS === 'android';
  const [type, setType] = useState<Media['type']>('video');
  const [managing, setManaging] = useState(false);
  const [picker, setPicker] = useState<VisualType>();
  const inserted = useRef(false);
  useEffect(() => {
    if (visible) {
      inserted.current = false;
      setManaging(false);
      setType(mode === 'audio' ? 'audio' : mode === 'background' ? 'image' : entries.some(media => media.type === 'video') ? 'video' : entries.some(media => media.type === 'image') ? 'image' : 'video');
    } else setPicker(undefined);
  }, [visible, mode]);
  const tabs: Media['type'][] = mode === 'audio' ? ['audio'] : mode === 'background' ? ['image'] : ['video', 'image'];
  const closePicker = () => setPicker(undefined);
  const selectMedia = (media: Media) => {
    if (!visible || managing || inserted.current) return;
    inserted.current = true;
    onInsert(media);
  };
  return <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={picker ? closePicker : onClose}>
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      {picker ? <DevicePicker initialType={picker} onClose={closePicker} onConfirm={items => { onAddMedia(items); closePicker(); }} /> : <>
      <View style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6 }}>
        <Glyph icon={android ? 'arrow-back' : 'chevron-back'} label="Back to editor" onPress={onClose} />
        <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: android ? 22 : 18, fontWeight: android ? '400' : '600' }}>{managing ? 'Manage media' : 'Media Library'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Add more media" onPress={() => type === 'audio' ? onAddAudio() : setPicker(type)} style={{ flexDirection: 'row', paddingHorizontal: 12, gap: 6, minHeight: 48, alignItems: 'center' }}>
          <MaterialIcons name="add" size={20} color={c.blue} /><Text style={{ color: c.blue, fontSize: 14, fontWeight: '600' }}>Add more</Text>
        </Pressable>
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: c.line }}>
        {tabs.map(tab => <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: type === tab }} onPress={() => setType(tab)} style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: type === tab ? c.blue : c.muted, fontSize: 14, fontWeight: '600' }}>{tab === 'video' ? 'Videos' : tab === 'image' ? 'Images' : 'Audio'}</Text>
          {type === tab && <View style={{ position: 'absolute', bottom: 0, width: '56%', backgroundColor: c.blue, height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />}
        </Pressable>)}
      </View>
      <FlatList data={entries.filter(media => media.type === type)} numColumns={3} keyExtractor={media => media.id}
        columnWrapperStyle={{ gap: 7 }} contentContainerStyle={{ padding: 16, gap: 16, flexGrow: 1 }}
        ListEmptyComponent={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <MaterialIcons name={type === 'video' ? 'video-library' : type === 'image' ? 'photo-library' : 'library-music'} size={34} color={c.muted} />
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '500' }}>No {type === 'audio' ? 'audio' : type + 's'} in this project</Text>
          <Text style={{ color: c.muted, fontSize: 14 }}>Add media to select it for your edit.</Text>
        </View>}
        renderItem={({ item }) => <View style={{ flex: 1, maxWidth: '33%' }}>
          <Pressable disabled={managing} accessible={!managing} accessibilityRole="button" accessibilityLabel={`${copy[mode]} ${item.name}${item.type === 'video' ? `, ${mediaDuration(item.duration)}` : ''}`} onPress={() => selectMedia(item)}>
          <View style={{ backgroundColor: c.track, aspectRatio: 1.12, overflow: 'hidden', borderRadius: 8, justifyContent: 'center', alignItems: 'center' }}>
            <MaterialIcons name={item.type === 'audio' ? 'audiotrack' : 'movie'} size={23} color={c.muted} />
            <MediaThumb media={item} style={{ position: 'absolute', inset: 0 }} />
            {item.type === 'video' && <Text style={{ position: 'absolute', right: 7, bottom: 6, color: '#FFF', fontSize: 12, fontWeight: '600', textShadowColor: '#000', textShadowRadius: 4 }}>{mediaDuration(item.duration)}</Text>}
          </View>
          <Text numberOfLines={1} style={{ color: c.text, fontSize: 14, fontWeight: '600', marginTop: 5 }}>{item.name}</Text>
          </Pressable>
          {managing && <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} onPress={() => onRemove(item)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <MaterialIcons name="delete-outline" color={c.blue} size={16} /><Text style={{ color: c.blue, fontSize: 13, fontWeight: '600' }}>Remove</Text>
          </Pressable>}
        </View>} />
      {mode === 'insert' && <Pressable accessibilityRole="button" onPress={() => setManaging(!managing)} style={{ minHeight: 52, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: c.blue, fontSize: 15, fontWeight: '600' }}>{managing ? 'Done' : 'Manage media'}</Text>
      </Pressable>}
      </>}
    </SafeAreaView>
  </Modal>;
}
