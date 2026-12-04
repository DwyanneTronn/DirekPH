import QRCode from 'qrcode'
import { useEffect, useState } from 'react'

export default function Qr({ value, size = 220, className = '' }: { value: string; size?: number; className?: string }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    if (!value) return
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2A241D', light: '#FBF7EF' } })
      .then(setSvg)
  }, [value])
  return (
    <div
      className={`rounded-2xl border-[1.5px] border-ink bg-surface p-3 [&>svg]:h-full [&>svg]:w-full ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`QR code for ${value}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
