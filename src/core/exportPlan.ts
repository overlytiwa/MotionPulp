import type { Item, Project } from './model';
export type ExportClip = { uri: string; sourceStartMs: number; sourceDurationMs: number; durationMs: number; speed: number; volume: number };
export class ExportPlanError extends Error {}
export type ExportLayer = {
  kind: 'video' | 'image' | 'audio' | 'text'; uri: string; startMs: number; durationMs: number;
  sourceStartMs: number; sourceDurationMs: number; speed: number; volume: number; opacity: number;
  x: number; y: number; scale: number; rotation: number; mirrorX: boolean; mirrorY: boolean; z: number;
  text: string; fontUri: string; fontSize: number; color: string; strokeColor: string; strokeWidth: number;
};
export type ExportComposition = { clips: ExportClip[]; layers: ExportLayer[]; durationMs: number; width: number; height: number };
export function makeExportPlan(project: Project, platform: 'ios' | 'android' = 'ios'): ExportClip[] {
  if (!project.items.length) throw new ExportPlanError('Add a video clip before exporting.');
  if (project.aspect) throw new ExportPlanError('A custom aspect ratio is not yet supported by the native exporter.');
  if (project.background && (project.background.type !== 'color' || project.background.color !== '#000000')) throw new ExportPlanError('This background cannot be rendered by the native exporter yet.');
  if (project.adjustments && Object.values(project.adjustments).some(v => v !== 0)) throw new ExportPlanError('Project-wide color adjustments cannot be rendered yet.');
  const unsupported = project.items.find(i => i.kind !== 'video');
  if (unsupported) throw new ExportPlanError(`${unsupported.kind} layers cannot be rendered in this build. Remove them or wait for layered export.`);
  const items = [...project.items].sort((a, b) => a.start - b.start);
  const result: ExportClip[] = [];
  let cursor = 0;
  for (const item of items) {
    const media = project.media.find(m => m.id === item.mediaId);
    if (!media || media.type !== 'video' || !media.uri.startsWith('file://')) throw new ExportPlanError('One clip has no readable local video source.');
    if (!Number.isFinite(item.start) || !Number.isFinite(item.duration) || !Number.isFinite(item.sourceStart) || item.duration < .2 || item.sourceStart < 0) throw new ExportPlanError('A clip has invalid trim points.');
    const speed = item.speed ?? 1, volume = item.volume ?? 1;
    if (!Number.isFinite(speed) || speed < .25 || speed > 4 || !Number.isFinite(volume) || volume < 0 || volume > 1) throw new ExportPlanError('A clip has an unsupported speed or volume.');
    if (item.sourceStart + item.duration * speed > media.duration + .02) throw new ExportPlanError(`${media.name} extends past the source file. Trim it shorter.`);
    if (item.freeze || item.reverse || item.reduceNoise || item.mask || item.transform && Object.keys(item.transform).length || item.adjustments && Object.values(item.adjustments).some(v => v !== 0) || item.keyframes?.length || item.opacity !== undefined && item.opacity !== 1) throw new ExportPlanError(`${media.name} has an effect this native exporter cannot render yet.`);
    if (Math.abs(item.start - cursor) > .02) throw new ExportPlanError('This build exports one continuous video sequence. Move clips together and remove overlaps or gaps.');
    result.push({ uri: media.uri, sourceStartMs: Math.round(item.sourceStart * 1000), sourceDurationMs: Math.round(item.duration * speed * 1000), durationMs: Math.round(item.duration * 1000), speed, volume });
    cursor = item.start + item.duration;
  }
  return result;
}

const inRange = (value: number, min: number, max: number, label: string) => {
  if (!Number.isFinite(value) || value < min || value > max) throw new ExportPlanError(`${label} is outside the export range.`);
  return value;
};
const hasUnsupportedEffect = (i: Item) => !!(i.freeze || i.reverse || i.reduceNoise || i.mask || i.transform?.crop || i.adjustments && Object.values(i.adjustments).some(v => v !== 0) || i.keyframes?.length);

