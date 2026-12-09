import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { PhoneFrame } from '../../components/PhoneFrame';
import { Button, C, Card, Err, F, Field, H, P, Row, Chip, Screen, Skeleton, success } from '../../components/ui';
import { deleteProject, friendlyError, renameProject, Job, latestJob, Project, getProject, signedUrl } from '../../lib/data';

function Player({ url }: { url: string }) {
  const player = useVideoPlayer(url, p => { p.loop = true; });
  // Play only while this screen is in front: going to the timeline, or anywhere else, silences it.
  useFocusEffect(useCallback(() => { player.play(); return () => { player.pause(); }; }, [player]));
  return <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls />;
}

export default function Result() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const [project, setProject] = useState<Project | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [why, setWhy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'share' | 'delete' | false>(false);

  useEffect(() => {
    (async () => {
      try {
        const [p, j] = await Promise.all([getProject(id), latestJob(id, 'render', 'done')]);
        setProject(p); setJob(j);
        if (j?.output_path) setUrl(await signedUrl('renders', j.output_path));
        else setErr('This edit has no finished video yet.');
      } catch (e) { setErr(friendlyError(e)); }
    })();
  }, [id]);

  async function download(): Promise<File> {
    const dir = new Directory(Paths.cache, 'reels');
    if (!dir.exists) dir.create();
    const f = new File(dir, `direk-${job!.id}.mp4`);
    if (f.exists) return f;
    return File.downloadFileAsync(url!, f);
  }

  async function save() {
    if (!url) return;
    setBusy('save'); setNote('Saving…'); setErr(null);
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (!perm.granted) { setNote('Allow Direk to add to Photos in Settings to save reels.'); return; }
      await MediaLibrary.Asset.create((await download()).uri);
      success(); setNote('Downloaded. Find it in your Photos app.');
    } catch (e) { setNote(null); setErr(`Could not save: ${friendlyError(e)}`); } finally { setBusy(false); }
  }

  async function share() {
    if (!url) return;
    setBusy('share'); setErr(null);
    try {
      if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) { setNote('Sharing is not available on this device.'); return; }
      await Sharing.shareAsync((await download()).uri, { mimeType: 'video/mp4', dialogTitle: 'Share your reel' });
    } catch (e) { setErr(`Could not share: ${friendlyError(e)}`); } finally { setBusy(false); }
  }

  async function rename() {
    if (renaming === null) return;
    setBusy('save'); setErr(null);
    try { setProject(await renameProject(id, renaming)); setRenaming(null); setNote('Renamed.'); }
    catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); }
  }

  function remove() {
    Alert.alert('Delete this edit?', 'The reel and your uploaded clips are removed for good.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setBusy('delete');
        try { await deleteProject(id); router.replace('/'); } catch (e) { setErr(friendlyError(e)); setBusy(false); }
      } },
    ]);
  }

  const r = job?.result;
  const frameW = Math.min(width - 64, 300);

  return (
    <Screen title={project?.title ?? ' '} right={<Button title="Home" ghost onPress={() => router.replace('/')} style={{ marginTop: 0, minHeight: 40, paddingHorizontal: 14 }} />}>
      <View style={{ alignItems: 'center', marginTop: 4 }}>
        <PhoneFrame width={frameW}>{url ? <Player url={url} /> : <Skeleton style={{ flex: 1, borderRadius: 0 }} />}</PhoneFrame>
      </View>

      {r ? <Row style={{ justifyContent: 'center', marginTop: 14 }}>
        {r.duration ? <Chip>{Math.round(r.duration)}s</Chip> : null}
        {r.style_name ? <Chip>{r.style_name}</Chip> : null}
        {r.shots ? <Chip>{r.shots} shots</Chip> : null}
      </Row> : null}

      <Button title="Download to phone" onPress={save} disabled={!url || !!busy} busy={busy === 'save' ? 'Saving…' : false} />
      <Button title="Share" ghost onPress={share} disabled={!url || !!busy} busy={busy === 'share' ? 'Preparing…' : false} />
      {renaming === null
        ? <Button title="Rename" ghost onPress={() => setRenaming(project?.title === 'Untitled edit' ? '' : project?.title ?? '')} disabled={!!busy} />
        : <View><Field value={renaming} onChangeText={setRenaming} placeholder="Name this edit" maxLength={80} autoFocus />
            <Row style={{ marginTop: 8 }}><Button title="Save name" onPress={rename} style={{ flex: 1 }} /><Button title="Cancel" ghost onPress={() => setRenaming(null)} style={{ flex: 1 }} /></Row></View>}
      <Button title="Edit timeline" onPress={() => router.push(`/timeline/${id}`)} disabled={!!busy} />
      <Button title="Re-edit with another style" amber onPress={() => router.push({ pathname: '/new', params: { project: id } })} disabled={!!busy} />
      <Button title="Delete" ghost onPress={remove} disabled={!!busy} busy={busy === 'delete' ? 'Deleting…' : false} />
      {note ? <P dim style={{ marginTop: 8 }}>{note}</P> : null}
      <Err text={err} />

      {r ? (
        <Card style={{ marginTop: 18 }}>
          <Pressable onPress={() => setWhy(w => !w)} accessibilityRole="button" accessibilityState={{ expanded: why }}
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <H>Why this edit</H><Text style={{ fontFamily: F.sansBold, fontSize: 18, color: C.ink }}>{why ? '–' : '+'}</Text>
          </Pressable>
          {why ? (
            <View style={{ marginTop: 6 }}>
              {r.hook ? <P>Hook: opens on {r.hook.clip.replace(/^clip/, 'clip ').replace(/\.\w+$/, '')} at {Math.floor(r.hook.start / 60)}:{String(Math.round(r.hook.start % 60)).padStart(2, '0')}{r.hook.caption ? `, with “${r.hook.caption}”` : ''}.</P> : null}
              {typeof r.seconds_cut === 'number' ? <P>Cut {Math.round(r.seconds_cut)}s of footage that did not make the story.</P> : null}
              {r.clips_total ? <P>Used {r.clips_used} of your {r.clips_total} clip{r.clips_total === 1 ? '' : 's'}, in {r.shots} cuts.</P> : null}
              {r.style_name ? <P>Style: {r.style_name}{project?.captions ? '' : ', captions off'}.</P> : null}
              {r.music ? <P>Music: {r.music.replace(/\.\w+$/, '').replace(/_/g, ' ')}.</P> : <P>No music added.</P>}
            </View>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}
