import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Button, Card, ErrorNote, Eyebrow } from '../../components/ui'
import { api, type Plan } from '../../lib/api'
import { VoiceSession, type Turn } from '../../lib/voice'
import type { StudioCtx } from '../Studio'

const OPENER = "What's today's video about?"

export default function PlanStep({ status, plan, setPlan, next }: StudioCtx) {
  const [mode, setMode] = useState<'voice' | 'text'>(status.mock ? 'text' : 'voice')
  const [note, setNote] = useState<string | null>(status.mock ? 'Voice needs an xAI key, so Direk is using text chat.' : null)
  const [redo, setRedo] = useState(!plan)

  if (plan && !redo) return <PlanView plan={plan} onRedo={() => setRedo(true)} next={next} />

  const finish = (p: Plan) => { setPlan(p); setRedo(false) }
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <Eyebrow>Take 2 · Plan</Eyebrow>
        <h1 className="mt-3 text-4xl sm:text-5xl">Talk it through with Direk.</h1>
        <p className="mt-4 max-w-md text-muted">
          Five quick questions, out loud. Direk turns your answers into a shot list built around your style.
        </p>
        <ContextPanel />
        {note && <p className="mt-6 rounded-xl border border-ochre/30 bg-amber/10 px-4 py-3 text-sm text-ochre">{note}</p>}
      </div>
      {mode === 'voice'
        ? <VoiceInterview onPlan={finish} onFail={(msg) => { setNote(`${msg}. Switched to text chat.`); setMode('text') }} />
        : <TextInterview onPlan={finish} />}
    </div>
  )
}

async function makePlan(turns: Turn[], force: boolean): Promise<{ reply?: string; plan?: Plan }> {
  const messages = turns.map(({ role, content }) => ({ role, content }))
  return api(`/api/interview${force ? '?force=true' : ''}`, { json: { messages } })
}

