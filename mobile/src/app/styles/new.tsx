import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, C, Card, Chip, Err, F, Field, H, P, ProgressBar, Row, Screen, tap } from '../../components/ui';
import { BrandProfile, duplicateProfile, listProfiles, profileFromVideos, profileFromWords, SOCIAL_CONNECT_ENABLED } from '../../lib/brand';
import { friendlyError, Job, watchJob } from '../../lib/data';

type Mode = null | 'videos' | 'words' | 'social' | 'preset';
const mimeOf = (a: ImagePicker.ImagePickerAsset) => a.mimeType || (a.uri.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4');

export default function NewStyle() {
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState('');
  const [words, setWords] = useState('');
  const [picked, setPicked] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [presets, setPresets] = useState<BrandProfile[]>([]);
  const [work, setWork] = useState<{ pct: number; line: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => { listProfiles().then(p => setPresets(p.filter(x => !x.user_id))).catch(() => {}); return () => stop.current?.(); }, []);

  function follow(job: Job) {
    stop.current?.();
    stop.current = watchJob(job.id, j => {
      setWork({ pct: Math.max(10, j.progress), line: j.log[j.log.length - 1]?.message ?? 'Working…' });
      if (j.status === 'failed') { stop.current?.(); setWork(null); setErr(j.error || 'Could not build that style. Try again.'); }
      if (j.status === 'done' && j.result && 'profile_id' in j.result) { stop.current?.(); router.replace(`/styles/${(j.result as any).profile_id}`); }
    });
  }

  async function pickVideos() {
    setErr(null);
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: true, selectionLimit: 5, orderedSelection: true,
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720 });
    if (!res.canceled) setPicked(res.assets.slice(0, 5));
  }

  async function studyVideos() {
    if (!picked.length) { setErr('Choose 1 to 5 of your own videos first.'); return; }
    setErr(null); setWork({ pct: 2, line: 'Uploading your videos…' });
    try {
      const job = await profileFromVideos(picked.map(a => ({ uri: a.uri, mime: mimeOf(a) })), name.trim() || 'My style', p => setWork({ pct: 2 + p * 40, line: 'Uploading your videos…' }));
      follow(job);
    } catch (e) { setWork(null); setErr(friendlyError(e)); }
  }

  async function studyWords() {
    if (words.trim().length < 3) { setErr('Describe your style in a few words first.'); return; }
    setErr(null); setWork({ pct: 5, line: 'Sending…' });
    try { follow(await profileFromWords(words.trim(), name.trim() || 'My style')); } catch (e) { setWork(null); setErr(friendlyError(e)); }
  }

  async function usePreset(p: BrandProfile) {
    try { const copy = await duplicateProfile(p, `${p.name} (mine)`); router.replace(`/styles/${copy.id}`); } catch (e) { setErr(friendlyError(e)); }
  }

  const option = (m: Exclude<Mode, null>, title: string, sub: string) => (
    <Pressable onPress={() => { tap(); setMode(m); setErr(null); }} accessibilityRole="button" accessibilityLabel={title}
      style={{ backgroundColor: mode === m ? C.amber : C.card, borderColor: C.ink, borderWidth: 1.5, borderRadius: 18, padding: 16, marginBottom: 12 }}>
      <Text style={{ fontFamily: F.displaySemi, fontSize: 19, color: C.ink }}>{title}</Text>
      <Text style={{ fontFamily: F.sans, fontSize: 14, color: C.ink, marginTop: 2 }}>{sub}</Text>
    </Pressable>
  );

  return (
    <Screen title="New style" right={<Button title="Back" ghost onPress={() => router.back()} style={{ marginTop: 0, minHeight: 40, paddingHorizontal: 14 }} />}>
      {work ? (
        <Card style={{ marginTop: 14 }}>
          <H>Learning your style</H>
          <View style={{ marginTop: 10 }}><ProgressBar value={work.pct} /></View>
          <P dim style={{ marginTop: 8 }}>{work.line}</P>
          <P dim>This takes about a minute. You can leave this screen and come back to Your style.</P>
        </Card>
      ) : (
        <View style={{ marginTop: 14 }}>
          {option('videos', 'From my past videos', 'Upload 1 to 5 of YOUR videos. Direk measures your pacing and reads your captions.')}
          {mode === 'videos' ? (
            <Card>
              <P dim>Use your own videos. Direk studies the cuts, sound and captions, not the footage itself.</P>
              <Field value={name} onChangeText={setName} placeholder="Name this style, e.g. Golf vlog" maxLength={60} />
              <Row style={{ marginTop: 10 }}>{picked.map((a, i) => <Chip key={i}>Video {i + 1} · {Math.round((a.duration ?? 0) / 1000)}s</Chip>)}</Row>
              <Button title={picked.length ? 'Choose different videos' : 'Choose 1 to 5 videos'} ghost onPress={pickVideos} />
              <Button title="Study my style" onPress={studyVideos} disabled={!picked.length} />
            </Card>
          ) : null}

          {option('words', 'Describe it in words', 'For example: lowercase captions, slow, warm, chill Taglish.')}
          {mode === 'words' ? (
            <Card>
              <Field value={name} onChangeText={setName} placeholder="Name this style" maxLength={60} />
              <Field value={words} onChangeText={setWords} placeholder="lowercase captions, slow, warm, chill Taglish" multiline maxLength={400} />
              <P dim style={{ marginTop: 6 }}>Anything you don't mention stays at a default and is marked "Check this".</P>
              <Button title="Build my style" onPress={studyWords} />
            </Card>
          ) : null}

          {option('preset', 'Start from a preset', 'Clean Vlog, Food Close-up, Fast Cuts, Cinematic or Taglish Talk. Edit it after.')}
          {mode === 'preset' ? <Card>{presets.map(p => <Button key={p.id} title={p.name} ghost onPress={() => usePreset(p)} />)}</Card> : null}

          {option('social', 'Connect TikTok or Instagram', 'Use your own account to learn your look.')}
          {mode === 'social' ? (
            SOCIAL_CONNECT_ENABLED ? (
              <Card>
                <P>Connect only your own account. Direk uses the official TikTok and Instagram APIs to read your own videos, and never downloads other people's videos from links.</P>
                <Button title="Connect TikTok" onPress={() => setErr('TikTok sign-in is not configured yet. See SOCIAL_CONNECT.md.')} />
                <Button title="Connect Instagram" ghost onPress={() => setErr('Instagram sign-in is not configured yet. See SOCIAL_CONNECT.md.')} />
              </Card>
            ) : (
              <Card>
                <P>Coming soon. Upload 3 of your videos instead.</P>
                <Button title="Upload my videos" onPress={() => setMode('videos')} />
              </Card>
            )
          ) : null}
        </View>
      )}
      <Err text={err} />
    </Screen>
  );
}
