import { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { Mask, Point } from '@/core/model';

export type CanvasPose = { position: Point; scale: number; rotation: number };
export type CanvasElement = { id: string; pose: CanvasPose; width: number; height: number; opacity: number; mask?: Mask; mirrorX?: boolean; mirrorY?: boolean; warp?: number };
const bounded = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));

export function hitCanvas(elements: readonly CanvasElement[], x: number, y: number, width: number, height: number) {
  for (let index = elements.length - 1; index >= 0; index--) {
    const layer = elements[index];
    if (layer.opacity <= .015) continue;
    const { position, scale, rotation } = layer.pose;
    const angle = -rotation * Math.PI / 180;
    const dx = x - width * position.x, dy = y - height * position.y;
    const xInLayer = (dx * Math.cos(angle) - dy * Math.sin(angle)) * (layer.mirrorX ? -1 : 1);
    const yInLayer = (dx * Math.sin(angle) + dy * Math.cos(angle)) * (layer.mirrorY ? -1 : 1);
    if (Math.abs(xInLayer) > layer.width * scale / 2) continue;
    const horizontal = (xInLayer - Math.tan((layer.warp ?? 0) * Math.PI / 180) * yInLayer) / (layer.width * scale / 2);
    const vertical = yInLayer / (layer.height * scale / 2);
    if (Math.abs(horizontal) > 1 || Math.abs(vertical) > 1) continue;
    const mask = layer.mask;
    if (!mask) return layer.id;
    const radius = mask.size ?? 1;
    const maskX = Math.abs(horizontal), maskY = -vertical;
    if (mask.shape === 'circle') {
      const edge = Math.min(layer.width, layer.height);
      if (Math.hypot(maskX * layer.width / edge, maskY * layer.height / edge) <= radius) return layer.id;
    } else if (mask.shape === 'ellipse' && Math.hypot(maskX, maskY) <= radius ||
      mask.shape === 'rectangle' && Math.max(maskX, Math.abs(maskY)) <= radius ||
      mask.shape === 'split' && -horizontal <= radius - 1 ||
      mask.shape === 'diamond' && maskX + Math.abs(maskY) <= radius ||
      mask.shape === 'triangle' && Math.max(-maskY - .72 * radius, maskX * 1.7 + maskY - radius) <= 0 ||
      mask.shape === 'heart' && (Math.hypot(maskX / radius - .33, maskY / radius - .25) <= .46 || maskX / radius + Math.abs(maskY / radius + .30) <= .68 && maskY / radius <= .25)) return layer.id;
  }
}

export function CanvasControls({ width, height, elements, selected, onSelect, onDrag, onFinish }: {
  width: number; height: number; elements: CanvasElement[]; selected?: CanvasElement;
  onSelect: (id?: string) => void; onDrag: (id: string, pose: CanvasPose) => void; onFinish: (id: string, pose?: CanvasPose) => void;
}) {
  const state = useRef({ width, height, elements, selected, onSelect, onDrag, onFinish });
  state.current = { width, height, elements, selected, onSelect, onDrag, onFinish };
  const gesture = useMemo(() => {
    type Kind = 'move' | 'pinch' | 'rotate' | 'resize';
    let active: Kind | undefined;
    let initial: CanvasElement | undefined;
    let next: CanvasPose | undefined;
    const begin = (kind: Kind) => { active = kind; initial = state.current.selected; next = undefined; };
    const draft = (pose: CanvasPose) => { if (initial) { next = pose; state.current.onDrag(initial.id, pose); } };
    const finish = (kind: Kind, success: boolean) => {
      if (active !== kind) return;
      if (initial) state.current.onFinish(initial.id, success ? next : undefined);
      initial = undefined;
      active = undefined;
    };
    const move = Gesture.Pan().maxPointers(1).minDistance(4).runOnJS(true).onStart(() => begin('move'))
      .onUpdate(event => {
        if (!initial) return;
        draft({ ...initial.pose, position: {
          x: bounded(initial.pose.position.x + event.translationX / state.current.width, 0, 1),
          y: bounded(initial.pose.position.y + event.translationY / state.current.height, 0, 1),
        } });
      }).onFinalize((_event, success) => finish('move', success));
    const pinch = Gesture.Pinch().runOnJS(true).onStart(() => begin('pinch')).onUpdate(event => {
      if (initial) draft({ ...initial.pose, scale: bounded(initial.pose.scale * event.scale, .12, 4) });
    }).onFinalize((_event, success) => finish('pinch', success));
    const handle = (rotating: boolean) => Gesture.Pan().minDistance(3).runOnJS(true).onStart(() => begin(rotating ? 'rotate' : 'resize')).onUpdate(event => {
      if (!initial) return;
      const { pose, width, height } = initial;
      const theta = pose.rotation * Math.PI / 180;
      const direction = rotating ? -1 : 1;
      const x = direction * width * pose.scale / 2, y = direction * height * pose.scale / 2;
      const startX = x * Math.cos(theta) - y * Math.sin(theta);
      const startY = x * Math.sin(theta) + y * Math.cos(theta);
      const endX = startX + event.translationX, endY = startY + event.translationY;
      if (rotating) {
        const delta = (Math.atan2(endY, endX) - Math.atan2(startY, startX)) * 180 / Math.PI;
        draft({ ...pose, rotation: ((pose.rotation + delta + 540) % 360) - 180 });
      } else draft({ ...pose, scale: bounded(pose.scale * Math.hypot(endX, endY) / Math.max(1, Math.hypot(startX, startY)), .12, 4) });
    }).onFinalize((_event, success) => finish(rotating ? 'rotate' : 'resize', success));
    const tap = Gesture.Tap().runOnJS(true).onEnd((event, success) => {
      if (!success) return;
      const current = state.current;
      current.onSelect(hitCanvas(current.elements, event.x, event.y, current.width, current.height));
    });
    return { tap, move: Gesture.Exclusive(pinch, move), rotate: handle(true), resize: handle(false) };
  }, []);

  const boxWidth = (selected?.width ?? 0) * (selected?.pose.scale ?? 1);
  const boxHeight = (selected?.height ?? 0) * (selected?.pose.scale ?? 1);
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    <GestureDetector gesture={gesture.tap}><View collapsable={false} style={StyleSheet.absoluteFill} /></GestureDetector>
    {selected && <View pointerEvents="box-none" style={{ position: 'absolute', left: selected.pose.position.x * width - boxWidth / 2,
      top: selected.pose.position.y * height - boxHeight / 2, width: boxWidth, height: boxHeight, transform: [{ rotate: `${selected.pose.rotation}deg` }] }}>
      <GestureDetector gesture={gesture.move}>
        <View collapsable={false} accessibilityLabel="Selected element" style={styles.box} />
      </GestureDetector>
      <GestureDetector gesture={gesture.rotate}>
        <View accessibilityLabel="Rotate selected element" style={[styles.hit, { top: -22, left: -22 }]}><View style={styles.handle}><MaterialIcons name="rotate-right" size={17} color="#1D2329" /></View></View>
      </GestureDetector>
      <GestureDetector gesture={gesture.resize}>
        <View accessibilityLabel="Resize selected element" style={[styles.hit, { bottom: -22, right: -22 }]}><View style={styles.handle}><MaterialIcons name="open-in-full" size={15} color="#1D2329" /></View></View>
      </GestureDetector>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  box: { ...StyleSheet.absoluteFill, borderColor: '#FFFFFF', borderWidth: 1 },
  hit: { position: 'absolute', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', elevation: 2 },
});
