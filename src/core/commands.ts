import { adjustmentNames, id, moveItem, reconcile, split, trim } from './model.ts';
import type { Adjustment, Crop, Item, Keyframe, Mask, Project, TextStyle } from './model.ts';
import { applyVisualEffects, maskShapes } from './visualEffects.ts';

export class CommandError extends Error {}
export type ToolName = 'split' | 'trim' | 'delete' | 'duplicate' | 'move' | 'volume' | 'speed' | 'opacity' | 'mirror' | 'rotate' | 'crop' | 'replace' | 'toOverlay' | 'extractAudio' | 'freeze' | 'reverse' | 'reduceNoise' | 'mask' | 'adjust' | 'aspect' | 'background' | 'addText' | 'textStyle' | 'keyframe' | 'beatMarker' | 'layerOrder';
export type ToolCommand = { tool: ToolName; targetId?: string; at?: number; delta?: number; edge?: 'start' | 'end'; value?: number; axis?: 'x' | 'y'; mediaId?: string; scope?: 'clip' | 'project'; parameter?: Adjustment; crop?: Crop; width?: number; height?: number; color?: string; text?: string; textStyle?: TextStyle; property?: Keyframe['property']; shape?: Mask['shape'] | 'none'; mode?: 'color' | 'image' | 'blur' };

const fields: Record<ToolName, readonly string[]> = {
  split: ['targetId', 'at'], trim: ['targetId', 'edge', 'delta'], delete: ['targetId'], duplicate: ['targetId'], move: ['targetId', 'delta'], volume: ['targetId', 'value'], speed: ['targetId', 'value'], opacity: ['targetId', 'value'], mirror: ['targetId', 'axis'], rotate: ['targetId', 'value'], crop: ['targetId', 'crop'], replace: ['targetId', 'mediaId'], toOverlay: ['targetId'], extractAudio: ['targetId'], freeze: ['targetId', 'at'], reverse: ['targetId'], reduceNoise: ['targetId'], mask: ['targetId', 'shape', 'value'], adjust: ['targetId', 'scope', 'parameter', 'value'], aspect: ['width', 'height'], background: ['mode', 'color', 'mediaId', 'value'], addText: ['text', 'at'], textStyle: ['targetId', 'textStyle', 'text'], keyframe: ['targetId', 'at', 'property', 'value'], beatMarker: ['at'], layerOrder: ['targetId', 'value'],
};
const numeric = (v: unknown, min: number, max: number, label: string) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new CommandError(`${label} must be between ${min} and ${max}.`); return v; };
const target = (p: Project, c: ToolCommand): Item => { const item = p.items.find(i => i.id === c.targetId); if (!item) throw new CommandError('Select a timeline item first.'); return item; };
const edit = (p: Project, itemId: string, fn: (i: Item) => Item) => reconcile({ ...p, items: p.items.map(i => i.id === itemId ? fn(i) : i) });
function ripple(project: Project, target: Item, durationChange: number) {
  if (target.kind !== 'video' || !durationChange) return project.items;
  return project.items.map(item => item.kind === 'video' && item.start > target.start
    ? { ...item, start: Math.max(0, item.start + durationChange) } : item);
}

export function parseSingleToolOutput(raw: string): ToolCommand {
  let input: unknown;
  try { input = JSON.parse(raw.trim()); } catch { throw new CommandError('The local model did not return valid JSON. No edit was applied.'); }
  if (!input || Array.isArray(input) || typeof input !== 'object') throw new CommandError('Exactly one tool object is required.');
  const c = input as Record<string, unknown>;
  if (c.tool === 'reject') throw new CommandError('Please request one editing action at a time. No edit was applied.');
  if (typeof c.tool !== 'string' || !Object.hasOwn(fields, c.tool)) throw new CommandError('The requested editing tool is unavailable.');
  if (Object.keys(c).some(key => key !== 'tool' && !fields[c.tool as ToolName].includes(key))) throw new CommandError('Only one validated editing tool can run per prompt.');
  if (Object.values(c).some(v => Array.isArray(v))) throw new CommandError('Multiple editing steps are not allowed in one prompt.');
  return c as ToolCommand;
}

