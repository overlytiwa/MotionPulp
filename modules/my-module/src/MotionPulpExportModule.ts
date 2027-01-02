import { NativeModule, requireNativeModule } from 'expo';
import type { ExportComposition } from '../../../src/core/exportPlan';

declare class MotionPulpExportModule extends NativeModule<{}> {
  setNavigationBarAppearanceAsync(dark: boolean): Promise<void>;
  exportVideoAsync(clips: { uri: string; sourceStartMs: number; sourceDurationMs: number; durationMs: number; speed: number; volume: number }[]): Promise<string>;
  exportCompositionAsync(plan: ExportComposition): Promise<string>;
  sampleVideoFramesAsync(uri: string, timesSeconds: number[]): Promise<string[]>;
  videoDisplaySizeAsync(uri: string): Promise<{ width: number; height: number }>;
  extractAudioAsync(source: string, destination: string): Promise<void>;
  cleanAudioAsync(source: string, destination: string): Promise<void>;
  writeFreezeClipAsync(source: string, time: number, destination: string): Promise<void>;
  reverseVideoAsync(source: string, start: number, seconds: number, destination: string): Promise<void>;
  mediaDurationAsync(uri: string): Promise<number>;
  audioPeaksAsync(uri: string, start: number, duration: number, buckets: number): Promise<number[]>;
  sampleImageAsync(uri: string): Promise<string>;
}

export default requireNativeModule<MotionPulpExportModule>('MotionPulpExport');
