import { makeLayeredExportPlan } from './exportPlan';
import { Project } from './model';
import { Platform } from 'react-native';
import type { ExportQuality } from './exportQuality';
export async function exportProject(project: Project, quality: ExportQuality): Promise<string> {
  const plan = makeLayeredExportPlan(project, Platform.OS === 'android' ? 'android' : 'ios', quality);
  let MotionPulpExportModule;
  try { ({ default: MotionPulpExportModule } = await import('../../modules/my-module/src/MotionPulpExportModule')); }
  catch (error) {
    if (String(error).includes('MotionPulpExport')) throw new Error('Video export requires a MotionPulp native development build.');
    throw error;
  }
  return MotionPulpExportModule.exportCompositionAsync(plan);
}
