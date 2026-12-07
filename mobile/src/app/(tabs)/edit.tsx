import { useFocusEffect } from 'expo-router';
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Switch, Text, View } from 'react-native';
import { Conn } from '../../components/Conn';
import { Button, C, Card, Err, H, P, Row, Screen } from '../../components/ui';
import { api, fileUrl, PickedVideo, Reel, upload } from '../../lib/api';
import { pickVideos } from '../../lib/pick';
import { useStore } from '../../lib/store';

type Job = { status: 'queued' | 'working' | 'done' | 'error'; step?: string; error?: string; result?: Reel };

function Player({ url }: { url: string }) {
  const player = useVideoPlayer(url, p => { p.loop = true; p.play(); });
  return (
    <View style={{ width: '100%', maxWidth: 320, aspectRatio: 9 / 16, alignSelf: 'center', borderRadius: 20, overflow: 'hidden', backgroundColor: '#000' }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls />
    </View>
  );
}

export default function EditScreen() {
  const { status, refresh } = useStore();
  const [clips, setClips] = useState<PickedVideo[]>([]);
  const [wm, setWm] = useState(true);
  const [busy, setBusy] = useState<string | false>(false);
  const [err, setErr] = useState<string | null>(null);
  const [reel, setReel] = useState<Reel | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [past, setPast] = useState<Reel[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const loadPast = useCallback(() => { api<Reel[]>('/api/reels').then(setPast).catch(() => {}); }, []);
  useFocusEffect(loadPast);

  async function show(r: Reel) { setReel(r); setUrl(await fileUrl(r.video)); setNote(null); }

  async function make() {
    setErr(null); setNote(null);
    if (!status?.plan) { setErr('Do the Plan interview first so Direk knows what to make.'); return; }
    if (!clips.length) { setErr('Pick your clips first.'); return; }
    try {
      setBusy('Uploading 0%');
      const { job } = await upload<{ job: string }>('/api/edit', clips, { watermark: wm ? 'made with Direk' : '' },
        f => setBusy(`Uploading ${Math.round(f * 100)}%`));
      setBusy('Waiting for a free editor');
      for (let i = 0; i < 400 && alive.current; i++) {
        await new Promise(r => setTimeout(r, 1500));
        const st = await api<Job>(`/api/jobs/${job}`);
        if (st.status === 'done' && st.result) { await show(st.result); break; }
        if (st.status === 'error') throw new Error(st.error || 'The edit failed.');
        setBusy(st.step || 'Editing…');
      }
      refresh(); loadPast();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function download(): Promise<File> {
    const dir = new Directory(Paths.cache, 'reels');
    if (!dir.exists) dir.create();
    const f = new File(dir, `direk-${reel!.job}.mp4`);
    if (f.exists) return f;
    return File.downloadFileAsync(url!, f);
  }

  async function save() {
    if (!reel || !url) return;
    if (Platform.OS === 'web') { Linking.openURL(url); return; }
    setNote('Saving…');
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (!perm.granted) { setNote('Allow Direk to add to Photos in Settings to save reels.'); return; }
      await MediaLibrary.Asset.create((await download()).uri);
      setNote('Saved to Photos. Post it from TikTok or Instagram.');
    } catch (e: any) { setNote(`Couldn't save: ${e.message}`); }
  }

  async function share() {
    if (!reel || !url) return;
    if (Platform.OS === 'web') { Linking.openURL(url); return; }
    try { await Sharing.shareAsync((await download()).uri, { mimeType: 'video/mp4' }); } catch (e: any) { setNote(`Couldn't share: ${e.message}`); }
  }

  return (
    <Screen title="Edit" sub="Shot from the list? Pick the raw clips. Direk picks the best moments, cuts the dead air, and adds captions and music in your style.">
      <Conn />
      <Card>
        <Button ghost title={clips.length ? `${clips.length} clip${clips.length > 1 ? 's' : ''} picked · change` : 'Pick clips from camera roll'}
          onPress={async () => { const v = await pickVideos(12); if (v.length) setClips(v); }} />
        {clips.length ? <P dim style={{ marginTop: 8 }}>{clips.map(c => c.name).join(', ')}</P> : null}
        <Row style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <Text style={{ color: C.ink, fontSize: 15 }}>"made with Direk" watermark</Text>
          <Switch value={wm} onValueChange={setWm} trackColor={{ true: C.acc, false: C.line }} />
        </Row>
        <Button title="Make my reel" onPress={make} busy={busy} />
        {busy ? <P dim style={{ marginTop: 8 }}>Keep the app open. A 30s reel usually takes 1–3 minutes.</P> : null}
        <Err text={err} />
      </Card>
      {reel && url ? (
        <Card>
          <H>Your reel</H>
          <Player key={url} url={url} />
          <P dim style={{ marginTop: 10 }}>
            {reel.duration}s · {reel.edl.length} cuts · made in {reel.seconds_taken}s{reel.cost_pesos ? ` · about ₱${reel.cost_pesos}` : ''}
          </P>
          <Button title="Save to Photos" onPress={save} />
          <Button ghost title="Share" onPress={share} />
          {note ? <P dim style={{ marginTop: 8 }}>{note}</P> : null}
        </Card>
      ) : null}
      {past.length ? (
        <Card>
          <H>My reels</H>
          {past.map(r => (
            <Pressable key={r.job} onPress={() => show(r)} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
              <Text style={{ color: r.job === reel?.job ? C.acc : C.ink, fontWeight: '600' }}>
                {r.job.slice(0, 4)}-{r.job.slice(4, 6)}-{r.job.slice(6, 8)} {r.job.slice(9, 11)}:{r.job.slice(11, 13)} · {r.duration}s
              </Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
