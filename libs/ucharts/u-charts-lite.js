// Minimal uCharts-like helper for uni-app using uni.createCanvasContext
// Supports column and line charts with axes and grid

export default class UChartsLite {
  constructor(opts) {
    this.opts = Object.assign({
      type: 'line',
      categories: [],
      series: [],
      width: 300,
      height: 200,
      padding: [24, 24, 48, 56], // top, right, bottom, left
      xAxis: { disableGrid: false },
      yAxis: { min: 0, max: 100, splitNumber: 5, format: v => v },
      legend: { show: false },
      fontColor: '#4B5563',
      gridColor: 'rgba(60,60,67,0.22)'
    }, opts || {})
    if (!this.opts.context) throw new Error('context is required')
    this.ctx = this.opts.context
    this.dpr = wx?.getSystemInfoSync?.().pixelRatio || 1
    this.init()
  }

  init() {
    const [pt, pr, pb, pl] = this.opts.padding
    this.pl = pl; this.pr = pr; this.pt = pt; this.pb = pb
    this.chartW = this.opts.width - pl - pr
    this.chartH = this.opts.height - pt - pb
    this.axisX0 = this.pl
    this.axisY0 = this.opts.height - this.pb
    this.axisX1 = this.opts.width - this.pr
    this.axisY1 = this.pt
  }

  clear() {
    this.ctx.clearRect(0, 0, this.opts.width, this.opts.height)
  }

  drawGrid() {
    const { yAxis, gridColor } = this.opts
    const splits = Math.max(2, yAxis.splitNumber || 5)
    const stepY = this.chartH / splits
    this.ctx.setStrokeStyle(gridColor)
    this.ctx.setLineWidth(1)
    for (let i = 0; i <= splits; i++) {
      const y = this.axisY0 - i * stepY
      this.ctx.beginPath()
      this.ctx.moveTo(this.axisX0, y)
      this.ctx.lineTo(this.axisX1, y)
      this.ctx.stroke()
    }
    if (!this.opts.xAxis?.disableGrid) {
      const n = this.opts.categories.length
      const stepX = this.chartW / Math.max(1, n - 1)
      for (let i = 0; i < n; i++) {
        const x = this.axisX0 + i * stepX
        this.ctx.beginPath()
        this.ctx.moveTo(x, this.axisY0)
        this.ctx.lineTo(x, this.axisY1)
        this.ctx.stroke()
      }
    }
  }

  drawAxesAndLabels() {
    const { yAxis, fontColor } = this.opts
    const splits = Math.max(2, yAxis.splitNumber || 5)
    const stepYVal = (yAxis.max - yAxis.min) / splits
    const stepY = this.chartH / splits

    this.ctx.setFontSize(12)
    this.ctx.setFillStyle(fontColor)
    // Ensure Y-axis labels are drawn OUTSIDE the chart area
    this.ctx.setTextAlign && this.ctx.setTextAlign('right')
    this.ctx.setTextBaseline && this.ctx.setTextBaseline('middle')

    for (let i = 0; i <= splits; i++) {
      const y = this.axisY0 - i * stepY
      const val = yAxis.min + i * stepYVal
      const text = typeof yAxis.format === 'function' ? yAxis.format(val) : String(val)
      // Draw text just left of the y-axis line
      this.ctx.fillText(text, this.pl - 8, y)
    }

    const labels = this.opts.categories
    const n = labels.length
    const stepX = this.chartW / Math.max(1, n - 1)
    for (let i = 0; i < n; i++) {
      const x = this.axisX0 + i * stepX
      const label = labels[i]
      this.ctx.save()
      this.ctx.setTextAlign('center')
      this.ctx.fillText(label, x, this.axisY0 + 18)
      this.ctx.restore()
    }
  }

  yToCanvas(val) {
    const { yAxis } = this.opts
    const pct = (val - yAxis.min) / (yAxis.max - yAxis.min)
    return this.axisY0 - pct * this.chartH
  }

  xToCanvas(i) {
    const n = this.opts.categories.length
    const stepX = this.chartW / Math.max(1, n - 1)
    return this.axisX0 + i * stepX
  }

  render() {
    this.clear()
    this.drawGrid()
    this.drawAxesAndLabels()
    if (this.opts.type === 'column') this.drawColumns()
    if (this.opts.type === 'line') this.drawLine()
    this.ctx.draw()
  }

  drawColumns() {
    const series = this.opts.series[0] || { data: [] }
    const data = series.data || []
    const colors = series.barColors || []
    const baseColor = series.color || '#7C3AED'
    const n = data.length
    const step = this.chartW / n
    const barW = step * 0.55
    for (let i = 0; i < n; i++) {
      const val = data[i]
      if (typeof val !== 'number' || !isFinite(val)) {
        continue
      }
      const x = this.axisX0 + i * step + (step - barW) / 2
      const y = this.yToCanvas(val)
      const h = this.axisY0 - y
      const c = colors[i] || baseColor
      this.ctx.setFillStyle(c)
      this.ctx.fillRect(x, y, barW, Math.max(2, h))
    }
  }

  drawLine() {
    const series = this.opts.series[0] || { data: [] }
    const data = series.data || []
    const color = series.color || '#E2463F'
    const n = data.length
    this.ctx.setStrokeStyle(color)
    this.ctx.setLineWidth(series.lineWidth || 2)
    let pathStarted = false
    for (let i = 0; i < n; i++) {
      const val = data[i]
      if (typeof val !== 'number' || !isFinite(val)) {
        if (pathStarted) {
          this.ctx.stroke()
          pathStarted = false
        }
        continue
      }
      const x = this.xToCanvas(i)
      const y = this.yToCanvas(val)
      if (!pathStarted) {
        this.ctx.beginPath()
        this.ctx.moveTo(x, y)
        pathStarted = true
      } else {
        this.ctx.lineTo(x, y)
      }
    }
    if (pathStarted) {
      this.ctx.stroke()
    }

    const showPoint = series.showPoint !== false
    if (showPoint) {
      const r = series.pointRadius || 3
      this.ctx.setFillStyle('#FFFFFF')
      this.ctx.setStrokeStyle(color)
      for (let i = 0; i < n; i++) {
        const val = data[i]
        if (typeof val !== 'number' || !isFinite(val)) {
          continue
        }
        const x = this.xToCanvas(i)
        const y = this.yToCanvas(val)
        this.ctx.beginPath()
        this.ctx.arc(x, y, r, 0, Math.PI * 2)
        this.ctx.fill()
        this.ctx.stroke()
      }
    }
  }
}
