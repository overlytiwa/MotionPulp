import assert from 'node:assert/strict';
import { newProject, reconcile, split, trim, moveItem, insertVideo, snappedMoveDelta, reorderTrack, addToLibrary, effectiveCanvas } from './src/core/model.ts';
const p = newProject('Stack');
p.items = [
  { id: 'a', kind: 'text', text: 'A', start: 2, duration: 4, sourceStart: 0 },
  { id: 'b', kind: 'text', text: 'B', start: 3, duration: 3, sourceStart: 0 },
  { id: 'c', kind: 'text', text: 'C', start: 8, duration: 2, sourceStart: 0 },
];
const layered = reconcile(p);
assert.equal(layered.tracks.length, 2);
assert.notEqual(layered.items[0].trackId, layered.items[1].trackId);
assert.equal(layered.items[0].trackId, layered.items[2].trackId);
assert.equal(split(layered, 'a', 4).items.length, 4);
assert.equal(trim(layered, 'a', 'end', -1).items[0].duration, 3);
assert.equal(moveItem(layered, 'b', 3).items.find(i => i.id === 'b').start, 6);
const sequence = newProject('Sequence');
sequence.media = [{ id: 'm', uri: 'file:///a.mp4', type: 'video', name: 'a', duration: 3 }];
const one = insertVideo(sequence, 'm', 0);
const two = insertVideo(one, 'm', 3);
assert.deepEqual(two.items.map(i => i.start), [0, 3]);
const shortened = trim(two, two.items[0].id, 'end', -1);
assert.deepEqual(shortened.items.map(i => i.start), [0, 2]);
const reordered = moveItem(two, two.items[0].id, 4);
assert.deepEqual(reordered.items.map(i => i.start), [3, 0]);
assert.equal(snappedMoveDelta(layered, 'b', 2.86), 3);
const portrait = { ...sequence.media[0], width: 1080, height: 1920 };
const landscape = { ...portrait, id: 'w', width: 1920, height: 1080 };
const locked = insertVideo(addToLibrary(newProject(), [portrait]), portrait.id, 0);
const second = insertVideo(addToLibrary(locked, [landscape]), landscape.id, 0);
assert.deepEqual(effectiveCanvas(second), { width: 1080, height: 1920 });
const reopened = JSON.parse(JSON.stringify({ ...second, aspect: { width: 4, height: 5 } }));
assert.deepEqual(effectiveCanvas(reopened), { width: 4, height: 5 });
const stacked = reconcile({ ...layered, items: [...layered.items,
  { id: 'ov1', kind: 'overlay', start: 1, duration: 4, sourceStart: 0 },
  { id: 'ov2', kind: 'overlay', start: 2, duration: 4, sourceStart: 0 },
  { id: 'sound1', kind: 'audio', start: 1, duration: 5, sourceStart: 0 },
  { id: 'sound2', kind: 'audio', start: 2, duration: 5, sourceStart: 0 },
] });
assert.equal(stacked.tracks.filter(t => t.kind === 'text').length, 2);
assert.equal(stacked.tracks.filter(t => t.kind === 'overlay').length, 2);
assert.equal(stacked.tracks.filter(t => t.kind === 'audio').length, 2);
const movedTrack = reconcile(reorderTrack(stacked, stacked.tracks[1].id, -1));
assert.equal(movedTrack.tracks[0].id, stacked.tracks[1].id);
assert.equal(reconcile({ ...stacked, items: stacked.items.filter(i => i.id !== 'ov2') }).tracks.filter(t => t.kind === 'overlay').length, 1);
console.log('Core timeline checks passed');
