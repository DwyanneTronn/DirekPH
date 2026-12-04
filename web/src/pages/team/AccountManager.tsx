import { motion } from 'framer-motion'
import { useState } from 'react'
import { Button, Card, ErrorNote, Skeleton, Tag } from '../../components/ui'
import { api } from '../../lib/api'

type Result = {
  brand: string; summary: string; reply: string; rate_basis: string; _demo?: boolean
  rate_card: { item: string; price_php: string; note: string }[]
  deliverables: { item: string; due: string; owner: string }[]
  red_flags: string[]; questions: string[]
}

const SAMPLE_DM = `Hi! We're Kape Kalye 👋 We love your café content and would like to invite you for a paid collab for our new Ube Cold Foam. Deliverables: 1 TikTok video (30-45s) + 3 IG stories with link sticker, posted within the month. Must mention it's "the best ube drink in Manila" and use #KapeKalyePH. Let us know your rates!`

export default function AccountManager() {
  const [msg, setMsg] = useState('')
  const [res, setRes] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<number[]>([])
  const [copied, setCopied] = useState(false)

  async function run() {
    setBusy(true); setError(null); setDone([])
    try { setRes(await api<Result>('/api/team/account', { json: { message: msg } })) }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  async function copy() {
    if (!res) return
    await navigator.clipboard?.writeText(res.reply).catch(() => {})
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[0.9fr_1.3fr]">
      <Card>
        <label htmlFor="dm" className="font-mono text-[11px] uppercase tracking-widest text-muted">Brand's DM or brief</label>
        <textarea id="dm" value={msg} onChange={(e) => setMsg(e.target.value)} rows={9}
          placeholder="Paste the message from the brand"
          className="mt-2 w-full rounded-xl border-[1.5px] border-ink/30 bg-bg p-3 text-sm focus:border-ink focus:outline-none" />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button busy={busy} disabled={msg.trim().length < 20} onClick={run}>{busy ? 'Reading…' : 'Draft reply + rate card'}</Button>
          <button className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => setMsg(SAMPLE_DM)}>Use a sample DM</button>
        </div>
        <ErrorNote error={error} />
        <p className="mt-4 text-xs text-muted">Preview: Direk drafts, you send. Nothing goes to the brand from here.</p>
      </Card>

      <div className="min-w-0">
        {busy && <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>}
        {!busy && !res && (
          <div className="grid h-full min-h-60 place-items-center rounded-2xl border-[1.5px] border-dashed border-ink/30 p-8 text-center text-sm text-muted">
            Your reply, rate card and deliverables checklist appear here.
          </div>
        )}
        {!busy && res && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-2xl">{res.brand}</h3>
              {res._demo && <Tag tone="tan">Demo answer</Tag>}
              <p className="w-full text-sm text-muted">{res.summary}</p>
            </div>

            <Card>
              <div className="flex items-center justify-between">
                <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Reply draft</p>
                <Button variant="ghost" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed">{res.reply}</p>
            </Card>

            <Card>
              <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Rate card</p>
              <table className="mt-3 w-full text-sm">
                <tbody>
                  {res.rate_card.map((r) => (
                    <tr key={r.item} className="border-t border-line align-top">
                      <td className="py-2 pr-3"><span className="font-medium">{r.item}</span><span className="block text-xs text-muted">{r.note}</span></td>
                      <td className="whitespace-nowrap py-2 text-right font-mono">{r.price_php}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted">{res.rate_basis}</p>
            </Card>

            <Card>
              <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Deliverables · {done.length}/{res.deliverables.length} done</p>
              <ul className="mt-3 space-y-1.5">
                {res.deliverables.map((d, i) => (
                  <li key={d.item}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg p-1.5 text-sm hover:bg-surface-2">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#b04c2f]" checked={done.includes(i)}
                        onChange={() => setDone(done.includes(i) ? done.filter((x) => x !== i) : [...done, i])} />
                      <span className={`flex-1 ${done.includes(i) ? 'text-muted line-through' : ''}`}>{d.item}</span>
                      <span className="font-mono text-xs text-muted">{d.due}</span>
                      <Tag tone={d.owner === 'brand' ? 'sky' : 'sage'}>{d.owner}</Tag>
                    </label>
                  </li>
                ))}
              </ul>
            </Card>

            {(res.red_flags.length > 0 || res.questions.length > 0) && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Card className="border-rec">
                  <p className="font-mono text-[11px] uppercase tracking-widest text-rec-dark">Watch out</p>
                  <ul className="mt-2 space-y-1.5 text-sm">{res.red_flags.map((f) => <li key={f}>⚑ {f}</li>)}</ul>
                </Card>
                <Card>
                  <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Ask the brand</p>
                  <ul className="mt-2 space-y-1.5 text-sm">{res.questions.map((q) => <li key={q}>? {q}</li>)}</ul>
                </Card>
              </div>
            )}
          </motion.div>
        )}
      </div>
    </div>
  )
}
