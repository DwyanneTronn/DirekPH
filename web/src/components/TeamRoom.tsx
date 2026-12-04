import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { agentById, type Agent } from '../lib/team'
import AgentAvatar from './AgentAvatar'
import { Card, RecDot } from './ui'

export type TeamEvent = { t: number; kind: string; msg: string; agent?: Agent['id']; to?: Agent['id'] }

const CREW: Agent['id'][] = ['director', 'producer', 'editor']

/**
 * Live view of the team making a reel. Every row is a real pipeline event from the render job
 * (streamed over SSE); handoff rows are the moments one agent passes work to the next.
 */
export default function TeamRoom({ events, running }: { events: TeamEvent[]; running: boolean }) {
  const feed = useRef<HTMLOListElement>(null)
  useEffect(() => { feed.current?.scrollTo({ top: 1e6, behavior: 'smooth' }) }, [events])

  const last = events[events.length - 1]
  const finished = !running && last?.kind === 'done'
  const active: Agent['id'] | null = running ? (last?.to || last?.agent || 'director') : null
  const handedOff = new Set(events.filter((e) => e.to).map((e) => e.agent))
  const state = (id: Agent['id']) =>
    finished || handedOff.has(id) ? 'done' : id === active ? 'working' : events.some((e) => e.agent === id) ? 'working' : 'waiting'

  return (
    <Card className="mt-6 p-0">
      <div className="flex items-center justify-between border-b-[1.5px] border-ink px-4 py-2.5">
        <span className="font-mono text-[11px] uppercase tracking-widest text-muted">Team room</span>
        {running && <span className="flex items-center gap-2 font-mono text-[11px] font-semibold text-rec"><RecDot /> REC</span>}
        {finished && <span className="font-mono text-[11px] font-semibold text-sage-dark">WRAPPED</span>}
      </div>

      {/* the crew: who is working right now */}
      <div className="grid grid-cols-3 border-b border-line bg-surface-2/60">
        {CREW.map((id, i) => {
          const a = agentById(id)
          const st = state(id)
          return (
            <div key={id} className="relative flex flex-col items-center gap-1.5 px-2 py-4 text-center">
              {i > 0 && <span className="absolute left-0 top-1/2 h-px w-3 -translate-x-1/2 bg-ink/30" aria-hidden />}
              <motion.div animate={st === 'working' && id === active ? { y: [0, -3, 0] } : { y: 0 }} transition={{ repeat: Infinity, duration: 1.1 }}>
                <AgentAvatar agent={a} active={id === active} />
              </motion.div>
              <span className="font-display text-sm font-semibold">{a.role}</span>
              <span className={`font-mono text-[10px] uppercase tracking-wider ${st === 'done' ? 'text-sage-dark' : id === active ? 'text-rec-dark' : 'text-muted'}`}>
                {st === 'done' ? '✓ done' : id === active ? 'working…' : 'waiting'}
              </span>
            </div>
          )
        })}
      </div>

      <ol ref={feed} className="max-h-80 space-y-2 overflow-y-auto p-4" aria-live="polite">
        <AnimatePresence initial={false}>
          {events.map((e, i) => {
            const a = agentById(e.agent || 'editor')
            if (e.to) {
              const b = agentById(e.to)
              return (
                <motion.li key={i} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
                  data-handoff={`${a.id}-${b.id}`}
                  className="rounded-xl border-[1.5px] border-ink bg-amber/30 px-3 py-2.5 text-sm">
                  <span className="flex items-center gap-2 font-semibold">
                    <AgentAvatar agent={a} size="sm" /> {a.role} <span aria-label="hands off to">→</span> <AgentAvatar agent={b} size="sm" /> {b.role}
                  </span>
                  <span className="mt-1 block text-ink/80">“{e.msg}”</span>
                </motion.li>
              )
            }
            const color = { hook: 'text-ochre font-semibold', cut: 'text-ochre', done: 'text-sage-dark font-semibold', error: 'text-rec-dark', start: 'font-semibold' }[e.kind] || 'text-ink/80'
            return (
              <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex gap-2.5 text-[13px] leading-snug">
                <span className="w-10 shrink-0 pt-0.5 text-right font-mono text-[11px] text-muted">{e.t.toFixed(1)}s</span>
                <span className="shrink-0 font-semibold">{a.role}</span>
                <span className={color}>{e.msg}</span>
              </motion.li>
            )
          })}
        </AnimatePresence>
        {running && <li className="animate-pulse pl-12 text-muted">…</li>}
      </ol>
    </Card>
  )
}
