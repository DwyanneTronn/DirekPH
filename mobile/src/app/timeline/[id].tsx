import * as VideoThumbnails from 'expo-video-thumbnails';
import { router, useLocalSearchParams } from 'expo-router';
import { VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Switch, Text, TextInput, useWindowDimensions, View, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CaptionText, Slide } from '../../components/controls';
import { PhoneFrame } from '../../components/PhoneFrame';
import { MAX_PPS, MIN_PPS, Selection, Tracks } from '../../components/timeline/Tracks';
import { usePreview } from '../../components/timeline/usePreview';
import { Button, C, Chip, Err, F, P, Row, tap } from '../../components/ui';
import {
  askCaptions, askHookOptions, askPreview, EdlVersion, exportEdl, getDraft, getProfile, getTranscripts, listEdlVersions, listProfiles, saveDraft,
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
  const [, bump] = useState(0);
  const hist = useRef<E.History<E.Edl> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const stopJob = useRef<(() => void) | null>(null);

  const blank: E.Edl = useMemo(() => ({ edl_version: 1, canvas: { width: 1080, height: 1920, fps: 30 }, segments: [], captions: [], grade: 'none' }), []);
  const cur = edl ?? blank;
  const [preview, setPreview] = useState<{ hash: string; url: string } | null>(null);
  const hash = useMemo(() => JSON.stringify([cur.segments, cur.captions, cur.music, cur.grade]), [cur]);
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
        const start = (useDraft ? draft!.edl : latest?.edl) ?? null;
        if (!start) { setMissing(true); return; }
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
  useEffect(() => {
    if (!ready || askedFirst.current) return;
    askedFirst.current = true;
    pv.finishSeek(0);
    makePreview(false);
  }, [ready]);                                                           // eslint-disable-line react-hooks/exhaustive-deps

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

  // ---------------------------------------------------------------- background jobs (hook options, new captions)
  function runJob(label: string, start: () => Promise<{ id: string }>, done: (result: any) => void) {
    setErr(null); setWorking(label);
    start().then(job => {
      stopJob.current?.();
      stopJob.current = watchJob(job.id, j => {
        if (j.status === 'failed') { stopJob.current?.(); setWorking(null); setErr(j.error || 'That did not work. Try again.'); }
        if (j.status === 'done') { stopJob.current?.(); setWorking(null); done(j.result); }
      });
    }).catch(e => { setWorking(null); setErr(friendlyError(e)); });
  }

  /** Make a small render of the current cut so Play shows and sounds exactly like the result. */
  function makePreview(thenPlay: boolean) {
    const snapshot = hist.current!.present;
    const snapHash = JSON.stringify([snapshot.segments, snapshot.captions, snapshot.music, snapshot.grade]);
    runJob('Preparing preview…', () => askPreview(id, snapshot), async r => {
      try {
        const url = await signedUrl('renders', r?.preview_path, 7200);
        if (thenPlay) pv.queuePlay();
        setPreview({ hash: snapHash, url });
      } catch (e) { setErr(friendlyError(e)); }
    });
  }

  async function doExport() {
    if (!edl) return;
    const problems = E.validate(edl, clipDur);
    if (problems.length) { setErr(`Fix this first: ${problems[0]}`); return; }
    setWorking('Saving your edit…');
    try { if (saveTimer.current) clearTimeout(saveTimer.current); await flush(); await exportEdl(id, edl); router.replace(`/processing/${id}`); }
    catch (e) { setWorking(null); setErr(friendlyError(e)); }
  }

  // ---------------------------------------------------------------- layout
  const total = E.totalDur(cur);
  const previewH = Math.min(height * 0.34, 330);
  const frameW = previewH * 9 / 16;
  const viewport = width - 24;
  const activeCaps = pv.useProxy ? [] : cur.captions.filter(c => pv.t >= c.start_sec && pv.t < c.end_sec);
  const justify = brand.captions.position === 'top' ? 'flex-start' : brand.captions.position === 'lower-third' ? 'flex-end' : 'center';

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
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 6 }}>
      {/* top bar */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, marginBottom: 6 }}>
        <Button title="Close" ghost onPress={async () => { pv.pause(); await flush(); router.back(); }} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 12 }} />
        <Text style={{ fontFamily: F.sansMed, fontSize: 12, color: C.dim }}>{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Unsaved changes'}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Button title="Undo" ghost onPress={undo} disabled={!h.canUndo} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 10 }} />
          <Button title="Redo" ghost onPress={redo} disabled={!h.canRedo} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 10 }} />
          <Button title="Export" onPress={doExport} busy={working === 'Saving your edit…'} style={{ marginTop: 0, minHeight: 38, paddingHorizontal: 12 }} />
        </View>
      </View>

      {/* preview */}
      <View style={{ alignItems: 'center' }}>
        <PhoneFrame width={frameW}>
          <VideoView player={pv.player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} />
          <View pointerEvents="none" style={{ position: 'absolute', inset: 0, justifyContent: justify, alignItems: 'center', paddingVertical: frameW * 0.22 }}>
            {activeCaps.map(c => <CaptionText key={c.id} text={c.text} cfg={brand} hook={c.style_ref === 'hook'} scale={frameW / 1080} />)}
          </View>
        </PhoneFrame>
        <Text style={{ fontFamily: F.sans, fontSize: 11, color: fresh ? C.dim : C.hot, marginTop: 4, textAlign: 'center', paddingHorizontal: 20 }}>
          {working === 'Preparing preview…' ? 'Building a preview of your cut…' : fresh ? 'Preview matches your edit. Low quality; export for full quality.' : 'You changed the cut. Tap Play to refresh the preview (a few seconds). Until then you see the original clip.'}
        </Text>
      </View>

      {/* transport */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, marginVertical: 6 }}>
        <Button title={pv.playing ? 'Pause' : working === 'Preparing preview…' ? 'Preparing…' : 'Play'} disabled={working === 'Preparing preview…'}
          onPress={() => { if (pv.playing) pv.pause(); else if (!pv.play()) makePreview(true); }} style={{ marginTop: 0, minHeight: 40, minWidth: 110 }} />
        <Text style={{ fontFamily: F.sansBold, fontSize: 14, color: C.ink }}>{fmt(pv.t)} / {fmt(total)}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Button title="−" ghost onPress={() => setPps(p => Math.max(MIN_PPS, p / 1.4))} style={{ marginTop: 0, minHeight: 40, minWidth: 44, paddingHorizontal: 0 }} />
          <Button title="+" ghost onPress={() => setPps(p => Math.min(MAX_PPS, p * 1.4))} style={{ marginTop: 0, minHeight: 40, minWidth: 44, paddingHorizontal: 0 }} />
        </View>
      </View>

      {/* tracks */}
      <View style={{ paddingHorizontal: 12 }}>
        <Tracks edl={cur} tSV={pv.tSV} pps={pps} width={viewport} selected={selected} thumbs={thumbs} boundaries={boundaries} musicTitle={musicTitle}
          onScrubStart={() => pv.pause()} onScrub={pv.seek} onScrubEnd={pv.finishSeek} onZoom={setPps} onSelect={s => { setSelected(s); setHooks(null); }}
          onTrim={(sid, side, sec) => commit(E.trimSegment(h.present, sid, side, sec, clipDur), `trim-${sid}-${side}`)}
          onReorder={(from, to) => commit(E.moveSegment(h.present, from, to))}
          onRetime={(cid, a, b) => commit(E.retimeCaption(h.present, cid, a, b), `retime-${cid}`)} />
      </View>

      {/* tools */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        {working && working !== 'Saving your edit…' ? <P dim>{working}</P> : null}
        <Err text={err} />

        {selSeg ? (
          <View>
            <Text style={tool.title}>Shot {cur.segments.indexOf(selSeg) + 1}{cur.segments[0] === selSeg ? ' (hook)' : ''} · {E.segDur(selSeg).toFixed(1)}s · drag the red handles to trim</Text>
            <Row>
              <Button title="Split here" ghost style={tool.b} onPress={() => commit(E.splitAt(h.present, pv.tRef.current))} />
              <Button title="Duplicate" ghost style={tool.b} onPress={() => commit(E.duplicateSegment(h.present, selSeg.id))} />
              <Button title="Delete" ghost style={tool.b} disabled={cur.segments.length <= 1}
                onPress={() => { commit(E.deleteSegment(h.present, selSeg.id)); setSelected(null); }} />
            </Row>
            <Text style={tool.label}>Speed</Text>
            <Row>{E.SPEEDS.map(s => <Chip key={s} on={E.speedOf(selSeg) === s} onPress={() => commit(E.setSpeed(h.present, selSeg.id, s))}>{s}x</Chip>)}</Row>
            <P dim style={{ marginTop: 8 }}>Hold a shot, then drag sideways to reorder.</P>
          </View>
        ) : null}

        {selCap ? (
          <View>
            <Text style={tool.title}>Caption · {selCap.start_sec.toFixed(1)}s to {selCap.end_sec.toFixed(1)}s · drag the red edges to retime</Text>
            <TextInput value={selCap.text} onChangeText={t => commit(E.setCaptionText(h.present, selCap.id, t), `text-${selCap.id}`)} multiline maxLength={200}
              style={tool.input} placeholder="Caption text" placeholderTextColor="#9a8f7d" />
            <Text style={tool.label}>Tap a word to highlight it</Text>
            <Row>{E.words(selCap.text).map((w, i) => (
              <Chip key={`${w}${i}`} on={(selCap.emphasis_words ?? []).some(x => x.toLowerCase() === w.toLowerCase())} onPress={() => commit(E.toggleEmphasis(h.present, selCap.id, w))}>{w}</Chip>
            ))}</Row>
            <Row style={{ marginTop: 8 }}>
              <Button title="Delete caption" ghost style={tool.b} onPress={() => { commit(E.deleteCaption(h.present, selCap.id)); setSelected(null); }} />
            </Row>
          </View>
        ) : null}

        {selected?.kind === 'music' ? (
          <View>
            <Text style={tool.title}>Music</Text>
            <Row>
              <Chip on={!cur.music} onPress={() => commit(E.setMusic(h.present, null))}>No music</Chip>
              {TRACKS.map(tr => <Chip key={tr.id} on={cur.music?.track_id === tr.id} onPress={() => commit(E.setMusic(h.present, tr.id))}>{tr.title} · {tr.mood}</Chip>)}
            </Row>
            {cur.music ? (
              <View>
                <Text style={tool.label}>Volume</Text>
                <Slide value={cur.music.volume_db ?? -18} min={-40} max={0} step={1} onChange={v => commit(E.setMusicVolume(h.present, v), 'music-vol')} format={v => `${Math.round(v)} dB`} />
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                  <Text style={{ fontFamily: F.sansMed, color: C.ink, flex: 1 }}>Lower the music when someone talks</Text>
                  <Switch value={cur.music.duck_under_speech !== false} onValueChange={v => { tap(); commit(E.setDuck(h.present, v)); }} trackColor={{ true: C.acc, false: C.line }} thumbColor={C.paper} />
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {!selected ? (
          <View>
            <Text style={tool.title}>Tap a shot, caption or the music bar to edit it. Drag the timeline to scrub, pinch to zoom.</Text>
            <Row>
              <Button title="Add caption here" ghost style={tool.b} onPress={() => { const e = E.addCaption(h.present, pv.tRef.current); commit(e); setSelected({ kind: 'cap', id: e.captions.find(c => !h.present.captions.some(o => o.id === c.id))?.id ?? '' }); }} />
              <Button title="Try another hook" ghost style={tool.b} busy={working === 'Finding other openings…'}
                onPress={() => runJob('Finding other openings…', () => askHookOptions(id, h.present), r => setHooks(r?.options ?? []))} />
              <Button title="Regenerate captions" ghost style={tool.b} busy={working === 'Writing new captions…'}
                onPress={() => Alert.alert('Replace all captions?', 'Direk writes new ones for this cut. You can undo it.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Regenerate', onPress: () => runJob('Writing new captions…', () => askCaptions(id, h.present), r => commit(E.replaceCaptions(h.present, r?.captions ?? []))) }])} />
            </Row>
            <Text style={tool.label}>Look</Text>
            <Row>{['none', 'warm', 'punchy', 'film'].map(g => <Chip key={g} on={cur.grade === g} onPress={() => commit(E.setGrade(h.present, g))}>{g}</Chip>)}</Row>
          </View>
        ) : null}

        {hooks ? (
          <View style={{ marginTop: 12 }}>
            <Text style={tool.title}>Pick an opening</Text>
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
      </ScrollView>
    </View>
  );
}

const tool = {
  title: { fontFamily: F.sansBold, fontSize: 13, color: C.ink, marginBottom: 8 } as const,
  label: { fontFamily: F.sansBold, fontSize: 12, color: C.dim, marginTop: 12, marginBottom: 6, letterSpacing: 0.4 } as const,
  b: { marginTop: 0, minHeight: 40, paddingHorizontal: 12 } as const,
  input: { borderWidth: 1.5, borderColor: C.ink, borderRadius: 12, backgroundColor: C.card, padding: 10, fontFamily: F.sansMed, fontSize: 16, color: C.ink, minHeight: 48 } as const,
};
