import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { Button, C, Card, Err, F, FilmReel, P, ProgressBar, Screen, Skeleton, success } from '../../components/ui';
import { createJob, friendlyError, getProject, Job, latestJob, updateProject, watchJob } from '../../lib/data';

export default function Processing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<Job | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const list = useRef<FlatList>(null);
  const finished = useRef(false);

  const follow = useCallback((j: Job) => {
    setJob(j);
    stop.current?.();
    stop.current = watchJob(j.id, next => {
      setJob(next);
      if (next.status === 'done' && !finished.current) {
        finished.current = true; success(); stop.current?.();
        setTimeout(() => router.replace(`/result/${id}`), 600);
      }
      if (next.status === 'failed') stop.current?.();
    });
  }, [id]);

  useEffect(() => {
    (async () => {
      try {
        const j = await latestJob(id, 'render');
        if (j?.status === 'done') { router.replace(`/result/${id}`); return; }
        if (j) follow(j);
      } catch (e) { setErr(friendlyError(e)); } finally { setLoaded(true); }
    })();
    return () => stop.current?.();
  }, [id, follow]);

  async function retry() {
    setRetrying(true); setErr(null);
    try {
      const p = await getProject(id);
      await updateProject(p.id, { status: 'queued' });
      finished.current = false;
      follow(await createJob(p.id, 'render'));
    } catch (e) { setErr(friendlyError(e)); } finally { setRetrying(false); }
  }

  const failed = job?.status === 'failed';
  const lines = job?.log ?? [];

  return (
    <Screen scroll={false} title={failed ? 'That did not work' : 'Direk is editing'}
      sub={failed ? undefined : 'Watch the director’s log, or leave. We keep editing and tell you when it is ready.'}>
      <View style={{ alignItems: 'center', marginVertical: 14 }}>
        {failed ? <Text style={{ fontSize: 56 }}>🎬</Text> : <FilmReel />}
      </View>

      {!loaded ? <Skeleton style={{ height: 160 }} /> : !job ? (
        <Card><P>We could not find this edit.</P><Button title="Back to home" onPress={() => router.replace('/')} /></Card>
      ) : failed ? (
        <Card>
          <P>{job.error || 'Something went wrong while editing.'}</P>
          <Button title="Try again" onPress={retry} busy={retrying ? 'Starting…' : false} />
          <Button title="Back to home" ghost onPress={() => router.replace('/')} />
        </Card>
      ) : (
        <>
          <ProgressBar value={job.progress} />
          <Text style={{ fontFamily: F.sansBold, color: C.ink, marginTop: 6, marginBottom: 10 }}>
            {job.status === 'queued' ? 'In the queue…' : `${Math.round(job.progress)}%`}
          </Text>
          <Card style={{ flex: 1, padding: 12 }}>
            <Text style={{ fontFamily: F.sansBold, fontSize: 12, letterSpacing: 1, color: C.dim, marginBottom: 6 }}>DIRECTOR’S LOG</Text>
            <FlatList ref={list} data={lines} keyExtractor={(_, i) => String(i)}
              onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
              ListEmptyComponent={<P dim>Waiting for a free editor…</P>}
              renderItem={({ item, index }) => (
                <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 4 }}>
                  <Text style={{ fontFamily: F.sansMed, fontSize: 12, color: C.dim, marginTop: 2 }}>{item.time}</Text>
                  <Text style={{ flex: 1, fontFamily: index === lines.length - 1 ? F.sansBold : F.sans, color: C.ink, fontSize: 14 }}>{item.message}</Text>
                </View>
              )} />
          </Card>
          <Button title="Leave and keep editing" ghost onPress={() => router.replace('/')} />
        </>
      )}
      <Err text={err} />
      <View style={{ height: 24 }} />
    </Screen>
  );
}