/** Validates every visible layer before either native renderer receives it. */
export function makeLayeredExportPlan(project: Project, platform: 'ios' | 'android' = 'ios'): ExportComposition {
  const visible = project.items.filter(i => !project.tracks.find(t => t.id === i.trackId)?.hidden);
  if (project.items.some(i => i.kind === 'video' && project.tracks.find(t => t.id === i.trackId)?.hidden)) throw new ExportPlanError('Show the main video track before exporting.');
  const main = visible.filter(i => i.kind === 'video');
  const clips = makeExportPlan({ ...project, items: main }, platform);
  const durationMs = Math.round(main.reduce((n, i) => Math.max(n, i.start + i.duration), 0) * 1000);
  if (!durationMs) throw new ExportPlanError('Add a main video clip before exporting layers.');
  const first = project.media.find(m => m.id === main[0]?.mediaId);
  const sourceWidth = first?.width || 1080, sourceHeight = first?.height || 1920;
  const sizeScale = Math.min(1, 1920 / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(2, Math.round(sourceWidth * sizeScale / 2) * 2);
  const height = Math.max(2, Math.round(sourceHeight * sizeScale / 2) * 2);
  const layers = visible.filter(i => i.kind !== 'video').map((i, ordinal): ExportLayer => {
    if (hasUnsupportedEffect(i)) throw new ExportPlanError(`${i.kind} layer has an effect that cannot be exported yet.`);
    inRange(i.start, 0, 86400, 'Layer start'); inRange(i.duration, .2, 86400, 'Layer duration');
    if (Math.round((i.start + i.duration) * 1000) > durationMs + 20) throw new ExportPlanError('A layer extends beyond the main video. Trim it to the video duration.');
    const kind = i.kind === 'overlay' ? project.media.find(m => m.id === i.mediaId)?.type : i.kind;
    if (!kind || !['video', 'image', 'audio', 'text'].includes(kind)) throw new ExportPlanError('A layer has an invalid media type.');
    const media = i.kind === 'text' ? undefined : project.media.find(m => m.id === i.mediaId);
    if (i.kind !== 'text' && (!media || !media.uri.startsWith('file://'))) throw new ExportPlanError('A layer has no readable local source.');
    if (kind !== 'text' && media?.type !== kind) throw new ExportPlanError('A layer source does not match its type.');
    if (kind === 'text' && !i.text?.trim()) throw new ExportPlanError('A text layer is empty.');
    const speed = inRange(i.speed ?? 1, .25, 4, 'Layer speed');
    const volume = inRange(i.volume ?? 1, 0, 1, 'Layer volume');
    const opacity = inRange(i.opacity ?? 1, 0, 1, 'Layer opacity');
    const sourceStart = inRange(i.sourceStart, 0, 86400, 'Layer trim');
    if (media && media.type !== 'image' && sourceStart + i.duration * speed > media.duration + .02) throw new ExportPlanError(`${media.name} ends before its layer does.`);
    const position = i.transform?.position;
    const color = i.textStyle?.color ?? '#FFFFFF', strokeColor = i.textStyle?.strokeColor ?? '#000000';
    if (!/^#[0-9a-fA-F]{6}$/.test(color) || !/^#[0-9a-fA-F]{6}$/.test(strokeColor)) throw new ExportPlanError('Use six-digit hex colors for text export.');
    return {
      kind: kind as ExportLayer['kind'], uri: media?.uri ?? '', startMs: Math.round(i.start * 1000), durationMs: Math.round(i.duration * 1000),
      sourceStartMs: Math.round(sourceStart * 1000), sourceDurationMs: Math.round(i.duration * speed * 1000), speed, volume, opacity,
      x: inRange(position?.x ?? (kind === 'text' ? .5 : .72), 0, 1, 'Layer x'),
      y: inRange(position?.y ?? (kind === 'text' ? .35 + ordinal * .1 : .28 + ordinal * .08), 0, 1, 'Layer y'),
      scale: inRange(i.transform?.scale ?? 1, .1, 4, 'Layer scale'), rotation: inRange(i.transform?.rotation ?? 0, -360, 360, 'Layer rotation'),
      mirrorX: !!i.transform?.mirrorX, mirrorY: !!i.transform?.mirrorY, z: i.zIndex ?? ordinal,
      text: i.text ?? '', fontUri: i.textStyle?.fontUri ?? '', fontSize: inRange(i.textStyle?.fontSize ?? 27, 4, 256, 'Font size'),
      color, strokeColor, strokeWidth: inRange(i.textStyle?.strokeWidth ?? 0, 0, 30, 'Text stroke'),
    };
  }).sort((a, b) => a.z - b.z);
  return { clips, layers, durationMs, width, height };
}
