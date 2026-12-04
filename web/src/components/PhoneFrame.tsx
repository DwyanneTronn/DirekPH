import type { ReactNode } from 'react'

/** 9:16 phone frame. Every video preview in Direk sits inside one of these. */
export default function PhoneFrame({ children, className = '', label }: { children?: ReactNode; className?: string; label?: string }) {
  return (
    <div className={`relative mx-auto w-full max-w-[300px] ${className}`}>
      <div className="relative aspect-[9/16] rounded-[2.4rem] border border-white/10 bg-black p-[7px] shadow-[0_30px_80px_-20px_rgba(255,59,48,0.35)] ring-1 ring-white/5">
        <div className="relative h-full w-full overflow-hidden rounded-[2rem] bg-surface">
          {children}
          <div className="pointer-events-none absolute left-1/2 top-2 h-5 w-20 -translate-x-1/2 rounded-full bg-black/90" />
        </div>
      </div>
      {label && <p className="mt-3 text-center font-mono text-xs uppercase tracking-[0.2em] text-muted">{label}</p>}
    </div>
  )
}

export function PhoneVideo({ src, poster }: { src: string; poster?: string }) {
  return <video key={src} src={src} poster={poster} className="h-full w-full object-cover" autoPlay loop muted playsInline controls={false} />
}
