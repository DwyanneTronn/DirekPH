import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import type { Profile } from '../lib/api'

type Field = { label: string; value: React.ReactNode }

function fields(p: Profile): Field[] {
  const c = p.caption_style || {}
  const mix = p.language_mix || {}
  const en = Math.round((mix.english ?? 0.5) * 100)
  return [
    { label: 'Vibe', value: p.summary },
    {
      label: 'Captions',
      value: (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="rounded-md px-2 py-0.5 font-display font-bold" style={{ background: '#000', color: c.highlight_color || '#FFD23F' }}>
            {c.casing === 'upper' ? 'AA' : c.casing === 'lower' ? 'aa' : 'Aa'}
          </span>
          {[c.font_feel, c.size, c.position].filter(Boolean).join(' · ')}
          <span className="h-3 w-3 rounded-full ring-1 ring-ink/30" style={{ background: c.color }} />
          <span className="h-3 w-3 rounded-full ring-1 ring-ink/30" style={{ background: c.highlight_color }} />
        </span>
      ),
    },
    { label: 'Pacing', value: p.avg_shot_seconds ? `${p.avg_shot_seconds}s average shot` : undefined },
    { label: 'Hook', value: p.hook_pattern },
    { label: 'Tone', value: p.tone_of_voice },
    {
      label: 'Language',
      value: (
        <span className="flex items-center gap-3">
          <span className="relative h-2 w-28 overflow-hidden rounded-full bg-amber/30">
            <motion.span className="absolute inset-y-0 left-0 bg-amber" initial={{ width: 0 }} animate={{ width: `${en}%` }} transition={{ duration: 0.8 }} />
          </span>
          {en}% English · {100 - en}% Tagalog
        </span>
      ),
    },
    { label: 'Music', value: p.music_mood },
    { label: 'Signature moves', value: p.signature_moves?.length ? <Chips items={p.signature_moves} tone="amber" /> : undefined },
    { label: 'Never do', value: p.never_do?.length ? <Chips items={p.never_do} tone="rec" /> : undefined },
  ].filter((f) => f.value)
}

function Chips({ items, tone }: { items: string[]; tone: 'amber' | 'rec' }) {
  const cls = tone === 'amber' ? 'border-ink bg-amber/40 text-ink' : 'border-ink bg-rec/15 text-rec-dark'
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((i) => <span key={i} className={`rounded-full border px-2.5 py-0.5 text-xs ${cls}`}>{i}</span>)}
    </span>
  )
}

/** Brand profile card. With `animate`, fields type in one by one, like Direk is writing them live. */
export default function ProfileCard({ profile, animate = false, title = 'Brand profile' }: { profile: Profile; animate?: boolean; title?: string }) {
  const all = fields(profile)
  // Fields type in one by one. Give the card a new `key` to replay the animation for a new profile.
  const [shown, setShown] = useState(animate ? 0 : all.length)
  useEffect(() => {
    if (!animate) return
    const id = setInterval(() => setShown((n) => (n >= all.length ? (clearInterval(id), n) : n + 1)), 420)
    return () => clearInterval(id)
  }, [animate, all.length])

  return (
    <div className="relative overflow-hidden rounded-2xl border-[1.5px] border-ink bg-surface">
      <div className="flex items-center justify-between border-b border-line bg-surface-2 px-5 py-3">
        <span className="font-display text-sm font-bold">{title}</span>
        <span className="font-mono text-[11px] uppercase tracking-widest text-muted">
          {Math.min(shown, all.length) < all.length ? `learning ${shown}/${all.length}` : 'locked in'}
        </span>
      </div>
      <dl className="divide-y divide-line/70">
        <AnimatePresence initial={false}>
          {all.slice(0, shown).map((f) => (
            <motion.div
              key={f.label}
              initial={{ opacity: 0, x: -12, backgroundColor: 'rgba(227,176,75,0.35)' }}
              animate={{ opacity: 1, x: 0, backgroundColor: 'rgba(227,176,75,0)' }}
              transition={{ duration: 0.5 }}
              className="grid grid-cols-[110px_1fr] gap-3 px-5 py-3 text-sm"
            >
              <dt className="font-mono text-[11px] uppercase tracking-wider text-muted pt-0.5">{f.label}</dt>
              <dd className="text-ink">{f.value}</dd>
            </motion.div>
          ))}
        </AnimatePresence>
      </dl>
      {shown < all.length && (
        <div className="space-y-2 px-5 py-4">
          {[0, 1].map((i) => <div key={i} className="h-3 animate-pulse rounded bg-ink/5" style={{ width: `${70 - i * 25}%` }} />)}
        </div>
      )}
    </div>
  )
}
