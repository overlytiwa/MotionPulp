import { NativeModule, requireNativeModule } from 'expo';
import type { ExportComposition } from '../../../src/core/exportPlan';

declare class MotionPulpExportModule extends NativeModule<{}> {
  exportVideoAsync(clips: { uri: string; sourceStartMs: number; sourceDurationMs: number; durationMs: number; speed: number; volume: number }[]): Promise<string>;
  exportCompositionAsync(plan: ExportComposition): Promise<string>;
  sampleVideoFramesAsync(uri: string, timesSeconds: number[]): Promise<string[]>;
  sampleImageAsync(uri: string): Promise<string>;
}

export default requireNativeModule<MotionPulpExportModule>('MotionPulpExport');
