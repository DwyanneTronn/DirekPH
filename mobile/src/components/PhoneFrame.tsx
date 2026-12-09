import { useVideoPlayer, VideoView } from 'expo-video';
import { useFocusEffect } from 'expo-router';
import { ReactNode, useCallback } from 'react';
import { Image, View, ViewStyle } from 'react-native';
import { C, HARD } from '../lib/theme';

/** Every video in the app sits in a 9:16 rounded frame. */
export function PhoneFrame({ children, width = 220, style }: { children: ReactNode; width?: number; style?: ViewStyle }) {
  return (
    <View style={[{ width, aspectRatio: 9 / 16, borderRadius: 22, borderWidth: 2.5, borderColor: C.ink, backgroundColor: C.ink, overflow: 'hidden', ...HARD }, style]}>
      {children}
    </View>
  );
}

/** Silent looping clip (onboarding and style previews). `source` is a require() asset or a URL. */
export function LoopVideo({ source, playing = true }: { source: number | string; playing?: boolean }) {
  const player = useVideoPlayer(typeof source === 'string' ? { uri: source } : source, p => {
    p.loop = true; p.muted = true;
  });
  useFocusEffect(useCallback(() => { if (playing) player.play(); return () => { player.pause(); }; }, [player, playing]));
  return <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} />;
}

export function Poster({ uri }: { uri: string | null }) {
  return uri ? <Image source={{ uri }} style={{ flex: 1 }} resizeMode="cover" /> : <View style={{ flex: 1, backgroundColor: C.deep }} />;
}
