import { toneBg, type Agent } from '../lib/team'

export default function AgentAvatar({ agent, size = 'md', active = false }: { agent: Agent; size?: 'sm' | 'md' | 'lg'; active?: boolean }) {
  const s = { sm: 'h-8 w-8 text-xs', md: 'h-11 w-11 text-sm', lg: 'h-14 w-14 text-base' }[size]
  return (
    <span className={`relative grid shrink-0 place-items-center rounded-full border-[1.5px] border-ink font-display font-semibold italic ${toneBg[agent.tone]} ${s} ${active ? 'shadow-hard-sm' : ''}`}
      aria-hidden>
      {agent.initials}
    </span>
  )
}
