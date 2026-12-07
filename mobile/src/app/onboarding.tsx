import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LoopVideo, PhoneFrame } from '../components/PhoneFrame';
import { Button, C, F, RecDot } from '../components/ui';
import { PRESET_PREVIEW } from '../lib/presets';

export const ONBOARDED_KEY = 'direk.onboarded.v1';

const SLIDES = [
  { title: 'Shoot it.', body: 'Film your clips like you always do. No timeline, no editing app.', video: PRESET_PREVIEW['clean-vlog'] },
  { title: 'Pick a style.', body: 'Choose a look, or show Direk a video you love and it matches the style.', video: PRESET_PREVIEW['fast-cuts'] },
  { title: 'Direk edits it.', body: 'Cuts, captions and music, ready to post in a few minutes.', video: PRESET_PREVIEW.cinematic },
];

export default function Onboarding() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const ref = useRef<FlatList>(null);

  // Already seen it once: go straight to sign-in.
  useEffect(() => { AsyncStorage.getItem(ONBOARDED_KEY).then(v => { if (v) router.replace('/sign-in'); }); }, []);

  const finish = async () => { await AsyncStorage.setItem(ONBOARDED_KEY, '1'); router.push('/sign-in'); };
  const last = page === SLIDES.length - 1;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20 }}>
        <RecDot /><Text style={{ fontFamily: F.display, fontSize: 22, color: C.ink }}>Direk</Text>
      </View>
      <FlatList ref={ref} data={SLIDES} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={x => x.title}
        onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index }) => (
          <View style={{ width, alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, flex: 1 }}>
            <PhoneFrame width={Math.min(width * 0.52, 230)}><LoopVideo source={item.video} playing={index === page} /></PhoneFrame>
            <Text style={{ fontFamily: F.display, fontSize: 38, color: C.ink, marginTop: 24, letterSpacing: -0.6 }}>{item.title}</Text>
            <Text style={{ fontFamily: F.sans, fontSize: 16, color: C.dim, textAlign: 'center', marginTop: 8, lineHeight: 23, maxWidth: 320 }}>{item.body}</Text>
          </View>
        )} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 4 }}>
        {SLIDES.map((_, i) => <View key={i} style={{ width: i === page ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === page ? C.acc : C.line, borderWidth: 1, borderColor: C.ink }} />)}
      </View>
      <View style={{ paddingHorizontal: 20 }}>
        <Button title={last ? 'Get started' : 'Next'} onPress={() => last ? finish() : ref.current?.scrollToIndex({ index: page + 1 })} />
      </View>
    </View>
  );
}
