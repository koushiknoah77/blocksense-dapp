import React, { useMemo, useRef, useEffect } from 'react'
import { Line } from 'react-chartjs-2'
import Chart from 'chart.js/auto'
import { highlightLastPointPlugin } from './plugins/highlightLastPointPlugin'

// try to register plugin (harmless if already registered)
try { Chart.register && Chart.register(highlightLastPointPlugin) } catch (e) { /* ignore */ }

/* local small shadow plugin to preserve glow for metric cards (non-destructive) */
const lineShadowPluginLocal = {
  id: 'lineShadowLocal',
  beforeDatasetDraw(chart, args, options) {
    try {
      const meta = (typeof args === 'number') ? chart.getDatasetMeta(args) : args?.meta || chart.getDatasetMeta(0)
      if (!meta || !meta.dataset) return
      const ctx = chart.ctx
      ctx.save()
      ctx.globalCompositeOperation = options?.globalCompositeOperation || 'lighter'
      ctx.shadowColor = options?.shadowColor || 'rgba(0,255,106,0.10)'
      ctx.shadowBlur = options?.shadowBlur ?? 12
      try { meta.dataset.draw(ctx) } catch (e) { /* ignore */ }
      ctx.restore()
    } catch (e) { /* ignore */ }
  }
}
try { Chart.register && Chart.register(lineShadowPluginLocal) } catch (e) { /* ignore */ }
/* END FIX */

function themeFromKey(key = 'green') {
  if (key === 'red') return {
    line: '#ff6b6b',
    fillStops: ['rgba(255,107,107,0.16)', 'rgba(255,107,107,0.06)', 'rgba(255,107,107,0.02)']
  }
  if (key === 'purple') return {
    line: '#9a7aff',
    fillStops: ['rgba(154,122,255,0.16)', 'rgba(154,122,255,0.06)', 'rgba(154,122,255,0.02)']
  }
  return {
    line: '#00ff6a',
    fillStops: ['rgba(0,255,106,0.18)', 'rgba(0,255,106,0.08)', 'rgba(0,255,106,0.02)']
  }
}

function ensurePoints(points) {
  if (!Array.isArray(points) || points.length === 0) return [0, 0]
  if (points.length === 1) return [points[0], points[0]]
  return points.map(p => (typeof p === 'number' && Number.isFinite(p)) ? p : 0)
}

export default function MetricCard({ title = '', subtitle = 'True Chart', percent = 0, points = [0, 1], theme = 'green' }) {
  const t = themeFromKey(theme)
  const safePoints = useMemo(() => ensurePoints(points), [points])

  /* FIX: if safePoints are constant, add tiny jitter so sparkline isn't flat */
  const displayPoints = useMemo(() => {
    if (!safePoints || !safePoints.length) return [0,1]
    const allSame = safePoints.every(v => v === safePoints[0])
    if (allSame) {
      const base = safePoints[0] || 1
      return safePoints.map((v, i) => v + ((i - (safePoints.length - 1)/2) * (Math.abs(base) * 0.002 + 0.01)))
    }
    return safePoints
  }, [safePoints])
  /* END FIX */

  const chartRef = useRef(null)

  const data = useMemo(() => ({
    labels: displayPoints.map((_, i) => i),
    datasets: [{
      label: title,
      data: displayPoints,
      borderColor: t.line,
      borderWidth: 3.2,
      tension: 0.18,
      cubicInterpolationMode: 'monotone',
      pointRadius: function(context) {
        const idx = context.dataIndex
        const len = (context.dataset && context.dataset.data) ? context.dataset.data.length : 0
        return (idx === len - 1) ? 4 : 0
      },
      pointBackgroundColor: function(context) {
        const idx = context.dataIndex
        const len = (context.dataset && context.dataset.data) ? context.dataset.data.length : 0
        return (idx === len - 1) ? '#ffffff' : 'rgba(0,0,0,0)'
      },
      pointBorderColor: t.line,
      pointBorderWidth: function(context) {
        const idx = context.dataIndex
        const len = (context.dataset && context.dataset.data) ? context.dataset.data.length : 0
        return (idx === len - 1) ? 2 : 0
      },
      fill: true, // metric cards: keep area fill
      backgroundColor: function (ctx) {
        const chart = ctx.chart
        const { ctx: c, chartArea } = chart
        if (!chartArea) return 'rgba(0,0,0,0)'
        const key = `${chartArea.left}:${chartArea.top}:${chartArea.right}:${chartArea.bottom}:${t.line}`
        if (!chart._metricGradientCache || chart._metricGradientCacheKey !== key) {
          const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
          g.addColorStop(0, t.fillStops[0])
          g.addColorStop(0.45, t.fillStops[1])
          g.addColorStop(1, 'rgba(0,0,0,0)')
          chart._metricGradientCache = g
          chart._metricGradientCacheKey = key
        }
        return chart._metricGradientCache
      },
      borderCapStyle: 'round',
      borderJoinStyle: 'round'
    }]
  }), [displayPoints, t])

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: {
      legend: { display: false },
      tooltip: { enabled: false },
      highlightLastPoint: {
        showColumn: true,                // enable column for metric cards
        columnWidth: 44,
        columnMaxAlpha: 0.18,
        columnMidAlpha: 0.06
      },
      lineShadowLocal: { shadowColor: 'rgba(0,255,106,0.10)', shadowBlur: 12 }
    },
    scales: { x: { display: false }, y: { display: false } },
    elements: { line: { borderCapStyle: 'round' } },
    layout: { padding: { top: 6, bottom: 6, left: 6, right: 6 } },
    interaction: { intersect: false }
  }), [])

  // Force rerender on resize so gradient cache updates reliably
  useEffect(() => {
    const el = chartRef.current && chartRef.current.canvas ? chartRef.current.canvas : null
    if (!el) return
    let timeout = null
    const onResize = () => {
      const chart = chartRef.current ? chartRef.current : null
      if (chart) {
        chart._metricGradientCache = null
        chart._metricGradientCacheKey = null
      }
      if (timeout) clearTimeout(timeout)
      timeout = setTimeout(() => {
        try { chartRef.current && chartRef.current.update && chartRef.current.update() } catch (e) {}
      }, 80)
    }
    window.addEventListener('resize', onResize)
    return () => { window.removeEventListener('resize', onResize); if (timeout) clearTimeout(timeout) }
  }, [])

  return (
    <div className="top-card metric-card metric-card--grid" role="group" aria-label={title} style={{ minHeight: 170 }}>
      <div className="card-grid" aria-hidden />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div>
          <div className="card-title">{title}</div>
          <div className="card-sub">{subtitle}</div>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ height: 28 }} />
          <div className="percent-big" style={{ color: t.line, marginTop: 2 }}>{Number(percent).toFixed(2)}%</div>
        </div>
      </div>

      <div style={{ marginTop: 8, height: 84, position: 'relative' }}>
        <Line ref={chartRef} data={data} options={options} plugins={[highlightLastPointPlugin]} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className={`percent-change ${percent >= 0 ? 'percent-up' : 'percent-down'}`} style={{ fontWeight: 800, padding: '6px 10px', borderRadius: 999 }}>
            {percent >= 0 ? '↑' : '↓'} {Math.abs(Math.round((Number(percent) % 100) || 0))}%
          </div>
        </div>

        <div aria-hidden />
      </div>
    </div>
  )
}
