import { useEffect, useState } from 'react'
import { api, type Clip } from './api'

/** Live list of a shoot session's clips: polls every 2 s so phone uploads show up on the laptop. */
export function useClips(sid: string) {
  const [clips, setClips] = useState<Clip[]>([])
  useEffect(() => {
    let alive = true
    const tick = () => api<{ clips: Clip[] }>(`/api/sessions/${sid}/clips`).then((r) => alive && setClips(r.clips)).catch(() => {})
    tick()
    const id = setInterval(tick, 2000)
    return () => { alive = false; clearInterval(id) }
  }, [sid])
  return [clips, setClips] as const
}
