import assert from 'node:assert/strict';
import { makeExportPlan, makeLayeredExportPlan, ExportPlanError } from './src/core/exportPlan.ts';
import { applyVisualEffects } from './src/core/visualEffects.ts';
import { adjustmentNames } from './src/core/model.ts';
import { canvasRatioLabel, exportQualities } from './src/core/exportQuality.ts';
const media = { id: 'm', uri: 'file:///app/a.mp4', type: 'video', name: 'a.mp4', duration: 9 };
const clip = (id, start, duration, sourceStart = 0) => ({ id, kind: 'video', mediaId: 'm', start, duration, sourceStart });
const project = items => ({ id: 'p', name: 'Test', media: [media], items, tracks: [] });
assert.deepEqual(makeExportPlan(project([clip('a', 0, 3), clip('b', 3, 2, 4)])), [
  { uri: media.uri, sourceStartMs: 0, sourceDurationMs: 3000, durationMs: 3000, speed: 1, volume: 1 },
  { uri: media.uri, sourceStartMs: 4000, sourceDurationMs: 2000, durationMs: 2000, speed: 1, volume: 1 },
]);
assert.equal(makeExportPlan(project([{ ...clip('a', 0, 2), speed: 2, volume: .5 }]))[0].sourceDurationMs, 4000);
for (const items of [[], [clip('a', 1, 3)], [clip('a', 0, 3), clip('b', 2, 2)], [clip('a', 0, 10)], [clip('a', 0, 3), { id: 't', kind: 'text', text: 'Title', start: 0, duration: 2, sourceStart: 0 }]]) {
  assert.throws(() => makeExportPlan(project(items)), ExportPlanError);
}
assert.throws(() => makeExportPlan(project([{ ...clip('a', 0, 3), reverse: true }])), ExportPlanError);
for (const platform of ['android', 'ios']) {
  const portrait = { ...project([clip('a', 0, 3)]), media: [{ ...media, width: 1080, height: 1920 }], sourceAspect: { width: 1080, height: 1920 } };
  assert.deepEqual([makeLayeredExportPlan(portrait, platform).width, makeLayeredExportPlan(portrait, platform).height], [1080, 1920]);
  const square = makeLayeredExportPlan({ ...portrait, aspect: { width: 1, height: 1 } }, platform);
  assert.equal(square.width, square.height);
  const odd = makeLayeredExportPlan({ ...portrait, aspect: { width: 1001, height: 751 } }, platform);
  assert.deepEqual([odd.width, odd.height], [1002, 752]);
  const crop = { x: 0.1, y: 0.2, width: 0.7, height: 0.7 };
  const cropped = makeLayeredExportPlan({ ...portrait, items: [{ ...portrait.items[0], transform: { crop } }] }, platform);
  assert.deepEqual(cropped.clips[0].crop, crop);
  const high = makeLayeredExportPlan(portrait, platform, exportQualities[4]);
  assert.deepEqual([high.width, high.height, high.frameRate], [2160, 3840, 60]);
  const custom = makeLayeredExportPlan({ ...portrait, aspect: { width: 1001, height: 751 } }, platform, exportQualities[4]);
  assert.deepEqual([custom.width, custom.height], [1002, 752]);
}
assert.equal(canvasRatioLabel(1080, 1920), '9:16');
const layered = { ...project([clip('a', 0, 5),
  { id: 't1', kind: 'text', text: 'First', start: 1, duration: 2, sourceStart: 0 },
  { id: 't2', kind: 'text', text: 'Second', start: 1.5, duration: 2, sourceStart: 0 },
  { id: 'o1', kind: 'overlay', mediaId: 'image', start: 2, duration: 2, sourceStart: 0 },
  { id: 'a1', kind: 'audio', mediaId: 'sound', start: .5, duration: 3, sourceStart: 0 },
]), media: [media, { id: 'image', uri: 'file:///app/image.png', type: 'image', name: 'image.png', duration: 4 }, { id: 'sound', uri: 'file:///app/sound.m4a', type: 'audio', name: 'sound.m4a', duration: 4 }] };
const composition = makeLayeredExportPlan(layered);
assert.equal(composition.durationMs, 5000);
assert.deepEqual(composition.layers.map(l => l.kind), ['text', 'text', 'image', 'audio']);
assert.equal(composition.layers[1].startMs, 1500);
for (const platform of ['android', 'ios']) {
  const backdrop = { type: 'image', mediaId: 'image' };
  const withBackdrop = makeLayeredExportPlan({ ...layered, background: backdrop }, platform);
  assert.equal(withBackdrop.backgroundImageUri, 'file:///app/image.png');
  assert.deepEqual(withBackdrop.layers, composition.layers);
  const singleClip = makeLayeredExportPlan({ ...layered, items: [layered.items[0]], background: backdrop, aspect: { width: 9, height: 16 } }, platform);
  assert.equal(singleClip.backgroundImageUri, withBackdrop.backgroundImageUri);
  assert.equal(singleClip.width / singleClip.height, 9 / 16);
  assert.equal(singleClip.clips.length, 1);
  for (const mediaId of ['m', 'missing']) {
    assert.throws(() => makeLayeredExportPlan({ ...layered, background: { ...backdrop, mediaId } }, platform), /readable local image/);
  }
}
const lateTitle = { id: 'late', kind: 'text', text: 'late', start: 4, duration: 2, sourceStart: 0 };
const longLayered = makeLayeredExportPlan({ ...layered, items: [...layered.items, lateTitle] });
assert.equal(longLayered.durationMs, 6000);
const imageOnly = makeLayeredExportPlan({ ...layered, items: layered.items.filter(item => item.id === 'o1') });
assert.deepEqual(imageOnly.clips, []);
assert.equal(imageOnly.layers[0].startMs, 2000);
const spacedClips = makeLayeredExportPlan(project([clip('a', 1, 3), clip('b', 5, 3, 2)]));
assert.deepEqual(spacedClips.clips.map(clip => clip.startMs), [1000, 5000]);
assert.equal(spacedClips.durationMs, 8000);
assert.throws(() => makeLayeredExportPlan({ ...layered, items: layered.items.map(i => i.id === 'o1' ? { ...i, reverse: true } : i) }), /cannot be exported/);
const gradedProject = applyVisualEffects(layered, undefined, { adjustments: { brightness: .4 } });
const gradedMain = applyVisualEffects(gradedProject, 'a', { adjustments: { brightness: .8 } });
const maskedOverlay = applyVisualEffects(gradedMain, 'o1', { mask: { shape: 'heart', size: .6, feather: .2 } });
for (const platform of ['android', 'ios']) {
  const rendered = makeLayeredExportPlan(maskedOverlay, platform);
  const brightnessIndex = adjustmentNames.indexOf('brightness');
  assert.equal(rendered.clips[0].visual.grade[brightnessIndex], 1);
  assert.equal(rendered.layers[2].visual.grade[brightnessIndex], .4);
  assert.deepEqual(rendered.layers[2].visual.mask, { shape: 7, size: .6, feather: .2 });
  assert.equal(rendered.layers[0].visual, undefined);
  const cleared = makeLayeredExportPlan(applyVisualEffects(maskedOverlay, 'o1', { clearMask: true }), platform);
  assert.equal(cleared.layers[2].visual.mask, undefined);
  const withBlur = makeLayeredExportPlan({ ...maskedOverlay, background: { type: 'blur', blur: .375 } }, platform);
  assert.equal(withBlur.backgroundBlur, .375);
  assert.equal(withBlur.backgroundImageUri, undefined);
  const animated = makeLayeredExportPlan({ ...layered, items: layered.items.map(item => item.id === 'o1'
    ? { ...item, keyframes: [{ time: 3.5, property: 'opacity', value: .15 }, { time: 2, property: 'opacity', value: 1 }] } : item) }, platform);
  assert.deepEqual(animated.layers[2].opacityPoints, [{ timeMs: 2000, value: 1 }, { timeMs: 3500, value: .15 }]);
  const styled = makeLayeredExportPlan({ ...maskedOverlay, items: maskedOverlay.items.map(item => item.id === 't1' ?
    { ...item, textStyle: { strokeWidth: 2, letterSpacing: 3, lineHeightRatio: 1.4, shadowRadius: 8 } } : item) }, platform);
  assert.equal(styled.layers[0].artwork.strokeWidth, 2);
  assert.equal(styled.layers[0].artwork.letterSpacing, 3);
  assert.equal(styled.layers[0].artwork.lineHeightRatio, 1.4);
  assert.equal(styled.layers[0].artwork.shadowRadius, 8);
  const transformed = makeLayeredExportPlan({ ...layered, items: layered.items.map(item => item.id === 'a' ?
    { ...item, transform: { warp: -15, scale: .75, position: { x: .25, y: .6 } } } : item) }, platform);
  assert.equal(transformed.clips[0].visual.warp, -15);
  assert.equal(transformed.clips[0].x, .25);
  assert.equal(transformed.clips[0].y, .6);
  assert.equal(transformed.clips[0].scale, .75);
}
console.log('Export plan validation checks passed');
