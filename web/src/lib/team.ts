/** Direk's AI content team. LIVE = works end to end today; PREVIEW = early, labelled in the UI. */
export type Agent = {
  id: 'director' | 'producer' | 'editor' | 'social' | 'analyst' | 'account'
  role: string
  initials: string
  status: 'LIVE' | 'PREVIEW'
  tone: 'rec' | 'amber' | 'sky' | 'sage' | 'tan'
  does: string
  href: string
}

export const TEAM: Agent[] = [
  { id: 'director', role: 'Director', initials: 'Di', status: 'LIVE', tone: 'rec', href: '/studio',
    does: 'Learns your style from past videos and writes the plan: the story, the hook, the vibe.' },
  { id: 'producer', role: 'Producer', initials: 'Pr', status: 'LIVE', tone: 'amber', href: '/studio',
    does: 'Interviews you by voice, turns the plan into a shot list, and gathers clips from your phone.' },
  { id: 'editor', role: 'Editor', initials: 'Ed', status: 'LIVE', tone: 'sage', href: '/studio',
    does: 'Picks the moments, cuts the dead air, styles captions and delivers a vertical reel.' },
  { id: 'social', role: 'Social Manager', initials: 'SM', status: 'PREVIEW', tone: 'sky', href: '/team#social',
    does: 'Drafts a two-week posting calendar with captions, hashtags and best times to post.' },
  { id: 'analyst', role: 'Analyst', initials: 'An', status: 'PREVIEW', tone: 'tan', href: '/team#analyst',
    does: "Shows what's working across your posts and suggests your next three videos." },
  { id: 'account', role: 'Account Manager', initials: 'AM', status: 'PREVIEW', tone: 'amber', href: '/team#account',
    does: 'Reads brand DMs, drafts your reply, a rate card and a deliverables checklist.' },
]

export const toneBg: Record<Agent['tone'], string> = {
  rec: 'bg-rec text-surface', amber: 'bg-amber', sky: 'bg-sky', sage: 'bg-sage', tan: 'bg-tan',
}

export function agentById(id: Agent['id']) {
  return TEAM.find((a) => a.id === id)!
}
