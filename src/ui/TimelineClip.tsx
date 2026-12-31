import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Item } from '@/core/model';

type Props = {
  clip: Item; title: string; scale: number; selected: boolean;
  onSelect: () => void; onMove: (seconds: number) => void;
  onTrim: (edge: 'start' | 'end', seconds: number) => void;
};
export function TimelineClip({ clip, title, scale, selected, onSelect, onMove, onTrim }: Props) {
  const [dragDx, setDragDx] = useState(0), [startDx, setStartDx] = useState(0), [endDx, setEndDx] = useState(0);
  const width = Math.max(24, clip.duration * scale);
  const body = Gesture.Pan().activateAfterLongPress(170).runOnJS(true).onUpdate(e => setDragDx(e.translationX)).onEnd(e => onMove(e.translationX / scale)).onFinalize(() => setDragDx(0));
  const start = Gesture.Pan().runOnJS(true).onUpdate(e => setStartDx(e.translationX)).onEnd(e => onTrim('start', e.translationX / scale)).onFinalize(() => setStartDx(0));
  const end = Gesture.Pan().runOnJS(true).onUpdate(e => setEndDx(e.translationX)).onEnd(e => onTrim('end', e.translationX / scale)).onFinalize(() => setEndDx(0));
  const color = clip.kind === 'text' ? '#806BB4' : clip.kind === 'audio' ? '#4F93C7' : '#5FA8A6';
  return <View style={{ position: 'absolute', left: 42 + clip.start * scale, width, height: 42, transform: [{ translateX: dragDx }], zIndex: dragDx ? 10 : selected ? 2 : 0 }}>
    <GestureDetector gesture={body}><Pressable accessibilityRole="button" accessibilityLabel={`${clip.kind}: ${title}, at ${clip.start.toFixed(1)} seconds, ${clip.duration.toFixed(1)} seconds long. Long press and drag to move.`} onPress={onSelect} style={{ flex: 1, borderRadius: 6, backgroundColor: selected ? '#1BAAFF' : color, justifyContent: 'center', paddingHorizontal: selected ? 15 : 5 }}><Text numberOfLines={1} style={{ color: selected ? '#032439' : '#fff', fontSize: 11 }}>{title}</Text></Pressable></GestureDetector>
    {selected && <><GestureDetector gesture={start}><View accessibilityLabel="Drag to trim start" hitSlop={{ left: 12, right: 8 }} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 14, borderTopLeftRadius: 6, borderBottomLeftRadius: 6, backgroundColor: '#E9F8FF', justifyContent: 'center', alignItems: 'center', transform: [{ translateX: startDx }] }}><View style={{ width: 2, height: 15, backgroundColor: '#17658D' }} /></View></GestureDetector><GestureDetector gesture={end}><View accessibilityLabel="Drag to trim end" hitSlop={{ left: 8, right: 12 }} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 14, borderTopRightRadius: 6, borderBottomRightRadius: 6, backgroundColor: '#E9F8FF', justifyContent: 'center', alignItems: 'center', transform: [{ translateX: endDx }] }}><View style={{ width: 2, height: 15, backgroundColor: '#17658D' }} /></View></GestureDetector></>}
  </View>;
}
