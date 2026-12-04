import { motion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import AgentAvatar from '../components/AgentAvatar'
import Qr from '../components/Qr'
import { Button, Logo, RecDot, Tag } from '../components/ui'
import { api, type Status } from '../lib/api'
import { TEAM } from '../lib/team'

/**
 * /pitch: six full-screen slides. Arrow keys, space, PageUp/PageDown or scroll to move.
 * Claims come from the founder's creator interviews (BUILDATHON.md) and from the working app,
 * no invented market statistics. Pricing is marked as proposed.
 */
const SLIDES = ['Problem', 'Team', 'Demo', 'Why PH', 'Model', 'Roadmap'] as const

export default function Pitch() {
  const deck = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)

  const go = useCallback((n: number) => {
    const k = Math.max(0, Math.min(SLIDES.length - 1, n))
    deck.current?.children[k]?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    const el = deck.current
    if (!el) return
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setI(Number((e.target as HTMLElement).dataset.i))), { threshold: 0.6 })
    Array.from(el.children).forEach((c) => io.observe(c))
    const key = (e: KeyboardEvent) => {
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(i + 1) }
      if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); go(i - 1) }
    }
    window.addEventListener('keydown', key)
    return () => { io.disconnect(); window.removeEventListener('keydown', key) }
  }, [go, i])

  return (
    <div className="relative">
      <div ref={deck} className="h-[100svh] snap-y snap-proximity overflow-y-auto md:snap-mandatory">
        <Slide i={0} tone="bg-bg"><Problem /></Slide>
        <Slide i={1} tone="bg-surface"><TeamSlide /></Slide>
        <Slide i={2} tone="bg-amber"><Demo /></Slide>
        <Slide i={3} tone="bg-sky"><WhyPH /></Slide>
        <Slide i={4} tone="bg-bg"><Model /></Slide>
        <Slide i={5} tone="bg-sage"><Roadmap /></Slide>
      </div>
      <nav aria-label="Slides" className="fixed bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-surface px-3 py-2 shadow-hard-sm">
        {SLIDES.map((s, n) => (
          <button key={s} onClick={() => go(n)} aria-label={`Slide ${n + 1}: ${s}`} aria-current={n === i ? 'true' : undefined}
            className={`h-2.5 rounded-full border border-ink transition-all ${n === i ? 'w-7 bg-rec' : 'w-2.5 bg-surface-2'}`} />
        ))}
        <span className="ml-2 font-mono text-[11px] text-muted">{i + 1}/{SLIDES.length}</span>
      </nav>
    </div>
  )
}

function Slide({ i, tone, children }: { i: number; tone: string; children: React.ReactNode }) {
  return (
    <section data-i={i} className={`relative flex min-h-[100svh] snap-start items-center border-b-[1.5px] border-ink ${tone}`}>
      <div className="mx-auto w-full max-w-6xl px-6 pb-20 pt-20 sm:px-10 md:py-16">
        <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ amount: 0.4 }} transition={{ duration: 0.5 }}>
          {children}
        </motion.div>
      </div>
      <span className="absolute left-6 top-5 sm:left-10"><Logo className="text-xl" /></span>
      <span className="absolute right-6 top-6 font-mono text-xs uppercase tracking-widest text-ink/60 sm:right-10">{String(i + 1).padStart(2, '0')} · {SLIDES[i]}</span>
    </section>
  )
}

const Big = ({ children }: { children: React.ReactNode }) => <h1 className="text-5xl leading-[1] sm:text-7xl lg:text-8xl">{children}</h1>

function Problem() {
  const pains = [
    ['Nights lost to editing', 'Creators shoot in minutes, then spend the night in CapCut cutting and captioning.'],
    ['Trends everyone already did', "By the time a trend reaches you, the feed is full of copies. Staying relevant and different is hard."],
    ['Brand DMs with no manager', 'No one tells a 20-year-old creator about usage rights, exclusivity or what to charge.'],
  ]
  return (
    <>
      <Big>Creators are a one-person studio.</Big>
      <p className="mt-6 max-w-2xl text-xl text-muted">Abroad, you'd hire a producer. Here, you do it all at 2am. From our conversations with Filipino creators:</p>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {pains.map(([t, b], n) => (
          <div key={t} className="rounded-2xl border-[1.5px] border-ink bg-surface p-6 shadow-hard">
            <span className="font-mono text-xs text-rec-dark">0{n + 1}</span>
            <h3 className="mt-3 text-2xl">{t}</h3>
            <p className="mt-2 text-muted">{b}</p>
          </div>
        ))}
      </div>
    </>
  )
}

