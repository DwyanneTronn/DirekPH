import { useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { Edl, segDur, segStarts, snap, speedOf, totalDur } from '../../lib/edl';
import { C, F } from '../../lib/theme';
import { tap } from '../ui';

export type Selection = { kind: 'seg' | 'cap' | 'music' | 'ov' | 'vo'; id: string } | null;
export const ROW = { ruler: 22, video: 66, caption: 34, overlay: 34, voice: 30, music: 30, gap: 5 };
export const MIN_PPS = 18, MAX_PPS = 320;
const HANDLE = 20;

type Props = {
  edl: Edl; tSV: SharedValue<number>; pps: number; width: number; selected: Selection;
  thumbs: Record<string, string>; boundaries: Record<string, number[]>; musicTitle: string | null;
  onScrubStart: () => void; onScrub: (t: number) => void; onScrubEnd: (t: number) => void; onZoom: (pps: number) => void; onSelect: (s: Selection) => void;
  onTrim: (segId: string, side: 'in' | 'out', sourceSec: number) => void;
  onReorder: (from: number, to: number) => void;
  onRetime: (kind: 'cap' | 'ov' | 'vo', id: string, start: number, end: number) => void;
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
  const badges = [index === 0 ? 'HOOK' : String(index + 1), speedOf(seg) !== 1 ? `${speedOf(seg)}x` : '', seg.volume === 0 ? 'muted' : '', seg.crop_end ? 'motion' : '', seg.grade ?? ''].filter(Boolean).join(' · ');
  return (
    <GestureDetector gesture={both}>
      <View style={{ position: 'absolute', left: left + 1, width: Math.max(8, w - 2), height: ROW.video, borderRadius: 10, overflow: 'hidden',
        backgroundColor: C.sage, borderWidth: on ? 3 : 1.5, borderColor: on ? C.acc : C.ink, transform: [{ translateX: dx }], zIndex: dragging ? 20 : on ? 5 : 1, opacity: dragging ? 0.85 : 1 }}>
        {thumb ? <Image source={{ uri: thumb }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" /> : null}
        <View style={{ flex: 1, justifyContent: 'space-between', padding: 4 }}>
          <Text numberOfLines={1} style={{ fontFamily: F.sansBold, fontSize: 10, color: '#fff', textShadowColor: '#000', textShadowRadius: 3 }}>{badges}</Text>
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

/** One block on a timed row (caption, text/sticker overlay or voice-over). Selected blocks get drag handles on both edges. */
function Timed({ p, kind, id, start, end, label, bg, height, fixedLength }: {
  p: Props; kind: 'cap' | 'ov' | 'vo'; id: string; start: number; end: number; label: string; bg: string; height: number; fixedLength?: boolean;
}) {
  const on = p.selected?.kind === kind && p.selected.id === id;
  const select = useTapGesture({ runOnJS: true, onActivate: () => p.onSelect({ kind, id }) });
  const left = start * p.pps, w = Math.max(14, (end - start) * p.pps);
  return (
    <>
      <GestureDetector gesture={select}>
        <View style={{ position: 'absolute', left, width: w, height, borderRadius: 8, backgroundColor: bg, borderWidth: on ? 3 : 1.5, borderColor: on ? C.acc : C.ink,
          paddingHorizontal: 5, justifyContent: 'center', overflow: 'hidden' }}>
          <Text numberOfLines={1} style={{ fontFamily: F.sansBold, fontSize: 11, color: C.ink }}>{label}</Text>
        </View>
      </GestureDetector>
      {on ? <Edge p={p} kind={kind} id={id} start={start} end={end} side="start" x={left} h={height} fixedLength={fixedLength} /> : null}
      {on && !fixedLength ? <Edge p={p} kind={kind} id={id} start={start} end={end} side="end" x={left + w} h={height} /> : null}
    </>
  );
}

function Edge({ p, kind, id, start, end, side, x, h, fixedLength }: { p: Props; kind: 'cap' | 'ov' | 'vo'; id: string; start: number; end: number; side: 'start' | 'end'; x: number; h: number; fixedLength?: boolean }) {
  const origin = useRef(0);
  const last = useRef<number | null>(null);
  const pan = usePanGesture({
    runOnJS: true, activeOffsetX: [-3, 3],
    onBegin: () => { origin.current = side === 'start' ? start : end; last.current = null; },
    onUpdate: e => {
      const edges = [...segStarts(p.edl), totalDur(p.edl)];                   // snap to shot cuts
      const s = snap(origin.current + e.translationX / p.pps, edges);
      if (s.snapped && last.current !== s.t) tap();
      last.current = s.snapped ? s.t : null;
      if (fixedLength) p.onRetime(kind, id, s.t, s.t + (end - start));        // voice-over: the whole recording slides
      else if (side === 'start') p.onRetime(kind, id, s.t, end); else p.onRetime(kind, id, start, s.t);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View hitSlop={{ left: 10, right: 10 }} style={{ position: 'absolute', left: x - (side === 'start' ? 0 : 14), width: 14, height: h, zIndex: 30, backgroundColor: C.acc,
        borderRadius: 5, borderWidth: 1.5, borderColor: C.ink }} accessibilityLabel={`${kind} ${side}`} />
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
  const y = { video: ROW.ruler, cap: ROW.ruler + ROW.video + ROW.gap };
  const yOv = y.cap + ROW.caption + ROW.gap, yVo = yOv + ROW.overlay + ROW.gap, yMu = yVo + ROW.voice + ROW.gap;
  const height = yMu + ROW.music + ROW.gap;

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ height, width, overflow: 'hidden', backgroundColor: C.deep, borderRadius: 14, borderWidth: 1.5, borderColor: C.ink }}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: Math.max(total * pps, 1), height }, moving]}>
          {ticks.map(s => (
            <View key={s} style={{ position: 'absolute', left: s * pps, top: 0 }}>
              <View style={{ width: 1, height: 8, backgroundColor: C.dim }} />
              {Number.isInteger(s) ? <Text style={{ fontFamily: F.sansMed, fontSize: 9, color: C.dim, marginLeft: 2 }}>{s}s</Text> : null}
            </View>
          ))}
          <View style={{ position: 'absolute', top: y.video }}>
            {edl.segments.map((s, i) => <SegBlock key={s.id} p={p} index={i} left={starts[i] * pps} w={segDur(s) * pps} on={selIndex === i} />)}
          </View>
          {selIndex >= 0 ? (
            <View style={{ position: 'absolute', top: y.video, left: 0 }}>
              <TrimHandle key={`in-${edl.segments[selIndex].id}`} p={p} segId={edl.segments[selIndex].id} side="in" x={starts[selIndex] * pps} />
              <TrimHandle key={`out-${edl.segments[selIndex].id}`} p={p} segId={edl.segments[selIndex].id} side="out" x={(starts[selIndex] + segDur(edl.segments[selIndex])) * pps} />
            </View>
          ) : null}
          <View style={{ position: 'absolute', top: y.cap, left: 0 }}>
            {edl.captions.map(c => <Timed key={c.id} p={p} kind="cap" id={c.id} start={c.start_sec} end={c.end_sec} label={c.text} bg={c.style_ref === 'hook' ? C.amber : C.sky} height={ROW.caption} />)}
          </View>
          <View style={{ position: 'absolute', top: yOv, left: 0 }}>
            {(edl.overlays ?? []).filter(o => o.id).map(o => <Timed key={o.id} p={p} kind="ov" id={o.id!} start={o.start_sec} end={o.end_sec} label={`${o.type === 'sticker' ? '' : 'T '}${o.content}`} bg="#f3c6e0" height={ROW.overlay} />)}
          </View>
          <View style={{ position: 'absolute', top: yVo, left: 0 }}>
            {(edl.voiceovers ?? []).map((v, i) => <Timed key={v.id} p={p} kind="vo" id={v.id} start={v.start_sec} end={v.start_sec + v.duration_sec} label={`Voice ${i + 1}`} bg="#cfe9c9" height={ROW.voice} fixedLength />)}
          </View>
          <View style={{ position: 'absolute', top: yMu, left: 0, width: total * pps, height: ROW.music, borderRadius: 8,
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
