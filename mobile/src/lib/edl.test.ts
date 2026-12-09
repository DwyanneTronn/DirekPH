// Run: node --test src/lib/edl.test.ts   (Node 22.6+ runs TypeScript directly)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as E from './edl.ts';

const base = (): E.Edl => ({
  edl_version: 1, canvas: { width: 1080, height: 1920, fps: 30 }, grade: 'none',
  segments: [
    { id: 'a', clip_id: 'c1', in_sec: 0, out_sec: 4, role: 'hook' },
    { id: 'b', clip_id: 'c2', in_sec: 2, out_sec: 6 },
    { id: 'c', clip_id: 'c1', in_sec: 5, out_sec: 8 },
  ],
  captions: [
    { id: 'k1', start_sec: 0.5, end_sec: 2, text: 'hello golf', style_ref: 'hook' },
    { id: 'k2', start_sec: 4.5, end_sec: 6, text: 'nice swing' },
    { id: 'k3', start_sec: 8.5, end_sec: 10, text: 'bye' },
  ],
});
const DUR = { c1: 10, c2: 8 };
const eq = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('durations include speed', () => {
  const e = base(); eq(E.totalDur(e), 11);
  eq(E.totalDur(E.setSpeed(e, 'b', 2)), 9);
  eq(E.totalDur(E.setSpeed(e, 'b', 0.5)), 15);
  eq(E.speedOf({ ...e.segments[0], speed: 9 } as E.Segment), 9);        // validate() rejects out-of-range, setSpeed clamps
  eq(E.setSpeed(e, 'b', 9).segments[1].speed!, 2);
});

test('locate maps timeline time to source time (with speed)', () => {
  const e = E.setSpeed(base(), 'b', 2);
  const at = E.locate(e, 5);                       // a lasts 4, b lasts 2 -> t=5 is 1s into b = 2s of source
  assert.equal(at.index, 1); eq(at.sourceSec, 2 + 2);
  assert.equal(E.locate(e, 999).index, 2);
});

test('split keeps the timeline and captions exactly the same', () => {
  const e = base(), s = E.splitAt(e, 2);
  assert.equal(s.segments.length, 4); eq(E.totalDur(s), 11);
  assert.deepEqual(s.captions, e.captions);
  eq(s.segments[0].out_sec, 2); eq(s.segments[1].in_sec, 2);
  assert.equal(s.segments[1].role, 'body');
  assert.equal(E.splitAt(e, 0.1).segments.length, 3);                    // too close to an edge: no-op
});

test('delete removes the shot, its captions, and ripples the rest', () => {
  const e = E.deleteSegment(base(), 'b');
  eq(E.totalDur(e), 7);
  assert.deepEqual(e.captions.map(c => c.id), ['k1', 'k3']);             // k2 lived on b
  eq(e.captions[1].start_sec, 8.5 - 4);
  assert.equal(E.deleteSegment(E.deleteSegment(e, 'c'), 'a').segments.length, 1);   // never empties the edit
});

test('trim changes length and keeps captions on their shot', () => {
  const e = E.trimSegment(base(), 'a', 'out', 2, DUR);
  eq(E.totalDur(e), 9); eq(e.segments[0].out_sec, 2);
  eq(e.captions.find(c => c.id === 'k2')!.start_sec, 4.5 - 2);          // later shots shifted left by 2s
  const clamped = E.trimSegment(base(), 'a', 'out', 99, DUR);
  eq(clamped.segments[0].out_sec, 10);                                   // cannot run past the clip
  const tiny = E.trimSegment(base(), 'a', 'out', 0.01, DUR);
  eq(tiny.segments[0].out_sec - tiny.segments[0].in_sec, E.MIN_SEG);     // minimum length
  assert.deepEqual(E.validate(tiny, DUR), []);
});

test('reorder moves a shot and its captions with it; first shot becomes the hook', () => {
  const e = E.moveSegment(base(), 2, 0);                                  // c to the front
  assert.deepEqual(e.segments.map(s => s.id), ['c', 'a', 'b']);
  assert.equal(e.segments[0].role, 'hook'); assert.equal(e.segments[1].role, 'body');
  eq(E.totalDur(e), 11);
  const k3 = e.captions.find(c => c.id === 'k3');                         // k3 was after the end; mapped with last segment
  assert.ok(!k3 || k3.start_sec >= 0);
  const k1 = e.captions.find(c => c.id === 'k1')!;                        // k1 lived on a, which now starts at 3
  eq(k1.start_sec, 3 + 0.5);
  assert.deepEqual(E.moveSegment(base(), 1, 1), base());
});

test('duplicate adds a copy right after and shifts later captions', () => {
  const e = E.duplicateSegment(base(), 'a');
  assert.equal(e.segments.length, 4); eq(E.totalDur(e), 15);
  assert.equal(e.segments[1].clip_id, 'c1'); assert.notEqual(e.segments[1].id, 'a');
  eq(e.captions.find(c => c.id === 'k2')!.start_sec, 4.5 + 4);
});

