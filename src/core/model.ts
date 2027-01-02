export type Kind = 'video' | 'image' | 'audio' | 'text' | 'overlay';
export type Media = { id: string; uri: string; type: 'video' | 'image' | 'audio'; name: string; duration: number; width?: number; height?: number; displaySizeVerified?: boolean; localDescription?: string; reversedFrom?: { id: string; start: number; duration: number } };
export type Point = { x: number; y: number };
export type Crop = { x: number; y: number; width: number; height: number };
export type Transform = { position?: Point; scale?: number; rotation?: number; mirrorX?: boolean; mirrorY?: boolean; crop?: Crop; warp?: number };
export type TextStyle = { fontFamily?: string; fontUri?: string; fontSize?: number; color?: string; strokeColor?: string; strokeWidth?: number; letterSpacing?: number; lineHeight?: number; lineHeightRatio?: number; shadowColor?: string; shadowRadius?: number };
export const adjustmentNames = ['brightness', 'contrast', 'saturation', 'brilliance', 'sharpen', 'clarity', 'highlights', 'shadows', 'whites', 'blacks', 'temperature', 'hue', 'fade', 'vignette', 'grain', 'hslSaturation', 'hslLightness', 'wheelX', 'wheelY', 'hslHue', 'wheelHue', 'wheelSaturation'] as const;
export type Adjustment = typeof adjustmentNames[number];
export type Mask = { shape: 'circle' | 'rectangle' | 'ellipse' | 'split' | 'diamond' | 'triangle' | 'heart'; size?: number; feather: number };
export type Keyframe = { time: number; property: 'opacity' | 'volume' | 'scale' | 'rotation' | 'x' | 'y'; value: number };
export type Item = { id: string; kind: Kind; mediaId?: string; text?: string; start: number; duration: number; sourceStart: number; trackId?: string; volume?: number; speed?: number; opacity?: number; transform?: Transform; textStyle?: TextStyle; adjustments?: Partial<Record<Adjustment, number>>; keyframes?: Keyframe[]; reverse?: boolean; freeze?: boolean; reduceNoise?: boolean; mask?: Mask; zIndex?: number };
export type Track = { id: string; kind: Kind; hidden: boolean; items: string[]; order?: number };
export type Project = { id: string; name: string; createdAt: number; updatedAt: number; media: Media[]; items: Item[]; tracks: Track[]; favorite?: boolean; sourceAspect?: { width: number; height: number }; aspect?: { width: number; height: number }; background?: { type: 'color' | 'image' | 'blur'; color?: string; mediaId?: string; blur?: number }; adjustments?: Partial<Record<Adjustment, number>>; beatMarkers?: number[] };
export const id = () => Math.random().toString(36).slice(2, 11);
export const newProject = (name = 'Untitled Project'): Project => ({ id: id(), name, createdAt: Date.now(), updatedAt: Date.now(), media: [], items: [], tracks: [], background: { type: 'color', color: '#000000' }, beatMarkers: [] });
export const end = (p: Project) => p.items.reduce((n, i) => Math.max(n, i.start + i.duration), 0);
export const isSize = (value?: { width?: number; height?: number }): value is { width: number; height: number } =>
  !!value && Number.isFinite(value.width) && Number.isFinite(value.height) && value.width! > 0 && value.height! > 0;

export function sourceCanvas(project: Project) {
  if (isSize(project.sourceAspect)) return project.sourceAspect;
  const firstClip = project.items.filter(item => item.kind === 'video').sort((a, b) => a.start - b.start)[0];
  const first = project.media.find(media => media.id === firstClip?.mediaId);
  return isSize(first) ? { width: first.width, height: first.height } : undefined;
}

export function effectiveCanvas(project: Project) {
  return (isSize(project.aspect) ? project.aspect : sourceCanvas(project)) ?? { width: 16, height: 9 };
}

export function addToLibrary(project: Project, media: Media[]) {
  return { ...project, media: [...project.media, ...media] };
}

