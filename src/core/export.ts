import { makeLayeredExportPlan } from './exportPlan';
import { Project } from './model';
import { Platform } from 'react-native';
export async function exportProject(project: Project): Promise<string> {
  const plan = makeLayeredExportPlan(project, Platform.OS === 'android' ? 'android' : 'ios');
  let MotionPulpExportModule;
  try { ({ default: MotionPulpExportModule } = await import('../../modules/my-module/src/MotionPulpExportModule')); }
  catch (error) {
    if (String(error).includes('MotionPulpExport')) throw new Error('Video export requires a MotionPulp native development build.');
    throw error;
  }
  return plan.layers.length ? MotionPulpExportModule.exportCompositionAsync(plan) : MotionPulpExportModule.exportVideoAsync(plan.clips);
}
