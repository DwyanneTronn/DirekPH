import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Image, Pressable, Switch, Text, useWindowDimensions, View } from 'react-native';
import { LoopVideo, PhoneFrame } from '../components/PhoneFrame';
import { Button, C, Card, Chip, Err, F, Field, FilmStrip, H, P, ProgressBar, RecDot, Row, Screen, Skeleton, tap } from '../components/ui';
import { SampleFrame } from '../components/controls';
import { BrandProfile, listProfiles } from '../lib/brand';
import {
  addClip, Clip, createJob, createProject, friendlyError, getProject, LIMITS, listClips,
  newPath, Project, removeClip, saveClipOrder, signedUrl, updateProject, uploadFile,
} from '../lib/data';
import { getLanguage, Language, setLanguage } from '../lib/language';
import { MOODS, PRESET_PREVIEW_BY_NAME } from '../lib/presets';
import { HARD } from '../lib/theme';

const SWATCHES = ['#FFFFFF', '#FFE14D', '#FFB703', '#FF5D5D', '#FF8FB1', '#6EE7A8', '#5CC8FF', '#111111'];
const EMOJI: { id: 'none' | 'some' | 'lots' | null; label: string }[] = [
  { id: null, label: 'Style default' }, { id: 'none', label: 'None' }, { id: 'some', label: 'Some' }, { id: 'lots', label: 'Lots' },
];

function Swatches({ value, onChange }: { value: string | null; onChange: (c: string | null) => void }) {
  const [text, setText] = useState('');
  return (
    <View>
      <Row>
        <Chip on={value === null} onPress={() => onChange(null)}>Style default</Chip>
        {SWATCHES.map(c => (
          <Pressable key={c} onPress={() => { tap(); onChange(c); }} accessibilityLabel={`Colour ${c}`} accessibilityState={{ selected: value === c }}
            style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c, borderWidth: value === c ? 4 : 1.5, borderColor: value === c ? C.acc : C.ink }} />
        ))}
      </Row>
      <Field value={text} onChangeText={t => { setText(t); const v = t.startsWith('#') ? t : `#${t}`; if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v.toUpperCase()); }}
        placeholder="Or type a hex colour, e.g. #00C2A8" autoCapitalize="characters" maxLength={7} />
    </View>
  );
}

const STEPS = ['Clips', 'Style', 'Options', 'Edit'];
const NEW_STYLE = 'new-style';

type Item = {
  key: string; uri?: string; thumb?: string | null; duration: number; progress: number;
  state: 'uploading' | 'done' | 'error'; error?: string; clip?: Clip;
};

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const mimeOf = (a: ImagePicker.ImagePickerAsset) => a.mimeType || (a.uri.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4');

async function thumbOf(uri: string): Promise<string | null> {
  try { return (await VideoThumbnails.getThumbnailAsync(uri, { time: 500, quality: 0.5 })).uri; } catch { return null; }
}

/** Picks videos from the camera roll, compressing to 720p on iOS so uploads stay fast. */
async function pickVideos(limit: number) {
  return ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'], allowsMultipleSelection: true, selectionLimit: limit, orderedSelection: true,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
  });
}

