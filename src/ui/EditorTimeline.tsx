import { ElementRef, useEffect, useRef, useState } from 'react';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Item, Project, Track, end } from '@/core/model';
import { TimelineClip } from './TimelineClip';
import { usePalette } from './primitives';
import { TimelineWaveform } from './TimelineWaveform';
import { useTheme } from '@/state/theme';
import { editorHaptic } from './editorHaptics';

export function formatTime(time: number) {
  const hundredths = Math.max(0, Math.round(time * 100));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(hundredths / 6000))}:${pad(Math.floor(hundredths / 100) % 60)}.${pad(hundredths % 100)}`;
}

type Props = {
  project: Project; selected?: string; linkedAudioSelected: boolean; time: number; playing: boolean; scale: number; setScale: (scale: number) => void;
  onSeek: (time: number) => void; onScrub: () => void; onSelect: (id: string, linkedAudio?: boolean) => void; onDeselect: () => void;
  onMove: (id: string, delta: number) => void;
  onTrim: (id: string, edge: 'start' | 'end', delta: number) => void; onTracks: (track?: Track) => void;
};
const trackIcons = { text: 'title', overlay: 'layers', audio: 'audiotrack', video: 'movie', image: 'image' } as const;
export function EditorTimeline({ project, selected, linkedAudioSelected, time, playing, scale, setScale, onSeek, onScrub, onSelect, onDeselect, onMove, onTrim, onTracks }: Props) {
  const c = usePalette(), android = Platform.OS === 'android';
  const { dark } = useTheme();
  const { width } = useWindowDimensions();
  const gutter = android ? 48 : 44, ruler = 48;
  const anchor = Math.max(24, width / 2 - gutter);
  const total = end(project);
  const railWidth = Math.max(width - gutter, width - gutter + total * scale);
  const [offset, setOffset] = useState(0), [vertical, setVertical] = useState(0);
  const horizontal = useRef<ElementRef<typeof ScrollView>>(null);
  const scrolling = useRef(false);
  const dragging = useRef(false);
  const lastTickAt = useRef(0);
  const latestOffset = useRef(0);
  const pinchStart = useRef(scale);
  const previousScale = useRef(scale);
  const pinch = Gesture.Pinch().runOnJS(true).onBegin(() => { pinchStart.current = scale; })
    .onUpdate(event => setScale(Math.min(145, Math.max(12, pinchStart.current * event.scale))));
  useEffect(() => {
    if (playing || previousScale.current !== scale || !scrolling.current && Math.abs(latestOffset.current - time * scale) > 1) {
      horizontal.current?.scrollTo({ x: time * scale, animated: false });
    }
    previousScale.current = scale;
  }, [time, scale, playing]);
  // Move the hardware scroll position when an edit shortens the whole timeline.
  useEffect(() => {
    if (time > total) { horizontal.current?.scrollTo({ x: total * scale, animated: false }); onSeek(total); }
  }, [total, time, scale, onSeek]);
  const tracks = project.tracks.length ? project.tracks : [{ id: 'empty-video', kind: 'video' as const, items: [], hidden: false }];
  let top = 0;
  const rows = tracks.flatMap((track, index) => {
    const height = (android ? 48 : 44) + (track.kind === 'video' ? 16 : track.kind === 'audio' ? 4 : 0);
    const ordinal = tracks.slice(index).filter(t => t.kind === track.kind).length;
    const row = { track, top, height, ordinal, linked: false };
    top += height;
    if (track.kind !== 'video' || !track.items.length) return [row];
    const linked = { track, top, height: 44, ordinal, linked: true };
    top += linked.height;
    return [row, linked];
  });
  const items = new Map(project.items.map(i => [i.id, i]));
  const major = scale >= 78 ? 1 : scale >= 26 ? 2 : 5, minor = major / 8;
  const first = Math.max(0, Math.floor((offset - anchor) / (minor * scale)));
  const last = Math.ceil((offset + width - anchor) / (minor * scale));
  const marks = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
  function clip(item: Item, height: number) {
    const source = project.media.find(media => media.id === item.mediaId);
    const left = anchor + item.start * scale;
    if (left + item.duration * scale < offset - 90 || left > offset + width + 90) return null;
    return <TimelineClip key={item.id} clip={item} title={item.text || source?.name || item.kind} media={source} scale={scale} origin={anchor} height={height}
      visibleLeft={offset} visibleRight={offset + width - gutter} selected={item.id === selected && !linkedAudioSelected}
      onSelect={() => onSelect(item.id)} onMove={delta => onMove(item.id, delta)} onTrim={(edge, delta) => onTrim(item.id, edge, delta)} />;
  }
  return <View style={{ flex: 1, borderTopWidth: 1, borderColor: c.line, overflow: 'hidden', backgroundColor: c.bg }}>
    <GestureDetector gesture={pinch}>
      <ScrollView ref={horizontal} horizontal showsHorizontalScrollIndicator={false} bounces={false} scrollEventThrottle={16}
        onScrollBeginDrag={() => { scrolling.current = true; dragging.current = true; onScrub(); }}
        onScrollEndDrag={event => {
          dragging.current = false;
          if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < .01) scrolling.current = false;
        }}
        onMomentumScrollBegin={() => { scrolling.current = true; }}
        onMomentumScrollEnd={() => { scrolling.current = false; }}
        onScroll={event => {
          const x = event.nativeEvent.contentOffset.x;
          const previousTime = Math.min(total, Math.max(0, latestOffset.current / scale));
          latestOffset.current = x;
          setOffset(x);
          if (!scrolling.current) return;
          const position = Math.min(total, Math.max(0, x / scale));
          if (dragging.current && position !== previousTime && performance.now() - lastTickAt.current >= 100) {
            const start = Math.min(position, previousTime), stop = Math.max(position, previousTime);
            if (Math.floor(start / major) !== Math.floor(stop / major) || project.beatMarkers?.some(beat => beat > start && beat <= stop)) {
              lastTickAt.current = performance.now();
              editorHaptic();
            }
          }
          onSeek(position);
        }} style={{ marginStart: gutter }}>
        <View style={{ width: railWidth, height: '100%' }}>
          <View style={{ height: ruler }}>
            {marks.map(mark => {
              const long = mark % 8 === 0;
              const seconds = mark * minor, x = anchor + seconds * scale;
              return <View key={mark} pointerEvents="none" style={{ position: 'absolute', left: x, bottom: 7, width: 1, height: long ? 8 : 4, backgroundColor: c.muted, opacity: long ? .9 : .55 }}>
                {long && <Text style={{ position: 'absolute', width: 48, left: -24, bottom: 25, textAlign: 'center', color: c.muted, fontSize: 11, fontWeight: '500' }}>{Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, '0')}</Text>}
              </View>;
            })}
            {project.beatMarkers?.filter(beat => beat >= Math.max(0, (offset - anchor - 10) / scale) && beat <= (offset + width - anchor + 10) / scale).map(beat =>
              <View key={beat} accessibilityLabel={`Beat at ${formatTime(beat)}`} pointerEvents="none"
                style={{ position: 'absolute', left: anchor + beat * scale - 3, bottom: 4, width: 6, height: 8, borderRadius: 2, backgroundColor: c.blue }} />)}
          </View>
          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} scrollEventThrottle={16} onScroll={event => setVertical(event.nativeEvent.contentOffset.y)} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
            {rows.map(({ track, height, linked }) => <View key={track.id + linked} style={{ height, opacity: track.hidden ? .42 : 1 }}>
              <Pressable accessible={false} onPress={onDeselect} style={{ position: 'absolute', inset: 0 }}>
                <View pointerEvents="none" style={{ position: 'absolute', inset: 2, borderRadius: 6, backgroundColor: c.track }} />
              </Pressable>
              {track.items.map(id => items.get(id)).map(item => {
                if (!item) return null;
                if (!linked) return clip(item, height);
                const media = project.media.find(m => m.id === item.mediaId);
                const left = anchor + item.start * scale, clipWidth = item.duration * scale;
                if (media?.type !== 'video' || left + clipWidth < offset || left > offset + width) return null;
                const focused = linkedAudioSelected && selected === item.id;
                return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Linked audio, ${media.name}`} accessibilityState={{ selected: focused }}
                  onPress={() => onSelect(item.id, true)} style={{ position: 'absolute', top: 2, bottom: 2, left, width: clipWidth, borderRadius: 6, overflow: 'hidden', backgroundColor: dark ? '#163C3C' : '#B9EEE9' }}>
                  <TimelineWaveform clip={item} media={media} scale={scale} startWithin={(offset - left) / scale} endWithin={(offset + width - left) / scale} linked />
                  <MaterialCommunityIcons name="link-variant" size={12} color={dark ? '#77DCD2' : '#257F80'} style={{ position: 'absolute', top: 2, start: 4 }} />
                  {focused && <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderWidth: 2, borderColor: '#1BAAFF', borderRadius: 6 }} />}
                </Pressable>;
              })}
            </View>)}
            <Pressable accessible={false} onPress={onDeselect} style={{ flex: 1 }} />
          </ScrollView>
        </View>
      </ScrollView>
    </GestureDetector>
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, width: gutter, backgroundColor: c.bg }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Tracks" onPress={() => onTracks()} style={{ height: ruler, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="tune" size={20} color={c.muted} /></Pressable>
      <View pointerEvents="box-none" style={{ flex: 1, overflow: 'hidden' }}>
        {rows.map(({ track, top, height, ordinal, linked }) => <Pressable key={track.id + linked} accessibilityRole="button" accessibilityLabel={linked ? 'Linked clip audio' : `${track.kind} track ${ordinal}`} onPress={() => onTracks(track)} style={{ position: 'absolute', top: top - vertical, height, width: gutter, alignItems: 'center', justifyContent: 'center', opacity: track.hidden ? .48 : 1 }}>
          <MaterialIcons name={linked ? 'volume-up' : trackIcons[track.kind]} size={18} color={c.muted} />
          {track.kind !== 'video' && <Text style={{ position: 'absolute', right: 5, top: 5, color: c.muted, fontSize: 9 }}>{ordinal}</Text>}
        </Pressable>)}
      </View>
    </View>
    <View pointerEvents="none" style={{ position: 'absolute', left: gutter + anchor - 1, top: 7, bottom: 0, width: 2, backgroundColor: c.blue }} />
    <View pointerEvents="none" style={{ position: 'absolute', left: gutter + anchor - 7, top: -2 }}><MaterialCommunityIcons name="map-marker" color={c.blue} size={16} /></View>
  </View>;
}
