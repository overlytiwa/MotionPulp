import assert from 'node:assert/strict';
import { applyTool, parseSingleToolOutput } from './src/core/commands.ts';
import { detectAudioOnsets } from './src/core/beatDetection.ts';
import { makeLayeredExportPlan } from './src/core/exportPlan.ts';
import { addToLibrary, effectiveCanvas, insertFreezeFrame, insertVideo, newProject, reconcile } from './src/core/model.ts';

const wide = { id: 'wide', name: 'Wide', uri: 'file:///fixtures/wide.mp4', type: 'video', duration: 8, width: 640, height: 360 };
const tall = { id: 'tall', name: 'Tall', uri: 'file:///fixtures/tall.mp4', type: 'video', duration: 8, width: 360, height: 640 };
const imported = addToLibrary(newProject(), [wide, tall]);
assert.equal(imported.sourceAspect, undefined);
const started = insertVideo(imported, tall.id, 0);
assert.deepEqual(effectiveCanvas(insertVideo(started, wide.id, 0)), { width: 360, height: 640 });

const sourceClip = { id: 'video', mediaId: wide.id, kind: 'video', start: 0, sourceStart: .5, duration: 3, speed: 2, volume: .8 };
const audio = { id: 'audio', name: 'Extracted', uri: 'file:///fixtures/voice.m4a', type: 'audio', duration: 8 };
const edited = reconcile({ ...newProject(), media: [wide, audio], items: [sourceClip] });
assert.throws(() => parseSingleToolOutput('{"tool":"extractAudio","targetId":"video","mediaId":"audio"}'), /one validated editing tool/);
assert.throws(() => applyTool(edited, { tool: 'extractAudio', targetId: 'video' }), /extracted audio file/);
const extracted = applyTool(edited, { tool: 'extractAudio', targetId: 'video', mediaId: 'audio' });
assert.equal(extracted.items.find(item => item.id === 'video').volume, 0);
const extractedClip = extracted.items.find(item => item.kind === 'audio');
assert.deepEqual([extractedClip.mediaId, extractedClip.start, extractedClip.sourceStart, extractedClip.duration, extractedClip.speed], ['audio', 0, .5, 3, 2]);
const loweredLinked = applyTool(edited, { tool: 'volume', targetId: sourceClip.id, value: .33 });
assert.equal(loweredLinked.items.length, edited.items.length);
assert.equal(loweredLinked.items[0].mediaId, sourceClip.mediaId);
assert.equal(makeLayeredExportPlan(loweredLinked).clips[0].volume, .33);
const loweredIndependent = applyTool(extracted, { tool: 'volume', targetId: extractedClip.id, value: .61 });
const independentPlan = makeLayeredExportPlan(loweredIndependent);
assert.equal(independentPlan.clips[0].volume, 0);
assert.equal(independentPlan.layers[0].volume, .61);
assert.equal(independentPlan.layers[0].sourceStartMs, 500);

const held = { ...wide, id: 'still', uri: 'file:///fixtures/still.mp4', name: 'Freeze frame', duration: 3 };
const frozen = insertFreezeFrame(edited, sourceClip, 1.5, held).project.items.filter(clip => clip.kind === 'video').sort((a, b) => a.start - b.start);
assert.deepEqual(frozen.map(clip => [clip.mediaId, clip.start, clip.sourceStart, clip.duration]), [
  ['wide', 0, .5, 1.5], ['still', 1.5, 0, 3], ['wide', 4.5, 3.5, 1.5],
]);
assert.equal(frozen[1].volume, 0);

const amplitudes = Array.from({ length: 70 }, (_, i) => [6, 21, 37, 54].includes(i) ? .82 : .011);
assert.deepEqual(detectAudioOnsets(amplitudes, .064), [6, 21, 37, 54].map(i => (i + .5) * .064));
assert.deepEqual(detectAudioOnsets(Array(50).fill(0), .064), []);

const transformed = makeLayeredExportPlan({ ...edited, background: { type: 'color', color: '#234567' }, items: [{ ...sourceClip, opacity: .4, transform: { rotation: 90, mirrorX: true } }] });
assert.equal(transformed.backgroundColor, '#234567');
assert.equal(transformed.clips[0].opacity, .4);
assert.equal(transformed.clips[0].rotation, 90);
assert.equal(transformed.clips[0].mirrorX, true);

console.log('Editor regression checks passed');