export function visualLayers(project: Project) {
  const ranks = new Map(project.tracks.map((track, index) => [track.id, index]));
  return project.items.filter(item => (item.kind === 'text' || item.kind === 'overlay' || item.kind === 'image') &&
    !project.tracks.find(track => track.id === item.trackId)?.hidden).sort((a, b) => {
      const left = a.zIndex ?? -(ranks.get(a.trackId ?? '') ?? 0);
      const right = b.zIndex ?? -(ranks.get(b.trackId ?? '') ?? 0);
      return left - right;
    });
}

export function layerPosition(item: Item, ordinal: number): Point {
  return item.transform?.position ?? (item.kind === 'text'
    ? { x: .5, y: .69 + ordinal % 3 * .09 }
    : { x: .86, y: .23 + ordinal % 4 * .15 });
}
export function keyframeValue(item: Item, property: Keyframe['property'], time: number, fallback: number): number {
  const frames = (item.keyframes ?? []).filter(k => k.property === property).sort((a, b) => a.time - b.time);
  if (!frames.length) return fallback;
  if (time <= frames[0].time) return frames[0].value;
  if (time >= frames[frames.length - 1].time) return frames[frames.length - 1].value;
  const after = frames.findIndex(k => k.time >= time), a = frames[after - 1], b = frames[after];
  return a.value + (b.value - a.value) * ((time - a.time) / (b.time - a.time));
}
const overlap = (a: Item, b: Item) => a.start < b.start + b.duration - 0.00001 && b.start < a.start + a.duration - 0.00001;
export function reconcile(p: Project): Project {
  const tracks = p.tracks.map(t => ({ ...t, items: [] as string[] }));
  const items = p.items.map(i => ({ ...i }));
  const fresh = new Map(items.map(i => [i.id, i]));
  for (const i of [...items].sort((a, b) => Number(!a.trackId) - Number(!b.trackId))) {
    const fits = (t: Track) => t.kind === i.kind && t.items.every(k => !overlap(i, fresh.get(k)!));
    let track = tracks.find(t => t.id === i.trackId && fits(t)) ?? tracks.find(t => fits(t));
    if (!track) { track = { id: id(), kind: i.kind, hidden: false, items: [], order: tracks.some(t => t.order !== undefined) ? tracks.length : undefined }; tracks.push(track); }
    i.trackId = track.id; track.items.push(i.id);
  }
  const live = tracks.filter(t => t.items.length);
  const defaultRank = (t: Track) => t.kind === 'audio' ? 2 : t.kind === 'video' ? 1 : 0;
  live.sort((a, b) => (a.order ?? defaultRank(a)) - (b.order ?? defaultRank(b)));
  return { ...p, items, tracks: live };
}
export function reorderTrack(p: Project, trackId: string, step: -1 | 1): Project {
  const tracks = [...p.tracks];
  const from = tracks.findIndex(t => t.id === trackId), to = from + step;
  if (from < 0 || to < 0 || to >= tracks.length) return p;
  [tracks[from], tracks[to]] = [tracks[to], tracks[from]];
  return { ...p, tracks: tracks.map((t, order) => ({ ...t, order })) };
}
export function split(p: Project, itemId: string, time: number) {
  const i = p.items.find(x => x.id === itemId);
  if (!i || time <= i.start + 0.1 || time >= i.start + i.duration - 0.1) return p;
  const left = time - i.start;
  return reconcile({ ...p, items: p.items.flatMap(x => x.id === itemId ? [{ ...x, duration: left }, { ...x, id: id(), start: time, duration: x.duration - left, sourceStart: x.sourceStart + left * (x.speed ?? 1), trackId: undefined }] : [x]) });
}
export function trim(p: Project, itemId: string, edge: 'start' | 'end', delta: number) {
  const target = p.items.find(i => i.id === itemId);
  if (!target) return p;
  const media = p.media.find(m => m.id === target.mediaId);
  const maxSource = media?.duration ?? Infinity;
  const speed = target.speed ?? 1;
  const amount = edge === 'start'
    ? Math.max(-target.sourceStart / speed, Math.min(target.duration - .2, delta))
    : Math.max(.2 - target.duration, Math.min((maxSource - target.sourceStart) / speed - target.duration, delta));
  const next = p.items.map(i => {
    if (i.id === itemId) return edge === 'start'
      ? { ...i, sourceStart: i.sourceStart + amount * speed, duration: i.duration - amount }
      : { ...i, duration: i.duration + amount };
    if (target.kind === 'video' && i.kind === 'video' && i.start > target.start) return { ...i, start: Math.max(0, i.start + (edge === 'start' ? -amount : amount)) };
    return i;
  });
  return reconcile({ ...p, items: next });
}