test('speed change rescales the captions on that shot', () => {
  const e = E.setSpeed(base(), 'a', 2);                                   // a: 4s -> 2s
  eq(e.captions.find(c => c.id === 'k1')!.start_sec, 0.25);
  eq(e.captions.find(c => c.id === 'k2')!.start_sec, 4.5 - 2);
});

test('caption edit, retime, add, delete, emphasis', () => {
  let e = E.setCaptionText(base(), 'k2', 'great drive');
  assert.equal(e.captions.find(c => c.id === 'k2')!.text, 'great drive');
  e = E.toggleEmphasis(e, 'k2', 'drive');
  assert.deepEqual(e.captions.find(c => c.id === 'k2')!.emphasis_words, ['drive']);
  e = E.setCaptionText(e, 'k2', 'great swing');                           // emphasised word removed from the text
  assert.deepEqual(e.captions.find(c => c.id === 'k2')!.emphasis_words, []);
  e = E.toggleEmphasis(E.toggleEmphasis(e, 'k2', 'great'), 'k2', 'GREAT');
  assert.deepEqual(e.captions.find(c => c.id === 'k2')!.emphasis_words, []);
  e = E.retimeCaption(e, 'k1', 1, 1.05);
  eq(e.captions.find(c => c.id === 'k1')!.end_sec - e.captions.find(c => c.id === 'k1')!.start_sec, E.MIN_CAPTION);
  e = E.retimeCaption(e, 'k3', 10, 999); eq(e.captions.find(c => c.id === 'k3')!.end_sec, 11);
  e = E.addCaption(e, 3); assert.equal(e.captions.length, 4);
  assert.deepEqual(e.captions.map(c => c.start_sec), [...e.captions.map(c => c.start_sec)].sort((a, b) => a - b));
  e = E.deleteCaption(e, 'k1'); assert.ok(!e.captions.some(c => c.id === 'k1'));
  assert.deepEqual(E.validate(e, DUR), []);
});

test('replace hook swaps the opening shot and its caption', () => {
  const e = E.replaceHook(base(), { clip_id: 'c2', in_sec: 6, out_sec: 8, caption: 'wait for it' });
  assert.equal(e.segments[0].clip_id, 'c2'); assert.equal(e.segments[0].role, 'hook');
  assert.equal(e.captions[0].text, 'wait for it'); assert.equal(e.captions[0].style_ref, 'hook');
  assert.equal(e.captions.filter(c => c.style_ref === 'hook').length, 1);
  eq(E.totalDur(e), 2 + 4 + 3);
  assert.deepEqual(E.validate(e, DUR), []);
});

test('music', () => {
  let e = E.setMusic(base(), 'chill_lofi'); assert.equal(e.music?.track_id, 'chill_lofi'); assert.equal(e.music?.duck_under_speech, true);
  e = E.setMusicVolume(e, -999); assert.equal(e.music?.volume_db, -40);
  e = E.setDuck(e, false); assert.equal(e.music?.duck_under_speech, false);
  assert.equal(E.setMusic(e, null).music, null);
  assert.equal(E.setMusicVolume(base(), -5).music, undefined);
});

test('snapping to word boundaries within 0.15s', () => {
  const b = E.wordBoundaries([{ start: 1, end: 3, text: 'one two three four' }]);   // 1, 1.5, 2, 2.5, 3
  assert.deepEqual(b, [1, 1.5, 2, 2.5, 3]);
  assert.deepEqual(E.snap(1.58, b), { t: 1.5, snapped: true });
  assert.deepEqual(E.snap(1.7, b), { t: 1.7, snapped: false });
  assert.deepEqual(E.snap(2.14, b), { t: 2, snapped: true });
  assert.deepEqual(E.snap(2.2, b), { t: 2.2, snapped: false });
});

test('undo/redo: 30+ steps, redo cleared by a new edit, slider drags collapse', () => {
  const h = new E.History(0);
  for (let i = 1; i <= 40; i++) h.push(i, null, i * 1000);
  assert.equal(h.present, 40);
  let back = 0; while (h.canUndo) { h.undo(); back++; }
  assert.ok(back >= 30, `only ${back} undo steps`);
  assert.equal(h.present, 40 - back);
  h.redo(); h.redo(); assert.equal(h.present, 40 - back + 2);
  h.push(999, null, 99999); assert.equal(h.canRedo, false);
  const d = new E.History('x');
  d.push('a', 'vol', 1000); d.push('b', 'vol', 1100); d.push('c', 'vol', 1200);   // one drag
  d.undo(); assert.equal(d.present, 'x');
});

test('every edit keeps the EDL valid', () => {
  let e = base();
  const steps: ((x: E.Edl) => E.Edl)[] = [
    x => E.splitAt(x, 3), x => E.duplicateSegment(x, 'b'), x => E.moveSegment(x, 0, 2), x => E.setSpeed(x, 'c', 1.5),
    x => E.trimSegment(x, 'a', 'in', 1, DUR), x => E.deleteSegment(x, 'b'), x => E.splitAt(x, 1), x => E.deleteSegment(x, x.segments[1].id),
  ];
  for (const f of steps) { e = f(e); assert.deepEqual(E.validate(e, DUR), [], JSON.stringify(e.segments.map(s => s.id))); }
});
