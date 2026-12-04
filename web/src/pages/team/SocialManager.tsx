import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Button, Card, Empty, ErrorNote, Skeleton, Tag } from '../../components/ui'
import { api } from '../../lib/api'

type Post = { date: string; time: string; platform: string; format: string; idea: string; caption: string; hashtags: string[] }
type Calendar = { posts: Post[]; timing_note?: string; start: string; _demo?: boolean }

const dayName = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short' })
const dayNum = (d: string) => new Date(d + 'T00:00:00').getDate()

export default function SocialManager() {
  const [cal, setCal] = useState<Calendar | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pick, setPick] = useState<Post | null>(null)

  async function draft() {
    setBusy(true); setError(null)
    try {
      const c = await api<Calendar>('/api/team/social', { method: 'POST' })
      setCal(c); setPick(c.posts[0] || null)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  useEffect(() => {   // show the last drafted calendar, if any
    api<Calendar>('/api/team/social').then((c) => { setCal(c); setPick(c.posts[0] || null) }).catch(() => {})
  }, [])

  if (!cal) {
    return (
      <Empty title="No calendar yet" body="Direk drafts two weeks of posts from your brand profile and today's plan.">
        <Button busy={busy} onClick={draft}>{busy ? 'Drafting…' : 'Draft my 2-week calendar'}</Button>
        <ErrorNote error={error} />
        {busy && <div className="mt-4 grid grid-cols-7 gap-1.5">{Array.from({ length: 14 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>}
      </Empty>
    )
  }

  // 14-day grid starting at the calendar's first day
  const start = new Date(cal.start + 'T00:00:00')
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(start); d.setDate(start.getDate() + i)
    return d.toLocaleDateString('en-CA')
  })
  const byDate = Object.fromEntries(cal.posts.map((p) => [p.date, p]))

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted">{cal.posts.length} posts · next 14 days · Manila time</p>
          {cal._demo && <Tag tone="tan">Demo answer</Tag>}
        </div>
        <ol className="mt-4 grid grid-cols-7 gap-1.5">
          {days.map((d) => {
            const p = byDate[d]
            const on = pick?.date === d
            return (
              <li key={d}>
                <button disabled={!p} onClick={() => p && setPick(p)}
                  className={`flex h-20 w-full flex-col items-start rounded-lg border-[1.5px] p-1.5 text-left transition sm:h-24 sm:p-2 ${p ? (on ? 'border-ink bg-amber shadow-hard-sm' : 'border-ink bg-surface hover:bg-surface-2') : 'border-line bg-bg/60 text-muted'}`}>
                  <span className="font-mono text-[10px] uppercase">{dayName(d)}</span>
                  <span className="font-display text-lg font-semibold leading-none">{dayNum(d)}</span>
                  {p && <span className="mt-auto hidden truncate text-[10px] sm:block">{p.time} · {p.format}</span>}
                </button>
              </li>
            )
          })}
        </ol>
        {cal.timing_note && <p className="mt-4 text-xs text-muted">{cal.timing_note}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <a href="/api/team/social.csv" download><Button>Export .csv</Button></a>
          <Button variant="ghost" busy={busy} onClick={draft}>Redraft</Button>
        </div>
      </Card>
      {pick && (
        <motion.div key={pick.date} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="h-full" >
            <div id="post-detail" tabIndex={-1} className="outline-none">
              <p className="font-mono text-[11px] uppercase tracking-widest text-rec-dark">
                {new Date(pick.date + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'long', month: 'short', day: 'numeric' })} · {pick.time}
              </p>
              <h3 className="mt-2 text-2xl">{pick.idea}</h3>
              <p className="mt-1 text-sm text-muted">{pick.platform} · {pick.format}</p>
              <p className="mt-4 rounded-xl border border-line bg-bg p-3 text-sm">{pick.caption}</p>
              <p className="mt-3 flex flex-wrap gap-1.5">{pick.hashtags.map((h) => <span key={h} className="rounded-full bg-sky/50 px-2 py-0.5 text-xs">{h}</span>)}</p>
              <p className="mt-5 text-xs text-muted">Preview: Direk doesn't post for you yet. Copy this into your app when it's time.</p>
            </div>
          </Card>
        </motion.div>
      )}
    </div>
  )
}
