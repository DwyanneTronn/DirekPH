// Brand kit options for Direk. Kit A is what the app uses (see index.css). Also documented in BRANDING.md.
export type Swatch = { name: string; hex: string; role: string; text?: string }
export type Kit = {
  id: string; name: string; mood: string; inUse?: boolean
  display: string; body: string; mono: string; fontNote: string
  bg: string; paper: string; ink: string; primary: string; onPrimary: string; accent: string; muted: string
  swatches: Swatch[]
}

export const KITS: Kit[] = [
  {
    id: 'a', name: "Kape't Gatas", inUse: true,
    mood: 'Coffee with milk. A café notebook with film-slate details: warm paper, walnut ink, a terracotta REC dot.',
    display: "'Fraunces Variable', Georgia, serif", body: "'Instrument Sans Variable', system-ui, sans-serif", mono: "'IBM Plex Mono', monospace",
    fontNote: 'Fraunces (soft, slightly wonky serif) for headlines, Instrument Sans for UI, IBM Plex Mono for timecodes and labels.',
    bg: '#F3ECDF', paper: '#FBF7EF', ink: '#2A241D', primary: '#B04C2F', onPrimary: '#FBF7EF', accent: '#E3B04B', muted: '#6F6455',
    swatches: [
      { name: 'Cream', hex: '#F3ECDF', role: 'Page' }, { name: 'Paper', hex: '#FBF7EF', role: 'Cards' },
      { name: 'Walnut ink', hex: '#2A241D', role: 'Text, borders', text: '#FBF7EF' }, { name: 'Terracotta', hex: '#B04C2F', role: 'Primary, REC', text: '#FBF7EF' },
      { name: 'Mango', hex: '#E3B04B', role: 'Highlights' }, { name: 'Sky', hex: '#A9C6DD', role: 'Preview tags' },
      { name: 'Sage', hex: '#A3B18A', role: 'Live / success' }, { name: 'Tan', hex: '#C9A97E', role: 'Sample data' },
    ],
  },
  {
    id: 'b', name: 'Golden hour Manila',
    mood: 'Manila Bay at 5:30pm. Airy and editorial: sand, sky and a navy ink instead of black.',
    display: "'Instrument Serif', Georgia, serif", body: "'Bricolage Grotesque Variable', system-ui, sans-serif", mono: "'IBM Plex Mono', monospace",
    fontNote: 'Instrument Serif (tall, elegant, set big) with Bricolage Grotesque (quirky grotesque with character) for UI.',
    bg: '#F6EFE3', paper: '#FFFBF4', ink: '#1F2A33', primary: '#1F2A33', onPrimary: '#F6EFE3', accent: '#E3B04B', muted: '#5D6770',
    swatches: [
      { name: 'Cream', hex: '#F6EFE3', role: 'Page' }, { name: 'Sand', hex: '#E4D3B4', role: 'Cards, fills' },
      { name: 'Navy ink', hex: '#1F2A33', role: 'Text, primary', text: '#F6EFE3' }, { name: 'Sky', hex: '#9FC2D9', role: 'Sections, links' },
      { name: 'Palay green', hex: '#8FA77B', role: 'Live / success' }, { name: 'Mango', hex: '#E3B04B', role: 'Highlights' },
    ],
  },
  {
    id: 'c', name: 'Banig',
    mood: 'The woven sleeping mat. Handmade and earthy: oat, abaca and clay, with a dusty blue for calm.',
    display: "'DM Serif Display', Georgia, serif", body: "'Instrument Sans Variable', system-ui, sans-serif", mono: "'IBM Plex Mono', monospace",
    fontNote: 'DM Serif Display (high-contrast, warm) for headlines, Instrument Sans for UI.',
    bg: '#EFE6D6', paper: '#F8F2E7', ink: '#3A2E26', primary: '#A9573A', onPrimary: '#F8F2E7', accent: '#D9C39A', muted: '#6E5F52',
    swatches: [
      { name: 'Oat', hex: '#EFE6D6', role: 'Page' }, { name: 'Abaca', hex: '#D9C39A', role: 'Fills' },
      { name: 'Tan', hex: '#C8A27C', role: 'Borders, tags' }, { name: 'Clay', hex: '#A9573A', role: 'Primary', text: '#F8F2E7' },
      { name: 'Dusty blue', hex: '#8AA0B0', role: 'Info, preview' }, { name: 'Ink', hex: '#3A2E26', role: 'Text', text: '#EFE6D6' },
    ],
  },
]
