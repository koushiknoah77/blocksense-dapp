// src/TokenLogo.jsx
import React, { useMemo } from 'react'
import btcRaw from './assets/bitcoin-btc-logo.svg?raw'
import ethRaw from './assets/ethereum-eth-logo.svg?raw'
import bnbRaw from './assets/binance-bnb-logo.svg?raw'
import solRaw from './assets/solana-sol-logo.svg?raw'

function normalizeSvgText(raw = '') {
  let noProlog = raw.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/g, '').trim()
  noProlog = noProlog.replace(/\s(width|height)=["'][^"']*["']/gi, '')
  if (!/viewBox=/.test(noProlog)) {
    noProlog = noProlog.replace(/<svg([^>]*)>/i, (m, attrs) => `<svg${attrs} viewBox="0 0 64 64">`)
  }
  return noProlog
}

export default function TokenLogo({ token = '', size = 36, alt = '' }) {
  const t = (token || '').toLowerCase().trim()
  const raw = useMemo(() => {
    if (t.includes('btc')) return normalizeSvgText(btcRaw)
    if (t.includes('eth') || t.includes('ethereum')) return normalizeSvgText(ethRaw)
    if (t.includes('bnb') || t.includes('binance')) return normalizeSvgText(bnbRaw)
    if (t.includes('sol') || t.includes('solana')) return normalizeSvgText(solRaw)
    return null
  }, [t])

  const wrapperStyle = { width: `${size}px`, height: `${size}px`, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 0 }

  if (!raw) {
    return (
      <svg style={wrapperStyle} viewBox="0 0 64 64" role="img" aria-label={alt || token || 'token'}>
        <rect width="64" height="64" rx="10" fill="#E6E9EF" />
        <circle cx="32" cy="32" r="10" fill="#94a3b8" />
      </svg>
    )
  }

  return <div className="token-inline-svg" style={wrapperStyle} aria-label={alt || token} title={alt || token} dangerouslySetInnerHTML={{ __html: raw }} />
}
