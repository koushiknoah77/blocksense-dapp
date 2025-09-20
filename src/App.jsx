import React, { useMemo, useRef, useState, useEffect } from 'react'
import { Line } from 'react-chartjs-2'
import {
  Chart as ChartJS,
  registerables
} from 'chart.js'
import zoomPlugin from 'chartjs-plugin-zoom'
import toast, { Toaster } from 'react-hot-toast'
import { motion } from 'framer-motion'

import Sidebar from './Sidebar'
import useBlocksenseTicker from './hooks/useBlocksenseTicker'
import MetricCard from './MetricCard'
import TokenLogo from './TokenLogo'
import { highlightLastPointPlugin } from './plugins/highlightLastPointPlugin'
import './index.css'
import FeedSwitcher from "./components/FeedSwitcher";

ChartJS.register(...registerables)
ChartJS.register(zoomPlugin)
ChartJS.register(highlightLastPointPlugin)

/* small global line shadow plugin */
const lineShadowPlugin = {
  id: 'lineShadow',
  beforeDatasetDraw(chart, args, options) {
    try {
      const meta = typeof args === 'number' ? chart.getDatasetMeta(args) : args?.meta
      if (!meta || !meta.dataset) return
      const ctx = chart.ctx
      ctx.save()
      ctx.globalCompositeOperation = options?.globalCompositeOperation || 'lighter'
      ctx.shadowColor = options?.shadowColor || 'rgba(0,255,106,0.10)'
      ctx.shadowBlur = options?.shadowBlur ?? 18
      try { meta.dataset.draw(ctx) } catch (e) { /* ignore */ }
      ctx.restore()
    } catch (e) { /* ignore */ }
  }
}
try { ChartJS.register(lineShadowPlugin) } catch (e) { /* ignore */ }

/* Paint chart area background to avoid "wedge" */
const paintChartAreaBgPlugin = {
  id: 'paintChartAreaBg',
  beforeDraw(chart) {
    try {
      const { ctx, chartArea } = chart
      if (!chartArea || !ctx) return
      ctx.save()
      const grad = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
      grad.addColorStop(0, 'rgba(255,255,255,0.004)')
      grad.addColorStop(1, 'rgba(0,0,0,0.00)')
      ctx.fillStyle = grad
      ctx.fillRect(chartArea.left - 1, chartArea.top - 1,
                   (chartArea.right - chartArea.left) + 2,
                   (chartArea.bottom - chartArea.top) + 2)
      ctx.restore()
    } catch (e) { /* ignore */ }
  }
}
try { ChartJS.register(paintChartAreaBgPlugin) } catch (e) { /* ignore */ }

/* FEEDS */
const FEEDS = {
  BTC_USD: '0x68D7d0FEF0637b68F85Ed3Fd6DD5BAf96585be1e',
  BNB_USD: '0x4842B1b7210a089b451ff41D229bD324Fc6CB305',
  SOL_USD: '0x8Bf647D737c5e00814252E3cB67b90def047AA56',
  ETH_USD: '0x9513c4e2d928B1Dd57e16af568A05CC84D483BF2'
}

