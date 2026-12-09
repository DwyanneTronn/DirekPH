import { useVideoPlayer, VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Edl, locate, segDur, segStarts, speedOf, totalDur } from '../../lib/edl';

/**
 * Plays an EDL as an approximation of the final render: one native player, switched between clips at each
 * segment's in/out points, at the segment's speed. The playhead (t) is timeline seconds.
 */
export function usePreview(edl: Edl, urls: Record<string, string>) {
  const player: VideoPlayer = useVideoPlayer(null, p => { p.loop = false; p.muted = false; p.keepScreenOnWhilePlaying = true; });
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const edlRef = useRef(edl); edlRef.current = edl;
  const urlsRef = useRef(urls); urlsRef.current = urls;
  const tRef = useRef(0);
  const idx = useRef(0);
  const loaded = useRef<string | null>(null);
  const busy = useRef(false);
  const playingRef = useRef(false);

  const setTime = (v: number) => { tRef.current = v; setT(v); };

  /** Make segment `index` the one on screen, at source time `src`. Loads the clip if it is not the current file. */
  const show = useCallback(async (index: number, src: number, autoplay: boolean) => {
    const e = edlRef.current;
    const seg = e.segments[index];
    if (!seg) return;
    const url = urlsRef.current[seg.clip_id];
    if (!url) return;
    idx.current = index;
    try {
      if (loaded.current !== seg.clip_id) {
        busy.current = true;
        loaded.current = seg.clip_id;
        await player.replaceAsync({ uri: url });
        busy.current = false;
      }
      player.playbackRate = speedOf(seg);
      player.currentTime = src;
      if (autoplay) player.play(); else player.pause();
    } catch { busy.current = false; }
  }, [player]);

  const seek = useCallback((time: number, autoplay = playingRef.current) => {
    const e = edlRef.current;
    const clamped = Math.min(Math.max(0, time), Math.max(0, totalDur(e) - 0.001));
    const at = locate(e, clamped);
    setTime(clamped);
    show(at.index, at.sourceSec, autoplay);
  }, [show]);

  const pause = useCallback(() => { playingRef.current = false; setPlaying(false); player.pause(); }, [player]);
  const play = useCallback(() => {
    const e = edlRef.current;
    const from = tRef.current >= totalDur(e) - 0.05 ? 0 : tRef.current;
    playingRef.current = true; setPlaying(true);
    seek(from, true);
  }, [seek]);

  // The clock: while playing, follow the native player and hop to the next segment at the out point.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      if (busy.current) return;
      const e = edlRef.current;
      const seg = e.segments[idx.current];
      if (!seg) return;
      const cur = player.currentTime;
      if (cur >= seg.out_sec - 0.04) {
        const next = idx.current + 1;
        if (next >= e.segments.length) { playingRef.current = false; setPlaying(false); player.pause(); setTime(totalDur(e)); return; }
        setTime(segStarts(e)[next]);
        show(next, e.segments[next].in_sec, true);
        return;
      }
      const start = segStarts(e)[idx.current];
      setTime(Math.min(start + Math.max(0, cur - seg.in_sec) / speedOf(seg), start + segDur(seg)));
    }, 50);
    return () => clearInterval(timer);
  }, [playing, player, show]);

  // The edit changed under the playhead: keep the picture in step (and clamp if the video got shorter).
  const refresh = useCallback(() => { seek(Math.min(tRef.current, totalDur(edlRef.current)), playingRef.current); }, [seek]);

  return { player, t, playing, play, pause, seek, refresh, tRef };
}
