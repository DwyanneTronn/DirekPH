import { useEffect, useRef, useState } from 'react'
import ProfileCard from '../../components/ProfileCard'
import { Button, ErrorNote, Eyebrow } from '../../components/ui'
import { api, uploadFiles, type Profile } from '../../lib/api'
import type { StudioCtx } from '../Studio'

export default function StyleStep({ demo, profile, setProfile, next }: StudioCtx) {
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [pct, setPct] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  // Demo mode: preload the saved brand profile and play the fill-in animation.
  useEffect(() => {
    if (demo && !profile) {
      api<Profile>('/api/demo/profile', { method: 'POST' }).then((p) => { setFresh(true); setProfile(p) }).catch((e) => setError(e.message))
    }
  }, [demo, profile, setProfile])

  async function learn() {
    setBusy(true); setError(null); setPct(0)
    try {
      const p = await uploadFiles('/api/style', files, setPct)
      setFresh(true)
      setProfile(p)
      setFiles([])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const picker = (
    <input ref={input} type="file" accept="video/*" multiple hidden
      onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 6))} />
  )

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <Eyebrow>Take 1 · Style</Eyebrow>
        <h1 className="mt-3 text-4xl sm:text-5xl">Show Direk how you edit.</h1>
        <p className="mt-4 max-w-md text-muted">
          Upload 3 of your past videos. Direk watches the keyframes and listens to the audio to learn your captions,
          pacing, hooks and voice. Only stills and transcripts go to Grok.
        </p>
        {picker}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); setFiles(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('video')).slice(0, 6)) }}
          onClick={() => input.current?.click()}
          className="mt-8 cursor-pointer rounded-2xl border border-dashed border-ink/20 bg-surface/50 p-6 text-center transition hover:border-ochre/60"
        >
          {files.length ? (
            <ul className="space-y-1 text-left text-sm">
              {files.map((f) => <li key={f.name} className="truncate font-mono text-ink/80">▶ {f.name}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-muted">Drop 3 past videos here, or click to choose</p>
          )}
        </div>
        <ErrorNote error={error} />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {profile && !files.length ? (
            <>
              <Button size="lg" onClick={next}>Next: plan the shoot →</Button>
              <button className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => input.current?.click()}>
                Re-learn from new videos
              </button>
            </>
          ) : (
            <Button size="lg" busy={busy} disabled={!files.length} onClick={learn}>
              {busy ? (pct < 100 ? `Uploading ${pct}%` : 'Watching your videos…') : `Learn my style${files.length ? ` from ${files.length} videos` : ''}`}
            </Button>
          )}
        </div>
        {demo && <p className="mt-4 text-xs text-muted">Demo mode loaded a saved profile. Upload videos to replace it.</p>}
      </div>
      <div>
        {profile ? (
          <ProfileCard key={JSON.stringify(profile)} profile={profile} animate={fresh} />
        ) : (
          <div className="grid h-full min-h-[320px] place-items-center rounded-2xl border border-line bg-surface/40 p-8 text-center text-muted">
            {busy ? 'Direk is studying your footage…' : 'Your brand profile will appear here, field by field.'}
          </div>
        )}
      </div>
    </div>
  )
}
