/**
 * Grok Voice realtime (speech-to-speech) client for the browser.
 * The server mints a short-lived client secret (/api/voice/token) so the xAI key never reaches the page.
 * Audio: 24 kHz PCM16 mono, base64 over JSON, both directions.
 */
import { api } from './api'

const RATE = 24000

export type Turn = { role: 'user' | 'assistant'; content: string; partial?: boolean }
export type VoiceEvents = {
  onTurns: (turns: Turn[]) => void
  onState: (s: 'connecting' | 'listening' | 'speaking' | 'idle') => void
  onLevel?: (level: number) => void
  onError: (msg: string) => void
}

const WORKLET = `
class Mic extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0][0]
    if (ch) this.port.postMessage(ch.slice(0))
    return true
  }
}
registerProcessor('direk-mic', Mic)`

function toB64(f32: Float32Array): string {
  const pcm = new Int16Array(f32.length)
  for (let i = 0; i < f32.length; i++) {
    const s = Math.max(-1, Math.min(1, f32[i]))
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  const bytes = new Uint8Array(pcm.buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function fromB64(b64: string): Float32Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1)
  const out = new Float32Array(pcm.length)
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 0x8000
  return out
}

export class VoiceSession {
  private ws?: WebSocket
  private ctx?: AudioContext
  private stream?: MediaStream
  private node?: AudioWorkletNode
  private playAt = 0
  private sources: AudioBufferSourceNode[] = []
  private turns: Turn[] = []
  private muted = false
  private ev: VoiceEvents

  constructor(ev: VoiceEvents) {
    this.ev = ev
  }

  async start() {
    this.ev.onState('connecting')
    const tok = await api<{ value: string; model: string; instructions: string }>('/api/voice/token', { method: 'POST' })
    this.ctx = new AudioContext({ sampleRate: RATE })
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
    await this.ctx.audioWorklet.addModule(url)

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`wss://api.x.ai/v1/realtime?model=${encodeURIComponent(tok.model)}`, [`xai-client-secret.${tok.value}`])
      this.ws = ws
      const timer = setTimeout(() => reject(new Error('Grok Voice did not answer in time')), 10000)
      ws.onopen = () => {
        clearTimeout(timer)
        ws.send(JSON.stringify({
          type: 'session.update',
          session: {
            voice: 'eve',
            instructions: tok.instructions,
            turn_detection: { type: 'server_vad' },
            audio: {
              input: { format: { type: 'audio/pcm', rate: RATE } },
              output: { format: { type: 'audio/pcm', rate: RATE } },
            },
          },
        }))
        ws.send(JSON.stringify({ type: 'response.create' }))   // Direk opens with the first question
        resolve()
      }
      ws.onerror = () => { clearTimeout(timer); reject(new Error('Could not connect to Grok Voice')) }
      ws.onclose = (e) => { if (e.code !== 1000) this.ev.onError(`Voice connection closed (${e.code}${e.reason ? ': ' + e.reason : ''})`) }
      ws.onmessage = (m) => this.handle(JSON.parse(m.data))
    })

    const src = this.ctx.createMediaStreamSource(this.stream)
    this.node = new AudioWorkletNode(this.ctx, 'direk-mic')
    let buf: Float32Array[] = []
    let n = 0
    this.node.port.onmessage = (e) => {
      const chunk = e.data as Float32Array
      let peak = 0
      for (let i = 0; i < chunk.length; i += 8) peak = Math.max(peak, Math.abs(chunk[i]))
      this.ev.onLevel?.(this.muted ? 0 : peak)
      if (this.muted || this.ws?.readyState !== WebSocket.OPEN) return
      buf.push(chunk); n += chunk.length
      if (n >= RATE / 10) {                                         // ~100 ms packets
        const all = new Float32Array(n); let o = 0
        for (const b of buf) { all.set(b, o); o += b.length }
        buf = []; n = 0
        this.ws.send(JSON.stringify({ type: 'input_audio_buffer.append', audio: toB64(all) }))
      }
    }
    src.connect(this.node)
    this.ev.onState('listening')
  }

  setMuted(m: boolean) { this.muted = m }

  private push(role: Turn['role'], text: string, partial: boolean) {
    const last = this.turns[this.turns.length - 1]
    if (last && last.role === role && last.partial) {
      last.content = partial ? last.content + text : text || last.content
      last.partial = partial
    } else {
      this.turns.push({ role, content: text, partial })
    }
    this.ev.onTurns([...this.turns])
  }

  private handle(e: any) {
    switch (e.type) {
      case 'response.output_audio.delta':
      case 'response.audio.delta':
        this.play(e.delta); break
      case 'response.output_audio_transcript.delta':
      case 'response.audio_transcript.delta':
        this.push('assistant', e.delta || '', true); break
      case 'response.output_audio_transcript.done':
      case 'response.audio_transcript.done':
        this.push('assistant', e.transcript || '', false); break
      case 'conversation.item.input_audio_transcription.completed': {
        const text = (e.transcript || e.text || '').trim()
        if (text) {
          // user turn may arrive after Direk started answering: insert before the assistant's partial
          const last = this.turns[this.turns.length - 1]
          if (last?.role === 'assistant' && last.partial) this.turns.splice(this.turns.length - 1, 0, { role: 'user', content: text })
          else this.turns.push({ role: 'user', content: text })
          this.ev.onTurns([...this.turns])
        }
        break
      }
      case 'input_audio_buffer.speech_started':
        this.stopPlayback(); this.ev.onState('listening'); break     // barge-in
      case 'response.done':
        setTimeout(() => this.ev.onState('listening'), Math.max(0, (this.playAt - (this.ctx?.currentTime || 0)) * 1000))
        break
      case 'error':
        this.ev.onError(e.error?.message || e.message || 'Grok Voice error'); break
    }
  }

  private play(b64: string) {
    if (!this.ctx || !b64) return
    const data = fromB64(b64)
    const buf = this.ctx.createBuffer(1, data.length, RATE)
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
    const s = this.ctx.createBufferSource()
    s.buffer = buf
    s.connect(this.ctx.destination)
    this.playAt = Math.max(this.playAt, this.ctx.currentTime + 0.05)
    s.start(this.playAt)
    this.playAt += buf.duration
    this.sources.push(s)
    s.onended = () => { this.sources = this.sources.filter((x) => x !== s) }
    this.ev.onState('speaking')
  }

  private stopPlayback() {
    this.sources.forEach((s) => { try { s.stop() } catch { /* already stopped */ } })
    this.sources = []
    if (this.ctx) this.playAt = this.ctx.currentTime
  }

  transcript(): Turn[] { return this.turns.filter((t) => t.content.trim()) }

  stop() {
    this.stopPlayback()
    try { this.ws?.close(1000) } catch { /* ignore */ }
    this.node?.disconnect()
    this.stream?.getTracks().forEach((t) => t.stop())
    this.ctx?.close().catch(() => {})
    this.ev.onState('idle')
  }
}
