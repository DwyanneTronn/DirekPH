import { motion } from 'framer-motion'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'amber'; busy?: boolean; size?: 'md' | 'lg' }

/** Flat buttons with an ink outline and a hard offset shadow that "presses" on click. */
export function Button({ variant = 'primary', busy, size = 'md', className = '', children, disabled, ...rest }: BtnProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-full border-[1.5px] border-ink font-semibold transition-[transform,box-shadow,background-color] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none enabled:active:translate-x-[2px] enabled:active:translate-y-[2px] enabled:active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink'
  const sizes = { md: 'px-5 py-2.5 text-sm', lg: 'px-7 py-3.5 text-base' }
  const looks = {
    primary: 'bg-rec text-surface shadow-hard-sm enabled:hover:bg-rec-dark',
    amber: 'bg-amber text-ink shadow-hard-sm enabled:hover:bg-[#d9a23a]',
    ghost: 'bg-surface text-ink enabled:hover:bg-surface-2',
  }
  return (
    <button className={`${base} ${sizes[size]} ${looks[variant]} ${className}`} disabled={disabled || busy} {...rest}>
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  )
}

export function RecDot({ className = '' }: { className?: string }) {
  return (
    <motion.span
      className={`inline-block h-2.5 w-2.5 rounded-full bg-rec ${className}`}
      animate={{ opacity: [1, 0.25, 1] }}
      transition={{ duration: 1.4, repeat: Infinity }}
    />
  )
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display text-2xl font-semibold italic tracking-tight ${className}`}>
      <span className="grid h-7 w-7 place-items-center rounded-full border-[1.5px] border-ink bg-surface not-italic"><RecDot /></span>
      Direk
    </span>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border-[1.5px] border-ink bg-surface p-5 ${className}`}>{children}</div>
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`font-mono text-xs uppercase tracking-[0.18em] text-rec-dark ${className}`}>{children}</p>
}

/** Price-tag style label, e.g. LIVE / PREVIEW / SAMPLE DATA. */
export function Tag({ children, tone = 'sky', className = '' }: { children: ReactNode; tone?: 'sky' | 'sage' | 'amber' | 'rec' | 'tan'; className?: string }) {
  const bg = { sky: 'bg-sky', sage: 'bg-sage', amber: 'bg-amber', rec: 'bg-rec text-surface', tan: 'bg-tan' }[tone]
  return <span className={`inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-ink px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider ${bg} ${className}`}>{children}</span>
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null
  return <p role="alert" className="mt-3 rounded-xl border-[1.5px] border-rec bg-rec/10 px-4 py-3 text-sm text-rec-dark">{error}</p>
}

/** Placeholder shown while something loads: a calm pulsing paper block. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-surface-2 ${className}`} />
}

/** Friendly empty state with an optional action. */
export function Empty({ title, body, children, className = '' }: { title: string; body?: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`grid place-items-center rounded-2xl border-[1.5px] border-dashed border-ink/30 bg-surface/60 p-8 text-center ${className}`}>
      <div>
        <p className="font-display text-lg font-semibold">{title}</p>
        {body && <p className="mx-auto mt-1 max-w-xs text-sm text-muted">{body}</p>}
        {children && <div className="mt-4">{children}</div>}
      </div>
    </div>
  )
}
