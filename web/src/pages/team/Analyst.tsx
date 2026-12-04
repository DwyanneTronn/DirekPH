import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Button, Card, ErrorNote, Skeleton, Tag } from '../../components/ui'
import { api } from '../../lib/api'

type Group = { label: string; posts: number; avg_views: number; avg_watch_pct: number }
type Post = { title: string; posted: string; views: number; avg_watch_pct: number; engagement_pct: number; hook: string; length_s: number }
type Summary = { sample: boolean; note: string; posts: Post[]; by_hook: Group[]; insights: { title: string; detail: string }[] }
type Idea = { title: string; why: string; hook: string; length_s: number }

const k = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

export default function Analyst() {
  const [s, setS] = useState<Summary | null>(null)
  const [ideas, setIdeas] = useState<Idea[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api<Summary>('/api/team/analyst').then(setS).catch((e) => setError(e.message)) }, [])

  async function suggest() {
    setBusy(true); setError(null)
    try { setIdeas((await api<{ ideas: Idea[] }>('/api/team/analyst/ideas', { method: 'POST' })).ideas) }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  if (!s) return error ? <ErrorNote error={error} /> : <Skeleton className="h-72" />
  const max = Math.max(...s.posts.map((p) => p.views))
  const posts = [...s.posts].sort((a, b) => b.views - a.views)

  return (
    <div className="space-y-6">
      <div role="note" className="flex flex-wrap items-center gap-3 rounded-xl border-[1.5px] border-dashed border-ink bg-tan/30 px-4 py-3 text-sm">
        <Tag tone="tan">Sample data</Tag>
        <span>These numbers are invented to show how the Analyst works. Connecting your TikTok or Instagram is not built yet.</span>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Views per post · last 10 (sample)</p>
          <ol className="mt-4 space-y-2">
            {posts.map((p, i) => (
              <li key={p.title} className="grid grid-cols-[1fr_auto] items-center gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate" title={p.title}>{p.title}</p>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2">
                    <motion.div className={`h-full rounded-full ${i < 3 ? 'bg-rec' : 'bg-tan'}`}
                      initial={{ width: 0 }} animate={{ width: `${(p.views / max) * 100}%` }} transition={{ delay: i * 0.04 }} />
                  </div>
                </div>
                <span className="w-24 text-right font-mono text-xs text-muted">{k(p.views)} · {p.avg_watch_pct}%</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted">Bar = views. Right: views · average % watched.</p>
        </Card>
        <div className="space-y-3">
          <h3 className="text-2xl">What's working</h3>
          {s.insights.map((ins) => (
            <Card key={ins.title} className="p-4">
              <p className="font-display text-lg font-semibold">{ins.title}</p>
              <p className="mt-1 text-sm text-muted">{ins.detail}</p>
            </Card>
          ))}
          <Card className="p-4">
            <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Average views by hook</p>
            <ul className="mt-2 space-y-1 text-sm">
              {s.by_hook.map((g) => <li key={g.label} className="flex justify-between"><span>{g.label}</span><span className="font-mono">{k(g.avg_views)}</span></li>)}
            </ul>
          </Card>
        </div>
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <Button busy={busy} onClick={suggest}>{ideas ? 'Suggest again' : 'Suggest my next 3 videos'}</Button>
          <span className="text-sm text-muted">Built from the sample data above.</span>
        </div>
        <ErrorNote error={error} />
        {ideas && (
          <ol className="mt-4 grid gap-4 md:grid-cols-3">
            {ideas.map((idea, i) => (
              <motion.li key={idea.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
                <Card className="h-full">
                  <p className="font-mono text-[11px] text-rec-dark">IDEA {i + 1} · ~{idea.length_s}s</p>
                  <h4 className="mt-2 font-display text-xl font-semibold">{idea.title}</h4>
                  <p className="mt-2 text-sm"><span className="font-semibold">Hook:</span> “{idea.hook}”</p>
                  <p className="mt-2 text-sm text-muted">{idea.why}</p>
                </Card>
              </motion.li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}
