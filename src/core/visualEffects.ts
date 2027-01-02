import { adjustmentNames } from './model.ts';
import type { Adjustment, Mask, Project } from './model';

export type Grade = Partial<Record<Adjustment, number>>;
export type EffectSettings = { grade: number[]; mask?: { shape: number; size: number; feather: number }; blur?: number; warp?: number };
export const maskShapes = ['circle', 'ellipse', 'rectangle', 'split', 'diamond', 'triangle', 'heart'] as const;
export const neutralMask = { shape: 'ellipse', size: 1, feather: 0 } satisfies Mask;

function finiteUnit(value: number, min = -1) {
  if (!Number.isFinite(value) || value < min || value > 1) throw new Error('An effect value is outside its allowed range.');
  return value;
}

/** Shared normalized values for the two native preview and export renderers. */
export function effectSettings(project?: Grade, clip?: Grade, mask?: Mask, warp?: number): EffectSettings | undefined {
  const grade = adjustmentNames.map(name => Math.max(-1, Math.min(1, finiteUnit(project?.[name] ?? 0) + finiteUnit(clip?.[name] ?? 0))));
  const angle = finiteUnit((warp ?? 0) / 45) * 45;
  if (!mask) return angle || grade.some(value => value !== 0) ? { grade, ...(angle ? { warp: angle } : {}) } : undefined;
  const shape = maskShapes.indexOf(mask.shape) + 1;
  if (!shape) throw new Error('This mask shape is unavailable.');
  return { grade, ...(angle ? { warp: angle } : {}), mask: { shape, size: finiteUnit(mask.size ?? 1, .1), feather: finiteUnit(mask.feather, 0) } };
}

export function applyVisualEffects(project: Project, targetId: string | undefined, edit: { adjustments?: Grade; mask?: Mask; clearMask?: boolean }) {
  if (!targetId) {
    if (edit.mask || edit.clearMask) throw new Error('Select a clip to apply a mask.');
    effectSettings(edit.adjustments);
    return { ...project, adjustments: edit.adjustments };
  }
  const item = project.items.find(candidate => candidate.id === targetId);
  if (!item || !['video', 'image', 'overlay'].includes(item.kind)) throw new Error('Select a video or image layer.');
  const mask = edit.clearMask ? undefined : edit.mask ?? item.mask;
  const adjustments = edit.adjustments ?? item.adjustments;
  effectSettings(undefined, adjustments, mask);
  return { ...project, items: project.items.map(candidate => candidate.id === targetId ? { ...candidate, mask, adjustments } : candidate) };
}