export function applyTool(p: Project, c: ToolCommand): Project {
  if (!Object.hasOwn(fields, c.tool)) throw new CommandError('Unknown editing tool.');
  const t = ['aspect', 'background', 'addText', 'beatMarker'].includes(c.tool) || (c.tool === 'adjust' && c.scope === 'project') ? undefined : target(p, c);
  switch (c.tool) {
    case 'split': {
      const at = numeric(c.at, 0, 86400, 'Split time');
      const next = split(p, t!.id, at);
      if (next === p) throw new CommandError('Move the playhead inside the selected item to split it.');
      return next;
    }
    case 'trim': return trim(p, t!.id, c.edge === 'start' ? 'start' : c.edge === 'end' ? 'end' : (() => { throw new CommandError('Choose a trim edge.'); })(), numeric(c.delta, -86400, 86400, 'Trim amount'));
    case 'delete': return reconcile({ ...p, items: ripple(p, t!, -t!.duration).filter(i => i.id !== t!.id) });
    case 'duplicate': {
      const copy = { ...t!, id: id(), start: t!.start + t!.duration, trackId: undefined,
        keyframes: t!.keyframes?.map(frame => ({ ...frame, time: frame.time + t!.duration })) };
      return reconcile({ ...p, items: [...ripple(p, t!, t!.duration), copy] });
    }
    case 'move': return moveItem(p, t!.id, numeric(c.delta, -86400, 86400, 'Move amount'));
    case 'volume': return edit(p, t!.id, i => ({ ...i, volume: numeric(c.value, 0, 1, 'Volume') }));
    case 'speed': {
      if (!['video', 'audio', 'overlay'].includes(t!.kind)) throw new CommandError('Speed needs a video or audio item.');
      const speed = numeric(c.value, .25, 4, 'Speed');
      const media = p.media.find(m => m.id === t!.mediaId);
      const sourceSpan = t!.duration * (t!.speed ?? 1);
      if (media && t!.sourceStart + sourceSpan > media.duration + .02) throw new CommandError('The source ends before this item.');
      const duration = sourceSpan / speed, ripple = duration - t!.duration;
      return reconcile({ ...p, items: p.items.map(i => i.id === t!.id ? { ...i, speed, duration } : t!.kind === 'video' && i.kind === 'video' && i.start > t!.start ? { ...i, start: i.start + ripple } : i) });
    }
    case 'opacity': return edit(p, t!.id, i => ({ ...i, opacity: numeric(c.value, 0, 1, 'Opacity') }));
    case 'mirror': if (c.axis !== 'x' && c.axis !== 'y') throw new CommandError('Choose the horizontal or vertical axis.'); return edit(p, t!.id, i => ({ ...i, transform: { ...i.transform, [c.axis === 'x' ? 'mirrorX' : 'mirrorY']: !(i.transform?.[c.axis === 'x' ? 'mirrorX' : 'mirrorY']) } }));
    case 'rotate': return edit(p, t!.id, i => ({ ...i, transform: { ...i.transform, rotation: numeric(c.value, -360, 360, 'Rotation') } }));
    case 'crop': {
      const r = c.crop;
      if (!r) throw new CommandError('Choose a crop rectangle.');
      for (const [name, v] of Object.entries(r)) numeric(v, 0, 1, name);
      if (r.width <= 0 || r.height <= 0 || r.x + r.width > 1 || r.y + r.height > 1) throw new CommandError('Crop must fit inside the source.');
      return edit(p, t!.id, i => ({ ...i, transform: { ...i.transform, crop: r } }));
    }
    case 'replace': {
      const m = p.media.find(x => x.id === c.mediaId);
      if (!m) throw new CommandError('Choose a clip from the media library.');
      if (t!.kind === 'text' || t!.kind === 'overlay' && m.type === 'audio' || t!.kind !== 'overlay' && m.type !== t!.kind) throw new CommandError('The replacement media type does not fit this layer.');
      const duration = m.type === 'image' ? t!.duration : Math.min(t!.duration, m.duration / (t!.speed ?? 1));
      if (duration < .2) throw new CommandError('The replacement source is too short.');
      const next = ripple(p, t!, duration - t!.duration).map(i => i.id === t!.id ? { ...i, mediaId: m.id, sourceStart: 0, duration } : i);
      return reconcile({ ...p, items: next });
    }
    case 'toOverlay': {
      if (t!.kind !== 'video' && t!.kind !== 'image') throw new CommandError('Select a video or image clip.');
      return reconcile({ ...p, items: p.items.map(i => i.id === t!.id ? { ...i, kind: 'overlay' as const, trackId: undefined } : t!.kind === 'video' && i.kind === 'video' && i.start > t!.start ? { ...i, start: Math.max(0, i.start - t!.duration) } : i) });
    }
    case 'extractAudio': {
      if (!t!.mediaId || !['video', 'overlay'].includes(t!.kind) || p.media.find(m => m.id === t!.mediaId)?.type !== 'video') throw new CommandError('Select a video with audio.');
      const audio = p.media.find(m => m.id === c.mediaId && m.type === 'audio');
      if (!audio) throw new CommandError('An extracted audio file is required.');
      const duration = Math.min(t!.duration, (audio.duration - t!.sourceStart) / (t!.speed ?? 1));
      if (duration < .1) throw new CommandError('The selected part of the clip contains no audio.');
      const extracted: Item = { id: id(), kind: 'audio', mediaId: audio.id, start: t!.start, sourceStart: t!.sourceStart, duration, speed: t!.speed, volume: t!.volume };
      return reconcile({ ...p, items: [...p.items.map(i => i.id === t!.id ? { ...i, volume: 0 } : i), extracted] });
    }
    case 'freeze': throw new CommandError('Freeze must render a still frame before editing the timeline.');
    case 'reverse': throw new CommandError('Reverse must render a reversed video before editing the timeline.');
    case 'reduceNoise': throw new CommandError('Noise reduction must render cleaned audio before editing the timeline.');
    case 'mask': {
      if (c.shape === 'none') return applyVisualEffects(p, t!.id, { clearMask: true });
      if (!c.shape || !maskShapes.includes(c.shape)) throw new CommandError('Choose a mask shape.');
      return applyVisualEffects(p, t!.id, { mask: { shape: c.shape, size: t!.mask?.size ?? 1, feather: numeric(c.value ?? 0, 0, .65, 'Feather') } });
    }
    case 'adjust': {
      if (!adjustmentNames.includes(c.parameter!)) throw new CommandError('Unknown adjustment.');
      const value = numeric(c.value, -1, 1, c.parameter!);
      if (c.scope === 'project') return { ...p, adjustments: { ...p.adjustments, [c.parameter!]: value } };
      if (c.scope !== 'clip') throw new CommandError('Choose clip or whole project.');
      return edit(p, t!.id, i => ({ ...i, adjustments: { ...i.adjustments, [c.parameter!]: value } }));
    }
    case 'aspect': return { ...p, aspect: { width: numeric(c.width, 1, 7680, 'Width'), height: numeric(c.height, 1, 7680, 'Height') } };
    case 'background': {
      if (!['color', 'image', 'blur'].includes(c.mode ?? '')) throw new CommandError('Choose a background.');
      if (c.mode === 'image' && !p.media.some(m => m.id === c.mediaId && m.type === 'image')) throw new CommandError('Choose an imported background image.');
      if (c.mode === 'color' && !/^#[0-9a-fA-F]{6}$/.test(c.color ?? '')) throw new CommandError('Use a six-digit background color.');
      return { ...p, background: { type: c.mode!, color: c.color, mediaId: c.mediaId, blur: c.mode === 'blur' ? numeric(c.value ?? .3, 0, 1, 'Blur') : undefined } };
    }
    case 'addText': {
      if (!c.text?.trim()) throw new CommandError('Enter text first.');
      const textStyle = c.textStyle?.fontSize === undefined ? undefined : { fontSize: numeric(c.textStyle.fontSize, 10, 86, 'Font size') };
      return reconcile({ ...p, items: [...p.items, { id: id(), kind: 'text', text: c.text.trim().slice(0, 500), start: numeric(c.at ?? 0, 0, 86400, 'Text time'), duration: 3, sourceStart: 0, textStyle }] });
    }
    case 'textStyle': {
      if (t!.kind !== 'text') throw new CommandError('Select a text layer.');
      if (c.textStyle?.color && !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(c.textStyle.color)) throw new CommandError('Choose a valid text color.');
      return edit(p, t!.id, i => ({ ...i, text: c.text === undefined ? i.text : c.text.slice(0, 500), textStyle: { ...i.textStyle, ...c.textStyle } }));
    }
    case 'keyframe': {
      if (!['opacity', 'volume', 'scale', 'rotation', 'x', 'y'].includes(c.property ?? '')) throw new CommandError('Choose a keyframe property.');
      const at = numeric(c.at, t!.start, t!.start + t!.duration, 'Keyframe time');
      const range = c.property === 'rotation' ? [-360, 360] : c.property === 'scale' ? [.1, 4] : [0, 1];
      const value = numeric(c.value, range[0], range[1], 'Keyframe value');
      return edit(p, t!.id, i => ({ ...i, keyframes: [...(i.keyframes ?? []).filter(k => !(k.property === c.property && Math.abs(k.time - at) < .01)), { time: at, property: c.property!, value }].sort((a, b) => a.time - b.time) }));
    }
    case 'beatMarker': return { ...p, beatMarkers: [...new Set([...(p.beatMarkers ?? []), numeric(c.at, 0, 86400, 'Beat time')])].sort((a, b) => a - b) };
    case 'layerOrder': return edit(p, t!.id, i => ({ ...i, zIndex: Math.round(numeric(c.value, -100, 100, 'Layer order')) }));
    default: throw new CommandError('Unknown editing tool.');
  }
}
