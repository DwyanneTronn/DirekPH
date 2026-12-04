import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Button, ErrorNote, Logo, RecDot } from '../components/ui'
import { api, uploadFiles, type Clip } from '../lib/api'

/** Phone page reached from the studio QR: record or pick clips, they stream to the laptop. */
export default function Upload() {
  const { sid = '' } = useParams()
  const [clips, setClips] = useState<Clip[]>([])
  const [demo, setDemo] = useState(false)
  const [pct, setPct] = useState<number | null>(null)
  const [queued, setQueued] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    const tick = () => api<{ clips: Clip[]; demo: boolean }>(`/api/sessions/${sid}/clips`)
      .then((r) => { setClips(r.clips); setDemo(r.demo) })
      .catch(() => setGone(true))
    tick()
    const id = setInterval(tick, 4000)
    return () => clearInterval(id)
  }, [sid])

  async function send(files: File[]) {
    if (!files.length) return
    setError(null)
    for (let i = 0; i < files.length; i++) {       // one at a time, so each clip appears on the laptop as it lands
      setQueued(files.length - i); setPct(0)
      try {
        setClips((await uploadFiles(`/api/sessions/${sid}/clips`, [files[i]], setPct)).clips)
      } catch (e) {
        setError((e as Error).message); break
      }
    }
    setPct(null); setQueued(0)
  }

  if (gone) {
    return <main className="grid min-h-screen place-items-center p-8 text-center"><div><Logo /><p className="mt-6 text-muted">This shoot session ended. Scan the new QR code on the laptop.</p></div></main>
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-5 pb-10 pt-6">
      <div className="flex items-center justify-between">
        <Logo />
        <span className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-muted"><RecDot /> Linked to laptop</span>
      </div>
      <h1 className="mt-10 text-4xl">Send your clips</h1>
      <p className="mt-2 text-muted">They show up on the laptop as soon as they finish uploading.{demo && ' Demo mode keeps the first 10 seconds of each.'}</p>

      <div className="mt-8 grid gap-3">
        <label className="block">
          <input type="file" accept="video/*" capture="environment" hidden onChange={(e) => send(Array.from(e.target.files || []))} />
          <span className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-2xl bg-rec py-5 font-display text-xl font-bold shadow-[0_10px_40px_-10px_#FF3B30] active:scale-[.98]">
            <span className="h-4 w-4 rounded-full bg-white" /> Record a clip
          </span>
        </label>
        <label className="block">
          <input type="file" accept="video/*" multiple hidden onChange={(e) => send(Array.from(e.target.files || []))} />
          <span className="flex w-full cursor-pointer items-center justify-center rounded-2xl border border-white/15 py-4 font-semibold active:scale-[.98]">
            Choose from gallery
          </span>
        </label>
      </div>

      {pct !== null && (
        <div className="mt-6">
          <div className="flex justify-between font-mono text-xs text-muted"><span>Uploading{queued > 1 ? ` (${queued} left)` : ''}</span><span>{pct}%</span></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
            <motion.div className="h-full bg-amber" animate={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      <ErrorNote error={error} />

      <p className="mt-10 font-mono text-[11px] uppercase tracking-widest text-muted">On the laptop · {clips.length}</p>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        <AnimatePresence>
          {clips.map((c) => (
            <motion.li key={c.name} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}
              className="relative aspect-[9/16] overflow-hidden rounded-lg bg-surface">
              <img src={c.thumb} alt="" className="h-full w-full object-cover" />
              <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 font-mono text-[10px]">{c.duration.toFixed(0)}s</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {clips.length > 0 && <Button variant="ghost" className="mt-8" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Send another</Button>}
    </main>
  )
}
