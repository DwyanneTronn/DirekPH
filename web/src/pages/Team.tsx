import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import AgentAvatar from '../components/AgentAvatar'
import { Button, Eyebrow, Logo, Tag } from '../components/ui'
import { agentById, type Agent } from '../lib/team'
import AccountManager from './team/AccountManager'
import Analyst from './team/Analyst'
import SocialManager from './team/SocialManager'

/** The PREVIEW team members. Early versions: they draft, nothing is posted or sent anywhere. */
export default function Team() {
  useEffect(() => {
    const id = location.hash.slice(1)
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 200)
  }, [])
  return (
    <div className="min-h-screen pb-20">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link to="/"><Logo /></Link>
        <Link to="/studio"><Button>Open the studio</Button></Link>
      </header>
      <section className="mx-auto max-w-6xl px-5 pb-6 pt-8">
        <Eyebrow>The rest of the team</Eyebrow>
        <h1 className="mt-3 max-w-3xl text-5xl leading-[1.02] sm:text-6xl">After the reel: posting, numbers and brand deals.</h1>
        <p className="mt-5 max-w-2xl text-muted">
          These three are in <Tag tone="sky">Preview</Tag>. They draft for you to review. Nothing gets posted, sent or
          signed, and any sample numbers are labelled as samples.
        </p>
      </section>
      <div className="mx-auto max-w-6xl space-y-16 px-5">
        <Member id="social"><SocialManager /></Member>
        <Member id="analyst"><Analyst /></Member>
        <Member id="account"><AccountManager /></Member>
      </div>
    </div>
  )
}

export function Member({ id, children }: { id: Agent['id']; children: React.ReactNode }) {
  const a = agentById(id)
  return (
    <section id={a.href.split('#')[1]} className="scroll-mt-6 border-t-[1.5px] border-ink pt-10">
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <AgentAvatar agent={a} size="lg" />
        <div>
          <h2 className="flex items-center gap-3 text-3xl">{a.role} <Tag tone="sky">Preview</Tag></h2>
          <p className="mt-1 max-w-xl text-muted">{a.does}</p>
        </div>
      </div>
      {children}
    </section>
  )
}
