import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Item, Media } from '@/core/model';
import { useTheme } from '@/state/theme';
import { useMediaFrames } from './MediaThumb';
import { TimelineWaveform } from './TimelineWaveform';

type Props = {
  clip: Item; media?: Media; title: string; scale: number; height: number; origin: number;
  visibleLeft: number; visibleRight: number; selected: boolean;
  onSelect: () => void; onMove: (seconds: number) => void;
  onTrim: (edge: 'start' | 'end', seconds: number) => void;
};

export function TimelineClip({ clip, media, title, scale, height, origin, visibleLeft, visibleRight, selected, onSelect, onMove, onTrim }: Props) {
  const { dark } = useTheme();
  const [drag, setDrag] = useState(0);
  const [edge, setEdge] = useState({ start: 0, end: 0 });
  const width = Math.max(24, clip.duration * scale);
  const left = origin + clip.start * scale;
  const isVisual = clip.kind !== 'audio' && clip.kind !== 'text';
  const step = Math.max(1, Math.ceil(width / 36));
  const cell = width / step;
  const first = Math.max(0, Math.floor((visibleLeft - left) / cell) - 1);
  const last = Math.min(step, Math.ceil((visibleRight - left) / cell) + 1);
  const indices = isVisual ? Array.from({ length: Math.min(28, Math.max(0, last - first)) }, (_, i) => i + first) : [];
  const sampleTime = (index: number) => Math.max(0, Math.min((media?.duration ?? 1) - .04, clip.sourceStart + (index + .5) / step * clip.duration * (clip.speed ?? 1)));
  const frames = useMediaFrames(media, indices.map(i => Math.round(sampleTime(i) * 100) / 100), 100);
  const body = Gesture.Pan().activateAfterLongPress(170).runOnJS(true)
    .onStart(onSelect).onUpdate(e => setDrag(e.translationX))
    .onEnd(e => onMove(e.translationX / scale)).onFinalize(() => setDrag(0));
  const trimGesture = (side: 'start' | 'end') => Gesture.Pan().runOnJS(true)
    .onUpdate(e => setEdge(value => ({ ...value, [side]: e.translationX })))
    .onEnd(e => onTrim(side, e.translationX / scale)).onFinalize(() => setEdge({ start: 0, end: 0 }));
  const surface = clip.kind === 'text' ? (dark ? '#462D64' : '#E5D7FB') : clip.kind === 'audio' ? (dark ? '#274173' : '#CDDCFA') : (dark ? '#303741' : '#CFD6E0');
  const label = clip.kind === 'text' ? (dark ? '#E8D3FF' : '#502D78') : dark ? '#DCE7FF' : '#183E74';
  return <View style={{ position: 'absolute', left, top: 2, width, height: height - 4, transform: [{ translateX: drag }], zIndex: drag ? 10 : selected ? 2 : 0 }}>
    <GestureDetector gesture={body}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${clip.kind}: ${title}, at ${clip.start.toFixed(2)} seconds, ${clip.duration.toFixed(2)} seconds long`} accessibilityState={{ selected }}
        accessibilityActions={[{ name: 'trim-start', label: 'Trim start by one frame' }, { name: 'trim-end', label: 'Trim end by one frame' }]}
        onAccessibilityAction={event => onTrim(event.nativeEvent.actionName === 'trim-start' ? 'start' : 'end', event.nativeEvent.actionName === 'trim-start' ? 1 / 30 : -1 / 30)}
        onPress={onSelect} style={{ flex: 1, borderRadius: 6, overflow: 'hidden', backgroundColor: surface, justifyContent: 'center' }}>
        {indices.map((index, i) => {
          const source = media?.type === 'image' ? media.uri : frames[i];
          return source && <Image key={index} accessible={false} source={source} contentFit="cover" style={{ position: 'absolute', left: index * cell, width: cell + .5, height: '100%' }} />;
        })}
        {clip.kind === 'audio' && media && <TimelineWaveform clip={clip} media={media} scale={scale} startWithin={(visibleLeft - left) / scale} endWithin={(visibleRight - left) / scale} />}
        {!isVisual && <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: selected ? 16 : 10, alignSelf: clip.kind === 'audio' ? 'flex-start' : 'stretch', marginBottom: clip.kind === 'audio' ? 24 : 0 }}>
          <MaterialIcons name={clip.kind === 'text' ? 'title' : 'audiotrack'} size={14} color={label} />
          <Text numberOfLines={1} style={{ color: label, fontSize: 12, fontWeight: '600', flex: 1 }}>{title}</Text>
        </View>}
        {selected && isVisual && <Text style={{ position: 'absolute', start: 16, top: 5, color: '#fff', backgroundColor: '#172630BF', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, fontSize: 11, fontWeight: '600' }}>{clip.duration.toFixed(1)}s</Text>}
        {clip.keyframes?.filter(frame => frame.time >= clip.start && frame.time <= clip.start + clip.duration).map(frame =>
          <View key={frame.property + frame.time} pointerEvents="none" style={{ position: 'absolute', left: (frame.time - clip.start) * scale - 4, bottom: 8, width: 8, height: 8, backgroundColor: 'white', borderWidth: 1, borderColor: '#005F91', transform: [{ rotate: '45deg' }] }} />)}
      </Pressable>
    </GestureDetector>
    {selected && <>
      <View pointerEvents="none" style={{ position: 'absolute', inset: -1, borderWidth: 3, borderRadius: 7, borderColor: '#1BAAFF' }} />
      {(['start', 'end'] as const).map(side => <GestureDetector key={side} gesture={trimGesture(side)}>
        <View accessibilityLabel={side === 'start' ? 'Trim start handle' : 'Trim end handle'} hitSlop={{ left: 8, right: 8 }} style={{ position: 'absolute', top: 0, bottom: 0, [side === 'start' ? 'left' : 'right']: 0, width: 12, backgroundColor: '#1BAAFF', borderTopLeftRadius: side === 'start' ? 6 : 0, borderBottomLeftRadius: side === 'start' ? 6 : 0, borderTopRightRadius: side === 'end' ? 6 : 0, borderBottomRightRadius: side === 'end' ? 6 : 0, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: edge[side] }] }}>
          <View style={{ width: 3, height: 21, borderRadius: 2, backgroundColor: '#003553' }} />
        </View>
      </GestureDetector>)}
    </>}
  </View>;
}
