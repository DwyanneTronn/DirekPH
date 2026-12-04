import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import PhoneFrame from '../../components/PhoneFrame'
import { Button, Card, ErrorNote, Eyebrow, RecDot } from '../../components/ui'
import { api, type RenderResult } from '../../lib/api'
import type { StudioCtx } from '../Studio'
import { useClips } from '../../lib/useClips'

type LogLine = { t: number; kind: string; msg: string }

export default function EditStep({ sid, plan }: StudioCtx) {
  const [clips] = useClips(sid)
  const [log, setLog] = useState<LogLine[]>([])
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<RenderResult | null>(null)
  const [cover, setCover] = useState<{ cover: string; source: string } | null>(null)
  const [coverBusy, setCoverBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const es = useRef<EventSource | null>(null)
  const logBox = useRef<HTMLOListElement>(null)

  useEffect(() => () => es.current?.close(), [])
  useEffect(() => { logBox.current?.scrollTo({ top: 1e6, behavior: 'smooth' }) }, [log])

  async function roll(newHookFrom?: string) {
    setError(null); setLog([]); setRunning(true); setCover(null)
    if (!newHookFrom) setResult(null)
    try {
      const { job } = await api<{ job: string }>(`/api/sessions/${sid}/render`, { json: { new_hook_from: newHookFrom || null } })
      const src = new EventSource(`/api/jobs/${job}/events`)
      es.current = src
      src.onmessage = (m) => setLog((l) => [...l, JSON.parse(m.data)])
      src.addEventListener('result', (m) => { setResult(JSON.parse((m as MessageEvent).data)); setRunning(false); src.close() })
      src.addEventListener('failed', (m) => { setError(JSON.parse((m as MessageEvent).data).error); setRunning(false); src.close() })
      src.onerror = () => { if (src.readyState === EventSource.CLOSED) setRunning(false) }
    } catch (e) {
      setError((e as Error).message); setRunning(false)
    }
  }

  async function makeCover() {
    if (!result) return
    setCoverBusy(true)
    try { setCover(await api(`/api/jobs/${result.job}/cover`, { method: 'POST' })) } catch (e) { setError((e as Error).message) } finally { setCoverBusy(false) }
  }

  function exportCapcut() {
    if (!result) return
    for (const [url, name] of [[result.srt, 'direk-captions.srt'], [result.edl_url, 'direk-edl.json']]) {
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
    }
  }

  const showLog = running || (log.length > 0 && !result)
  return (
    <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr]">
      <div className="min-w-0">
        <Eyebrow>Take 4 · Edit</Eyebrow>
        <h1 className="mt-3 text-4xl sm:text-5xl">{result ? "That's a wrap." : 'Direk takes the edit.'}</h1>
        {!result && !running && (
          <>
            <p className="mt-4 max-w-md text-muted">
              {clips.length} clips, about {clips.reduce((s, c) => s + c.duration, 0).toFixed(0)}s of raw footage,
              cut to a {plan?.length_seconds || 30}s reel in your style.
            </p>
            {!plan && <p className="mt-3 text-sm text-ochre">Finish the Plan step first so Direk knows the story.</p>}
            <Button size="lg" className="mt-8" disabled={!clips.length || !plan} onClick={() => roll()}>
              <RecDot className="bg-white" /> Roll the edit
            </Button>
          </>
        )}
        <ErrorNote error={error} />
        {(showLog || result) && <DirectorsLog log={log} running={running} boxRef={logBox} />}
        {result && !running && <Why result={result} />}
      </div>

      <div>
        {result ? (
          <div className="flex flex-col gap-6">
            <div className={`grid items-start gap-4 ${cover ? 'grid-cols-[1.4fr_1fr]' : ''}`}>
              <PhoneFrame label={`${result.duration.toFixed(1)}s · rendered in ${result.seconds_taken.toFixed(0)}s`}>
                <video key={result.video} src={result.video} className="h-full w-full object-cover" autoPlay loop playsInline controls />
              </PhoneFrame>
              <AnimatePresence>
                {cover && (
                  <motion.figure initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                    <PhoneFrame label={cover.source}><img src={cover.cover} alt="Generated cover" className="h-full w-full object-cover" /></PhoneFrame>
                  </motion.figure>
                )}
              </AnimatePresence>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <a href={result.video} download="direk-reel.mp4"><Button size="lg">Download reel</Button></a>
              <Button variant="ghost" onClick={() => roll(result.job)} disabled={running}>New hook</Button>
              <Button variant="ghost" onClick={exportCapcut}>Export for CapCut</Button>
              <Button variant="amber" busy={coverBusy} onClick={makeCover}>{cover ? 'New cover' : 'Generate cover'}</Button>
            </div>
          </div>
        ) : (
          <PhoneFrame label={running ? 'rendering' : 'your reel'}>
            <div className="grid h-full place-items-center p-6 text-center text-sm text-muted">
              {running ? <motion.span animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.6 }}>Cutting your reel…</motion.span> : 'The finished reel plays here.'}
            </div>
          </PhoneFrame>
        )}
      </div>
    </div>
  )
}

function DirectorsLog({ log, running, boxRef }: { log: LogLine[]; running: boolean; boxRef: React.RefObject<HTMLOListElement | null> }) {
  const color = (k: string) => ({ hook: 'text-ochre', cut: 'text-ochre', done: 'text-sage-dark', error: 'text-rec', start: 'text-ink font-semibold' }[k] || 'text-ink/75')
  return (
    <Card className="mt-6 bg-surface p-0">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="font-mono text-[11px] uppercase tracking-widest text-muted">Director's log</span>
        {running && <span className="flex items-center gap-2 font-mono text-[11px] text-rec"><RecDot /> REC</span>}
      </div>
      <ol ref={boxRef} className="max-h-72 space-y-1 overflow-y-auto p-4 font-mono text-[12.5px] leading-relaxed" aria-live="polite">
        {log.map((l, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex gap-3">
            <span className="shrink-0 text-muted">{l.t.toFixed(1).padStart(5, '0')}</span>
            <span className={color(l.kind)}>{l.msg}</span>
          </motion.li>
        ))}
        {running && <li className="animate-pulse text-muted">▍</li>}
      </ol>
    </Card>
  )
}

function Why({ result }: { result: RenderResult }) {
  const w = result.why
  const stats = [
    { k: 'Seconds cut', v: `${w.seconds_cut.toFixed(1)}s`, sub: `kept ${w.kept_seconds.toFixed(1)}s of ${w.raw_seconds.toFixed(1)}s` },
    { k: 'Shots', v: String(w.shots), sub: `avg ${(w.kept_seconds / Math.max(1, w.shots)).toFixed(1)}s each` },
    { k: 'Clips used', v: `${w.clips_used.length}/${w.clips_total}`, sub: result.music ? `music: ${result.music}` : 'original audio' },
  ]
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-6">
      <h2 className="text-2xl">Why this edit</h2>
      <Card className="mt-3">
        <p className="font-mono text-[11px] uppercase tracking-widest text-ochre">Hook · {w.hook.clip} at {w.hook.at}</p>
        <p className="mt-1.5 font-display text-xl font-bold">“{w.hook.caption || '(visual hook, no caption)'}”</p>
      </Card>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <Card key={s.k} className="p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted">{s.k}</p>
            <p className="mt-1 font-display text-2xl font-bold">{s.v}</p>
            <p className="mt-0.5 truncate text-xs text-muted" title={s.sub}>{s.sub}</p>
          </Card>
        ))}
      </div>
    </motion.section>
  )
}
