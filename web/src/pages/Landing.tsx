import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PhoneFrame, { PhoneVideo } from '../components/PhoneFrame'
import ProfileCard from '../components/ProfileCard'
import AgentAvatar from '../components/AgentAvatar'
import { Button, Card, ErrorNote, Eyebrow, Logo, RecDot, Tag } from '../components/ui'
import { api, type Profile } from '../lib/api'
import { TEAM } from '../lib/team'

const RAW = ['/demo/raw1.mp4', '/demo/raw2.mp4', '/demo/raw3.mp4', '/demo/raw4.mp4']

const STEPS = [
  { n: '01', title: 'Style', body: 'Upload 3 past videos. Direk learns your captions, pacing, hooks, tone and Taglish mix.' },
  { n: '02', title: 'Plan', body: 'Talk it out with Direk by voice. Get a shot list built around your style, a trend or a sponsor.' },
  { n: '03', title: 'Shoot', body: 'Film on your phone like always. Scan the QR and your clips land on the laptop instantly.' },
  { n: '04', title: 'Edit', body: 'Direk picks the hook, cuts the dead air, styles captions and hands you a finished vertical reel.' },
]

const SAMPLE: Profile = {
  summary: 'Chill Katipunan student vlogger: cozy cafés, quick cuts, deadpan Taglish captions',
  caption_style: { font_feel: 'bold', size: 'medium', position: 'center', casing: 'lower', color: '#FFFFFF', highlight_color: '#FFD23F' },
  avg_shot_seconds: 1.6,
  hook_pattern: 'Opens on the food or a POV shot with a one-line question caption',
  tone_of_voice: 'Deadpan, self-aware, a little kilig',
  language_mix: { english: 0.55, tagalog: 0.45 },
  signature_moves: ["'rate ko 'to' score at the end", 'slow-mo first bite', 'jeep/LRT commute b-roll'],
  never_do: ['shouting hooks', 'fake reactions'],
}

export default function Landing() {
  useEffect(() => {   // the waitlist QR links to /#waitlist: scroll there once rendered
    if (location.hash === '#waitlist') setTimeout(() => document.getElementById('waitlist')?.scrollIntoView({ behavior: 'smooth' }), 300)
  }, [])
  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <a href="#waitlist" className="hidden px-3 text-sm text-muted hover:text-ink sm:block">Waitlist</a>
          <Link to="/studio"><Button size="md">Try it live</Button></Link>
        </nav>
      </header>

      <Hero />
      <Team />
      <HowItWorks />
      <SampleProfile />
      <FilipinoStrip />
      <Waitlist />

      <footer className="border-t border-line px-5 py-10 text-center text-sm text-muted">
        <Logo className="mb-3 text-ink" />
        <p>Built at the SapinSapin AI x BetterGov buildathon</p>
      </footer>
    </div>
  )
}

function Hero() {
  return (
    <section className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-8 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
      <div className="relative">
        <Eyebrow className="mb-5 flex items-center gap-2"><RecDot /> Built for Filipino creators</Eyebrow>
        <h1 className="text-5xl leading-[0.95] sm:text-6xl lg:text-7xl">
          Your AI <em className="text-rec">content team.</em>
        </h1>
        <p className="mt-6 max-w-lg text-xl leading-snug">
          You shoot. Direk's director, producer and editor plan it, cut it and caption it, in your style.
        </p>
        <p className="mt-3 max-w-lg text-muted">
          Everything a creator would hire a team for, from the shot list to the sponsor reply, in one place.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/studio"><Button size="lg">Try it live</Button></Link>
          <a href="#waitlist"><Button size="lg" variant="ghost">Join the waitlist</Button></a>
        </div>
      </div>
      <BeforeAfter />
    </section>
  )
}

/** Looping before/after: the raw clips grid, then the finished reel in a phone frame. */
function BeforeAfter() {
  return (
    <div className="relative grid grid-cols-[1fr_auto_1.15fr] items-center gap-3 sm:gap-5">
      <div>
        <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.2em] text-muted">Raw clips</p>
        <div className="grid grid-cols-2 gap-2">
          {RAW.map((src, i) => (
            <motion.div
              key={src}
              className="aspect-[9/16] overflow-hidden rounded-xl bg-surface ring-1 ring-ink/10"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 * i }}
            >
              <video src={src} className="h-full w-full object-cover opacity-80" autoPlay loop muted playsInline />
            </motion.div>
          ))}
        </div>
      </div>
      <div className="flex flex-col items-center gap-2" aria-hidden>
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="block h-1.5 w-1.5 rounded-full bg-rec"
            animate={{ x: [-10, 10], opacity: [0, 1, 0] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
          />
        ))}
      </div>
      <div>
        <p className="mb-3 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-ochre">Finished reel</p>
        <PhoneFrame>
          <PhoneVideo src="/demo/reel.mp4" poster="/demo/reel.jpg" />
        </PhoneFrame>
      </div>
    </div>
  )
}