export function moveItem(p: Project, itemId: string, delta: number): Project {
  const target = p.items.find(i => i.id === itemId);
  if (!target || !Number.isFinite(delta)) return p;
  if (target.kind !== 'video') return reconcile({ ...p, items: p.items.map(i => i.id === itemId ? { ...i, start: Math.max(0, i.start + delta) } : i) });
  const ordered = p.items.filter(i => i.kind === 'video').sort((a, b) => a.start - b.start);
  const from = ordered.findIndex(i => i.id === itemId);
  if (from < 0) return p;
  const [moving] = ordered.splice(from, 1);
  const center = Math.max(0, moving.start + delta + moving.duration / 2);
  const to = ordered.findIndex(i => center < i.start + i.duration / 2);
  ordered.splice(to < 0 ? ordered.length : to, 0, moving);
  let cursor = 0;
  const starts = new Map<string, number>();
  for (const clip of ordered) { starts.set(clip.id, cursor); cursor += clip.duration; }
  return reconcile({ ...p, items: p.items.map(i => starts.has(i.id) ? { ...i, start: starts.get(i.id)! } : i) });
}

export function snappedMoveDelta(p: Project, itemId: string, delta: number, tolerance = .18): number {
  const item = p.items.find(i => i.id === itemId);
  if (!item || item.kind === 'video') return delta;
  const proposed = Math.max(0, item.start + delta);
  const boundaries = [0, ...(p.beatMarkers ?? []), ...p.items.filter(i => i.id !== itemId).flatMap(i => [i.start, i.start + i.duration])];
  const nearest = boundaries.reduce((best, v) => Math.abs(v - proposed) < Math.abs(best - proposed) ? v : best, Infinity);
  return Math.abs(nearest - proposed) <= tolerance ? nearest - item.start : delta;
}

export function insertVideo(p: Project, mediaId: string, at: number): Project {
  const media = p.media.find(m => m.id === mediaId);
  if (!media || media.type !== 'video') return p;
  const ordered = p.items.filter(i => i.kind === 'video').sort((a, b) => a.start - b.start);
  const index = ordered.findIndex(i => at < i.start + i.duration / 2);
  const before = ordered.slice(0, index < 0 ? ordered.length : index).reduce((n, i) => n + i.duration, 0);
  const clip: Item = { id: id(), kind: 'video', mediaId, start: before, duration: media.duration, sourceStart: 0 };
  const aspect = sourceCanvas(p) ?? (isSize(media) ? { width: media.width, height: media.height } : undefined);
  return reconcile({ ...p, sourceAspect: aspect, items: [...p.items.map(i => i.kind === 'video' && i.start >= before ? { ...i, start: i.start + clip.duration } : i), clip] });
}

export function insertFreezeFrame(project: Project, clip: Item, at: number, media: Media) {
  const offset = Math.max(0, Math.min(clip.duration, at - clip.start));
  const head = offset < .1 ? 0 : clip.duration - offset < .1 ? clip.duration : offset;
  const start = clip.start + head;
  const frozen: Item = { ...clip, id: id(), mediaId: media.id, start, duration: media.duration, sourceStart: 0, speed: 1, volume: 0, keyframes: undefined };
  const before = head > 0 ? [{ ...clip, duration: head, keyframes: clip.keyframes?.filter(frame => frame.time < start) }] : [];
  const after = head < clip.duration ? [{ ...clip, id: id(), start: start + media.duration, duration: clip.duration - head,
    sourceStart: clip.sourceStart + head * (clip.speed ?? 1),
    keyframes: clip.keyframes?.filter(frame => frame.time >= start).map(frame => ({ ...frame, time: frame.time + media.duration })) }] : [];
  const rest = project.items.filter(item => item.id !== clip.id).map(item => clip.kind === 'video' && item.kind === 'video' && item.start > clip.start
    ? { ...item, start: item.start + media.duration } : item);
  return { project: reconcile({ ...project, media: [...project.media, media], items: [...rest, ...before, frozen, ...after] }), item: frozen };
}
