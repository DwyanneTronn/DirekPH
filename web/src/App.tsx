import { Suspense, lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Landing from './pages/Landing'

// Landing loads first; everything else is split out so the phone upload page stays light on venue Wi-Fi.
const Studio = lazy(() => import('./pages/Studio'))
const Upload = lazy(() => import('./pages/Upload'))
const Team = lazy(() => import('./pages/Team'))
const WaitlistQr = lazy(() => import('./pages/WaitlistQr'))
const Pitch = lazy(() => import('./pages/Pitch'))
const Brand = lazy(() => import('./pages/Brand'))

export default function App() {
  return (
    <BrowserRouter>
    <Suspense fallback={<div className="grid min-h-screen place-items-center font-mono text-sm text-muted">Rolling…</div>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/studio" element={<Studio />} />
        <Route path="/upload/:sid" element={<Upload />} />
        <Route path="/team" element={<Team />} />
        <Route path="/waitlist/qr" element={<WaitlistQr />} />
        <Route path="/pitch" element={<Pitch />} />
        <Route path="/brand" element={<Brand />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </Suspense>
  </BrowserRouter>
  )
}
