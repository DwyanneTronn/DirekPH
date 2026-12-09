import { useVideoPlayer, VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Easing, useSharedValue, withTiming } from 'react-native-reanimated';
import { Edl, locate, totalDur } from '../../lib/edl';

/**
 * Timeline playback. Two modes:
 *  - "proxy": a small render of exactly this cut (made by the worker). One file, so picture, sound and playhead are the same
 *    clock and cannot drift. Used for playing.
 *  - "raw": while the cut has changed since the last preview, scrubbing shows the source clip, paused and muted.
 * The playhead lives in a shared value (the tracks move on the UI thread) and in React state only ~8 times a second.
 */
export function usePreview(edl: Edl, urls: Record<string, string>, proxyUrl: string | null, fresh: boolean) {
  const raw: VideoPlayer = useVideoPlayer(null, p => { p.muted = true; p.loop = false; });
  const prox: VideoPlayer = useVideoPlayer(null, p => { p.loop = false; p.timeUpdateEventInterval = 0.1; p.keepScreenOnWhilePlaying = true; });
  const tSV = useSharedValue(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const edlRef = useRef(edl); edlRef.current = edl;
  const urlsRef = useRef(urls); urlsRef.current = urls;
  const freshRef = useRef(fresh); freshRef.current = fresh;
  const tRef = useRef(0);
  const rawClip = useRef<string | null>(null);
  const loadedProxy = useRef<string | null>(null);
  const lastUi = useRef(0);
  const lastSeek = useRef(0);
  const playingRef = useRef(false);
  const wantPlay = useRef(false);

  const setTime = (v: number, force = false, glide = false) => {
    tRef.current = v;
    tSV.value = glide ? withTiming(v, { duration: 110, easing: Easing.linear }) : v;      // glide between 10 Hz player updates
    const now = Date.now();
    if (force || now - lastUi.current > 120) { lastUi.current = now; setT(v); }
  };

  // load the preview file when a new one arrives
  useEffect(() => {
    if (!proxyUrl || loadedProxy.current === proxyUrl) return;
    loadedProxy.current = proxyUrl;
    prox.replaceAsync({ uri: proxyUrl }).then(() => {
      prox.currentTime = Math.min(tRef.current, Math.max(0, prox.duration - 0.05));
      if (wantPlay.current) { wantPlay.current = false; play(); }
    }).catch(() => {});
  }, [proxyUrl, prox]);                                              // eslint-disable-line react-hooks/exhaustive-deps

  const showRaw = useCallback(async (time: number) => {
    const at = locate(edlRef.current, time);
    const seg = edlRef.current.segments[at.index];
    const url = seg && urlsRef.current[seg.clip_id];
    if (!url) return;
    try {
      if (rawClip.current !== seg.clip_id) { rawClip.current = seg.clip_id; await raw.replaceAsync({ uri: url }); }
      raw.currentTime = at.sourceSec;
    } catch { /* a failed frame is not worth interrupting the user */ }
  }, [raw]);

  const useProxy = fresh && !!proxyUrl;

  useEffect(() => {
    const a = prox.addListener('timeUpdate', e => { if (freshRef.current && playingRef.current) setTime(e.currentTime, false, true); });
    const b = prox.addListener('playToEnd', () => { playingRef.current = false; setPlaying(false); setTime(totalDur(edlRef.current), true); });
    return () => { a.remove(); b.remove(); };
  }, [prox]);                                                        // eslint-disable-line react-hooks/exhaustive-deps

  const seek = useCallback((time: number) => {
    const e = edlRef.current;
    const c = Math.min(Math.max(0, time), Math.max(0, totalDur(e) - 0.001));
    setTime(c);
    const now = Date.now();
    if (now - lastSeek.current < 60) return;                         // seeking is expensive: at most ~16 a second
    lastSeek.current = now;
    if (freshRef.current && loadedProxy.current) prox.currentTime = c; else showRaw(c);
  }, [prox, showRaw]);                                               // eslint-disable-line react-hooks/exhaustive-deps

  const finishSeek = useCallback((time: number) => {                  // after a scrub: land exactly where the finger stopped
    const c = Math.min(Math.max(0, time), Math.max(0, totalDur(edlRef.current) - 0.001));
    setTime(c, true);
    if (freshRef.current && loadedProxy.current) prox.currentTime = c; else showRaw(c);
  }, [prox, showRaw]);                                               // eslint-disable-line react-hooks/exhaustive-deps

  const queuePlay = useCallback(() => { wantPlay.current = true; }, []);
  const pause = useCallback(() => { playingRef.current = false; setPlaying(false); prox.pause(); raw.pause(); }, [prox, raw]);

  /** false when the preview is stale: the caller must make a new one first. */
  const play = useCallback((): boolean => {
    if (!freshRef.current || !loadedProxy.current) return false;
    const from = tRef.current >= totalDur(edlRef.current) - 0.1 ? 0 : tRef.current;
    prox.currentTime = from; setTime(from, true);
    playingRef.current = true; setPlaying(true); prox.play();
    return true;
  }, [prox]);                                                        // eslint-disable-line react-hooks/exhaustive-deps

  // the edit changed: stop, and show the source frame at the playhead
  const onEdited = useCallback(() => { pause(); showRaw(Math.min(tRef.current, totalDur(edlRef.current))); }, [pause, showRaw]);

  return { player: useProxy ? prox : raw, useProxy, t, tSV, playing, play, queuePlay, pause, seek, finishSeek, onEdited, tRef };
}