export default function NewEdit() {
  const { project: existingId } = useLocalSearchParams<{ project?: string }>();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const [project, setProject] = useState<Project | null>(null);
  const [profiles, setProfiles] = useState<BrandProfile[] | null>(null);
  const [clips, setClips] = useState<Item[]>([]);
  const [choice, setChoice] = useState<string | null>(null);        // preset id, or 'reference'
  const [length, setLength] = useState<15 | 30 | 60>(30);
  const [captions, setCaptions] = useState(true);
  const [lang, setLang] = useState<Language>('taglish');
  const [tab, setTab] = useState<'mine' | 'presets'>('mine');
  useEffect(() => { getLanguage().then(setLang); }, []);
  const knownMine = useRef<number | null>(null);
  // Coming back from "Learn my style": show the new style and select it.
  useFocusEffect(useCallback(() => {
    listProfiles().then(ps => {
      const mine = ps.filter(p => p.user_id);
      if (knownMine.current !== null && mine.length > knownMine.current) {
        const newest = [...mine].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        setTab('mine'); setChoice(newest.id);
      }
      knownMine.current = mine.length; setProfiles(ps);
    }).catch(() => {});
  }, []));
  const [mood, setMood] = useState<Project['music_mood']>('chill');
  const [title, setTitle] = useState('');
  const [capColor, setCapColor] = useState<string | null>(null);
  const [hlColor, setHlColor] = useState<string | null>(null);
  const [emoji, setEmoji] = useState<'none' | 'some' | 'lots' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const projectRef = useRef<Project | null>(null);
  const stopWatch = useRef<(() => void) | null>(null);

  // ---- load styles; if re-editing an existing project, load its clips and start at Style
  useEffect(() => {
    listProfiles().then(ps => { setProfiles(ps); setChoice(c => c ?? ps.find(p => p.is_default)?.id ?? ps.find(p => p.name === 'Clean Vlog')?.id ?? ps[0]?.id ?? null); }).catch(e => setErr(friendlyError(e)));
    if (!existingId) return;
    (async () => {
      try {
        const p = await getProject(existingId);
        projectRef.current = p; setProject(p);
        setTitle(p.title === 'Untitled edit' ? '' : p.title); setLength(p.target_length_sec); setCaptions(p.captions); setMood(p.music_mood);
        setCapColor(p.caption_color); setHlColor(p.highlight_color); setEmoji(p.emoji_use);
        if (p.brand_profile_id) setChoice(p.brand_profile_id);
        const cs = await listClips(p.id);
        setClips(await Promise.all(cs.map(async c => ({
          key: c.id, duration: Number(c.duration_sec), progress: 1, state: 'done' as const, clip: c,
          thumb: await signedUrl('raw-clips', c.storage_path).then(thumbOf).catch(() => null),
        }))));
        setStep(1);
      } catch (e) { setErr(friendlyError(e)); }
    })();
    return () => { stopWatch.current?.(); };
  }, [existingId]);

  const ensureProject = useCallback(async () => {
    if (projectRef.current) return projectRef.current;
    const p = await createProject();
    projectRef.current = p; setProject(p);
    return p;
  }, []);

  const patchItem = (set: typeof setClips, key: string, patch: Partial<Item>) =>
    set(list => list.map(i => (i.key === key ? { ...i, ...patch } : i)));

  // ---- step 1: clips
  async function addClips() {
    setErr(null);
    const room = LIMITS.clips - clips.length;
    if (room <= 0) { setErr(`You can add up to ${LIMITS.clips} clips per edit.`); return; }
    const res = await pickVideos(room);
    if (res.canceled) return;
    const assets = res.assets.slice(0, room);
    if (res.assets.length > room) setErr(`Only ${room} more clip${room === 1 ? '' : 's'} fit. Added the first ${room}.`);
    const tooLong = assets.filter(a => (a.duration ?? 0) / 1000 > LIMITS.clipSeconds + 0.5);
    if (tooLong.length) setErr(`Clips can be up to ${LIMITS.clipSeconds} seconds. ${tooLong.length} skipped.`);
    const ok = assets.filter(a => !tooLong.includes(a));
    const items: Item[] = ok.map((a, i) => ({ key: `${Date.now()}-${i}`, uri: a.uri, duration: (a.duration ?? 0) / 1000, progress: 0, state: 'uploading' }));
    setClips(c => [...c, ...items]);
    items.forEach(it => thumbOf(it.uri!).then(t => patchItem(setClips, it.key, { thumb: t })));
    try {
      const p = await ensureProject();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        try {
          const path = await newPath(p.id, it.uri!);
          await uploadFile('raw-clips', path, it.uri!, mimeOf(ok[i]), pr => patchItem(setClips, it.key, { progress: pr }));
          const clip = await addClip(p.id, path, Math.max(0.1, it.duration), clips.length + i);
          patchItem(setClips, it.key, { state: 'done', progress: 1, clip });
        } catch (e) { patchItem(setClips, it.key, { state: 'error', error: friendlyError(e) }); }
      }
    } catch (e) { setErr(friendlyError(e)); setClips(c => c.filter(x => !items.includes(x))); }
  }

  async function dropItem(setList: typeof setClips, it: Item) {
    tap();
    setList(l => l.filter(x => x.key !== it.key));
    try { if (it.clip) await removeClip(it.clip); } catch (e) { setErr(friendlyError(e)); }
  }

  const move = (i: number, d: -1 | 1) => setClips(l => {
    const j = i + d; if (j < 0 || j >= l.length) return l;
    const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n;
  });

  const uploading = clips.some(c => c.state === 'uploading');
  const totalSec = clips.filter(c => c.state !== 'error').reduce((a, c) => a + c.duration, 0);
  const readyClips = clips.filter(c => c.state === 'done');

  // ---- navigation between steps
  async function next() {
    setErr(null);
    if (step === 0) {
      if (!readyClips.length) { setErr('Add at least one clip to continue.'); return; }
      if (uploading) { setErr('Hang on, your clips are still uploading.'); return; }
      try { await saveClipOrder(readyClips.map(c => c.clip!)); } catch (e) { setErr(friendlyError(e)); return; }
    }
    if (step === 1) {
      if (!choice) { setErr('Pick a style to continue.'); return; }
    }
    setStep(s => Math.min(3, s + 1));
  }

  async function direkIt() {
    if (!project) return;
    setBusy(true); setErr(null);
    try {
      await updateProject(project.id, {
        title: title.trim() || 'Untitled edit', brand_profile_id: choice, style_id: null, reference_mode: false,
        target_length_sec: length, captions, music_mood: mood, status: 'queued',
        caption_color: capColor, highlight_color: hlColor, emoji_use: emoji,
      });
      await setLanguage(lang);
      await createJob(project.id, 'render', { language: lang });
      router.replace(`/processing/${project.id}`);
    } catch (e) { setErr(friendlyError(e)); setBusy(false); }
  }

  function leave() {
    if (!clips.length) { router.back(); return; }
    Alert.alert('Leave this edit?', 'Your uploaded clips are kept as a draft, but you will need to start again from the Clips step.',
      [{ text: 'Keep editing', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: () => router.back() }]);
  }

  const styleName = profiles?.find(s => s.id === choice)?.name ?? '—';
  const cardW = Math.min(width * 0.62, 250);

  return (
    <Screen title="New edit" right={<Button title="Close" ghost onPress={leave} style={{ marginTop: 0, minHeight: 40, paddingHorizontal: 14 }} />}>
      <FilmStrip steps={STEPS} index={step} />

      {step === 0 && (
        <View>
          <Text style={{ fontFamily: F.display, fontSize: 24, color: C.ink }}>Your clips</Text>
          <P dim>Up to {LIMITS.clips} clips, {LIMITS.clipSeconds} seconds each. They upload as you add them.</P>
          {clips.length ? (
            <Card style={{ marginTop: 10 }}>
              {clips.map((c, i) => (
                <View key={c.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: C.line }}>
                  <View style={{ width: 54, aspectRatio: 9 / 16, borderRadius: 10, overflow: 'hidden', borderWidth: 1.5, borderColor: C.ink, backgroundColor: C.deep }}>
                    {c.thumb ? <Image source={{ uri: c.thumb }} style={{ flex: 1 }} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: F.sansBold, color: C.ink }}>Clip {i + 1} · {fmt(c.duration)}</Text>
                    {c.state === 'uploading' ? <View style={{ marginTop: 6 }}><ProgressBar value={c.progress * 100} /></View>
                      : c.state === 'error' ? <Text style={{ fontFamily: F.sans, color: C.hot, fontSize: 12, marginTop: 2 }}>{c.error}</Text>
                      : <Text style={{ fontFamily: F.sans, color: C.ok, fontSize: 12, marginTop: 2 }}>Uploaded</Text>}
                  </View>
                  <Pressable onPress={() => move(i, -1)} disabled={i === 0} accessibilityLabel="Move earlier" hitSlop={8}><Text style={{ fontSize: 22, color: i === 0 ? C.line : C.ink }}>↑</Text></Pressable>
                  <Pressable onPress={() => move(i, 1)} disabled={i === clips.length - 1} accessibilityLabel="Move later" hitSlop={8}><Text style={{ fontSize: 22, color: i === clips.length - 1 ? C.line : C.ink }}>↓</Text></Pressable>
                  <Pressable onPress={() => dropItem(setClips, c)} accessibilityLabel="Remove clip" hitSlop={8}><Text style={{ fontSize: 20, color: C.hot }}>✕</Text></Pressable>
                </View>
              ))}
              <Text style={{ fontFamily: F.sansMed, color: C.dim, marginTop: 8 }}>{clips.length} of {LIMITS.clips} clips · {fmt(totalSec)} total</Text>
            </Card>
          ) : null}
          <Button title={clips.length ? 'Add more clips' : 'Choose from gallery'} onPress={addClips} ghost={!!clips.length} disabled={clips.length >= LIMITS.clips} />
        </View>
      )}

      {step === 1 && (
        <View>
          <Text style={{ fontFamily: F.display, fontSize: 24, color: C.ink }}>Pick a style</Text>
          <P dim>Your own styles come first, then the presets. Make one from your past videos for a result that looks like you.</P>
          <Row style={{ marginTop: 10 }}>
            <Chip on={tab === 'mine'} onPress={() => setTab('mine')}>My styles ({(profiles ?? []).filter(p => p.user_id).length})</Chip>
            <Chip on={tab === 'presets'} onPress={() => setTab('presets')}>Presets</Chip>
          </Row>
          {tab === 'mine' && profiles && !profiles.some(p => p.user_id) ? <P dim style={{ marginTop: 8 }}>Nothing saved yet. Tap the first card to learn your style from your own videos. It is saved to your account.</P> : null}
          {profiles === null ? <Skeleton style={{ height: 380, marginTop: 10 }} /> : (
            <FlatList horizontal data={[{ id: NEW_STYLE } as BrandProfile, ...profiles.filter(p => (tab === 'mine') === !!p.user_id)]} keyExtractor={s => s.id} showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingVertical: 14, paddingRight: 8 }} snapToInterval={cardW + 12} decelerationRate="fast"
              renderItem={({ item }) => {
                const on = choice === item.id;
                const isNew = item.id === NEW_STYLE;
                const preview = PRESET_PREVIEW_BY_NAME[item.name];
                return (
                  <Pressable onPress={() => { tap(); if (isNew) router.push('/styles/new'); else { setChoice(item.id); setErr(null); } }} accessibilityRole="button" accessibilityState={{ selected: on }}
                    accessibilityLabel={isNew ? 'Create a new style' : item.name}
                    style={{ width: cardW, backgroundColor: on ? C.amber : C.card, borderColor: C.ink, borderWidth: 1.5, borderRadius: 20, padding: 12, ...HARD }}>
                    <PhoneFrame width={cardW - 24} style={{ alignSelf: 'center' }}>
                      {isNew ? (
                        <View style={{ flex: 1, backgroundColor: C.sky, alignItems: 'center', justifyContent: 'center', padding: 14 }}>
                          <RecDot size={16} /><Text style={{ fontFamily: F.display, fontSize: 20, color: C.ink, textAlign: 'center', marginTop: 10 }}>Learn my style from my videos</Text>
                        </View>
                      ) : !item.user_id && preview ? <LoopVideo source={preview} /> : <SampleFrame cfg={item.config} width={cardW - 24} />}
                    </PhoneFrame>
                    <Text style={{ fontFamily: F.displaySemi, fontSize: 18, color: C.ink, marginTop: 10 }}>{isNew ? 'Create a new style' : item.name}</Text>
                    <Text style={{ fontFamily: F.sans, fontSize: 13, color: C.ink, marginTop: 2, lineHeight: 18 }}>
                      {isNew ? 'Upload 1 to 5 of your videos, or describe your style in words.'
                        : `${item.config.captions.font_family}, ${item.config.pacing.avg_shot_sec.toFixed(1)}s shots, ${item.config.music.mood} music${item.is_default ? ' · your default' : ''}`}
                    </Text>
                  </Pressable>
                );
              }} />
          )}
        </View>
      )}

      {step === 2 && (
        <View>
          <Text style={{ fontFamily: F.display, fontSize: 24, color: C.ink }}>Options</Text>
          <Card style={{ marginTop: 10 }}>
            <H>Length</H>
            <Row>{([15, 30, 60] as const).map(n => <Chip key={n} on={length === n} onPress={() => setLength(n)}>{n} seconds</Chip>)}</Row>
            {totalSec > 0 && totalSec < length * 0.6 ? <P dim style={{ marginTop: 8 }}>You have {fmt(totalSec)} of footage, so the reel may come out shorter.</P> : null}
          </Card>
          <Card>
            <H>Language</H>
            <P dim>Captions and hooks are written in this language.</P>
            <Row>
              <Chip on={lang === 'taglish'} onPress={() => setLang('taglish')}>Taglish</Chip>
              <Chip on={lang === 'english'} onPress={() => setLang('english')}>All English</Chip>
            </Row>
          </Card>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}><H>Captions</H><P dim>Burned into the video in your style.</P></View>
              <Switch value={captions} onValueChange={v => { tap(); setCaptions(v); }} trackColor={{ true: C.acc, false: C.line }} thumbColor={C.paper} />
            </View>
          </Card>
          {captions ? (
            <Card>
              <H>Caption colour</H>
              <Swatches value={capColor} onChange={setCapColor} />
              <View style={{ height: 14 }} />
              <H>Opening-line colour</H>
              <Swatches value={hlColor} onChange={setHlColor} />
              <View style={{ height: 14 }} />
              <H>Emoji</H>
              <Row>{EMOJI.map(e => <Chip key={String(e.id)} on={emoji === e.id} onPress={() => setEmoji(e.id)}>{e.label}</Chip>)}</Row>
              <View style={{ marginTop: 14, borderRadius: 14, backgroundColor: C.ink, padding: 18, alignItems: 'center' }}>
                <Text style={{ fontFamily: F.sansBold, fontSize: 26, color: capColor ?? '#FFFFFF' }}>Nice drive ⛳</Text>
                <Text style={{ fontFamily: F.sansBold, fontSize: 26, color: hlColor ?? '#FFD23F', marginTop: 4 }}>Opening line 🔥</Text>
              </View>
            </Card>
          ) : null}
          <Card>
            <H>Music</H>
            <Row>{MOODS.map(m => <Chip key={m.id} on={mood === m.id} onPress={() => setMood(m.id)}>{m.label}</Chip>)}</Row>
          </Card>
          <Card>
            <H>Title (optional)</H>
            <Field value={title} onChangeText={setTitle} placeholder="Sunday brunch at the new café" maxLength={80} />
            <P dim style={{ marginTop: 6 }}>Used as the opening caption.</P>
          </Card>
        </View>
      )}

      {step === 3 && (
        <View>
          <Text style={{ fontFamily: F.display, fontSize: 24, color: C.ink }}>Ready when you are</Text>
          <Card style={{ marginTop: 10 }}>
            <Row style={{ marginBottom: 8 }}><RecDot /><Text style={{ fontFamily: F.sansBold, letterSpacing: 1, fontSize: 12, color: C.ink }}>READY TO ROLL</Text></Row>
            <P>{readyClips.length} clip{readyClips.length === 1 ? '' : 's'} · {fmt(totalSec)} of footage</P>
            <P>Style: {styleName}</P>
            <P>{length}s reel · captions {captions ? 'on' : 'off'} · music: {MOODS.find(m => m.id === mood)?.label.toLowerCase()}</P>
            {title.trim() ? <P>Title: {title.trim()}</P> : null}
          </Card>
          <Button title="Direk it" onPress={direkIt} busy={busy ? 'Starting…' : false} style={{ minHeight: 62 }} />
          <P dim style={{ textAlign: 'center', marginTop: 10 }}>Takes a few minutes. You can leave the app while it works.</P>
        </View>
      )}

      <Err text={err} />

      {step < 3 ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          {step > 0 && !(existingId && step === 1) ? <View style={{ flex: 1 }}><Button title="Back" ghost onPress={() => { setErr(null); setStep(s => s - 1); }} /></View> : null}
          <View style={{ flex: 2 }}>
            <Button title="Next" onPress={next} disabled={step === 0 && uploading} busy={step === 0 && uploading ? 'Uploading…' : false} />
          </View>
        </View>
      ) : <View style={{ marginTop: 4 }}><Button title="Back" ghost onPress={() => setStep(2)} disabled={busy} /></View>}
    </Screen>
  );
}
