import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/ui'
import { api, isDemo, type Plan, type Profile, type Status } from '../lib/api'
import EditStep from './studio/EditStep'
import PlanStep from './studio/PlanStep'
import ShootStep from './studio/ShootStep'
import StyleStep from './studio/StyleStep'

const STEPS = ['Style', 'Plan', 'Shoot', 'Edit'] as const

export type StudioCtx = {
  status: Status
  demo: boolean
  sid: string
  uploadUrl: string
  profile: Profile | null
  setProfile: (p: Profile) => void
  plan: Plan | null
  setPlan: (p: Plan) => void
  next: () => void
}

export default function Studio() {
  const demo = isDemo()
  const [status, setStatus] = useState<Status | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [session, setSession] = useState<{ id: string; upload_url: string } | null>(null)
  const [step, setStep] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      try {
        const s = await api<Status>('/api/status')
        setStatus(s)
        if (!demo) setProfile(s.profile)
        setPlan(s.plan)
        // Reuse this tab's shoot session if it still exists, so a refresh doesn't lose phone uploads.
        const saved = sessionStorage.getItem('direk-session')
        if (saved) {
          const sess = JSON.parse(saved)
          const ok = await api(`/api/sessions/${sess.id}/clips`).then(() => true).catch(() => false)
          if (ok && sess.demo === demo) { setSession(sess); return }
        }
        const sess = await api<{ id: string; upload_url: string }>('/api/sessions', { json: { demo } })
        sessionStorage.setItem('direk-session', JSON.stringify({ ...sess, demo }))
        setSession(sess)
      } catch (e) {
        setError((e as Error).message)
      }
    })()
  }, [demo])

  if (error) return <p className="p-10 text-rec">Could not reach the Direk server: {error}</p>
  if (!status || !session) return <div className="grid min-h-screen place-items-center text-muted">Rolling camera…</div>

  const ctx: StudioCtx = {
    status, demo, sid: session.id, uploadUrl: session.upload_url,
    profile, setProfile, plan, setPlan, next: () => setStep((s) => Math.min(s + 1, 3)),
  }
  const done = [!!profile, !!plan, false, false]

  return (
    <div className="min-h-screen pb-16">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link to="/"><Logo /></Link>
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest">
          {demo && <span className="rounded-full bg-amber px-2.5 py-1 font-bold text-black">Demo<span className="hidden sm:inline"> · 10s clips</span></span>}
          <span className={`hidden rounded-full px-2.5 py-1 sm:inline ${status.mock ? 'bg-white/10 text-muted' : 'bg-rec/15 text-rec'}`}>
            {status.mock ? 'Offline answers' : `Grok live`}
          </span>
        </div>
      </header>

      <Timeline step={step} done={done} onPick={setStep} />

      <main className="mx-auto mt-8 max-w-6xl px-5">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.25 }}
          >
            {step === 0 && <StyleStep {...ctx} />}
            {step === 1 && <PlanStep {...ctx} />}
            {step === 2 && <ShootStep {...ctx} />}
            {step === 3 && <EditStep {...ctx} />}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  )
}

/** The stepper, drawn as a strip of film with a red playhead. */
function Timeline({ step, done, onPick }: { step: number; done: boolean[]; onPick: (i: number) => void }) {
  return (
    <nav aria-label="Studio steps" className="mx-auto max-w-6xl px-5">
      <div className="relative overflow-hidden rounded-xl bg-[#050507] ring-1 ring-line">
        <div className="sprockets h-3 bg-[#22222c]" />
        <ol className="grid grid-cols-4 gap-px bg-[#22222c]">
          {STEPS.map((label, i) => {
            const active = i === step
            return (
              <li key={label} className="relative bg-[#050507]">
                <button
                  onClick={() => onPick(i)}
                  aria-current={active ? 'step' : undefined}
                  className={`relative flex w-full flex-col items-start gap-1 px-3 py-3 text-left transition sm:px-5 sm:py-4 ${active ? 'bg-surface' : 'hover:bg-surface/60'}`}
                >
                  <span className="font-mono text-[10px] tracking-widest text-muted">00:{String(i * 15).padStart(2, '0')}:00</span>
                  <span className={`flex items-center gap-2 font-display text-base font-bold sm:text-lg ${active ? 'text-white' : 'text-white/50'}`}>
                    {done[i] && !active ? <span className="text-amber">✓</span> : <span className="font-mono text-xs text-muted">{i + 1}</span>}
                    {label}
                  </span>
                  {active && (
                    <motion.span layoutId="playhead" className="absolute inset-x-0 bottom-0 h-[3px] bg-rec shadow-[0_0_12px_#FF3B30]" />
                  )}
                </button>
              </li>
            )
          })}
        </ol>
        <div className="sprockets h-3 bg-[#22222c]" />
      </div>
    </nav>
  )
}
