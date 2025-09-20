// src/plugins/highlightLastPointPlugin.js
// Draws: optional vertical translucent column, thin marker, glowing outer circle,
// inner dot, and value badge. Uses dataset.borderColor to derive glow color.

function hexToRgba(hex, alpha = 0.14) {
  if (!hex) return `rgba(0,255,106,${alpha})`
  const s = String(hex).trim()
  if (s.startsWith('rgba')) return s
  if (s.startsWith('rgb(') || s.startsWith('rgb ')) {
    const m = s.match(/(\d+)[^\d]+(\d+)[^\d]+(\d+)/)
    if (m) return `rgba(${m[1]},${m[2]},${m[3]},${alpha})`
  }
  const hexOnly = s.replace('#', '')
  if (hexOnly.length === 3) {
    const r = parseInt(hexOnly[0] + hexOnly[0], 16)
    const g = parseInt(hexOnly[1] + hexOnly[1], 16)
    const b = parseInt(hexOnly[2] + hexOnly[2], 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  if (hexOnly.length === 6) {
    const r = parseInt(hexOnly.slice(0, 2), 16)
    const g = parseInt(hexOnly.slice(2, 4), 16)
    const b = parseInt(hexOnly.slice(4, 6), 16)
    return `rgba(${r},${g},${b},${alpha})`
  }
  return `rgba(0,255,106,${alpha})`
}

export const highlightLastPointPlugin = {
  id: 'highlightLastPoint',
  afterDatasetsDraw(chart) {
    try {
      const { ctx, chartArea, data, options } = chart
      if (!chartArea) return
      const meta = chart.getDatasetMeta(0)
      if (!meta || !meta.data || meta.data.length === 0) return
      const lastEl = meta.data[meta.data.length - 1]
      if (!lastEl) return

      const x = lastEl.x
      const y = lastEl.y
      const dataset = data.datasets && data.datasets[0] ? data.datasets[0] : null

      const pluginOpts = (options && options.plugins && options.plugins.highlightLastPoint) || {}
      const defaults = {
        showColumn: true,
        columnWidth: 46,
        columnMaxAlpha: 0.18,
        columnMidAlpha: 0.06,
        markerWidth: 2,
        markerColor: (dataset && dataset.borderColor) ? dataset.borderColor : '#00ff6a',
        outerRadius: 9,
        innerRadius: 4,
        outerFill: 'rgba(0,0,0,0.55)',
        innerFill: '#ffffff',
        shadowColor: (dataset && dataset.borderColor) ? hexToRgba(dataset.borderColor, 0.14) : 'rgba(0,255,106,0.14)',
        shadowBlurForCircle: 16,
        badgePadding: 10,
        badgeBg: 'rgba(0,0,0,0.72)',
        badgeBorder: 'rgba(255,255,255,0.06)',
        badgeTextColor: '#ffffff',
        badgeFont: '700 12px Inter, system-ui'
      }
      const opts = Object.assign({}, defaults, pluginOpts)

      // Column (gradient) if enabled - clipped to chart area
      if (opts.showColumn) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, chartArea.bottom - chartArea.top)
        ctx.clip()

        const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
        const colBase = (dataset && dataset.borderColor) ? dataset.borderColor : '#00ff6a'
        g.addColorStop(0, hexToRgba(colBase, opts.columnMaxAlpha))
        g.addColorStop(0.45, hexToRgba(colBase, opts.columnMidAlpha))
        g.addColorStop(1, 'rgba(0,0,0,0)')

        ctx.fillStyle = g
        const rectW = Math.max(2, opts.columnWidth)
        const rectX = x - rectW / 2
        const rectY = chartArea.top
        const rectH = chartArea.bottom - chartArea.top
        roundRectSafe(ctx, rectX, rectY, rectW, rectH, rectW / 2)
        ctx.fill()
        ctx.restore()
      }

      // thin vertical marker
      ctx.save()
      ctx.beginPath()
      ctx.lineWidth = opts.markerWidth
      ctx.strokeStyle = opts.markerColor
      ctx.shadowColor = 'transparent'
      ctx.moveTo(x, chartArea.top)
      ctx.lineTo(x, chartArea.bottom)
      ctx.stroke()
      ctx.restore()

      // outer circle with glow
      ctx.save()
      ctx.beginPath()
      ctx.shadowBlur = opts.shadowBlurForCircle
      ctx.shadowColor = opts.shadowColor
      ctx.fillStyle = opts.outerFill
      ctx.arc(x, y, opts.outerRadius, 0, 2 * Math.PI)
      ctx.fill()
      ctx.restore()

      // inner dot
      ctx.save()
      ctx.beginPath()
      ctx.fillStyle = opts.innerFill
      ctx.arc(x, y, opts.innerRadius, 0, 2 * Math.PI)
      ctx.fill()
      ctx.restore()

      // price/value badge
      const lastValue = dataset && Array.isArray(dataset.data) ? dataset.data[dataset.data.length - 1] : null
      const text = (typeof lastValue === 'number')
        ? `$${Number(lastValue).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
        : (lastValue != null ? String(lastValue) : '—')

      ctx.save()
      ctx.font = opts.badgeFont
      ctx.textBaseline = 'middle'
      const textWidth = ctx.measureText(text).width
      const bw = textWidth + opts.badgePadding * 2
      const bh = 26
      let bx = x + 10
      if (bx + bw > chartArea.right - 8) bx = chartArea.right - bw - 8
      if (bx < chartArea.left + 8) bx = chartArea.left + 8
      const by = Math.max(chartArea.top + 8, Math.min(y - bh / 2, chartArea.bottom - bh - 8))

      roundRectSafe(ctx, bx, by, bw, bh, bh / 2)
      ctx.fillStyle = opts.badgeBg
      ctx.fill()
      ctx.lineWidth = 1
      ctx.strokeStyle = opts.badgeBorder
      ctx.stroke()

      ctx.fillStyle = opts.badgeTextColor
      ctx.textAlign = 'center'
      ctx.fillText(text, bx + bw / 2, by + bh / 2)
      ctx.restore()
    } catch (err) {
      // swallow drawing errors
    }
  }
}

function roundRectSafe(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, Math.floor(Math.min(w, h) / 2)))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}
