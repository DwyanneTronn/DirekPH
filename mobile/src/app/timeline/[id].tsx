import * as VideoThumbnails from 'expo-video-thumbnails';
import { router, useLocalSearchParams } from 'expo-router';
import { VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Text, useWindowDimensions, View, Pressable } from 'react-native';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaptionText } from '../../components/controls';
import { AudioPanel, EditPanel, FilterPanel, StickerPanel, T, TextPanel, Tool } from '../../components/timeline/Panels';
import { FONT_NAME } from '../../lib/fonts';
import { PhoneFrame } from '../../components/PhoneFrame';
import { MAX_PPS, MIN_PPS, Selection, Tracks } from '../../components/timeline/Tracks';
import { usePreview } from '../../components/timeline/usePreview';
import { Button, C, Chip, Err, F, P, Row, tap } from '../../components/ui';
import {
  askCaptions, askHookOptions, askPreview, EdlVersion, exportEdl, getDraft, getProfile, getTranscripts, listEdlVersions, listProfiles, saveDraft, uploadVoiceover,
} from '../../lib/brand';
import { BrandCfg, DEFAULT_CFG } from '../../lib/brandLogic';
import { friendlyError, getProject, listClips, signedUrl, watchJob } from '../../lib/data';
import * as E from '../../lib/edl';
import { TRACKS } from '../../lib/music';

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export default function Timeline() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [edl, setEdl] = useState<E.Edl | null>(null);
  const [baseVersion, setBaseVersion] = useState<number | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [clipDur, setClipDur] = useState<E.ClipDurations>({});
  const [transcripts, setTranscripts] = useState<Record<string, E.TranscriptSeg[]>>({});
  const [brand, setBrand] = useState<BrandCfg>(DEFAULT_CFG);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Selection>(null);
  const [pps, setPps] = useState(64);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [err, setErr] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [hooks, setHooks] = useState<E.HookOption[] | null>(null);
  const [tool, setTool] = useState<Tool>('edit');
  const [recording, setRecording] = useState<{ startT: number } | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const videoRef = useRef<VideoView>(null);
  const failedHash = useRef<string | null>(null);
  const [, bump] = useState(0);
  const hist = useRef<E.History<E.Edl> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const stopJob = useRef<(() => void) | null>(null);

  const blank: E.Edl = useMemo(() => ({ edl_version: 1, canvas: { width: 1080, height: 1920, fps: 30 }, segments: [], captions: [], grade: 'none' }), []);
  const cur = edl ?? blank;
  const [preview, setPreview] = useState<{ hash: string; url: string } | null>(null);
  const hash = useMemo(() => JSON.stringify([cur.segments, cur.captions, cur.music, cur.grade, cur.overlays, cur.voiceovers]), [cur]);
  const fresh = preview?.hash === hash;
  const pv = usePreview(cur, urls, preview?.url ?? null, fresh);
  const resync = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settle = () => { if (resync.current) clearTimeout(resync.current); resync.current = setTimeout(() => pv.onEdited(), 150); };

  // ---------------------------------------------------------------- load
  useEffect(() => {
    (async () => {
      try {
        const [project, versions, draft, clips, tr] = await Promise.all([getProject(id), listEdlVersions(id), getDraft(id), listClips(id), getTranscripts(id)]);
        const latest: EdlVersion | undefined = versions[versions.length - 1];
        const useDraft = draft && (!latest || draft.base_version === null || draft.base_version >= latest.version);
        const raw = (useDraft ? draft!.edl : latest?.edl) ?? null;
        if (!raw) { setMissing(true); return; }
        const start = E.withIds(raw);
        hist.current = new E.History(start);
        setEdl(start); setBaseVersion(latest?.version ?? null); setTranscripts(tr);
        setClipDur(Object.fromEntries(clips.map(c => [c.id, Number(c.duration_sec)])));
        const signed: Record<string, string> = {};
        await Promise.all(clips.map(async c => { signed[c.id] = await signedUrl('raw-clips', c.storage_path, 7200); }));
        setUrls(signed);
        const profiles = project.brand_profile_id ? [await getProfile(project.brand_profile_id).catch(() => null)] : await listProfiles().then(ps => [ps.find(p => p.is_default) ?? ps[0]]);
        if (profiles[0]) setBrand(profiles[0].config);
      } catch (e) { setErr(friendlyError(e)); }
    })();
    return () => { stopJob.current?.(); };
  }, [id]);

  // first frame once the clips are ready
  const ready = edl && Object.keys(urls).length > 0;
  const askedFirst = useRef(false);
  useEffect(() => { if (ready && !askedFirst.current) { askedFirst.current = true; pv.finishSeek(0); } }, [ready]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the preview current: a moment after you stop editing, Direk rebuilds it so Play always sounds like your edit.
  useEffect(() => {
    if (!ready || fresh || working || recording || failedHash.current === hash) return;
    const timer = setTimeout(() => makePreview(false), preview ? 2200 : 400);
    return () => clearTimeout(timer);
  }, [ready, fresh, hash, working, recording]);                           // eslint-disable-line react-hooks/exhaustive-deps

  // thumbnails: one per segment, made lazily from the signed URL
  useEffect(() => {
    if (!edl) return;
    let cancelled = false;
    (async () => {
      for (const s of edl.segments) {
        const key = s.id;
        if (thumbs[key] || !urls[s.clip_id]) continue;
        try {
          const r = await VideoThumbnails.getThumbnailAsync(urls[s.clip_id], { time: Math.round(s.in_sec * 1000), quality: 0.3 });
          if (cancelled) return;
          setThumbs(t => ({ ...t, [key]: r.uri }));
        } catch { /* a missing thumbnail just shows the colour block */ }
      }
    })();
    return () => { cancelled = true; };
  }, [edl?.segments.map(s => `${s.id}:${Math.round(s.in_sec)}`).join(','), urls]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- editing (every change goes through commit so undo/redo works)
  const flush = useCallback(async () => {
    if (!dirty.current || !hist.current) return;
    dirty.current = false; setSaveState('saving');
    try { await saveDraft(id, hist.current.present, baseVersion); setSaveState('saved'); } catch { dirty.current = true; setSaveState('unsaved'); }
  }, [id, baseVersion]);

  const commit = useCallback((next: E.Edl, key: string | null = null) => {
    if (!hist.current || next === hist.current.present) return;
    hist.current.push(next, key);
    setEdl(next); bump(n => n + 1);
    dirty.current = true; setSaveState('unsaved');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 3000);                         // autosave a few seconds after the last change
    pv.pause(); settle();
  }, [flush, pv]);                                                       // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); flush(); }, [flush]);

  const undo = () => { if (!hist.current) return; const e = hist.current.undo(); setEdl(e); bump(n => n + 1); dirty.current = true; setSaveState('unsaved'); saveTimer.current = setTimeout(flush, 3000); settle(); };
  const redo = () => { if (!hist.current) return; const e = hist.current.redo(); setEdl(e); bump(n => n + 1); dirty.current = true; setSaveState('unsaved'); saveTimer.current = setTimeout(flush, 3000); settle(); };

  const boundaries = useMemo(() => Object.fromEntries(Object.entries(transcripts).map(([k, v]) => [k, E.wordBoundaries(v)])), [transcripts]);
  const musicTitle = cur.music ? TRACKS.find(x => x.id === cur.music!.track_id)?.title ?? cur.music.track_id : null;

  const selSeg = selected?.kind === 'seg' ? cur.segments.find(s => s.id === selected.id) : undefined;
  const selCap = selected?.kind === 'cap' ? cur.captions.find(c => c.id === selected.id) : undefined;
  const selOv = selected?.kind === 'ov' ? (cur.overlays ?? []).find(o => o.id === selected.id) : undefined;

  // ---------------------------------------------------------------- background jobs (hook options, new captions)
  function runJob(label: string, start: () => Promise<{ id: string }>, done: (result: any) => void, onFail?: () => void) {
    setErr(null); setWorking(label);
    start().then(job => {
      stopJob.current?.();
      stopJob.current = watchJob(job.id, j => {
        if (j.status === 'failed') { stopJob.current?.(); setWorking(null); onFail?.(); setErr(j.error || 'That did not work. Try again.'); }
        if (j.status === 'done') { stopJob.current?.(); setWorking(null); done(j.result); }
      });
    }).catch(e => { setWorking(null); onFail?.(); setErr(friendlyError(e)); });
  }

  /** Make a small render of the current cut so Play shows and sounds exactly like the result. */
  function makePreview(thenPlay: boolean) {
    const snapshot = hist.current!.present;
    const snapHash = JSON.stringify([snapshot.segments, snapshot.captions, snapshot.music, snapshot.grade, snapshot.overlays, snapshot.voiceovers]);
    runJob('Preparing preview…', () => askPreview(id, snapshot), async r => {
      try {
        const url = await signedUrl('renders', r?.preview_path, 7200);
        if (thenPlay) pv.queuePlay();
        setPreview({ hash: snapHash, url });
      } catch (e) { failedHash.current = snapHash; setErr(friendlyError(e)); }
    }, () => { failedHash.current = snapHash; });
  }

  async function doExport() {
    if (!edl) return;
    const problems = E.validate(edl, clipDur);
    if (problems.length) { setErr(`Fix this first: ${problems[0]}`); return; }
    setWorking('Saving your edit…');
    try { if (saveTimer.current) clearTimeout(saveTimer.current); await flush(); await exportEdl(id, edl); router.replace(`/processing/${id}`); }
    catch (e) { setWorking(null); setErr(friendlyError(e)); }
  }

  // ---------------------------------------------------------------- voice-over (records while the preview plays silently)
  const recStart = useRef(0);
  async function startVoice() {
    setErr(null);
    if (!fresh || !preview) { setErr('The preview is still updating. Try again in a few seconds.'); return; }
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) { setErr('Allow the microphone for Direk in Settings to record a voice-over.'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      pv.player.muted = true;
      if (!pv.play()) { await recorder.stop(); setErr('The preview is still updating. Try again in a few seconds.'); return; }
      recStart.current = Date.now();
      setRecording({ startT: pv.tRef.current });
    } catch (e) { setRecording(null); setErr(`Could not start recording: ${friendlyError(e)}`); }
  }
  async function stopVoice() {
    const rec = recording;
    if (!rec) return;
    setRecording(null); setWorking('Saving voice-over…');
    try {
      const secs = (Date.now() - recStart.current) / 1000;
      await recorder.stop();
      pv.pause(); pv.player.muted = false;
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (!recorder.uri || secs < 0.4) { setWorking(null); setErr('That recording was too short.'); return; }
      const path = await uploadVoiceover(recorder.uri);
      const next = E.addVoiceover(hist.current!.present, { path, start_sec: rec.startT, duration_sec: secs });
      commit(next);
      setSelected({ kind: 'vo', id: next.voiceovers![next.voiceovers!.length - 1].id });
      setWorking(null);
    } catch (e) { setWorking(null); pv.player.muted = false; setErr(`Could not save the voice-over: ${friendlyError(e)}`); }
  }
  useEffect(() => { if (recording && !pv.playing && Date.now() - recStart.current > 800) stopVoice(); }, [pv.playing]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- layout + preview gestures
  const total = E.totalDur(cur);
  const previewH = Math.min(height * 0.3, 300);
  const frameW = previewH * 9 / 16;
  const viewport = width - 24;
  const togglePlay = () => { if (pv.playing) pv.pause(); else if (!pv.play() && !working) makePreview(true); };
  const tapPlay = useTapGesture({ runOnJS: true, onActivate: togglePlay });
  const dragOverlay = usePanGesture({
    runOnJS: true, enabled: !!selOv, minDistance: 4,
    onUpdate: e => { if (selOv && hist.current) commit(E.updateOverlay(hist.current.present, selOv.id!, { x: e.x / frameW, y: e.y / previewH }), `ov-${selOv.id}`); },
  });
  const previewGesture = useSimultaneousGestures(tapPlay, dragOverlay);
  const where = (p?: string) => (p === 'top' ? 'flex-start' : p === 'lower-third' ? 'flex-end' : 'center') as 'flex-start' | 'flex-end' | 'center';
  const activeCaps = pv.useProxy ? [] : cur.captions.filter(c => pv.t >= c.start_sec && pv.t < c.end_sec);
  const shownOverlays = pv.useProxy ? [] : (cur.overlays ?? []).filter(o => (pv.t >= o.start_sec && pv.t < o.end_sec) || o.id === selOv?.id);
  const capCfg = (c: E.Caption): BrandCfg => ({ ...brand, captions: { ...brand.captions,
    ...(c.font_family ? { font_family: c.font_family as any } : {}), ...(c.color ? { color: c.color, highlight_color: c.color } : {}),
    size: brand.captions.size * (c.size_scale ?? 1) } });
  const pick = (s: Selection) => {
    setSelected(s); setHooks(null);
    if (!s) return;
    if (s.kind === 'seg') setTool('edit');
    else if (s.kind === 'cap') setTool('text');
    else if (s.kind === 'ov') setTool((cur.overlays ?? []).find(o => o.id === s.id)?.type === 'sticker' ? 'sticker' : 'text');
    else setTool('audio');
  };

  if (missing) return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 20, paddingTop: insets.top + 20 }}>
      <Text style={{ fontFamily: F.display, fontSize: 26, color: C.ink }}>No timeline yet</Text>
      <P dim style={{ marginTop: 6 }}>This edit was made before the timeline existed. Re-edit it once and Direk will build a timeline you can change.</P>
      <Button title="Re-edit now" onPress={() => router.replace({ pathname: '/new', params: { project: id } })} />
      <Button title="Back" ghost onPress={() => router.back()} />
    </View>
  );
  if (!edl) return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <Text style={{ fontFamily: F.sansMed, color: C.dim }}>{err ?? 'Opening your timeline…'}</Text>
      {err ? <Button title="Back" ghost onPress={() => router.back()} /> : null}
    </View>
  );

  const h = hist.current!;
  const busyPreview = working === 'Preparing preview…';
  const TOOLS: { id: Tool; label: string }[] = [
    { id: 'edit', label: 'Edit' }, { id: 'audio', label: 'Audio' }, { id: 'text', label: 'Text' },
    { id: 'sticker', label: 'Stickers' }, { id: 'filter', label: 'Filters' }, { id: 'ai', label: 'AI' }];
  const fs = (o: E.Overlay) => brand.captions.size * (o.type === 'sticker' ? 1.6 : 0.9) * (o.size_scale ?? 1) * (frameW / 1080);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 6 }}>
      {/* top bar */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, marginBottom: 6 }}>
        <Button title="Close" ghost onPress={async () => { pv.pause(); if (recording) await recorder.stop().catch(() => {}); await flush(); router.back(); }} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 12 }} />
        <Text style={{ fontFamily: F.sansMed, fontSize: 12, color: C.dim }}>{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Unsaved changes'}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Button title="Undo" ghost onPress={undo} disabled={!h.canUndo} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 10 }} />
          <Button title="Redo" ghost onPress={redo} disabled={!h.canRedo} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 10 }} />
          <Button title="Export" onPress={doExport} busy={working === 'Saving your edit…'} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 12 }} />
        </View>
      </View>

      {/* preview: tap to play or pause, drag a selected text or sticker to move it */}
      <View style={{ alignItems: 'center' }}>
        <GestureDetector gesture={previewGesture}>
          <View>
            <PhoneFrame width={frameW}>
              <VideoView ref={videoRef} player={pv.player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} fullscreenOptions={{ enable: true }} />
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
                {activeCaps.map(c => (
                  <View key={c.id} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: where(c.position ?? brand.captions.position), alignItems: 'center', paddingVertical: frameW * 0.22 }}>
                    <CaptionText text={c.text} cfg={capCfg(c)} hook={c.style_ref === 'hook'} scale={frameW / 1080} />
                  </View>
                ))}
                {shownOverlays.map(o => (
                  <View key={o.id} style={{ position: 'absolute', left: (o.x ?? 0.5) * frameW - frameW, width: frameW * 2, top: (o.y ?? 0.5) * previewH - fs(o) * 0.75, alignItems: 'center' }}>
                    <Text style={{ fontSize: fs(o), color: o.color ?? brand.captions.color, fontFamily: o.type === 'text' && o.font_family ? (FONT_NAME as any)[o.font_family] : o.type === 'text' ? (FONT_NAME as any)[brand.captions.font_family] : undefined,
                      textShadowColor: '#000', textShadowRadius: 3, borderWidth: o.id === selOv?.id ? 1 : 0, borderColor: C.acc, borderStyle: 'dashed' }}>{o.content}</Text>
                  </View>
                ))}
              </View>
              {!pv.playing ? (
                <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontSize: 24, marginLeft: 4 }}>{busyPreview ? '…' : '▶'}</Text>
                  </View>
                </View>
              ) : null}
            </PhoneFrame>
          </View>
        </GestureDetector>
        <Text style={{ fontFamily: F.sans, fontSize: 11, color: fresh ? C.dim : C.hot, marginTop: 4, textAlign: 'center', paddingHorizontal: 20 }}>
          {recording ? 'Recording your voice-over…' : busyPreview ? 'Updating the preview with your changes…' : fresh ? 'Tap the video to play. Preview is low quality; Export is full quality.' : 'Showing the original clip until the preview catches up.'}
        </Text>
      </View>

      {/* transport */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, marginVertical: 6 }}>
        <Button title={pv.playing ? 'Pause' : busyPreview ? 'Updating…' : 'Play'} disabled={busyPreview && !pv.playing} onPress={togglePlay} style={{ marginTop: 0, minHeight: 40, minWidth: 100 }} />
        <Text style={{ fontFamily: F.sansBold, fontSize: 14, color: C.ink }}>{fmt(pv.t)} / {fmt(total)}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Button title="Full" ghost onPress={() => { if (pv.useProxy) videoRef.current?.enterFullscreen(); else setErr('The preview is updating. Try again in a few seconds.'); }} style={{ marginTop: 0, minHeight: 40, paddingHorizontal: 12 }} />
          <Button title="−" ghost onPress={() => setPps(p => Math.max(MIN_PPS, p / 1.4))} style={{ marginTop: 0, minHeight: 40, minWidth: 44, paddingHorizontal: 0 }} />
          <Button title="+" ghost onPress={() => setPps(p => Math.min(MAX_PPS, p * 1.4))} style={{ marginTop: 0, minHeight: 40, minWidth: 44, paddingHorizontal: 0 }} />
        </View>
      </View>

      {/* tracks */}
      <View style={{ paddingHorizontal: 12 }}>
        <Tracks edl={cur} tSV={pv.tSV} pps={pps} width={viewport} selected={selected} thumbs={thumbs} boundaries={boundaries} musicTitle={musicTitle}
          onScrubStart={() => pv.pause()} onScrub={pv.seek} onScrubEnd={pv.finishSeek} onZoom={setPps} onSelect={pick}
          onTrim={(sid, side, sec) => commit(E.trimSegment(h.present, sid, side, sec, clipDur), `trim-${sid}-${side}`)}
          onReorder={(from, to) => commit(E.moveSegment(h.present, from, to))}
          onRetime={(kind, rid, a, b) => commit(kind === 'cap' ? E.retimeCaption(h.present, rid, a, b) : kind === 'ov' ? E.retimeOverlay(h.present, rid, a, b) : E.updateVoiceover(h.present, rid, { start_sec: a }), `retime-${kind}-${rid}`)} />
      </View>

      {/* tool panel */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {working && !busyPreview && working !== 'Saving your edit…' ? <P dim>{working}</P> : null}
        <Err text={err} />
        {tool === 'edit' ? <EditPanel edl={cur} commit={commit} seg={selSeg} t={pv.tRef.current} onDelete={() => { if (selSeg) { commit(E.deleteSegment(h.present, selSeg.id)); setSelected(null); } }} /> : null}
        {tool === 'audio' ? <AudioPanel edl={cur} commit={commit} selected={selected}
          rec={{ recording: !!recording, busy: working === 'Saving voice-over…', onStart: startVoice, onStop: stopVoice }} /> : null}
        {tool === 'text' ? <TextPanel edl={cur} commit={commit} cap={selCap} ov={selOv} t={pv.tRef.current}
          onDeleteCap={() => { if (selCap) { commit(E.deleteCaption(h.present, selCap.id)); setSelected(null); } }}
          onDeleteOv={() => { if (selOv) { commit(E.deleteOverlay(h.present, selOv.id!)); setSelected(null); } }} /> : null}
        {tool === 'sticker' ? <StickerPanel edl={cur} commit={commit} ov={selOv} t={pv.tRef.current}
          onDeleteOv={() => { if (selOv) { commit(E.deleteOverlay(h.present, selOv.id!)); setSelected(null); } }} /> : null}
        {tool === 'filter' ? <FilterPanel edl={cur} commit={commit} /> : null}
        {tool === 'ai' ? (
          <View>
            <Text style={T.title}>Let Direk rewrite parts for you</Text>
            <Row>
              <Button title="Try another hook" ghost style={T.small} busy={working === 'Finding other openings…'}
                onPress={() => runJob('Finding other openings…', () => askHookOptions(id, h.present), r => setHooks(r?.options ?? []))} />
              <Button title="Regenerate captions" ghost style={T.small} busy={working === 'Writing new captions…'}
                onPress={() => Alert.alert('Replace all captions?', 'Direk writes new ones for this cut. You can undo it.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Regenerate', onPress: () => runJob('Writing new captions…', () => askCaptions(id, h.present), r => commit(E.replaceCaptions(h.present, r?.captions ?? []))) }])} />
            </Row>
            {hooks ? (
              <View style={{ marginTop: 12 }}>
                <Text style={T.title}>Pick an opening</Text>
                {hooks.length === 0 ? <P dim>No other openings found.</P> : hooks.map((o, i) => (
                  <Pressable key={i} onPress={() => { tap(); commit(E.replaceHook(h.present, o)); setHooks(null); }}
                    style={{ backgroundColor: C.card, borderColor: C.ink, borderWidth: 1.5, borderRadius: 14, padding: 12, marginBottom: 8 }}>
                    <Text style={{ fontFamily: F.sansBold, color: C.ink }}>{o.caption || '(no caption)'}</Text>
                    <Text style={{ fontFamily: F.sans, color: C.dim, fontSize: 12 }}>{o.in_sec.toFixed(1)}s to {o.out_sec.toFixed(1)}s of a clip</Text>
                  </Pressable>
                ))}
                <Button title="Keep my hook" ghost onPress={() => setHooks(null)} />
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* toolbar */}
      <View style={{ borderTopWidth: 1.5, borderColor: C.ink, backgroundColor: C.card, paddingBottom: insets.bottom }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 8, gap: 8 }}>
          {TOOLS.map(x => (
            <Pressable key={x.id} onPress={() => { tap(); setTool(x.id); }} accessibilityRole="button" accessibilityState={{ selected: tool === x.id }}
              style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 14, borderWidth: 1.5, borderColor: C.ink, backgroundColor: tool === x.id ? C.amber : C.bg }}>
              <Text style={{ fontFamily: tool === x.id ? F.sansBold : F.sansMed, color: C.ink }}>{x.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}
