import { StyleSheet, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import { requireNativeView } from 'expo';
import type { TextArtwork } from '@/core/textArtwork';

type Size = { width: number; height: number };
const NativeTextArtwork = requireNativeView<ViewProps & {
  artwork: TextArtwork; canvasScale: number;
  onGlyphBounds?: (event: NativeSyntheticEvent<Size>) => void;
}>('MotionPulpExport', 'TextArtworkView');

export function TextArtworkView({ artwork, canvasScale, onBounds }: { artwork: TextArtwork; canvasScale: number; onBounds?: (size: Size) => void }) {
  return <NativeTextArtwork style={StyleSheet.absoluteFill} artwork={artwork} canvasScale={canvasScale}
    onGlyphBounds={event => onBounds?.(event.nativeEvent)} />;
}
