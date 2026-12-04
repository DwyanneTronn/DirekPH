import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import Qr from '../../components/Qr'
import { Button, Card, ErrorNote, Eyebrow, RecDot } from '../../components/ui'
import { api, uploadFiles, type Clip } from '../../lib/api'
import type { StudioCtx } from '../Studio'

export function useClips(sid: string) {
  const [clips, setClips] = useState<Clip[]>([])
  useEffect(() => {
    let alive = true
    const tick = () => api<{ clips: Clip[] }>(`/api/sessions/${sid}/clips`).then((r) => alive && setClips(r.clips)).catch(() => {})
    tick()
    const id = setInterval(tick, 2000)        // phone uploads show up within 2 seconds
    return () => { alive = false; clearInterval(id) }
  }, [sid])
  return [clips, setClips] as const
}

export default function ShootStep({ sid, uploadUrl, demo, next }: StudioCtx) {
  const [clips, setClips] = useClips(sid)
  const [pct, setPct] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const isLocal = /\/\/(127\.|localhost)/.test(uploadUrl)

  async function add(files: File[]) {
    if (!files.length) return
    setError(null); setPct(0)
    try {
      setClips((await uploadFiles(`/api/sessions/${sid}/clips`, files, setPct)).clips)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPct(null)
    }
  }
  async function remove(name: string) {
    setClips((await api(`/api/sessions/${sid}/clips/${encodeURIComponent(name)}`, { method: 'DELETE' })).clips)
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
      <div>
        <Eyebrow>Take 3 · Shoot</Eyebrow>
        <h1 className="mt-3 text-4xl sm:text-5xl">Shoot on your phone.</h1>
        <p className="mt-4 max-w-md text-muted">Scan this with your phone camera. Every clip you send lands here in seconds.</p>
        <Card className="mt-6 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <Qr value={uploadUrl} size={190} />
          <div className="text-sm">
            <p className="flex items-center gap-2 font-semibold"><RecDot /> Waiting for clips</p>
            <p className="mt-2 break-all font-mono text-xs text-muted">{uploadUrl}</p>
            <p className="mt-3 text-xs text-muted">Phone and laptop must be on the same Wi-Fi.</p>
            {isLocal && <p className="mt-2 text-xs text-ochre">No Wi-Fi address found. Connect the laptop to Wi-Fi and reload.</p>}
            {demo && <p className="mt-2 text-xs text-ochre">Demo mode trims each clip to 10 seconds.</p>}
          </div>
        </Card>
        <input ref={input} type="file" accept="video/*" multiple hidden onChange={(e) => add(Array.from(e.target.files || []))} />
        <ErrorNote error={error} />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button size="lg" disabled={!clips.length} onClick={next}>
            {clips.length ? `Edit ${clips.length} clip${clips.length > 1 ? 's' : ''} →` : 'Waiting for clips…'}
          </Button>
          <button className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => input.current?.click()}>
            {pct !== null ? `Uploading ${pct}%` : 'Add from this laptop'}
          </button>
        </div>
      </div>
      <div>
        <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted">
          Clips in · {clips.length} · {clips.reduce((s, c) => s + c.duration, 0).toFixed(0)}s raw
        </p>
        {clips.length === 0 ? (
          <div className="grid aspect-[16/9] place-items-center rounded-2xl border border-dashed border-ink/15 text-sm text-muted">
            Clips appear here live
          </div>
        ) : (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            <AnimatePresence>
              {clips.map((c) => (
                <motion.li key={c.name} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
                  className="group relative aspect-[9/16] overflow-hidden rounded-xl bg-surface ring-1 ring-ink/10">
                  <img src={c.thumb} alt="" className="h-full w-full object-cover" />
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-surface/90 border border-ink px-1.5 py-0.5 font-mono text-[10px]">{c.duration.toFixed(1)}s</span>
                  <button onClick={() => remove(c.name)} aria-label={`Remove ${c.name}`}
                    className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-surface/90 border border-ink text-xs opacity-0 transition group-hover:opacity-100 focus:opacity-100">✕</button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </div>
  )
}