function Team() {
  return (
    <section id="team" className="mx-auto max-w-6xl px-5 py-20">
      <Eyebrow>Meet the team</Eyebrow>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <h2 className="max-w-2xl text-4xl sm:text-5xl">Six roles. One app. Zero hiring.</h2>
        <p className="flex items-center gap-2 text-sm text-muted"><Tag tone="sage">Live</Tag> works today · <Tag tone="sky">Preview</Tag> early, sample data</p>
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TEAM.map((a, i) => (
          <motion.li
            key={a.id}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ delay: i * 0.06 }}
          >
            <Link to={a.href} className="group block h-full">
              <Card className={`flex h-full flex-col transition group-hover:-translate-y-0.5 group-hover:shadow-hard ${a.status === 'PREVIEW' ? 'border-dashed' : ''}`}>
                <div className="flex items-start justify-between">
                  <AgentAvatar agent={a} size="lg" />
                  <Tag tone={a.status === 'LIVE' ? 'sage' : 'sky'}>{a.status === 'LIVE' ? <><RecDot className="h-2 w-2" /> Live</> : 'Preview'}</Tag>
                </div>
                <h3 className="mt-5 text-2xl">{a.role}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{a.does}</p>
                <span className="mt-4 text-sm font-semibold text-rec-dark group-hover:underline">
                  {a.status === 'LIVE' ? 'Try it in the studio →' : 'See the preview →'}
                </span>
              </Card>
            </Link>
          </motion.li>
        ))}
      </ul>
    </section>
  )
}

function HowItWorks() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <Eyebrow>How it works</Eyebrow>
      <h2 className="mt-3 text-4xl sm:text-5xl">Four takes. One reel.</h2>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <motion.div
            key={s.n}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ delay: i * 0.08 }}
          >
            <Card className="h-full transition hover:border-rec/50">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-muted">TAKE {s.n}</span>
                {i === 3 ? <RecDot /> : <span className="h-2.5 w-2.5 rounded-full bg-ink/15" />}
              </div>
              <h3 className="mt-6 text-2xl">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.body}</p>
            </Card>
          </motion.div>
        ))}
      </div>
    </section>
  )
}

function SampleProfile() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 lg:grid-cols-2">
      <div>
        <Eyebrow>Your style, written down</Eyebrow>
        <h2 className="mt-3 text-4xl sm:text-5xl">Direk studies you before it touches a clip.</h2>
        <p className="mt-5 max-w-md text-muted">
          From three past videos, Direk builds a brand profile: caption look, pacing, how you open, how you talk, and
          what you'd never do. Every plan and every cut follows it.
        </p>
      </div>
      <ProfileCard profile={SAMPLE} title="Sample brand profile" />
    </section>
  )
}

function FilipinoStrip() {
  const items = ['Taglish-native', 'Food & day-in-the-life', 'Sponsor-ready', 'Phone-first', 'Trends, your way']
  return (
    <section className="relative my-10 overflow-hidden border-y border-line bg-surface py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 md:flex-row md:items-center md:justify-between">
        <h2 className="text-3xl sm:text-4xl">Built for <span className="text-ochre">Filipino creators</span>.</h2>
        <div className="flex flex-wrap gap-2">
          {items.map((i) => <span key={i} className="rounded-full border border-ink/10 px-4 py-2 text-sm text-ink/80">{i}</span>)}
        </div>
      </div>
    </section>
  )
}

const TYPES = ['Food', 'Day-in-the-life / vlog', 'Beauty & fashion', 'Comedy', 'Small business', 'Other']

export function WaitlistForm({ compact = false }: { compact?: boolean }) {
  const [form, setForm] = useState({ name: '', handle: '', content_type: TYPES[0] })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const r = await api<{ count: number }>('/api/waitlist', { json: form })
      setDone(r.count)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (done !== null) {
    return (
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-2xl border border-ochre/40 bg-amber/10 p-6 text-center">
        <p className="font-display text-2xl font-bold">You're on the list.</p>
        <p className="mt-1 text-muted">Creator #{done}. We'll message {form.handle} when your spot opens.</p>
      </motion.div>
    )
  }

  const input = 'w-full rounded-xl border border-line bg-surface px-4 py-3 text-ink placeholder:text-ink/30 focus:border-ochre focus:outline-none'
  return (
    <form onSubmit={submit} className={`grid gap-3 ${compact ? '' : 'sm:grid-cols-2'}`}>
      <label className="grid gap-1.5 text-sm text-muted">
        Name
        <input className={input} required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name" autoComplete="name" />
      </label>
      <label className="grid gap-1.5 text-sm text-muted">
        Handle
        <input className={input} required minLength={2} value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} placeholder="@yourhandle" autoCapitalize="none" />
      </label>
      <label className={`grid gap-1.5 text-sm text-muted ${compact ? '' : 'sm:col-span-2'}`}>
        What do you make?
        <select className={input} value={form.content_type} onChange={(e) => setForm({ ...form, content_type: e.target.value })}>
          {TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <div className={compact ? '' : 'sm:col-span-2'}>
        <ErrorNote error={error} />
        <Button type="submit" size="lg" busy={busy} className="mt-2 w-full">Join the waitlist</Button>
      </div>
    </form>
  )
}

function Waitlist() {
  return (
    <section id="waitlist" className="mx-auto max-w-3xl scroll-mt-10 px-5 py-20">
      <Card className="p-6 sm:p-10">
        <Eyebrow>Early access</Eyebrow>
        <h2 className="mt-3 text-4xl">Get Direk on your next shoot.</h2>
        <p className="mb-8 mt-3 text-muted">We're onboarding a small batch of creators first. Free while in beta.</p>
        <WaitlistForm />
      </Card>
    </section>
  )
}