function TeamSlide() {
  return (
    <>
      <Big>An AI <em className="text-rec">content team</em> in one app.</Big>
      <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-3">
        {TEAM.map((a) => (
          <div key={a.id} className={`flex items-center gap-3 rounded-2xl border-[1.5px] border-ink bg-bg p-4 ${a.status === 'PREVIEW' ? 'border-dashed' : ''}`}>
            <AgentAvatar agent={a} />
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold leading-tight">{a.role}</p>
              <Tag tone={a.status === 'LIVE' ? 'sage' : 'sky'} className="mt-1">{a.status === 'LIVE' ? 'Live' : 'Preview'}</Tag>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-6 max-w-2xl text-muted">Director, Producer and Editor work end to end today. The other three are early previews.</p>
    </>
  )
}

function Demo() {
  const [url, setUrl] = useState('')
  useEffect(() => { api<Status>('/api/status').then((s) => setUrl(`${s.lan_url}/studio?demo=1`)).catch(() => {}) }, [])
  return (
    <div className="grid items-center gap-10 md:grid-cols-[1.3fr_1fr]">
      <div>
        <p className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest"><RecDot /> Live demo</p>
        <Big>Shoot. Upload. Reel.</Big>
        <p className="mt-6 max-w-lg text-xl">Style, plan, shoot and edit, live. In demo mode, real 4K phone clips become a captioned reel in under a minute on a laptop.</p>
        <Link to="/studio?demo=1" className="mt-8 inline-block"><Button size="lg" className="px-10 py-5 text-lg">Start the live demo →</Button></Link>
      </div>
      {url && (
        <div className="flex flex-col items-center gap-3">
          <Qr value={url} size={220} />
          <p className="font-mono text-xs">Follow along on your phone</p>
        </div>
      )}
    </div>
  )
}

function WhyPH() {
  const reasons = [
    ['Taglish-native', 'Interview, captions and hooks follow how each creator actually mixes English and Tagalog. Generic tools write textbook English.'],
    ['Phone-first by default', 'Creators here shoot and post from their phones. Direk takes clips straight from the camera roll over Wi-Fi.'],
    ['Brand deals are the income', 'Sponsorships are how most creators get paid, so the Account Manager sits next to the editor, not in a separate tool.'],
    ['We are the users', 'Built in Manila with the creators we interviewed. Start where we can talk to every user, then expand to the region.'],
  ]
  return (
    <>
      <Big>Why Filipino creators first.</Big>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {reasons.map(([t, b]) => (
          <div key={t} className="rounded-2xl border-[1.5px] border-ink bg-surface p-5">
            <h3 className="text-2xl">{t}</h3>
            <p className="mt-2 text-muted">{b}</p>
          </div>
        ))}
      </div>
    </>
  )
}

function Model() {
  const tiers = [
    { name: 'Free', price: '₱0', what: ['3 reels a month', 'Direk watermark', 'Style profile + shot lists'] },
    { name: 'Creator', price: '₱199/mo', what: ['Unlimited reels, no watermark', 'Voice planning', 'CapCut export + covers'], hot: true },
    { name: 'Team', price: '₱999/mo', what: ['Social Manager + Analyst', 'Account Manager for brand deals', 'Priority rendering'] },
  ]
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Big>Business model.</Big>
        <Tag tone="tan">Proposed pricing</Tag>
      </div>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {tiers.map((t) => (
          <div key={t.name} className={`rounded-2xl border-[1.5px] border-ink p-6 ${t.hot ? 'bg-amber shadow-hard' : 'bg-surface'}`}>
            <p className="font-mono text-xs uppercase tracking-widest">{t.name}</p>
            <p className="mt-2 font-display text-4xl font-semibold">{t.price}</p>
            <ul className="mt-4 space-y-1.5 text-sm">{t.what.map((w) => <li key={w}>· {w}</li>)}</ul>
          </div>
        ))}
      </div>
      <p className="mt-6 max-w-3xl text-muted">Later: a brand–creator marketplace. Creators already bring their sponsor DMs into Direk, so we learn which brands fit which creators before we build it.</p>
    </>
  )
}

function Roadmap() {
  const cols = [
    { when: 'Now', items: ['Director, Producer, Editor live', 'Voice planning with Grok', 'Phone-to-laptop shoot, captioned reel'] },
    { when: 'Next 2 weeks', items: ['5 creators using it weekly', 'First paying creator at ₱199', 'Social Manager posting after platform app review'] },
    { when: 'Next quarter', items: ['Analyst on real TikTok/IG analytics', 'Account Manager: contracts and invoices', 'Brand–creator marketplace pilot'] },
  ]
  return (
    <>
      <Big>Roadmap.</Big>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {cols.map((c, n) => (
          <div key={c.when} className="rounded-2xl border-[1.5px] border-ink bg-surface p-6">
            <p className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-rec-dark">{n === 0 && <RecDot />} {c.when}</p>
            <ul className="mt-4 space-y-2">{c.items.map((x) => <li key={x} className="text-lg leading-snug">{x}</li>)}</ul>
          </div>
        ))}
      </div>
      <div className="mt-10 flex flex-wrap gap-3">
        <Link to="/studio?demo=1"><Button size="lg">Try it live</Button></Link>
        <Link to="/#waitlist"><Button size="lg" variant="ghost">Join the waitlist</Button></Link>
      </div>
    </>
  )
}