const fmtCurrency = (v) => (typeof v === 'number' && Number.isFinite(v)) ? `$${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : (typeof v === 'string' && v.trim() !== '' ? v : '$—')
const shortenAddr = (s = '') => (s && s.length > 18) ? `${s.slice(0,8)}…${s.slice(-6)}` : s

/* helpers from earlier */
function extractPointsFromTicker(ticker) {
  if (!ticker) return []
  if (Array.isArray(ticker.history) && ticker.history.length > 0) {
    const candidateKeys = ['v', 'value', 'price', 'p', 'y']
    const points = []
    for (const item of ticker.history) {
      if (!item) continue
      if (typeof item === 'number' && Number.isFinite(item)) { points.push(item); continue }
      if (typeof item === 'object' && item !== null) {
        let found = null
        for (const k of candidateKeys) {
          if (Object.prototype.hasOwnProperty.call(item, k) && Number.isFinite(Number(item[k]))) {
            found = Number(item[k]); break
          }
        }
        if (found === null && Array.isArray(item) && item.length) {
          const maybe = Number(item[item.length - 1])
          if (Number.isFinite(maybe)) found = maybe
        }
        if (found === null) {
          if (Number.isFinite(Number(item.v))) found = Number(item.v)
          else if (Number.isFinite(Number(item.price))) found = Number(item.price)
          else if (Number.isFinite(Number(item.value))) found = Number(item.value)
        }
        if (found !== null) points.push(found)
      }
    }
    if (points.length) return points
  }
  if (Number.isFinite(Number(ticker.price))) {
    const p = Number(ticker.price)
    return [p * 0.998, p * 0.999, p, p * 1.0005, p * 1.0015].map(x => Number(x.toFixed(6)))
  }
  return []
}

function computeChangePercentFromTicker(ticker) {
  if (!ticker) return 0
  if (Array.isArray(ticker.history) && ticker.history.length >= 2) {
    const pts = []
    for (const it of ticker.history) {
      if (!it) continue
      if (typeof it === 'number' && Number.isFinite(it)) { pts.push(it); continue }
      if (typeof it === 'object') {
        if (Number.isFinite(Number(it.v))) { pts.push(Number(it.v)); continue }
        if (Number.isFinite(Number(it.price))) { pts.push(Number(it.price)); continue }
        if (Number.isFinite(Number(it.value))) { pts.push(Number(it.value)); continue }
        if (Array.isArray(it) && it.length) {
          const maybe = Number(it[it.length - 1])
          if (Number.isFinite(maybe)) { pts.push(maybe); continue }
        }
      }
    }
    if (pts.length >= 2) {
      const first = pts[0]
      const last = pts[pts.length - 1]
      if (Number.isFinite(first) && Number.isFinite(last) && first !== 0) {
        return ((last - first) / Math.abs(first)) * 100
      }
    }
  }
  if (Number.isFinite(Number(ticker.price))) {
    const cur = Number(ticker.price)
    let prev = null
    if (Array.isArray(ticker.history) && ticker.history.length) {
      for (let i = ticker.history.length - 1; i >= 0; i--) {
        const it = ticker.history[i]
        if (!it) continue
        if (typeof it === 'number' && Number.isFinite(it)) { prev = Number(it); break }
        if (typeof it === 'object') {
          if (Number.isFinite(Number(it.v))) { prev = Number(it.v); break }
          if (Number.isFinite(Number(it.price))) { prev = Number(it.price); break }
          if (Number.isFinite(Number(it.value))) { prev = Number(it.value); break }
          if (Array.isArray(it) && it.length) {
            const maybe = Number(it[it.length - 1])
            if (Number.isFinite(maybe)) { prev = maybe; break }
          }
        }
      }
    }
    if (prev !== null && Number.isFinite(prev) && prev !== 0) {
      return ((cur - prev) / Math.abs(prev)) * 100
    }
  }
  return 0
}

/* Improved zigzagify for "super zigzag" option */
function zigzagify(values = [], intensity = 0.06, opts = {}) {
  const { minPoints = 2, clampToRange = false, yMin = -Infinity, yMax = Infinity } = opts
  if (!Array.isArray(values) || values.length === 0) return values
  if (values.length < minPoints || intensity <= 0) return values.map(v => Number(v))
  const nums = values.map(v => Number(v) || 0)
  const max = Math.max(...nums)
  const min = Math.min(...nums)
  const range = Math.max( (max - min), Math.abs(max), Math.abs(min), 1 )
  const maxJitter = Math.max(range * intensity, Math.max(0.05, range * 0.002))
  const out = nums.slice()
  for (let i = 0; i < out.length; i++) {
    const left = i > 0 ? Math.abs(nums[i] - nums[i - 1]) : maxJitter
    const right = i < out.length - 1 ? Math.abs(nums[i + 1] - nums[i]) : maxJitter
    const localScale = Math.max((left + right) / 2, maxJitter * 0.25)
    const sign = (i % 2 === 0) ? 1 : -1
    const jitter = Math.min(localScale * intensity * 8, maxJitter)
    out[i] = Number((nums[i] + sign * jitter).toFixed(6))
    if (clampToRange) {
      if (out[i] > yMax) out[i] = yMax
      if (out[i] < yMin) out[i] = yMin
    }
  }
  return out
}

/* App component */
export default function App() {
  const envDefault = import.meta.env.VITE_DEFAULT_FEED_ADDR || FEEDS.BTC_USD

  // IMPORTANT: prefer HTTPS RPC in browser to avoid NO_WS_PROVIDER from ethers browser build.
  const isBrowser = typeof window !== 'undefined'
  const RPC_FALLBACK = import.meta.env.VITE_AURORA_RPC || import.meta.env.VITE_RPC || 'https://testnet.aurora.dev'
  let rpcOrWs
  if (isBrowser) {
    rpcOrWs = RPC_FALLBACK
    if (import.meta.env.VITE_AURORA_WS) {
      console.info('VITE_AURORA_WS is set — frontend will use VITE_AURORA_RPC instead to avoid NO_WS_PROVIDER')
    }
  } else {
    rpcOrWs = import.meta.env.VITE_AURORA_WS || import.meta.env.VITE_AURORA_RPC || import.meta.env.VITE_RPC || RPC_FALLBACK
  }

  const defaultMaxHistory = Number(import.meta.env.VITE_MAX_HISTORY) || 600

  const [feedInput, setFeedInput] = useState(() => { try { return localStorage.getItem('lastFeed') || envDefault } catch { return envDefault } })
  const [feedToUse, setFeedToUse] = useState(feedInput)
  useEffect(() => { try { localStorage.setItem('lastFeed', feedInput) } catch { } }, [feedInput])

  const [overlayEnabled, setOverlayEnabled] = useState(false)
  const [overlayFeed, setOverlayFeed] = useState(FEEDS.ETH_USD)
  const [debugMode, setDebugMode] = useState(false)
  const [showEditFeed, setShowEditFeed] = useState(false)

  // zigzag toggle (true by default)
  const [zigzagEnabled, setZigzagEnabled] = useState(true)

  const { price: mainPrice, history: mainHistory, status: mainStatus, error: mainError } =
    useBlocksenseTicker(rpcOrWs, feedToUse || envDefault, { pollInterval: 15000, maxHistory: defaultMaxHistory })

  const bnbTicker = useBlocksenseTicker(rpcOrWs, FEEDS.BNB_USD, { pollInterval: 15000, maxHistory: 200 })
  const solTicker = useBlocksenseTicker(rpcOrWs, FEEDS.SOL_USD, { pollInterval: 15000, maxHistory: 200 })
  const ethTicker = useBlocksenseTicker(rpcOrWs, FEEDS.ETH_USD, { pollInterval: 15000, maxHistory: 200 })
  const btcTicker = useBlocksenseTicker(rpcOrWs, FEEDS.BTC_USD, { pollInterval: 15000, maxHistory: 200 })

  const chartRef = useRef(null)

  /* Clean main history for chart */
  const cleanHistory = useMemo(() => {
    const out = []
    const acceptedTimes = []
    const toleranceMs = 800
    if (!Array.isArray(mainHistory) || mainHistory.length === 0) return out
    const raw = []
    for (const p of mainHistory) {
      if (!p) continue
      const t = Number(p.t)
      const v = Number(p.v)
      if (!Number.isFinite(t) || !Number.isFinite(v)) continue
      raw.push({ t, v })
    }
    raw.sort((a, b) => a.t - b.t)
    for (const p of raw) {
      let tooClose = false
      for (const at of acceptedTimes) {
        if (Math.abs(at - p.t) < toleranceMs) { tooClose = true; break }
      }
      if (tooClose) continue
      acceptedTimes.push(p.t)
      out.push({ t: p.t, v: p.v })
    }
    if (out.length === 1) {
      out.unshift({ t: out[0].t - 1000, v: out[0].v })
      out.push({ t: out[out.length - 1].t + 1000, v: out[out.length - 1].v })
    } else if (out.length === 2) {
      const last = out[out.length - 1]
      out.push({ t: last.t + 1000, v: last.v })
    }
    return out
  }, [mainHistory])

  /* Raw numeric values - DO NOT synthesize when there is an error */
  const rawValues = useMemo(() => {
    if (mainError) return []
    return cleanHistory.map(h => Number(h.v))
  }, [cleanHistory, mainError])

  // ------- UPDATED: values should be empty while loading (no fake numbers) --------
  const values = useMemo(() => {
    if (mainError) return []
    if (!rawValues.length) return []

    const allSame = rawValues.every(v => v === rawValues[0])
    if (allSame) {
      const base = rawValues[0] || 1
      return rawValues.map((v, i) => v + ((i - (rawValues.length - 1)/2) * (Math.abs(base) * 0.002 + 0.01)))
    }
    return rawValues
  }, [rawValues, mainError])

  const labels = useMemo(() => {
    if (!values.length) return []
    if (cleanHistory.length >= values.length) return cleanHistory.slice(-values.length).map(h => new Date(h.t).toLocaleTimeString())
    const now = Date.now(); const step = 15000
    return values.map((_, i) => new Date(now - (values.length - 1 - i) * step).toLocaleTimeString())
  }, [cleanHistory, values])

  const { yMin, yMax } = useMemo(() => {
    if (!values.length) return { yMin: 0, yMax: 1 }
    const min = Math.min(...values)
    const max = Math.max(...values)
    if (min === max) { const center = min || 0; const pad = Math.max(Math.abs(center) * 0.02, 1); return { yMin: center - pad, yMax: center + pad } }
    const range = max - min, pad = Math.max(range * 0.06, Math.max(1, range * 0.02)); return { yMin: min - pad, yMax: max + pad }
  }, [values])

  // Zigzag intensity (you requested super zigzag; change if too extreme)
  const INTENSITY = 0.08

  const mainChartData = useMemo(() => {
    if (!values.length || !labels.length) return { labels: [], datasets: [] }
    const shouldZigzag = zigzagEnabled && values.length >= 2
    const zigData = shouldZigzag ? zigzagify(values, INTENSITY, { minPoints: 2, clampToRange: false, yMin, yMax }) : values
    return ({
      labels,
      datasets: [
        {
          label: 'Main feed',
          data: zigData,
          borderWidth: 2.8,
          borderColor: '#00ff6a',
          tension: 0.45,
          cubicInterpolationMode: 'monotone',
          pointRadius: 3,
          pointHoverRadius: 6,
          pointBackgroundColor: '#00ff6a',
          pointBorderColor: '#00ff6a',
          pointBorderWidth: 1,
          spanGaps: true,
          fill: false,
          backgroundColor: function (context) {
            const chart = context.chart
            const c = chart && chart.ctx
            const chartArea = chart && chart.chartArea
            if (!c || !chartArea) return 'rgba(0,0,0,0)'
            const key = `${chartArea.left}:${chartArea.top}:${chartArea.right}:${chartArea.bottom}:mainGradient`
            if (!chart._mainGradient || chart._mainGradientKey !== key) {
              const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
              g.addColorStop(0, 'rgba(0,255,106,0.14)')
              g.addColorStop(0.5, 'rgba(0,255,106,0.06)')
              g.addColorStop(1, 'rgba(0,0,0,0)')
              chart._mainGradient = g
              chart._mainGradientKey = key
            }
            return chart._mainGradient
          },
          borderCapStyle: 'round',
          borderJoinStyle: 'round'
        }
      ]
    })
  }, [labels, values, zigzagEnabled, yMin, yMax])

  const mainChartOptions = useMemo(() => ({
    plugins: {
      legend: { display: false },
      tooltip: { enabled: true, mode: 'index', intersect: false },
      zoom: { pan: { enabled: true, mode: 'x' }, zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' } }
    },
    scales: {
      x: { grid: { display: false, color: 'rgba(255,255,255,0.02)' }, ticks: { display: true, color: 'rgba(255,255,255,0.6)' } },
      y: { min: yMin, max: yMax, grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { display: true, color: 'rgba(255,255,255,0.6)' } }
    },
    elements: { line: { borderCapStyle: 'round' }, point: {} },
    maintainAspectRatio: false,
    responsive: true,
    interaction: { intersect: false, mode: 'index' },
    layout: { padding: { top: 10, right: 14, left: 14, bottom: 10 } }
  }), [yMin, yMax])

  function applyFeed() {
    if (!feedInput) { toast.error('Enter a feed address or select a preset'); return }
    setFeedToUse(feedInput)
    setShowEditFeed(false)
    toast.success('Feed applied')
  }

  function resetToDefault() {
    setFeedInput(envDefault)
    setFeedToUse(envDefault)
    try { localStorage.setItem('lastFeed', envDefault) } catch {}
    toast('Reset to default')
  }

  // ------- UPDATED: derivedMainPrice only when real data exists --------
  const derivedMainPrice = useMemo(() => {
    if (mainError) return null
    if (mainPrice != null && Number.isFinite(Number(mainPrice))) return Number(mainPrice)
    if (Array.isArray(mainHistory) && mainHistory.length) {
      const last = mainHistory[mainHistory.length - 1]
      if (last && Number.isFinite(Number(last.v))) return Number(last.v)
    }
    return null
  }, [mainError, mainPrice, mainHistory])

  const lastValueText = derivedMainPrice != null ? fmtCurrency(derivedMainPrice) : ''

  // Ensure chart updates once chartArea is ready
  useEffect(() => {
    try {
      const ch = chartRef && chartRef.current
      if (!ch) return
      let raf = null
      let start = performance.now()
      const maxMs = 500
      const tick = () => {
        try {
          const chartInstance = ch?.chartInstance || ch
          if (chartInstance && chartInstance.chartArea) {
            try { chartInstance.update() } catch (e) { /* ignore */ }
            return
          }
        } catch (e) { /* ignore */ }
        if (performance.now() - start < maxMs) {
          raf = requestAnimationFrame(tick)
        } else {
          try { (ch?.chartInstance || ch)?.update() } catch (e) { /* ignore */ }
        }
      }
      raf = requestAnimationFrame(tick)
      return () => { if (raf) cancelAnimationFrame(raf) }
    } catch (e) { /* ignore */ }
  }, [labels.length, values.length, yMin, yMax])

  return (
    <div className="app-shell layout-has-sidebar">
      <Toaster position="top-right" />

      <Sidebar />

      <main className="main-area" role="main">

        <div className="metric-grid" style={{ marginTop: 16 }}>
          <MetricCard
            title="Bitcoin (BTC)"
            subtitle="True Chart"
            percent={ Number(computeChangePercentFromTicker(btcTicker)).toFixed(2) }
            points={ extractPointsFromTicker(btcTicker) }
            theme="green"
          />
          <MetricCard
            title="Binance (BNB)"
            subtitle="True Chart"
            percent={ Number(computeChangePercentFromTicker(bnbTicker)).toFixed(2) }
            points={ extractPointsFromTicker(bnbTicker) }
            theme="red"
          />
          <MetricCard
            title="Ethereum (ETH)"
            subtitle="True Chart"
            percent={ Number(computeChangePercentFromTicker(ethTicker)).toFixed(2) }
            points={ extractPointsFromTicker(ethTicker) }
            theme="purple"
          />
        </div>

        <div className="topbar">
          <div className="topbar-left">
            <motion.div className="price-big gradient" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
              {derivedMainPrice != null ? fmtCurrency(derivedMainPrice) : '—'}
            </motion.div>
            <div className="price-sub">{cleanHistory.length ? `Last: ${new Date(cleanHistory[cleanHistory.length - 1].t).toLocaleString()}` : (mainError ? 'Error' : 'Connecting...')}</div>

            {/* --- compact feed switcher placed next to the price (moved here) --- */}
            <div style={{ marginTop: 8, maxWidth: 420 }}>
              <FeedSwitcher
                blocksenseFeed={import.meta.env.VITE_BLOCKSENSE_FEED || '0x68D7d0FEF0637b68F85Ed3Fd6DD5BAf96585be1e'}
                customFeed={import.meta.env.VITE_CUSTOM_FEED || '0x5ce768977eDb6d4ba6C827Fc94983b10458D37a5'}
                rpcUrl={import.meta.env.VITE_RPC || 'https://testnet.aurora.dev'}
              />
            </div>

            <div className="presets" role="tablist" aria-label="feed presets">
              <button className={`preset-pill ${feedToUse === FEEDS.BTC_USD ? 'active' : ''}`} onClick={() => { setFeedInput(FEEDS.BTC_USD); setFeedToUse(FEEDS.BTC_USD) }}>BTC</button>
              <button className={`preset-pill ${feedToUse === FEEDS.ETH_USD ? 'active' : ''}`} onClick={() => { setFeedInput(FEEDS.ETH_USD); setFeedToUse(FEEDS.ETH_USD) }}>ETH</button>
              <button className={`preset-pill ${feedToUse === FEEDS.BNB_USD ? 'active' : ''}`} onClick={() => { setFeedInput(FEEDS.BNB_USD); setFeedToUse(FEEDS.BNB_USD) }}>BNB</button>
              <button className={`preset-pill ${feedToUse === FEEDS.SOL_USD ? 'active' : ''}`} onClick={() => { setFeedInput(FEEDS.SOL_USD); setFeedToUse(FEEDS.SOL_USD) }}>SOL</button>
            </div>
          </div>

          <div className="top-controls" role="form" aria-label="Controls">
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {!showEditFeed && <div className="feed-chip" title={feedInput}>{shortenAddr(feedInput)}</div>}
                {showEditFeed && <input className="input-feed" value={feedInput} onChange={(e) => setFeedInput(e.target.value)} placeholder="Paste feed address (0x...)" />}
                <button className="btn-neon apply" onClick={applyFeed}>Apply Feed</button>
                <button className="pill reset" onClick={resetToDefault}>Reset to Default</button>
                <button className="pill reset" onClick={() => setShowEditFeed(s => !s)}>{showEditFeed ? 'Done' : 'Edit'}</button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ width: 12, height: 12, borderRadius: 12, background: mainStatus === 'connected' ? 'linear-gradient(180deg,#00ff6a,#00d26a)' : mainStatus === 'polling' ? '#8a7aff' : '#6b7280' }} />
                <div style={{ color: 'var(--muted)', fontSize: 13 }}>{mainStatus}</div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={overlayEnabled} onChange={(e) => setOverlayEnabled(e.target.checked)} />
                <span style={{ color: 'var(--muted)' }}>Overlay</span>
              </label>

              <select value={overlayFeed} onChange={(e) => setOverlayFeed(e.target.value)} style={{ borderRadius: 8, padding: '6px 8px', background: '#0b0b0d', color: '#f7f8fa', border: '1px solid rgba(255,255,255,0.03)' }}>
                <option value={FEEDS.ETH_USD}>ETH</option>
                <option value={FEEDS.BNB_USD}>BNB</option>
                <option value={FEEDS.SOL_USD}>SOL</option>
              </select>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={debugMode} onChange={(e) => setDebugMode(e.target.checked)} />
                <span style={{ color: 'var(--muted)' }}>Debug</span>
              </label>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr var(--right-w)', gap: 18, marginTop: 16 }}>
          <div className="chart-card" role="region" aria-label="Summary chart">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{ width: 12, height: 12, borderRadius: 12, background: 'linear-gradient(180deg,#00ff6a,#00d26a)' }} />
                <div style={{ fontWeight: 700 }}>Top Markets</div>
                <div style={{ marginLeft: 12, color: 'var(--muted)' }}>Blocksense · Aurora Testnet</div>
              </div>
              <div style={{ color: 'var(--muted)' }}>{mainError && <div style={{ color: '#ff6b6b' }}>{mainError.message}</div>}</div>
            </div>

            <div className="chart-wrapper" style={{ marginTop: 16 }}>
              { mainError && (
                <div style={{ borderRadius: 10, padding: 12, background: 'rgba(255,20,20,0.03)', color: '#ff6b6b', marginBottom: 8 }}>
                  <strong>Feed error:</strong>&nbsp;{mainError.message || 'Unknown error'}
                  { mainError.code && <span style={{ marginLeft: 12, color: '#ff9b9b' }}>({mainError.code})</span> }
                  { mainError.raw && <div style={{ marginTop: 6, color: '#ffb3b3', fontSize: 12 }}>raw: {String(mainError.raw)}</div> }
                </div>
              )}

              { lastValueText && <div className="chart-last-badge" aria-hidden>{lastValueText}</div> }

              {/* UPDATED: show skeleton while loading instead of fake numbers */}
              <div style={{ height: '100%', width: '100%', position: 'relative' }}>
                {(!values.length && !mainError) ? (
                  <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div className="skeleton" style={{ width: '100%', height: '84%', borderRadius: 10 }} />
                  </div>
                ) : (
                  <div style={{ height: '100%', width: '100%' }}>
                    <Line ref={chartRef} data={mainChartData} options={mainChartOptions} />
                  </div>
                )}
              </div>

            </div>

            <div className="small-cards" style={{ marginTop: 18 }}>
              {/* small cards for BTC/ETH/BNB/SOL (unchanged) */}
              <div className="small-card">
                <div className="card-strip">
                  <div className="token-badge"><TokenLogo token="btc" size={22} /></div>
                  <div style={{ fontWeight: 700 }}>Bitcoin BTC</div>
                  <div style={{ marginLeft: 'auto' }} className="small-muted">Bitcoin USD</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 56 }}>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>Bitcoin BTC</div>
                    <div style={{ fontSize: 12, color: '#8aa0a6' }}>Bitcoin USD</div>
                  </div>
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 20, fontWeight: 800 }}>{fmtCurrency(btcTicker.price)}</div>
                    <div style={{ marginTop: 6 }}>
                      {(() => {
                        const pct = computeChangePercentFromTicker(btcTicker)
                        const cls = pct >= 0 ? 'percent-badge percent-up' : 'percent-badge percent-down'
                        const sign = pct >= 0 ? '↑' : '↓'
                        return <span className={cls}>{sign} {Math.abs(Number(pct || 0)).toFixed(2)}%</span>
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              <div className="small-card">
                <div className="card-strip">
                  <div className="token-badge"><TokenLogo token="eth" size={22} /></div>
                  <div style={{ fontWeight: 700 }}>Ethereum ETH</div>
                  <div style={{ marginLeft: 'auto' }} className="small-muted">Ethereum USD</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 56 }}>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>Ethereum ETH</div>
                    <div style={{ fontSize: 12, color: '#8aa0a6' }}>Ethereum USD</div>
                  </div>
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 20, fontWeight: 800 }}>{fmtCurrency(ethTicker.price)}</div>
                    <div style={{ marginTop: 6 }}>
                      {(() => {
                        const pct = computeChangePercentFromTicker(ethTicker)
                        const cls = pct >= 0 ? 'percent-badge percent-up' : 'percent-badge percent-down'
                        const sign = pct >= 0 ? '↑' : '↓'
                        return <span className={cls}>{sign} {Math.abs(Number(pct || 0)).toFixed(2)}%</span>
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              <div className="small-card">
                <div className="card-strip">
                  <div className="token-badge"><TokenLogo token="bnb" size={22} /></div>
                  <div style={{ fontWeight: 700 }}>BNB BNB</div>
                  <div style={{ marginLeft: 'auto' }} className="small-muted">Binance USD</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 56 }}>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>BNB BNB</div>
                    <div style={{ fontSize: 12, color: '#8aa0a6' }}>Binance USD</div>
                  </div>
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 20, fontWeight: 800 }}>{fmtCurrency(bnbTicker.price)}</div>
                    <div style={{ marginTop: 6 }}>
                      {(() => {
                        const pct = computeChangePercentFromTicker(bnbTicker)
                        const cls = pct >= 0 ? 'percent-badge percent-up' : 'percent-badge percent-down'
                        const sign = pct >= 0 ? '↑' : '↓'
                        return <span className={cls}>{sign} {Math.abs(Number(pct || 0)).toFixed(2)}%</span>
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              <div className="small-card">
                <div className="card-strip">
                  <div className="token-badge"><TokenLogo token="sol" size={22} /></div>
                  <div style={{ fontWeight: 700 }}>Solana SOL</div>
                  <div style={{ marginLeft: 'auto' }} className="small-muted">Solana USD</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 56 }}>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>Solana SOL</div>
                    <div style={{ fontSize: 12, color: '#8aa0a6' }}>Solana USD</div>
                  </div>
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 20, fontWeight: 800 }}>{fmtCurrency(solTicker.price)}</div>
                    <div style={{ marginTop: 6 }}>
                      {(() => {
                        const pct = computeChangePercentFromTicker(solTicker)
                        const cls = pct >= 0 ? 'percent-badge percent-up' : 'percent-badge percent-down'
                        const sign = pct >= 0 ? '↑' : '↓'
                        return <span className={cls}>{sign} {Math.abs(Number(pct || 0)).toFixed(2)}%</span>
                      })()}
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>

          <aside className="right-column" aria-label="Right column">
            <div className="right-card pro-card">
              <div style={{ padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <h3 style={{ margin: 0 }}>CFO managed Portfolio</h3>
                    <p style={{ color: 'var(--muted)', marginTop: 8 }}>A professional solution for those looking to leave the research on crypto investments in professional expert hands.</p>
                  </div>
                  <div className="pro-badge">PRO</div>
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button className="btn-neon">Activate Program</button>
                  <button className="pill">Schedule</button>
                </div>
              </div>
            </div>

            <div className="right-card exchange-card">
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button className="tab active">Swap</button>
                <button className="tab">Limit</button>
              </div>

              <div style={{ padding: '6px 0 10px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ color: 'var(--muted)', fontWeight: 700 }}>BTC</div>
                  <div style={{ fontWeight: 800 }}>$70,000</div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 18 }}>
                  <div style={{ color: 'var(--muted)', fontWeight: 700 }}>ETH</div>
                  <div style={{ fontWeight: 800 }}>$4,300</div>
                </div>

                <button className="btn-neon" style={{ width: '100%' }}>Swap</button>
              </div>
            </div>

            <div className="right-card">
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Market insights <span style={{ color: 'var(--muted)', float: 'right' }}>2d</span></div>
              <div style={{ color: 'var(--muted)' }}>Quick market summary and signals to help you decide on trades.</div>
            </div>
          </aside>
        </div>

      </main>
    </div>
  )
}
