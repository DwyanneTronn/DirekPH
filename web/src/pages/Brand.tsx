import '@fontsource/instrument-serif'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource/dm-serif-display'
import { Link } from 'react-router-dom'
import { Button, Eyebrow, Logo, Tag } from '../components/ui'
import { KITS, type Kit } from '../lib/brandKits'

/** /brand: the three brand kit options, each shown in its own colours and type. Details in BRANDING.md. */
export default function Brand() {
  return (
    <div className="min-h-screen pb-20">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link to="/"><Logo /></Link>
        <Link to="/studio"><Button variant="ghost">Open the studio</Button></Link>
      </header>
      <section className="mx-auto max-w-6xl px-5 pb-10 pt-8">
        <Eyebrow>Brand kits</Eyebrow>
        <h1 className="mt-3 max-w-3xl text-5xl leading-[1.02] sm:text-6xl">Three directions, all cream, none of them dark.</h1>
        <p className="mt-5 max-w-2xl text-muted">
          Muted natural colours, flat fills, ink borders and fonts with character. No gradients, no glow, no dark mode by default.
          Kit A is what the app uses now. Reasons and sources are in <code className="font-mono text-sm">BRANDING.md</code>.
        </p>
      </section>
      <div className="mx-auto max-w-6xl space-y-10 px-5">{KITS.map((k) => <KitCard key={k.id} kit={k} />)}</div>
    </div>
  )
}

function KitCard({ kit: k }: { kit: Kit }) {
  return (
    <article style={{ background: k.bg, color: k.ink, borderColor: k.ink }}
      className="overflow-hidden rounded-3xl border-[1.5px] shadow-hard">
      <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="flex items-center gap-3 font-mono text-xs uppercase tracking-widest" style={{ color: k.muted }}>
            Kit {k.id.toUpperCase()} {k.inUse && <Tag tone="sage">In use</Tag>}
          </p>
          <h2 style={{ fontFamily: k.display }} className="mt-3 text-5xl font-normal leading-none sm:text-6xl">{k.name}</h2>
          <p className="mt-4 max-w-md" style={{ fontFamily: k.body, color: k.muted }}>{k.mood}</p>

          <div className="mt-8 rounded-2xl border-[1.5px] p-6" style={{ background: k.paper, borderColor: k.ink }}>
            <p style={{ fontFamily: k.mono, color: k.muted }} className="text-[11px] uppercase tracking-widest">Take 1 · 00:00:12</p>
            <p style={{ fontFamily: k.display }} className="mt-2 text-4xl leading-tight">Your AI content team.</p>
            <p style={{ fontFamily: k.body }} className="mt-3 text-[15px] leading-relaxed">
              Shoot on your phone. Direk plans, cuts and captions it in your style, ₱100 food crawl and all.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3" style={{ fontFamily: k.body }}>
              <span className="rounded-full border-[1.5px] px-5 py-2.5 text-sm font-semibold"
                style={{ background: k.primary, color: k.onPrimary, borderColor: k.ink, boxShadow: `3px 3px 0 0 ${k.ink}` }}>Try it live</span>
              <span className="rounded-full border-[1.5px] px-5 py-2.5 text-sm font-semibold" style={{ borderColor: k.ink }}>Join the waitlist</span>
              <span className="rounded-md px-2 py-0.5 text-xs font-semibold uppercase" style={{ background: k.accent, fontFamily: k.mono }}>Live</span>
            </div>
          </div>
          <p className="mt-4 text-sm" style={{ fontFamily: k.body, color: k.muted }}>{k.fontNote}</p>
        </div>

        <ul className="grid grid-cols-2 gap-3 self-start">
          {k.swatches.map((s) => (
            <li key={s.hex} className="flex h-28 flex-col justify-end rounded-2xl border-[1.5px] p-3"
              style={{ background: s.hex, color: s.text || k.ink, borderColor: k.ink }}>
              <span className="text-sm font-semibold" style={{ fontFamily: k.body }}>{s.name}</span>
              <span className="font-mono text-[11px] opacity-80">{s.hex} · {s.role}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  )
}
