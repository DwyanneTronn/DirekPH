import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dev: `npm run dev` proxies API/media to the FastAPI server on :8000.
// Prod: `npm run build` writes dist/, which FastAPI serves at /.
const backend = 'http://localhost:8000'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    proxy: { '/api': backend, '/files': backend, '/sessions': backend, '/classic': backend },
  },
})
