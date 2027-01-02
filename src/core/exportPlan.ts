import type { Crop, Item, Project } from './model';
import { effectiveCanvas, layerPosition, sourceCanvas, visualLayers } from './model.ts';
import { effectSettings, type EffectSettings } from './visualEffects.ts';
import { textArtwork, type TextArtwork } from './textArtwork.ts';
import type { ExportQuality } from './exportQuality';
type OpacityPoint = { timeMs: number; value: number };
export type ExportClip = { uri: string; startMs?: number; sourceStartMs: number; sourceDurationMs: number; durationMs: number; speed: number; volume: number; crop?: Crop; x?: number; y?: number; scale?: number; opacity?: number; opacityPoints?: OpacityPoint[]; rotation?: number; mirrorX?: boolean; mirrorY?: boolean; visual?: EffectSettings };
export class ExportPlanError extends Error {}
export type ExportLayer = {
  kind: 'video' | 'image' | 'audio' | 'text'; uri: string; startMs: number; durationMs: number;
  sourceStartMs: number; sourceDurationMs: number; speed: number; volume: number; opacity: number;
  x: number; y: number; scale: number; rotation: number; mirrorX: boolean; mirrorY: boolean; z: number;
  artwork?: TextArtwork; crop?: Crop;
  visual?: EffectSettings; opacityPoints?: OpacityPoint[];
};
export type ExportComposition = { clips: ExportClip[]; layers: ExportLayer[]; durationMs: number; width: number; height: number; frameRate?: number; backgroundColor?: string; backgroundImageUri?: string; backgroundBlur?: number };
export function makeExportPlan(project: Project, platform: 'ios' | 'android' = 'ios', layered = false): ExportClip[] {
  if (!project.items.length && !layered) throw new ExportPlanError('Add a video clip before exporting.');
  if (project.background && (project.background.type !== 'color' || !/^#[0-9a-fA-F]{6}$/.test(project.background.color ?? ''))) throw new ExportPlanError('Use a solid color background for this export.');
  const unsupported = project.items.find(i => i.kind !== 'video');
  if (unsupported) throw new ExportPlanError(`${unsupported.kind} layers cannot be rendered in this build. Remove them or wait for layered export.`);
  const items = [...project.items].sort((a, b) => a.start - b.start);
  const result: ExportClip[] = [];
  let cursor = 0;
  for (const item of items) {
    const media = project.media.find(m => m.id === item.mediaId);
    if (!media || media.type !== 'video' || !media.uri.startsWith('file://')) throw new ExportPlanError('One clip has no readable local video source.');
    if (!Number.isFinite(item.start) || item.start < 0 || !Number.isFinite(item.duration) || !Number.isFinite(item.sourceStart) || item.duration < .2 || item.sourceStart < 0) throw new ExportPlanError('A clip has invalid trim points.');
    const speed = item.speed ?? 1, volume = item.volume ?? 1;
    if (!Number.isFinite(speed) || speed < .25 || speed > 4 || !Number.isFinite(volume) || volume < 0 || volume > 1) throw new ExportPlanError('A clip has an unsupported speed or volume.');
    if (item.sourceStart + item.duration * speed > media.duration + .02) throw new ExportPlanError(`${media.name} extends past the source file. Trim it shorter.`);
    if (item.freeze || item.reverse || item.reduceNoise || item.keyframes?.some(point => point.property !== 'opacity')) throw new ExportPlanError(`${media.name} has an effect this native exporter cannot render yet.`);
    const crop = exportCrop(item.transform?.crop);
    if (item.start < cursor - .002 || !layered && Math.abs(item.start - cursor) > .02) throw new ExportPlanError('Main video clips must be sequential. Move overlapping clips to an overlay track.');
    const opacity = inRange(item.opacity ?? 1, 0, 1, 'Opacity');
    const rotation = inRange(item.transform?.rotation ?? 0, -360, 360, 'Rotation');
    const visual = effectSettings(project.adjustments, item.adjustments, item.mask, item.transform?.warp);
    const x = inRange(item.transform?.position?.x ?? .5, -.3, 1.3, 'Clip position x');
    const y = inRange(item.transform?.position?.y ?? .5, -.3, 1.3, 'Clip position y');
    const scale = inRange(item.transform?.scale ?? 1, .1, 4, 'Clip scale');
    const opacityPoints = exportOpacityPoints(item);
    result.push({ uri: media.uri, ...(layered ? { startMs: Math.round(item.start * 1000) } : {}), sourceStartMs: Math.round(item.sourceStart * 1000), sourceDurationMs: Math.round(item.duration * speed * 1000), durationMs: Math.round(item.duration * 1000), speed, volume, ...(crop ? { crop } : {}),
      ...(opacity === 1 ? {} : { opacity }), ...(rotation === 0 ? {} : { rotation }), ...(x === .5 ? {} : { x }), ...(y === .5 ? {} : { y }), ...(scale === 1 ? {} : { scale }),
      ...(item.transform?.mirrorX ? { mirrorX: true } : {}), ...(item.transform?.mirrorY ? { mirrorY: true } : {}), ...(visual && { visual }), ...(opacityPoints && { opacityPoints }) });
    cursor = item.start + item.duration;
  }
  return result;
}

const inRange = (value: number, min: number, max: number, label: string) => {
  if (!Number.isFinite(value) || value < min || value > max) throw new ExportPlanError(`${label} is outside the export range.`);
  return value;
};
const hasUnsupportedEffect = (i: Item) => !!(i.freeze || i.reverse || i.reduceNoise || i.keyframes?.some(point => point.property !== 'opacity' || i.kind === 'audio'));
function exportCrop(crop: Crop | undefined) {
  if (crop && (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) || crop.x < 0 || crop.y < 0 || crop.width <= 0 || crop.height <= 0 || crop.x + crop.width > 1.000001 || crop.y + crop.height > 1.000001)) {
    throw new ExportPlanError('Crop must fit inside the source media.');
  }
  return crop;
}
function exportOpacityPoints(item: Item) {
  const points = item.keyframes?.filter(point => point.property === 'opacity').map(point => ({
    timeMs: Math.round(inRange(point.time, 0, 86400, 'Keyframe time') * 1000),
    value: inRange(point.value, 0, 1, 'Opacity keyframe'),
  })).sort((a, b) => a.timeMs - b.timeMs);
  return points?.length ? points : undefined;
}

/** Validates every visible layer before either native renderer receives it. */
export function makeLayeredExportPlan(project: Project, platform: 'ios' | 'android' = 'ios', quality?: ExportQuality): ExportComposition {
  const visible = project.items.filter(i => !project.tracks.find(t => t.id === i.trackId)?.hidden);
  const main = visible.filter(i => i.kind === 'video');
  const image = project.background?.type === 'image' ? project.media.find(media => media.id === project.background?.mediaId) : undefined;
  if (project.background?.type === 'image' && (image?.type !== 'image' || !image.uri.startsWith('file://'))) throw new ExportPlanError('Choose a readable local image for the canvas background.');
  const blur = project.background?.type === 'blur' ? inRange(project.background.blur ?? .375, 0, 1, 'Background blur') : undefined;
  const clips = makeExportPlan({ ...project, items: main, background: image || blur !== undefined ? undefined : project.background }, platform, true);
  const durationMs = Math.round(visible.reduce((n, i) => Math.max(n, i.start + i.duration), 0) * 1000);
  if (!durationMs) throw new ExportPlanError('Add a clip before exporting.');
  const canvas = effectiveCanvas(project);
  const source = sourceCanvas(project);
  const longEdge = Math.max(canvas.width, canvas.height);
  // Small integers encode a ratio preset. Explicit pixel sizes retain their intent.
  const targetEdge = quality ? (project.aspect && longEdge >= 64 ? Math.min(quality.longEdge, longEdge) : quality.longEdge) : longEdge < 64
    ? Math.min(1920, source ? Math.max(source.width, source.height) : 1920)
    : Math.min(1920, longEdge);
  const sizeScale = targetEdge / longEdge;
  const width = Math.max(2, Math.round(canvas.width * sizeScale / 2) * 2);
  const height = Math.max(2, Math.round(canvas.height * sizeScale / 2) * 2);
  const audio = visible.filter(i => i.kind === 'audio');
  const text = visualLayers(project);
  const layers = [...text, ...audio].map((i, ordinal): ExportLayer => {
    if (hasUnsupportedEffect(i)) throw new ExportPlanError(`${i.kind} layer has an effect that cannot be exported yet.`);
    inRange(i.start, 0, 86400, 'Layer start'); inRange(i.duration, .2, 86400, 'Layer duration');
    const kind = i.kind === 'overlay' ? project.media.find(m => m.id === i.mediaId)?.type : i.kind;
    if (!kind || !['video', 'image', 'audio', 'text'].includes(kind)) throw new ExportPlanError('A layer has an invalid media type.');
    const media = i.kind === 'text' ? undefined : project.media.find(m => m.id === i.mediaId);
    if (i.kind !== 'text' && (!media || !media.uri.startsWith('file://'))) throw new ExportPlanError('A layer has no readable local source.');
    if (kind !== 'text' && media?.type !== kind && !(kind === 'audio' && media?.type === 'video')) throw new ExportPlanError('A layer source does not match its type.');
    if (kind === 'text' && !i.text?.trim()) throw new ExportPlanError('A text layer is empty.');
    const speed = inRange(i.speed ?? 1, .25, 4, 'Layer speed');
    const volume = inRange(i.volume ?? 1, 0, 1, 'Layer volume');
    const opacity = inRange(i.opacity ?? 1, 0, 1, 'Layer opacity');
    const sourceStart = inRange(i.sourceStart, 0, 86400, 'Layer trim');
    if (media && media.type !== 'image' && sourceStart + i.duration * speed > media.duration + .02) throw new ExportPlanError(`${media.name} ends before its layer does.`);
    const position = layerPosition(i, ordinal);
    const visual = kind === 'video' || kind === 'image' ? effectSettings(project.adjustments, i.adjustments, i.mask, i.transform?.warp) : undefined;
    const crop = kind === 'video' || kind === 'image' ? exportCrop(i.transform?.crop) : undefined;
    const opacityPoints = exportOpacityPoints(i);
    const artwork = kind === 'text' ? textArtwork(i.text ?? '', i.textStyle) : undefined;
    if (artwork) {
      const color = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
      if (![artwork.color, artwork.strokeColor, artwork.shadowColor].every(value => color.test(value))) throw new ExportPlanError('Choose valid text colors.');
      inRange(artwork.fontSize, 4, 256, 'Font size');
      inRange(artwork.strokeWidth, 0, 30, 'Text stroke');
      inRange(artwork.letterSpacing, -3, 18, 'Letter spacing');
      inRange(artwork.lineHeightRatio, .7, 2.5, 'Line height');
      inRange(artwork.shadowRadius, 0, 22, 'Text shadow');
    }
    return {
      kind: kind as ExportLayer['kind'], uri: media?.uri ?? '', startMs: Math.round(i.start * 1000), durationMs: Math.round(i.duration * 1000),
      sourceStartMs: Math.round(sourceStart * 1000), sourceDurationMs: Math.round(i.duration * speed * 1000), speed, volume, opacity,
      x: inRange(position.x, -.3, 1.3, 'Layer x'),
      y: inRange(position.y, -.3, 1.3, 'Layer y'),
      scale: inRange(i.transform?.scale ?? 1, .1, 4, 'Layer scale'), rotation: inRange(i.transform?.rotation ?? 0, -360, 360, 'Layer rotation'),
      mirrorX: !!i.transform?.mirrorX, mirrorY: !!i.transform?.mirrorY, z: ordinal,
      ...(artwork && { artwork }), ...(visual && { visual }), ...(opacityPoints && { opacityPoints }), ...(crop && { crop }),
    };
  }).sort((a, b) => a.z - b.z);
  return { clips, layers, durationMs, width, height, ...(quality && { frameRate: quality.frameRate }), backgroundColor: project.background?.type === 'color' ? project.background.color : '#000000',
    ...(image && { backgroundImageUri: image.uri }), ...(blur === undefined ? {} : { backgroundBlur: blur }) };
}
