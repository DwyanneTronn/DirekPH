import { motion } from 'framer-motion'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'amber'; busy?: boolean; size?: 'md' | 'lg' }

export function Button({ variant = 'primary', busy, size = 'md', className = '', children, disabled, ...rest }: BtnProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber'
  const sizes = { md: 'px-5 py-2.5 text-sm', lg: 'px-7 py-3.5 text-base' }
  const looks = {
    primary: 'bg-rec text-white hover:bg-[#ff5247] shadow-[0_8px_30px_-8px_rgba(255,59,48,.7)]',
    amber: 'bg-amber text-black hover:bg-[#ffc04d]',
    ghost: 'border border-white/15 text-white hover:border-white/40 hover:bg-white/5',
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
    <span className={`inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight ${className}`}>
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/5 ring-1 ring-white/10"><RecDot /></span>
      Direk
    </span>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface p-5 ${className}`}>{children}</div>
}

export function Eyebrow({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`font-mono text-xs uppercase tracking-[0.22em] text-amber ${className}`}>{children}</p>
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null
  return <p role="alert" className="rounded-xl border border-rec/40 bg-rec/10 px-4 py-3 text-sm text-[#ffb3ae]">{error}</p>
}
