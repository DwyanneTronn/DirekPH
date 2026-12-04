import { useEffect, useState } from 'react'
import Qr from '../components/Qr'
import { Eyebrow, Logo } from '../components/ui'
import { api, type Status } from '../lib/api'

/** Big QR for the demo table: points people's phones at the landing page waitlist. */
export default function WaitlistQr() {
  const [url, setUrl] = useState('')
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    api<Status>('/api/status').then((s) => setUrl(`${s.lan_url}/#waitlist`))
    const tick = () => api<{ count: number }>('/api/waitlist/count').then((r) => setCount(r.count)).catch(() => {})
    tick()
    const id = setInterval(tick, 3000)
    return () => clearInterval(id)
  }, [])
  return (
    <main className="grid min-h-screen place-items-center px-6 py-10 text-center">
      <div>
        <Logo className="text-3xl" />
        <h1 className="mt-6 text-5xl sm:text-7xl">Join the waitlist</h1>
        <p className="mt-3 text-lg text-muted">Scan with your phone camera</p>
        <div className="mt-10 flex justify-center">
          <Qr value={url} size={Math.min(440, typeof window !== 'undefined' ? window.innerWidth - 60 : 440)} />
        </div>
        <p className="mt-6 font-mono text-sm text-muted">{url.replace('/#waitlist', '')}</p>
        {count !== null && <Eyebrow className="mt-6">{count} {count === 1 ? "creator" : "creators"} on the list</Eyebrow>}
      </div>
    </main>
  )
}
