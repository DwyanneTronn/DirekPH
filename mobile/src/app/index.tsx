import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, C, Card, Chip, F, P, RecDot, Skeleton, success, tap } from '../components/ui';
import { PhoneFrame } from '../components/PhoneFrame';
import { useAuth } from '../lib/auth';
import { friendlyError, listProjects, ProjectCard, watchAllJobs } from '../lib/data';
import { STATUS_LABEL } from '../lib/presets';
import { supabase } from '../lib/supabase';
import { HARD } from '../lib/theme';

const TONE = { done: 'ok', failed: 'bad', processing: 'warn', queued: 'warn' } as const;

export default function Home() {
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<ProjectCard[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState<string | null>(null);   // project id whose reel just finished
  const [profile, setProfile] = useState<{ display_name: string | null; avatar_url: string | null } | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try { const p = await listProjects(); if (alive.current) { setItems(p); setErr(null); } }
    catch (e) { if (alive.current) setErr(friendlyError(e)); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    alive.current = true;
    supabase.from('profiles').select('display_name, avatar_url').maybeSingle().then(({ data }) => alive.current && setProfile(data));
    // In-app "your reel is ready": any of my jobs finishing refreshes the grid and shows a banner.
    const stop = watchAllJobs(job => {
      if (job.kind === 'render' && job.status === 'done') { success(); setReady(job.project_id); }
      load();
    });
    return () => { alive.current = false; stop(); };
  }, [load]);

  const name = (profile?.display_name || session?.user.email?.split('@')[0] || 'there').split(' ')[0];
  const cell = (width - 16 * 2 - 12) / 2;

  const header = (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.sans, color: C.dim, fontSize: 14 }}>Mabuhay,</Text>
          <Text style={{ fontFamily: F.display, color: C.ink, fontSize: 30, letterSpacing: -0.5 }} numberOfLines={1}>{name}</Text>
        </View>
        <Pressable onPress={() => { tap(); router.push('/profile'); }} accessibilityRole="button" accessibilityLabel="Profile"
          style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: C.ink, overflow: 'hidden', backgroundColor: C.amber, alignItems: 'center', justifyContent: 'center' }}>
          {profile?.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={{ width: 46, height: 46 }} />
            : <Text style={{ fontFamily: F.display, fontSize: 20, color: C.ink }}>{name.slice(0, 1).toUpperCase()}</Text>}
        </Pressable>
      </View>

      {ready ? (
        <Pressable onPress={() => { const id = ready; setReady(null); router.push(`/result/${id}`); }}
          style={{ backgroundColor: C.sage, borderColor: C.ink, borderWidth: 1.5, borderRadius: 16, padding: 14, marginBottom: 12, ...HARD }}>
          <Text style={{ fontFamily: F.sansBold, color: C.ink, fontSize: 15 }}>Your reel is ready. Tap to watch →</Text>
        </Pressable>
      ) : null}

      <Pressable onPress={() => { tap(); router.push('/new'); }} accessibilityRole="button" accessibilityLabel="New edit"
        style={({ pressed }) => [{ backgroundColor: C.acc, borderColor: C.ink, borderWidth: 1.5, borderRadius: 22, padding: 20, marginBottom: 22, ...HARD },
          pressed && { transform: [{ translateX: 2 }, { translateY: 2 }], shadowOpacity: 0 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.paper }} /><Text style={{ fontFamily: F.sansBold, color: C.paper, fontSize: 12, letterSpacing: 1.5 }}>REC</Text>
        </View>
        <Text style={{ fontFamily: F.display, color: C.paper, fontSize: 30, marginTop: 8, letterSpacing: -0.5 }}>New edit</Text>
        <Text style={{ fontFamily: F.sans, color: C.paper, fontSize: 14, marginTop: 2, opacity: 0.95 }}>Pick your clips, choose a style, get a reel.</Text>
      </Pressable>

      <Pressable onPress={() => { tap(); router.push('/styles'); }} accessibilityRole="button" accessibilityLabel="Your style"
        style={{ backgroundColor: C.card, borderColor: C.ink, borderWidth: 1.5, borderRadius: 18, padding: 14, marginTop: -8, marginBottom: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', ...HARD }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.displaySemi, fontSize: 18, color: C.ink }}>Your style</Text>
          <Text style={{ fontFamily: F.sans, fontSize: 13, color: C.dim }}>Captions, pacing and colour, learned from your videos.</Text>
        </View>
        <Text style={{ fontFamily: F.sansBold, fontSize: 22, color: C.ink }}>→</Text>
      </Pressable>

      <Text style={{ fontFamily: F.displaySemi, fontSize: 20, color: C.ink, marginBottom: 12 }}>Your edits</Text>
      {err ? <Card><P>{err}</P><Button title="Try again" ghost onPress={load} /></Card> : null}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40 }}
      data={items ?? []} numColumns={2} keyExtractor={p => p.id}
      columnWrapperStyle={{ gap: 12 }}
      ListHeaderComponent={header}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.acc}
        onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListEmptyComponent={items === null ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Skeleton style={{ width: cell, aspectRatio: 9 / 14 }} /><Skeleton style={{ width: cell, aspectRatio: 9 / 14 }} />
        </View>
      ) : (
        <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
          <PhoneFrame width={88}><View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><RecDot size={14} /></View></PhoneFrame>
          <Text style={{ fontFamily: F.display, fontSize: 22, color: C.ink, marginTop: 18 }}>No edits yet</Text>
          <P dim style={{ textAlign: 'center' }}>Your finished reels will show up here.</P>
          <Button title="Make your first edit" onPress={() => router.push('/new')} />
        </Card>
      )}
      renderItem={({ item }) => (
        <Pressable onPress={() => { tap(); router.push(item.status === 'done' ? `/result/${item.id}` : `/processing/${item.id}`); }}
          style={{ width: cell, marginBottom: 16 }} accessibilityRole="button" accessibilityLabel={`${item.title}, ${STATUS_LABEL[item.status]}`}>
          <PhoneFrame width={cell} style={{ aspectRatio: 9 / 14 }}>
            {item.thumb ? <Image source={{ uri: item.thumb }} style={{ flex: 1 }} resizeMode="cover" />
              : <View style={{ flex: 1, backgroundColor: C.deep, alignItems: 'center', justifyContent: 'center' }}>{item.status === 'processing' || item.status === 'queued' ? <RecDot size={14} /> : null}</View>}
          </PhoneFrame>
          <Text style={{ fontFamily: F.sansBold, color: C.ink, fontSize: 14, marginTop: 8 }} numberOfLines={1}>{item.title}</Text>
          <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
            <Chip tone={TONE[item.status as keyof typeof TONE]}>{STATUS_LABEL[item.status]}</Chip>
          </View>
        </Pressable>
      )}
    />
  );
}
