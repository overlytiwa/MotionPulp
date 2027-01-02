import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import type { Project, Track } from '@/core/model';
import { useTheme } from '@/state/theme';
import { NativePanel } from './NativePanel';
import { GlassControl, Glyph, usePalette } from './primitives';

const icons = { text: 'title', overlay: 'layers', image: 'image', video: 'movie', audio: 'audiotrack' } as const;

export function TracksPanel({ project, visible, onClose, onToggle, onOrder }: {
  project: Project; visible: boolean; onClose: () => void;
  onToggle: (id: string) => void; onOrder: (id: string, direction: -1 | 1) => void;
}) {
  const ios = Platform.OS === 'ios', c = usePalette(), { dark } = useTheme();
  const { height } = useWindowDimensions();
  const above = project.tracks.filter(track => track.kind !== 'video' && track.kind !== 'audio');
  const audio = project.tracks.filter(track => track.kind === 'audio');
  const groupBackground = ios ? (dark ? '#303034' : c.bg) : dark ? '#101317' : c.bg;
  const group = (label: string, tracks: Track[]) => tracks.length > 0 && <View style={{ gap: 7 }}>
    <Text style={{ color: ios ? c.muted : c.blue, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    <View style={{ borderRadius: ios ? 18 : 12, backgroundColor: groupBackground, overflow: 'hidden' }}>
      {tracks.map((track, index) => {
        const first = project.items.find(item => item.id === track.items[0]);
        const summary = first?.text ?? project.media.find(media => media.id === first?.mediaId)?.name;
        const title = `${track.kind[0].toUpperCase() + track.kind.slice(1)} ${tracks.slice(index).filter(candidate => candidate.kind === track.kind).length}`;
        return <View key={track.id} style={{ minHeight: 54, borderTopWidth: index ? .5 : 0, borderColor: c.line, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${track.hidden ? 'Show' : 'Hide'} ${title}`} onPress={() => onToggle(track.id)} style={{ width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialIcons name={track.hidden ? 'visibility-off' : icons[track.kind]} size={20} color={track.hidden ? c.muted : c.blue} />
          </Pressable>
          <View style={{ flex: 1, paddingVertical: 5 }}><Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
            {!!summary && <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>{summary}{track.items.length > 1 ? ` +${track.items.length - 1}` : ''}</Text>}
          </View>
          {([-1, 1] as const).map(direction => {
            const neighbor = tracks[index + direction];
            const adjacent = neighbor && project.tracks[project.tracks.indexOf(track) + direction]?.id === neighbor.id;
            return <Pressable key={direction} accessibilityRole="button" accessibilityLabel={`Move ${title} ${direction < 0 ? 'up' : 'down'}`} accessibilityState={{ disabled: !adjacent }}
              disabled={!adjacent} onPress={() => onOrder(track.id, direction)} style={{ width: 45, minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: adjacent ? 1 : .26 }}>
              <Ionicons name={direction < 0 ? 'arrow-up-outline' : 'chevron-down'} color={c.blue} size={16} />
            </Pressable>;
          })}
        </View>;
      })}
    </View>
  </View>;
  return <NativePanel visible={visible} onDismiss={onClose} fraction={.68}>
    <View style={{ backgroundColor: c.panel, paddingHorizontal: 17, paddingBottom: 12 }}>
      <View style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center' }}>
        {ios && <GlassControl style={{ borderRadius: 24 }}><Glyph icon="close" label="Close tracks" onPress={onClose} /></GlassControl>}
        <Text accessibilityRole="header" style={{ color: c.text, flex: 1, fontSize: ios ? 17 : 22, fontWeight: ios ? '600' : '400', textAlign: ios ? 'center' : 'left', marginEnd: ios ? 48 : 0 }}>Tracks</Text>
        {!ios && <Glyph icon="close" label="Close tracks" onPress={onClose} />}
      </View>
      <ScrollView style={{ maxHeight: height * .54 }} contentContainerStyle={{ paddingTop: 14, paddingBottom: 12, gap: 12 }}>
        <Text style={{ color: c.muted, lineHeight: 20 }}>Higher layers appear in front. Tap a track icon to hide a layer or mute audio.</Text>
        {group('Above main video', above)}
        <View style={{ flexDirection: 'row', minHeight: 40, alignItems: 'center', gap: 8 }}>
          <MaterialIcons name="movie" size={17} color={c.muted} /><Text style={{ color: c.muted, flex: 1 }}>Main video &amp; linked audio</Text><Ionicons accessibilityLabel="Locked in the track order" name="lock-closed-outline" size={16} color={c.muted} />
        </View>
        {group('Audio', audio)}
      </ScrollView>
    </View>
  </NativePanel>;
}
