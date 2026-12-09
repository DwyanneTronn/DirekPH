import { useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import Animated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import { Edl, segDur, segStarts, snap, speedOf, totalDur } from '../../lib/edl';
import { C, F } from '../../lib/theme';
import { tap } from '../ui';

export type Selection = { kind: 'seg' | 'cap' | 'music'; id: string } | null;
export const ROW = { ruler: 22, video: 66, caption: 38, music: 30, gap: 6 };
export const MIN_PPS = 18, MAX_PPS = 320;
const HANDLE = 20;

type Props = {
  edl: Edl; tSV: SharedValue<number>; pps: number; width: number; selected: Selection;
  thumbs: Record<string, string>; boundaries: Record<string, number[]>; musicTitle: string | null;
  onScrubStart: () => void; onScrub: (t: number) => void; onScrubEnd: (t: number) => void; onZoom: (pps: number) => void; onSelect: (s: Selection) => void;
  onTrim: (segId: string, side: 'in' | 'out', sourceSec: number) => void;
  onReorder: (from: number, to: number) => void;
  onRetime: (capId: string, start: number, end: number) => void;
};

function SegBlock({ p, index, left, w, on }: { p: Props; index: number; left: number; w: number; on: boolean }) {
  const seg = p.edl.segments[index];
  const [dx, setDx] = useState(0);
  const dragging = dx !== 0;
  const select = useTapGesture({ runOnJS: true, onActivate: () => p.onSelect({ kind: 'seg', id: seg.id }) });
  const drag = usePanGesture({
    runOnJS: true, activateAfterLongPress: 350,
    onActivate: () => { tap(); p.onSelect({ kind: 'seg', id: seg.id }); },
    onUpdate: e => setDx(e.translationX || 0.0001),
    onDeactivate: e => {
      const starts = segStarts(p.edl);
      const center = starts[index] * p.pps + w / 2 + e.translationX;
      let target = 0;
      p.edl.segments.forEach((s, i) => { if (i !== index && starts[i] * p.pps + (segDur(s) * p.pps) / 2 < center) target++; });
      setDx(0);
      if (target !== index) { tap(); p.onReorder(index, target); }
    },
    onFinalize: () => setDx(0),
  });
  const both = useSimultaneousGestures(select, drag);
  const thumb = p.thumbs[seg.id];
  return (
    <GestureDetector gesture={both}>
      <View style={{ position: 'absolute', left: left + 1, width: Math.max(8, w - 2), height: ROW.video, borderRadius: 10, overflow: 'hidden',
        backgroundColor: C.sage, borderWidth: on ? 3 : 1.5, borderColor: on ? C.acc : C.ink, transform: [{ translateX: dx }], zIndex: dragging ? 20 : on ? 5 : 1, opacity: dragging ? 0.85 : 1 }}>
        {thumb ? <Image source={{ uri: thumb }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" /> : null}
        <View style={{ flex: 1, justifyContent: 'space-between', padding: 4 }}>
          <Text numberOfLines={1} style={{ fontFamily: F.sansBold, fontSize: 10, color: '#fff', textShadowColor: '#000', textShadowRadius: 3 }}>
            {index === 0 ? 'HOOK' : index + 1}{speedOf(seg) !== 1 ? `  ${speedOf(seg)}x` : ''}
          </Text>
          <Text style={{ fontFamily: F.sansMed, fontSize: 10, color: '#fff', textShadowColor: '#000', textShadowRadius: 3 }}>{segDur(seg).toFixed(1)}s</Text>
        </View>
      </View>
    </GestureDetector>
  );
}

function TrimHandle({ p, segId, side, x }: { p: Props; segId: string; side: 'in' | 'out'; x: number }) {
  const start = useRef(0);
  const last = useRef<number | null>(null);
  const seg = p.edl.segments.find(s => s.id === segId)!;
  const pan = usePanGesture({
    runOnJS: true, activeOffsetX: [-3, 3],
    onBegin: () => { start.current = side === 'in' ? seg.in_sec : seg.out_sec; last.current = null; },
    onUpdate: e => {
      const raw = start.current + (e.translationX / p.pps) * speedOf(seg);
      const s = snap(raw, p.boundaries[seg.clip_id] ?? []);
      if (s.snapped && last.current !== s.t) tap();                       // haptic tick on a word boundary
      last.current = s.snapped ? s.t : null;
      p.onTrim(segId, side, s.t);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View hitSlop={{ left: 10, right: 10 }} style={{ position: 'absolute', left: x - (side === 'in' ? 0 : HANDLE), top: 0, width: HANDLE, height: ROW.video, zIndex: 30,
        backgroundColor: C.acc, borderRadius: 6, borderWidth: 1.5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={side === 'in' ? 'Trim start' : 'Trim end'}>
        <View style={{ width: 3, height: 22, borderRadius: 2, backgroundColor: C.paper }} />
      </View>
    </GestureDetector>
  );
}

function CapBlock({ p, id }: { p: Props; id: string }) {
  const cap = p.edl.captions.find(c => c.id === id)!;
  const on = p.selected?.kind === 'cap' && p.selected.id === id;
  const select = useTapGesture({ runOnJS: true, onActivate: () => p.onSelect({ kind: 'cap', id }) });
  const left = cap.start_sec * p.pps, w = Math.max(14, (cap.end_sec - cap.start_sec) * p.pps);
  return (
    <>
      <GestureDetector gesture={select}>
        <View style={{ position: 'absolute', left, width: w, height: ROW.caption, borderRadius: 8, backgroundColor: cap.style_ref === 'hook' ? C.amber : C.sky,
          borderWidth: on ? 3 : 1.5, borderColor: on ? C.acc : C.ink, paddingHorizontal: 5, justifyContent: 'center', overflow: 'hidden' }}>
          <Text numberOfLines={1} style={{ fontFamily: F.sansBold, fontSize: 11, color: C.ink }}>{cap.text}</Text>
        </View>
      </GestureDetector>
      {on ? <CapHandle p={p} cap={cap} side="start" x={left} /> : null}
      {on ? <CapHandle p={p} cap={cap} side="end" x={left + w} /> : null}
    </>
  );
}

function CapHandle({ p, cap, side, x }: { p: Props; cap: Edl['captions'][number]; side: 'start' | 'end'; x: number }) {
  const start = useRef(0);
  const last = useRef<number | null>(null);
  const pan = usePanGesture({
    runOnJS: true, activeOffsetX: [-3, 3],
    onBegin: () => { start.current = side === 'start' ? cap.start_sec : cap.end_sec; last.current = null; },
    onUpdate: e => {
      const edges = [...segStarts(p.edl), totalDur(p.edl)];                   // snap to shot cuts
      const s = snap(start.current + e.translationX / p.pps, edges);
      if (s.snapped && last.current !== s.t) tap();
      last.current = s.snapped ? s.t : null;
      if (side === 'start') p.onRetime(cap.id, s.t, cap.end_sec); else p.onRetime(cap.id, cap.start_sec, s.t);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View hitSlop={{ left: 10, right: 10 }} style={{ position: 'absolute', left: x - (side === 'start' ? 0 : 14), width: 14, height: ROW.caption, zIndex: 30, backgroundColor: C.acc,
        borderRadius: 5, borderWidth: 1.5, borderColor: C.ink }} accessibilityLabel={side === 'start' ? 'Caption start' : 'Caption end'} />
    </GestureDetector>
  );
}

export function Tracks(p: Props) {
  const { edl, tSV, pps, width } = p;
  const total = totalDur(edl);
  const starts = segStarts(edl);
  const startT = useRef(0);
  const startPps = useRef(pps);
  const pan = usePanGesture({
    runOnJS: true, activeOffsetX: [-8, 8],
    onBegin: () => { startT.current = tSV.value; },
    onActivate: () => p.onScrubStart(),
    onUpdate: e => { const v = Math.min(Math.max(0, startT.current - e.translationX / pps), total); tSV.value = v; p.onScrub(v); },
    onDeactivate: () => p.onScrubEnd(tSV.value),
  });
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: width / 2 - tSV.value * pps }] }));
  const pinch = usePinchGesture({
    runOnJS: true,
    onBegin: () => { startPps.current = pps; },
    onUpdate: e => p.onZoom(Math.max(MIN_PPS, Math.min(MAX_PPS, startPps.current * e.scale))),
  });
  const gesture = useSimultaneousGestures(pan, pinch);
  const tick = pps >= 80 ? 1 : pps >= 40 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= total + 0.01; s += tick) ticks.push(s);
  const sel = p.selected;
  const selIndex = sel?.kind === 'seg' ? edl.segments.findIndex(s => s.id === sel.id) : -1;
  const height = ROW.ruler + ROW.video + ROW.caption + ROW.music + ROW.gap * 3;

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ height, width, overflow: 'hidden', backgroundColor: C.deep, borderRadius: 14, borderWidth: 1.5, borderColor: C.ink }}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: Math.max(total * pps, 1), height }, moving]}>
          {ticks.map(s => (
            <View key={s} style={{ position: 'absolute', left: s * pps, top: 0 }}>
              <View style={{ width: 1, height: 8, backgroundColor: C.dim }} />
              {Number.isInteger(s) && (s % (tick === 1 ? 1 : tick) === 0) ? <Text style={{ fontFamily: F.sansMed, fontSize: 9, color: C.dim, marginLeft: 2 }}>{s}s</Text> : null}
            </View>
          ))}
          <View style={{ position: 'absolute', top: ROW.ruler }}>
            {edl.segments.map((s, i) => <SegBlock key={s.id} p={p} index={i} left={starts[i] * pps} w={segDur(s) * pps} on={selIndex === i} />)}
          </View>
          {selIndex >= 0 ? (
            <View style={{ position: 'absolute', top: ROW.ruler, left: 0 }}>
              <TrimHandle key={`in-${edl.segments[selIndex].id}`} p={p} segId={edl.segments[selIndex].id} side="in" x={starts[selIndex] * pps} />
              <TrimHandle key={`out-${edl.segments[selIndex].id}`} p={p} segId={edl.segments[selIndex].id} side="out" x={(starts[selIndex] + segDur(edl.segments[selIndex])) * pps} />
            </View>
          ) : null}
          <View style={{ position: 'absolute', top: ROW.ruler + ROW.video + ROW.gap, left: 0 }}>
            {edl.captions.map(c => <CapBlock key={c.id} p={p} id={c.id} />)}
          </View>
          <View style={{ position: 'absolute', top: ROW.ruler + ROW.video + ROW.caption + ROW.gap * 2, left: 0, width: total * pps, height: ROW.music, borderRadius: 8,
            backgroundColor: edl.music ? C.amber : C.card, borderWidth: sel?.kind === 'music' ? 3 : 1.5, borderColor: sel?.kind === 'music' ? C.acc : C.ink, justifyContent: 'center', paddingHorizontal: 8 }}
            onTouchEnd={() => p.onSelect({ kind: 'music', id: 'music' })}>
            <Text style={{ fontFamily: F.sansMed, fontSize: 11, color: C.ink }}>{edl.music ? `♪ ${p.musicTitle ?? edl.music.track_id}` : 'No music. Tap to add'}</Text>
          </View>
        </Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', left: width / 2 - 1, top: 0, width: 2, height, backgroundColor: C.acc, zIndex: 50 }} />
      </View>
    </GestureDetector>
  );
}
