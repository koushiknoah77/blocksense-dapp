// src/plugins/paintChartAreaBgPlugin.js
// Paints a subtle background inside the chartArea before datasets are drawn.
// Prevents decorative overlays under the canvas from bleeding through.

export const paintChartAreaBgPlugin = {
  id: 'paintChartAreaBg',
  beforeDraw(chart) {
    try {
      const { ctx, chartArea } = chart
      if (!chartArea || !ctx) return

      ctx.save()

      // subtle gradient matching .chart-wrapper background
      const grad = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
      grad.addColorStop(0, 'rgba(255,255,255,0.004)')
      grad.addColorStop(1, 'rgba(0,0,0,0.00)')

      ctx.fillStyle = grad
      ctx.fillRect(chartArea.left - 1, chartArea.top - 1,
                   (chartArea.right - chartArea.left) + 2,
                   (chartArea.bottom - chartArea.top) + 2)

      ctx.restore()
    } catch (e) {
      // ignore drawing errors
    }
  }
}
