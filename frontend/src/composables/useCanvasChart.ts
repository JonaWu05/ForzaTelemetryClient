import { type Ref, onUnmounted, watch } from 'vue'
import { chartFps } from './useChartSettings'

export const CHART_LEN = 120
export const BUF_LEN = CHART_LEN + 1  // index 0 stays off-screen left during scroll

export function createBuf(): Float32Array {
  return new Float32Array(BUF_LEN)
}

export interface CanvasSeries {
  buf: Float32Array
  head: () => number
  color: string
  lineWidth?: number
  opacity?: number
  mapY: (v: number, ch: number) => number
  enabled?: () => boolean
}

export interface CanvasGridLine {
  yFraction: number
  color?: string
  lineWidth?: number
}

const STD_GRID: CanvasGridLine[] = [
  { yFraction: 0.25 },
  { yFraction: 0.5 },
  { yFraction: 0.75 },
]

export function useCanvasChart(
  canvasRef: Ref<HTMLCanvasElement | null>,
  series: CanvasSeries[],
  options?: { gridLines?: CanvasGridLine[] },
) {
  const grid = options?.gridLines ?? STD_GRID
  let _rafId = 0, _animStart = 0, _intervalMs = 33, _lastPushMs = 0

  function draw(scrollX: number) {
    const canvas = canvasRef.value
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    const cw = canvas.clientWidth
    const ch = canvas.clientHeight
    if (cw <= 0 || ch <= 0) return

    const pw = Math.round(cw * dpr)
    const ph = Math.round(ch * dpr)
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw
      canvas.height = ph
    }

    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cw, ch)

    for (const g of grid) {
      const y = ch * g.yFraction
      ctx.strokeStyle = g.color ?? '#0d1a26'
      ctx.lineWidth = g.lineWidth ?? 0.5
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(cw, y)
      ctx.stroke()
    }

    const stepW = cw / (CHART_LEN - 1)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, cw, ch)
    ctx.clip()

    for (const s of series) {
      if (s.enabled && !s.enabled()) continue
      ctx.globalAlpha = s.opacity ?? 1
      ctx.strokeStyle = s.color
      ctx.lineWidth = s.lineWidth ?? 1.5
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const head = s.head()
      for (let j = 0; j < BUF_LEN; j++) {
        const x = (j - 1) * stepW + scrollX
        const v = s.buf[(head + 1 + j) % BUF_LEN]
        const y = s.mapY(v, ch)
        if (j === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }

    ctx.globalAlpha = 1
    ctx.restore()
  }

  function animFrame(ts: number) {
    if (document.hidden) { _rafId = 0; return }
    const canvas = canvasRef.value
    const stepW = canvas ? canvas.clientWidth / (CHART_LEN - 1) : 0
    const elapsed = ts - _animStart
    const t = Math.min(elapsed / _intervalMs, 1)
    draw(stepW * (1 - t))
    _rafId = t < 1 ? requestAnimationFrame(animFrame) : 0
  }

  function tryPush(now: number): boolean {
    if (document.hidden) return false
    if (now - _lastPushMs < 1000 / chartFps.value) return false
    _intervalMs = _lastPushMs > 0 ? Math.max(now - _lastPushMs, 16) : _intervalMs
    _lastPushMs = now
    if (_rafId) cancelAnimationFrame(_rafId)
    _animStart = now
    _rafId = requestAnimationFrame(animFrame)
    return true
  }

  watch(canvasRef, (canvas) => { if (canvas) draw(0) })
  onUnmounted(() => { if (_rafId) cancelAnimationFrame(_rafId) })

  return { tryPush }
}