function VoiceInterview({ onPlan, onFail }: { onPlan: (p: Plan) => void; onFail: (msg: string) => void }) {
  const [state, setState] = useState<'idle' | 'connecting' | 'listening' | 'speaking'>('idle')
  const [turns, setTurns] = useState<Turn[]>([])
  const [level, setLevel] = useState(0)
  const [muted, setMuted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sess = useRef<VoiceSession | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => () => sess.current?.stop(), [])
  useEffect(() => { scroller.current?.scrollTo({ top: 1e6, behavior: 'smooth' }) }, [turns])

  async function toggle() {
    if (!sess.current) {
      const s = new VoiceSession({
        onTurns: setTurns, onState: setState, onLevel: setLevel,
        onError: (m) => setError(m),
      })
      sess.current = s
      try {
        await s.start()
      } catch (e) {
        s.stop(); sess.current = null
        onFail((e as Error).message || 'Voice failed')
      }
      return
    }
    sess.current.setMuted(!muted)
    setMuted(!muted)
  }

  async function finish() {
    setBusy(true); setError(null)
    try {
      const t = sess.current?.transcript() || turns
      sess.current?.stop(); sess.current = null
      const r = await makePlan(t, true)
      if (r.plan) onPlan(r.plan)
      else setError('Direk needs a bit more. Answer one more question.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const live = state !== 'idle'
  const label = { idle: 'Tap to talk to Direk', connecting: 'Connecting to Grok Voice…', listening: muted ? 'Muted' : 'Listening…', speaking: 'Direk is talking' }[state]
  const userTurns = turns.filter((t) => t.role === 'user').length

  return (
    <Card className="flex flex-col items-center p-6 sm:p-8">
      <div className="relative my-4 grid place-items-center">
        <motion.span
          className="absolute h-44 w-44 rounded-full bg-rec/20"
          animate={{ scale: state === 'speaking' ? [1, 1.12, 1] : 1 + Math.min(level * 3, 0.5) }}
          transition={state === 'speaking' ? { duration: 1.2, repeat: Infinity } : { duration: 0.08 }}
        />
        <button
          onClick={toggle}
          aria-label={live ? (muted ? 'Unmute microphone' : 'Mute microphone') : 'Start voice interview'}
          className={`relative grid h-32 w-32 place-items-center rounded-full text-surface border-[1.5px] border-ink shadow-hard transition ${muted ? 'bg-ink/15' : 'bg-rec hover:scale-105'}`}
        >
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
            {muted && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </div>
      <p className="font-mono text-xs uppercase tracking-widest text-muted">{label}</p>

      <div ref={scroller} className="mt-6 max-h-72 w-full space-y-3 overflow-y-auto" aria-live="polite">
        <AnimatePresence initial={false}>
          {turns.map((t, i) => (
            <motion.div key={i} data-turn={t.role} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${t.role === 'user' ? 'ml-auto bg-ink/10' : 'bg-surface-2 text-ink/90'}`}>
              <span className="mb-0.5 block font-mono text-[10px] uppercase tracking-widest text-muted">{t.role === 'user' ? 'You' : 'Direk'}</span>
              {t.content}{t.partial && <span className="animate-pulse">▍</span>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <ErrorNote error={error} />
      {live && (
        <Button size="lg" className="mt-6" busy={busy} disabled={userTurns < 1} onClick={finish}>
          Make my shot list
        </Button>
      )}
    </Card>
  )
}

function TextInterview({ onPlan }: { onPlan: (p: Plan) => void }) {
  const [turns, setTurns] = useState<Turn[]>([{ role: 'assistant', content: OPENER }])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => { scroller.current?.scrollTo({ top: 1e6, behavior: 'smooth' }) }, [turns])

  async function send(force = false) {
    const next = text.trim() ? [...turns, { role: 'user' as const, content: text.trim() }] : turns
    setTurns(next); setText(''); setBusy(true); setError(null)
    try {
      const r = await makePlan(next, force)
      if (r.plan) onPlan(r.plan)
      else if (r.reply) setTurns([...next, { role: 'assistant', content: r.reply }])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const answered = turns.filter((t) => t.role === 'user').length
  return (
    <Card className="flex flex-col p-5 sm:p-6">
      <div ref={scroller} className="max-h-96 min-h-64 space-y-3 overflow-y-auto">
        {turns.map((t, i) => (
          <div key={i} data-turn={t.role} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${t.role === 'user' ? 'ml-auto bg-ink/10' : 'bg-surface-2'}`}>
            <span className="mb-0.5 block font-mono text-[10px] uppercase tracking-widest text-muted">{t.role === 'user' ? 'You' : 'Direk'}</span>
            {t.content}
          </div>
        ))}
        {busy && <div className="w-16 animate-pulse rounded-2xl bg-surface-2 px-4 py-2.5 text-sm">…</div>}
      </div>
      <ErrorNote error={error} />
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send() }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your answer"
          className="flex-1 rounded-full border border-line bg-bg px-4 py-2.5 text-sm focus:border-ochre focus:outline-none" />
        <Button type="submit" busy={busy} disabled={!text.trim()}>Send</Button>
      </form>
      {answered >= 2 && (
        <button className="mt-3 self-end text-xs text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => send(true)} disabled={busy}>
          That's enough, make my shot list
        </button>
      )}
    </Card>
  )
}

/** Optional context for the plan: ride a trend or fit a sponsor (the original Direk features). */
function ContextPanel() {
  const [open, setOpen] = useState<'trend' | 'sponsor' | null>(null)
  const [ctx, setCtx] = useState<Record<string, any>>({})
  useEffect(() => { api('/api/status').then((s) => setCtx(s.context || {})) }, [])
  const pin = async (c: Record<string, any>) => { setCtx(await api('/api/context', { json: c })); setOpen(null) }

  return (
    <div className="mt-8">
      <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Optional context</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Chip active={!!ctx.trend} onClick={() => setOpen(open === 'trend' ? null : 'trend')}>
          {ctx.trend ? `Trend: ${ctx.trend.title}` : '+ Ride a trend'}
        </Chip>
        <Chip active={!!ctx.sponsor} onClick={() => setOpen(open === 'sponsor' ? null : 'sponsor')}>
          {ctx.sponsor ? `Sponsor: ${ctx.sponsor}` : '+ Sponsor brief'}
        </Chip>
        {(ctx.trend || ctx.sponsor) && (
          <button className="text-xs text-muted hover:text-ink" onClick={() => pin({ trend: null, sponsor: null, sponsor_must_say: null, sponsor_idea: null })}>clear</button>
        )}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-3">{open === 'trend' ? <TrendPicker onPin={pin} /> : <SponsorBrief onPin={pin} />}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Chip({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`max-w-full truncate rounded-full border px-3.5 py-1.5 text-sm transition ${active ? 'border-ochre bg-amber/10 text-ochre' : 'border-ink/15 text-ink/80 hover:border-ink/40'}`}>
      {children}
    </button>
  )
}

function TrendPicker({ onPin }: { onPin: (c: Record<string, any>) => void }) {
  const [niche, setNiche] = useState('food + day-in-the-life, Metro Manila')
  const [trends, setTrends] = useState<any[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function search() {
    setBusy(true); setError(null)
    try { setTrends((await api('/api/trends', { json: { niche } })).trends) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card className="space-y-3 p-4">
      <div className="flex gap-2">
        <input value={niche} onChange={(e) => setNiche(e.target.value)} className="flex-1 rounded-full border border-line bg-bg px-4 py-2 text-sm" aria-label="Your niche" />
        <Button variant="amber" busy={busy} onClick={search}>Find trends</Button>
      </div>
      <ErrorNote error={error} />
      {trends?.map((t) => (
        <button key={t.name} onClick={() => onPin({ trend: { title: t.remix_title, hook: t.remix_hook, how: t.how_to_make_it_yours } })}
          className="block w-full rounded-xl border border-line p-3 text-left text-sm hover:border-ochre/60">
          <span className="font-semibold">{t.remix_title}</span>
          <span className="mt-1 block text-xs text-muted">{t.name} · relevance {t.relevance_score}/10 · uniquely you {t.difference_score}/10</span>
        </button>
      ))}
    </Card>
  )
}

function SponsorBrief({ onPin }: { onPin: (c: Record<string, any>) => void }) {
  const [brief, setBrief] = useState('')
  const [res, setRes] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function check() {
    setBusy(true); setError(null)
    try { setRes(await api('/api/sponsor', { json: { brief } })) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card className="space-y-3 p-4">
      <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={4} placeholder="Paste the brand's DM or brief"
        className="w-full rounded-xl border border-line bg-bg p-3 text-sm" aria-label="Sponsor brief" />
      <Button variant="amber" busy={busy} disabled={brief.trim().length < 20} onClick={check}>Check this deal</Button>
      <ErrorNote error={error} />
      {res && (
        <div className="space-y-2 text-sm">
          <p><span className="font-semibold">{res.brand}</span> · fit {res.fit_score}/10</p>
          <ul className="space-y-1">{(res.red_flags || []).map((f: string) => <li key={f} className="text-rec-dark">⚑ {f}</li>)}</ul>
          <Button onClick={() => onPin({ sponsor: res.brand, sponsor_must_say: res.must_say, sponsor_idea: res.integration_ideas?.[0]?.idea })}>
            Build the plan around {res.brand}
          </Button>
        </div>
      )}
    </Card>
  )
}

function PlanView({ plan, onRedo, next }: { plan: Plan; onRedo: () => void; next: () => void }) {
  const key = 'direk-shots-' + (plan.title || '')
  const [checked, setChecked] = useState<number[]>(() => JSON.parse(localStorage.getItem(key) || '[]'))
  const toggle = (i: number) => {
    const n = checked.includes(i) ? checked.filter((x) => x !== i) : [...checked, i]
    setChecked(n); localStorage.setItem(key, JSON.stringify(n))
  }
  const shots = plan.shot_list || []
  return (
    <div className="grid gap-10 lg:grid-cols-[0.9fr_1.2fr]">
      <div>
        <Eyebrow>Take 2 · Plan</Eyebrow>
        <h1 className="mt-3 text-4xl sm:text-5xl">{plan.title || 'Your shot list'}</h1>
        <Card className="mt-6">
          <p className="font-mono text-[11px] uppercase tracking-widest text-ochre">Hook · first 2 seconds</p>
          <p className="mt-2 font-display text-2xl font-bold">“{plan.hook}”</p>
          {plan.script && <p className="mt-4 text-sm text-muted">{plan.script}</p>}
          {plan.sponsor_moment && <p className="mt-3 text-sm text-ochre">Sponsor: {plan.sponsor_moment}</p>}
        </Card>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={next}>Next: shoot →</Button>
          <button className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline" onClick={onRedo}>Redo the interview</button>
        </div>
      </div>
      <div>
        <p className="mb-3 font-mono text-[11px] uppercase tracking-widest text-muted">
          Shot list · {checked.length}/{shots.length} done · {plan.length_seconds || 30}s reel
        </p>
        <ol className="grid gap-2.5 sm:grid-cols-2">
          {shots.map((s, i) => {
            const on = checked.includes(i)
            return (
              <motion.li key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <label className={`flex h-full cursor-pointer gap-3 rounded-xl border p-3.5 transition ${on ? 'border-ochre/50 bg-amber/5' : 'border-line bg-surface hover:border-ink/30'}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(i)} className="mt-1 h-4 w-4 accent-[#b04c2f]" />
                  <span className="text-sm">
                    <span className="font-mono text-[10px] text-muted">SHOT {String(i + 1).padStart(2, '0')}{s.seconds ? ` · ${s.seconds}s` : ''}</span>
                    <span className={`mt-0.5 block font-medium ${on ? 'text-ink/50 line-through' : ''}`}>{s.shot}</span>
                    {s.tip && <span className="mt-1 block text-xs text-muted">{s.tip}</span>}
                  </span>
                </label>
              </motion.li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
