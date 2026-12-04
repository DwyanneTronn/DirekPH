import type { ReactNode } from 'react'

/** 9:16 phone frame. Every video preview in Direk sits inside one of these. */
export default function PhoneFrame({ children, className = '', label }: { children?: ReactNode; className?: string; label?: string }) {
  return (
    <div className={`relative mx-auto w-full max-w-[300px] ${className}`}>
      <div className="relative aspect-[9/16] rounded-[2.4rem] border-[1.5px] border-ink bg-ink p-[7px] shadow-hard">
        <div className="relative h-full w-full overflow-hidden rounded-[2rem] bg-surface-2">
          {children}
          <div className="pointer-events-none absolute left-1/2 top-2 h-5 w-20 -translate-x-1/2 rounded-full bg-ink" />
        </div>
      </div>
      {label && <p className="mt-4 text-center font-mono text-xs uppercase tracking-[0.18em] text-muted">{label}</p>}
    </div>
  )
}

export function PhoneVideo({ src, poster }: { src: string; poster?: string }) {
  return <video key={src} src={src} poster={poster} className="h-full w-full object-cover" autoPlay loop muted playsInline controls={false} />
}
