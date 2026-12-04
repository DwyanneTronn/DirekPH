import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import Landing from './pages/Landing'
import Studio from './pages/Studio'
import Upload from './pages/Upload'
import Team from './pages/Team'
import WaitlistQr from './pages/WaitlistQr'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/studio" element={<Studio />} />
        <Route path="/upload/:sid" element={<Upload />} />
        <Route path="/waitlist/qr" element={<WaitlistQr />} />
        <Route path="/team" element={<Team />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
